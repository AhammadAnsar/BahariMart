import {
  getProductType,
  getVariantFulfillmentMode,
  type Language,
  type ProductRecord,
  type ProductVariant,
} from './commerce';
import {
  formatCurrencyBdt,
  formatNumber,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
  localizeSellerName,
} from './localeFormat';

export type MarketplaceVertical =
  | 'book'
  | 'digital'
  | 'food'
  | 'electronics'
  | 'fashion'
  | 'home';

export function inferMarketplaceVertical(product: ProductRecord): MarketplaceVertical {
  const pt = getProductType(product);
  if (pt === 'book') return 'book';
  if (pt === 'digital') return 'digital';

  const text = `${product.categorySlug} ${product.categoryEn} ${product.titleEn} ${(product.keywords || []).join(' ')}`.toLowerCase();
  if (
    /honey|ghee|oil|mustard|spice|pickle|achar|dates|khejur|tea|rice|jaggery|gur|food|organic|pantry|grocery|sweet|mango|nut|seed/.test(
      text
    )
  ) {
    return 'food';
  }
  if (
    /laptop|phone|mobile|headphone|earbud|watch|camera|gadget|electronic|router|charger|speaker|keyboard|mouse|monitor|ssd|powerbank/.test(
      text
    )
  ) {
    return 'electronics';
  }
  if (
    /panjabi|sharee|saree|shirt|kurti|dress|fashion|apparel|shoe|sandal|clothing|wear|cotton|silk|jamdani|bag/.test(
      text
    )
  ) {
    return 'fashion';
  }
  return 'home';
}

export function computeUnitPriceHint(
  variant: ProductVariant | undefined,
  lang: Language
): string | null {
  if (!variant || !variant.weightGrams || variant.weightGrams <= 0 || variant.priceBdt <= 0) {
    return null;
  }
  if (variant.weightGrams === 1000) return null;
  const perKg = Math.round((variant.priceBdt / variant.weightGrams) * 1000);
  if (!Number.isFinite(perKg) || perKg <= 0) return null;
  return lang === 'bn'
    ? `${formatCurrencyBdt(perKg, 'bn')}/কেজি`
    : `${formatCurrencyBdt(perKg, 'en')}/kg`;
}

export function deriveProductCardHint(
  product: ProductRecord,
  variant: ProductVariant | undefined,
  lang: Language
): string | undefined {
  const vertical = inferMarketplaceVertical(product);

  if (vertical === 'book' && product.bookMeta) {
    const binding =
      product.bookMeta.binding === 'hardcover'
        ? lang === 'bn'
          ? 'হার্ডকভার'
          : 'Hardcover'
        : lang === 'bn'
          ? 'পেপারব্যাক'
          : 'Paperback';
    const pub = lang === 'bn' ? product.bookMeta.publisherNameBn : product.bookMeta.publisherName;
    return pub ? `${pub} · ${binding}` : binding;
  }

  if (vertical === 'digital' && product.digitalMeta) {
    const fmt = localizeFileFormat(product.digitalMeta.fileFormat, lang);
    const size = localizeFileSizeMb(product.digitalMeta.fileSizeMb, lang);
    return `${fmt} · ${size}`;
  }

  if (vertical === 'food') {
    const unitPrice = computeUnitPriceHint(variant, lang);
    const origin = (lang === 'bn' ? product.originBn : product.originEn)?.trim();
    if (origin && unitPrice) return `${origin} · ${unitPrice}`;
    return unitPrice || origin || undefined;
  }

  if (vertical === 'electronics') {
    const warranty = product.physicalMeta?.warrantyText?.trim();
    if (warranty) return localizeDigits(warranty, lang);
  }

  const origin = (lang === 'bn' ? product.originBn : product.originEn)?.trim();
  return origin || undefined;
}

export interface StructuredSpecRow {
  label: string;
  value: string;
}

