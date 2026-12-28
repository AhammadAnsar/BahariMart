import { allocateProRataInteger } from './money';

export type Language = 'bn' | 'en';

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PACKED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'RETURN_REQUESTED'
  | 'REFUNDED'
  | 'CANCELLED';

export type PaymentMethod = 'COD' | 'BKASH' | 'NAGAD' | 'SSLCOMMERZ';

export type BangladeshDivision =
  | 'Dhaka Metro'
  | 'Dhaka Sub-Urban'
  | 'Chattogram'
  | 'Sylhet'
  | 'Rajshahi'
  | 'Khulna'
  | 'Barishal'
  | 'Rangpur'
  | 'Mymensingh';

export type ProductType = 'book' | 'digital' | 'physical';

export type FulfillmentMode = 'physical' | 'digital';

export type VariantFormatKind = 'printed' | 'ebook' | 'download' | 'standard';

export type CartComposition = 'PHYSICAL_ONLY' | 'DIGITAL_ONLY' | 'HYBRID';

export interface BookPreviewPage {
  title: string;
  content: string;
}

export interface BookMeta {
  authorName: string;
  authorNameBn: string;
  authorSlug: string;
  authorBioEn?: string;
  authorBioBn?: string;
  publisherName: string;
  publisherNameBn: string;
  publisherSlug: string;
  publisherDescEn?: string;
  publisherDescBn?: string;
  isbn: string;
  pages: number;
  edition: string;
  language: string;
  binding: string;
  previewPages: BookPreviewPage[];
}

export interface DigitalMeta {
  fileFormat: string;
  fileSizeMb: number;
  version: string;
  compatibility: string;
  licenseType: string;
  downloadFileName: string;
  sampleNotes?: string;
}

export interface PhysicalMeta {
  weightLabel?: string;
  warrantyText?: string;
  returnPolicyDays?: number;
}

export interface DigitalDeliverableRecord {
  itemId: string;
  productId: string;
  variantId: string;
  sku: string;
  titleEn: string;
  titleBn: string;
  variantLabelEn: string;
  variantLabelBn: string;
  productType: ProductType;
  fileFormat: string;
  fileSizeMb: number;
  fileName: string;
  unlocked: boolean;
}

export interface ProductVariant {
  id: string;
  sku: string;
  labelEn: string;
  labelBn: string;
  priceBdt: number;
  compareAtBdt?: number;
  stock: number;
  reservedStock: number;
  weightGrams: number;
  fulfillmentMode?: FulfillmentMode;
  formatKind?: VariantFormatKind;
  unlimitedStock?: boolean;
  fileFormat?: string;
  fileSizeMb?: number;
  downloadFileName?: string;
}

export type ProductPageLayout = 'standard' | 'landing';

export interface ProductLandingTrustItem {
  labelBn: string;
  labelEn: string;
}

export interface ProductLandingFeatureItem {
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
}

export interface ProductLandingSpecItem {
  labelBn: string;
  labelEn: string;
  valueBn: string;
  valueEn: string;
}

export interface ProductLandingFaqItem {
  qBn: string;
  qEn: string;
  aBn: string;
  aEn: string;
}

export interface ProductLandingComparison {
  titleBn?: string;
  titleEn?: string;
  subtitleBn?: string;
  subtitleEn?: string;
  oldLabelBn?: string;
  oldLabelEn?: string;
  newLabelBn?: string;
  newLabelEn?: string;
  oldPointsBn?: string[];
  oldPointsEn?: string[];
  newPointsBn?: string[];
  newPointsEn?: string[];
}

export interface ProductLandingConfig {
  eyebrowBn?: string;
  eyebrowEn?: string;
  headlineBn?: string;
  headlineEn?: string;
  headlineAccentBn?: string;
  headlineAccentEn?: string;
  subheadlineBn?: string;
  subheadlineEn?: string;
  videoUrl?: string;
  videoTitleBn?: string;
  videoTitleEn?: string;
  galleryImages?: string[];
  trustHighlights?: ProductLandingTrustItem[];
  featureSectionTitleBn?: string;
  featureSectionTitleEn?: string;
  features?: ProductLandingFeatureItem[];
  specs?: ProductLandingSpecItem[];
  comparison?: ProductLandingComparison;
  faqs?: ProductLandingFaqItem[];
  orderSectionTitleBn?: string;
  orderSectionTitleEn?: string;
  orderSectionSubtitleBn?: string;
  orderSectionSubtitleEn?: string;
  whatsappNumber?: string;
}

export interface ProductRecord {
  id: string;
  slug: string;
  sellerId: string;
  sellerName: string;
  productType?: ProductType;
  pageLayout?: ProductPageLayout;
  landingConfig?: ProductLandingConfig;
  categorySlug: string;
  categoryEn: string;
  categoryBn: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  originEn: string;
  originBn: string;
  imageUrl: string | null;
  plateKind?: 'ghee' | 'pickle' | 'default';
  keywords: string[];
  tagIds?: string[];
  topicIds?: string[];
  brandId?: string | null;
  attributeIds?: string[];
  sizeGuideId?: string | null;
  featuredRank: number;
  active: boolean;
  variants: ProductVariant[];
  bookMeta?: BookMeta;
  digitalMeta?: DigitalMeta;
  physicalMeta?: PhysicalMeta;
  createdAt: string;
}

export interface SellerRecord {
  id: string;
  slug: string;
  storeName: string;
  storeNameBn: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  commissionRatePct: number;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  verified: boolean;
  logoUrl?: string;
  joinedAt: string;
}

export interface CartItemInput {
  productId: string;
  variantId: string;
  quantity: number;
  sellerOfferId?: string;
}

export interface VendorSplitLine {
  productId: string;
  variantId: string;
  sellerOfferId?: string;
  sku: string;
  titleEn: string;
  titleBn: string;
  variantLabelEn: string;
  variantLabelBn: string;
  unitPriceBdt: number;
  quantity: number;
  lineTotalBdt: number;
  productType: ProductType;
  fulfillmentMode: FulfillmentMode;
  formatKind: VariantFormatKind;
  downloadable: boolean;
  fileFormat?: string;
  fileSizeMb?: number;
  downloadFileName?: string;
}

export interface VendorSubOrderQuote {
  sellerId: string;
  sellerName: string;
  commissionRatePct: number;
  subtotalBdt: number;
  promoShareBdt: number;
  commissionAmountBdt: number;
  netSellerPayoutBdt: number;
  hasPhysicalItems: boolean;
  hasDigitalItems: boolean;
  fulfillmentType: 'PHYSICAL' | 'DIGITAL' | 'HYBRID';
  items: VendorSplitLine[];
}

export interface CheckoutQuoteResult {
  subtotalBdt: number;
  physicalSubtotalBdt: number;
  digitalSubtotalBdt: number;
  promoDiscountBdt: number;
  promoCodeApplied: string | null;
  taxAmountBdt?: number;
  inclusiveTaxBdt?: number;
  appliedTaxRuleNames?: string[];
  deliveryFeeBdt: number;
  shippingZoneName?: string;
  freeDeliveryApplied: boolean;
  freeDeliveryThresholdBdt: number;
  totalPayableBdt: number;
  estimatedDays: string;
  hasPhysicalItems: boolean;
  hasDigitalItems: boolean;
  cartComposition: CartComposition;
  requiresShippingAddress: boolean;
  allowedPaymentMethods: PaymentMethod[];
  vendorSplits: VendorSubOrderQuote[];
}

