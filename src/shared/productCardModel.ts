import {
  FREE_DELIVERY_THRESHOLD_BDT,
  getProductType,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  type Language,
  type ProductRecord,
  type ProductVariant,
} from './commerce';
import { formatCurrencyBdt, formatNumber, localizeFileFormat } from './localeFormat';
import type {
  ProductCardLabels,
  ProductStock,
  ProductVariantGroup,
} from '@/components/ui/product-card';

export interface DerivedCardPresentation {
  variantGroupName: string;
  variantGroups: ProductVariantGroup[];
  activeVariant: ProductVariant | null;
  price: number | undefined;
  salePrice: number | undefined;
  stock: ProductStock;
  stockCount: number | undefined;
  shipping: string;
  badge: string | undefined;
}

export function getProductCardLabels(lang: Language): ProductCardLabels {
  if (lang === 'bn') {
    return {
      inStock: 'স্টকে আছে',
      lowStock: 'সীমিত মজুদ',
      onlyLeft: (count) => `মাত্র ${formatNumber(count, 'bn')}টি বাকি`,
      outOfStock: 'স্টক শেষ',
      preorder: 'প্রি-অর্ডার',
      soldOutOption: (option) => `${option}, স্টক শেষ`,
      rated: 'রেটিং',
      reviews: 'রিভিউ',
      salePrice: 'ছাড়ের মূল্য',
      regularPrice: 'নিয়মিত মূল্য',
      percentOff: (percent) => `${formatNumber(percent, 'bn')}% ছাড়`,
      compare: 'তুলনা',
      addToCart: 'ব্যাগে যোগ',
      buyNow: 'এখনই কিনুন',
      selectOption: (group) => `${group} বাছাই করুন`,
      adding: 'যোগ হচ্ছে',
      addedToCart: 'যোগ হয়েছে',
      addingToCart: 'ব্যাগে যোগ হচ্ছে',
      addAnother: 'ব্যাগে যোগ হয়েছে, আরও যোগ করুন',
      addedAnnouncement: (title) => `${title} ব্যাগে যোগ করা হয়েছে`,
      cartError: 'যোগ করা যায়নি। একটু পরে আবার চেষ্টা করুন।',
      unavailable: 'পণ্যটি পাওয়া যাচ্ছে না',
      retry: 'আবার চেষ্টা করুন',
      noProduct: 'কোনো পণ্য পাওয়া যায়নি',
      noMatch: 'ফিল্টার পরিবর্তন করে আবার চেষ্টা করুন।',
    };
  }

  return {
    inStock: 'In stock',
    lowStock: 'Low stock',
    onlyLeft: (count) => `Only ${count} left`,
    outOfStock: 'Out of stock',
    preorder: 'Pre-order',
    soldOutOption: (option) => `${option}, sold out`,
    rated: 'Rated',
    reviews: 'reviews',
    salePrice: 'Sale price',
    regularPrice: 'Regular price',
    percentOff: (percent) => `${percent}% off`,
    compare: 'Compare',
    addToCart: 'Add to cart',
    buyNow: 'Buy now',
    selectOption: (group) => `Select ${group.replace(/\s*\(.*\)$/, '').toLowerCase()}`,
    adding: 'Adding',
    addedToCart: 'Added to cart',
    addingToCart: 'Adding to cart',
    addAnother: 'Added to cart, add another',
    addedAnnouncement: (title) => `${title} added to cart`,
    cartError: 'Could not add item. Please try again.',
    unavailable: 'Product unavailable',
    retry: 'Try again',
    noProduct: 'No product found',
    noMatch: 'Nothing matched. Try adjusting your filters.',
  };
}

export function formatBdtPrice(amount: number, lang: Language = 'en'): string {
  return formatCurrencyBdt(amount, lang);
}

export function isVariableProduct(product: Pick<ProductRecord, 'variants'>): boolean {
  return (product.variants?.length ?? 0) > 1;
}

