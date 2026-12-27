import { useEffect, useState } from 'react';
import { Check, MapPin, ShieldCheck, Truck, X } from 'lucide-react';
import type { Language, ProductRecord } from '../shared/commerce';
import { CommerceCtaButton } from './CommerceCtaButton';
import { ProductPlateVisual } from './ProductPlateVisual';

interface ProductDetailModalProps {
  product: ProductRecord | null;
  lang: Language;
  onClose: () => void;
  onAddToCart: (product: ProductRecord, variantId: string, quantity: number) => void;
  onBuyNow: (product: ProductRecord, variantId: string, quantity: number) => void;
}

export function ProductDetailModal({
  product,
  lang,
  onClose,
  onAddToCart,
  onBuyNow,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (product?.variants[0]) {
      setSelectedVariantId(product.variants[0].id);
      setQuantity(1);
    }
  }, [product]);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const available = activeVariant ? activeVariant.stock - activeVariant.reservedStock : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-[#F7F8FA] border border-[#E5E7EB] rounded-md max-w-4xl w-full overflow-hidden my-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB] bg-white">
          <div className="text-xs text-[#52525B] flex items-center gap-2">
            <span>{lang === 'bn' ? product.categoryBn : product.categoryEn}</span>
            <span aria-hidden="true">/</span>
            <span className="text-[#18181B] font-medium">{product.sellerName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="p-1.5 text-[#52525B] hover:text-[#18181B] rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Sticky Product Media */}
          <div className="md:col-span-6 bg-[#F1F5F9] border-b md:border-b-0 md:border-r border-[#E5E7EB] aspect-[4/3] md:aspect-auto md:min-h-[380px]">
            <ProductPlateVisual product={product} />
          </div>

          {/* Right Contiguous Purchase Module */}
          <div className="md:col-span-6 p-6 bg-white flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-900 font-medium">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{product.sellerName}</span>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-500 font-normal">
                  {lang === 'bn' ? product.originBn : product.originEn}
                </span>
              </div>

              <h2
                id="pdp-title"
                className="font-editorial text-2xl font-bold text-zinc-900 mt-2 leading-snug"
              >
                {lang === 'bn' ? product.titleBn : product.titleEn}
              </h2>

              <p className="text-sm text-zinc-500 mt-2 leading-relaxed">
                {lang === 'bn' ? product.descriptionBn : product.descriptionEn}
              </p>

              {/* Price & Stock */}
              <div className="mt-5 pt-4 border-t border-zinc-200 flex items-baseline justify-between">
                <div className="tabular-nums">
                  <span className="text-2xl font-bold text-zinc-900">
                    ৳ {activeVariant?.priceBdt.toLocaleString()}
                  </span>
                  {activeVariant?.compareAtBdt && (
                    <span className="ml-2 text-sm text-zinc-400 line-through">
                      ৳ {activeVariant.compareAtBdt.toLocaleString()}
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono-tabular text-zinc-500">
                  {available > 0 ? `${available} units ready` : 'Out of stock'}
                </span>
              </div>

              {/* Variant Selector */}
              <div className="mt-5">
                <p className="text-xs font-medium text-zinc-500 mb-2">
                  {lang === 'bn' ? 'প্যাক / সংস্করণ নির্বাচন করুন' : 'Select Variant'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v) => {
                    const selected = v.id === activeVariant?.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'border-zinc-900 bg-zinc-900 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-900'
                        }`}
                      >
                        {lang === 'bn' ? v.labelBn : v.labelEn} — ৳{v.priceBdt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity Stepper */}
              <div className="mt-5 flex items-center gap-4">
                <span className="text-xs font-medium text-zinc-500">
                  {lang === 'bn' ? 'পরিমাণ' : 'Quantity'}
                </span>
                <div className="inline-flex items-center border border-zinc-200 rounded-lg">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3 py-1.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="px-3 py-1.5 text-sm font-mono-tabular">{quantity}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, available), q + 1))}
                    className="px-3 py-1.5 text-sm font-medium text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-zinc-200">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-zinc-700" aria-hidden="true" />
                  <span>Dhaka Metro ৳60 · Nationwide ৳120</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-zinc-700" aria-hidden="true" />
                  <span>COD Ready</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <CommerceCtaButton
                  variant="cart"
                  size="md"
                  fullWidth
                  disabled={available <= 0 || !activeVariant}
                  onClick={() => {
                    if (activeVariant) {
                      onAddToCart(product, activeVariant.id, quantity);
                      onClose();
                    }
                  }}
                >
                  <span>{lang === 'bn' ? 'ব্যাগে যোগ করুন' : 'Add to Cart'}</span>
                </CommerceCtaButton>
                <CommerceCtaButton
                  variant="buy"
                  size="md"
                  fullWidth
                  disabled={available <= 0 || !activeVariant}
                  onClick={() => {
                    if (activeVariant) {
                      onBuyNow(product, activeVariant.id, quantity);
                    }
                  }}
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}</span>
                </CommerceCtaButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
