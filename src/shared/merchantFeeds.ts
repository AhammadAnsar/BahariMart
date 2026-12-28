/**
 * BahariMart Central Catalog Export, Merchant Feeds & Agentic Commerce Protocol (ACP/UCP) Service
 *
 * Single Authoritative Source -> Consistent Exports:
 *  - Google Merchant Center (XML RSS 2.0 + JSON)
 *  - OpenAI / ChatGPT Shopping Feed (Structured JSON)
 *  - Meta Commerce Catalog (CSV)
 *  - Feed Validation Reports (Blocking Errors, Warnings, Eligible vs Skipped counts)
 *  - Extensible AI Shopping Agent Manifest & Live Quote Contract
 */

import { isProductPublishable, type ProductRecord, type SellerRecord } from './commerce';
import { poishaToBdt } from './money';
import type { BrandRecord, CategoryRecord } from './productCatalogMeta';
import type {
  AttributeDefinitionRecord,
  AttributeValueRecord,
  CategoryChannelMappingRecord,
  ProductAttributeValueRecord,
  SellerOfferRecord,
} from './pimEngine';
import type { ProductBundleRecord } from './merchandisingEngine';

export type FeedChannel = 'GOOGLE_MERCHANT' | 'OPENAI_SHOPPING' | 'META_COMMERCE';

export interface FeedValidationIssue {
  productId: string;
  variantSku: string;
  severity: 'BLOCKING' | 'WARNING';
  code: string;
  message: string;
}

export interface FeedValidationReport {
  channel: FeedChannel;
  generatedAt: string;
  totalCandidateItems: number;
  eligibleItems: number;
  skippedItems: number;
  blockingErrorCount: number;
  warningCount: number;
  issues: FeedValidationIssue[];
}

export interface CanonicalFeedItem {
  id: string;
  itemGroupId: string;
  productId: string;
  variantId: string;
  title: string;
  titleBn: string;
  description: string;
  link: string;
  imageLink: string;
  availability: 'in_stock' | 'out_of_stock';
  priceBdt: number;
  compareAtBdt: number | null;
  currency: 'BDT';
  brand: string;
  sellerName: string;
  sellerId: string;
  condition: 'new' | 'refurbished' | 'used';
  gtin: string | null;
  mpn: string | null;
  googleProductCategory: string | null;
  categoryPath: string;
  isBundle: boolean;
  multipack: number | null;
  color: string | null;
  size: string | null;
  material: string | null;
  shippingCountry: 'BD';
  shippingPriceBdt: number;
  returnDays: number;
  attributes: Record<string, string>;
}

