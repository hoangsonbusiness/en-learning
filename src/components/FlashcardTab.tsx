import React, { useEffect, useRef, useState } from 'react';
import { VocabItem } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Globe2, Lightbulb, Volume2, VolumeX } from 'lucide-react';
import { cancelSpeech, isSpeechSynthesisSupported, speak } from '../lib/speech';

interface Props {
  vocabData: VocabItem[];
}

export function FlashcardTab({ vocabData }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechMessage, setSpeechMessage] = useState('');
  const speechRequestId = useRef(0);
  const isSpeechSupported = isSpeechSynthesisSupported();

  const stopSpeaking = () => {
    speechRequestId.current += 1;
    cancelSpeech();
    setIsSpeaking(false);
  };

  useEffect(() => () => cancelSpeech(), []);

  if (!vocabData || vocabData.length === 0) {
    return <div className="text-center p-8 font-bold">Chưa có dữ liệu.</div>;
  }

  const card = vocabData[currentIndex];

  const nextCard = () => {
    if (currentIndex < vocabData.length - 1) {
      stopSpeaking();
      setIsFlipped(false);
      setTimeout(() => setCurrentIndex(prev => prev + 1), 150);
    }
  };
  
  const prevCard = () => {
    if (currentIndex > 0) {
      stopSpeaking();
      setIsFlipped(false);
      setTimeout(() => setCurrentIndex(prev => prev - 1), 150);
    }
  };

  const handleSpeak = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSpeechMessage('');

    if (isSpeaking) {
      stopSpeaking();
      return;
    }

    const requestId = speechRequestId.current + 1;
    speechRequestId.current = requestId;
    const started = speak(card.english, {
      onEnd: () => {
        if (speechRequestId.current === requestId) setIsSpeaking(false);
      },
      onError: () => {
        if (speechRequestId.current === requestId) {
          setIsSpeaking(false);
          setSpeechMessage('Không thể phát âm trên trình duyệt này.');
        }
      },
    });

    if (started) {
      setIsSpeaking(true);
    } else {
      setSpeechMessage('Trình duyệt của bạn chưa hỗ trợ phát âm.');
    }
  };

  return (
    <div className="flex flex-col items-center">
      <p className="text-slate-700 font-bold mb-6 text-center bg-yellow-300 px-4 py-2 rounded-full border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a] inline-flex items-center gap-2">
        <Lightbulb className="w-5 h-5" />
        Nhấn vào thẻ để lật xem nghĩa tiếng Việt
      </p>
      
      <div 
        className="relative w-full max-w-md h-80 cursor-pointer perspective-1000 group no-select" 
        onClick={() => setIsFlipped(!isFlipped)}
      >
        <div className={`absolute w-full h-full duration-500 transform-style-3d ${isFlipped ? 'rotate-y-180' : ''}`}>
          
          {/* Front */}
          <div className="absolute w-full h-full backface-hidden bg-cyan-200 border-[3px] border-slate-900 rounded-3xl shadow-[8px_8px_0_0_#0f172a] flex flex-col items-center justify-center p-8 text-center">
            <span className="text-sm font-black text-slate-900 uppercase mb-4 flex items-center justify-center gap-2 bg-white px-3 py-1 rounded-full border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
              <Globe2 className="w-4 h-4" /> English
            </span>
            <h2 className="text-3xl font-black text-slate-900 leading-tight">{card.english}</h2>
            <button
              type="button"
              onClick={handleSpeak}
              disabled={!isSpeechSupported}
              aria-label={isSpeaking ? 'Dừng phát âm' : `Nghe phát âm: ${card.english}`}
              title={isSpeechSupported ? (isSpeaking ? 'Dừng phát âm' : 'Nghe phát âm') : 'Trình duyệt chưa hỗ trợ phát âm'}
              className="mt-6 inline-flex items-center gap-2 rounded-xl border-2 border-slate-900 bg-white px-4 py-2 font-black text-slate-900 shadow-[3px_3px_0_0_#0f172a] transition-all hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_#0f172a] active:translate-y-[3px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              {isSpeaking ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              {isSpeaking ? 'Dừng' : 'Nghe phát âm'}
            </button>
            {(!isSpeechSupported || speechMessage) && (
              <p className="mt-3 text-sm font-bold text-slate-800" aria-live="polite">
                {speechMessage || 'Trình duyệt của bạn chưa hỗ trợ phát âm.'}
              </p>
            )}
          </div>
          
          {/* Back */}
          <div className="absolute w-full h-full backface-hidden bg-pink-300 border-[3px] border-slate-900 rounded-3xl shadow-[8px_8px_0_0_#0f172a] flex flex-col items-center justify-center p-8 text-center rotate-y-180">
            <span className="text-sm font-black text-slate-900 uppercase mb-4 flex items-center justify-center gap-2 bg-white px-3 py-1 rounded-full border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
              Vietnamese
            </span>
            <h2 className="text-2xl font-black text-slate-900 mb-6 leading-tight">{card.vietnamese}</h2>
            {card.notes && (
              <div className="bg-white px-4 py-3 rounded-xl border-2 border-slate-900 w-full shadow-[4px_4px_0_0_#0f172a]">
                <p className="text-sm font-bold text-slate-800">💡 {card.notes}</p>
              </div>
            )}
          </div>
          
        </div>
      </div>

      <div className="flex items-center gap-6 mt-12">
        <button 
          onClick={prevCard} 
          disabled={currentIndex === 0} 
          className="w-14 h-14 rounded-full bg-lime-400 border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a] flex items-center justify-center disabled:opacity-50 disabled:shadow-none disabled:translate-y-[4px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#0f172a] active:translate-y-[4px] active:shadow-none transition-all"
        >
          <ChevronLeft className="w-8 h-8 text-slate-900" />
        </button>
        <span className="font-black text-xl text-slate-900 bg-white px-6 py-2 rounded-xl border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a]">
          {currentIndex + 1} / {vocabData.length}
        </span>
        <button 
          onClick={nextCard} 
          disabled={currentIndex === vocabData.length - 1} 
          className="w-14 h-14 rounded-full bg-lime-400 border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a] flex items-center justify-center disabled:opacity-50 disabled:shadow-none disabled:translate-y-[4px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#0f172a] active:translate-y-[4px] active:shadow-none transition-all"
        >
          <ChevronRight className="w-8 h-8 text-slate-900" />
        </button>
      </div>
    </div>
  );
}