export function getProductType(
  product: Pick<ProductRecord, 'productType' | 'categorySlug' | 'titleEn' | 'titleBn'>
): ProductType {
  if (product.productType === 'book' || product.productType === 'digital' || product.productType === 'physical') {
    return product.productType;
  }
  const cat = (product.categorySlug || '').toLowerCase();
  if (cat === 'books' || cat.includes('book')) return 'book';
  if (cat === 'documents-forms' || cat === 'e-products' || cat.includes('digital')) return 'digital';
  const title = `${product.titleEn || ''} ${product.titleBn || ''}`.toLowerCase();
  if (
    title.includes('ebook') ||
    title.includes('e-book') ||
    title.includes('template') ||
    title.includes('mpo') ||
    title.includes('এমপিও')
  ) {
    return 'digital';
  }
  return 'physical';
}

/**
 * Single authoritative publishability gate (D02):
 * A product is publicly visible / purchasable only when it is active AND its owning seller is ACTIVE.
 */
export function isProductPublishable(
  product: ProductRecord | null | undefined,
  sellers?: SellerRecord[]
): boolean {
  if (!product || !product.active) return false;
  if (Array.isArray(sellers) && sellers.length > 0) {
    const seller = sellers.find((s) => s.id === product.sellerId);
    if (!seller || seller.status !== 'ACTIVE') return false;
  }
  return true;
}

export function getVariantFulfillmentMode(
  product: Pick<ProductRecord, 'productType' | 'categorySlug' | 'titleEn' | 'titleBn'>,
  variant: ProductVariant
): FulfillmentMode {
  if (variant.fulfillmentMode === 'digital' || variant.fulfillmentMode === 'physical') {
    return variant.fulfillmentMode;
  }
  if (variant.formatKind === 'ebook' || variant.formatKind === 'download') {
    return 'digital';
  }
  const type = getProductType(product);
  if (type === 'digital') return 'digital';
  const label = `${variant.labelEn} ${variant.labelBn}`.toLowerCase();
  if (label.includes('e-book') || label.includes('ebook') || label.includes('ই-বুক') || label.includes('digital')) {
    return 'digital';
  }
  return 'physical';
}

export function getVariantFormatKind(
  product: Pick<ProductRecord, 'productType' | 'categorySlug' | 'titleEn' | 'titleBn'>,
  variant: ProductVariant
): VariantFormatKind {
  if (variant.formatKind) return variant.formatKind;
  const type = getProductType(product);
  const mode = getVariantFulfillmentMode(product, variant);
  if (type === 'book') {
    return mode === 'digital' ? 'ebook' : 'printed';
  }
  if (type === 'digital' || mode === 'digital') {
    return 'download';
  }
  return 'standard';
}

export function isVariantUnlimitedStock(
  product: Pick<ProductRecord, 'productType' | 'categorySlug' | 'titleEn' | 'titleBn'>,
  variant: ProductVariant
): boolean {
  if (typeof variant.unlimitedStock === 'boolean') return variant.unlimitedStock;
  return getVariantFulfillmentMode(product, variant) === 'digital';
}

export function sanitizeDownloadFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '');
  return cleaned || 'baharimart-digital-download.txt';
}

const BANGLISH_SYNONYM_MAP: Record<string, string[]> = {
  modhu: ['মধু', 'honey', 'sundarbans', 'khalisha', 'সুন্দরবন'],
  madhu: ['মধু', 'honey'],
  honey: ['মধু', 'modhu', 'sundarbans'],
  tel: ['তেল', 'oil', 'mustard', 'সরিষা', 'ghani'],
  shorisha: ['সরিষা', 'mustard', 'oil', 'তেল'],
  sorisha: ['সরিষা', 'mustard', 'oil', 'তেল'],
  mustard: ['সরিষা', 'shorisha', 'তেল', 'ghani'],
  khejur: ['খেজুর', 'dates', 'medjool'],
  dates: ['খেজুর', 'khejur', 'medjool'],
  boi: ['বই', 'book', 'books', 'literature', 'সাহিত্য', 'উপন্যাস'],
  book: ['বই', 'boi', 'সাহিত্য'],
  books: ['বই', 'boi', 'সাহিত্য'],
  uponnash: ['উপন্যাস', 'novel', 'বই', 'book'],
  novel: ['উপন্যাস', 'uponnash', 'বই'],
  cha: ['চা', 'tea', 'sylhet', 'সিলেট'],
  tea: ['চা', 'cha', 'sylhet'],
  ghee: ['ঘি', 'ghi', 'bogura', 'বগুড়া', 'dairy'],
  ghi: ['ঘি', 'ghee', 'বগুড়া'],
  achar: ['আচার', 'pickle', 'mango', 'আম', 'rajshahi'],
  pickle: ['আচার', 'achar', 'আম'],
  aam: ['আম', 'mango', 'achar'],
  chal: ['চাল', 'rice', 'chinigura', 'চিনিগুঁড়া'],
  gur: ['গুড়', 'jaggery', 'patali', 'পাটালি'],
  masala: ['মসলা', 'moshla', 'spice', 'spices'],
  moshla: ['মসলা', 'masala', 'spice'],
  panjabi: ['পাঞ্জাবি', 'punjabi', 'fashion'],
  sharee: ['শাড়ি', 'saree', 'jamdani', 'জামদানি'],
  saree: ['শাড়ি', 'sharee', 'jamdani'],
  ebook: ['ই-বুক', 'pdf', 'epub', 'digital', 'ডিজিটাল'],
  digital: ['ডিজিটাল', 'ebook', 'template', 'download'],
  laptop: ['ল্যাপটপ', 'computer', 'electronics'],
  mobile: ['মোবাইল', 'phone', 'smartphone'],
  watch: ['ঘড়ি', 'ghori', 'smartwatch'],
  headphone: ['হেডফোন', 'earbuds', 'audio'],
};

const BENGALI_TO_LATIN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeSearchQuery(raw: string): string {
  const nfc = raw
    .normalize('NFC')
    .replace(/[০-৯]/g, (ch) => BENGALI_TO_LATIN_DIGITS[ch] ?? ch);
  return nfc
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ');
}

export function expandBengaliBanglishTerms(rawQuery: string): string[] {
  const normalized = normalizeSearchQuery(rawQuery);
  if (!normalized) return [];

  const tokens = normalized.split(' ').filter(Boolean);
  const expanded = new Set<string>(tokens);

  for (const token of tokens) {
    const mapped = BANGLISH_SYNONYM_MAP[token];
    if (mapped) {
      for (const term of mapped) expanded.add(term.toLowerCase());
    }
    for (const [banglishKey, synonyms] of Object.entries(BANGLISH_SYNONYM_MAP)) {
      if (synonyms.some((s) => s.toLowerCase() === token)) {
        expanded.add(banglishKey);
        for (const s of synonyms) expanded.add(s.toLowerCase());
      }
    }
  }

  return Array.from(expanded);
}

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= bl; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[bl];
}

