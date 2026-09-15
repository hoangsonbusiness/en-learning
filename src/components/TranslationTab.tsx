import React, { useState } from 'react';
import { VocabItem } from '../types';
import { checkAnswer } from '../utils';
import { Button } from './Button';
import { Card } from './Card';
import { CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface Props {
  vocabData: VocabItem[];
}

export function TranslationTab({ vocabData }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userInput, setUserInput] = useState('');
  const [status, setStatus] = useState<'idle' | 'correct' | 'incorrect' | 'revealed'>('idle');

  if (!vocabData || vocabData.length === 0) return <div className="text-center p-8">Chưa có dữ liệu.</div>;
  const card = vocabData[currentIndex];

  const handleCheck = () => { 
    if (checkAnswer(userInput, card.english)) {
      setStatus('correct');
    } else {
      setStatus('incorrect');
    }
  };
  
  const handleNext = () => { 
    setUserInput(''); 
    setStatus('idle'); 
    setCurrentIndex(prev => (prev + 1) % vocabData.length); 
  };

  return (
    <div className="max-w-xl mx-auto w-full">
      <Card>
        <div className="flex justify-between items-center mb-8">
          <h3 className="font-black text-2xl text-slate-900 uppercase">Dịch sang tiếng Anh</h3>
          <span className="text-sm font-black bg-pink-300 text-slate-900 px-4 py-2 rounded-xl border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
            {currentIndex + 1} / {vocabData.length}
          </span>
        </div>

        <div className="mb-8 p-8 bg-cyan-200 rounded-2xl text-center border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a]">
          <p className="text-sm text-slate-900 mb-2 uppercase tracking-widest font-black bg-white inline-block px-3 py-1 rounded-full border-2 border-slate-900">Tiếng Việt</p>
          <p className="text-3xl font-black text-slate-900 leading-tight mt-4">{card.vietnamese}</p>
        </div>

        <div className="mb-6 relative">
          <input 
            type="text" 
            value={userInput} 
            onChange={(e) => { setUserInput(e.target.value); setStatus('idle'); }} 
            onKeyDown={(e) => { if(e.key === 'Enter' && userInput.trim()) handleCheck(); }} 
            placeholder="Nhập câu tiếng Anh..." 
            className={`w-full px-6 py-4 font-bold text-lg rounded-xl border-[3px] outline-none transition-colors shadow-[4px_4px_0_0_#0f172a] ${
              status === 'correct' ? 'border-lime-500 bg-lime-100' : 
              status === 'incorrect' ? 'border-pink-500 bg-pink-50' : 
              'border-slate-900 bg-white focus:bg-yellow-50'
            }`} 
            disabled={status === 'correct' || status === 'revealed'} 
          />
        </div>

        <AnimatePresence mode="wait">
          {status === 'correct' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mb-6 p-4 bg-lime-300 border-[3px] border-slate-900 text-slate-900 rounded-xl flex items-center font-bold shadow-[4px_4px_0_0_#0f172a]">
              <CheckCircle2 className="mr-3 w-6 h-6" /> Chính xác! Tuyệt đỉnh.
            </motion.div>
          )}
          
          {status === 'incorrect' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mb-6 p-4 bg-pink-300 border-[3px] border-slate-900 text-slate-900 rounded-xl flex items-center justify-between font-bold shadow-[4px_4px_0_0_#0f172a]">
              <div className="flex items-center">
                <XCircle className="mr-3 w-6 h-6" /> Oops, chưa đúng rồi!
              </div>
              <button onClick={() => setStatus('revealed')} className="text-sm font-black uppercase underline decoration-2 underline-offset-4 hover:text-white transition-colors">
                Xem đáp án
              </button>
            </motion.div>
          )}
          
          {status === 'revealed' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mb-6 p-6 bg-yellow-300 border-[3px] border-slate-900 text-slate-900 rounded-xl shadow-[4px_4px_0_0_#0f172a]">
              <span className="block text-sm font-black uppercase mb-2 bg-white inline-block px-3 py-1 rounded-full border-2 border-slate-900">Đáp án đúng</span>
              <span className="text-2xl font-black">{card.english}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex gap-4 mt-8">
          {(status === 'idle' || status === 'incorrect') && (
            <Button variant="primary" className="flex-1 text-lg py-4" onClick={handleCheck} disabled={!userInput.trim()}>
              Kiểm tra
            </Button>
          )}
          {(status === 'correct' || status === 'revealed') && (
            <Button variant="success" className="flex-1 text-lg py-4" onClick={handleNext}>
              Câu tiếp theo <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
