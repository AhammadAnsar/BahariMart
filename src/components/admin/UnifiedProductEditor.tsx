import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Package,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getProductType,
  isProductPublishable,
  type ProductRecord,
  type ProductType,
  type ProductVariant,
  type VariantFormatKind,
} from '../../shared/commerce';
import type {
  BrandRecord,
  CategoryRecord,
  MediaAssetRecord,
  SellerRecord,
  SizeGuideRecord,
  TagRecord,
} from '../../types/commerce';
import { api } from '../../lib/api';

interface UnifiedProductEditorProps {
  mode: 'create' | 'edit';
  product?: ProductRecord | null;
  sellers: SellerRecord[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  tags: TagRecord[];
  sizeGuides: SizeGuideRecord[];
  mediaLibrary: MediaAssetRecord[];
  onSaved: (product: ProductRecord) => void;
  onCancel: () => void;
  onTaxonomyCreated?: () => void;
}

interface EditableVariantRow {
  id?: string;
  sku: string;
  labelEn: string;
  labelBn: string;
  priceBdt: string;
  compareAtBdt: string;
  stock: string;
  reservedStock: number;
  weightGrams: string;
  fulfillmentMode: 'physical' | 'digital';
  formatKind: VariantFormatKind;
  unlimitedStock: boolean;
  downloadFileName: string;
}

function makeDefaultVariant(productType: ProductType, idx = 0): EditableVariantRow {
  const isDigital = productType === 'digital';
  return {
    sku: `BM-${Date.now().toString(36).toUpperCase().slice(-5)}-${idx + 1}`,
    labelEn: isDigital ? 'Digital Download' : productType === 'book' ? 'Paperback' : 'Standard',
    labelBn: isDigital ? 'ডিজিটাল ডাউনলোড' : productType === 'book' ? 'পেপারব্যাক' : 'স্ট্যান্ডার্ড',
    priceBdt: '450',
    compareAtBdt: '',
    stock: isDigital ? '9999' : '25',
    reservedStock: 0,
    weightGrams: isDigital ? '0' : '500',
    fulfillmentMode: isDigital ? 'digital' : 'physical',
    formatKind: isDigital ? 'download' : productType === 'book' ? 'printed' : 'standard',
    unlimitedStock: isDigital,
    downloadFileName: isDigital ? 'product-pack.pdf' : '',
  };
}

function variantsFromProduct(product: ProductRecord): EditableVariantRow[] {
  if (!product.variants || product.variants.length === 0) {
    return [makeDefaultVariant(getProductType(product), 0)];
  }
  return product.variants.map((v) => ({
    id: v.id,
    sku: v.sku,
    labelEn: v.labelEn,
    labelBn: v.labelBn || v.labelEn,
    priceBdt: String(v.priceBdt),
    compareAtBdt: v.compareAtBdt ? String(v.compareAtBdt) : '',
    stock: String(v.stock),
    reservedStock: v.reservedStock ?? 0,
    weightGrams: String(v.weightGrams ?? 0),
    fulfillmentMode: v.fulfillmentMode === 'digital' ? 'digital' : 'physical',
    formatKind: v.formatKind || (v.fulfillmentMode === 'digital' ? 'download' : 'standard'),
    unlimitedStock: Boolean(v.unlimitedStock),
    downloadFileName: v.downloadFileName || '',
  }));
}

export function UnifiedProductEditor({
  mode,
  product,
  sellers,
  categories,
  brands,
  tags,
  sizeGuides,
  mediaLibrary,
  onSaved,
  onCancel,
  onTaxonomyCreated,
}: UnifiedProductEditorProps) {
  const initialType: ProductType = product ? getProductType(product) : 'physical';

  const [productType, setProductType] = useState<ProductType>(initialType);
  const [titleEn, setTitleEn] = useState(product?.titleEn || '');
  const [titleBn, setTitleBn] = useState(product?.titleBn || '');
  const [slug, setSlug] = useState(product?.slug || '');
  const [subtitleEn, setSubtitleEn] = useState(product?.subtitleEn || '');
  const [subtitleBn, setSubtitleBn] = useState(product?.subtitleBn || '');
  const [descriptionEn, setDescriptionEn] = useState(product?.descriptionEn || '');
  const [descriptionBn, setDescriptionBn] = useState(product?.descriptionBn || '');
  const [sellerId, setSellerId] = useState(
    product?.sellerId ||
      sellers.find((s) => s.id === 'seller-baharimart-official')?.id ||
      sellers[0]?.id ||
      ''
  );
  const [categorySlug, setCategorySlug] = useState(
    product?.categorySlug || categories[0]?.slug || 'organic-pantry'
  );
  const [brandId, setBrandId] = useState(product?.brandId || '');
  const [sizeGuideId, setSizeGuideId] = useState(product?.sizeGuideId || '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(product?.tagIds || []);
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || '');
  const [active, setActive] = useState(product ? product.active : true);
  const [pageLayout, setPageLayout] = useState<'standard' | 'landing'>(
    product?.pageLayout === 'landing' ? 'landing' : 'standard'
  );

  // Full multi-variant matrix state
  const [variants, setVariants] = useState<EditableVariantRow[]>(() =>
    product ? variantsFromProduct(product) : [makeDefaultVariant(initialType, 0)]
  );

  // Type-specific metadata (progressive disclosure)
  const [authorName, setAuthorName] = useState(product?.bookMeta?.authorName || '');
  const [authorNameBn, setAuthorNameBn] = useState(product?.bookMeta?.authorNameBn || '');
  const [publisherName, setPublisherName] = useState(product?.bookMeta?.publisherName || '');
  const [isbn, setIsbn] = useState(product?.bookMeta?.isbn || '');
  const [pages, setPages] = useState(product?.bookMeta?.pages ? String(product.bookMeta.pages) : '');
  const [edition, setEdition] = useState(product?.bookMeta?.edition || '');

  const [warrantyText, setWarrantyText] = useState(product?.physicalMeta?.warrantyText || '');
  const [originEn, setOriginEn] = useState(product?.originEn || 'Bangladesh');
  const [returnPolicyDays, setReturnPolicyDays] = useState(
    String(product?.physicalMeta?.returnPolicyDays ?? 7)
  );
  const [expiryNote, setExpiryNote] = useState(product?.physicalMeta?.weightLabel || '');
  const [materialOrModel, setMaterialOrModel] = useState('');

  const [fileFormat, setFileFormat] = useState(product?.digitalMeta?.fileFormat || 'PDF / DOCX');
  const [fileSizeMb, setFileSizeMb] = useState(
    product?.digitalMeta?.fileSizeMb ? String(product.digitalMeta.fileSizeMb) : '2.5'
  );
  const [licenseNote, setLicenseNote] = useState(
    product?.digitalMeta?.licenseType || 'Single User License'
  );

  // UI panels
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showAdvancedSeo, setShowAdvancedSeo] = useState(false);
  const [keywordsText, setKeywordsText] = useState((product?.keywords || []).join(', '));