export function scoreCatalogMatch(product: ProductRecord, rawQuery: string): number {
  const normalized = normalizeSearchQuery(rawQuery);
  if (!normalized) return 1;

  const compactQuery = normalized.replace(/[\s-]+/g, '');
  const variantSkus = (product.variants || []).map((v) => normalizeSearchQuery(v.sku || ''));
  const normalizedIsbn = product.bookMeta?.isbn
    ? normalizeSearchQuery(product.bookMeta.isbn).replace(/[\s-]+/g, '')
    : '';

  // Exact SKU or ISBN match gets top priority
  if (
    compactQuery.length >= 3 &&
    ((normalizedIsbn && normalizedIsbn === compactQuery) ||
      variantSkus.some((sku) => sku && sku.replace(/[\s-]+/g, '') === compactQuery))
  ) {
    return 250;
  }

  const terms = expandBengaliBanglishTerms(normalized);
  const haystackTitle = normalizeSearchQuery(`${product.titleEn} ${product.titleBn}`);
  const bookParts = product.bookMeta
    ? `${product.bookMeta.authorName} ${product.bookMeta.authorNameBn} ${product.bookMeta.publisherName} ${product.bookMeta.publisherNameBn} ${product.bookMeta.isbn}`
    : '';
  const digitalParts = product.digitalMeta
    ? `${product.digitalMeta.fileFormat} ${product.digitalMeta.compatibility} ${product.digitalMeta.licenseType}`
    : '';
  const skuParts = variantSkus.join(' ');
  const haystackMeta = normalizeSearchQuery(
    `${product.subtitleEn} ${product.subtitleBn} ${product.categoryEn} ${product.categoryBn} ${product.originEn} ${product.originBn} ${product.sellerName} ${bookParts} ${digitalParts} ${skuParts} ${(product.keywords || []).join(' ')}`
  );

  let score = 0;

  if (haystackTitle.includes(normalized)) score += 110;
  if (haystackMeta.includes(normalized)) score += 50;

  for (const term of terms) {
    if (haystackTitle.includes(term)) score += 36;
    else if (haystackMeta.includes(term)) score += 18;
  }

  // Bounded typo tolerance (edit distance <= 1 for 4-6 char tokens, <= 2 for >= 7 char tokens)
  if (score === 0) {
    const queryTokens = normalized.split(' ').filter((t) => t.length >= 4);
    if (queryTokens.length > 0) {
      const candidateWords = Array.from(
        new Set(
          `${haystackTitle} ${haystackMeta}`
            .split(' ')
            .filter((w) => w.length >= 4)
        )
      );
      for (const qt of queryTokens) {
        const maxDist = qt.length >= 7 ? 2 : 1;
        let bestDist = maxDist + 1;
        for (const word of candidateWords) {
          if (Math.abs(word.length - qt.length) > maxDist) continue;
          const d = boundedLevenshtein(qt, word, maxDist);
          if (d < bestDist) {
            bestDist = d;
            if (d === 1) break;
          }
        }
        if (bestDist <= maxDist) {
          score += bestDist === 1 ? 16 : 10;
        }
      }
    }
  }

  return score;
}

export const FREE_DELIVERY_THRESHOLD_BDT = 1500;

export function calculateDeliveryFee(
  division: BangladeshDivision | string,
  subtotalAfterPromoBdt: number
): { feeBdt: number; freeDeliveryApplied: boolean; estimatedDays: string } {
  const normalized = division.trim();
  const isDhakaMetro = normalized === 'Dhaka Metro';
  const isSubUrban = normalized === 'Dhaka Sub-Urban';

  const baseFee = isDhakaMetro ? 60 : isSubUrban ? 90 : 120;
  const estimatedDays = isDhakaMetro ? '1-2 business days' : isSubUrban ? '2-3 business days' : '3-5 business days';

  if (subtotalAfterPromoBdt >= FREE_DELIVERY_THRESHOLD_BDT) {
    return { feeBdt: 0, freeDeliveryApplied: true, estimatedDays };
  }

  return { feeBdt: baseFee, freeDeliveryApplied: false, estimatedDays };
}

export function calculateCommissionBreakdown(
  grossSubtotalBdt: number,
  promoShareBdt: number,
  commissionRatePct: number
): { commissionAmountBdt: number; netSellerPayoutBdt: number } {
  const netMerchandise = Math.max(0, grossSubtotalBdt - promoShareBdt);
  const commissionAmountBdt = Math.round((netMerchandise * commissionRatePct) / 100);
  const netSellerPayoutBdt = Math.max(0, netMerchandise - commissionAmountBdt);
  return { commissionAmountBdt, netSellerPayoutBdt };
}

export interface DynamicOfferRule {
  id: string;
  code: string;
  discountType: 'FIXED' | 'PERCENT';
  discountValue: number;
  minOrderBdt: number;
  maxDiscountBdt: number | null;
  appliesToProductType: 'all' | ProductType;
  productIds: string[];
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
}

export interface QuoteDynamicOptions {
  shippingZones?: Array<{
    id: string;
    name: string;
    regions: string[];
    baseFeeBdt: number;
    freeOverBdt: number;
    estimatedDays: string;
    codAllowed: boolean;
    active: boolean;
    sortOrder: number;
  }>;
  taxRules?: Array<{
    id: string;
    name: string;
    ratePct: number;
    appliesTo: 'all' | ProductType;
    division: string;
    taxInclusive: boolean;
    enabled: boolean;
  }>;
  enabledPaymentMethods?: PaymentMethod[];
  sellerOffers?: Array<{
    id: string;
    productId: string;
    variantId: string | null;
    sellerId: string;
    pricePoisha: number;
    stock: number;
    reservedStock: number;
    unlimitedStock?: boolean;
    status: string;
  }>;
  externalPromoOverride?: {
    discountBdt: number;
    shippingDiscountBdt?: number;
    codeApplied: string | null;
    eligibleProductIds?: string[];
  };
}

