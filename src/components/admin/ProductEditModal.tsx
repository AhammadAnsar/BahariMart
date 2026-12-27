import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  getProductType,
  type ProductRecord,
} from '../../shared/commerce';
import { buildCategoryTreeList } from '../../shared/productCatalogMeta';
import type {
  AttributeRecord,
  BrandRecord,
  CategoryRecord,
  SellerRecord,
  SizeGuideRecord,
  TagRecord,
  TopicRecord,
} from '../../types/commerce';
import { api } from '../../lib/api';
import {
  buildLandingConfigFromEditor,
  createLandingEditorState,
  ProductLandingConfigFields,
  type LandingEditorState,
} from '../ProductLandingConfigFields';

interface ProductEditModalProps {
  product: ProductRecord | null;
  sellers: SellerRecord[];
  brands: BrandRecord[];
  categories: CategoryRecord[];
  attributes: AttributeRecord[];
  sizeGuides: SizeGuideRecord[];
  tags: TagRecord[];
  topics: TopicRecord[];
  onClose: () => void;
  onSaved: (updated: ProductRecord) => Promise<void> | void;
}

export function ProductEditModal({
  product,
  sellers,
  brands,
  categories,
  attributes,
  sizeGuides,
  tags,
  topics,
  onClose,
  onSaved,
}: ProductEditModalProps) {
  const [titleEn, setTitleEn] = useState('');
  const [titleBn, setTitleBn] = useState('');
  const [subtitleEn, setSubtitleEn] = useState('');
  const [subtitleBn, setSubtitleBn] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [descriptionBn, setDescriptionBn] = useState('');
  const [categoryEn, setCategoryEn] = useState('');
  const [categoryBn, setCategoryBn] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [sizeGuideId, setSizeGuideId] = useState('');
  const [originEn, setOriginEn] = useState('');
  const [originBn, setOriginBn] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);

  const [priceBdt, setPriceBdt] = useState('0');
  const [compareAtBdt, setCompareAtBdt] = useState('');
  const [stock, setStock] = useState('0');
  const [sku, setSku] = useState('');
  const [variantLabelEn, setVariantLabelEn] = useState('');

  // Book specs
  const [authorName, setAuthorName] = useState('');
  const [authorNameBn, setAuthorNameBn] = useState('');
  const [publisherName, setPublisherName] = useState('');
  const [publisherNameBn, setPublisherNameBn] = useState('');
  const [isbn, setIsbn] = useState('');
  const [pages, setPages] = useState('');
  const [edition, setEdition] = useState('');
  const [binding, setBinding] = useState('hardcover');

  // Digital specs
  const [fileFormat, setFileFormat] = useState('');
  const [fileSizeMb, setFileSizeMb] = useState('');
  const [version, setVersion] = useState('');
  const [licenseType, setLicenseType] = useState('');
  const [downloadFileName, setDownloadFileName] = useState('');

  // Relational links
  const [selectedAttributeIds, setSelectedAttributeIds] = useState<string[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [landingState, setLandingState] = useState<LandingEditorState>(() =>
    createLandingEditorState()
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categoryTree = useMemo(() => buildCategoryTreeList(categories), [categories]);

  useEffect(() => {
    if (!product) return;
    setTitleEn(product.titleEn);
    setTitleBn(product.titleBn);
    setSubtitleEn(product.subtitleEn);
    setSubtitleBn(product.subtitleBn);
    setDescriptionEn(product.descriptionEn);
    setDescriptionBn(product.descriptionBn);
    setCategoryEn(product.categoryEn);
    setCategoryBn(product.categoryBn);
    setCategorySlug(product.categorySlug);
    setSellerId(product.sellerId);
    setBrandId(product.brandId ?? '');
    setSizeGuideId(product.sizeGuideId ?? '');
    setOriginEn(product.originEn);
    setOriginBn(product.originBn);
    setImageUrl(product.imageUrl || '');
    setActive(product.active);

    const v0 = product.variants[0];
    setPriceBdt(String(v0?.priceBdt ?? 0));
    setCompareAtBdt(v0?.compareAtBdt ? String(v0.compareAtBdt) : '');
    setStock(String(v0?.stock ?? 0));
    setSku(v0?.sku ?? '');
    setVariantLabelEn(v0?.labelEn ?? 'Standard');

    setAuthorName(product.bookMeta?.authorName ?? '');
    setAuthorNameBn(product.bookMeta?.authorNameBn ?? '');
    setPublisherName(product.bookMeta?.publisherName ?? '');
    setPublisherNameBn(product.bookMeta?.publisherNameBn ?? '');
    setIsbn(product.bookMeta?.isbn ?? '');
    setPages(product.bookMeta?.pages ? String(product.bookMeta.pages) : '');
    setEdition(product.bookMeta?.edition ?? '');
    setBinding(product.bookMeta?.binding ?? 'hardcover');

    setFileFormat(product.digitalMeta?.fileFormat ?? '');
    setFileSizeMb(product.digitalMeta?.fileSizeMb ? String(product.digitalMeta.fileSizeMb) : '');
    setVersion(product.digitalMeta?.version ?? '');
    setLicenseType(product.digitalMeta?.licenseType ?? '');
    setDownloadFileName(product.digitalMeta?.downloadFileName ?? '');

    setSelectedAttributeIds(Array.isArray(product.attributeIds) ? product.attributeIds : []);
    setSelectedTagIds(Array.isArray(product.tagIds) ? product.tagIds : []);
    setSelectedTopicIds(Array.isArray(product.topicIds) ? product.topicIds : []);
    setLandingState(createLandingEditorState(product));
    setError(null);
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const pType = getProductType(product);

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleCategoryChange = (nextSlug: string) => {
    setCategorySlug(nextSlug);
    const match = categories.find((c) => c.slug === nextSlug);
    if (match) {
      setCategoryEn(match.nameEn);
      setCategoryBn(match.nameBn);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(priceBdt);
    if (!titleEn.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError('Product title and positive BDT price are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        titleEn: titleEn.trim(),
        titleBn: titleBn.trim() || titleEn.trim(),
        subtitleEn: subtitleEn.trim(),
        subtitleBn: subtitleBn.trim(),
        descriptionEn: descriptionEn.trim(),
        descriptionBn: descriptionBn.trim(),
        categorySlug: categorySlug.trim() || product.categorySlug,
        categoryEn: categoryEn.trim() || product.categoryEn,
        categoryBn: categoryBn.trim() || product.categoryBn,
        sellerId,
        brandId: brandId || null,
        sizeGuideId: sizeGuideId || null,
        originEn: originEn.trim(),
        originBn: originBn.trim(),
        imageUrl: imageUrl.trim() || null,
        active,
        priceBdt: parsedPrice,
        compareAtBdt: compareAtBdt.trim() ? Number(compareAtBdt) : undefined,
        stock: Number(stock) || 0,
        sku: sku.trim(),
        variantLabelEn: variantLabelEn.trim(),
        attributeIds: selectedAttributeIds,
        tagIds: selectedTagIds,
        topicIds: selectedTopicIds,
        pageLayout: landingState.pageLayout,
        landingConfig:
          landingState.pageLayout === 'landing'
            ? buildLandingConfigFromEditor(landingState) ?? null
            : null,
      };

      if (pType === 'book') {
        payload.authorName = authorName.trim();
        payload.authorNameBn = authorNameBn.trim() || authorName.trim();
        payload.publisherName = publisherName.trim();
        payload.publisherNameBn = publisherNameBn.trim() || publisherName.trim();
        payload.isbn = isbn.trim();
        payload.pages = pages.trim() ? Number(pages) : undefined;
        payload.edition = edition.trim();
        payload.binding = binding;
      }

      if (pType === 'digital') {
        payload.fileFormat = fileFormat.trim();
        payload.fileSizeMb = fileSizeMb.trim() ? Number(fileSizeMb) : undefined;
        payload.version = version.trim();
        payload.licenseType = licenseType.trim();
        payload.downloadFileName = downloadFileName.trim();
      }

      const res = await api.editAdminProduct(product.id, payload);
      await onSaved(res.product);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 py-6 overflow-y-auto bg-[#0F172A]/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-product-title"
        className="w-full max-w-2xl bg-white border border-[#E6EAF2] rounded-xl shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-[#E6EAF2] flex items-center justify-between gap-4">
          <div>
            <h2 id="edit-product-title" className="text-base font-semibold text-[#0F172A]">
              Edit Product ({pType === 'book' ? 'Book' : pType === 'digital' ? 'Digital' : 'Physical'})
            </h2>
            <p className="text-xs text-[#64748B] font-mono-tabular mt-0.5">{product.slug}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product editor"
            className="h-8 w-8 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto text-xs">
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ep-title-en" className="block font-medium text-[#334155] mb-1">
                Title (English) *
              </label>
              <input
                id="ep-title-en"
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="ep-title-bn" className="block font-medium text-[#334155] mb-1">
                Title (Bangla)
              </label>
              <input
                id="ep-title-bn"
                type="text"
                value={titleBn}
                onChange={(e) => setTitleBn(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="ep-price" className="block font-medium text-[#334155] mb-1">
                Price (BDT) *
              </label>
              <input
                id="ep-price"
                type="number"
                min={1}
                required
                value={priceBdt}
                onChange={(e) => setPriceBdt(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="ep-compare" className="block font-medium text-[#334155] mb-1">
                Compare-At Price (BDT)
              </label>
              <input
                id="ep-compare"
                type="number"
                min={0}
                value={compareAtBdt}
                onChange={(e) => setCompareAtBdt(e.target.value)}
                placeholder="Optional"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="ep-sku" className="block font-medium text-[#334155] mb-1">
                Primary SKU
              </label>
              <input
                id="ep-sku"
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="ep-stock" className="block font-medium text-[#334155] mb-1">
                {pType === 'digital' ? 'Stock (Unlimited for Digital)' : 'Stock Quantity'}
              </label>
              <input
                id="ep-stock"
                type="number"
                min={0}
                disabled={pType === 'digital'}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular text-[#0F172A] disabled:bg-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="ep-cat-slug" className="block font-medium text-[#334155] mb-1">
                Category
              </label>
              <select
                id="ep-cat-slug"
                value={categorySlug}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                {!categories.some((c) => c.slug === categorySlug) && categorySlug && (
                  <option value={categorySlug}>{categoryEn || categorySlug}</option>
                )}
                {categoryTree.map((item) => (
                  <option key={item.category.id} value={item.category.slug}>
                    {'— '.repeat(item.depth)}
                    {item.category.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ep-seller" className="block font-medium text-[#334155] mb-1">
                Vendor Store
              </label>
              <select
                id="ep-seller"
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ep-brand" className="block font-medium text-[#334155] mb-1">
                Brand
              </label>
              <select
                id="ep-brand"
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="">— No Brand —</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ep-size-guide" className="block font-medium text-[#334155] mb-1">
                Size Guide
              </label>
              <select
                id="ep-size-guide"
                value={sizeGuideId}
                onChange={(e) => setSizeGuideId(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="">— Auto-match by category —</option>
                {sizeGuides.map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    {sg.titleEn} ({sg.unit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ep-image" className="block font-medium text-[#334155] mb-1">
                Image URL (https:// or /...)
              </label>
              <input
                id="ep-image"
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/src/assets/images/..."
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="ep-variant-label" className="block font-medium text-[#334155] mb-1">
                Primary Variant Label
              </label>
              <input
                id="ep-variant-label"
                type="text"
                value={variantLabelEn}
                onChange={(e) => setVariantLabelEn(e.target.value)}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ep-desc-en" className="block font-medium text-[#334155] mb-1">
              Description (English)
            </label>
            <textarea
              id="ep-desc-en"
              rows={2}
              value={descriptionEn}
              onChange={(e) => setDescriptionEn(e.target.value)}
              className="w-full p-2.5 border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {pType === 'book' && (
            <div className="p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-3">
              <p className="font-semibold text-[#0F172A]">Book Publication Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ep-author" className="block font-medium text-[#334155] mb-1">
                    Author (English)
                  </label>
                  <input
                    id="ep-author"
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="ep-publisher" className="block font-medium text-[#334155] mb-1">
                    Publisher (English)
                  </label>
                  <input
                    id="ep-publisher"
                    type="text"
                    value={publisherName}
                    onChange={(e) => setPublisherName(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="ep-isbn" className="block font-medium text-[#334155] mb-1">
                    ISBN
                  </label>
                  <input
                    id="ep-isbn"
                    type="text"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md font-mono-tabular"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ep-pages" className="block font-medium text-[#334155] mb-1">
                      Pages
                    </label>
                    <input
                      id="ep-pages"
                      type="number"
                      min={1}
                      value={pages}
                      onChange={(e) => setPages(e.target.value)}
                      className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="ep-binding" className="block font-medium text-[#334155] mb-1">
                      Binding
                    </label>
                    <select
                      id="ep-binding"
                      value={binding}
                      onChange={(e) => setBinding(e.target.value)}
                      className="w-full h-8.5 px-2 bg-white border border-[#CBD5E1] rounded-md"
                    >
                      <option value="hardcover">Hardcover</option>
                      <option value="paperback">Paperback</option>
                      <option value="ebook-only">E-Book Only</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {pType === 'digital' && (
            <div className="p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-3">
              <p className="font-semibold text-[#0F172A]">Digital Deliverable Metadata</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ep-format" className="block font-medium text-[#334155] mb-1">
                    File Format
                  </label>
                  <input
                    id="ep-format"
                    type="text"
                    value={fileFormat}
                    onChange={(e) => setFileFormat(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="ep-size" className="block font-medium text-[#334155] mb-1">
                    Size (MB)
                  </label>
                  <input
                    id="ep-size"
                    type="number"
                    step="0.1"
                    value={fileSizeMb}
                    onChange={(e) => setFileSizeMb(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="ep-ver" className="block font-medium text-[#334155] mb-1">
                    Version
                  </label>
                  <input
                    id="ep-ver"
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Relational Attributes, Tags & Topics Assignment */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-2">
              <p className="font-semibold text-[#0F172A]">
                Attributes ({selectedAttributeIds.length})
              </p>
              <div className="max-h-28 overflow-y-auto space-y-1.5">
                {attributes.length === 0 ? (
                  <p className="text-[#64748B]">No attributes created yet.</p>
                ) : (
                  attributes.map((attr) => (
                    <label
                      key={attr.id}
                      className="flex items-center gap-2 text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedAttributeIds.includes(attr.id)}
                        onChange={() =>
                          toggleId(selectedAttributeIds, attr.id, setSelectedAttributeIds)
                        }
                        className="accent-[#2563EB]"
                      />
                      <span className="truncate">{attr.nameEn}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-2">
              <p className="font-semibold text-[#0F172A]">Tags ({selectedTagIds.length})</p>
              <div className="max-h-28 overflow-y-auto space-y-1.5">
                {tags.length === 0 ? (
                  <p className="text-[#64748B]">No tags created yet.</p>
                ) : (
                  tags.map((tag) => (
                    <label
                      key={tag.id}
                      className="flex items-center gap-2 text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTagIds.includes(tag.id)}
                        onChange={() => toggleId(selectedTagIds, tag.id, setSelectedTagIds)}
                        className="accent-[#2563EB]"
                      />
                      <span className="truncate">#{tag.nameEn}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-2">
              <p className="font-semibold text-[#0F172A]">
                Topics ({selectedTopicIds.length})
              </p>
              <div className="max-h-28 overflow-y-auto space-y-1.5">
                {topics.length === 0 ? (
                  <p className="text-[#64748B]">No topics created yet.</p>
                ) : (
                  topics.map((topic) => (
                    <label
                      key={topic.id}
                      className="flex items-center gap-2 text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTopicIds.includes(topic.id)}
                        onChange={() => toggleId(selectedTopicIds, topic.id, setSelectedTopicIds)}
                        className="accent-[#2563EB]"
                      />
                      <span className="truncate">{topic.titleEn}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>

          <ProductLandingConfigFields
            value={landingState}
            onChange={setLandingState}
            idPrefix="ep-landing"
          />

          <label className="inline-flex items-center gap-2 text-[#0F172A] font-medium cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="accent-[#111827]"
            />
            <span>Published (visible on live storefront)</span>
          </label>

          <div className="pt-3 border-t border-[#E6EAF2] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white font-medium cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
