import React, { useState, useMemo } from 'react';
import { VocabItem } from '../types';
import { generateFillBlankData, checkAnswer } from '../utils';
import { Button } from './Button';
import { Card } from './Card';
import { Pagination } from './Pagination';
import { TriangleAlert, ArrowRight, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';

interface Props {
  vocabData: VocabItem[];
}

type Status = 'idle' | 'correct' | 'incorrect' | 'revealed';

interface AnswerEntry {
  input: string;
  status: Status;
}

const emptyEntry: AnswerEntry = { input: '', status: 'idle' };

export function FillBlankTab({ vocabData }: Props) {
  const fillBlankData = useMemo(() => generateFillBlankData(vocabData), [vocabData]);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  // Lưu câu trả lời theo từng câu để quay lại bằng nút ‹ vẫn thấy đúng trạng thái cũ.
  const [answers, setAnswers] = useState<Record<number, AnswerEntry>>({});

  if (!vocabData || vocabData.length === 0) return <div className="text-center p-8">Chưa có dữ liệu.</div>;

  const total = fillBlankData.length;
  const item = fillBlankData[currentIndex];
  const { input: userInput, status } = answers[currentIndex] ?? emptyEntry;
  const isLast = currentIndex === total - 1;

  const updateEntry = (patch: Partial<AnswerEntry>) => {
    setAnswers(prev => ({
      ...prev,
      [currentIndex]: { ...(prev[currentIndex] ?? emptyEntry), ...patch },
    }));
  };

  const handleCheck = () => {
    updateEntry({ status: checkAnswer(userInput, item.answer) ? 'correct' : 'incorrect' });
  };

  const goTo = (index: number) => {
    if (index >= 0 && index < total) setCurrentIndex(index);
  };

  const handleNext = () => goTo(currentIndex + 1);

  const restart = () => {
    setAnswers({});
    setCurrentIndex(0);
  };

  const parts = item.sentence.split('___');

  return (
    <div className="max-w-2xl mx-auto w-full">
      <Card>
        <div className="flex justify-between items-center mb-8">
          <h3 className="font-black text-2xl text-slate-900 uppercase">Điền từ còn thiếu</h3>
          <span className="text-sm font-black bg-lime-300 text-slate-900 px-4 py-2 rounded-xl border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
            {currentIndex + 1} / {total}
          </span>
        </div>

        <div className="text-sm font-black text-slate-900 mb-4 uppercase inline-flex items-center gap-2 bg-yellow-300 px-4 py-2 rounded-xl border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
          Gợi ý: {item.hint}
        </div>
        
        <div className="mb-8 p-8 bg-violet-200 rounded-2xl border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a] text-2xl font-bold leading-relaxed text-slate-900">
          {parts[0]}
          {status === 'correct' || status === 'revealed' ? (
            <motion.span 
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              className={`inline-block px-4 py-1 mx-2 rounded-xl border-[3px] border-slate-900 shadow-[2px_2px_0_0_#0f172a] ${status === 'correct' ? 'bg-lime-400 text-slate-900' : 'bg-yellow-400 text-slate-900'}`}
            >
              {item.answer}
            </motion.span>
          ) : (
            <input 
              key={currentIndex}
              type="text" 
              value={userInput} 
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateEntry({ input: e.target.value, status: 'idle' })} 
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if(e.key === 'Enter' && userInput.trim()) handleCheck(); }} 
              className={`inline-block border-[3px] border-slate-900 bg-white w-40 px-3 py-1 mx-2 rounded-xl outline-none text-center font-black shadow-[2px_2px_0_0_#0f172a] focus:bg-yellow-50 focus:translate-y-[-2px] transition-transform ${status === 'incorrect' ? 'border-pink-500 bg-pink-50 text-pink-600' : 'text-violet-900'}`} 
              autoFocus 
            />
          )}
          {parts[1]}
        </div>

        {status === 'incorrect' && (
          <div className="mb-8 p-4 bg-pink-300 border-[3px] border-slate-900 rounded-xl shadow-[4px_4px_0_0_#0f172a] flex justify-between items-center font-bold text-slate-900">
            <span className="flex items-center">
              <TriangleAlert className="mr-2 w-5 h-5" /> Ui, sai mất rồi!
            </span>
            <button onClick={() => updateEntry({ status: 'revealed' })} className="text-sm uppercase font-black underline decoration-2 underline-offset-4 hover:text-white transition-colors">
              Hiển thị đáp án
            </button>
          </div>
        )}

        <div className="flex gap-4">
          {(status === 'idle' || status === 'incorrect') && (
            <Button variant="primary" className="flex-1 text-lg py-4" onClick={handleCheck} disabled={!userInput.trim()}>
              Kiểm tra
            </Button>
          )}
          {(status === 'correct' || status === 'revealed') && !isLast && (
            <Button variant="success" className="flex-1 text-lg py-4" onClick={handleNext}>
              Tiếp tục <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          )}
          {(status === 'correct' || status === 'revealed') && isLast && (
            <Button variant="success" className="flex-1 text-lg py-4" onClick={restart}>
              Làm lại từ đầu <RotateCcw className="w-5 h-5 ml-2" />
            </Button>
          )}
        </div>
      </Card>

      <Pagination
        current={currentIndex + 1}
        total={total}
        onPrev={() => goTo(currentIndex - 1)}
        onNext={handleNext}
        className="mt-8"
      />
    </div>
  );
}