export function splitCartIntoVendorOrders(
  cartItems: CartItemInput[],
  products: ProductRecord[],
  sellers: SellerRecord[],
  division: BangladeshDivision | string,
  promoCode?: string,
  activeOffers?: DynamicOfferRule[],
  options?: QuoteDynamicOptions
): CheckoutQuoteResult {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const sellerMap = new Map(sellers.map((s) => [s.id, s]));

  const grouped = new Map<string, VendorSplitLine[]>();
  let subtotalBdt = 0;
  let physicalSubtotalBdt = 0;
  let digitalSubtotalBdt = 0;
  let hasPhysicalItems = false;
  let hasDigitalItems = false;

  const sellerOfferMap = new Map(
    (options?.sellerOffers ?? []).map((o) => [o.id, o])
  );

  // Aggregate duplicate (productId, variantId, sellerOfferId) lines before stock checks (MED-01)
  const aggregatedMap = new Map<string, CartItemInput>();
  for (const rawItem of cartItems) {
    if (!Number.isInteger(rawItem.quantity) || rawItem.quantity <= 0 || rawItem.quantity > 100) {
      throw new Error(`Invalid quantity for variant ${rawItem.variantId} (must be between 1 and 100)`);
    }
    const cleanOfferId =
      typeof rawItem.sellerOfferId === 'string' && rawItem.sellerOfferId.trim()
        ? rawItem.sellerOfferId.trim()
        : undefined;
    const key = `${rawItem.productId}::${rawItem.variantId}::${cleanOfferId ?? ''}`;
    const existing = aggregatedMap.get(key);
    if (existing) {
      const nextQty = existing.quantity + rawItem.quantity;
      if (nextQty > 100) {
        throw new Error(`Maximum quantity (100) exceeded for variant ${rawItem.variantId}`);
      }
      existing.quantity = nextQty;
    } else {
      aggregatedMap.set(key, {
        productId: rawItem.productId,
        variantId: rawItem.variantId,
        quantity: rawItem.quantity,
        ...(cleanOfferId ? { sellerOfferId: cleanOfferId } : {}),
      });
    }
  }

  for (const item of aggregatedMap.values()) {
    const product = productMap.get(item.productId);
    if (!product || !product.active) {
      throw new Error(`Product ${item.productId} is unavailable`);
    }
    const variant = product.variants.find((v) => v.id === item.variantId);
    if (!variant) {
      throw new Error(`Variant ${item.variantId} not found`);
    }

    let effectiveSellerId = product.sellerId;
    let effectiveUnitPriceBdt = variant.priceBdt;

    const productType = getProductType(product);
    const fulfillmentMode = getVariantFulfillmentMode(product, variant);
    const formatKind = getVariantFormatKind(product, variant);
    const unlimited = isVariantUnlimitedStock(product, variant);

    if (item.sellerOfferId) {
      const offer = sellerOfferMap.get(item.sellerOfferId);
      if (
        !offer ||
        offer.status !== 'ACTIVE' ||
        offer.productId !== product.id ||
        (offer.variantId !== null && offer.variantId !== variant.id)
      ) {
        throw new Error(`Selected seller offer ${item.sellerOfferId} is unavailable`);
      }
      const offerSeller = sellerMap.get(offer.sellerId);
      if (sellers.length > 0 && (!offerSeller || offerSeller.status !== 'ACTIVE')) {
        throw new Error(`Selected seller is currently unavailable for orders`);
      }
      const offerAvailable = offer.stock - offer.reservedStock;
      if (!unlimited && !offer.unlimitedStock && offerAvailable < item.quantity) {
        throw new Error(`Insufficient stock for selected seller offer on ${product.titleEn} (${variant.labelEn})`);
      }
      effectiveSellerId = offer.sellerId;
      effectiveUnitPriceBdt = Math.max(1, Math.round(offer.pricePoisha / 100));
    } else {
      const seller = sellerMap.get(product.sellerId);
      if (sellers.length > 0 && (!seller || seller.status !== 'ACTIVE')) {
        throw new Error(`Vendor "${seller?.storeName || product.sellerName}" is currently unavailable for orders`);
      }
      if (!unlimited) {
        const available = variant.stock - variant.reservedStock;
        if (available < item.quantity) {
          throw new Error(`Insufficient stock for ${product.titleEn} (${variant.labelEn})`);
        }
      }
    }

    const lineTotalBdt = effectiveUnitPriceBdt * item.quantity;
    subtotalBdt += lineTotalBdt;

    if (fulfillmentMode === 'digital') {
      hasDigitalItems = true;
      digitalSubtotalBdt += lineTotalBdt;
    } else {
      hasPhysicalItems = true;
      physicalSubtotalBdt += lineTotalBdt;
    }

    const downloadFileName =
      fulfillmentMode === 'digital'
        ? sanitizeDownloadFilename(
            variant.downloadFileName ||
              product.digitalMeta?.downloadFileName ||
              `${product.slug}-${variant.sku}.txt`
          )
        : undefined;

    const existing = grouped.get(effectiveSellerId) ?? [];
    existing.push({
      productId: product.id,
      variantId: variant.id,
      ...(item.sellerOfferId ? { sellerOfferId: item.sellerOfferId } : {}),
      sku: variant.sku,
      titleEn: product.titleEn,
      titleBn: product.titleBn,
      variantLabelEn: variant.labelEn,
      variantLabelBn: variant.labelBn,
      unitPriceBdt: effectiveUnitPriceBdt,
      quantity: item.quantity,
      lineTotalBdt,
      productType,
      fulfillmentMode,
      formatKind,
      downloadable: fulfillmentMode === 'digital',
      fileFormat:
        fulfillmentMode === 'digital'
          ? variant.fileFormat || product.digitalMeta?.fileFormat || (productType === 'book' ? 'PDF + EPUB' : 'DOCX + PDF')
          : undefined,
      fileSizeMb:
        fulfillmentMode === 'digital'
          ? variant.fileSizeMb ?? product.digitalMeta?.fileSizeMb ?? 4.2
          : undefined,
      downloadFileName,
    });
    grouped.set(effectiveSellerId, existing);
  }

  let promoDiscountBdt = 0;
  let promoCodeApplied: string | null = null;
  let matchedOfferForAllocation: DynamicOfferRule | null = null;
  const cleanPromo = (promoCode ?? '').trim().toUpperCase();
  const isProdEnv =
    typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'production';

  const isLineEligibleForOffer = (line: VendorSplitLine, offer: DynamicOfferRule | null): boolean => {
    if (!offer) return true;
    if (offer.appliesToProductType !== 'all' && line.productType !== offer.appliesToProductType) {
      return false;
    }
    if (offer.productIds.length > 0 && !offer.productIds.includes(line.productId)) {
      return false;
    }
    return true;
  };

  if (cleanPromo) {
    if (Array.isArray(activeOffers)) {
      const nowMs = Date.now();
      const matchedOffer = activeOffers.find(
        (o) => o.active && o.code.trim().toUpperCase() === cleanPromo
      );
      if (matchedOffer) {
        const startOk =
          !matchedOffer.startsAt ||
          !Number.isFinite(Date.parse(matchedOffer.startsAt)) ||
          nowMs >= Date.parse(matchedOffer.startsAt);
        const endOk =
          !matchedOffer.endsAt ||
          !Number.isFinite(Date.parse(matchedOffer.endsAt)) ||
          nowMs <= Date.parse(matchedOffer.endsAt);
        const limitOk =
          matchedOffer.usageLimit === null || matchedOffer.usageCount < matchedOffer.usageLimit;

        if (startOk && endOk && limitOk && subtotalBdt >= matchedOffer.minOrderBdt) {
          const allItems = Array.from(grouped.values()).flat();
          const eligibleSubtotal = allItems
            .filter((line) => isLineEligibleForOffer(line, matchedOffer))
            .reduce((sum, l) => sum + l.lineTotalBdt, 0);

          if (eligibleSubtotal > 0) {
            let calc =
              matchedOffer.discountType === 'PERCENT'
                ? Math.round((eligibleSubtotal * matchedOffer.discountValue) / 100)
                : Math.round(matchedOffer.discountValue);
            if (
              matchedOffer.discountType === 'PERCENT' &&
              matchedOffer.maxDiscountBdt !== null &&
              matchedOffer.maxDiscountBdt > 0
            ) {
              calc = Math.min(calc, matchedOffer.maxDiscountBdt);
            }
            calc = Math.max(0, Math.min(calc, eligibleSubtotal));
            if (calc > 0) {
              promoDiscountBdt = calc;
              promoCodeApplied = matchedOffer.code.trim().toUpperCase();
              matchedOfferForAllocation = matchedOffer;
            }
          }
        }
      }
    } else if (!isProdEnv && cleanPromo === 'BAHARI100' && subtotalBdt >= 1000) {
      promoDiscountBdt = 100;
      promoCodeApplied = 'BAHARI100';
    } else if (!isProdEnv && cleanPromo === 'DHAKA50' && subtotalBdt >= 500) {
      promoDiscountBdt = 50;
      promoCodeApplied = 'DHAKA50';
    }
  }

  // Support centralized PIM promotion rules engine override when no legacy offer applied
  if (
    promoDiscountBdt === 0 &&
    options?.externalPromoOverride &&
    options.externalPromoOverride.discountBdt > 0
  ) {
    promoDiscountBdt = Math.max(
      0,
      Math.min(subtotalBdt, Math.round(options.externalPromoOverride.discountBdt))
    );
    promoCodeApplied = options.externalPromoOverride.codeApplied;
  }

  // Allocate promo discount strictly pro-rata across eligible vendor sub-orders (B12/D12)
  const vendorSplits: VendorSubOrderQuote[] = [];
  const sellerEntries = Array.from(grouped.entries());
  const extEligibleIds = options?.externalPromoOverride?.eligibleProductIds;
  const vendorEligibleWeights = sellerEntries.map(([, items]) =>
    items
      .filter((line) => {
        if (matchedOfferForAllocation) return isLineEligibleForOffer(line, matchedOfferForAllocation);
        if (Array.isArray(extEligibleIds) && extEligibleIds.length > 0) {
          return extEligibleIds.includes(line.productId);
        }
        return true;
      })
      .reduce((acc, i) => acc + i.lineTotalBdt, 0)
  );
  const vendorPromoShares =
    promoDiscountBdt > 0 ? allocateProRataInteger(promoDiscountBdt, vendorEligibleWeights) : sellerEntries.map(() => 0);

  sellerEntries.forEach(([sellerId, items], idx) => {
    const seller = sellerMap.get(sellerId);
    const commissionRatePct = seller?.commissionRatePct ?? 10;
    const vendorSubtotal = items.reduce((acc, i) => acc + i.lineTotalBdt, 0);
    const promoShareBdt = vendorPromoShares[idx] ?? 0;

    const { commissionAmountBdt, netSellerPayoutBdt } = calculateCommissionBreakdown(
      vendorSubtotal,
      promoShareBdt,
      commissionRatePct
    );

    const subHasPhysical = items.some((i) => i.fulfillmentMode === 'physical');
    const subHasDigital = items.some((i) => i.fulfillmentMode === 'digital');
    const fulfillmentType: 'PHYSICAL' | 'DIGITAL' | 'HYBRID' =
      subHasPhysical && subHasDigital ? 'HYBRID' : subHasDigital ? 'DIGITAL' : 'PHYSICAL';

    vendorSplits.push({
      sellerId,
      sellerName: seller?.storeName ?? 'Verified Vendor',
      commissionRatePct,
      subtotalBdt: vendorSubtotal,
      promoShareBdt,
      commissionAmountBdt,
      netSellerPayoutBdt,
      hasPhysicalItems: subHasPhysical,
      hasDigitalItems: subHasDigital,
      fulfillmentType,
      items,
    });
  });

  const subtotalAfterPromo = Math.max(0, subtotalBdt - promoDiscountBdt);
  const cartComposition: CartComposition =
    hasPhysicalItems && hasDigitalItems
      ? 'HYBRID'
      : hasDigitalItems
        ? 'DIGITAL_ONLY'
        : 'PHYSICAL_ONLY';

  // Smart Hybrid Shipping: digital items & e-books always ship free (৳0).
  // Shipping fee is calculated strictly on the physical merchandise portion, using dynamic zones if provided.
  let feeBdt = 0;
  let freeDeliveryApplied = true;
  let freeDeliveryThresholdBdt = FREE_DELIVERY_THRESHOLD_BDT;
  let shippingZoneName: string | undefined;
  let codAllowedByZone = true;
  let estimatedDays = 'Instant Digital Delivery';

  if (hasPhysicalItems) {
    const physicalPromoShare =
      promoDiscountBdt > 0 && subtotalBdt > 0
        ? Math.round((physicalSubtotalBdt / subtotalBdt) * promoDiscountBdt)
        : 0;
    const physicalAfterPromo = Math.max(0, physicalSubtotalBdt - physicalPromoShare);

    if (Array.isArray(options?.shippingZones) && options.shippingZones.length > 0) {
      const cleanDiv = (division || '').trim().toLowerCase();
      const activeZones = [...options.shippingZones]
        .filter((z) => z.active)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const dedicatedExact = activeZones
        .filter((z) => !z.regions.includes('*'))
        .find((z) => z.regions.some((r) => r.trim().toLowerCase() === cleanDiv));
      const matchedZone =
        dedicatedExact ||
        activeZones.find((z) => z.regions.some((r) => r.trim().toLowerCase() === cleanDiv)) ||
        activeZones.find((z) => z.regions.includes('*'));

      if (matchedZone) {
        shippingZoneName = matchedZone.name;
        freeDeliveryThresholdBdt = matchedZone.freeOverBdt;
        codAllowedByZone = matchedZone.codAllowed;
        freeDeliveryApplied =
          matchedZone.freeOverBdt > 0 && physicalAfterPromo >= matchedZone.freeOverBdt;
        feeBdt = freeDeliveryApplied ? 0 : Math.max(0, Math.round(matchedZone.baseFeeBdt));
        estimatedDays = hasDigitalItems
          ? `Instant Digital + ${matchedZone.estimatedDays} (Courier)`
          : matchedZone.estimatedDays;
      } else {
        const delivery = calculateDeliveryFee(division, physicalAfterPromo);
        feeBdt = delivery.feeBdt;
        freeDeliveryApplied = delivery.freeDeliveryApplied;
        estimatedDays = hasDigitalItems
          ? `Instant Digital + ${delivery.estimatedDays} (Courier)`
          : delivery.estimatedDays;
      }
    } else {
      const delivery = calculateDeliveryFee(division, physicalAfterPromo);
      feeBdt = delivery.feeBdt;
      freeDeliveryApplied = delivery.freeDeliveryApplied;
      estimatedDays = hasDigitalItems
        ? `Instant Digital + ${delivery.estimatedDays} (Courier)`
        : delivery.estimatedDays;
    }
    if (
      options?.externalPromoOverride?.shippingDiscountBdt &&
      options.externalPromoOverride.shippingDiscountBdt > 0
    ) {
      feeBdt = Math.max(0, feeBdt - Math.round(options.externalPromoOverride.shippingDiscountBdt));
      if (feeBdt === 0) freeDeliveryApplied = true;
    }
  }

  // Optional VAT / Tax rules calculation
  let taxAmountBdt = 0;
  let inclusiveTaxBdt = 0;
  const appliedTaxSet = new Set<string>();
  if (Array.isArray(options?.taxRules) && options.taxRules.length > 0) {
    const cleanDiv = (division || '').trim().toLowerCase();
    const enabledRules = options.taxRules.filter(
      (r) =>
        r.enabled &&
        r.ratePct > 0 &&
        (r.division === 'ALL' || r.division.trim().toLowerCase() === cleanDiv)
    );
    if (enabledRules.length > 0) {
      const allLines = Array.from(grouped.values()).flat();
      for (const line of allLines) {
        const netRatio = subtotalBdt > 0 ? subtotalAfterPromo / subtotalBdt : 1;
        const netLineAmount = line.lineTotalBdt * netRatio;
        const rule =
          enabledRules.find((r) => r.appliesTo === line.productType) ||
          enabledRules.find((r) => r.appliesTo === 'all');
        if (!rule) continue;
        appliedTaxSet.add(rule.name);
        if (rule.taxInclusive) {
          inclusiveTaxBdt += Math.max(
            0,
            Math.round(netLineAmount - netLineAmount / (1 + rule.ratePct / 100))
          );
        } else {
          taxAmountBdt += Math.round((netLineAmount * rule.ratePct) / 100);
        }
      }
    }
  }

  let allowedPaymentMethods: PaymentMethod[] = hasDigitalItems
    ? ['BKASH', 'NAGAD', 'SSLCOMMERZ']
    : codAllowedByZone
      ? ['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ']
      : ['BKASH', 'NAGAD', 'SSLCOMMERZ'];

  if (Array.isArray(options?.enabledPaymentMethods)) {
    const enabledSet = new Set(options.enabledPaymentMethods);
    allowedPaymentMethods = allowedPaymentMethods.filter((m) => enabledSet.has(m));
  }

  return {
    subtotalBdt,
    physicalSubtotalBdt,
    digitalSubtotalBdt,
    promoDiscountBdt,
    promoCodeApplied,
    taxAmountBdt,
    inclusiveTaxBdt,
    appliedTaxRuleNames: Array.from(appliedTaxSet),
    deliveryFeeBdt: feeBdt,
    shippingZoneName,
    freeDeliveryApplied,
    freeDeliveryThresholdBdt,
    totalPayableBdt: subtotalAfterPromo + feeBdt + taxAmountBdt,
    estimatedDays,
    hasPhysicalItems,
    hasDigitalItems,
    cartComposition,
    requiresShippingAddress: hasPhysicalItems,
    allowedPaymentMethods,
    vendorSplits,
  };
}

