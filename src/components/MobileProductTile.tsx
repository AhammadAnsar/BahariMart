import type { MouseEvent } from 'react';
import { Check, Heart } from 'lucide-react';
import {
  getProductType,
  isVariantUnlimitedStock,
  type Language,
  type ProductRecord,
} from '../shared/commerce';
import { buildRoutePath, type AppRoute } from '../shared/router';
import { getInitialVariantId, isVariableProduct } from '../shared/productCardModel';
import { formatCurrencyBdt, formatNumber } from '../shared/localeFormat';
import { formatMobileDiscountBadge } from '../shared/wishlist';
import { CommerceCtaButton, CommerceCtaLink } from './CommerceCtaButton';
import { ProductPlateVisual } from './ProductPlateVisual';
import { useWishlist } from './WishlistContext';

interface MobileProductTileProps {
  product: ProductRecord;
  lang: Language;
  recentlyAddedKey: string | null;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow?: (product: ProductRecord, variantId: string) => void;
}

export function MobileProductTile({
  product,
  lang,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: MobileProductTileProps) {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const saved = isWishlisted(product.id);
  const initialVariantId = getInitialVariantId(product);
  const hasVariants = isVariableProduct(product);
  const activeVariant =
    product.variants.find((v) => v.id === initialVariantId) || product.variants[0];
  const price = activeVariant?.priceBdt ?? 0;
  const compareAt = activeVariant?.compareAtBdt;
  const discountLabel = formatMobileDiscountBadge(price, compareAt, lang);
  const hasSale = Boolean(discountLabel);

  const isUnlimited = activeVariant ? isVariantUnlimitedStock(product, activeVariant) : false;
  const available = activeVariant ? activeVariant.stock - activeVariant.reservedStock : 0;
  const soldOut = !activeVariant || (!isUnlimited && available <= 0);
  const isAdded = Boolean(
    activeVariant && recentlyAddedKey === `${product.id}:${activeVariant.id}`
  );

  const title = lang === 'bn' ? product.titleBn : product.titleEn;
  const productType = getProductType(product);
  const metaText =
    productType === 'book' && product.bookMeta
      ? lang === 'bn'
        ? product.bookMeta.authorNameBn
        : product.bookMeta.authorName
      : lang === 'bn'
        ? product.categoryBn
        : product.categoryEn;

  const productRoute: AppRoute = { kind: 'product', slug: product.slug };
  const productHref = buildRoutePath(productRoute);

  const handleOpenProduct = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(productRoute);
  };

  const optionsLabel = hasVariants
    ? lang === 'bn'
      ? `${formatNumber(product.variants.length, 'bn')}টি অপশন`
      : `${formatNumber(product.variants.length, 'en')} options`
    : null;

  return (
    <article className="flex flex-col h-full min-w-0 group">
      {/* Rounded stone visual surface */}
      <div className="relative aspect-[4/4.2] w-full rounded-[20px] bg-[#ECEAE2] overflow-hidden">
        <a
          href={productHref}
          onClick={handleOpenProduct}
          aria-label={title}
          className="block w-full h-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C2E3F]"
        >
          <ProductPlateVisual product={product} lang={lang} />
        </a>

        {/* Subtle warm terracotta discount badge */}
        {discountLabel ? (
          <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#A84A20] text-white text-[10px] font-bold tracking-tight font-mono-tabular shadow-xs">
            {discountLabel}
          </span>
        ) : productType === 'digital' ? (
          <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#1C2E3F]/90 text-white text-[10px] font-semibold">
            {lang === 'bn' ? 'ডিজিটাল' : 'Digital'}
          </span>
        ) : null}

        {/* Circular Wishlist Heart Button */}
        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-pressed={saved}
          aria-label={
            saved
              ? lang === 'bn'
                ? `${title} পছন্দ থেকে সরান`
                : `Remove ${title} from saved`
              : lang === 'bn'
                ? `${title} পছন্দে রাখুন`
                : `Save ${title}`
          }
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 backdrop-blur-xs shadow-xs flex items-center justify-center transition-transform duration-150 active:scale-90 cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              saved ? 'text-[#B45324] fill-[#B45324]' : 'text-zinc-700'
            }`}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Uniform Clean Product Info */}
      <div className="pt-2.5 px-0.5 flex flex-col flex-1">
        <a
          href={productHref}
          onClick={handleOpenProduct}
          className="text-[13.5px] font-semibold text-zinc-900 leading-snug line-clamp-1 hover:underline"
        >
          {title}
        </a>

        <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
          <span
            className={`text-[14px] font-bold ${hasSale ? 'text-[#B45324]' : 'text-zinc-900'}`}
          >
            {formatCurrencyBdt(price, lang)}
          </span>
          {compareAt && compareAt > price && (
            <span className="text-[11.5px] text-zinc-400 line-through">
              {formatCurrencyBdt(compareAt, lang)}
            </span>
          )}
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
          <span className="truncate">{metaText}</span>
          {optionsLabel && (
            <span className="shrink-0 text-[10.5px] font-medium text-zinc-500">
              {optionsLabel}
            </span>
          )}
        </div>

        {/* Variable -> Single Buy Now (opens PDP); Simple -> Add to Cart + Buy Now */}
        <div className="mt-auto pt-2.5">
          {soldOut ? (
            <a
              href={productHref}
              onClick={handleOpenProduct}
              className="w-full h-8 px-3 rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500 text-[11px] font-semibold inline-flex items-center justify-center"
            >
              {lang === 'bn' ? 'স্টক শেষ' : 'Out of stock'}
            </a>
          ) : hasVariants ? (
            <CommerceCtaLink
              variant="buy"
              size="xs"
              fullWidth
              to={productRoute}
              onNavigate={onNavigate}
            >
              {lang === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}
            </CommerceCtaLink>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <CommerceCtaButton
                variant="cart"
                size="xs"
                fullWidth
                className="px-1.5 text-[10px]"
                onClick={() => activeVariant && onAddToCart(product, activeVariant.id)}
              >
                {isAdded ? (
                  <>
                    <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'যোগ' : 'Added'}</span>
                  </>
                ) : (
                  <span>{lang === 'bn' ? 'ব্যাগে যোগ' : 'Add Cart'}</span>
                )}
              </CommerceCtaButton>
              <CommerceCtaButton
                variant="buy"
                size="xs"
                fullWidth
                className="px-1.5 text-[10px]"
                onClick={() => {
                  if (!activeVariant) return;
                  if (onBuyNow) {
                    onBuyNow(product, activeVariant.id);
                  } else {
                    onAddToCart(product, activeVariant.id);
                  }
                }}
              >
                <span>{lang === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}</span>
              </CommerceCtaButton>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
