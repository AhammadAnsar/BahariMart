/**
 * BahariMart Unified PIM Domain Engine (Single Source of Truth)
 *
 * Powers:
 *  - Global Attribute Groups, Definitions & Canonical Values
 *  - Value & Unit Normalization (EN/BN digits, weight/mass, memory/storage, color/size aliases)
 *  - Category Hierarchy Cycle Detection & Parent->Child Attribute Inheritance
 *  - Variation Matrix Generation & Same-Variant Multi-Attribute Filtering
 *  - Strict Allowlist Rich-Text Sanitization (XSS prevention)
 *  - Catalog Readiness Checker (Blocking Errors / Advisory Warnings / Passed Checks)
 *  - Category-Aware Product Comparison Matrix (authoritative attributes + normalized units)
 */

import { bdtToPoisha, poishaToBdt } from './money';
import type { ProductRecord, ProductVariant, SellerRecord } from './commerce';
import type { BrandRecord, CategoryRecord, ProductReviewRecord } from './productCatalogMeta';

export type AttributeDataType =
  | 'TEXT'
  | 'NUMBER'
  | 'DECIMAL'
  | 'BOOLEAN'
  | 'SELECT'
  | 'MULTISELECT'
  | 'COLOR'
  | 'SIZE'
  | 'DATE'
  | 'MEASUREMENT'
  | 'DIMENSION'
  | 'JSON';