export function validateBdPhone(rawPhone: string): { valid: boolean; normalized: string } {
  const asciiPhone = rawPhone.replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6));
  const digits = asciiPhone.replace(/[\s-]/g, '');
  const stripped = digits.startsWith('+880')
    ? `0${digits.slice(4)}`
    : digits.startsWith('880')
      ? `0${digits.slice(3)}`
      : digits;

  const valid = /^01[3-9]\d{8}$/.test(stripped);
  return { valid, normalized: stripped };
}

export function validateCheckoutInput(input: {
  customerName: string;
  phone: string;
  division?: string;
  address?: string;
  email?: string;
  paymentMethod: string;
  requiresShippingAddress?: boolean;
  hasDigitalItems?: boolean;
  allowedPaymentMethods?: PaymentMethod[];
}): { valid: boolean; errors: string[]; normalizedPhone: string } {
  const errors: string[] = [];
  const requiresShipping = input.requiresShippingAddress !== false;
  const hasDigital = Boolean(input.hasDigitalItems);

  if (!input.customerName || input.customerName.trim().length < 2) {
    errors.push('Customer name must be at least 2 characters');
  }
  const phoneCheck = validateBdPhone(input.phone || '');
  if (!phoneCheck.valid) {
    errors.push('Enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX)');
  }
  if (input.email && input.email.trim().length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.push('Enter a valid email address for digital receipt delivery');
  }
  if (requiresShipping) {
    if (!input.division || input.division.trim().length < 2) {
      errors.push('Select a delivery division or district');
    }
    if (!input.address || input.address.trim().length < 6) {
      errors.push('Delivery address must include house, road, and area details');
    }
  }
  const allowedPayments: PaymentMethod[] = Array.isArray(input.allowedPaymentMethods)
    ? input.allowedPaymentMethods
    : hasDigital
      ? ['BKASH', 'NAGAD', 'SSLCOMMERZ']
      : ['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ'];
  if (!allowedPayments.includes(input.paymentMethod as PaymentMethod)) {
    if (hasDigital && input.paymentMethod === 'COD') {
      errors.push('Cash on Delivery is not available for digital items or e-books. Select a configured online gateway.');
    } else {
      errors.push('Selected payment method is not available or not configured for this order');
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    normalizedPhone: phoneCheck.normalized,
  };
}

export interface WooCommerceRawItem {
  name: string;
  slug?: string;
  sku?: string;
  regular_price?: string | number;
  sale_price?: string | number;
  stock_quantity?: number;
  short_description?: string;
  category?: string;
}

export function parseWooCommerceImport(
  rawJsonText: string,
  targetSellerId: string,
  targetSellerName: string
): ProductRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('Invalid JSON payload for WooCommerce import');
  }

  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length === 0) {
    throw new Error('Import payload contains no products');
  }

  const nowIso = new Date().toISOString();
  return list.map((rawItem, idx) => {
    const item = rawItem as WooCommerceRawItem;
    if (!item || typeof item.name !== 'string' || item.name.trim().length === 0) {
      throw new Error(`Item at index ${idx} is missing a product name`);
    }
    const cleanName = item.name.trim();
    const sale = Number(item.sale_price);
    const regular = Number(item.regular_price);
    const priceBdt = Number.isFinite(sale) && sale > 0 ? Math.round(sale) : Number.isFinite(regular) && regular > 0 ? Math.round(regular) : 350;
    const compareAtBdt = Number.isFinite(regular) && regular > priceBdt ? Math.round(regular) : undefined;
    const stock = Number.isFinite(Number(item.stock_quantity)) ? Math.max(0, Math.round(Number(item.stock_quantity))) : 25;
    const slugBase = (item.slug || cleanName)
      .toLowerCase()
      .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
      .replace(/^-|-$/g, '');
    const idSuffix = `${Date.now().toString(36)}-${idx}`;
    const cleanDesc = (item.short_description || 'Migrated from baharimart.com WooCommerce catalog.')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const catLower = (item.category || '').toLowerCase();
    const inferredType: ProductType =
      catLower.includes('book') || catLower.includes('বই')
        ? 'book'
        : catLower.includes('document') || catLower.includes('digital') || catLower.includes('e-product')
          ? 'digital'
          : 'physical';

    return {
      id: `prod-wp-${idSuffix}`,
      slug: `${slugBase || 'imported-item'}-${idSuffix}`,
      sellerId: targetSellerId,
      sellerName: targetSellerName,
      productType: inferredType,
      categorySlug: inferredType === 'book' ? 'books' : inferredType === 'digital' ? 'e-products' : 'organic-pantry',
      categoryEn: item.category?.trim() || 'Migrated Catalog',
      categoryBn: item.category?.trim() || 'মাইগ্রেটেড পণ্য',
      titleEn: cleanName,
      titleBn: cleanName,
      subtitleEn: inferredType === 'digital' ? 'Instant Digital Download · BahariMart' : 'Imported from BahariMart Legacy Store',
      subtitleBn: inferredType === 'digital' ? 'তাৎক্ষণিক ডিজিটাল ফাইল · বাহারি-মার্ট' : 'বাহারি-মার্ট পূর্ববর্তী ক্যাটালগ থেকে মাইগ্রেটেড',
      descriptionEn: cleanDesc,
      descriptionBn: cleanDesc,
      originEn: inferredType === 'digital' ? 'Instant Digital Delivery' : 'Bangladesh Direct',
      originBn: inferredType === 'digital' ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি' : 'বাংলাদেশ সংগ্রহ',
      imageUrl: null,
      plateKind: 'default',
      keywords: [cleanName.toLowerCase(), 'baharimart', 'migrated', (item.sku || '').toLowerCase()].filter(Boolean),
      featuredRank: 50 + idx,
      active: true,
      variants: [
        {
          id: `var-wp-${idSuffix}`,
          sku: (item.sku || `BM-WP-${idx + 1}`).trim(),
          labelEn: inferredType === 'digital' ? 'Digital Download Pack' : 'Standard Pack',
          labelBn: inferredType === 'digital' ? 'ডিজিটাল ডাউনলোড প্যাক' : 'স্ট্যান্ডার্ড প্যাক',
          priceBdt,
          compareAtBdt,
          stock: inferredType === 'digital' ? 9999 : stock,
          reservedStock: 0,
          weightGrams: inferredType === 'digital' ? 0 : 500,
          fulfillmentMode: inferredType === 'digital' ? 'digital' : 'physical',
          formatKind: inferredType === 'digital' ? 'download' : inferredType === 'book' ? 'printed' : 'standard',
          unlimitedStock: inferredType === 'digital',
        },
      ],
      digitalMeta:
        inferredType === 'digital'
          ? {
              fileFormat: 'DOCX + PDF',
              fileSizeMb: 3.5,
              version: 'v2.0 (2026)',
              compatibility: 'MS Word, LibreOffice, PDF Reader',
              licenseType: 'Single Institution / Personal Use',
              downloadFileName: sanitizeDownloadFilename(`${slugBase || 'digital-item'}.txt`),
            }
          : undefined,
      physicalMeta:
        inferredType === 'physical'
          ? { weightLabel: '500g', returnPolicyDays: 7 }
          : undefined,
      createdAt: nowIso,
    };
  });
}

