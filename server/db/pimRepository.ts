/**
 * BahariMart Relational PIM Repository (Strict Parameterized SQLite ACID Layer)
 *
 * Manages all Migration 005 relational tables:
 *  - attribute_groups, attribute_definitions, attribute_values
 *  - category_attributes, category_channel_mappings
 *  - manufacturers, product_categories, product_attribute_values
 *  - seller_offers, inventory_batches, product_relationships
 *  - product_bundles, bundle_components
 *  - promotion_rules, promotion_usages
 *  - collections, collection_products
 *  - seo_metadata, catalog_redirects
 */

import type { DatabaseSync } from 'node:sqlite';
import type { SqlCommerceDatabase } from './sqlDatabase';
import {
  type AttributeDefinitionRecord,
  type AttributeGroupRecord,
  type AttributeValueRecord,
  type CatalogRedirectRecord,
  type CategoryAttributeMappingRecord,
  type CategoryChannelMappingRecord,
  type InventoryBatchRecord,
  type ManufacturerRecord,
  type ProductAttributeValueRecord,
  type ProductRelationshipRecord,
  type ProductRelationType,
  type SellerOfferRecord,
  type SeoEntityType,
  type SeoMetadataRecord,
} from '../../src/shared/pimEngine';
import {
  type BundleComponentRecord,
  type CollectionRecord,
  type ProductBundleRecord,
  type PromotionRuleRecord,
} from '../../src/shared/merchandisingEngine';

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class PimRepository {
  private readonly sql: SqlCommerceDatabase;

  constructor(sql: SqlCommerceDatabase) {
    this.sql = sql;
  }

  private get db(): DatabaseSync {
    return this.sql.getConnection();
  }

  // =========================================================================
  // 1. ATTRIBUTE GROUPS, DEFINITIONS & VALUES
  // =========================================================================

  public listAttributeGroups(): AttributeGroupRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM attribute_groups ORDER BY sort_order ASC, name_en ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      slug: String(r.slug),
      nameEn: String(r.name_en),
      nameBn: String(r.name_bn),
      sortOrder: Number(r.sort_order ?? 100),
      status: r.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertAttributeGroup(rec: AttributeGroupRecord): AttributeGroupRecord {
    this.db
      .prepare(
        `INSERT INTO attribute_groups (id, code, slug, name_en, name_bn, sort_order, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           code = excluded.code,
           slug = excluded.slug,
           name_en = excluded.name_en,
           name_bn = excluded.name_bn,
           sort_order = excluded.sort_order,
           status = excluded.status,
           updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.code,
        rec.slug,
        rec.nameEn,
        rec.nameBn,
        rec.sortOrder,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deleteAttributeGroup(id: string): boolean {
    const res = this.db.prepare('DELETE FROM attribute_groups WHERE id = ?').run(id);
    return Number(res.changes ?? 0) > 0;
  }

  public listAttributeDefinitions(): AttributeDefinitionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM attribute_definitions ORDER BY sort_order ASC, name_en ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      groupId: r.group_id ? String(r.group_id) : null,
      code: String(r.code),
      slug: String(r.slug),
      nameEn: String(r.name_en),
      nameBn: String(r.name_bn),
      dataType: String(r.data_type) as AttributeDefinitionRecord['dataType'],
      inputType: String(r.input_type || 'SELECT'),
      dimension: r.dimension ? String(r.dimension) : null,
      unit: r.unit ? String(r.unit) : null,
      precisionDigits: Number(r.precision_digits ?? 2),
      minVal: r.min_val !== null && r.min_val !== undefined ? Number(r.min_val) : null,
      maxVal: r.max_val !== null && r.max_val !== undefined ? Number(r.max_val) : null,
      validationRules: safeJsonParse<Record<string, unknown>>(r.validation_json, {}),
      sortOrder: Number(r.sort_order ?? 100),
      isPublic: Number(r.is_public ?? 1) === 1,
      isFilterable: Number(r.is_filterable ?? 1) === 1,
      isSearchable: Number(r.is_searchable ?? 1) === 1,
      isComparable: Number(r.is_comparable ?? 1) === 1,
      isVariation: Number(r.is_variation ?? 0) === 1,
      schemaProperty: r.schema_property ? String(r.schema_property) : null,
      feedMapping: r.feed_mapping ? String(r.feed_mapping) : null,
      status: r.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public getAttributeDefinition(id: string): AttributeDefinitionRecord | null {
    return this.listAttributeDefinitions().find((d) => d.id === id) ?? null;
  }

  public countProductValuesForAttribute(attributeId: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM product_attribute_values WHERE attribute_id = ?')
      .get(attributeId) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public upsertAttributeDefinition(rec: AttributeDefinitionRecord): AttributeDefinitionRecord {
    const existing = this.getAttributeDefinition(rec.id);
    if (existing && existing.dataType !== rec.dataType) {
      const inUseCount = this.countProductValuesForAttribute(rec.id);
      if (inUseCount > 0) {
        throw new Error(
          `Cannot change dataType of attribute "${existing.code}" from ${existing.dataType} to ${rec.dataType} while ${inUseCount} product values exist.`
        );
      }
    }
    this.db
      .prepare(
        `INSERT INTO attribute_definitions (
          id, group_id, code, slug, name_en, name_bn, data_type, input_type, dimension, unit,
          precision_digits, min_val, max_val, validation_json, sort_order,
          is_public, is_filterable, is_searchable, is_comparable, is_variation,
          schema_property, feed_mapping, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          group_id = excluded.group_id,
          code = excluded.code,
          slug = excluded.slug,
          name_en = excluded.name_en,
          name_bn = excluded.name_bn,
          data_type = excluded.data_type,
          input_type = excluded.input_type,
          dimension = excluded.dimension,
          unit = excluded.unit,
          precision_digits = excluded.precision_digits,
          min_val = excluded.min_val,
          max_val = excluded.max_val,
          validation_json = excluded.validation_json,
          sort_order = excluded.sort_order,
          is_public = excluded.is_public,
          is_filterable = excluded.is_filterable,
          is_searchable = excluded.is_searchable,
          is_comparable = excluded.is_comparable,
          is_variation = excluded.is_variation,
          schema_property = excluded.schema_property,
          feed_mapping = excluded.feed_mapping,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.groupId,
        rec.code,
        rec.slug,
        rec.nameEn,
        rec.nameBn,
        rec.dataType,
        rec.inputType,
        rec.dimension,
        rec.unit,
        rec.precisionDigits,
        rec.minVal,
        rec.maxVal,
        JSON.stringify(rec.validationRules || {}),
        rec.sortOrder,
        rec.isPublic ? 1 : 0,
        rec.isFilterable ? 1 : 0,
        rec.isSearchable ? 1 : 0,
        rec.isComparable ? 1 : 0,
        rec.isVariation ? 1 : 0,
        rec.schemaProperty,
        rec.feedMapping,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deleteAttributeDefinition(id: string): { deleted: boolean; blockedReason?: string } {
    const inUse = this.countProductValuesForAttribute(id);
    if (inUse > 0) {
      return {
        deleted: false,
        blockedReason: `Attribute is referenced by ${inUse} product/variant specification values. Archive it or migrate values first.`,
      };
    }
    const res = this.db.prepare('DELETE FROM attribute_definitions WHERE id = ?').run(id);
    return { deleted: Number(res.changes ?? 0) > 0 };
  }

  public listAttributeValues(attributeId?: string): AttributeValueRecord[] {
    const rows = (
      attributeId
        ? this.db
            .prepare('SELECT * FROM attribute_values WHERE attribute_id = ? ORDER BY sort_order ASC, label_en ASC')
            .all(attributeId)
        : this.db.prepare('SELECT * FROM attribute_values ORDER BY attribute_id ASC, sort_order ASC, label_en ASC').all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      attributeId: String(r.attribute_id),
      code: String(r.code),
      labelEn: String(r.label_en),
      labelBn: String(r.label_bn),
      aliases: safeJsonParse<string[]>(r.aliases_json, []),
      numericValue: r.numeric_value !== null && r.numeric_value !== undefined ? Number(r.numeric_value) : null,
      unit: r.unit ? String(r.unit) : null,
      hexColor: r.hex_color ? String(r.hex_color) : null,
      swatchImage: r.swatch_image ? String(r.swatch_image) : null,
      sortOrder: Number(r.sort_order ?? 100),
      status: r.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertAttributeValue(rec: AttributeValueRecord): AttributeValueRecord {
    this.db
      .prepare(
        `INSERT INTO attribute_values (
          id, attribute_id, code, label_en, label_bn, aliases_json, numeric_value, unit,
          hex_color, swatch_image, sort_order, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code = excluded.code,
          label_en = excluded.label_en,
          label_bn = excluded.label_bn,
          aliases_json = excluded.aliases_json,
          numeric_value = excluded.numeric_value,
          unit = excluded.unit,
          hex_color = excluded.hex_color,
          swatch_image = excluded.swatch_image,
          sort_order = excluded.sort_order,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.attributeId,
        rec.code,
        rec.labelEn,
        rec.labelBn,
        JSON.stringify(rec.aliases || []),
        rec.numericValue,
        rec.unit,
        rec.hexColor,
        rec.swatchImage,
        rec.sortOrder,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deleteAttributeValue(id: string): { deleted: boolean; blockedReason?: string } {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM product_attribute_values WHERE value_id = ?')
      .get(id) as { cnt?: number } | undefined;
    const inUse = Number(row?.cnt ?? 0);
    if (inUse > 0) {
      return {
        deleted: false,
        blockedReason: `Attribute value is in use by ${inUse} products/variants. Archive or reassign first.`,
      };
    }
    const res = this.db.prepare('DELETE FROM attribute_values WHERE id = ?').run(id);
    return { deleted: Number(res.changes ?? 0) > 0 };
  }

  // =========================================================================
  // 2. CATEGORY-ATTRIBUTE MAPPINGS & CHANNEL TAXONOMY MAPPINGS
  // =========================================================================

  public listCategoryAttributeMappings(categoryId?: string): CategoryAttributeMappingRecord[] {
    const rows = (
      categoryId
        ? this.db
            .prepare('SELECT * FROM category_attributes WHERE category_id = ? ORDER BY sort_order ASC')
            .all(categoryId)
        : this.db.prepare('SELECT * FROM category_attributes ORDER BY category_id ASC, sort_order ASC').all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      categoryId: String(r.category_id),
      attributeId: String(r.attribute_id),
      groupOverrideId: r.group_override_id ? String(r.group_override_id) : null,
      isRequired: Number(r.is_required ?? 0) === 1,
      isVisibleSpec: Number(r.is_visible_spec ?? 1) === 1,
      isFilterable: Number(r.is_filterable ?? 1) === 1,
      isSearchable: Number(r.is_searchable ?? 1) === 1,
      isComparable: Number(r.is_comparable ?? 1) === 1,
      isVariation: Number(r.is_variation ?? 0) === 1,
      allowedValueIds: safeJsonParse<string[]>(r.allowed_value_ids_json, []),
      sortOrder: Number(r.sort_order ?? 100),
      inheritToChildren: Number(r.inherit_to_children ?? 1) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertCategoryAttributeMapping(
    rec: CategoryAttributeMappingRecord
  ): CategoryAttributeMappingRecord {
    this.db
      .prepare(
        `INSERT INTO category_attributes (
          id, category_id, attribute_id, group_override_id, is_required, is_visible_spec,
          is_filterable, is_searchable, is_comparable, is_variation, allowed_value_ids_json,
          sort_order, inherit_to_children, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(category_id, attribute_id) DO UPDATE SET
          group_override_id = excluded.group_override_id,
          is_required = excluded.is_required,
          is_visible_spec = excluded.is_visible_spec,
          is_filterable = excluded.is_filterable,
          is_searchable = excluded.is_searchable,
          is_comparable = excluded.is_comparable,
          is_variation = excluded.is_variation,
          allowed_value_ids_json = excluded.allowed_value_ids_json,
          sort_order = excluded.sort_order,
          inherit_to_children = excluded.inherit_to_children,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.categoryId,
        rec.attributeId,
        rec.groupOverrideId,
        rec.isRequired ? 1 : 0,
        rec.isVisibleSpec ? 1 : 0,
        rec.isFilterable ? 1 : 0,
        rec.isSearchable ? 1 : 0,
        rec.isComparable ? 1 : 0,
        rec.isVariation ? 1 : 0,
        JSON.stringify(rec.allowedValueIds || []),
        rec.sortOrder,
        rec.inheritToChildren ? 1 : 0,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deleteCategoryAttributeMapping(categoryId: string, attributeId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM category_attributes WHERE category_id = ? AND attribute_id = ?')
      .run(categoryId, attributeId);
    return Number(res.changes ?? 0) > 0;
  }

  public listCategoryChannelMappings(categoryId?: string): CategoryChannelMappingRecord[] {
    const rows = (
      categoryId
        ? this.db.prepare('SELECT * FROM category_channel_mappings WHERE category_id = ?').all(categoryId)
        : this.db.prepare('SELECT * FROM category_channel_mappings').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      categoryId: String(r.category_id),
      channel: String(r.channel) as CategoryChannelMappingRecord['channel'],
      taxonomyId: String(r.taxonomy_id),
      taxonomyPath: String(r.taxonomy_path),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertCategoryChannelMapping(rec: CategoryChannelMappingRecord): CategoryChannelMappingRecord {
    this.db
      .prepare(
        `INSERT INTO category_channel_mappings (id, category_id, channel, taxonomy_id, taxonomy_path, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(category_id, channel) DO UPDATE SET
           taxonomy_id = excluded.taxonomy_id,
           taxonomy_path = excluded.taxonomy_path,
           updated_at = excluded.updated_at`
      )
      .run(rec.id, rec.categoryId, rec.channel, rec.taxonomyId, rec.taxonomyPath, rec.updatedAt);
    return rec;
  }

  // =========================================================================
  // 3. MANUFACTURERS & PRODUCT ATTRIBUTE VALUES
  // =========================================================================

  public listManufacturers(): ManufacturerRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM manufacturers ORDER BY name_en ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      slug: String(r.slug),
      nameEn: String(r.name_en),
      nameBn: String(r.name_bn),
      countryOfOrigin: String(r.country_of_origin || 'Bangladesh'),
      website: r.website ? String(r.website) : null,
      descriptionEn: String(r.description_en || ''),
      descriptionBn: String(r.description_bn || ''),
      status: r.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertManufacturer(rec: ManufacturerRecord): ManufacturerRecord {
    this.db
      .prepare(
        `INSERT INTO manufacturers (
          id, code, slug, name_en, name_bn, country_of_origin, website, description_en, description_bn, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code = excluded.code,
          slug = excluded.slug,
          name_en = excluded.name_en,
          name_bn = excluded.name_bn,
          country_of_origin = excluded.country_of_origin,
          website = excluded.website,
          description_en = excluded.description_en,
          description_bn = excluded.description_bn,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.code,
        rec.slug,
        rec.nameEn,
        rec.nameBn,
        rec.countryOfOrigin,
        rec.website,
        rec.descriptionEn,
        rec.descriptionBn,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deleteManufacturer(id: string): boolean {
    const res = this.db.prepare('DELETE FROM manufacturers WHERE id = ?').run(id);
    return Number(res.changes ?? 0) > 0;
  }

  public listProductAttributeValues(productId?: string): ProductAttributeValueRecord[] {
    const rows = (
      productId
        ? this.db.prepare('SELECT * FROM product_attribute_values WHERE product_id = ?').all(productId)
        : this.db.prepare('SELECT * FROM product_attribute_values').all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      productId: String(r.product_id),
      variantId: r.variant_id ? String(r.variant_id) : null,
      attributeId: String(r.attribute_id),
      valueId: r.value_id ? String(r.value_id) : null,
      rawValue: String(r.raw_value || ''),
      normalizedValue: String(r.normalized_value || ''),
      numericValue: r.numeric_value !== null && r.numeric_value !== undefined ? Number(r.numeric_value) : null,
      unit: r.unit ? String(r.unit) : null,
      booleanState:
        r.boolean_state === null || r.boolean_state === undefined
          ? null
          : Number(r.boolean_state) === 1,
      updatedAt: String(r.updated_at),
    }));
  }

  public replaceProductAttributeValues(
    productId: string,
    values: ProductAttributeValueRecord[]
  ): ProductAttributeValueRecord[] {
    return this.sql.inTransaction(() => {
      this.db.prepare('DELETE FROM product_attribute_values WHERE product_id = ?').run(productId);
      const ins = this.db.prepare(
        `INSERT INTO product_attribute_values (
          id, product_id, variant_id, attribute_id, value_id, raw_value, normalized_value,
          numeric_value, unit, boolean_state, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const v of values) {
        ins.run(
          v.id,
          productId,
          v.variantId ?? null,
          v.attributeId,
          v.valueId ?? null,
          v.rawValue,
          v.normalizedValue,
          v.numericValue ?? null,
          v.unit ?? null,
          v.booleanState === null ? null : v.booleanState ? 1 : 0,
          v.updatedAt
        );
      }
      return values;
    });
  }

  public setProductCategories(
    productId: string,
    primaryCategoryId: string,
    secondaryCategoryIds: string[]
  ): void {
    this.sql.inTransaction(() => {
      this.db.prepare('DELETE FROM product_categories WHERE product_id = ?').run(productId);
      const ins = this.db.prepare(
        'INSERT OR IGNORE INTO product_categories (product_id, category_id, is_primary, sort_order) VALUES (?, ?, ?, ?)'
      );
      ins.run(productId, primaryCategoryId, 1, 0);
      secondaryCategoryIds.forEach((cid, idx) => {
        if (cid && cid !== primaryCategoryId) {
          ins.run(productId, cid, 0, idx + 1);
        }
      });
    });
  }

  public getProductCategories(productId: string): Array<{ categoryId: string; isPrimary: boolean }> {
    const rows = this.db
      .prepare('SELECT category_id, is_primary FROM product_categories WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC')
      .all(productId) as Array<{ category_id: string; is_primary: number }>;
    return rows.map((r) => ({ categoryId: r.category_id, isPrimary: Number(r.is_primary) === 1 }));
  }

  // =========================================================================
  // 4. MULTI-VENDOR SELLER OFFERS & INVENTORY BATCHES
  // =========================================================================

  public listSellerOffers(filter?: { productId?: string; variantId?: string; sellerId?: string }): SellerOfferRecord[] {
    let query = 'SELECT * FROM seller_offers WHERE 1=1';
    const params: Array<string> = [];
    if (filter?.productId) {
      query += ' AND product_id = ?';
      params.push(filter.productId);
    }
    if (filter?.variantId) {
      query += ' AND variant_id = ?';
      params.push(filter.variantId);
    }
    if (filter?.sellerId) {
      query += ' AND seller_id = ?';
      params.push(filter.sellerId);
    }
    query += ' ORDER BY price_poisha ASC, created_at ASC';
    const rows = this.db.prepare(query).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      productId: String(r.product_id),
      variantId: String(r.variant_id),
      sellerId: String(r.seller_id),
      sellerSku: String(r.seller_sku),
      pricePoisha: Number(r.price_poisha),
      compareAtPoisha: r.compare_at_poisha !== null && r.compare_at_poisha !== undefined ? Number(r.compare_at_poisha) : null,
      costPoisha: r.cost_poisha !== null && r.cost_poisha !== undefined ? Number(r.cost_poisha) : null,
      stock: Number(r.stock),
      reservedStock: Number(r.reserved_stock),
      unlimitedStock: Number(r.unlimited_stock ?? 0) === 1,
      conditionGrade: String(r.condition_grade || 'NEW') as SellerOfferRecord['conditionGrade'],
      warrantyText: String(r.warranty_text || ''),
      deliveryPolicy: String(r.delivery_policy || ''),
      handlingDays: Number(r.handling_days ?? 2),
      codAllowed: Number(r.cod_allowed ?? 1) === 1,
      status: String(r.status || 'ACTIVE') as SellerOfferRecord['status'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public getSellerOfferById(offerId: string): SellerOfferRecord | null {
    const r = this.db
      .prepare('SELECT * FROM seller_offers WHERE id = ? LIMIT 1')
      .get(offerId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      productId: String(r.product_id),
      variantId: String(r.variant_id),
      sellerId: String(r.seller_id),
      sellerSku: String(r.seller_sku),
      pricePoisha: Number(r.price_poisha),
      compareAtPoisha: r.compare_at_poisha !== null && r.compare_at_poisha !== undefined ? Number(r.compare_at_poisha) : null,
      costPoisha: r.cost_poisha !== null && r.cost_poisha !== undefined ? Number(r.cost_poisha) : null,
      stock: Number(r.stock),
      reservedStock: Number(r.reserved_stock),
      unlimitedStock: Number(r.unlimited_stock ?? 0) === 1,
      conditionGrade: String(r.condition_grade || 'NEW') as SellerOfferRecord['conditionGrade'],
      warrantyText: String(r.warranty_text || ''),
      deliveryPolicy: String(r.delivery_policy || ''),
      handlingDays: Number(r.handling_days ?? 2),
      codAllowed: Number(r.cod_allowed ?? 1) === 1,
      status: String(r.status || 'ACTIVE') as SellerOfferRecord['status'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  public upsertSellerOffer(rec: SellerOfferRecord): SellerOfferRecord {
    this.db
      .prepare(
        `INSERT INTO seller_offers (
          id, product_id, variant_id, seller_id, seller_sku, price_poisha, compare_at_poisha, cost_poisha,
          stock, reserved_stock, unlimited_stock, condition_grade, warranty_text, delivery_policy,
          handling_days, cod_allowed, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(variant_id, seller_id) DO UPDATE SET
          seller_sku = excluded.seller_sku,
          price_poisha = excluded.price_poisha,
          compare_at_poisha = excluded.compare_at_poisha,
          cost_poisha = excluded.cost_poisha,
          stock = excluded.stock,
          reserved_stock = excluded.reserved_stock,
          unlimited_stock = excluded.unlimited_stock,
          condition_grade = excluded.condition_grade,
          warranty_text = excluded.warranty_text,
          delivery_policy = excluded.delivery_policy,
          handling_days = excluded.handling_days,
          cod_allowed = excluded.cod_allowed,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.productId,
        rec.variantId,
        rec.sellerId,
        rec.sellerSku,
        rec.pricePoisha,
        rec.compareAtPoisha,
        rec.costPoisha,
        rec.stock,
        rec.reservedStock,
        rec.unlimitedStock ? 1 : 0,
        rec.conditionGrade,
        rec.warrantyText,
        rec.deliveryPolicy,
        rec.handlingDays,
        rec.codAllowed ? 1 : 0,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return this.listSellerOffers({ variantId: rec.variantId, sellerId: rec.sellerId })[0] || rec;
  }

  public reserveSellerOfferStockInTx(offerId: string, quantity: number): void {
    const offer = this.getSellerOfferById(offerId);
    if (!offer || offer.status !== 'ACTIVE') {
      throw new Error(`Seller offer "${offerId}" is unavailable.`);
    }
    if (!offer.unlimitedStock && offer.stock - offer.reservedStock < quantity) {
      throw new Error(`Insufficient seller offer stock for SKU "${offer.sellerSku}".`);
    }
    if (!offer.unlimitedStock) {
      this.db
        .prepare('UPDATE seller_offers SET reserved_stock = reserved_stock + ?, updated_at = ? WHERE id = ?')
        .run(quantity, new Date().toISOString(), offerId);
    }
  }

  public releaseSellerOfferStockInTx(offerId: string, quantity: number): void {
    this.db
      .prepare(
        'UPDATE seller_offers SET reserved_stock = MAX(0, reserved_stock - ?), updated_at = ? WHERE id = ?'
      )
      .run(quantity, new Date().toISOString(), offerId);
  }

  public deleteSellerOffer(offerId: string): boolean {
    const res = this.db.prepare('DELETE FROM seller_offers WHERE id = ?').run(offerId);
    return Number(res.changes ?? 0) > 0;
  }

  public listInventoryBatches(productId?: string): InventoryBatchRecord[] {
    const rows = (
      productId
        ? this.db.prepare('SELECT * FROM inventory_batches WHERE product_id = ? ORDER BY expires_at ASC').all(productId)
        : this.db.prepare('SELECT * FROM inventory_batches ORDER BY expires_at ASC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      productId: String(r.product_id),
      variantId: String(r.variant_id),
      sellerOfferId: r.seller_offer_id ? String(r.seller_offer_id) : null,
      warehouseCode: String(r.warehouse_code),
      batchNumber: String(r.batch_number),
      lotCode: String(r.lot_code || ''),
      manufacturedAt: r.manufactured_at ? String(r.manufactured_at) : null,
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      qtyAvailable: Number(r.qty_available),
      qtyReserved: Number(r.qty_reserved),
      supplierRef: String(r.supplier_ref || ''),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertInventoryBatch(rec: InventoryBatchRecord): InventoryBatchRecord {
    this.db
      .prepare(
        `INSERT INTO inventory_batches (
          id, product_id, variant_id, seller_offer_id, warehouse_code, batch_number, lot_code,
          manufactured_at, expires_at, qty_available, qty_reserved, supplier_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          warehouse_code = excluded.warehouse_code,
          batch_number = excluded.batch_number,
          lot_code = excluded.lot_code,
          manufactured_at = excluded.manufactured_at,
          expires_at = excluded.expires_at,
          qty_available = excluded.qty_available,
          qty_reserved = excluded.qty_reserved,
          supplier_ref = excluded.supplier_ref,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.productId,
        rec.variantId,
        rec.sellerOfferId,
        rec.warehouseCode,
        rec.batchNumber,
        rec.lotCode,
        rec.manufacturedAt,
        rec.expiresAt,
        rec.qtyAvailable,
        rec.qtyReserved,
        rec.supplierRef,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  // =========================================================================
  // 5. PRODUCT RELATIONSHIPS
  // =========================================================================

  public listProductRelationships(sourceProductId?: string): ProductRelationshipRecord[] {
    const rows = (
      sourceProductId
        ? this.db
            .prepare('SELECT * FROM product_relationships WHERE source_product_id = ? ORDER BY relation_type ASC, sort_order ASC')
            .all(sourceProductId)
        : this.db.prepare('SELECT * FROM product_relationships ORDER BY source_product_id ASC, sort_order ASC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sourceProductId: String(r.source_product_id),
      targetProductId: String(r.target_product_id),
      relationType: String(r.relation_type) as ProductRelationType,
      sortOrder: Number(r.sort_order ?? 100),
      createdAt: String(r.created_at),
    }));
  }

  public replaceProductRelationships(
    sourceProductId: string,
    relations: Array<{ id: string; targetProductId: string; relationType: ProductRelationType; sortOrder: number; createdAt: string }>
  ): void {
    this.sql.inTransaction(() => {
      this.db.prepare('DELETE FROM product_relationships WHERE source_product_id = ?').run(sourceProductId);
      const ins = this.db.prepare(
        `INSERT OR IGNORE INTO product_relationships (id, source_product_id, target_product_id, relation_type, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const rel of relations) {
        if (rel.targetProductId === sourceProductId) continue;
        ins.run(rel.id, sourceProductId, rel.targetProductId, rel.relationType, rel.sortOrder, rel.createdAt);
      }
    });
  }

  // =========================================================================
  // 6. PRODUCT BUNDLES & MULTIPACKS
  // =========================================================================

  public listProductBundles(): ProductBundleRecord[] {
    const bundleRows = this.db
      .prepare('SELECT * FROM product_bundles ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    const compRows = this.db
      .prepare('SELECT * FROM bundle_components ORDER BY sort_order ASC')
      .all() as Array<Record<string, unknown>>;

    const compsByBundle = new Map<string, BundleComponentRecord[]>();
    for (const r of compRows) {
      const list = compsByBundle.get(String(r.bundle_id)) || [];
      list.push({
        id: String(r.id),
        bundleId: String(r.bundle_id),
        componentProductId: String(r.component_product_id),
        defaultVariantId: r.default_variant_id ? String(r.default_variant_id) : null,
        allowedVariantIds: safeJsonParse<string[]>(r.allowed_variant_ids_json, []),
        isRequired: Number(r.is_required ?? 1) === 1,
        defaultQty: Number(r.default_qty ?? 1),
        minQty: Number(r.min_qty ?? 1),
        maxQty: Number(r.max_qty ?? 10),
        componentDiscountPct: Number(r.component_discount_pct ?? 0),
        sortOrder: Number(r.sort_order ?? 100),
      });
      compsByBundle.set(String(r.bundle_id), list);
    }

    return bundleRows.map((r) => ({
      id: String(r.id),
      bundleProductId: String(r.bundle_product_id),
      slug: String(r.slug),
      titleEn: String(r.title_en),
      titleBn: String(r.title_bn),
      bundleType: String(r.bundle_type) as ProductBundleRecord['bundleType'],
      sourceType: r.source_type === 'MANUFACTURER' ? 'MANUFACTURER' : 'MERCHANT',
      pricingMethod: String(r.pricing_method) as ProductBundleRecord['pricingMethod'],
      fixedPricePoisha: r.fixed_price_poisha !== null && r.fixed_price_poisha !== undefined ? Number(r.fixed_price_poisha) : null,
      discountValue: Number(r.discount_value ?? 0),
      startsAt: r.starts_at ? String(r.starts_at) : null,
      endsAt: r.ends_at ? String(r.ends_at) : null,
      status: String(r.status) as ProductBundleRecord['status'],
      components: compsByBundle.get(String(r.id)) || [],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public getBundleByProductId(productId: string): ProductBundleRecord | null {
    return this.listProductBundles().find((b) => b.bundleProductId === productId) ?? null;
  }

  public getBundleBySlug(slug: string): ProductBundleRecord | null {
    return this.listProductBundles().find((b) => b.slug === slug) ?? null;
  }

  public upsertProductBundle(rec: ProductBundleRecord): ProductBundleRecord {
    return this.sql.inTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO product_bundles (
            id, bundle_product_id, slug, title_en, title_bn, bundle_type, source_type,
            pricing_method, fixed_price_poisha, discount_value, starts_at, ends_at, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            slug = excluded.slug,
            title_en = excluded.title_en,
            title_bn = excluded.title_bn,
            bundle_type = excluded.bundle_type,
            source_type = excluded.source_type,
            pricing_method = excluded.pricing_method,
            fixed_price_poisha = excluded.fixed_price_poisha,
            discount_value = excluded.discount_value,
            starts_at = excluded.starts_at,
            ends_at = excluded.ends_at,
            status = excluded.status,
            updated_at = excluded.updated_at`
        )
        .run(
          rec.id,
          rec.bundleProductId,
          rec.slug,
          rec.titleEn,
          rec.titleBn,
          rec.bundleType,
          rec.sourceType,
          rec.pricingMethod,
          rec.fixedPricePoisha,
          rec.discountValue,
          rec.startsAt,
          rec.endsAt,
          rec.status,
          rec.createdAt,
          rec.updatedAt
        );

      this.db.prepare('DELETE FROM bundle_components WHERE bundle_id = ?').run(rec.id);
      const insComp = this.db.prepare(
        `INSERT INTO bundle_components (
          id, bundle_id, component_product_id, default_variant_id, allowed_variant_ids_json,
          is_required, default_qty, min_qty, max_qty, component_discount_pct, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const c of rec.components) {
        insComp.run(
          c.id,
          rec.id,
          c.componentProductId,
          c.defaultVariantId,
          JSON.stringify(c.allowedVariantIds || []),
          c.isRequired ? 1 : 0,
          c.defaultQty,
          c.minQty,
          c.maxQty,
          c.componentDiscountPct,
          c.sortOrder
        );
      }
      return rec;
    });
  }

  public deleteProductBundle(id: string): boolean {
    const res = this.db.prepare('DELETE FROM product_bundles WHERE id = ?').run(id);
    return Number(res.changes ?? 0) > 0;
  }

  // =========================================================================
  // 7. PROMOTION RULES & ATOMIC USAGE/BUDGET RECORDING
  // =========================================================================

  public listPromotionRules(): PromotionRuleRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM promotion_rules ORDER BY priority ASC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      code: r.code ? String(r.code) : null,
      nameEn: String(r.name_en),
      nameBn: String(r.name_bn),
      descriptionEn: String(r.description_en || ''),
      descriptionBn: String(r.description_bn || ''),
      promotionType: String(r.promotion_type) as PromotionRuleRecord['promotionType'],
      discountValue: Number(r.discount_value ?? 0),
      maxDiscountPoisha: r.max_discount_poisha !== null && r.max_discount_poisha !== undefined ? Number(r.max_discount_poisha) : null,
      minSpendPoisha: Number(r.min_spend_poisha ?? 0),
      ruleGroupOp: r.rule_group_op === 'OR' ? 'OR' : 'AND',
      rules: safeJsonParse(r.rules_json, []),
      exclusions: safeJsonParse(r.exclusions_json, []),
      stackingPolicy: String(r.stacking_policy || 'EXCLUSIVE') as PromotionRuleRecord['stackingPolicy'],
      priority: Number(r.priority ?? 100),
      usageLimit: r.usage_limit !== null && r.usage_limit !== undefined ? Number(r.usage_limit) : null,
      usageCount: Number(r.usage_count ?? 0),
      perCustomerLimit: r.per_customer_limit !== null && r.per_customer_limit !== undefined ? Number(r.per_customer_limit) : null,
      budgetPoisha: r.budget_poisha !== null && r.budget_poisha !== undefined ? Number(r.budget_poisha) : null,
      spentPoisha: Number(r.spent_poisha ?? 0),
      fundingSplitSellerPct: Number(r.funding_split_seller_pct ?? 0),
      timezone: String(r.timezone || 'Asia/Dhaka'),
      startsAt: r.starts_at ? String(r.starts_at) : null,
      endsAt: r.ends_at ? String(r.ends_at) : null,
      publicVisible: Number(r.public_visible ?? 1) === 1,
      status: String(r.status || 'ACTIVE') as PromotionRuleRecord['status'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertPromotionRule(rec: PromotionRuleRecord): PromotionRuleRecord {
    this.db
      .prepare(
        `INSERT INTO promotion_rules (
          id, slug, code, name_en, name_bn, description_en, description_bn, promotion_type,
          discount_value, max_discount_poisha, min_spend_poisha, rule_group_op, rules_json, exclusions_json,
          stacking_policy, priority, usage_limit, usage_count, per_customer_limit, budget_poisha,
          spent_poisha, funding_split_seller_pct, timezone, starts_at, ends_at, public_visible, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          slug = excluded.slug,
          code = excluded.code,
          name_en = excluded.name_en,
          name_bn = excluded.name_bn,
          description_en = excluded.description_en,
          description_bn = excluded.description_bn,
          promotion_type = excluded.promotion_type,
          discount_value = excluded.discount_value,
          max_discount_poisha = excluded.max_discount_poisha,
          min_spend_poisha = excluded.min_spend_poisha,
          rule_group_op = excluded.rule_group_op,
          rules_json = excluded.rules_json,
          exclusions_json = excluded.exclusions_json,
          stacking_policy = excluded.stacking_policy,
          priority = excluded.priority,
          usage_limit = excluded.usage_limit,
          per_customer_limit = excluded.per_customer_limit,
          budget_poisha = excluded.budget_poisha,
          funding_split_seller_pct = excluded.funding_split_seller_pct,
          timezone = excluded.timezone,
          starts_at = excluded.starts_at,
          ends_at = excluded.ends_at,
          public_visible = excluded.public_visible,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.slug,
        rec.code,
        rec.nameEn,
        rec.nameBn,
        rec.descriptionEn,
        rec.descriptionBn,
        rec.promotionType,
        rec.discountValue,
        rec.maxDiscountPoisha,
        rec.minSpendPoisha,
        rec.ruleGroupOp,
        JSON.stringify(rec.rules || []),
        JSON.stringify(rec.exclusions || []),
        rec.stackingPolicy,
        rec.priority,
        rec.usageLimit,
        rec.usageCount,
        rec.perCustomerLimit,
        rec.budgetPoisha,
        rec.spentPoisha,
        rec.fundingSplitSellerPct,
        rec.timezone,
        rec.startsAt,
        rec.endsAt,
        rec.publicVisible ? 1 : 0,
        rec.status,
        rec.createdAt,
        rec.updatedAt
      );
    return rec;
  }

  public deletePromotionRule(id: string): boolean {
    const res = this.db.prepare('DELETE FROM promotion_rules WHERE id = ?').run(id);
    return Number(res.changes ?? 0) > 0;
  }

  public getCustomerPromotionUsageCounts(customerPhone: string): Record<string, number> {
    const rows = this.db
      .prepare('SELECT promotion_id, COUNT(*) AS cnt FROM promotion_usages WHERE customer_phone = ? GROUP BY promotion_id')
      .all(customerPhone) as Array<{ promotion_id: string; cnt: number }>;
    const out: Record<string, number> = {};
    for (const r of rows) out[r.promotion_id] = Number(r.cnt);
    return out;
  }

  public recordPromotionUsageInTx(params: {
    id: string;
    promotionId: string;
    orderId: string;
    customerPhone: string;
    discountPoisha: number;
    snapshot: Record<string, unknown>;
    createdAt: string;
  }): void {
    const row = this.db
      .prepare('SELECT usage_limit, usage_count, per_customer_limit, budget_poisha, spent_poisha FROM promotion_rules WHERE id = ?')
      .get(params.promotionId) as
      | {
          usage_limit: number | null;
          usage_count: number;
          per_customer_limit: number | null;
          budget_poisha: number | null;
          spent_poisha: number;
        }
      | undefined;
    if (!row) throw new Error(`Promotion "${params.promotionId}" not found.`);
    if (row.usage_limit !== null && row.usage_count >= row.usage_limit) {
      throw new Error('Promotion global usage limit exceeded.');
    }
    if (row.budget_poisha !== null && row.spent_poisha + params.discountPoisha > row.budget_poisha) {
      throw new Error('Promotion campaign budget exceeded.');
    }
    if (row.per_customer_limit !== null) {
      const custCnt = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM promotion_usages WHERE promotion_id = ? AND customer_phone = ?')
        .get(params.promotionId, params.customerPhone) as { cnt?: number } | undefined;
      if (Number(custCnt?.cnt ?? 0) >= row.per_customer_limit) {
        throw new Error('Per-customer promotion usage limit exceeded.');
      }
    }

    this.db
      .prepare(
        `INSERT INTO promotion_usages (id, promotion_id, order_id, customer_phone, discount_poisha, snapshot_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.id,
        params.promotionId,
        params.orderId,
        params.customerPhone,
        params.discountPoisha,
        JSON.stringify(params.snapshot || {}),
        params.createdAt
      );
    this.db
      .prepare(
        'UPDATE promotion_rules SET usage_count = usage_count + 1, spent_poisha = spent_poisha + ?, updated_at = ? WHERE id = ?'
      )
      .run(params.discountPoisha, params.createdAt, params.promotionId);
  }

  // =========================================================================
  // 8. MANUAL & DYNAMIC COLLECTIONS
  // =========================================================================

  public listCollections(): CollectionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM collections ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    const cpRows = this.db
      .prepare('SELECT collection_id, product_id FROM collection_products ORDER BY pinned DESC, sort_order ASC')
      .all() as Array<{ collection_id: string; product_id: string }>;

    const manualByCol = new Map<string, string[]>();
    for (const cp of cpRows) {
      const list = manualByCol.get(cp.collection_id) || [];
      list.push(cp.product_id);
      manualByCol.set(cp.collection_id, list);
    }

    return rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      nameEn: String(r.name_en),
      nameBn: String(r.name_bn),
      descriptionEn: String(r.description_en || ''),
      descriptionBn: String(r.description_bn || ''),
      mode: r.mode === 'DYNAMIC' ? 'DYNAMIC' : 'MANUAL',
      ruleGroupOp: r.rule_group_op === 'OR' ? 'OR' : 'AND',
      rules: safeJsonParse(r.rules_json, []),
      sortBy: String(r.sort_by || 'featured') as CollectionRecord['sortBy'],
      productLimit: Number(r.product_limit ?? 48),
      startsAt: r.starts_at ? String(r.starts_at) : null,
      endsAt: r.ends_at ? String(r.ends_at) : null,
      navPlacement: String(r.nav_placement || 'none'),
      homePlacement: Number(r.home_placement ?? 0) === 1,
      seoIndexable: Number(r.seo_indexable ?? 1) === 1,
      status: String(r.status || 'ACTIVE') as CollectionRecord['status'],
      manualProductIds: manualByCol.get(String(r.id)) || [],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertCollection(rec: CollectionRecord): CollectionRecord {
    return this.sql.inTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO collections (
            id, slug, name_en, name_bn, description_en, description_bn, mode, rule_group_op,
            rules_json, sort_by, product_limit, starts_at, ends_at, nav_placement, home_placement,
            seo_indexable, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            slug = excluded.slug,
            name_en = excluded.name_en,
            name_bn = excluded.name_bn,
            description_en = excluded.description_en,
            description_bn = excluded.description_bn,
            mode = excluded.mode,
            rule_group_op = excluded.rule_group_op,
            rules_json = excluded.rules_json,
            sort_by = excluded.sort_by,
            product_limit = excluded.product_limit,
            starts_at = excluded.starts_at,
            ends_at = excluded.ends_at,
            nav_placement = excluded.nav_placement,
            home_placement = excluded.home_placement,
            seo_indexable = excluded.seo_indexable,
            status = excluded.status,
            updated_at = excluded.updated_at`
        )
        .run(
          rec.id,
          rec.slug,
          rec.nameEn,
          rec.nameBn,
          rec.descriptionEn,
          rec.descriptionBn,
          rec.mode,
          rec.ruleGroupOp,
          JSON.stringify(rec.rules || []),
          rec.sortBy,
          rec.productLimit,
          rec.startsAt,
          rec.endsAt,
          rec.navPlacement,
          rec.homePlacement ? 1 : 0,
          rec.seoIndexable ? 1 : 0,
          rec.status,
          rec.createdAt,
          rec.updatedAt
        );

      this.db.prepare('DELETE FROM collection_products WHERE collection_id = ?').run(rec.id);
      const ins = this.db.prepare(
        'INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order, pinned) VALUES (?, ?, ?, ?)'
      );
      (rec.manualProductIds || []).forEach((pid, idx) => {
        ins.run(rec.id, pid, idx, 0);
      });
      return rec;
    });
  }

  public deleteCollection(id: string): boolean {
    const res = this.db.prepare('DELETE FROM collections WHERE id = ?').run(id);
    return Number(res.changes ?? 0) > 0;
  }

  // =========================================================================
  // 9. SHARED SEO METADATA & AUTOMATIC SLUG REDIRECTS
  // =========================================================================

  public listSeoMetadata(entityType?: SeoEntityType): SeoMetadataRecord[] {
    const rows = (
      entityType
        ? this.db.prepare('SELECT * FROM seo_metadata WHERE entity_type = ?').all(entityType)
        : this.db.prepare('SELECT * FROM seo_metadata').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      entityType: String(r.entity_type) as SeoEntityType,
      entityId: String(r.entity_id),
      seoTitleEn: String(r.seo_title_en || ''),
      seoTitleBn: String(r.seo_title_bn || ''),
      metaDescEn: String(r.meta_desc_en || ''),
      metaDescBn: String(r.meta_desc_bn || ''),
      h1En: String(r.h1_en || ''),
      h1Bn: String(r.h1_bn || ''),
      canonicalUrl: String(r.canonical_url || ''),
      robotsPolicy: String(r.robots_policy || 'index, follow'),
      ogTitle: String(r.og_title || ''),
      ogDesc: String(r.og_desc || ''),
      ogImage: String(r.og_image || ''),
      sitemapEligible: Number(r.sitemap_eligible ?? 1) === 1,
      hreflang: safeJsonParse<Record<string, string>>(r.hreflang_json, {}),
      schemaOverrides: safeJsonParse<Record<string, unknown>>(r.schema_overrides_json, {}),
      updatedAt: String(r.updated_at),
    }));
  }

  public getSeoMetadata(entityType: SeoEntityType, entityId: string): SeoMetadataRecord | null {
    const r = this.db
      .prepare('SELECT * FROM seo_metadata WHERE entity_type = ? AND entity_id = ? LIMIT 1')
      .get(entityType, entityId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      entityType: String(r.entity_type) as SeoEntityType,
      entityId: String(r.entity_id),
      seoTitleEn: String(r.seo_title_en || ''),
      seoTitleBn: String(r.seo_title_bn || ''),
      metaDescEn: String(r.meta_desc_en || ''),
      metaDescBn: String(r.meta_desc_bn || ''),
      h1En: String(r.h1_en || ''),
      h1Bn: String(r.h1_bn || ''),
      canonicalUrl: String(r.canonical_url || ''),
      robotsPolicy: String(r.robots_policy || 'index, follow'),
      ogTitle: String(r.og_title || ''),
      ogDesc: String(r.og_desc || ''),
      ogImage: String(r.og_image || ''),
      sitemapEligible: Number(r.sitemap_eligible ?? 1) === 1,
      hreflang: safeJsonParse<Record<string, string>>(r.hreflang_json, {}),
      schemaOverrides: safeJsonParse<Record<string, unknown>>(r.schema_overrides_json, {}),
      updatedAt: String(r.updated_at),
    };
  }

  public upsertSeoMetadata(rec: SeoMetadataRecord): SeoMetadataRecord {
    this.db
      .prepare(
        `INSERT INTO seo_metadata (
          id, entity_type, entity_id, seo_title_en, seo_title_bn, meta_desc_en, meta_desc_bn,
          h1_en, h1_bn, canonical_url, robots_policy, og_title, og_desc, og_image,
          sitemap_eligible, hreflang_json, schema_overrides_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entity_type, entity_id) DO UPDATE SET
          seo_title_en = excluded.seo_title_en,
          seo_title_bn = excluded.seo_title_bn,
          meta_desc_en = excluded.meta_desc_en,
          meta_desc_bn = excluded.meta_desc_bn,
          h1_en = excluded.h1_en,
          h1_bn = excluded.h1_bn,
          canonical_url = excluded.canonical_url,
          robots_policy = excluded.robots_policy,
          og_title = excluded.og_title,
          og_desc = excluded.og_desc,
          og_image = excluded.og_image,
          sitemap_eligible = excluded.sitemap_eligible,
          hreflang_json = excluded.hreflang_json,
          schema_overrides_json = excluded.schema_overrides_json,
          updated_at = excluded.updated_at`
      )
      .run(
        rec.id,
        rec.entityType,
        rec.entityId,
        rec.seoTitleEn,
        rec.seoTitleBn,
        rec.metaDescEn,
        rec.metaDescBn,
        rec.h1En,
        rec.h1Bn,
        rec.canonicalUrl,
        rec.robotsPolicy,
        rec.ogTitle,
        rec.ogDesc,
        rec.ogImage,
        rec.sitemapEligible ? 1 : 0,
        JSON.stringify(rec.hreflang || {}),
        JSON.stringify(rec.schemaOverrides || {}),
        rec.updatedAt
      );
    return rec;
  }

  public listCatalogRedirects(): CatalogRedirectRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM catalog_redirects ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sourcePath: String(r.source_path),
      targetPath: String(r.target_path),
      statusCode: Number(r.status_code) === 302 ? 302 : 301,
      entityType: String(r.entity_type || 'CUSTOM'),
      entityId: r.entity_id ? String(r.entity_id) : null,
      hits: Number(r.hits ?? 0),
      active: Number(r.active ?? 1) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertCatalogRedirect(params: {
    id: string;
    sourcePath: string;
    targetPath: string;
    statusCode?: 301 | 302;
    entityType?: string;
    entityId?: string | null;
  }): CatalogRedirectRecord {
    const nowIso = new Date().toISOString();
    const cleanSource = params.sourcePath.trim().replace(/\/+$/, '') || '/';
    const cleanTarget = params.targetPath.trim().replace(/\/+$/, '') || '/';
    if (cleanSource === cleanTarget) {
      throw new Error('Redirect sourcePath and targetPath cannot be identical.');
    }
    this.db
      .prepare(
        `INSERT INTO catalog_redirects (
          id, source_path, target_path, status_code, entity_type, entity_id, hits, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
        ON CONFLICT(source_path) DO UPDATE SET
          target_path = excluded.target_path,
          status_code = excluded.status_code,
          entity_type = excluded.entity_type,
          entity_id = excluded.entity_id,
          active = 1,
          updated_at = excluded.updated_at`
      )
      .run(
        params.id,
        cleanSource,
        cleanTarget,
        params.statusCode ?? 301,
        params.entityType || 'CUSTOM',
        params.entityId ?? null,
        nowIso,
        nowIso
      );
    return this.findActiveRedirect(cleanSource)!;
  }

  public findActiveRedirect(sourcePath: string): CatalogRedirectRecord | null {
    const clean = sourcePath.trim().replace(/\/+$/, '') || '/';
    const r = this.db
      .prepare('SELECT * FROM catalog_redirects WHERE source_path = ? AND active = 1 LIMIT 1')
      .get(clean) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      sourcePath: String(r.source_path),
      targetPath: String(r.target_path),
      statusCode: Number(r.status_code) === 302 ? 302 : 301,
      entityType: String(r.entity_type || 'CUSTOM'),
      entityId: r.entity_id ? String(r.entity_id) : null,
      hits: Number(r.hits ?? 0),
      active: true,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  public incrementCatalogRedirectHit(id: string): void {
    this.db
      .prepare('UPDATE catalog_redirects SET hits = hits + 1, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), id);
  }
}
