import { useMemo, useState } from 'react';
import { BookOpen, FileDown, Package, Plus } from 'lucide-react';
import type { ProductType } from '../shared/commerce';
import { buildCategoryTreeList } from '../shared/productCatalogMeta';
import type { BrandRecord, CategoryRecord, SizeGuideRecord } from '../types/commerce';
import type { CreateTypedProductPayload } from '../lib/api';
import {
  buildLandingConfigFromEditor,
  createLandingEditorState,
  ProductLandingConfigFields,
  type LandingEditorState,
} from './ProductLandingConfigFields';

interface TypedProductFormProps {
  sellers?: Array<{ id: string; storeName: string }>;
  categories?: CategoryRecord[];
  brands?: BrandRecord[];
  sizeGuides?: SizeGuideRecord[];
  defaultSellerId?: string;
  accent?: 'retail' | 'wp' | 'admin';
  heading?: string;
  submitLabel?: string;
  onSubmit: (payload: CreateTypedProductPayload) => Promise<void>;
}

export function TypedProductForm({
  sellers,
  categories,
  brands,
  sizeGuides,
  defaultSellerId,
  accent = 'retail',
  heading = 'Publish New Product',
  submitLabel = 'Publish to Catalog',
  onSubmit,
}: TypedProductFormProps) {
  const [productType, setProductType] = useState<ProductType>('book');
  const [submitting, setSubmitting] = useState(false);

  // Common fields
  const [sellerId, setSellerId] = useState(defaultSellerId || sellers?.[0]?.id || '');
  const [brandId, setBrandId] = useState('');
  const [sizeGuideId, setSizeGuideId] = useState('');
  const categoryTree = useMemo(
    () => (categories && categories.length > 0 ? buildCategoryTreeList(categories) : []),
    [categories]
  );
  const [titleEn, setTitleEn] = useState('');
  const [titleBn, setTitleBn] = useState('');
  const [priceBdt, setPriceBdt] = useState('380');
  const [descriptionEn, setDescriptionEn] = useState('');

  // Book fields
  const [authorName, setAuthorName] = useState('');
  const [authorNameBn, setAuthorNameBn] = useState('');
  const [publisherName, setPublisherName] = useState('');
  const [publisherNameBn, setPublisherNameBn] = useState('');
  const [isbn, setIsbn] = useState('');
  const [pages, setPages] = useState('240');
  const [edition, setEdition] = useState('1st Edition 2026');
  const [binding, setBinding] = useState<'hardcover' | 'paperback'>('hardcover');
  const [bookStock, setBookStock] = useState('35');
  const [includeEbook, setIncludeEbook] = useState(true);
  const [ebookPriceBdt, setEbookPriceBdt] = useState('160');
  const [previewExcerpt, setPreviewExcerpt] = useState('');

  // Digital fields
  const [digitalCategory, setDigitalCategory] = useState('documents-forms');
  const [fileFormat, setFileFormat] = useState('DOCX + PDF');
  const [fileSizeMb, setFileSizeMb] = useState('2.4');
  const [version, setVersion] = useState('v2026.1');
  const [compatibility, setCompatibility] = useState('MS Word / Google Docs / PDF Reader');
  const [licenseType, setLicenseType] = useState('Single Institution / Personal License');
  const [downloadFileName, setDownloadFileName] = useState('');
  const [sampleNotes, setSampleNotes] = useState('');

  // Physical fields
  const [physicalCategory, setPhysicalCategory] = useState('organic-pantry');
  const [variantLabelEn, setVariantLabelEn] = useState('500g Pack');
  const [weightGrams, setWeightGrams] = useState('500');
  const [physicalStock, setPhysicalStock] = useState('25');
  const [originEn, setOriginEn] = useState('Dhaka, Bangladesh');

  // Product Page Layout (Regular vs Sales Landing Page)
  const [landingState, setLandingState] = useState<LandingEditorState>(() =>
    createLandingEditorState()
  );

  const isWp = accent === 'wp';
  const isAdmin = accent === 'admin';
  const radius = isWp ? 'rounded-xs' : 'rounded-md';
  const inputRadius = isWp ? 'rounded-xs' : 'rounded-md';
  const inputBorder = isWp
    ? 'border-[#8C8F94] focus:border-[#2271B1]'
    : isAdmin
      ? 'border-[#CBD5E1] focus:border-[#2563EB]'
      : 'border-zinc-200 focus:border-zinc-900';
  const primaryBg = isWp
    ? 'bg-[#2271B1] hover:bg-[#135E96]'
    : isAdmin
      ? 'bg-[#2563EB] hover:bg-[#1D4ED8]'
      : 'bg-zinc-900 hover:bg-zinc-800';
  const activeBorder = isWp
    ? 'border-[#2271B1] bg-[#F0F6FC] text-[#1D2327]'
    : isAdmin
      ? 'border-[#3B82F6] bg-[#EEF5FF] text-[#0F172A]'
      : 'border-zinc-900 bg-zinc-50 text-zinc-900';
  const iconColor = isWp ? 'text-[#2271B1]' : isAdmin ? 'text-[#2563EB]' : 'text-zinc-900';

  const handleSelectType = (nextType: ProductType) => {
    setProductType(nextType);
    if (nextType === 'book' && Number(priceBdt) <= 160) setPriceBdt('380');
    if (nextType === 'digital') setPriceBdt('150');
    if (nextType === 'physical') setPriceBdt('450');
  };

  const resetForm = () => {
    setTitleEn('');
    setTitleBn('');
    setDescriptionEn('');
    setAuthorName('');
    setAuthorNameBn('');
    setPublisherName('');
    setPublisherNameBn('');
    setIsbn('');
    setPreviewExcerpt('');
    setDownloadFileName('');
    setSampleNotes('');
    setLandingState(createLandingEditorState());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let payload: CreateTypedProductPayload;
      if (productType === 'book') {
        payload = {
          productType: 'book',
          sellerId: sellers ? sellerId : undefined,
          brandId: brandId || null,
          sizeGuideId: sizeGuideId || null,
          titleEn: titleEn.trim(),
          titleBn: titleBn.trim() || titleEn.trim(),
          descriptionEn: descriptionEn.trim() || undefined,
          categorySlug: 'books',
          priceBdt: Number(priceBdt),
          stock: Number(bookStock),
          authorName: authorName.trim(),
          authorNameBn: authorNameBn.trim() || undefined,
          publisherName: publisherName.trim(),
          publisherNameBn: publisherNameBn.trim() || undefined,
          isbn: isbn.trim() || undefined,
          pages: Number(pages) || 200,
          edition: edition.trim() || '1st Edition 2026',
          binding,
          includeEbook,
          ebookPriceBdt: includeEbook ? Number(ebookPriceBdt) : undefined,
          previewExcerpt: previewExcerpt.trim() || undefined,
        };
      } else if (productType === 'digital') {
        payload = {
          productType: 'digital',
          sellerId: sellers ? sellerId : undefined,
          brandId: brandId || null,
          sizeGuideId: sizeGuideId || null,
          titleEn: titleEn.trim(),
          titleBn: titleBn.trim() || titleEn.trim(),
          descriptionEn: descriptionEn.trim() || undefined,
          categorySlug: digitalCategory,
          priceBdt: Number(priceBdt),
          fileFormat: fileFormat.trim() || 'PDF',
          fileSizeMb: Number(fileSizeMb) || 1.5,
          version: version.trim() || 'v1.0',
          compatibility: compatibility.trim() || 'All Devices',
          licenseType: licenseType.trim() || 'Single User License',
          downloadFileName: downloadFileName.trim() || undefined,
          sampleNotes: sampleNotes.trim() || undefined,
        };
      } else {
        payload = {
          productType: 'physical',
          sellerId: sellers ? sellerId : undefined,
          brandId: brandId || null,
          sizeGuideId: sizeGuideId || null,
          titleEn: titleEn.trim(),
          titleBn: titleBn.trim() || titleEn.trim(),
          descriptionEn: descriptionEn.trim() || undefined,
          categorySlug: physicalCategory,
          variantLabelEn: variantLabelEn.trim() || 'Standard Pack',
          weightGrams: Number(weightGrams) || 500,
          priceBdt: Number(priceBdt),
          stock: Number(physicalStock),
          originEn: originEn.trim() || 'Bangladesh',
        };
      }

      payload.pageLayout = landingState.pageLayout;
      if (landingState.pageLayout === 'landing') {
        const landingConfig = buildLandingConfigFromEditor(landingState);
        if (landingConfig) {
          payload.landingConfig = landingConfig;
        }
      }

      await onSubmit(payload);
      resetForm();
      setBrandId('');
      setSizeGuideId('');
    } finally {
      setSubmitting(false);
    }
  };

  const typeOptions: Array<{
    id: ProductType;
    title: string;
    subtitle: string;
    icon: typeof BookOpen;
  }> = [
    {
      id: 'book',
      title: 'Book (বই ও ই-বুক)',
      subtitle: 'Author, Publisher, ISBN, Printed + E-Book & Look Inside',
      icon: BookOpen,
    },
    {
      id: 'digital',
      title: 'Digital Product (ডিজিটাল ফাইল)',
      subtitle: 'Instant download · ৳0 shipping · Unlimited stock',
      icon: FileDown,
    },
    {
      id: 'physical',
      title: 'Physical Goods (ফিজিক্যাল পণ্য)',
      subtitle: 'Weight, stock reservation, division courier & COD',
      icon: Package,
    },
  ];

  return (
    <form
      onSubmit={handleSubmit}
      className={`bg-white border ${isWp ? 'border-[#C3C4C7]' : 'border-[#E5E7EB]'} ${radius} p-5 space-y-5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Plus className={`w-4 h-4 ${iconColor}`} aria-hidden="true" />
          <h2 className="text-base font-bold text-[#18181B]">{heading}</h2>
        </div>
        <span className="text-[11px] text-[#52525B]">
          Select product system to load tailored fields
        </span>
      </div>

      {/* 3-System Product Type Selector */}
      <div
        role="radiogroup"
        aria-label="Product Type"
        className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
      >
        {typeOptions.map((opt) => {
          const Icon = opt.icon;
          const active = productType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => handleSelectType(opt.id)}
              className={`text-left p-3 border ${radius} transition-colors cursor-pointer ${
                active
                  ? activeBorder
                  : 'border-[#E5E7EB] bg-[#F8FAFC] hover:bg-white text-[#52525B]'
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 shrink-0 ${active ? iconColor : 'text-[#71717A]'}`} aria-hidden="true" />
                <span className="text-xs font-semibold text-[#18181B]">{opt.title}</span>
              </div>
              <p className="text-[11px] text-[#52525B] mt-1 leading-snug">{opt.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Common Top Row: Vendor (optional for Admin) + Title EN + Title BN */}
      <div className={`grid grid-cols-1 ${sellers ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
        {sellers && sellers.length > 0 && (
          <div>
            <label htmlFor="tpf-seller" className="block text-xs font-medium text-[#52525B] mb-1">
              Assign Vendor Store
            </label>
            <select
              id="tpf-seller"
              value={sellerId}
              onChange={(e) => setSellerId(e.target.value)}
              className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.storeName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="tpf-title-en" className="block text-xs font-medium text-[#52525B] mb-1">
            {productType === 'book'
              ? 'Book Title (English) *'
              : productType === 'digital'
                ? 'Digital File Title (English) *'
                : 'Product Title (English) *'}
          </label>
          <input
            id="tpf-title-en"
            type="text"
            required
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            placeholder={
              productType === 'book'
                ? 'e.g. Pather Panchali Collector Edition'
                : productType === 'digital'
                  ? 'e.g. Complete School Admission & TC Form Pack'
                  : 'e.g. Dinajpur Kataribhog Rice'
            }
            className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
          />
        </div>

        <div>
          <label htmlFor="tpf-title-bn" className="block text-xs font-medium text-[#52525B] mb-1">
            Title (বাংলা)
          </label>
          <input
            id="tpf-title-bn"
            type="text"
            value={titleBn}
            onChange={(e) => setTitleBn(e.target.value)}
            placeholder={
              productType === 'book'
                ? 'যেমন: পথের পাঁচালী বিশেষ সংস্করণ'
                : productType === 'digital'
                  ? 'যেমন: স্কুল ভর্তি ও টিসি ফরম প্যাক'
                  : 'যেমন: দিনাজপুরের কাটারিভোগ চাল'
            }
            className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
          />
        </div>
      </div>

      {/* Optional Admin Relational Selectors: Brand & Size Guide */}
      {((brands && brands.length > 0) || (sizeGuides && sizeGuides.length > 0)) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {brands && brands.length > 0 && (
            <div>
              <label htmlFor="tpf-brand" className="block text-xs font-medium text-[#52525B] mb-1">
                Brand (Optional)
              </label>
              <select
                id="tpf-brand"
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                <option value="">— No brand assigned —</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameEn}
                  </option>
                ))}
              </select>
            </div>
          )}
          {sizeGuides && sizeGuides.length > 0 && (
            <div>
              <label htmlFor="tpf-size-guide" className="block text-xs font-medium text-[#52525B] mb-1">
                Size Guide (Optional)
              </label>
              <select
                id="tpf-size-guide"
                value={sizeGuideId}
                onChange={(e) => setSizeGuideId(e.target.value)}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                <option value="">— Auto-match by category —</option>
                {sizeGuides.map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    {sg.titleEn} ({sg.unit})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* BOOK-SPECIFIC FIELDS */}
      {productType === 'book' && (
        <div className="space-y-4 pt-3 border-t border-[#E5E7EB]">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label htmlFor="tpf-author" className="block text-xs font-medium text-[#52525B] mb-1">
                Author Name (EN) *
              </label>
              <input
                id="tpf-author"
                type="text"
                required
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="e.g. Humayun Ahmed"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-author-bn" className="block text-xs font-medium text-[#52525B] mb-1">
                লেখকের নাম (বাংলা)
              </label>
              <input
                id="tpf-author-bn"
                type="text"
                value={authorNameBn}
                onChange={(e) => setAuthorNameBn(e.target.value)}
                placeholder="হুমায়ূন আহমেদ"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-pub" className="block text-xs font-medium text-[#52525B] mb-1">
                Publisher (EN) *
              </label>
              <input
                id="tpf-pub"
                type="text"
                required
                value={publisherName}
                onChange={(e) => setPublisherName(e.target.value)}
                placeholder="e.g. Prothoma Prokashon"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-pub-bn" className="block text-xs font-medium text-[#52525B] mb-1">
                প্রকাশনী (বাংলা)
              </label>
              <input
                id="tpf-pub-bn"
                type="text"
                value={publisherNameBn}
                onChange={(e) => setPublisherNameBn(e.target.value)}
                placeholder="প্রথমা প্রকাশন"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="tpf-isbn" className="block text-xs font-medium text-[#52525B] mb-1">
                ISBN
              </label>
              <input
                id="tpf-isbn"
                type="text"
                value={isbn}
                onChange={(e) => setIsbn(e.target.value)}
                placeholder="978-984-000-001"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-pages" className="block text-xs font-medium text-[#52525B] mb-1">
                Pages
              </label>
              <input
                id="tpf-pages"
                type="number"
                min={1}
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-edition" className="block text-xs font-medium text-[#52525B] mb-1">
                Edition
              </label>
              <input
                id="tpf-edition"
                type="text"
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-binding" className="block text-xs font-medium text-[#52525B] mb-1">
                Binding
              </label>
              <select
                id="tpf-binding"
                value={binding}
                onChange={(e) => setBinding(e.target.value as 'hardcover' | 'paperback')}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                <option value="hardcover">Hardcover (হার্ডকভার)</option>
                <option value="paperback">Paperback (পেপারব্যাক)</option>
              </select>
            </div>
          </div>

          {/* Printed Pricing + E-Book Edition Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpf-book-price" className="block text-xs font-medium text-[#52525B] mb-1">
                Printed Price (BDT) *
              </label>
              <input
                id="tpf-book-price"
                type="number"
                required
                min={1}
                value={priceBdt}
                onChange={(e) => setPriceBdt(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-book-stock" className="block text-xs font-medium text-[#52525B] mb-1">
                Printed Stock *
              </label>
              <input
                id="tpf-book-stock"
                type="number"
                required
                min={0}
                value={bookStock}
                onChange={(e) => setBookStock(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-ebook-price" className="block text-xs font-medium text-[#52525B] mb-1">
                E-Book Price (BDT · ৳0 Ship)
              </label>
              <input
                id="tpf-ebook-price"
                type="number"
                min={1}
                disabled={!includeEbook}
                required={includeEbook}
                value={ebookPriceBdt}
                onChange={(e) => setEbookPriceBdt(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none disabled:bg-[#F1F5F9] disabled:text-[#94A3B8]`}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              checked={includeEbook}
              onChange={(e) => setIncludeEbook(e.target.checked)}
              className="w-4 h-4 accent-zinc-900"
            />
            <span className="font-medium">
              Also publish Instant E-Book edition (PDF + EPUB · Unlimited Stock · ৳0 Shipping)
            </span>
          </label>

          <div>
            <label htmlFor="tpf-excerpt" className="block text-xs font-medium text-[#52525B] mb-1">
              Look Inside (একটু পড়ে দেখুন) Sample Excerpt
            </label>
            <textarea
              id="tpf-excerpt"
              rows={3}
              value={previewExcerpt}
              onChange={(e) => setPreviewExcerpt(e.target.value)}
              placeholder="Paste opening paragraph or chapter excerpt for the interactive Look Inside reader..."
              className={`w-full p-2.5 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
            />
          </div>
        </div>
      )}

      {/* DIGITAL-SPECIFIC FIELDS (Zero Stock / Zero Weight) */}
      {productType === 'digital' && (
        <div className="space-y-4 pt-3 border-t border-[#E5E7EB]">
          <div className="p-2.5 bg-[#F0F9FF] border border-[#BAE6FD] rounded text-xs text-[#0369A1]">
            Digital products automatically have unlimited inventory, ৳0 shipping, online-only payment (bKash/Nagad/SSLCommerz), and instant download links after checkout.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpf-dig-cat" className="block text-xs font-medium text-[#52525B] mb-1">
                Digital Category
              </label>
              <select
                id="tpf-dig-cat"
                value={digitalCategory}
                onChange={(e) => setDigitalCategory(e.target.value)}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                {categoryTree.length > 0 ? (
                  categoryTree.map((item) => (
                    <option key={item.category.id} value={item.category.slug}>
                      {'— '.repeat(item.depth)}
                      {item.category.nameEn}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="documents-forms">Documents & Forms (ফরম ও ডকুমেন্টস)</option>
                    <option value="e-products">E-Products & Templates (ই-প্রোডাক্ট)</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="tpf-dig-price" className="block text-xs font-medium text-[#52525B] mb-1">
                License Price (BDT) *
              </label>
              <input
                id="tpf-dig-price"
                type="number"
                required
                min={1}
                value={priceBdt}
                onChange={(e) => setPriceBdt(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-dig-format" className="block text-xs font-medium text-[#52525B] mb-1">
                File Format *
              </label>
              <select
                id="tpf-dig-format"
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value)}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                <option value="DOCX + PDF">DOCX + PDF (Editable + Print)</option>
                <option value="XLSX + PDF">XLSX + PDF (Spreadsheet + Print)</option>
                <option value="PDF">PDF Document</option>
                <option value="ZIP Archive">ZIP Archive Bundle</option>
                <option value="EPUB + PDF">EPUB + PDF</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpf-dig-size" className="block text-xs font-medium text-[#52525B] mb-1">
                File Size (MB)
              </label>
              <input
                id="tpf-dig-size"
                type="number"
                step="0.1"
                min={0.1}
                value={fileSizeMb}
                onChange={(e) => setFileSizeMb(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-dig-ver" className="block text-xs font-medium text-[#52525B] mb-1">
                Version
              </label>
              <input
                id="tpf-dig-ver"
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-dig-filename" className="block text-xs font-medium text-[#52525B] mb-1">
                Download Filename
              </label>
              <input
                id="tpf-dig-filename"
                type="text"
                value={downloadFileName}
                onChange={(e) => setDownloadFileName(e.target.value)}
                placeholder="e.g. mpo-application-pack.txt"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tpf-dig-compat" className="block text-xs font-medium text-[#52525B] mb-1">
                Compatibility
              </label>
              <input
                id="tpf-dig-compat"
                type="text"
                value={compatibility}
                onChange={(e) => setCompatibility(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-dig-license" className="block text-xs font-medium text-[#52525B] mb-1">
                License Terms
              </label>
              <input
                id="tpf-dig-license"
                type="text"
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="tpf-dig-notes" className="block text-xs font-medium text-[#52525B] mb-1">
              Buyer Usage / Package Notes
            </label>
            <textarea
              id="tpf-dig-notes"
              rows={2}
              value={sampleNotes}
              onChange={(e) => setSampleNotes(e.target.value)}
              placeholder="Included templates, fonts required (SutonnyMJ / Nikosh), or printing guide..."
              className={`w-full p-2.5 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
            />
          </div>
        </div>
      )}

      {/* PHYSICAL-SPECIFIC FIELDS */}
      {productType === 'physical' && (
        <div className="space-y-4 pt-3 border-t border-[#E5E7EB]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpf-phy-cat" className="block text-xs font-medium text-[#52525B] mb-1">
                Physical Category
              </label>
              <select
                id="tpf-phy-cat"
                value={physicalCategory}
                onChange={(e) => setPhysicalCategory(e.target.value)}
                className={`w-full h-9 px-3 bg-white border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              >
                {categoryTree.length > 0 ? (
                  categoryTree.map((item) => (
                    <option key={item.category.id} value={item.category.slug}>
                      {'— '.repeat(item.depth)}
                      {item.category.nameEn}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="organic-pantry">Organic Pantry</option>
                    <option value="dates-dryfruits">Dates & Dry Fruits</option>
                    <option value="tea-botanicals">Tea & Botanicals</option>
                    <option value="electronics-care">Electronics & Home Care</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="tpf-phy-var" className="block text-xs font-medium text-[#52525B] mb-1">
                Pack / Variant Label *
              </label>
              <input
                id="tpf-phy-var"
                type="text"
                required
                value={variantLabelEn}
                onChange={(e) => setVariantLabelEn(e.target.value)}
                placeholder="e.g. 500g Glass Jar"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-phy-origin" className="block text-xs font-medium text-[#52525B] mb-1">
                Origin / Region
              </label>
              <input
                id="tpf-phy-origin"
                type="text"
                value={originEn}
                onChange={(e) => setOriginEn(e.target.value)}
                placeholder="e.g. Sundarbans, Satkhira"
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpf-phy-price" className="block text-xs font-medium text-[#52525B] mb-1">
                Price (BDT) *
              </label>
              <input
                id="tpf-phy-price"
                type="number"
                required
                min={1}
                value={priceBdt}
                onChange={(e) => setPriceBdt(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-phy-stock" className="block text-xs font-medium text-[#52525B] mb-1">
                Initial Warehouse Stock *
              </label>
              <input
                id="tpf-phy-stock"
                type="number"
                required
                min={0}
                value={physicalStock}
                onChange={(e) => setPhysicalStock(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
            <div>
              <label htmlFor="tpf-phy-weight" className="block text-xs font-medium text-[#52525B] mb-1">
                Parcel Weight (grams)
              </label>
              <input
                id="tpf-phy-weight"
                type="number"
                min={50}
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs font-mono-tabular focus:outline-none`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Optional Description */}
      <div>
        <label htmlFor="tpf-desc" className="block text-xs font-medium text-[#52525B] mb-1">
          Short Description (Optional)
        </label>
        <input
          id="tpf-desc"
          type="text"
          value={descriptionEn}
          onChange={(e) => setDescriptionEn(e.target.value)}
          placeholder="Concise summary displayed on the product page..."
          className={`w-full h-9 px-3 border ${inputBorder} ${inputRadius} text-xs focus:outline-none`}
        />
      </div>

      {/* Product Page Layout Selector: Regular Page vs Sales Landing Page */}
      <ProductLandingConfigFields
        value={landingState}
        onChange={setLandingState}
        idPrefix="tpf-landing"
      />

      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={submitting}
          className={`px-4 py-2 ${primaryBg} text-white text-xs font-medium ${inputRadius} cursor-pointer disabled:opacity-50`}
        >
          {submitting ? 'Publishing...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
