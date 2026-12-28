import { useMemo, type MouseEvent } from 'react';
import { getProductType, type Language, type ProductRecord } from '../shared/commerce';
import { buildRoutePath, type AppRoute } from '../shared/router';
import {
  deriveProductCardPresentation,
  formatBdtPrice,
  getInitialVariantId,
  getProductCardLabels,
  isVariableProduct,
} from '../shared/productCardModel';
import { formatNumber, localizeSellerName } from '../shared/localeFormat';
import { deriveProductCardHint } from '../shared/categorySchemas';
import { ProductCard as UiProductCard } from '@/components/ui/product-card';
import { ProductPlateVisual } from './ProductPlateVisual';
import { useCompare } from './CompareContext';

interface ProductCardProps {
  product: ProductRecord;
  sellerSlug?: string;
  lang: Language;
  compact?: boolean;
  layout?: 'grid' | 'list';
  recentlyAddedKey: string | null;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow?: (product: ProductRecord, variantId: string) => void;
}

export function ProductCard({
  product,
  sellerSlug,
  lang,
  compact = false,
  layout = 'grid',
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: ProductCardProps) {
  const compare = useCompare();
  const initialVariantId = useMemo(() => getInitialVariantId(product), [product]);
  const hasVariants = isVariableProduct(product);

  const presentation = useMemo(
    () => deriveProductCardPresentation(product, initialVariantId, lang, true),
    [product, initialVariantId, lang]
  );

  const labels = useMemo(() => getProductCardLabels(lang), [lang]);
  const productType = getProductType(product);
  const isBook = productType === 'book';
  const title = lang === 'bn' ? product.titleBn : product.titleEn;

  const productRoute: AppRoute = { kind: 'product', slug: product.slug };
  const productHref = buildRoutePath(productRoute);

  const merchantInfo = useMemo<{ label: string; route?: AppRoute }>(() => {
    if (isBook && product.bookMeta) {
      return {
        label: lang === 'bn' ? product.bookMeta.authorNameBn : product.bookMeta.authorName,
        route: { kind: 'author', slug: product.bookMeta.authorSlug },
      };
    }
    if (sellerSlug) {
      return {
        label: localizeSellerName(product.sellerName, undefined, lang),
        route: { kind: 'vendor', slug: sellerSlug },
      };
    }
    return { label: localizeSellerName(product.sellerName, undefined, lang) };
  }, [isBook, lang, product.bookMeta, product.sellerName, sellerSlug]);

  const handleRouteClick = (route: AppRoute) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(route);
  };

  const cartState =
    recentlyAddedKey && recentlyAddedKey === `${product.id}:${initialVariantId}`
      ? 'added'
      : 'idle';

  const activeVariant =
    product.variants.find((v) => v.id === initialVariantId) || product.variants[0];

  // Adaptive single-line metadata hint per category vertical (or variant count for multi-variant SKUs)
  const optionsHint = hasVariants
    ? lang === 'bn'
      ? `${formatNumber(product.variants.length, 'bn')}টি ভ্যারিয়েশন`
      : `${formatNumber(product.variants.length, 'en')} options`
    : deriveProductCardHint(product, activeVariant, lang);

  return (
    <UiProductCard
      title={title}
      merchant={merchantInfo.label}
      merchantHref={merchantInfo.route ? buildRoutePath(merchantInfo.route) : undefined}
      onMerchantClick={merchantInfo.route ? handleRouteClick(merchantInfo.route) : undefined}
      href={productHref}
      onTitleClick={handleRouteClick(productRoute)}
      image={product.imageUrl ?? undefined}
      imageAlt={title}
      imageFallback={<ProductPlateVisual product={product} lang={lang} />}
      badge={presentation.badge}
      price={presentation.price}
      salePrice={presentation.salePrice}
      formatPrice={(amount) => formatBdtPrice(amount, lang)}
      locale={lang === 'bn' ? 'bn-BD' : 'en-US'}
      variants={[]}
      stock={presentation.stock}
      stockCount={presentation.stockCount}
      shipping={compact ? optionsHint : optionsHint ?? presentation.shipping}
      buyNowHref={hasVariants ? productHref : undefined}
      onBuyNowClick={hasVariants ? handleRouteClick(productRoute) : undefined}
      onAddToCart={
        !hasVariants && initialVariantId
          ? () => onAddToCart(product, initialVariantId)
          : undefined
      }
      onBuyNow={
        !hasVariants && initialVariantId
          ? () => {
              if (onBuyNow) {
                onBuyNow(product, initialVariantId);
              } else {
                onAddToCart(product, initialVariantId);
              }
            }
          : undefined
      }
      cartState={!hasVariants ? cartState : undefined}
      comparable={!compact && Boolean(compare)}
      compared={compare ? compare.isCompared(product.id) : undefined}
      onComparedChange={
        compare ? (checked) => compare.setCompared(product, checked) : undefined
      }
      layout={layout}
      compact={compact}
      labels={labels}
      className="h-full"
    />
  );
}
