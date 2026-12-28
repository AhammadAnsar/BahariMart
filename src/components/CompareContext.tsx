import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { GitCompareArrows, ShoppingCart, X } from 'lucide-react';
import {
  getProductType,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  type Language,
  type ProductRecord,
} from '../shared/commerce';
import type { ProductComparisonMatrix } from '../shared/pimEngine';
import { api } from '../lib/api';
import { formatBdtPrice } from '../shared/productCardModel';
import { formatNumber, localizeSellerName } from '../shared/localeFormat';
import { ProductPlateVisual } from './ProductPlateVisual';

const MAX_COMPARE_ITEMS = 4;

interface CompareContextValue {
  items: ProductRecord[];
  isCompared: (productId: string) => boolean;
  setCompared: (product: ProductRecord, checked: boolean) => void;
  clearAll: () => void;
  openModal: () => void;
}

const CompareContext = createContext<CompareContextValue | null>(null);

export function useCompare(): CompareContextValue | null {
  return useContext(CompareContext);
}

export function CompareProvider({
  lang,
  onAddToCart,
  children,
}: {
  lang: Language;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  children: ReactNode;
}) {
  const [items, setItems] = useState<ProductRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [compareMatrix, setCompareMatrix] = useState<ProductComparisonMatrix | null>(null);
  const [diffOnly, setDiffOnly] = useState(false);

  useEffect(() => {
    if (!modalOpen || items.length < 2) {
      setCompareMatrix(null);
      return;
    }
    const controller = new AbortController();
    api
      .compareCatalogProducts(
        items.map((i) => i.id),
        controller.signal
      )
      .then((res) => {
        if (!controller.signal.aborted) setCompareMatrix(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCompareMatrix(null);
      });
    return () => controller.abort();
  }, [modalOpen, items]);

  const isCompared = useCallback(
    (productId: string) => items.some((item) => item.id === productId),
    [items]
  );

  const setCompared = useCallback((product: ProductRecord, checked: boolean) => {
    setItems((prev) => {
      if (!checked) {
        return prev.filter((item) => item.id !== product.id);
      }
      if (prev.some((item) => item.id === product.id)) return prev;
      if (prev.length >= MAX_COMPARE_ITEMS) {
        return [...prev.slice(1), product];
      }
      return [...prev, product];
    });
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
    setModalOpen(false);
  }, []);

  const value = useMemo<CompareContextValue>(
    () => ({
      items,
      isCompared,
      setCompared,
      clearAll,
      openModal: () => setModalOpen(true),
    }),
    [items, isCompared, setCompared, clearAll]
  );

  return (
    <CompareContext.Provider value={value}>
      {children}

      {/* Floating Compare Tray (only visible when 1+ products are selected for comparison) */}
      {items.length > 0 && (
        <div
          role="region"
          aria-label={lang === 'bn' ? 'পণ্য তুলনা বার' : 'Product comparison tray'}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-[#18181B] text-white rounded-xl shadow-2xl border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <GitCompareArrows className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium whitespace-nowrap">
              {lang === 'bn'
                ? `${formatNumber(items.length, 'bn')}টি পণ্য তুলনায়`
                : `${items.length} selected to compare`}
            </span>
            <div className="hidden sm:flex items-center gap-1.5 overflow-hidden">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCompared(item, false)}
                  title={lang === 'bn' ? item.titleBn : item.titleEn}
                  className="inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 rounded-md px-2 py-0.5 text-[11px] max-w-[120px] transition-colors cursor-pointer"
                >
                  <span className="truncate">{lang === 'bn' ? item.titleBn : item.titleEn}</span>
                  <X className="w-3 h-3 shrink-0 text-white/70" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={clearAll}
              className="h-8 px-2.5 rounded-md text-xs text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {lang === 'bn' ? 'মুছুন' : 'Clear'}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="h-8 px-3.5 rounded-md bg-white text-[#18181B] hover:bg-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {lang === 'bn' ? 'তুলনা দেখুন' : 'Compare Now'}
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Dialog */}
      {modalOpen && items.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="compare-modal-title"
            className="w-full max-w-4xl max-h-[85vh] overflow-hidden bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
              <div>
                <h2 id="compare-modal-title" className="text-base font-semibold text-[#18181B]">
                  {lang === 'bn' ? 'পণ্য তুলনা' : 'Product Comparison'}
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  {lang === 'bn'
                    ? 'মূল্য, ফরম্যাট, মজুদ ও ডেলিভারি পাশাপাশি তুলনা করুন'
                    : 'Compare price, options, stock, and delivery side by side'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={lang === 'bn' ? 'তুলনা বন্ধ করুন' : 'Close comparison'}
                className="h-8 w-8 rounded-lg text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#18181B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-auto p-5">
              <div
                className="grid gap-4"
                style={{
                  gridTemplateColumns: `repeat(${items.length}, minmax(190px, 1fr))`,
                }}
              >
                {items.map((item) => {
                  const v0 = item.variants[0];
                  const pType = getProductType(item);
                  const unlimited = v0 ? isVariantUnlimitedStock(item, v0) : false;
                  const avail = v0 ? Math.max(0, v0.stock - v0.reservedStock) : 0;
                  const digital = v0 ? getVariantFulfillmentMode(item, v0) === 'digital' : false;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-white border border-[#E5E7EB]">
                          <ProductPlateVisual product={item} lang={lang} />
                          <button
                            type="button"
                            onClick={() => setCompared(item, false)}
                            aria-label={`Remove ${item.titleEn}`}
                            className="absolute top-1.5 right-1.5 h-6 w-6 rounded-md bg-white/95 border border-[#E5E7EB] text-[#52525B] hover:text-[#18181B] flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div>
                          <p className="text-[11px] text-[#71717A] truncate">
                            {pType === 'book' && item.bookMeta
                              ? lang === 'bn'
                                ? item.bookMeta.authorNameBn
                                : item.bookMeta.authorName
                              : localizeSellerName(item.sellerName, undefined, lang)}
                          </p>
                          <h3 className="text-sm font-semibold text-[#18181B] line-clamp-2 mt-0.5">
                            {lang === 'bn' ? item.titleBn : item.titleEn}
                          </h3>
                        </div>

                        <dl className="divide-y divide-[#E5E7EB] text-xs pt-1">
                          <div className="py-1.5 flex justify-between gap-2">
                            <dt className="text-[#71717A]">{lang === 'bn' ? 'মূল্য' : 'Price'}</dt>
                            <dd className="font-semibold tabular-nums text-[#18181B]">
                              {v0 ? formatBdtPrice(v0.priceBdt, lang) : '—'}
                            </dd>
                          </div>
                          <div className="py-1.5 flex justify-between gap-2">
                            <dt className="text-[#71717A]">
                              {lang === 'bn' ? 'ধরন' : 'System'}
                            </dt>
                            <dd className="text-[#18181B]">
                              {lang === 'bn'
                                ? pType === 'book'
                                  ? 'বই ও ই-বুক'
                                  : pType === 'digital'
                                    ? 'ডিজিটাল'
                                    : 'ফিজিক্যাল'
                                : pType === 'book'
                                  ? 'Book & E-Book'
                                  : pType === 'digital'
                                    ? 'Digital'
                                    : 'Physical'}
                            </dd>
                          </div>
                          <div className="py-1.5 flex justify-between gap-2">
                            <dt className="text-[#71717A]">
                              {lang === 'bn' ? 'ভ্যারিয়েন্ট' : 'Options'}
                            </dt>
                            <dd className="text-[#18181B] tabular-nums">
                              {formatNumber(item.variants.length, lang)}
                            </dd>
                          </div>
                          <div className="py-1.5 flex justify-between gap-2">
                            <dt className="text-[#71717A]">
                              {lang === 'bn' ? 'মজুদ' : 'Stock'}
                            </dt>
                            <dd className="text-[#18181B]">
                              {unlimited
                                ? lang === 'bn'
                                  ? 'তাৎক্ষণিক'
                                  : 'Instant'
                                : avail > 0
                                  ? `${formatNumber(avail, lang)} ${lang === 'bn' ? 'টি' : 'left'}`
                                  : lang === 'bn'
                                    ? 'স্টক শেষ'
                                    : 'Sold out'}
                            </dd>
                          </div>
                          <div className="py-1.5 flex justify-between gap-2">
                            <dt className="text-[#71717A]">
                              {lang === 'bn' ? 'ডেলিভারি' : 'Delivery'}
                            </dt>
                            <dd className="text-[#18181B] text-right">
                              {digital
                                ? lang === 'bn'
                                  ? 'ফ্রি ডাউনলোড'
                                  : 'Free download'
                                : lang === 'bn'
                                  ? '২৪–৪৮ ঘণ্টা'
                                  : '24–48h'}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <button
                        type="button"
                        disabled={!v0 || (!unlimited && avail <= 0)}
                        onClick={() => {
                          if (v0) onAddToCart(item, v0.id);
                        }}
                        className="w-full h-8 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'ব্যাগে যোগ করুন' : 'Add to cart'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Category-Aware Authoritative Specification Comparison Table */}
              {compareMatrix && compareMatrix.rows.length > 0 && (
                <div className="mt-6 pt-5 border-t border-[#E5E7EB] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">
                        {lang === 'bn'
                          ? 'প্রযুক্তিগত স্পেসিফিকেশন তুলনা'
                          : 'Authoritative Specification Comparison'}
                      </h3>
                      {compareMatrix.mixedCategories && (
                        <p className="text-[11px] text-[#B45309] mt-0.5">
                          {lang === 'bn'
                            ? 'পণ্যগুলো ভিন্ন ক্যাটাগরির — অনুপস্থিত তথ্য "তথ্য নেই" হিসেবে দেখানো হয়েছে।'
                            : 'Products span different categories — missing fields are honestly marked Unknown.'}
                        </p>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18181B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={diffOnly}
                        onChange={(e) => setDiffOnly(e.target.checked)}
                      />
                      <span>
                        {lang === 'bn' ? 'শুধু পার্থক্য দেখান' : 'Highlight differences only'}
                      </span>
                    </label>
                  </div>

                  <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-[#FAFAF8] border-b border-[#E5E7EB]">
                          <th className="py-2.5 px-3 font-semibold text-[#52525B] w-44">
                            {lang === 'bn' ? 'স্পেসিফিকেশন' : 'Specification'}
                          </th>
                          {compareMatrix.products.map((p) => (
                            <th key={p.id} className="py-2.5 px-3 font-semibold text-[#18181B]">
                              {lang === 'bn' ? p.titleBn : p.titleEn}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {compareMatrix.rows
                          .filter((r) => !diffOnly || r.hasDifference)
                          .map((row) => (
                            <tr
                              key={row.attributeId}
                              className={row.hasDifference ? 'bg-[#FFFBEB]/60' : 'bg-white'}
                            >
                              <td className="py-2 px-3 font-medium text-[#52525B] border-r border-[#E5E7EB]">
                                {lang === 'bn' ? row.nameBn : row.nameEn}
                                {row.unit && (
                                  <span className="text-[10px] text-[#71717A] ml-1">
                                    ({row.unit})
                                  </span>
                                )}
                              </td>
                              {compareMatrix.products.map((p) => {
                                const cell = row.valuesByProductId[p.id];
                                const isUnknown = !cell || !cell.known;
                                return (
                                  <td
                                    key={p.id}
                                    className={`py-2 px-3 ${
                                      isUnknown
                                        ? 'text-[#71717A] italic'
                                        : 'text-[#18181B] font-medium'
                                    }`}
                                  >
                                    {isUnknown
                                      ? lang === 'bn'
                                        ? 'তথ্য নেই'
                                        : 'Unknown'
                                      : lang === 'bn'
                                        ? cell.displayBn
                                        : cell.displayEn}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </CompareContext.Provider>
  );
}