export interface WxrImportResult {
  products: ProductRecord[];
  variationsCount: number;
  couponsFound: number;
  hasCustomersOrOrders: boolean;
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<![CDATA[') && trimmed.endsWith(']]>')) {
    return trimmed.slice(9, -3);
  }
  return trimmed;
}

function extractTagValue(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? unwrapCdata(match[1]) : '';
}

function extractPostMetas(block: string): Record<string, string[]> {
  const metas: Record<string, string[]> = {};
  const metaRegex = /<wp:postmeta>[\s\S]*?<wp:meta_key>([\s\S]*?)<\/wp:meta_key>[\s\S]*?<wp:meta_value>([\s\S]*?)<\/wp:meta_value>[\s\S]*?<\/wp:postmeta>/g;
  let m: RegExpExecArray | null;
  while ((m = metaRegex.exec(block)) !== null) {
    const key = unwrapCdata(m[1]).trim();
    const val = unwrapCdata(m[2]).trim();
    if (!metas[key]) metas[key] = [];
    metas[key].push(val);
  }
  return metas;
}

function resolvePricePair(metas: Record<string, string[]>): {
  priceBdt: number;
  compareAtBdt?: number;
} {
  const reg = Number(metas._regular_price?.[0] || 0);
  const sale = Number(metas._sale_price?.[0] || 0);
  const price = Number(metas._price?.[0] || 0);

  const effective =
    Number.isFinite(sale) && sale > 0
      ? Math.round(sale)
      : Number.isFinite(price) && price > 0
        ? Math.round(price)
        : Number.isFinite(reg) && reg > 0
          ? Math.round(reg)
          : 100;

  const compareAtBdt =
    Number.isFinite(reg) && reg > effective ? Math.round(reg) : undefined;

  return { priceBdt: effective, compareAtBdt };
}