  // Inline quick taxonomy creators
  const [quickCatName, setQuickCatName] = useState('');
  const [showQuickCat, setShowQuickCat] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');
  const [showQuickBrand, setShowQuickBrand] = useState(false);
  const [quickTagName, setQuickTagName] = useState('');
  const [showQuickTag, setShowQuickTag] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.slug === categorySlug),
    [categories, categorySlug]
  );

  // Live embedded Product Readiness Checklist
  const readiness = useMemo(() => {
    const checks = [
      { label: 'English title (min 2 chars)', ok: titleEn.trim().length >= 2 },
      { label: 'Bangla title localized', ok: titleBn.trim().length >= 2 },
      { label: 'Product image attached', ok: Boolean(imageUrl.trim()) },
      {
        label: 'Valid pricing on all variants',
        ok:
          variants.length > 0 &&
          variants.every((v) => Number(v.priceBdt) > 0 && v.sku.trim().length > 0),
      },
      { label: 'Category & Seller assigned', ok: Boolean(categorySlug && sellerId) },
      { label: 'Description written', ok: descriptionEn.trim().length >= 12 },
      {
        label:
          productType === 'book'
            ? 'Book author & publisher set'
            : productType === 'digital'
              ? 'Digital format & filename set'
              : 'Origin / fulfillment details set',
        ok:
          productType === 'book'
            ? Boolean(authorName.trim() && publisherName.trim())
            : productType === 'digital'
              ? Boolean(fileFormat.trim())
              : Boolean(originEn.trim()),
      },
    ];
    const passed = checks.filter((c) => c.ok).length;
    const score = Math.round((passed / checks.length) * 100);
    return { checks, passed, total: checks.length, score };
  }, [titleEn, titleBn, imageUrl, variants, categorySlug, sellerId, descriptionEn, productType, authorName, publisherName, fileFormat, originEn]);

  const handleUploadImage = (file: File) => {
    if (!file) return;
    setUploadingMedia(true);
    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadMediaAsset({
          filename: file.name,
          dataBase64: String(reader.result || ''),
          altText: titleEn || file.name,
          folder: 'products',
        });
        setImageUrl(res.mediaAsset.url);
        onTaxonomyCreated?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Image upload failed');
      } finally {
        setUploadingMedia(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQuickCreateCategory = async () => {
    if (!quickCatName.trim()) return;
    try {
      const res = await api.createAdminCategory({
        nameEn: quickCatName.trim(),
        nameBn: quickCatName.trim(),
      });
      setCategorySlug(res.category.slug);
      setQuickCatName('');
      setShowQuickCat(false);
      onTaxonomyCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category');
    }
  };

  const handleQuickCreateBrand = async () => {
    if (!quickBrandName.trim()) return;
    try {
      const res = await api.createAdminBrand({
        nameEn: quickBrandName.trim(),
        nameBn: quickBrandName.trim(),
      });
      setBrandId(res.brand.id);
      setQuickBrandName('');
      setShowQuickBrand(false);
      onTaxonomyCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create brand');
    }
  };

  const handleQuickCreateTag = async () => {
    if (!quickTagName.trim()) return;
    try {
      const res = await api.createAdminTag({
        nameEn: quickTagName.trim(),
        nameBn: quickTagName.trim(),
      });
      setSelectedTagIds((prev) => Array.from(new Set([...prev, res.tag.id])));
      setQuickTagName('');
      setShowQuickTag(false);
      onTaxonomyCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tag');
    }
  };

  const updateVariant = (idx: number, patch: Partial<EditableVariantRow>) => {
    setVariants((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addVariant = () => {
    setVariants((prev) => [...prev, makeDefaultVariant(productType, prev.length)]);
  };

  const removeVariant = (idx: number) => {
    if (variants.length <= 1) return;
    if (variants[idx].reservedStock > 0) {
      setError('Cannot remove a variant with active reserved stock in checkout.');
      return;
    }
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (publishActive: boolean) => {
    setError(null);
    if (titleEn.trim().length < 2) {
      setError('Product title (English) must be at least 2 characters.');
      return;
    }
    if (variants.length === 0) {
      setError('At least one product variant with a valid price is required.');
      return;
    }
    for (const v of variants) {
      if (!v.sku.trim() || !(Number(v.priceBdt) > 0)) {
        setError('Every variant must have a non-empty SKU and a price greater than ৳0.');
        return;
      }
    }

    setSaving(true);
    try {
      const keywords = keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      const mappedVariants: Array<Partial<ProductVariant>> = variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        sku: v.sku.trim().toUpperCase(),
        labelEn: v.labelEn.trim() || 'Standard',
        labelBn: v.labelBn.trim() || v.labelEn.trim() || 'স্ট্যান্ডার্ড',
        priceBdt: Math.round(Number(v.priceBdt)),
        compareAtBdt:
          v.compareAtBdt && Number(v.compareAtBdt) > Number(v.priceBdt)
            ? Math.round(Number(v.compareAtBdt))
            : undefined,
        stock: Math.max(0, Math.round(Number(v.stock) || 0)),
        weightGrams: v.fulfillmentMode === 'digital' ? 0 : Math.max(0, Math.round(Number(v.weightGrams) || 0)),
        fulfillmentMode: v.fulfillmentMode,
        formatKind: v.formatKind,
        unlimitedStock: v.fulfillmentMode === 'digital' ? true : v.unlimitedStock,
        downloadFileName: v.fulfillmentMode === 'digital' ? v.downloadFileName.trim() || 'download.pdf' : undefined,
      }));

      const bookMeta =
        productType === 'book'
          ? {
              authorName: authorName.trim() || 'Author',
              authorNameBn: authorNameBn.trim() || authorName.trim() || 'লেখক',
              authorSlug: '',
              publisherName: publisherName.trim() || 'Publisher',
              publisherNameBn: publisherName.trim() || 'প্রকাশনী',
              publisherSlug: '',
              isbn: isbn.trim() || undefined,
              pages: pages ? Number(pages) : undefined,
              edition: edition.trim() || undefined,
              language: 'Bengali / English',
              binding: 'Paperback',
            }
          : undefined;

      const physicalMeta =
        productType === 'physical'
          ? {
              warrantyText: warrantyText.trim() || undefined,
              returnPolicyDays: Math.max(0, Math.min(30, Number(returnPolicyDays) || 7)),
              weightLabel: [expiryNote.trim(), materialOrModel.trim()].filter(Boolean).join(' · ') || undefined,
            }
          : undefined;

      const digitalMeta =
        productType === 'digital'
          ? {
              fileFormat: fileFormat.trim() || 'PDF',
              fileSizeMb: Number(fileSizeMb) || 1,
              version: '1.0',
              compatibility: 'All devices',
              licenseType: licenseNote.trim() || 'Single User License',
              downloadFileName: variants[0]?.downloadFileName || 'digital-pack.pdf',
            }
          : undefined;

      if (mode === 'edit' && product) {
        const res = await api.editAdminProduct(product.id, {
          productType,
          slug: slug.trim() || undefined,
          titleEn: titleEn.trim(),
          titleBn: titleBn.trim() || titleEn.trim(),
          subtitleEn: subtitleEn.trim(),
          subtitleBn: subtitleBn.trim(),
          descriptionEn: descriptionEn.trim(),
          descriptionBn: descriptionBn.trim() || descriptionEn.trim(),
          originEn: originEn.trim() || 'Bangladesh',
          originBn: originEn.trim() || 'বাংলাদেশ',
          sellerId,
          categorySlug,
          categoryEn: selectedCategory?.nameEn || product.categoryEn,
          categoryBn: selectedCategory?.nameBn || product.categoryBn,
          brandId: brandId || null,
          sizeGuideId: sizeGuideId || null,
          tagIds: selectedTagIds,
          keywords,
          imageUrl: imageUrl.trim() || null,
          active: publishActive,
          pageLayout,
          variants: mappedVariants,
          bookMeta,
          physicalMeta,
          digitalMeta,
        });
        onSaved(res.product);
      } else {
        // Create primary product via canonical POST /admin/products
        const primary = mappedVariants[0];
        const created = await api.createAdminProduct({
          productType,
          sellerId,
          titleEn: titleEn.trim(),
          titleBn: titleBn.trim() || titleEn.trim(),
          subtitleEn: subtitleEn.trim(),
          subtitleBn: subtitleBn.trim(),
          descriptionEn: descriptionEn.trim() || titleEn.trim(),
          descriptionBn: descriptionBn.trim() || titleBn.trim() || titleEn.trim(),
          categorySlug,
          originEn: originEn.trim() || 'Bangladesh',
          priceBdt: primary.priceBdt || 100,
          stock: primary.stock ?? 10,
          sku: primary.sku,
          variantLabelEn: primary.labelEn,
          weightGrams: primary.weightGrams,
          brandId: brandId || null,
          sizeGuideId: sizeGuideId || null,
          authorName: bookMeta?.authorName,
          authorNameBn: bookMeta?.authorNameBn,
          publisherName: bookMeta?.publisherName,
          publisherNameBn: bookMeta?.publisherNameBn,
          isbn: bookMeta?.isbn,
          pages: bookMeta?.pages,
          edition: bookMeta?.edition,
          fileFormat: digitalMeta?.fileFormat,
          fileSizeMb: digitalMeta?.fileSizeMb,
          licenseType: digitalMeta?.licenseType,
          downloadFileName: digitalMeta?.downloadFileName,
          pageLayout,
        });

        // Sync additional variants, image, tags, keywords, metadata, or Draft state via canonical PUT
        const needsSync =
          mappedVariants.length > 1 ||
          !publishActive ||
          Boolean(imageUrl.trim()) ||
          Boolean(slug.trim()) ||
          selectedTagIds.length > 0 ||
          keywords.length > 0 ||
          Boolean(physicalMeta);

        if (needsSync) {
          const synced = await api.editAdminProduct(created.product.id, {
            slug: slug.trim() || undefined,
            imageUrl: imageUrl.trim() || null,
            active: publishActive,
            brandId: brandId || null,
            sizeGuideId: sizeGuideId || null,
            physicalMeta,
            tagIds: selectedTagIds,
            keywords,
            variants: mappedVariants.map((mv, i) =>
              i === 0 ? { ...mv, id: created.product.variants[0]?.id } : mv
            ),
          });
          onSaved(synced.product);
        } else {
          onSaved(created.product);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-white border border-[#E5E4DF] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#F3F4F1] text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Products</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#18181B] truncate">
              {mode === 'edit' ? `Edit Product — ${product?.titleEn || ''}` : 'Create New Product'}
            </h2>
            <p className="text-xs text-[#71717A]">
              Unified canonical editor — full multi-variant preservation, live readiness check, and instant publishing.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'edit' && product && (
            <a
              href={`/product/${encodeURIComponent(product.slug)}`}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Preview</span>
            </a>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(false)}
            className="h-9 px-3.5 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-semibold text-[#18181B] whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(true)}
            className="h-9 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving…' : active ? 'Save & Publish' : 'Publish Live'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Main Editor Column (8 cols) */}
        <div className="xl:col-span-8 space-y-5">
          {/* Section 1: Product Type & Core Identity */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#18181B]">1. Product Type & Identity</h3>
              <div className="inline-flex rounded-lg border border-[#E5E4DF] p-0.5 bg-[#FAFAF8]">
                {(
                  [
                    { id: 'physical', label: 'Physical', icon: Package },
                    { id: 'book', label: 'Book', icon: BookOpen },
                    { id: 'digital', label: 'Digital', icon: Download },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const activeType = productType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProductType(item.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        activeType
                          ? 'bg-[#14532D] text-white'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Title (English) *
                </label>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="e.g., Sundarbans Raw Khalisha Honey 500g"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Title (বাংলা)
                </label>
                <input
                  type="text"
                  value={titleBn}
                  onChange={(e) => setTitleBn(e.target.value)}
                  placeholder="যেমন: সুন্দরবনের খাঁটি খলিশা মধু ৫০০ গ্রাম"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Subtitle / Short Highlight (EN)
                </label>
                <input
                  type="text"
                  value={subtitleEn}
                  onChange={(e) => setSubtitleEn(e.target.value)}
                  placeholder="100% lab-tested single-origin harvest"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Subtitle (বাংলা)
                </label>
                <input
                  type="text"
                  value={subtitleBn}
                  onChange={(e) => setSubtitleBn(e.target.value)}
                  placeholder="ল্যাব টেস্টেড ও প্রাকৃতিক সংগ্রহ"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Description (English)
                </label>
                <textarea
                  rows={4}
                  value={descriptionEn}
                  onChange={(e) => setDescriptionEn(e.target.value)}
                  placeholder="Key specifications, ingredients, usage, and authenticity details…"
                  className="w-full p-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                  Description (বাংলা)
                </label>
                <textarea
                  rows={4}
                  value={descriptionBn}
                  onChange={(e) => setDescriptionBn(e.target.value)}
                  placeholder="পণ্যের বিস্তারিত বিবরণ, ব্যবহারবিধি ও গুণগত মান…"
                  className="w-full p-3 rounded-lg border border-[#E5E4DF] text-sm focus:outline-none focus:border-[#14532D]"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Pricing, SKU & Full Multi-Variant Matrix */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#18181B]">
                  2. Pricing, Stock & Variants ({variants.length})
                </h3>
                <p className="text-xs text-[#71717A]">
                  All existing variant IDs, SKUs, and stock reservations are preserved cleanly on save.
                </p>
              </div>
              <button
                type="button"
                onClick={addVariant}
                className="h-8 px-3 rounded-lg border border-[#14532D] text-[#14532D] hover:bg-[#EDF5F0] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Variant</span>
              </button>
            </div>

            <div className="space-y-3">
              {variants.map((v, idx) => (
                <div
                  key={v.id || `new-${idx}`}
                  className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#18181B] inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#14532D]" />
                      Variant #{idx + 1}
                      {v.reservedStock > 0 && (
                        <span className="text-[11px] font-mono-tabular text-[#B45309]">
                          · {v.reservedStock} reserved
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        value={v.fulfillmentMode}
                        onChange={(e) =>
                          updateVariant(idx, {
                            fulfillmentMode: e.target.value === 'digital' ? 'digital' : 'physical',
                            unlimitedStock: e.target.value === 'digital',
                          })
                        }
                        aria-label={`Variant ${idx + 1} fulfillment mode`}
                        className="h-7 px-2 rounded border border-[#E5E4DF] bg-white text-xs font-medium"
                      >
                        <option value="physical">Physical Delivery</option>
                        <option value="digital">Digital Download</option>
                      </select>
                      {variants.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeVariant(idx)}
                          aria-label={`Remove variant ${idx + 1}`}
                          className="w-7 h-7 rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                    <div className="col-span-2 sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                        Variant Label (EN) *
                      </label>
                      <input
                        type="text"
                        value={v.labelEn}
                        onChange={(e) => updateVariant(idx, { labelEn: e.target.value })}
                        placeholder="e.g., 500g Jar / Paperback / L"
                        className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                        SKU *
                      </label>
                      <input
                        type="text"
                        value={v.sku}
                        onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-mono-tabular uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                        Price (৳) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={v.priceBdt}
                        onChange={(e) => updateVariant(idx, { priceBdt: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                        Compare-at (৳)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={v.compareAtBdt}
                        onChange={(e) => updateVariant(idx, { compareAtBdt: e.target.value })}
                        placeholder="Optional"
                        className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                        Variant Label (বাংলা)
                      </label>
                      <input
                        type="text"
                        value={v.labelBn}
                        onChange={(e) => updateVariant(idx, { labelBn: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs"
                      />
                    </div>
                    {v.fulfillmentMode === 'physical' ? (
                      <>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                            Stock Qty
                          </label>
                          <input
                            type="number"
                            min={v.reservedStock}
                            value={v.stock}
                            onChange={(e) => updateVariant(idx, { stock: e.target.value })}
                            className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                            Weight (grams)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={v.weightGrams}
                            onChange={(e) => updateVariant(idx, { weightGrams: e.target.value })}
                            className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-mono-tabular"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="col-span-2">
                        <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                          Download Filename
                        </label>
                        <input
                          type="text"
                          value={v.downloadFileName}
                          onChange={(e) => updateVariant(idx, { downloadFileName: e.target.value })}
                          placeholder="e.g., guide-v1.pdf"
                          className="w-full h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 3: Conditional Type-Specific Metadata */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#18181B]">
              3.{' '}
              {productType === 'book'
                ? 'Book Publishing Details'
                : productType === 'digital'
                  ? 'Digital Delivery & License Details'
                  : 'Physical Goods, Origin & Warranty'}
            </h3>

            {productType === 'book' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Author (EN)</label>
                  <input
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Author (বাংলা)</label>
                  <input
                    type="text"
                    value={authorNameBn}
                    onChange={(e) => setAuthorNameBn(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Publisher</label>
                  <input
                    type="text"
                    value={publisherName}
                    onChange={(e) => setPublisherName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">ISBN-13</label>
                  <input
                    type="text"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Pages</label>
                  <input
                    type="number"
                    min={1}
                    value={pages}
                    onChange={(e) => setPages(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Edition</label>
                  <input
                    type="text"
                    value={edition}
                    onChange={(e) => setEdition(e.target.value)}
                    placeholder="e.g., 1st Edition 2026"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
              </div>
            )}

            {productType === 'physical' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Origin / Source</label>
                  <input
                    type="text"
                    value={originEn}
                    onChange={(e) => setOriginEn(e.target.value)}
                    placeholder="e.g., Satkhira, Bangladesh"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Return Window (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={returnPolicyDays}
                    onChange={(e) => setReturnPolicyDays(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Warranty / Authenticity Note
                  </label>
                  <input
                    type="text"
                    value={warrantyText}
                    onChange={(e) => setWarrantyText(e.target.value)}
                    placeholder="e.g., 1 Year Official Warranty / Lab Certified"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Material / Expiry / Shelf Life
                  </label>
                  <input
                    type="text"
                    value={expiryNote || materialOrModel}
                    onChange={(e) => {
                      setExpiryNote(e.target.value);
                      setMaterialOrModel(e.target.value);
                    }}
                    placeholder="e.g., 12 months shelf life / 100% Cotton"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
              </div>
            )}

            {productType === 'digital' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">File Format</label>
                  <input
                    type="text"
                    value={fileFormat}
                    onChange={(e) => setFileFormat(e.target.value)}
                    placeholder="PDF / DOCX / ZIP"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">File Size (MB)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={fileSizeMb}
                    onChange={(e) => setFileSizeMb(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">License Type</label>
                  <input
                    type="text"
                    value={licenseNote}
                    onChange={(e) => setLicenseNote(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Section 4: Collapsible SEO, Slug & Landing Mode */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedSeo((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#FAFAF8] cursor-pointer"
            >
              <span className="text-sm font-bold text-[#18181B]">
                4. SEO Slug, Keywords & Landing Page Layout (Optional)
              </span>
              {showAdvancedSeo ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showAdvancedSeo && (
              <div className="p-5 pt-2 border-t border-[#E5E4DF] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">URL Slug</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="auto-generated-from-title"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                  <p className="text-[11px] text-[#71717A] mt-1">
                    Changing a live product slug automatically creates a 301 SEO redirect.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Page Layout</label>
                  <select
                    value={pageLayout}
                    onChange={(e) => setPageLayout(e.target.value === 'landing' ? 'landing' : 'standard')}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
                  >
                    <option value="standard">Standard Marketplace PDP</option>
                    <option value="landing">Direct Conversion Landing Page</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">
                    Search Keywords (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={keywordsText}
                    onChange={(e) => setKeywordsText(e.target.value)}
                    placeholder="organic honey, sundarbans, খাঁটি মধু"
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar Column (4 cols): Readiness, Media, Organization */}
        <div className="xl:col-span-4 space-y-5">
          {/* Embedded Product Readiness Checklist */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                Product Readiness
              </h3>
              <span
                className={`text-xs font-mono-tabular font-bold ${
                  readiness.score >= 85 ? 'text-[#14532D]' : 'text-[#B45309]'
                }`}
              >
                {readiness.score}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#E5E4DF] overflow-hidden">
              <div
                className="h-full bg-[#14532D] transition-all"
                style={{ width: `${readiness.score}%` }}
              />
            </div>
            <ul className="space-y-1.5 text-xs">
              {readiness.checks.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.ok ? 'text-[#14532D]' : 'text-[#D4D4D8]'
                    }`}
                  />
                  <span className={item.ok ? 'text-[#18181B]' : 'text-[#71717A]'}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
            {mode === 'edit' && product && !isProductPublishable(product, sellers) && (
              <p className="text-[11px] text-[#B45309] bg-[#FEF3C7]/60 rounded-lg p-2">
                Note: This product is currently hidden on the storefront until active & assigned to an ACTIVE seller.
              </p>
            )}
          </section>

          {/* Media Picker / Uploader */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                Product Media
              </h3>
              <button
                type="button"
                onClick={() => setShowMediaPicker((v) => !v)}
                className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                {showMediaPicker ? 'Hide Library' : 'Pick from Library'}
              </button>
            </div>

            {imageUrl ? (
              <div className="relative rounded-lg overflow-hidden border border-[#E5E4DF] bg-[#FAFAF8] aspect-[4/3]">
                <img src={imageUrl} alt={titleEn || 'Product preview'} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="absolute top-2 right-2 px-2 py-1 rounded bg-white/95 border border-[#E5E4DF] text-[11px] font-semibold text-rose-700 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#D4D4D8] bg-[#FAFAF8] py-7 text-center space-y-1.5">
                <ImageIcon className="w-6 h-6 text-[#A1A1AA] mx-auto" />
                <p className="text-xs text-[#71717A]">Upload PNG/JPEG/WebP or pick from Media Library</p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label className="flex-1 h-9 px-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#F3F4F1] text-xs font-semibold text-[#18181B] inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingMedia ? 'Uploading…' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={uploadingMedia}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadImage(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <input
              type="text"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="Or paste safe image URL (/api/v1/media/library/...)"
              className="w-full h-8 px-2.5 rounded-lg border border-[#E5E4DF] text-xs"
            />

            {showMediaPicker && (
              <div className="grid grid-cols-3 gap-2 pt-2 max-h-48 overflow-y-auto border-t border-[#E5E4DF]">
                {mediaLibrary.slice(0, 18).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setImageUrl(m.url);
                      setShowMediaPicker(false);
                    }}
                    className="aspect-square rounded-md overflow-hidden border border-[#E5E4DF] hover:border-[#14532D] cursor-pointer"
                  >
                    <img src={m.url} alt={m.altText} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Organization & Inline Taxonomy Creation */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-4 space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
              Organization & Taxonomy
            </h3>

            <div>
              <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Vendor / Seller *</label>
              <select
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
              >
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName} ({s.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#3F3F46]">Category *</label>
                <button
                  type="button"
                  onClick={() => setShowQuickCat((v) => !v)}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  + New
                </button>
              </div>
              <select
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              {showQuickCat && (
                <div className="flex gap-1.5 mt-1.5">
                  <input
                    type="text"
                    value={quickCatName}
                    onChange={(e) => setQuickCatName(e.target.value)}
                    placeholder="Category name"
                    className="flex-1 h-8 px-2.5 rounded border border-[#E5E4DF] text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleQuickCreateCategory}
                    className="h-8 px-2.5 rounded bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#3F3F46]">Brand</label>
                <button
                  type="button"
                  onClick={() => setShowQuickBrand((v) => !v)}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  + New
                </button>
              </div>
              <select
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
              >
                <option value="">No specific brand</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameEn}
                  </option>
                ))}
              </select>
              {showQuickBrand && (
                <div className="flex gap-1.5 mt-1.5">
                  <input
                    type="text"
                    value={quickBrandName}
                    onChange={(e) => setQuickBrandName(e.target.value)}
                    placeholder="Brand name"
                    className="flex-1 h-8 px-2.5 rounded border border-[#E5E4DF] text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleQuickCreateBrand}
                    className="h-8 px-2.5 rounded bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>

            {productType === 'physical' && sizeGuides.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Size Guide</label>
                <select
                  value={sizeGuideId}
                  onChange={(e) => setSizeGuideId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
                >
                  <option value="">None</option>
                  {sizeGuides.map((sg) => (
                    <option key={sg.id} value={sg.id}>
                      {sg.titleEn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#3F3F46]">Tags</label>
                <button
                  type="button"
                  onClick={() => setShowQuickTag((v) => !v)}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  + New
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {tags.map((tag) => {
                  const chosen = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setSelectedTagIds((prev) =>
                          chosen ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]
                        )
                      }
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                        chosen
                          ? 'bg-[#EDF5F0] border-[#14532D] text-[#14532D]'
                          : 'bg-white border-[#E5E4DF] text-[#52525B]'
                      }`}
                    >
                      {tag.nameEn}
                    </button>
                  );
                })}
              </div>
              {showQuickTag && (
                <div className="flex gap-1.5 mt-1.5">
                  <input
                    type="text"
                    value={quickTagName}
                    onChange={(e) => setQuickTagName(e.target.value)}
                    placeholder="Tag name"
                    className="flex-1 h-8 px-2.5 rounded border border-[#E5E4DF] text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleQuickCreateTag}
                    className="h-8 px-2.5 rounded bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 pt-2 border-t border-[#E5E4DF] text-xs font-semibold text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-[#14532D]"
              />
              <span>Active & visible on storefront</span>
            </label>
          </section>
        </div>
      </div>
    </div>
  );
}