export function getInitialVariantId(product: ProductRecord): string {
  const firstAvailable = product.variants.find(
    (v) => isVariantUnlimitedStock(product, v) || v.stock - v.reservedStock > 0
  );
  return firstAvailable?.id ?? product.variants[0]?.id ?? '';
}

export function deriveProductCardPresentation(
  product: ProductRecord,
  selectedVariantId: string,
  lang: Language,
  compact = false
): DerivedCardPresentation {
  const productType = getProductType(product);
  const isBook = productType === 'book';
  const isDigital = productType === 'digital';

  const variantGroupName = isBook
    ? lang === 'bn'
      ? 'ফরম্যাট'
      : 'Format'
    : lang === 'bn'
      ? 'ভ্যারিয়েন্ট'
      : 'Option';

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0] ?? null;

  const variantGroups: ProductVariantGroup[] =
    !compact && product.variants.length > 1
      ? [
          {
            name: variantGroupName,
            options: product.variants.map((v) => {
              const unlimited = isVariantUnlimitedStock(product, v);
              const availCount = Math.max(0, v.stock - v.reservedStock);
              return {
                value: v.id,
                label: lang === 'bn' ? v.labelBn : v.labelEn,
                available: unlimited || availCount > 0,
              };
            }),
          },
        ]
      : [];

  const isActiveDigital = activeVariant
    ? getVariantFulfillmentMode(product, activeVariant) === 'digital'
    : isDigital;
  const isUnlimited = activeVariant ? isVariantUnlimitedStock(product, activeVariant) : false;
  const available = activeVariant ? Math.max(0, activeVariant.stock - activeVariant.reservedStock) : 0;

  let stock: ProductStock = 'in-stock';
  let stockCount: number | undefined;
  if (!activeVariant || (!isUnlimited && available <= 0)) {
    stock = 'out-of-stock';
  } else if (!isUnlimited && available <= 5) {
    stock = 'low-stock';
    stockCount = available;
  }

  // Price mapping for UiProductCard: `price` is regular price, `salePrice` is discounted price
  const hasCompareAt =
    activeVariant?.compareAtBdt !== undefined &&
    activeVariant.compareAtBdt > activeVariant.priceBdt;

  const price = activeVariant
    ? hasCompareAt
      ? activeVariant.compareAtBdt
      : activeVariant.priceBdt
    : undefined;
  const salePrice = activeVariant && hasCompareAt ? activeVariant.priceBdt : undefined;

  const shipping = isActiveDigital
    ? lang === 'bn'
      ? 'তাৎক্ষণিক ডাউনলোড · ৳০ শিপিং'
      : 'Instant download · Free shipping'
    : activeVariant && activeVariant.priceBdt >= FREE_DELIVERY_THRESHOLD_BDT
      ? lang === 'bn'
        ? 'ফ্রি হোম ডেলিভারি'
        : 'Free home delivery'
      : lang === 'bn'
        ? 'ঢাকায় ২৪–৪৮ ঘণ্টা'
        : '24–48h Dhaka delivery';

  const hasEbookVariant =
    isBook && product.variants.some((v) => getVariantFulfillmentMode(product, v) === 'digital');

  let badge: string | undefined;
  if (isDigital) {
    const rawFmt = product.digitalMeta?.fileFormat?.split(/[+/ ]/)[0] ?? 'DIGITAL';
    badge =
      lang === 'bn'
        ? localizeFileFormat(product.digitalMeta?.fileFormat, 'bn')
        : `Digital · ${rawFmt}`;
  } else if (hasEbookVariant) {
    badge = lang === 'bn' ? 'প্রিন্ট + ই-বুক' : 'Print + E-Book';
  } else if (product.featuredRank > 0 && product.featuredRank <= 3) {
    badge = lang === 'bn' ? 'বেস্টসেলার' : 'Bestseller';
  }

  return {
    variantGroupName,
    variantGroups,
    activeVariant,
    price,
    salePrice,
    stock,
    stockCount,
    shipping,
    badge,
  };
}