function slugifyCategory(catName: string): { slug: string; en: string; bn: string } {
  const clean = catName.trim();
  const lower = clean.toLowerCase();
  if (lower.includes('document') || lower.includes('form') || lower.includes('stationery')) {
    return { slug: 'documents-forms', en: clean, bn: 'ডকুমেন্ট ও ফরম' };
  }
  if (lower.includes('e-product')) {
    return { slug: 'e-products', en: 'Digital & e-Products', bn: 'ডিজিটাল পণ্য' };
  }
  if (lower.includes('fan') || lower.includes('camera') || lower.includes('pest') || lower.includes('diabetes')) {
    return { slug: 'electronics-care', en: clean, bn: 'ইলেকট্রনিক্স ও কেয়ার' };
  }
  const slug =
    lower
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'legacy-catalog';
  return { slug, en: clean, bn: clean };
}

export function parseWordPressWxrImport(
  xmlText: string,
  targetSellerId: string,
  targetSellerName: string
): WxrImportResult {
  if (!xmlText || !xmlText.includes('<item>')) {
    throw new Error('Invalid WordPress WXR XML file (missing <item> records)');
  }

  const rawItems = xmlText.split('<item>').slice(1).map((chunk) => {
    const endIdx = chunk.indexOf('</item>');
    return endIdx >= 0 ? chunk.slice(0, endIdx) : chunk;
  });

  const variationsByParent = new Map<string, ProductVariant[]>();
  let variationsCount = 0;
  let couponsFound = 0;
  let hasCustomersOrOrders = false;

  // Pass 1: Collect variations, coupons, and check if orders exist
  for (const block of rawItems) {
    const postType = extractTagValue(block, 'wp:post_type');
    if (postType === 'shop_coupon') {
      couponsFound += 1;
      continue;
    }
    if (postType === 'shop_order') {
      hasCustomersOrOrders = true;
      continue;
    }
    if (postType !== 'product_variation') continue;

    const parentId = extractTagValue(block, 'wp:post_parent');
    if (!parentId) continue;

    const wpId = extractTagValue(block, 'wp:post_id') || String(variationsCount + 1);
    const metas = extractPostMetas(block);
    const excerpt = extractTagValue(block, 'excerpt:encoded').replace(/\s+/g, ' ').trim();
    const { priceBdt, compareAtBdt } = resolvePricePair(metas);
    const stockRaw = Number(metas._stock?.[0]);
    const stock = Number.isFinite(stockRaw) && metas._stock?.[0] !== '' ? Math.max(0, Math.round(stockRaw)) : 25;
    const sku = (metas._sku?.[0] || `BM-VAR-${wpId}`).trim();
    const label = excerpt || `Variant ${wpId}`;

    const variant: ProductVariant = {
      id: `var-wxr-${wpId}`,
      sku,
      labelEn: label,
      labelBn: label,
      priceBdt,
      compareAtBdt,
      stock,
      reservedStock: 0,
      weightGrams: 500,
    };

    const existing = variationsByParent.get(parentId) ?? [];
    existing.push(variant);
    variationsByParent.set(parentId, existing);
    variationsCount += 1;
  }

  // Pass 2: Build normalized products
  const nowIso = new Date().toISOString();
  const products: ProductRecord[] = [];

  for (let idx = 0; idx < rawItems.length; idx++) {
    const block = rawItems[idx];
    const postType = extractTagValue(block, 'wp:post_type');
    if (postType !== 'product') continue;

    const status = extractTagValue(block, 'wp:status');
    if (status && status !== 'publish') continue;

    const wpId = extractTagValue(block, 'wp:post_id') || String(idx + 1);
    const title = extractTagValue(block, 'title').replace(/\s+/g, ' ').trim();
    if (!title) continue;

    const postName = extractTagValue(block, 'wp:post_name').trim();
    const metas = extractPostMetas(block);

    const catMatches = [...block.matchAll(/<category[^>]*domain="product_cat"[^>]*>([\s\S]*?)<\/category>/g)];
    const primaryCatRaw = catMatches[0] ? unwrapCdata(catMatches[0][1]) : 'General';
    const cat = slugifyCategory(primaryCatRaw);

    const tagMatches = [...block.matchAll(/<category[^>]*domain="product_tag"[^>]*>([\s\S]*?)<\/category>/g)];
    const tags = tagMatches.map((m) => unwrapCdata(m[1]).toLowerCase()).filter(Boolean);

    const rawDesc = extractTagValue(block, 'excerpt:encoded') || extractTagValue(block, 'content:encoded');
    const cleanDesc = rawDesc
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&amp;|&#\d+;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);

    const titleLower = title.toLowerCase();
    const isBook =
      cat.slug === 'books' ||
      titleLower.includes('book') ||
      titleLower.includes('বই') ||
      titleLower.includes('উপন্যাস');
    const isDigital =
      !isBook &&
      (metas._virtual?.[0] === 'yes' ||
        metas._downloadable?.[0] === 'yes' ||
        cat.slug === 'documents-forms' ||
        cat.slug === 'e-products' ||
        titleLower.includes('mpo') ||
        titleLower.includes('এমপিও') ||
        titleLower.includes('form') ||
        titleLower.includes('ফরম') ||
        titleLower.includes('register') ||
        titleLower.includes('রেজিস্টার') ||
        titleLower.includes('pdf') ||
        titleLower.includes('excel'));

    const productType: ProductType = isBook ? 'book' : isDigital ? 'digital' : 'physical';

    const childVariants = variationsByParent.get(wpId);
    const { priceBdt, compareAtBdt } = resolvePricePair(metas);
    const stockRaw = Number(metas._stock?.[0]);
    const stock = isDigital
      ? 9999
      : Number.isFinite(stockRaw) && metas._stock?.[0] !== ''
        ? Math.max(0, Math.round(stockRaw))
        : metas._stock_status?.[0] === 'outofstock'
          ? 0
          : 30;

    const slugClean = (postName || title)
      .toLowerCase()
      .replace(/[^a-z0-9\u0980-\u09ff-]+/g, '-')
      .replace(/^-|-$/g, '');
    const finalSlug = `${slugClean || `item-${wpId}`}-${wpId}`;

    const inferredFileFormat = titleLower.includes('excel') || titleLower.includes('sheet')
      ? 'XLSX + PDF'
      : titleLower.includes('pdf')
        ? 'PDF (Print Ready)'
        : 'DOCX (Editable) + PDF';

    const variants: ProductVariant[] =
      childVariants && childVariants.length > 0
        ? childVariants.map((v) => ({
            ...v,
            stock: isDigital ? 9999 : v.stock,
            weightGrams: isDigital ? 0 : v.weightGrams,
            fulfillmentMode: isDigital ? 'digital' : 'physical',
            formatKind: isDigital ? 'download' : isBook ? 'printed' : 'standard',
            unlimitedStock: isDigital,
            fileFormat: isDigital ? inferredFileFormat : undefined,
            fileSizeMb: isDigital ? 3.8 : undefined,
            downloadFileName: isDigital ? sanitizeDownloadFilename(`${finalSlug}-${v.sku}.txt`) : undefined,
          }))
        : [
            {
              id: `var-wxr-${wpId}`,
              sku: (metas._sku?.[0] || `BM-WP-${wpId}`).trim(),
              labelEn: isDigital ? `Digital Download (${inferredFileFormat})` : 'Standard Unit',
              labelBn: isDigital ? `ডিজিটাল ফাইল (${inferredFileFormat})` : 'স্ট্যান্ডার্ড ইউনিট',
              priceBdt,
              compareAtBdt,
              stock,
              reservedStock: 0,
              weightGrams: isDigital ? 0 : 500,
              fulfillmentMode: isDigital ? 'digital' : 'physical',
              formatKind: isDigital ? 'download' : isBook ? 'printed' : 'standard',
              unlimitedStock: isDigital,
              fileFormat: isDigital ? inferredFileFormat : undefined,
              fileSizeMb: isDigital ? 3.8 : undefined,
              downloadFileName: isDigital ? sanitizeDownloadFilename(`${finalSlug}.txt`) : undefined,
            },
          ];

    products.push({
      id: `prod-wxr-${wpId}`,
      slug: finalSlug,
      sellerId: targetSellerId,
      sellerName: targetSellerName,
      productType,
      categorySlug: cat.slug,
      categoryEn: cat.en,
      categoryBn: cat.bn,
      titleEn: title,
      titleBn: title,
      subtitleEn: isDigital
        ? `Editable Digital Kit (${inferredFileFormat}) · Instant Download`
        : `${cat.en} · BahariMart Verified Catalog`,
      subtitleBn: isDigital
        ? `এডিটেবল ডিজিটাল ফাইল (${inferredFileFormat}) · তাৎক্ষণিক ডাউনলোড`
        : `${cat.bn} · বাহারি-মার্ট ক্যাটালগ`,
      descriptionEn: cleanDesc || `${title} — migrated from baharimart.com WordPress catalog.`,
      descriptionBn: cleanDesc || `${title} — baharimart.com পূর্ববর্তী ক্যাটালগ থেকে সংগৃহীত।`,
      originEn: isDigital ? 'Instant Digital Delivery' : 'Dhaka Warehouse',
      originBn: isDigital ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি' : 'ঢাকা ওয়্যারহাউস',
      imageUrl: null,
      plateKind: 'default',
      keywords: [title.toLowerCase(), cat.en.toLowerCase(), productType, 'baharimart', ...tags.slice(0, 8)],
      featuredRank: 20 + idx,
      active: true,
      variants,
      digitalMeta: isDigital
        ? {
            fileFormat: inferredFileFormat,
            fileSizeMb: 3.8,
            version: 'v2.4 (2026 Updated)',
            compatibility: 'MS Word, MS Excel, Google Docs & PDF Reader (Unicode / Bijoy Ready)',
            licenseType: 'Single School / Office Commercial License',
            downloadFileName: sanitizeDownloadFilename(`${finalSlug}.txt`),
            sampleNotes:
              'Includes ready-to-print A4 layout, editable Bangla Unicode fields, and step-by-step filling instructions.',
          }
        : undefined,
      physicalMeta:
        productType === 'physical'
          ? {
              weightLabel: '500g – 1.2kg',
              warrantyText: '7-Day Verified Replacement Warranty',
              returnPolicyDays: 7,
            }
          : undefined,
      createdAt: nowIso,
    });
  }

  if (products.length === 0) {
    throw new Error('No published WooCommerce products found in this WordPress XML export');
  }

  return {
    products,
    variationsCount,
    couponsFound,
    hasCustomersOrOrders,
  };
}
