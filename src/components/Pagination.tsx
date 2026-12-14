import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  /** Số trang hiện tại, tính từ 1. */
  current: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  className?: string;
}

const navButtonClass =
  'w-14 h-14 rounded-full bg-lime-400 border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a] flex items-center justify-center disabled:opacity-50 disabled:shadow-none disabled:translate-y-[4px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#0f172a] active:translate-y-[4px] active:shadow-none transition-all';

/** Thanh phân trang ‹ N / M › giống phần Flashcards. */
export function Pagination({
  current,
  total,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
  className = '',
}: Props) {
  return (
    <div className={`flex items-center justify-center gap-6 ${className}`}>
      <button
        type="button"
        onClick={onPrev}
        disabled={prevDisabled ?? current <= 1}
        aria-label="Câu trước"
        title="Câu trước"
        className={navButtonClass}
      >
        <ChevronLeft className="w-8 h-8 text-slate-900" />
      </button>
      <span className="font-black text-xl text-slate-900 bg-white px-6 py-2 rounded-xl border-[3px] border-slate-900 shadow-[4px_4px_0_0_#0f172a]">
        {current} / {total}
      </span>
      <button
        type="button"
        onClick={onNext}
        disabled={nextDisabled ?? current >= total}
        aria-label="Câu tiếp theo"
        title="Câu tiếp theo"
        className={navButtonClass}
      >
        <ChevronRight className="w-8 h-8 text-slate-900" />
      </button>
    </div>
  );
}