export interface AttributeGroupRecord {
  id: string;
  code: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  sortOrder: number;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface AttributeDefinitionRecord {
  id: string;
  groupId: string | null;
  code: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  dataType: AttributeDataType;
  inputType: string;
  dimension: string | null; // e.g. 'mass', 'storage', 'length', 'volume', 'power'
  unit: string | null; // canonical unit e.g. 'g', 'GB', 'cm', 'mL', 'W'
  precisionDigits: number;
  minVal: number | null;
  maxVal: number | null;
  validationRules: Record<string, unknown>;
  sortOrder: number;
  isPublic: boolean;
  isFilterable: boolean;
  isSearchable: boolean;
  isComparable: boolean;
  isVariation: boolean;
  schemaProperty: string | null; // e.g. 'color', 'size', 'material', 'weight', 'gtin13'
  feedMapping: string | null; // e.g. 'g:color', 'g:size', 'g:material'
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface AttributeValueRecord {
  id: string;
  attributeId: string;
  code: string;
  labelEn: string;
  labelBn: string;
  aliases: string[];
  numericValue: number | null;
  unit: string | null;
  hexColor: string | null;
  swatchImage: string | null;
  sortOrder: number;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface CategoryAttributeMappingRecord {
  id: string;
  categoryId: string;
  attributeId: string;
  groupOverrideId: string | null;
  isRequired: boolean;
  isVisibleSpec: boolean;
  isFilterable: boolean;
  isSearchable: boolean;
  isComparable: boolean;
  isVariation: boolean;
  allowedValueIds: string[];
  sortOrder: number;
  inheritToChildren: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryChannelMappingRecord {
  id: string;
  categoryId: string;
  channel: 'GOOGLE_MERCHANT' | 'META_COMMERCE' | 'OPENAI_SHOPPING' | 'DARAZ_COMPAT';
  taxonomyId: string;
  taxonomyPath: string;
  updatedAt: string;
}

export interface ManufacturerRecord {
  id: string;
  code: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  countryOfOrigin: string;
  website: string | null;
  descriptionEn: string;
  descriptionBn: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface ProductAttributeValueRecord {
  id: string;
  productId: string;
  variantId: string | null;
  attributeId: string;
  valueId: string | null;
  rawValue: string;
  normalizedValue: string;
  numericValue: number | null;
  unit: string | null;
  booleanState: boolean | null;
  updatedAt: string;
}

export interface SellerOfferRecord {
  id: string;
  productId: string;
  variantId: string;
  sellerId: string;
  sellerSku: string;
  pricePoisha: number;
  compareAtPoisha: number | null;
  costPoisha: number | null;
  stock: number;
  reservedStock: number;
  unlimitedStock: boolean;
  conditionGrade: 'NEW' | 'REFURBISHED' | 'USED';
  warrantyText: string;
  deliveryPolicy: string;
  handlingDays: number;
  codAllowed: boolean;
  status: 'ACTIVE' | 'PAUSED' | 'OUT_OF_STOCK' | 'PENDING_APPROVAL' | 'REJECTED';
  createdAt: string;
  updatedAt: string;
}

export interface InventoryBatchRecord {
  id: string;
  productId: string;
  variantId: string;
  sellerOfferId: string | null;
  warehouseCode: string;
  batchNumber: string;
  lotCode: string;
  manufacturedAt: string | null;
  expiresAt: string | null;
  qtyAvailable: number;
  qtyReserved: number;
  supplierRef: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductRelationType =
  | 'SIMILAR'
  | 'ALTERNATIVE'
  | 'UPSELL'
  | 'CROSS_SELL'
  | 'ACCESSORY'
  | 'REPLACEMENT'
  | 'BUNDLE_PART'
  | 'FBT';

export interface ProductRelationshipRecord {
  id: string;
  sourceProductId: string;
  targetProductId: string;
  relationType: ProductRelationType;
  sortOrder: number;
  createdAt: string;
}

export type SeoEntityType =
  | 'PRODUCT'
  | 'CATEGORY'
  | 'BRAND'
  | 'TAG'
  | 'COLLECTION'
  | 'OFFER'
  | 'BUNDLE'
  | 'PAGE'
  | 'POST'
  | 'VENDOR';

export interface SeoMetadataRecord {
  id: string;
  entityType: SeoEntityType;
  entityId: string;
  seoTitleEn: string;
  seoTitleBn: string;
  metaDescEn: string;
  metaDescBn: string;
  h1En: string;
  h1Bn: string;
  canonicalUrl: string;
  robotsPolicy: string;
  ogTitle: string;
  ogDesc: string;
  ogImage: string;
  sitemapEligible: boolean;
  hreflang: Record<string, string>;
  schemaOverrides: Record<string, unknown>;
  updatedAt: string;
}

export interface CatalogRedirectRecord {
  id: string;
  sourcePath: string;
  targetPath: string;
  statusCode: 301 | 302;
  entityType: string;
  entityId: string | null;
  hits: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 1. BANGLA DIGIT + UNIT + ALIAS NORMALIZATION ENGINE
// ============================================================================

const BANGLA_DIGITS: Record<string, string> = {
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

export function normalizeBanglaDigits(input: string): string {
  return (input || '').replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch);
}

const UNIT_ALIAS_MAP: Record<string, { canonical: string; dimension: string; factorToBase: number }> = {
  // Mass (base: g)
  g: { canonical: 'g', dimension: 'mass', factorToBase: 1 },
  gm: { canonical: 'g', dimension: 'mass', factorToBase: 1 },
  gram: { canonical: 'g', dimension: 'mass', factorToBase: 1 },
  grams: { canonical: 'g', dimension: 'mass', factorToBase: 1 },
  'গ্রাম': { canonical: 'g', dimension: 'mass', factorToBase: 1 },
  kg: { canonical: 'g', dimension: 'mass', factorToBase: 1000 },
  kgs: { canonical: 'g', dimension: 'mass', factorToBase: 1000 },
  kilogram: { canonical: 'g', dimension: 'mass', factorToBase: 1000 },
  kilograms: { canonical: 'g', dimension: 'mass', factorToBase: 1000 },
  'কেজি': { canonical: 'g', dimension: 'mass', factorToBase: 1000 },
  mg: { canonical: 'g', dimension: 'mass', factorToBase: 0.001 },
  // Volume (base: mL)
  ml: { canonical: 'mL', dimension: 'volume', factorToBase: 1 },
  'মিলি': { canonical: 'mL', dimension: 'volume', factorToBase: 1 },
  l: { canonical: 'mL', dimension: 'volume', factorToBase: 1000 },
  ltr: { canonical: 'mL', dimension: 'volume', factorToBase: 1000 },
  liter: { canonical: 'mL', dimension: 'volume', factorToBase: 1000 },
  litre: { canonical: 'mL', dimension: 'volume', factorToBase: 1000 },
  'লিটার': { canonical: 'mL', dimension: 'volume', factorToBase: 1000 },
  // Storage / Memory (base: GB)
  mb: { canonical: 'GB', dimension: 'storage', factorToBase: 1 / 1024 },
  'এমবি': { canonical: 'GB', dimension: 'storage', factorToBase: 1 / 1024 },
  gb: { canonical: 'GB', dimension: 'storage', factorToBase: 1 },
  'জিবি': { canonical: 'GB', dimension: 'storage', factorToBase: 1 },
  tb: { canonical: 'GB', dimension: 'storage', factorToBase: 1024 },
  'টিবি': { canonical: 'GB', dimension: 'storage', factorToBase: 1024 },
  // Length (base: cm)
  mm: { canonical: 'cm', dimension: 'length', factorToBase: 0.1 },
  cm: { canonical: 'cm', dimension: 'length', factorToBase: 1 },
  'সেমি': { canonical: 'cm', dimension: 'length', factorToBase: 1 },
  m: { canonical: 'cm', dimension: 'length', factorToBase: 100 },
  inch: { canonical: 'cm', dimension: 'length', factorToBase: 2.54 },
  inches: { canonical: 'cm', dimension: 'length', factorToBase: 2.54 },
  in: { canonical: 'cm', dimension: 'length', factorToBase: 2.54 },
  'ইঞ্চি': { canonical: 'cm', dimension: 'length', factorToBase: 2.54 },
  // Power (base: W)
  w: { canonical: 'W', dimension: 'power', factorToBase: 1 },
  watt: { canonical: 'W', dimension: 'power', factorToBase: 1 },
  watts: { canonical: 'W', dimension: 'power', factorToBase: 1 },
  kw: { canonical: 'W', dimension: 'power', factorToBase: 1000 },
  // Battery (base: mAh)
  mah: { canonical: 'mAh', dimension: 'battery', factorToBase: 1 },
};

export interface NormalizedAttributeResult {
  valid: boolean;
  error?: string;
  valueId: string | null;
  rawValue: string;
  normalizedValue: string;
  numericValue: number | null;
  unit: string | null;
  booleanState: boolean | null;
}

function normalizeToken(s: string): string {
  return normalizeBanglaDigits(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function compactToken(s: string): string {
  return normalizeToken(s).replace(/[\s_-]+/g, '');
}

export function parseNumericWithUnit(
  raw: string,
  expectedUnit?: string | null,
  precisionDigits = 2
): { value: number; canonicalUnit: string; normalizedLabel: string; dimension: string | null } | null {
  const cleaned = normalizeBanglaDigits(raw || '').trim();
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*([^\d\s].*)?$/u);
  if (!match) return null;
  const rawNum = Number(match[1]);
  if (!Number.isFinite(rawNum)) return null;
  const rawUnitToken = (match[2] || expectedUnit || '').trim().toLowerCase();
  if (!rawUnitToken) {
    const rounded = Number(rawNum.toFixed(precisionDigits));
    return { value: rounded, canonicalUnit: '', normalizedLabel: String(rounded), dimension: null };
  }
  const unitInfo = UNIT_ALIAS_MAP[rawUnitToken];
  if (unitInfo) {
    // Convert to target expected unit if same dimension, otherwise to dimension base
    let targetUnit = unitInfo.canonical;
    let converted = rawNum * unitInfo.factorToBase;
    if (expectedUnit) {
      const expInfo = UNIT_ALIAS_MAP[expectedUnit.trim().toLowerCase()];
      if (expInfo && expInfo.dimension === unitInfo.dimension) {
        converted = (rawNum * unitInfo.factorToBase) / expInfo.factorToBase;
        targetUnit = expectedUnit.trim();
      }
    }
    const rounded = Number(converted.toFixed(precisionDigits));
    const displayNum = Number.isInteger(rounded) ? String(rounded) : String(rounded);
    return {
      value: rounded,
      canonicalUnit: targetUnit,
      normalizedLabel: `${displayNum} ${targetUnit}`.trim(),
      dimension: unitInfo.dimension,
    };
  }
  const rounded = Number(rawNum.toFixed(precisionDigits));
  return {
    value: rounded,
    canonicalUnit: (expectedUnit || match[2] || '').trim(),
    normalizedLabel: `${rounded} ${(expectedUnit || match[2] || '').trim()}`.trim(),
    dimension: null,
  };
}

export function normalizeAttributeValue(
  definition: AttributeDefinitionRecord,
  rawInput: string | number | boolean | null | undefined,
  canonicalValues: AttributeValueRecord[] = []
): NormalizedAttributeResult {
  const rawStr = rawInput === null || rawInput === undefined ? '' : String(rawInput).trim();
  if (!rawStr) {
    return {
      valid: false,
      error: `Empty value for attribute "${definition.nameEn}"`,
      valueId: null,
      rawValue: '',
      normalizedValue: '',
      numericValue: null,
      unit: definition.unit,
      booleanState: null,
    };
  }

  // 1. Boolean handling
  if (definition.dataType === 'BOOLEAN') {
    const tok = normalizeToken(rawStr);
    if (['true', 'yes', '1', 'হ্যাঁ', 'আছে', 'y'].includes(tok)) {
      return {
        valid: true,
        valueId: null,
        rawValue: rawStr,
        normalizedValue: 'true',
        numericValue: 1,
        unit: null,
        booleanState: true,
      };
    }
    if (['false', 'no', '0', 'না', 'নেই', 'n'].includes(tok)) {
      return {
        valid: true,
        valueId: null,
        rawValue: rawStr,
        normalizedValue: 'false',
        numericValue: 0,
        unit: null,
        booleanState: false,
      };
    }
    return {
      valid: false,
      error: `Invalid boolean value "${rawStr}" for "${definition.nameEn}"`,
      valueId: null,
      rawValue: rawStr,
      normalizedValue: '',
      numericValue: null,
      unit: null,
      booleanState: null,
    };
  }

  // 2. Match against canonical values & bilingual aliases first (for SELECT / MULTISELECT / COLOR / SIZE or pre-defined measurements)
  const normTok = normalizeToken(rawStr);
  const compTok = compactToken(rawStr);
  const parsedMeas = parseNumericWithUnit(rawStr, definition.unit, definition.precisionDigits);

  const activeVals = canonicalValues.filter((v) => v.status === 'ACTIVE');
  for (const cv of activeVals) {
    const candidates = [
      cv.id,
      cv.code,
      cv.labelEn,
      cv.labelBn,
      ...(cv.aliases || []),
    ];
    const directMatch = candidates.some((cand) => {
      const cNorm = normalizeToken(cand);
      const cComp = compactToken(cand);
      return cNorm === normTok || cComp === compTok;
    });
    const numericMatch =
      parsedMeas !== null &&
      cv.numericValue !== null &&
      Math.abs(cv.numericValue - parsedMeas.value) < 1e-6 &&
      (!cv.unit ||
        !parsedMeas.canonicalUnit ||
        cv.unit.toLowerCase() === parsedMeas.canonicalUnit.toLowerCase());

    if (directMatch || numericMatch) {
      return {
        valid: true,
        valueId: cv.id,
        rawValue: rawStr,
        normalizedValue: cv.code,
        numericValue: cv.numericValue ?? parsedMeas?.value ?? null,
        unit: cv.unit ?? definition.unit ?? parsedMeas?.canonicalUnit ?? null,
        booleanState: null,
      };
    }
  }

  // 3. Controlled vocabulary check (SELECT / COLOR / SIZE must match canonical value if canonical values exist)
  if (
    (definition.dataType === 'SELECT' ||
      definition.dataType === 'COLOR' ||
      definition.dataType === 'SIZE') &&
    activeVals.length > 0
  ) {
    return {
      valid: false,
      error: `Value "${rawStr}" is not an approved value for "${definition.nameEn}"`,
      valueId: null,
      rawValue: rawStr,
      normalizedValue: '',
      numericValue: null,
      unit: definition.unit,
      booleanState: null,
    };
  }

  // 4. Numeric / Decimal / Measurement handling with unit normalization & min/max validation
  if (
    definition.dataType === 'NUMBER' ||
    definition.dataType === 'DECIMAL' ||
    definition.dataType === 'MEASUREMENT'
  ) {
    if (!parsedMeas) {
      return {
        valid: false,
        error: `Expected numeric/measurement value for "${definition.nameEn}", got "${rawStr}"`,
        valueId: null,
        rawValue: rawStr,
        normalizedValue: '',
        numericValue: null,
        unit: definition.unit,
        booleanState: null,
      };
    }
    if (definition.minVal !== null && parsedMeas.value < definition.minVal) {
      return {
        valid: false,
        error: `"${definition.nameEn}" must be >= ${definition.minVal}`,
        valueId: null,
        rawValue: rawStr,
        normalizedValue: '',
        numericValue: null,
        unit: parsedMeas.canonicalUnit || definition.unit,
        booleanState: null,
      };
    }
    if (definition.maxVal !== null && parsedMeas.value > definition.maxVal) {
      return {
        valid: false,
        error: `"${definition.nameEn}" must be <= ${definition.maxVal}`,
        valueId: null,
        rawValue: rawStr,
        normalizedValue: '',
        numericValue: null,
        unit: parsedMeas.canonicalUnit || definition.unit,
        booleanState: null,
      };
    }
    return {
      valid: true,
      valueId: null,
      rawValue: rawStr,
      normalizedValue: parsedMeas.normalizedLabel,
      numericValue: parsedMeas.value,
      unit: parsedMeas.canonicalUnit || definition.unit,
      booleanState: null,
    };
  }

  // 5. Fallback for TEXT / DATE / DIMENSION / JSON
  return {
    valid: true,
    valueId: null,
    rawValue: rawStr,
    normalizedValue: normalizeBanglaDigits(rawStr).trim().replace(/\s+/g, ' '),
    numericValue: parsedMeas?.value ?? null,
    unit: definition.unit,
    booleanState: null,
  };
}

// ============================================================================
// 2. CATEGORY HIERARCHY CYCLE PREVENTION & ATTRIBUTE TEMPLATE INHERITANCE
// ============================================================================

export function wouldCreateCategoryCycle(
  categoryId: string,
  proposedParentId: string | null,
  categories: Array<{ id: string; parentId: string | null }>
): boolean {
  if (!proposedParentId) return false;
  if (categoryId === proposedParentId) return true;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const visited = new Set<string>([categoryId]);
  let cursor: string | null = proposedParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

export interface ResolvedCategoryAttribute {
  definition: AttributeDefinitionRecord;
  groupId: string | null;
  isRequired: boolean;
  isVisibleSpec: boolean;
  isFilterable: boolean;
  isSearchable: boolean;
  isComparable: boolean;
  isVariation: boolean;
  allowedValueIds: string[];
  sortOrder: number;
  sourceCategoryId: string;
  inherited: boolean;
}

/**
 * Deterministic template resolution:
 * 1. Walks ancestor chain of primary category (root -> leaf); child mapping overrides parent.
 * 2. Merges non-conflicting attributes from secondary categories (primary always takes precedence).
 */
export function resolveCategoryAttributeTemplate(
  primaryCategoryId: string,
  secondaryCategoryIds: string[],
  categories: Array<{ id: string; parentId: string | null }>,
  mappings: CategoryAttributeMappingRecord[],
  definitions: AttributeDefinitionRecord[]
): ResolvedCategoryAttribute[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const defById = new Map(definitions.filter((d) => d.status === 'ACTIVE').map((d) => [d.id, d]));

  const getAncestorsRootFirst = (catId: string): string[] => {
    const chain: string[] = [];
    const seen = new Set<string>();
    let cur: string | null = catId;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      chain.unshift(cur);
      cur = catById.get(cur)?.parentId ?? null;
    }
    return chain;
  };

  const resolvedMap = new Map<string, ResolvedCategoryAttribute>();

  // Step 1: Primary category hierarchy (root -> leaf; child overrides parent)
  const primaryChain = getAncestorsRootFirst(primaryCategoryId);
  for (const cid of primaryChain) {
    const isDirect = cid === primaryCategoryId;
    const catMappings = mappings
      .filter((m) => m.categoryId === cid && (isDirect || m.inheritToChildren))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const m of catMappings) {
      const def = defById.get(m.attributeId);
      if (!def) continue;
      resolvedMap.set(def.id, {
        definition: def,
        groupId: m.groupOverrideId ?? def.groupId,
        isRequired: m.isRequired,
        isVisibleSpec: m.isVisibleSpec,
        isFilterable: m.isFilterable && def.isFilterable,
        isSearchable: m.isSearchable && def.isSearchable,
        isComparable: m.isComparable && def.isComparable,
        isVariation: m.isVariation && def.isVariation,
        allowedValueIds: m.allowedValueIds || [],
        sortOrder: m.sortOrder,
        sourceCategoryId: cid,
        inherited: !isDirect,
      });
    }
  }

  // Step 2: Secondary categories (only add non-conflicting attributes)
  for (const secCatId of secondaryCategoryIds) {
    if (secCatId === primaryCategoryId) continue;
    const secChain = getAncestorsRootFirst(secCatId);
    for (const cid of secChain) {
      const isDirect = cid === secCatId;
      const catMappings = mappings
        .filter((m) => m.categoryId === cid && (isDirect || m.inheritToChildren))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      for (const m of catMappings) {
        if (resolvedMap.has(m.attributeId)) continue; // primary precedence
        const def = defById.get(m.attributeId);
        if (!def) continue;
        resolvedMap.set(def.id, {
          definition: def,
          groupId: m.groupOverrideId ?? def.groupId,
          isRequired: m.isRequired,
          isVisibleSpec: m.isVisibleSpec,
          isFilterable: m.isFilterable && def.isFilterable,
          isSearchable: m.isSearchable && def.isSearchable,
          isComparable: m.isComparable && def.isComparable,
          isVariation: m.isVariation && def.isVariation,
          allowedValueIds: m.allowedValueIds || [],
          sortOrder: m.sortOrder + 500,
          sourceCategoryId: cid,
          inherited: true,
        });
      }
    }
  }

  return Array.from(resolvedMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

// ============================================================================
// 3. VARIATION COMBINATION ENGINE & SAME-VARIANT FILTERING
// ============================================================================

export interface VariationAxisInput {
  attributeId: string;
  attributeCode: string;
  values: Array<{ valueId: string; code: string; labelEn: string; labelBn: string }>;
}

export interface GeneratedVariantCombination {
  signature: string;
  skuSuffix: string;
  labelEn: string;
  labelBn: string;
  attributes: Array<{ attributeId: string; valueId: string; code: string; labelEn: string; labelBn: string }>;
}

export function generateVariantCombinations(
  axes: VariationAxisInput[],
  maxCombinations = 200
): GeneratedVariantCombination[] {
  const validAxes = axes.filter((a) => a.values.length > 0);
  if (validAxes.length === 0) return [];

  const results: GeneratedVariantCombination[] = [];
  const walk = (
    idx: number,
    acc: Array<{ attributeId: string; valueId: string; code: string; labelEn: string; labelBn: string }>
  ) => {
    if (results.length >= maxCombinations) return;
    if (idx === validAxes.length) {
      const sorted = [...acc].sort((a, b) => a.attributeId.localeCompare(b.attributeId));
      const signature = sorted.map((item) => `${item.attributeId}=${item.valueId}`).join('|');
      const skuSuffix = acc.map((item) => item.code.toUpperCase().replace(/[^A-Z0-9]/g, '')).join('-');
      results.push({
        signature,
        skuSuffix,
        labelEn: acc.map((item) => item.labelEn).join(' / '),
        labelBn: acc.map((item) => item.labelBn || item.labelEn).join(' / '),
        attributes: acc,
      });
      return;
    }
    const axis = validAxes[idx];
    for (const v of axis.values) {
      walk(idx + 1, [...acc, { attributeId: axis.attributeId, ...v }]);
    }
  };
  walk(0, []);
  return results;
}

/**
 * Same-Variant Multi-Attribute Filtering (Section 10 & 15):
 * Given active filters like `{ color: ['black'], size: ['xl'] }`:
 *  - OR within the same attribute (e.g. color: ['black', 'navy'])
 *  - AND across different attributes (color AND size)
 *  - Crucially, for variation attributes, a SINGLE purchasable variant must satisfy ALL
 *    requested variation filters simultaneously! So a product with `Black-M` and `Blue-XL`
 *    MUST NOT match `{ color: ['black'], size: ['xl'] }`.
 */
export function matchesSameVariantFilters(params: {
  product: ProductRecord;
  productAttrValues: ProductAttributeValueRecord[];
  definitionsById: Map<string, AttributeDefinitionRecord>;
  filtersByAttributeKey: Record<string, string[]>; // key = attributeId or attribute code/slug, values = normalized values or valueIds
  requirePurchasableVariant?: boolean;
  sellerOffers?: SellerOfferRecord[];
}): boolean {
  const entries = Object.entries(params.filtersByAttributeKey).filter(([, vals]) => vals.length > 0);
  if (entries.length === 0) return true;

  // Map filter keys to attributeIds
  const defByKey = new Map<string, AttributeDefinitionRecord>();
  for (const def of params.definitionsById.values()) {
    defByKey.set(def.id, def);
    defByKey.set(def.code.toLowerCase(), def);
    defByKey.set(def.slug.toLowerCase(), def);
  }

  const normalizedFilters: Array<{ attrId: string; isVariation: boolean; accepted: Set<string> }> = [];
  for (const [key, rawVals] of entries) {
    const def = defByKey.get(key) || defByKey.get(key.toLowerCase());
    if (!def) return false;
    const accepted = new Set(rawVals.map((v) => normalizeToken(v)));
    normalizedFilters.push({
      attrId: def.id,
      isVariation: def.isVariation,
      accepted,
    });
  }

  const prodRows = params.productAttrValues.filter((r) => r.productId === params.product.id);
  const prodLevelRows = prodRows.filter((r) => !r.variantId);
  const variantRowsByVarId = new Map<string, ProductAttributeValueRecord[]>();
  for (const r of prodRows) {
    if (!r.variantId) continue;
    const list = variantRowsByVarId.get(r.variantId) || [];
    list.push(r);
    variantRowsByVarId.set(r.variantId, list);
  }

  const rowMatches = (row: ProductAttributeValueRecord, accepted: Set<string>): boolean => {
    if (row.valueId && accepted.has(normalizeToken(row.valueId))) return true;
    if (row.normalizedValue && accepted.has(normalizeToken(row.normalizedValue))) return true;
    if (row.rawValue && accepted.has(normalizeToken(row.rawValue))) return true;
    return false;
  };

  // First evaluate product-level non-variation filters (or non-variant-scoped filters)
  const variantScopedFilters: typeof normalizedFilters = [];
  for (const f of normalizedFilters) {
    const hasVariantRowsForAttr = prodRows.some((r) => r.variantId && r.attributeId === f.attrId);
    if (f.isVariation || hasVariantRowsForAttr) {
      variantScopedFilters.push(f);
      continue;
    }
    const matched = prodLevelRows.some((r) => r.attributeId === f.attrId && rowMatches(r, f.accepted));
    if (!matched) return false;
  }

  if (variantScopedFilters.length === 0) return true;

  // Evaluate all variant-scoped filters against EACH candidate variant simultaneously!
  const candidateVariants = (params.product.variants || []).filter((v) => {
    if (!params.requirePurchasableVariant) return true;
    const masterAvail = v.unlimitedStock || v.stock - v.reservedStock > 0;
    const offerAvail = (params.sellerOffers || []).some(
      (o) =>
        o.variantId === v.id &&
        o.status === 'ACTIVE' &&
        (o.unlimitedStock || o.stock - o.reservedStock > 0)
    );
    return masterAvail || offerAvail;
  });

  for (const variant of candidateVariants) {
    const vRows = [...prodLevelRows, ...(variantRowsByVarId.get(variant.id) || [])];
    const allMatchThisVariant = variantScopedFilters.every((f) =>
      vRows.some((r) => r.attributeId === f.attrId && rowMatches(r, f.accepted))
    );
    if (allMatchThisVariant) return true;
  }

  return false;
}

// ============================================================================
// 4. STRICT ALLOWLIST RICH-TEXT HTML SANITIZER (XSS DEFENSE)
// ============================================================================

const ALLOWED_TAGS = new Set([
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'img',
]);

export function sanitizeRichTextHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  // Strip script/style/iframe/object/embed/svg blocks completely with their inner contents
  let html = rawHtml
    .replace(/<(script|style|iframe|object|embed|svg|form|input|textarea|button)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|form|input|textarea|button)[^>]*\/?>/gi, '');

  // Strip HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // Process remaining tags strictly against allowlist
  html = html.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (full.startsWith('</')) {
      return tag === 'br' || tag === 'img' ? '' : `</${tag}>`;
    }
    if (tag === 'a') {
      const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefRaw = (hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '').trim();
      const safeHref = /^https?:\/\/|^\/[^/]/i.test(hrefRaw) ? hrefRaw.replace(/"/g, '&quot;') : '';
      return safeHref
        ? `<a href="${safeHref}" rel="noopener noreferrer nofollow">`
        : '<a>';
    }
    if (tag === 'img') {
      const srcMatch = rawAttrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const altMatch = rawAttrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const srcRaw = (srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || '').trim();
      const safeSrc = /^https?:\/\/|^\/[^/]/i.test(srcRaw) ? srcRaw.replace(/"/g, '&quot;') : '';
      if (!safeSrc) return '';
      const safeAlt = (altMatch?.[1] || altMatch?.[2] || '').replace(/"/g, '&quot;').slice(0, 180);
      return `<img src="${safeSrc}" alt="${safeAlt}" loading="lazy" />`;
    }
    if (tag === 'br') return '<br />';
    return `<${tag}>`;
  });

  return html.trim().slice(0, 40000);
}

// ============================================================================
// 5. CATALOG READINESS CHECKER (INTERNAL DATA QUALITY — BLOCKS PUBLISH ON ERRORS)
// ============================================================================

export interface ReadinessCheckItem {
  code: string;
  category: 'IDENTITY' | 'CONTENT' | 'MEDIA' | 'ATTRIBUTES' | 'VARIANTS' | 'PRICING' | 'INVENTORY' | 'SEO' | 'FEED';
  message: string;
  field?: string;
}

export interface ProductReadinessReport {
  productId: string;
  metricLabel: 'Internal Catalog Data-Quality Readiness (Not a search ranking guarantee)';
  canPublish: boolean;
  readinessPct: number;
  blockingErrors: ReadinessCheckItem[];
  advisoryWarnings: ReadinessCheckItem[];
  passedChecks: ReadinessCheckItem[];
}

export function evaluateProductReadiness(params: {
  product: ProductRecord;
  categories: CategoryRecord[];
  brands: BrandRecord[];
  requiredAttributes: ResolvedCategoryAttribute[];
  productAttrValues: ProductAttributeValueRecord[];
  sellerOffers?: SellerOfferRecord[];
  seoMetadata?: SeoMetadataRecord | null;
}): ProductReadinessReport {
  const { product, requiredAttributes, productAttrValues, sellerOffers = [], seoMetadata } = params;
  const blockingErrors: ReadinessCheckItem[] = [];
  const advisoryWarnings: ReadinessCheckItem[] = [];
  const passedChecks: ReadinessCheckItem[] = [];

  // 1. Identity
  if (!product.titleEn?.trim() || product.titleEn.trim().length < 3) {
    blockingErrors.push({
      code: 'MISSING_TITLE_EN',
      category: 'IDENTITY',
      message: 'English product title is required (minimum 3 characters).',
      field: 'titleEn',
    });
  } else {
    passedChecks.push({ code: 'TITLE_EN_OK', category: 'IDENTITY', message: 'English product title present.' });
  }

  if (!product.titleBn?.trim()) {
    advisoryWarnings.push({
      code: 'MISSING_TITLE_BN',
      category: 'IDENTITY',
      message: 'Bengali product title is recommended for bilingual discovery and SEO.',
      field: 'titleBn',
    });
  } else {
    passedChecks.push({ code: 'TITLE_BN_OK', category: 'IDENTITY', message: 'Bengali product title present.' });
  }

  if (!product.slug?.trim() || !/^[a-z0-9-]+$/.test(product.slug)) {
    blockingErrors.push({
      code: 'INVALID_SLUG',
      category: 'IDENTITY',
      message: 'Clean URL slug (lowercase alphanumeric and hyphens) is required.',
      field: 'slug',
    });
  } else {
    passedChecks.push({ code: 'SLUG_OK', category: 'IDENTITY', message: 'Canonical product slug is valid.' });
  }

  if (!product.categorySlug?.trim()) {
    blockingErrors.push({
      code: 'MISSING_PRIMARY_CATEGORY',
      category: 'IDENTITY',
      message: 'Primary category assignment is required.',
      field: 'categorySlug',
    });
  } else {
    passedChecks.push({ code: 'CATEGORY_OK', category: 'IDENTITY', message: 'Primary category assigned.' });
  }

  // 2. Content
  if (!product.descriptionEn?.trim() || product.descriptionEn.trim().length < 20) {
    blockingErrors.push({
      code: 'DESCRIPTION_TOO_SHORT',
      category: 'CONTENT',
      message: 'Product description must be at least 20 characters for customer clarity and feeds.',
      field: 'descriptionEn',
    });
  } else {
    passedChecks.push({ code: 'DESCRIPTION_OK', category: 'CONTENT', message: 'Product description meets length standard.' });
  }

  // 3. Media
  if (!product.imageUrl?.trim()) {
    blockingErrors.push({
      code: 'MISSING_PRIMARY_IMAGE',
      category: 'MEDIA',
      message: 'A valid primary product image is required before publishing.',
      field: 'imageUrl',
    });
  } else {
    passedChecks.push({ code: 'PRIMARY_IMAGE_OK', category: 'MEDIA', message: 'Primary product image assigned.' });
  }

  // 4. Variants, Pricing (integer poisha), and Inventory
  const variants = product.variants || [];
  if (variants.length === 0) {
    blockingErrors.push({
      code: 'NO_VARIANTS',
      category: 'VARIANTS',
      message: 'Product must have at least one purchasable SKU/variant.',
      field: 'variants',
    });
  } else {
    const skuSet = new Set<string>();
    let hasInvalidSku = false;
    let hasInvalidPrice = false;
    let hasInvalidStock = false;
    for (const v of variants) {
      const sku = (v.sku || '').trim();
      if (!sku || skuSet.has(sku.toLowerCase())) hasInvalidSku = true;
      skuSet.add(sku.toLowerCase());
      const poisha = bdtToPoisha(v.priceBdt);
      if (!Number.isFinite(poisha) || poisha <= 0) hasInvalidPrice = true;
      if (v.compareAtBdt !== undefined && v.compareAtBdt > 0 && v.compareAtBdt < v.priceBdt) {
        advisoryWarnings.push({
          code: `COMPARE_AT_LOWER_${v.sku}`,
          category: 'PRICING',
          message: `Variant ${v.sku} compare-at price (৳${v.compareAtBdt}) is lower than selling price (৳${v.priceBdt}).`,
        });
      }
      if (!v.unlimitedStock && (v.stock < 0 || v.reservedStock < 0 || v.reservedStock > v.stock)) {
        hasInvalidStock = true;
      }
    }
    if (hasInvalidSku) {
      blockingErrors.push({
        code: 'INVALID_OR_DUPLICATE_SKU',
        category: 'VARIANTS',
        message: 'Every variant must have a unique, non-empty SKU.',
      });
    } else {
      passedChecks.push({ code: 'SKUS_UNIQUE', category: 'VARIANTS', message: 'All variant SKUs are unique and non-empty.' });
    }
    if (hasInvalidPrice) {
      blockingErrors.push({
        code: 'INVALID_VARIANT_PRICE',
        category: 'PRICING',
        message: 'Every variant must have a valid positive BDT selling price.',
      });
    } else {
      passedChecks.push({ code: 'PRICING_VALID', category: 'PRICING', message: 'Variant pricing passes integer-poisha checks.' });
    }
    if (hasInvalidStock) {
      blockingErrors.push({
        code: 'STOCK_INVARIANT_BROKEN',
        category: 'INVENTORY',
        message: 'Variant stock bounds violated (reserved stock cannot exceed total stock).',
      });
    } else {
      passedChecks.push({ code: 'STOCK_VALID', category: 'INVENTORY', message: 'Inventory stock invariants verified.' });
    }

    const anyStockAvailable =
      variants.some((v) => v.unlimitedStock || v.stock - v.reservedStock > 0) ||
      sellerOffers.some((o) => o.status === 'ACTIVE' && (o.unlimitedStock || o.stock - o.reservedStock > 0));
    if (!anyStockAvailable) {
      advisoryWarnings.push({
        code: 'OUT_OF_STOCK',
        category: 'INVENTORY',
        message: 'All variants and seller offers currently have zero available stock.',
      });
    }
  }

  // 5. Required Category Attributes
  const prodVals = productAttrValues.filter((r) => r.productId === product.id);
  for (const reqAttr of requiredAttributes.filter((a) => a.isRequired)) {
    const present = prodVals.some(
      (v) => v.attributeId === reqAttr.definition.id && Boolean(v.normalizedValue || v.valueId)
    );
    if (!present) {
      blockingErrors.push({
        code: `MISSING_REQ_ATTR_${reqAttr.definition.code.toUpperCase()}`,
        category: 'ATTRIBUTES',
        message: `Required category attribute "${reqAttr.definition.nameEn}" is missing.`,
        field: `attribute:${reqAttr.definition.code}`,
      });
    } else {
      passedChecks.push({
        code: `REQ_ATTR_OK_${reqAttr.definition.code.toUpperCase()}`,
        category: 'ATTRIBUTES',
        message: `Required attribute "${reqAttr.definition.nameEn}" verified.`,
      });
    }
  }

  // 6. Brand & SEO Advisory checks
  if (!product.brandId) {
    advisoryWarnings.push({
      code: 'MISSING_BRAND',
      category: 'FEED',
      message: 'Assigning a verified Brand improves Google Merchant & AI Shopping feed eligibility.',
      field: 'brandId',
    });
  } else {
    passedChecks.push({ code: 'BRAND_OK', category: 'FEED', message: 'Brand assigned for structured data & feeds.' });
  }

  if (!seoMetadata?.metaDescEn && (!product.descriptionEn || product.descriptionEn.length < 70)) {
    advisoryWarnings.push({
      code: 'SHORT_META_DESC',
      category: 'SEO',
      message: 'Add a 110–155 character SEO meta description for richer search snippets.',
      field: 'seo.metaDescEn',
    });
  } else {
    passedChecks.push({ code: 'SEO_DESC_OK', category: 'SEO', message: 'SEO meta description ready.' });
  }

  if (product.productType === 'book' && !product.bookMeta?.isbn) {
    advisoryWarnings.push({
      code: 'BOOK_MISSING_ISBN',
      category: 'FEED',
      message: 'ISBN-13 is recommended for Book structured data and merchant feeds.',
      field: 'bookMeta.isbn',
    });
  }

  const totalChecks = blockingErrors.length + advisoryWarnings.length + passedChecks.length;
  const readinessPct =
    totalChecks === 0
      ? 100
      : Math.round(((passedChecks.length + advisoryWarnings.length * 0.4) / totalChecks) * 100);

  return {
    productId: product.id,
    metricLabel: 'Internal Catalog Data-Quality Readiness (Not a search ranking guarantee)',
    canPublish: blockingErrors.length === 0,
    readinessPct: Math.max(0, Math.min(100, readinessPct)),
    blockingErrors,
    advisoryWarnings,
    passedChecks,
  };
}

// ============================================================================
// 6. CATEGORY-AWARE PRODUCT COMPARISON ENGINE (AUTHORITATIVE ATTRIBUTES)
// ============================================================================

export interface ComparisonAttributeRow {
  attributeId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  groupNameEn: string;
  groupNameBn: string;
  unit: string | null;
  hasDifference: boolean;
  valuesByProductId: Record<string, { displayEn: string; displayBn: string; numericValue: number | null; known: boolean }>;
}

export interface ProductComparisonMatrix {
  mixedCategories: boolean;
  categorySlugs: string[];
  products: Array<{
    id: string;
    slug: string;
    titleEn: string;
    titleBn: string;
    imageUrl: string | null;
    categorySlug: string;
    categoryEn: string;
    categoryBn: string;
    brandName: string;
    sellerName: string;
    lowestPriceBdt: number;
    compareAtBdt: number | null;
    inStock: boolean;
    offerCount: number;
    warrantyText: string;
    averageRating: number;
    reviewCount: number;
  }>;
  rows: ComparisonAttributeRow[];
}

export function buildCategoryAwareComparison(params: {
  products: ProductRecord[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  sellers: SellerRecord[];
  reviews: ProductReviewRecord[];
  attributeGroups: AttributeGroupRecord[];
  attributeDefinitions: AttributeDefinitionRecord[];
  attributeValues: AttributeValueRecord[];
  productAttrValues: ProductAttributeValueRecord[];
  sellerOffers: SellerOfferRecord[];
}): ProductComparisonMatrix {
  const {
    products,
    brands,
    sellers,
    reviews,
    attributeGroups,
    attributeDefinitions,
    attributeValues,
    productAttrValues,
    sellerOffers,
  } = params;

  const brandById = new Map(brands.map((b) => [b.id, b]));
  const sellerById = new Map(sellers.map((s) => [s.id, s]));
  const groupById = new Map(attributeGroups.map((g) => [g.id, g]));
  const valById = new Map(attributeValues.map((v) => [v.id, v]));

  const categorySlugs = Array.from(new Set(products.map((p) => p.categorySlug)));
  const mixedCategories = categorySlugs.length > 1;

  const summaryProducts = products.map((p) => {
    const activeOffers = sellerOffers.filter((o) => o.productId === p.id && o.status === 'ACTIVE');
    const variantPrices = (p.variants || []).map((v) => v.priceBdt).filter((x) => x > 0);
    const offerPrices = activeOffers.map((o) => poishaToBdt(o.pricePoisha)).filter((x) => x > 0);
    const allPrices = [...variantPrices, ...offerPrices];
    const lowestPriceBdt = allPrices.length > 0 ? Math.min(...allPrices) : 0;
    const compareAtBdt =
      p.variants.find((v) => v.compareAtBdt && v.compareAtBdt > v.priceBdt)?.compareAtBdt ?? null;
    const inStock =
      p.variants.some((v) => v.unlimitedStock || v.stock - v.reservedStock > 0) ||
      activeOffers.some((o) => o.unlimitedStock || o.stock - o.reservedStock > 0);
    const approvedReviews = reviews.filter((r) => r.productId === p.id && r.status === 'APPROVED');
    const averageRating =
      approvedReviews.length > 0
        ? Number((approvedReviews.reduce((acc, r) => acc + r.rating, 0) / approvedReviews.length).toFixed(1))
        : 0;
    const bestOffer = activeOffers.sort((a, b) => a.pricePoisha - b.pricePoisha)[0];
    const warrantyText =
      bestOffer?.warrantyText || p.physicalMeta?.warrantyText || 'Standard BahariMart Seller Policy';

    return {
      id: p.id,
      slug: p.slug,
      titleEn: p.titleEn,
      titleBn: p.titleBn,
      imageUrl: p.imageUrl,
      categorySlug: p.categorySlug,
      categoryEn: p.categoryEn,
      categoryBn: p.categoryBn,
      brandName: (p.brandId && brandById.get(p.brandId)?.nameEn) || p.sellerName || 'BahariMart',
      sellerName: sellerById.get(p.sellerId)?.storeName || p.sellerName,
      lowestPriceBdt,
      compareAtBdt,
      inStock,
      offerCount: Math.max(1, activeOffers.length),
      warrantyText,
      averageRating,
      reviewCount: approvedReviews.length,
    };
  });

  // Collect all comparable definitions present on any compared product
  const productIdSet = new Set(products.map((p) => p.id));
  const relevantAttrIds = new Set<string>();
  for (const pav of productAttrValues) {
    if (productIdSet.has(pav.productId)) {
      relevantAttrIds.add(pav.attributeId);
    }
  }

  const comparableDefs = attributeDefinitions
    .filter((d) => d.status === 'ACTIVE' && d.isComparable && relevantAttrIds.has(d.id))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const rows: ComparisonAttributeRow[] = comparableDefs.map((def) => {
    const group = def.groupId ? groupById.get(def.groupId) : undefined;
    const valuesByProductId: ComparisonAttributeRow['valuesByProductId'] = {};
    const distinctComparableTokens = new Set<string>();

    for (const p of products) {
      const pRows = productAttrValues.filter((r) => r.productId === p.id && r.attributeId === def.id);
      if (pRows.length === 0) {
        valuesByProductId[p.id] = {
          displayEn: 'Unknown',
          displayBn: 'তথ্য নেই',
          numericValue: null,
          known: false,
        };
        distinctComparableTokens.add('__UNKNOWN__');
        continue;
      }

      const enLabels: string[] = [];
      const bnLabels: string[] = [];
      let numericValue: number | null = null;
      const normParts: string[] = [];

      for (const r of pRows) {
        const cv = r.valueId ? valById.get(r.valueId) : undefined;
        if (cv) {
          enLabels.push(cv.labelEn);
          bnLabels.push(cv.labelBn || cv.labelEn);
          normParts.push(cv.code.toLowerCase());
          if (numericValue === null && cv.numericValue !== null) numericValue = cv.numericValue;
        } else if (r.booleanState !== null) {
          enLabels.push(r.booleanState ? 'Yes' : 'No');
          bnLabels.push(r.booleanState ? 'হ্যাঁ' : 'না');
          normParts.push(String(r.booleanState));
        } else {
          const text = r.normalizedValue || r.rawValue;
          enLabels.push(text);
          bnLabels.push(text);
          normParts.push(text.toLowerCase());
          if (numericValue === null && r.numericValue !== null) numericValue = r.numericValue;
        }
      }

      const uniqueEn = Array.from(new Set(enLabels)).join(', ');
      const uniqueBn = Array.from(new Set(bnLabels)).join(', ');
      distinctComparableTokens.add(Array.from(new Set(normParts)).sort().join('|'));
      valuesByProductId[p.id] = {
        displayEn: uniqueEn,
        displayBn: uniqueBn,
        numericValue,
        known: true,
      };
    }

    return {
      attributeId: def.id,
      code: def.code,
      nameEn: def.nameEn,
      nameBn: def.nameBn,
      groupNameEn: group?.nameEn || 'General Specifications',
      groupNameBn: group?.nameBn || 'সাধারণ বিবরণ',
      unit: def.unit,
      hasDifference: distinctComparableTokens.size > 1,
      valuesByProductId,
    };
  });

  return {
    mixedCategories,
    categorySlugs,
    products: summaryProducts,
    rows,
  };
}
