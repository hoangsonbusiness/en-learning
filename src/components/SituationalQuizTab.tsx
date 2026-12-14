import React, { useState, useMemo } from 'react';
import { VocabItem } from '../types';
import { generateQuizData } from '../utils';
import { Button } from './Button';
import { Card } from './Card';
import { Pagination } from './Pagination';
import { Check, X, RotateCcw, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface Props {
  vocabData: VocabItem[];
}

export function SituationalQuizTab({ vocabData }: Props) {
  const quizData = useMemo(() => generateQuizData(vocabData), [vocabData]);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  // Đáp án chọn theo từng câu: quay lại bằng nút ‹ vẫn thấy lựa chọn cũ và không cộng điểm 2 lần.
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [showResults, setShowResults] = useState(false);

  if (!vocabData || vocabData.length < 4) {
    return (
      <div className="text-center p-8 bg-yellow-100 rounded-2xl border-4 border-slate-900 shadow-[8px_8px_0_0_#0f172a] font-bold text-slate-900">
        Cần ít nhất 4 từ vựng để tạo bài Trắc nghiệm. Vui lòng thêm từ.
      </div>
    );
  }
  
  const total = quizData.length;
  const question = quizData[currentIndex];
  const selectedOption = answers[currentIndex] ?? null;
  const isAnswered = selectedOption !== null;
  const score = Object.entries(answers).filter(([index, choice]) => quizData[Number(index)]?.correct === choice).length;

  const handleSelect = (index: number) => {
    if (isAnswered) return;
    setAnswers(prev => ({ ...prev, [currentIndex]: index }));
  };

  const goTo = (index: number) => {
    if (index >= 0 && index < total) setCurrentIndex(index);
  };

  const handleNext = () => {
    if (currentIndex < total - 1) {
      goTo(currentIndex + 1);
    } else {
      setShowResults(true);
    }
  };

  const resetQuiz = () => {
    setCurrentIndex(0); 
    setAnswers({}); 
    setShowResults(false);
  };

  if (showResults) {
    return (
      <div className="max-w-xl mx-auto w-full">
        <Card className="text-center">
          <motion.div 
            initial={{ scale: 0.5, rotate: -10 }} 
            animate={{ scale: 1, rotate: 0 }} 
            className="text-8xl mb-8 inline-block drop-shadow-[4px_4px_0_#0f172a]"
          >
            {score === total ? '🏆' : '🔥'}
          </motion.div>
          <h2 className="text-4xl font-black text-slate-900 mb-4 uppercase">Hoàn thành!</h2>
          <div className="text-slate-900 mb-8 text-xl font-bold bg-lime-300 inline-block px-6 py-3 rounded-2xl border-4 border-slate-900 shadow-[4px_4px_0_0_#0f172a]">
            Bạn đúng <strong className="text-3xl mx-2">{score}/{total}</strong> câu
          </div>
          <Button variant="primary" onClick={resetQuiz} className="w-full text-xl py-4">
            <RotateCcw className="mr-2" /> Chơi lại luôn
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto w-full">
      <Card>
        <div className="flex justify-between items-center mb-8">
          <h3 className="font-black text-2xl text-slate-900 uppercase">Trắc nghiệm</h3>
          <span className="text-sm font-black bg-cyan-300 text-slate-900 px-4 py-2 rounded-xl border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a]">
            Câu {currentIndex + 1} / {total}
          </span>
        </div>
        
        <h2 className="text-2xl font-black text-slate-900 mb-8 leading-relaxed bg-yellow-300 p-6 rounded-2xl border-4 border-slate-900 shadow-[4px_4px_0_0_#0f172a] whitespace-pre-line">
          {question.question}
        </h2>

        <div className="space-y-4 mb-8">
          {question.options.map((opt, idx) => {
            let btnClass = "w-full text-left p-5 rounded-2xl border-[3px] font-black text-lg transition-all flex items-center justify-between ";
            
            if (!isAnswered) {
              btnClass += "border-slate-900 bg-white hover:bg-violet-100 hover:translate-x-[4px] hover:shadow-[4px_4px_0_0_#0f172a] text-slate-900 cursor-pointer";
            } else if (idx === question.correct) {
              btnClass += "border-slate-900 bg-lime-400 text-slate-900 shadow-[4px_4px_0_0_#0f172a] translate-x-[4px]";
            } else if (idx === selectedOption) {
              btnClass += "border-slate-900 bg-pink-400 text-slate-900 shadow-[4px_4px_0_0_#0f172a] translate-x-[4px]";
            } else {
              btnClass += "border-slate-300 bg-slate-50 text-slate-400 opacity-60 cursor-not-allowed";
            }

            return (
              <button key={idx} onClick={() => handleSelect(idx)} disabled={isAnswered} className={btnClass}>
                <span>
                  <span className="inline-block bg-slate-900 text-white w-8 h-8 text-center leading-8 rounded-lg mr-4 border-2 border-slate-900 shadow-[2px_2px_0_0_#fff]">
                    {String.fromCharCode(65 + idx)}
                  </span> 
                  {opt}
                </span>
                
                {isAnswered && idx === question.correct && (
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-white rounded-full p-1 border-2 border-slate-900">
                    <Check className="text-lime-500 w-6 h-6 stroke-[4]" />
                  </motion.div>
                )}
                {isAnswered && idx === selectedOption && idx !== question.correct && (
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="bg-white rounded-full p-1 border-2 border-slate-900">
                    <X className="text-pink-500 w-6 h-6 stroke-[4]" />
                  </motion.div>
                )}
              </button>
            );
          })}
        </div>

        <AnimatePresence>
          {isAnswered && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end mt-8">
              <Button variant="secondary" onClick={handleNext} className="text-lg py-4 px-8">
                {currentIndex === total - 1 ? 'Xem kết quả' : 'Câu tiếp theo'} <ArrowRight className="ml-2 w-6 h-6" />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      <Pagination
        current={currentIndex + 1}
        total={total}
        onPrev={() => goTo(currentIndex - 1)}
        onNext={handleNext}
        nextDisabled={currentIndex === total - 1}
        className="mt-8"
      />
    </div>
  );
}
