import { useState } from 'react';
import { ChevronDown, ChevronUp, LayoutPanelTop, ShoppingBag } from 'lucide-react';
import type {
  ProductLandingConfig,
  ProductPageLayout,
  ProductRecord,
} from '../shared/commerce';
import {
  formatFaqLines,
  formatFeatureLines,
  formatSpecsLines,
  normalizeProductPageLayout,
  parseFaqLines,
  parseFeatureLines,
  parseSpecsLines,
  sanitizeProductLandingConfig,
} from '../shared/productLanding';

export interface LandingEditorState {
  pageLayout: ProductPageLayout;
  eyebrowBn: string;
  eyebrowEn: string;
  headlineBn: string;
  headlineEn: string;
  headlineAccentBn: string;
  headlineAccentEn: string;
  subheadlineBn: string;
  subheadlineEn: string;
  videoUrl: string;
  whatsappNumber: string;
  galleryUrlsText: string;
  featuresText: string;
  specsText: string;
  oldPointsText: string;
  newPointsText: string;
  faqsText: string;
  orderSectionTitleBn: string;
  orderSectionSubtitleBn: string;
}

export function createLandingEditorState(product?: ProductRecord | null): LandingEditorState {
  const cfg = product?.landingConfig;
  return {
    pageLayout: normalizeProductPageLayout(product?.pageLayout),
    eyebrowBn: cfg?.eyebrowBn || '',
    eyebrowEn: cfg?.eyebrowEn || '',
    headlineBn: cfg?.headlineBn || '',
    headlineEn: cfg?.headlineEn || '',
    headlineAccentBn: cfg?.headlineAccentBn || '',
    headlineAccentEn: cfg?.headlineAccentEn || '',
    subheadlineBn: cfg?.subheadlineBn || '',
    subheadlineEn: cfg?.subheadlineEn || '',
    videoUrl: cfg?.videoUrl || '',
    whatsappNumber: cfg?.whatsappNumber || '',
    galleryUrlsText: (cfg?.galleryImages || []).join('\n'),
    featuresText: formatFeatureLines(cfg?.features),
    specsText: formatSpecsLines(cfg?.specs),
    oldPointsText: (cfg?.comparison?.oldPointsBn || cfg?.comparison?.oldPointsEn || []).join('\n'),
    newPointsText: (cfg?.comparison?.newPointsBn || cfg?.comparison?.newPointsEn || []).join('\n'),
    faqsText: formatFaqLines(cfg?.faqs),
    orderSectionTitleBn: cfg?.orderSectionTitleBn || '',
    orderSectionSubtitleBn: cfg?.orderSectionSubtitleBn || '',
  };
}

export function buildLandingConfigFromEditor(
  state: LandingEditorState
): ProductLandingConfig | undefined {
  const galleryImages = state.galleryUrlsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const features = parseFeatureLines(state.featuresText);
  const specs = parseSpecsLines(state.specsText);
  const faqs = parseFaqLines(state.faqsText);
  const oldPoints = state.oldPointsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const newPoints = state.newPointsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return sanitizeProductLandingConfig({
    eyebrowBn: state.eyebrowBn || undefined,
    eyebrowEn: state.eyebrowEn || undefined,
    headlineBn: state.headlineBn || undefined,
    headlineEn: state.headlineEn || undefined,
    headlineAccentBn: state.headlineAccentBn || undefined,
    headlineAccentEn: state.headlineAccentEn || undefined,
    subheadlineBn: state.subheadlineBn || undefined,
    subheadlineEn: state.subheadlineEn || undefined,
    videoUrl: state.videoUrl || undefined,
    whatsappNumber: state.whatsappNumber || undefined,
    galleryImages: galleryImages.length ? galleryImages : undefined,
    features: features.length ? features : undefined,
    specs: specs.length ? specs : undefined,
    comparison:
      oldPoints.length || newPoints.length
        ? {
            oldPointsBn: oldPoints,
            oldPointsEn: oldPoints,
            newPointsBn: newPoints,
            newPointsEn: newPoints,
          }
        : undefined,
    faqs: faqs.length ? faqs : undefined,
    orderSectionTitleBn: state.orderSectionTitleBn || undefined,
    orderSectionSubtitleBn: state.orderSectionSubtitleBn || undefined,
  });
}

interface ProductLandingConfigFieldsProps {
  value: LandingEditorState;
  onChange: (next: LandingEditorState) => void;
  idPrefix: string;
}