function escapeXml(val: string): string {
  return (val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsv(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export interface FeedBuildContext {
  baseUrl: string;
  products: ProductRecord[];
  sellers: SellerRecord[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  attributeDefinitions: AttributeDefinitionRecord[];
  attributeValues: AttributeValueRecord[];
  productAttrValues: ProductAttributeValueRecord[];
  sellerOffers: SellerOfferRecord[];
  bundles: ProductBundleRecord[];
  channelMappings: CategoryChannelMappingRecord[];
}

export function buildCanonicalFeedItems(
  channel: FeedChannel,
  ctx: FeedBuildContext
): { items: CanonicalFeedItem[]; report: FeedValidationReport } {
  const cleanBase = ctx.baseUrl.replace(/\/+$/, '');
  const brandById = new Map(ctx.brands.map((b) => [b.id, b]));
  const catBySlug = new Map(ctx.categories.map((c) => [c.slug, c]));
  const defById = new Map(ctx.attributeDefinitions.map((d) => [d.id, d]));
  const valById = new Map(ctx.attributeValues.map((v) => [v.id, v]));
  const bundleByProdId = new Map(ctx.bundles.map((b) => [b.bundleProductId, b]));
  const mappingByCatAndChannel = new Map(
    ctx.channelMappings.map((m) => [`${m.categoryId}:${m.channel}`, m])
  );

  const issues: FeedValidationIssue[] = [];
  const items: CanonicalFeedItem[] = [];
  let totalCandidateItems = 0;

  for (const p of ctx.products) {
    if (!isProductPublishable(p, ctx.sellers)) continue;
    const cat = catBySlug.get(p.categorySlug);
    const channelMap = cat ? mappingByCatAndChannel.get(`${cat.id}:${channel}`) : undefined;
    const bundle = bundleByProdId.get(p.id);
    const brandName = (p.brandId && brandById.get(p.brandId)?.nameEn) || p.sellerName || 'BahariMart';

    for (const v of p.variants) {
      totalCandidateItems += 1;
      const sku = (v.sku || '').trim();
      const activeOffers = ctx.sellerOffers
        .filter((o) => o.variantId === v.id && o.status === 'ACTIVE')
        .sort((a, b) => a.pricePoisha - b.pricePoisha);
      const bestOffer = activeOffers[0];

      const effectivePriceBdt = bestOffer ? poishaToBdt(bestOffer.pricePoisha) : v.priceBdt;
      const effectiveCompareBdt = bestOffer?.compareAtPoisha
        ? poishaToBdt(bestOffer.compareAtPoisha)
        : v.compareAtBdt ?? null;
      const inStock =
        v.unlimitedStock ||
        v.stock - v.reservedStock > 0 ||
        activeOffers.some((o) => o.unlimitedStock || o.stock - o.reservedStock > 0);

      // Validation checks
      let blocked = false;
      if (!sku) {
        blocked = true;
        issues.push({
          productId: p.id,
          variantSku: v.id,
          severity: 'BLOCKING',
          code: 'MISSING_SKU',
          message: `Variant "${v.labelEn}" on "${p.titleEn}" has no SKU.`,
        });
      }
      if (!p.imageUrl) {
        blocked = true;
        issues.push({
          productId: p.id,
          variantSku: sku || v.id,
          severity: 'BLOCKING',
          code: 'MISSING_IMAGE',
          message: `Product "${p.titleEn}" is missing a primary image required by ${channel}.`,
        });
      }
      if (!Number.isFinite(effectivePriceBdt) || effectivePriceBdt <= 0) {
        blocked = true;
        issues.push({
          productId: p.id,
          variantSku: sku || v.id,
          severity: 'BLOCKING',
          code: 'INVALID_PRICE',
          message: `Variant "${sku || v.id}" has non-positive price.`,
        });
      }
      if (!p.descriptionEn || p.descriptionEn.trim().length < 20) {
        issues.push({
          productId: p.id,
          variantSku: sku || v.id,
          severity: 'WARNING',
          code: 'SHORT_DESCRIPTION',
          message: `Product "${p.titleEn}" description is under 20 characters.`,
        });
      }
      if (!channelMap) {
        issues.push({
          productId: p.id,
          variantSku: sku || v.id,
          severity: 'WARNING',
          code: 'UNMAPPED_CATEGORY_TAXONOMY',
          message: `Category "${p.categoryEn}" has no explicit ${channel} taxonomy mapping.`,
        });
      }
      if (blocked) continue;

      // Collect normalized attributes for this product + variant
      const attrMap: Record<string, string> = {};
      let color: string | null = null;
      let size: string | null = null;
      let material: string | null = null;
      let gtin: string | null = p.bookMeta?.isbn || null;

      const pavs = ctx.productAttrValues.filter(
        (r) => r.productId === p.id && (!r.variantId || r.variantId === v.id)
      );
      for (const r of pavs) {
        const def = defById.get(r.attributeId);
        if (!def || !def.isPublic) continue;
        const cv = r.valueId ? valById.get(r.valueId) : undefined;
        const display = cv?.labelEn || r.normalizedValue || r.rawValue;
        if (!display) continue;
        attrMap[def.nameEn] = display;
        const prop = (def.schemaProperty || def.code).toLowerCase();
        if (prop === 'color' || prop === 'colour') color = display;
        if (prop === 'size') size = display;
        if (prop === 'material') material = display;
        if (prop === 'gtin' || prop === 'gtin13' || prop === 'ean' || prop === 'isbn') gtin = display;
      }

      const imageLink = p.imageUrl!.startsWith('http')
        ? p.imageUrl!
        : `${cleanBase}${p.imageUrl}`;
      const variantUrl =
        p.variants.length > 1
          ? `${cleanBase}/product/${encodeURIComponent(p.slug)}?variant=${encodeURIComponent(v.sku)}`
          : `${cleanBase}/product/${encodeURIComponent(p.slug)}`;

      items.push({
        id: sku,
        itemGroupId: p.id,
        productId: p.id,
        variantId: v.id,
        title: p.variants.length > 1 ? `${p.titleEn} - ${v.labelEn}` : p.titleEn,
        titleBn: p.variants.length > 1 ? `${p.titleBn} - ${v.labelBn}` : p.titleBn,
        description: (p.descriptionEn || p.subtitleEn || p.titleEn).slice(0, 5000),
        link: variantUrl,
        imageLink,
        availability: inStock ? 'in_stock' : 'out_of_stock',
        priceBdt: effectivePriceBdt,
        compareAtBdt: effectiveCompareBdt && effectiveCompareBdt > effectivePriceBdt ? effectiveCompareBdt : null,
        currency: 'BDT',
        brand: brandName,
        sellerName: p.sellerName || 'BahariMart',
        sellerId: bestOffer?.sellerId || p.sellerId,
        condition: (bestOffer?.conditionGrade || 'NEW').toLowerCase() as 'new' | 'refurbished' | 'used',
        gtin,
        mpn: sku,
        googleProductCategory: channelMap?.taxonomyPath || null,
        categoryPath: p.categoryEn || p.categorySlug,
        isBundle: Boolean(bundle && bundle.bundleType !== 'MULTIPACK'),
        multipack:
          bundle && bundle.bundleType === 'MULTIPACK'
            ? bundle.components.reduce((sum, c) => sum + c.defaultQty, 0)
            : null,
        color,
        size,
        material,
        shippingCountry: 'BD',
        shippingPriceBdt: v.fulfillmentMode === 'digital' ? 0 : 70,
        returnDays: p.physicalMeta?.returnPolicyDays ?? 7,
        attributes: attrMap,
      });
    }
  }

  return {
    items,
    report: {
      channel,
      generatedAt: new Date().toISOString(),
      totalCandidateItems,
      eligibleItems: items.length,
      skippedItems: totalCandidateItems - items.length,
      blockingErrorCount: issues.filter((i) => i.severity === 'BLOCKING').length,
      warningCount: issues.filter((i) => i.severity === 'WARNING').length,
      issues: issues.slice(0, 200),
    },
  };
}

export function exportGoogleMerchantFeedXml(ctx: FeedBuildContext): { xml: string; report: FeedValidationReport } {
  const { items, report } = buildCanonicalFeedItems('GOOGLE_MERCHANT', ctx);
  const cleanBase = ctx.baseUrl.replace(/\/+$/, '');

  const nodes = items
    .map((it) => {
      const lines = [
        '    <item>',
        `      <g:id>${escapeXml(it.id)}</g:id>`,
        `      <g:item_group_id>${escapeXml(it.itemGroupId)}</g:item_group_id>`,
        `      <g:title>${escapeXml(it.title)}</g:title>`,
        `      <g:description>${escapeXml(it.description)}</g:description>`,
        `      <g:link>${escapeXml(it.link)}</g:link>`,
        `      <g:image_link>${escapeXml(it.imageLink)}</g:image_link>`,
        `      <g:availability>${it.availability}</g:availability>`,
        `      <g:price>${(it.compareAtBdt ?? it.priceBdt).toFixed(2)} ${it.currency}</g:price>`,
      ];
      if (it.compareAtBdt && it.compareAtBdt > it.priceBdt) {
        lines.push(`      <g:sale_price>${it.priceBdt.toFixed(2)} ${it.currency}</g:sale_price>`);
      }
      lines.push(`      <g:brand>${escapeXml(it.brand)}</g:brand>`);
      lines.push(`      <g:condition>${it.condition}</g:condition>`);
      if (it.gtin) lines.push(`      <g:gtin>${escapeXml(it.gtin)}</g:gtin>`);
      if (it.mpn) lines.push(`      <g:mpn>${escapeXml(it.mpn)}</g:mpn>`);
      if (it.googleProductCategory) {
        lines.push(`      <g:google_product_category>${escapeXml(it.googleProductCategory)}</g:google_product_category>`);
      }
      if (it.isBundle) lines.push('      <g:is_bundle>yes</g:is_bundle>');
      if (it.multipack && it.multipack > 1) lines.push(`      <g:multipack>${it.multipack}</g:multipack>`);
      if (it.color) lines.push(`      <g:color>${escapeXml(it.color)}</g:color>`);
      if (it.size) lines.push(`      <g:size>${escapeXml(it.size)}</g:size>`);
      if (it.material) lines.push(`      <g:material>${escapeXml(it.material)}</g:material>`);
      lines.push(
        `      <g:shipping><g:country>${it.shippingCountry}</g:country><g:price>${it.shippingPriceBdt.toFixed(2)} BDT</g:price></g:shipping>`
      );
      lines.push('    </item>');
      return lines.join('\n');
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    '    <title>BahariMart Google Merchant Product Feed</title>',
    `    <link>${escapeXml(cleanBase)}</link>`,
    '    <description>Authoritative live BDT catalog feed from BahariMart Bangladesh</description>',
    nodes,
    '  </channel>',
    '</rss>',
  ].join('\n');

  return { xml, report };
}

export function exportOpenAiShoppingFeedJson(ctx: FeedBuildContext): {
  payload: Record<string, unknown>;
  report: FeedValidationReport;
} {
  const { items, report } = buildCanonicalFeedItems('OPENAI_SHOPPING', ctx);
  return {
    report,
    payload: {
      schema_version: 'baharimart-acp-feed-v1',
      merchant: 'BahariMart Bangladesh',
      currency: 'BDT',
      generated_at: report.generatedAt,
      item_count: items.length,
      items: items.map((it) => ({
        id: it.id,
        item_group_id: it.itemGroupId,
        enable_search: true,
        enable_checkout: it.availability === 'in_stock',
        title: it.title,
        title_bn: it.titleBn,
        description: it.description,
        link: it.link,
        image_link: it.imageLink,
        availability: it.availability,
        price: `${it.priceBdt.toFixed(2)} ${it.currency}`,
        sale_price: it.compareAtBdt ? `${it.priceBdt.toFixed(2)} ${it.currency}` : undefined,
        brand: it.brand,
        seller_name: it.sellerName,
        condition: it.condition,
        gtin: it.gtin,
        mpn: it.mpn,
        product_category: it.googleProductCategory || it.categoryPath,
        is_bundle: it.isBundle,
        multipack: it.multipack,
        color: it.color,
        size: it.size,
        material: it.material,
        shipping: { country: it.shippingCountry, price: `${it.shippingPriceBdt.toFixed(2)} BDT` },
        return_policy_days: it.returnDays,
        specifications: it.attributes,
      })),
    },
  };
}

export function exportMetaCommerceCatalogCsv(ctx: FeedBuildContext): {
  csv: string;
  report: FeedValidationReport;
} {
  const { items, report } = buildCanonicalFeedItems('META_COMMERCE', ctx);
  const header = [
    'id',
    'item_group_id',
    'title',
    'description',
    'availability',
    'condition',
    'price',
    'sale_price',
    'link',
    'image_link',
    'brand',
    'google_product_category',
    'color',
    'size',
  ].join(',');

  const rows = items.map((it) =>
    [
      it.id,
      it.itemGroupId,
      it.title,
      it.description,
      it.availability === 'in_stock' ? 'in stock' : 'out of stock',
      it.condition,
      `${(it.compareAtBdt ?? it.priceBdt).toFixed(2)} BDT`,
      it.compareAtBdt ? `${it.priceBdt.toFixed(2)} BDT` : '',
      it.link,
      it.imageLink,
      it.brand,
      it.googleProductCategory || it.categoryPath,
      it.color || '',
      it.size || '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  return { csv: [header, ...rows].join('\n') + '\n', report };
}
