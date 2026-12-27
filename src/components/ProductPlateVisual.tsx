import { useState } from 'react';
import { BookOpen, FileText, Leaf, Package } from 'lucide-react';
import { getProductType, type Language } from '../shared/commerce';
import {
  formatNumber,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
  localizeLocationText,
  localizeSellerName,
} from '../shared/localeFormat';
import type { ProductRecord } from '../types/commerce';

interface ProductPlateVisualProps {
  product: ProductRecord;
  lang?: Language;
  className?: string;
}

export function ProductPlateVisual({
  product,
  lang = 'bn',
  className = '',
}: ProductPlateVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const isBn = lang === 'bn';

  if (product.imageUrl && !imgFailed) {
    return (
      <img
        src={product.imageUrl}
        alt={isBn ? product.titleBn : product.titleEn}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const productType = getProductType(product);
  const isBook = productType === 'book';
  const isDigital = productType === 'digital';
  const isTea = product.categorySlug === 'tea-botanicals';
  const isGhee = product.plateKind === 'ghee';
  const isPickle = product.plateKind === 'pickle';
  const sellerDisplay = localizeSellerName(product.sellerName, undefined, lang);

  if (isDigital) {
    const shortFormat = (product.digitalMeta?.fileFormat ?? 'PDF').split(/[+/ ]/)[0];
    return (
      <div
        className={`w-full h-full bg-zinc-50 flex flex-col justify-between p-4 border-b border-zinc-200 select-none ${className}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular tracking-wide text-zinc-600">
          <span className="truncate font-semibold">
            {localizeFileFormat(product.digitalMeta?.fileFormat, lang)}
          </span>
          <span className="shrink-0">
            {localizeFileSizeMb(product.digitalMeta?.fileSizeMb, lang)}
          </span>
        </div>

        <div className="my-auto flex flex-col items-center justify-center py-3 text-center">
          <div className="w-16 h-20 rounded-lg bg-white border border-zinc-200 shadow-xs flex flex-col items-center justify-center gap-1">
            <FileText className="w-8 h-8 text-zinc-800 stroke-[1.6]" aria-hidden="true" />
            <span className="text-[9px] font-mono-tabular font-bold text-zinc-700 uppercase">
              {isBn ? (shortFormat.toUpperCase() === 'DOCX' ? 'ওয়ার্ড' : 'পিডিএফ') : shortFormat}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
          <span className="font-medium text-zinc-900 truncate">{sellerDisplay}</span>
          <span className="font-mono-tabular text-zinc-700 shrink-0">
            {isBn ? '৳০ ডেলিভারি' : '৳0 Ship'}
          </span>
        </div>
      </div>
    );
  }

  if (isBook) {
    const publisherOrOrigin = isBn
      ? product.bookMeta?.publisherNameBn ||
        localizeLocationText(product.bookMeta?.publisherName || product.originBn || product.originEn, 'bn')
      : product.bookMeta?.publisherName || product.originEn;

    return (
      <div
        className={`w-full h-full bg-[#FAF9F6] flex flex-col justify-between p-4 border-b border-zinc-200 select-none ${className}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular tracking-wide text-zinc-500">
          <span className="truncate">{publisherOrOrigin}</span>
          <span className="shrink-0">
            {product.bookMeta?.pages
              ? isBn
                ? `${formatNumber(product.bookMeta.pages, 'bn')} পৃষ্ঠা`
                : `${product.bookMeta.pages}p`
              : isBn
                ? 'বই'
                : 'Book'}
          </span>
        </div>

        <div className="my-auto flex flex-col items-center justify-center py-3 text-center gap-2">
          <BookOpen className="w-10 h-10 text-zinc-800 stroke-[1.5]" aria-hidden="true" />
          {product.bookMeta && (
            <p className="text-xs font-semibold text-zinc-900 line-clamp-2 px-2">
              {isBn
                ? product.bookMeta.authorNameBn || product.bookMeta.authorName
                : product.bookMeta.authorName}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-500">
          <span className="font-medium text-zinc-900 truncate">{sellerDisplay}</span>
          <span className="font-mono-tabular truncate max-w-[52%] text-right">
            {product.variants.some((v) => v.fulfillmentMode === 'digital')
              ? isBn
                ? 'প্রিন্ট ও ই-বুক'
                : 'Print + E-Book'
              : isBn
                ? localizeDigits(product.variants[0]?.labelBn || product.variants[0]?.labelEn || '', 'bn')
                : product.variants[0]?.labelEn}
          </span>
        </div>
      </div>
    );
  }

  const originLabel = isBn
    ? localizeLocationText(product.originBn || product.originEn, 'bn')
    : product.originEn;
  const variantLabel = isBn
    ? localizeLocationText(product.variants[0]?.labelBn || product.variants[0]?.labelEn || '', 'bn')
    : product.variants[0]?.labelEn || '';

  return (
    <div
      className={`w-full h-full bg-zinc-100/80 flex flex-col justify-between p-4 border-b border-zinc-200 select-none ${className}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular tracking-wide text-zinc-500">
        <span className="truncate">{originLabel}</span>
        <span className="shrink-0">
          {product.variants[0]?.sku ?? (isBn ? 'বিএম' : 'BM-SKU')}
        </span>
      </div>

      <div className="my-auto flex flex-col items-center justify-center py-3">
        {isGhee ? (
          <svg viewBox="0 0 120 96" className="w-24 h-20 text-zinc-800" aria-hidden="true">
            <rect x="34" y="24" width="52" height="58" rx="6" fill="#18181B" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.5" />
            <rect x="38" y="14" width="44" height="10" rx="2" fill="currentColor" />
            <rect x="42" y="38" width="36" height="26" rx="2" fill="#FFFFFF" stroke="currentColor" strokeWidth="1" />
            <line x1="48" y1="48" x2="72" y2="48" stroke="currentColor" strokeWidth="1.2" />
            <line x1="52" y1="54" x2="68" y2="54" stroke="currentColor" strokeWidth="1" />
          </svg>
        ) : isPickle ? (
          <svg viewBox="0 0 120 96" className="w-24 h-20 text-zinc-800" aria-hidden="true">
            <path d="M36 28 h48 l4 50 a6 6 0 0 1 -6 6 h-44 a6 6 0 0 1 -6 -6 z" fill="#18181B" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.5" />
            <rect x="40" y="16" width="40" height="10" rx="2" fill="currentColor" />
            <circle cx="60" cy="54" r="13" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.2" />
            <path d="M55 54 q5 -8 10 0 q-5 8 -10 0" fill="currentColor" fillOpacity="0.45" />
          </svg>
        ) : isTea ? (
          <Leaf className="w-10 h-10 text-zinc-800 stroke-[1.5]" aria-hidden="true" />
        ) : (
          <Package className="w-10 h-10 text-zinc-800 stroke-[1.5]" aria-hidden="true" />
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-500">
        <span className="font-medium text-zinc-900 truncate">{sellerDisplay}</span>
        <span className="font-mono-tabular truncate max-w-[52%] text-right">
          {variantLabel}
        </span>
      </div>
    </div>
  );
}
