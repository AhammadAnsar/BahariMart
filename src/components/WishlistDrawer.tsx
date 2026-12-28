import { Heart, ShoppingBag, Trash2, X } from 'lucide-react';
import type { Language, ProductRecord } from '../shared/commerce';
import type { AppRoute } from '../shared/router';
import { getInitialVariantId } from '../shared/productCardModel';
import { formatCurrencyBdt, formatNumber } from '../shared/localeFormat';
import { useWishlist } from './WishlistContext';
import { ProductPlateVisual } from './ProductPlateVisual';

interface WishlistDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  products: ProductRecord[];
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
}

export function WishlistDrawer({
  open,
  onClose,
  lang,
  products,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: WishlistDrawerProps) {
  const { ids, toggleWishlist, clearWishlist } = useWishlist();

  if (!open) return null;

  const savedProducts = ids
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is ProductRecord => Boolean(p));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center md:justify-end bg-zinc-950/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'bn' ? 'পছন্দের তালিকা' : 'Saved items'}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full md:w-[420px] md:h-full max-h-[85vh] md:max-h-full bg-[#F3F2EE] md:bg-white rounded-t-[28px] md:rounded-none flex flex-col overflow-hidden shadow-2xl">
        {/* Mobile grab handle */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center">
          <span className="w-10 h-1 rounded-full bg-zinc-300" aria-hidden="true" />
        </div>

        <div className="px-5 py-3.5 border-b border-zinc-200/80 flex items-center justify-between gap-3 bg-white/70">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-[#B45309] fill-[#B45309]" aria-hidden="true" />
            <h2 className="text-base font-bold text-zinc-900">
              {lang === 'bn' ? 'পছন্দের তালিকা' : 'Saved Items'}
            </h2>
            <span className="text-xs font-mono-tabular text-zinc-500">
              ({formatNumber(savedProducts.length, lang)})
            </span>
          </div>
          <div className="flex items-center gap-2">
            {savedProducts.length > 0 && (
              <button
                type="button"
                onClick={clearWishlist}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 px-2 py-1 cursor-pointer"
              >
                {lang === 'bn' ? 'সব মুছুন' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close saved items'}
              className="w-9 h-9 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 hover:text-zinc-900 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {savedProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-zinc-200/70 p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#F3F2EE] mx-auto flex items-center justify-center text-zinc-400">
                <Heart className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-zinc-900">
                {lang === 'bn' ? 'এখনো কোনো পণ্য সেভ করা হয়নি' : 'No saved items yet'}
              </p>
              <p className="text-xs text-zinc-500">
                {lang === 'bn'
                  ? 'যেকোনো পণ্যের হার্ট আইকনে ট্যাপ করে পছন্দের তালিকায় রাখুন।'
                  : 'Tap the heart icon on any product to keep it here.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate({ kind: 'search', query: '' });
                }}
                className="inline-flex items-center justify-center px-5 h-10 rounded-full bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'পণ্য দেখুন' : 'Explore Shop'}
              </button>
            </div>
          ) : (
            savedProducts.map((product) => {
              const vId = getInitialVariantId(product);
              const activeVar = product.variants.find((v) => v.id === vId) || product.variants[0];
              const title = lang === 'bn' ? product.titleBn : product.titleEn;
              return (
                <div
                  key={product.id}
                  className="bg-white rounded-2xl border border-zinc-200/70 p-3 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate({ kind: 'product', slug: product.slug });
                    }}
                    className="w-18 h-18 rounded-xl overflow-hidden bg-[#ECEAE3] shrink-0 cursor-pointer"
                    aria-label={title}
                  >
                    <ProductPlateVisual product={product} lang={lang} />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate({ kind: 'product', slug: product.slug });
                        }}
                        className="text-left text-xs font-semibold text-zinc-900 line-clamp-1 hover:underline cursor-pointer"
                      >
                        {title}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWishlist(product.id)}
                        aria-label={lang === 'bn' ? `${title} সরান` : `Remove ${title}`}
                        className="p-1 text-zinc-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-sm font-bold text-[#B45309]">
                        {formatCurrencyBdt(activeVar?.priceBdt ?? 0, lang)}
                      </span>
                      {activeVar?.compareAtBdt && activeVar.compareAtBdt > activeVar.priceBdt && (
                        <span className="text-[11px] text-zinc-400 line-through">
                          {formatCurrencyBdt(activeVar.compareAtBdt, lang)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (vId) onAddToCart(product, vId);
                        }}
                        className="flex-1 h-8 rounded-full border border-zinc-200 bg-[#F3F2EE] text-zinc-900 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'ব্যাগে যোগ' : 'Add'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (vId) {
                            onClose();
                            onBuyNow(product, vId);
                          }
                        }}
                        className="flex-1 h-8 rounded-full bg-zinc-900 text-white text-[11px] font-semibold inline-flex items-center justify-center cursor-pointer"
                      >
                        {lang === 'bn' ? 'কিনুন' : 'Buy now'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