export function buildStructuredSpecs(
  product: ProductRecord,
  activeVariant: ProductVariant | undefined,
  lang: Language,
  sellerStoreNameBn?: string
): StructuredSpecRow[] {
  const vertical = inferMarketplaceVertical(product);
  const sellerDisplay = localizeSellerName(product.sellerName, sellerStoreNameBn, lang);
  const isDigitalFulfillment = activeVariant
    ? getVariantFulfillmentMode(product, activeVariant) === 'digital'
    : vertical === 'digital';

  if (vertical === 'book' && product.bookMeta) {
    return [
      { label: lang === 'bn' ? 'বইয়ের নাম' : 'Title', value: lang === 'bn' ? product.titleBn : product.titleEn },
      { label: lang === 'bn' ? 'লেখক' : 'Author', value: lang === 'bn' ? product.bookMeta.authorNameBn : product.bookMeta.authorName },
      { label: lang === 'bn' ? 'প্রকাশনী' : 'Publisher', value: lang === 'bn' ? product.bookMeta.publisherNameBn : product.bookMeta.publisherName },
      { label: lang === 'bn' ? 'আইএসবিএন' : 'ISBN', value: localizeDigits(product.bookMeta.isbn, lang) },
      { label: lang === 'bn' ? 'পৃষ্ঠা সংখ্যা' : 'Pages', value: formatNumber(product.bookMeta.pages, lang) },
      { label: lang === 'bn' ? 'সংস্করণ' : 'Edition', value: localizeDigits(product.bookMeta.edition, lang) },
      { label: lang === 'bn' ? 'ভাষা' : 'Language', value: product.bookMeta.language },
      {
        label: lang === 'bn' ? 'ফরম্যাট' : 'Format',
        value: isDigitalFulfillment
          ? lang === 'bn'
            ? 'ই-বুক (পিডিএফ ও ইপাব)'
            : 'E-Book (PDF + EPUB)'
          : product.bookMeta.binding === 'hardcover'
            ? lang === 'bn'
              ? 'হার্ডকভার'
              : 'Hardcover'
            : lang === 'bn'
              ? 'পেপারব্যাক'
              : 'Paperback',
      },
      { label: lang === 'bn' ? 'বিক্রেতা' : 'Seller', value: sellerDisplay },
    ];
  }

  if (vertical === 'digital' && product.digitalMeta) {
    return [
      { label: lang === 'bn' ? 'পণ্যের নাম' : 'Title', value: lang === 'bn' ? product.titleBn : product.titleEn },
      { label: lang === 'bn' ? 'ফাইল ফরম্যাট' : 'File Format', value: localizeFileFormat(product.digitalMeta.fileFormat, lang) },
      { label: lang === 'bn' ? 'ফাইল সাইজ' : 'File Size', value: localizeFileSizeMb(product.digitalMeta.fileSizeMb, lang) },
      { label: lang === 'bn' ? 'ভার্সন' : 'Version', value: localizeDigits(product.digitalMeta.version, lang) },
      { label: lang === 'bn' ? 'কম্প্যাটিবিলিটি' : 'Compatibility', value: localizeDigits(product.digitalMeta.compatibility, lang) },
      { label: lang === 'bn' ? 'লাইসেন্স' : 'License', value: localizeDigits(product.digitalMeta.licenseType, lang) },
      {
        label: lang === 'bn' ? 'ডেলিভারি' : 'Delivery',
        value: lang === 'bn' ? 'তাৎক্ষণিক ডাউনলোড · ৳০ শিপিং' : 'Instant Download · ৳0 Shipping',
      },
      { label: lang === 'bn' ? 'প্রকাশক' : 'Seller', value: sellerDisplay },
    ];
  }

  const rows: StructuredSpecRow[] = [
    { label: lang === 'bn' ? 'পণ্যের নাম' : 'Product', value: lang === 'bn' ? product.titleBn : product.titleEn },
    { label: lang === 'bn' ? 'বিক্রেতা' : 'Seller', value: sellerDisplay },
    { label: lang === 'bn' ? 'বিভাগ' : 'Category', value: lang === 'bn' ? product.categoryBn : product.categoryEn },
    { label: lang === 'bn' ? 'এসকেইউ' : 'SKU', value: activeVariant?.sku ?? 'N/A' },
    {
      label: lang === 'bn' ? 'ভ্যারিয়েন্ট' : 'Variant',
      value: activeVariant
        ? lang === 'bn'
          ? activeVariant.labelBn
          : activeVariant.labelEn
        : lang === 'bn'
          ? 'স্ট্যান্ডার্ড'
          : 'Standard',
    },
  ];

  if (activeVariant && activeVariant.weightGrams > 0) {
    rows.push({
      label: lang === 'bn' ? 'নিট ওজন' : 'Net Weight',
      value:
        lang === 'bn'
          ? `${formatNumber(activeVariant.weightGrams, 'bn')} গ্রাম`
          : `${formatNumber(activeVariant.weightGrams, 'en')} g`,
    });
  }

  if (vertical === 'food') {
    const unitHint = computeUnitPriceHint(activeVariant, lang);
    if (unitHint) {
      rows.push({
        label: lang === 'bn' ? 'একক মূল্য' : 'Unit Price',
        value: unitHint,
      });
    }
  }

  if (product.originEn || product.originBn) {
    rows.push({
      label: vertical === 'food' ? (lang === 'bn' ? 'সংগ্রহস্থল' : 'Harvest / Origin') : lang === 'bn' ? 'উৎস' : 'Origin',
      value: lang === 'bn' ? product.originBn : product.originEn,
    });
  }

  rows.push({
    label: vertical === 'electronics' ? (lang === 'bn' ? 'ওয়ারেন্টি ও রিটার্ন' : 'Warranty & Returns') : lang === 'bn' ? 'রিটার্ন নীতি' : 'Return Policy',
    value: product.physicalMeta?.warrantyText
      ? localizeDigits(product.physicalMeta.warrantyText, lang)
      : lang === 'bn'
        ? '৭ দিনের সহজ রিটার্ন'
        : '7-Day Easy Return',
  });

  // Append custom landing specs if configured on the product
  for (const extra of product.landingConfig?.specs || []) {
    const l = lang === 'bn' ? extra.labelBn || extra.labelEn : extra.labelEn || extra.labelBn;
    const v = lang === 'bn' ? extra.valueBn || extra.valueEn : extra.valueEn || extra.valueBn;
    if (l && v) rows.push({ label: l, value: v });
  }

  return rows;
}