export function ProductLandingConfigFields({
  value,
  onChange,
  idPrefix,
}: ProductLandingConfigFieldsProps) {
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      value.featuresText ||
        value.specsText ||
        value.oldPointsText ||
        value.newPointsText ||
        value.faqsText ||
        value.galleryUrlsText
    )
  );

  const patch = (partial: Partial<LandingEditorState>) => {
    onChange({ ...value, ...partial });
  };

  return (
    <div className="pt-3 border-t border-[#E6EAF2] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#0F172A]">
            Product Page Layout (প্রোডাক্ট পেইজ ডিজাইন)
          </p>
          <p className="text-[11px] text-[#64748B]">
            Choose whether this product opens as a standard e-commerce page or a dedicated sales landing page.
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Product Page Layout"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value.pageLayout === 'standard'}
          onClick={() => patch({ pageLayout: 'standard' })}
          className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
            value.pageLayout === 'standard'
              ? 'border-[#1A65C2] bg-[#EFF6FF] text-[#0F172A]'
              : 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-white text-[#475569]'
          }`}
        >
          <div className="flex items-center gap-2">
            <ShoppingBag
              className={`w-4 h-4 shrink-0 ${
                value.pageLayout === 'standard' ? 'text-[#1A65C2]' : 'text-[#64748B]'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-[#0F172A]">
              Regular Product Page (রেগুলার পেইজ)
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-1 leading-snug">
            Standard BahariMart product view with gallery, variants, reviews, Add to Cart &amp; Buy Now.
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={value.pageLayout === 'landing'}
          onClick={() => patch({ pageLayout: 'landing' })}
          className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
            value.pageLayout === 'landing'
              ? 'border-[#0B1F3A] bg-[#F1F5F9] text-[#0F172A] ring-1 ring-[#0B1F3A]/15'
              : 'border-[#CBD5E1] bg-[#F8FAFC] hover:bg-white text-[#475569]'
          }`}
        >
          <div className="flex items-center gap-2">
            <LayoutPanelTop
              className={`w-4 h-4 shrink-0 ${
                value.pageLayout === 'landing' ? 'text-[#0B1F3A]' : 'text-[#64748B]'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-[#0F172A]">
              Sales Landing Page (সেলস ল্যান্ডিং পেইজ)
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-1 leading-snug">
            High-conversion campaign page with dark hero, demo video, benefits, specs, FAQ &amp; on-page express order form.
          </p>
        </button>
      </div>

      {value.pageLayout === 'landing' && (
        <div className="p-3.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F172A]">
              Landing Page Content (Optional Overrides)
            </p>
            <span className="text-[11px] text-[#64748B]">
              Blank fields auto-populate cleanly from the product details.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${idPrefix}-headline-bn`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                Hero Headline (বাংলা)
              </label>
              <input
                id={`${idPrefix}-headline-bn`}
                type="text"
                value={value.headlineBn}
                onChange={(e) => patch({ headlineBn: e.target.value })}
                placeholder="যেমন: মশা ও পোকামাকড়ের ঝামেলা থেকে নিরাপদ সমাধান"
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-accent-bn`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                Gold Highlight Line (হাইলাইট অংশ)
              </label>
              <input
                id={`${idPrefix}-accent-bn`}
                type="text"
                value={value.headlineAccentBn}
                onChange={(e) => patch({ headlineAccentBn: e.target.value })}
                placeholder="যেমন: ৩৬৫ nm UV লাইটে ধোঁয়া ও কেমিক্যাল ছাড়াই"
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-headline-en`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                Hero Headline (English)
              </label>
              <input
                id={`${idPrefix}-headline-en`}
                type="text"
                value={value.headlineEn}
                onChange={(e) => patch({ headlineEn: e.target.value })}
                placeholder="e.g. Chemical-Free Home Protection"
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-eyebrow-bn`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                Top Eyebrow Tag (উপরের ছোট ট্যাগ)
              </label>
              <input
                id={`${idPrefix}-eyebrow-bn`}
                type="text"
                value={value.eyebrowBn}
                onChange={(e) => patch({ eyebrowBn: e.target.value })}
                placeholder="যেমন: ১০০% কেমিক্যাল-ফ্রি · হেভি-ডিউটি মডেল"
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-video-url`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                Live Demo Video URL (YouTube)
              </label>
              <input
                id={`${idPrefix}-video-url`}
                type="url"
                value={value.videoUrl}
                onChange={(e) => patch({ videoUrl: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-whatsapp`}
                className="block text-[11px] font-medium text-[#334155] mb-1"
              >
                WhatsApp Order Number
              </label>
              <input
                id={`${idPrefix}-whatsapp`}
                type="text"
                value={value.whatsappNumber}
                onChange={(e) => patch({ whatsappNumber: e.target.value })}
                placeholder="01970447979"
                className="w-full h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-subheadline-bn`}
              className="block text-[11px] font-medium text-[#334155] mb-1"
            >
              Hero Subheadline (সংক্ষিপ্ত বিবরণ)
            </label>
            <textarea
              id={`${idPrefix}-subheadline-bn`}
              rows={2}
              value={value.subheadlineBn}
              onChange={(e) => patch({ subheadlineBn: e.target.value })}
              placeholder="কেন কাস্টমার এই পণ্যটি নেবে তা ১-২ লাইনে লিখুন..."
              className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1A65C2] hover:underline cursor-pointer"
          >
            {showAdvanced ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {showAdvanced
                ? 'Hide Custom Gallery, Benefits, Specs, Comparison & FAQ'
                : 'Customize Gallery, Benefits, Technical Specs, Comparison & FAQ'}
            </span>
          </button>

          {showAdvanced && (
            <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
              <div>
                <label
                  htmlFor={`${idPrefix}-gallery`}
                  className="block text-[11px] font-medium text-[#334155] mb-1"
                >
                  Extra Gallery Image URLs (1 URL per line, https:// or /...)
                </label>
                <textarea
                  id={`${idPrefix}-gallery`}
                  rows={2}
                  value={value.galleryUrlsText}
                  onChange={(e) => patch({ galleryUrlsText: e.target.value })}
                  placeholder="https://example.com/photo-1.jpg&#10;https://example.com/photo-2.jpg"
                  className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-features`}
                    className="block text-[11px] font-medium text-[#334155] mb-1"
                  >
                    Key Benefits (1 per line: Title | Description)
                  </label>
                  <textarea
                    id={`${idPrefix}-features`}
                    rows={3}
                    value={value.featuresText}
                    onChange={(e) => patch({ featuresText: e.target.value })}
                    placeholder="১০০% কেমিক্যাল মুক্ত | শিশু ও বয়স্কদের জন্য নিরাপদ&#10;লো পাওয়ার কনজাম্পশন | বিদ্যুৎ বিল খুবই কম"
                    className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${idPrefix}-specs`}
                    className="block text-[11px] font-medium text-[#334155] mb-1"
                  >
                    Technical Specs (1 per line: Label: Value)
                  </label>
                  <textarea
                    id={`${idPrefix}-specs`}
                    rows={3}
                    value={value.specsText}
                    onChange={(e) => patch({ specsText: e.target.value })}
                    placeholder="পাওয়ার: 20W / 40W&#10;বডি মেটেরিয়াল: অ্যালুমিনিয়াম অ্যালয়&#10;ওয়ারেন্টি: ১ বছর"
                    className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-old-points`}
                    className="block text-[11px] font-medium text-[#334155] mb-1"
                  >
                    Ordinary Alternatives Drawbacks (1 per line)
                  </label>
                  <textarea
                    id={`${idPrefix}-old-points`}
                    rows={3}
                    value={value.oldPointsText}
                    onChange={(e) => patch({ oldPointsText: e.target.value })}
                    placeholder="বিষাক্ত ধোঁয়া ও দুর্গন্ধ&#10;প্রতি মাসে রিফিলের বাড়তি খরচ"
                    className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${idPrefix}-new-points`}
                    className="block text-[11px] font-medium text-[#334155] mb-1"
                  >
                    Our Product Advantages (1 per line)
                  </label>
                  <textarea
                    id={`${idPrefix}-new-points`}
                    rows={3}
                    value={value.newPointsText}
                    onChange={(e) => patch({ newPointsText: e.target.value })}
                    placeholder="সম্পূর্ণ ধোঁয়া ও গন্ধমুক্ত&#10;একবার কিনলেই বছরের পর বছর ব্যবহার"
                    className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-faqs`}
                  className="block text-[11px] font-medium text-[#334155] mb-1"
                >
                  FAQs (1 per line: Question | Answer)
                </label>
                <textarea
                  id={`${idPrefix}-faqs`}
                  rows={3}
                  value={value.faqsText}
                  onChange={(e) => patch({ faqsText: e.target.value })}
                  placeholder="এটি কি শিশুদের জন্য নিরাপদ? | হ্যাঁ, কোনো ধোঁয়া বা কেমিক্যাল নেই।"
                  className="w-full p-2 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
