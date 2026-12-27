import { useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import type { BookMeta, Language } from '../shared/commerce';

interface LookInsideReaderModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  bookMeta: BookMeta;
  lang: Language;
  onSelectEbook?: () => void;
  hasEbookOption?: boolean;
}

export function LookInsideReaderModal({
  open,
  onClose,
  title,
  bookMeta,
  lang,
  onSelectEbook,
  hasEbookOption = false,
}: LookInsideReaderModalProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [fontStep, setFontStep] = useState<'sm' | 'base' | 'lg'>('base');

  const pages = bookMeta.previewPages ?? [];
  const activePage = pages[pageIndex] ?? pages[0];

  useEffect(() => {
    if (open) {
      setPageIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setPageIndex((i) => Math.min(pages.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setPageIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, pages.length]);

  if (!open || !activePage) return null;

  const fontSizeClass =
    fontStep === 'sm'
      ? 'text-sm leading-7'
      : fontStep === 'lg'
        ? 'text-lg leading-9'
        : 'text-base leading-8';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="look-inside-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] bg-white border border-[#E5E7EB] rounded-md shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Reader Header */}
        <header className="px-4 sm:px-5 py-3.5 bg-zinc-900 text-white flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-zinc-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="look-inside-title" className="text-sm sm:text-base font-bold truncate">
                {lang === 'bn' ? 'একটু পড়ে দেখুন: ' : 'Look Inside: '}
                {title}
              </h2>
              <p className="text-[11px] text-zinc-300 truncate">
                {lang === 'bn' ? bookMeta.authorNameBn : bookMeta.authorName} ·{' '}
                {lang === 'bn' ? bookMeta.publisherNameBn : bookMeta.publisherName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="hidden sm:inline-flex items-center border border-white/20 rounded-lg overflow-hidden text-xs"
              aria-label="Font size controls"
            >
              <button
                type="button"
                onClick={() => setFontStep((s) => (s === 'lg' ? 'base' : 'sm'))}
                disabled={fontStep === 'sm'}
                aria-label="Decrease text size"
                className="px-2 py-1 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="px-2 py-1 text-[11px] font-mono-tabular border-x border-white/20">
                Aa
              </span>
              <button
                type="button"
                onClick={() => setFontStep((s) => (s === 'sm' ? 'base' : 'lg'))}
                disabled={fontStep === 'lg'}
                aria-label="Increase text size"
                className="px-2 py-1 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'bn' ? 'রিডার বন্ধ করুন' : 'Close reader'}
              className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Page Selector Strip */}
        <div className="px-4 sm:px-5 py-2.5 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {pages.map((pg, idx) => (
              <button
                key={`${pg.title}-${idx}`}
                type="button"
                onClick={() => setPageIndex(idx)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  idx === pageIndex
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-900'
                }`}
              >
                {lang === 'bn' ? `পৃষ্ঠা ${idx + 1}` : `Page ${idx + 1}`}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono-tabular text-zinc-500">
            ISBN: {bookMeta.isbn}
          </span>
        </div>

        {/* Book Page Paper Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-7 bg-zinc-100/70">
          <article className="max-w-2xl mx-auto bg-[#FFFDF7] border border-[#E7E2D4] rounded-xl shadow-xs p-5 sm:p-8 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E2D4] text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900">
                {activePage.title}
              </span>
              <span className="font-mono-tabular">
                {lang === 'bn' ? `নমুনা পৃষ্ঠা ${pageIndex + 1}` : `Sample Page ${pageIndex + 1}`}
              </span>
            </div>
            <p className={`font-editorial text-zinc-800 whitespace-pre-line ${fontSizeClass}`}>
              {activePage.content}
            </p>
            <div className="pt-4 border-t border-[#E7E2D4] flex items-center justify-between text-[11px] text-zinc-500">
              <span>{lang === 'bn' ? bookMeta.publisherNameBn : bookMeta.publisherName}</span>
              <span className="font-mono-tabular">
                {pageIndex + 1} / {pages.length}
              </span>
            </div>
          </article>
        </div>

        {/* Reader Footer Navigation */}
        <footer className="px-4 sm:px-5 py-3 bg-white border-t border-zinc-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
              disabled={pageIndex === 0}
              className="px-3 py-1.5 border border-zinc-200 hover:border-zinc-900 text-xs font-semibold text-zinc-900 rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'পূর্ববর্তী' : 'Previous'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
              disabled={pageIndex >= pages.length - 1}
              className="px-3 py-1.5 border border-zinc-200 hover:border-zinc-900 text-xs font-semibold text-zinc-900 rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              <span>{lang === 'bn' ? 'পরবর্তী পৃষ্ঠা' : 'Next Page'}</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {hasEbookOption && onSelectEbook && (
              <button
                type="button"
                onClick={() => {
                  onSelectEbook();
                  onClose();
                }}
                className="px-3.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {lang === 'bn' ? 'ই-বুক সংস্করণ বেছে নিন' : 'Switch to E-Book'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-semibold rounded-lg cursor-pointer"
            >
              {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
