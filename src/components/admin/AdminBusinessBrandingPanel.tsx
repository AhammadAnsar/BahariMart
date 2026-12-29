import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  APPROVED_BRAND_PALETTES,
  APPROVED_FONT_PRESETS,
  normalizeBrandingSettings,
  type BrandFontPreset,
  type BrandingSettings,
} from '../../shared/contentAndSystem';
import type { MediaAssetRecord } from '../../types/commerce';
import { api } from '../../lib/api';
import { BrandLogo, applyBrandingToDocument } from '../BrandIdentity';

interface AdminBusinessBrandingPanelProps {
  initialBranding?: BrandingSettings | null;
  mediaLibrary: MediaAssetRecord[];
  onBrandingSaved: (branding: BrandingSettings) => void;
}

type AssetSlotKey =
  | 'primaryLogo'
  | 'darkLogo'
  | 'compactLogo'
  | 'favicon'
  | 'pwaIcon'
  | 'socialShareImage';

const ASSET_SLOTS: Array<{
  key: AssetSlotKey;
  urlField: keyof BrandingSettings;
  mediaIdField: keyof BrandingSettings;
  label: string;
  hint: string;
  darkBg?: boolean;
}> = [
  {
    key: 'primaryLogo',
    urlField: 'primaryLogoUrl',
    mediaIdField: 'primaryLogoMediaId',
    label: 'Primary Store Logo (Light Surface)',
    hint: 'Used in desktop storefront header, footer, admin sidebar, and invoices. PNG/WebP transparent recommended.',
  },
  {
    key: 'darkLogo',
    urlField: 'darkLogoUrl',
    mediaIdField: 'darkLogoMediaId',
    label: 'Dark Surface Logo',
    hint: 'Used on dark header strips, login hero, or dark banners.',
    darkBg: true,
  },
  {
    key: 'compactLogo',
    urlField: 'compactLogoUrl',
    mediaIdField: 'compactLogoMediaId',
    label: 'Compact / Mobile Mark',
    hint: 'Square icon mark used in collapsed admin sidebar and compact mobile slots.',
  },
  {
    key: 'favicon',
    urlField: 'faviconUrl',
    mediaIdField: 'faviconMediaId',
    label: 'Browser Favicon (PNG)',
    hint: 'Square 192×192 PNG recommended. Propagates to browser tab & SSR head.',
  },
  {
    key: 'pwaIcon',
    urlField: 'pwaIconUrl',
    mediaIdField: 'pwaIconMediaId',
    label: 'PWA App Icon (512×512 PNG)',
    hint: 'Propagates dynamically to /manifest.webmanifest for home-screen installs.',
  },
  {
    key: 'socialShareImage',
    urlField: 'socialShareImageUrl',
    mediaIdField: 'socialShareImageMediaId',
    label: 'Default Social / OpenGraph Image',
    hint: '1200×630 JPG/PNG used when sharing links on Facebook, WhatsApp, and search.',
  },
];

export function AdminBusinessBrandingPanel({
  initialBranding,
  mediaLibrary,
  onBrandingSaved,
}: AdminBusinessBrandingPanelProps) {
  const [form, setForm] = useState<BrandingSettings>(() =>
    normalizeBrandingSettings(initialBranding)
  );
  const [uploadingSlot, setUploadingSlot] = useState<AssetSlotKey | null>(null);
  const [pickerSlot, setPickerSlot] = useState<AssetSlotKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialBranding) {
      setForm(normalizeBrandingSettings(initialBranding));
    }
  }, [initialBranding]);

  const updateField = <K extends keyof BrandingSettings>(key: K, value: BrandingSettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleUploadForSlot = (slot: (typeof ASSET_SLOTS)[number], file: File) => {
    setUploadingSlot(slot.key);
    setError(null);
    setNotice(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadMediaAsset({
          filename: file.name,
          dataBase64: String(reader.result || ''),
          altText: `${form.storeNameEn} ${slot.label}`,
          folder: 'branding',
        });
        setForm((prev) => ({
          ...prev,
          [slot.urlField]: res.mediaAsset.url,
          [slot.mediaIdField]: res.mediaAsset.id,
        }));
        setNotice(`Uploaded ${slot.label}. Click "Save & Propagate Branding" to publish live.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Asset upload failed');
      } finally {
        setUploadingSlot(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { updatedAt: _omit, ...payload } = form;
      const res = await api.updateAdminBranding(payload);
      setForm(res.branding);
      applyBrandingToDocument(res.branding);
      onBrandingSaved(res.branding);
      setNotice(
        'Business & Branding saved! Live storefront header, footer, admin shell, favicon, manifest, and invoices have been synchronized.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save branding');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.resetAdminBranding();
      setForm(res.branding);
      applyBrandingToDocument(res.branding);
      onBrandingSaved(res.branding);
      setNotice('Branding reset to BahariMart defaults across all surfaces.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset branding');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-[#E5E4DF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#18181B]">Business Identity & Branding Manager</h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Single source of truth for logos, colors, typography, legal/invoice identity, support contacts, and social links.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetting || saving}
            onClick={handleReset}
            className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-semibold text-[#52525B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{resetting ? 'Resetting…' : 'Reset Defaults'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-9 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving…' : 'Save & Propagate Branding'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#14532D] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Live Brand Preview Strip */}
      <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
          Live Multi-Surface Brand Preview
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-[#E5E4DF] p-4 bg-[#FAFAF8] flex items-center justify-between">
            <BrandLogo branding={form} lang="en" variant="light" size="md" showTagline />
            <span className="text-[11px] font-semibold text-[#71717A]">Light Header / Invoice</span>
          </div>
          <div
            className="rounded-lg p-4 flex items-center justify-between"
            style={{ backgroundColor: form.primaryColor }}
          >
            <BrandLogo branding={form} lang="bn" variant="dark" size="md" showTagline />
            <span className="text-[11px] font-semibold text-white/75">Dark / Bangla Header</span>
          </div>
        </div>
      </section>

      {/* Section 1: Store Identity */}
      <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#18181B]">1. Store Identity & Localized Names</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Store Name (English)</label>
            <input
              type="text"
              value={form.storeNameEn}
              onChange={(e) => updateField('storeNameEn', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Store Name (বাংলা)</label>
            <input
              type="text"
              value={form.storeNameBn}
              onChange={(e) => updateField('storeNameBn', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Short / PWA Name</label>
            <input
              type="text"
              value={form.shortName}
              onChange={(e) => updateField('shortName', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Tagline (English)</label>
            <input
              type="text"
              value={form.taglineEn}
              onChange={(e) => updateField('taglineEn', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Tagline (বাংলা)</label>
            <input
              type="text"
              value={form.taglineBn}
              onChange={(e) => updateField('taglineBn', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Brand Logos, Favicon, PWA Icon & Social Share Image */}
      <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#18181B]">2. Brand Logos, Favicon & Social Media Assets</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {ASSET_SLOTS.map((slot) => {
            const currentUrl = String(form[slot.urlField] || '');
            const isUploading = uploadingSlot === slot.key;
            return (
              <div key={slot.key} className="rounded-lg border border-[#E5E4DF] p-3.5 space-y-2.5 flex flex-col">
                <div>
                  <p className="text-xs font-bold text-[#18181B]">{slot.label}</p>
                  <p className="text-[11px] text-[#71717A] leading-snug mt-0.5">{slot.hint}</p>
                </div>

                <div
                  className={`h-24 rounded-lg border border-[#E5E4DF] flex items-center justify-center p-2 overflow-hidden ${
                    slot.darkBg ? 'bg-[#18181B]' : 'bg-[#FAFAF8]'
                  }`}
                >
                  {currentUrl ? (
                    <img src={currentUrl} alt={slot.label} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className={`text-[11px] inline-flex items-center gap-1 ${slot.darkBg ? 'text-white/60' : 'text-[#A1A1AA]'}`}>
                      <ImageIcon className="w-4 h-4" />
                      Using default mark
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-auto">
                  <label className="h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-[11px] font-semibold text-[#18181B] inline-flex items-center gap-1 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>{isUploading ? 'Uploading…' : currentUrl ? 'Replace' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={isUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadForSlot(slot, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickerSlot(pickerSlot === slot.key ? null : slot.key)}
                    className="h-8 px-2.5 rounded-md border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-[11px] font-semibold text-[#14532D] cursor-pointer"
                  >
                    Library
                  </button>
                  {currentUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          [slot.urlField]: '',
                          [slot.mediaIdField]: '',
                        }))
                      }
                      aria-label={`Remove ${slot.label}`}
                      className="h-8 px-2 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {pickerSlot === slot.key && (
                  <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[#E5E4DF] max-h-32 overflow-y-auto">
                    {mediaLibrary.slice(0, 12).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            [slot.urlField]: m.url,
                            [slot.mediaIdField]: m.id,
                          }));
                          setPickerSlot(null);
                        }}
                        className="aspect-square rounded border border-[#E5E4DF] hover:border-[#14532D] overflow-hidden cursor-pointer bg-white"
                      >
                        <img src={m.url} alt={m.altText} className="w-full h-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Palette & Typography Presets */}
      <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#14532D]" />
          <h3 className="text-sm font-bold text-[#18181B]">3. Color System & Typography Preset</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {APPROVED_BRAND_PALETTES.map((pal) => {
            const active =
              form.primaryColor.toUpperCase() === pal.primaryColor.toUpperCase() &&
              form.accentColor.toUpperCase() === pal.accentColor.toUpperCase();
            return (
              <button
                key={pal.id}
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    primaryColor: pal.primaryColor,
                    accentColor: pal.accentColor,
                    backgroundColor: pal.backgroundColor,
                    surfaceColor: pal.surfaceColor,
                    inkColor: pal.inkColor,
                  }))
                }
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  active ? 'border-[#14532D] bg-[#EDF5F0]/50' : 'border-[#E5E4DF] hover:bg-[#FAFAF8]'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="w-5 h-5 rounded-full border border-black/10" style={{ backgroundColor: pal.primaryColor }} />
                  <span className="w-5 h-5 rounded-full border border-black/10" style={{ backgroundColor: pal.accentColor }} />
                  <span className="w-5 h-5 rounded-full border border-black/10" style={{ backgroundColor: pal.backgroundColor }} />
                </div>
                <p className="text-xs font-semibold text-[#18181B]">{pal.label}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(
            [
              { field: 'primaryColor', label: 'Primary Color' },
              { field: 'accentColor', label: 'Accent Color' },
              { field: 'backgroundColor', label: 'Background' },
              { field: 'surfaceColor', label: 'Surface' },
              { field: 'inkColor', label: 'Text Ink' },
            ] as const
          ).map((c) => (
            <div key={c.field}>
              <label className="block text-[11px] font-semibold text-[#52525B] mb-1">{c.label}</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={form[c.field]}
                  onChange={(e) => updateField(c.field, e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded border border-[#E5E4DF] cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={form[c.field]}
                  onChange={(e) => updateField(c.field, e.target.value.toUpperCase())}
                  className="flex-1 min-w-0 h-8 px-2 rounded border border-[#E5E4DF] text-xs font-mono-tabular uppercase"
                />
              </div>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Typography Pairing</label>
          <select
            value={form.fontPreset}
            onChange={(e) => updateField('fontPreset', e.target.value as BrandFontPreset)}
            className="w-full sm:max-w-md h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
          >
            {APPROVED_FONT_PRESETS.map((fp) => (
              <option key={fp.id} value={fp.id}>
                {fp.labelEn}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Section 4: Legal, Invoice Identity, Contacts & Social */}
      <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#18181B]">4. Legal, Invoice Identity, Support & Social Links</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Legal Business Name</label>
            <input
              type="text"
              value={form.legalBusinessName}
              onChange={(e) => updateField('legalBusinessName', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Trade License No.</label>
            <input
              type="text"
              value={form.tradeLicenseNo}
              onChange={(e) => updateField('tradeLicenseNo', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">BIN / VAT Registration</label>
            <input
              type="text"
              value={form.binVatNumber}
              onChange={(e) => updateField('binVatNumber', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Support Phone</label>
            <input
              type="text"
              value={form.supportPhone}
              onChange={(e) => updateField('supportPhone', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Support Email</label>
            <input
              type="email"
              value={form.supportEmail}
              onChange={(e) => updateField('supportEmail', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">WhatsApp Business Number</label>
            <input
              type="text"
              value={form.whatsappNumber}
              onChange={(e) => updateField('whatsappNumber', e.target.value)}
              placeholder="8801XXXXXXXXX"
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Business Address (English)</label>
              <input
                type="text"
                value={form.businessAddressEn}
                onChange={(e) => updateField('businessAddressEn', e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Business Address (বাংলা)</label>
              <input
                type="text"
                value={form.businessAddressBn}
                onChange={(e) => updateField('businessAddressBn', e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Facebook Page URL</label>
            <input
              type="url"
              value={form.facebookUrl}
              onChange={(e) => updateField('facebookUrl', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Instagram URL</label>
            <input
              type="url"
              value={form.instagramUrl}
              onChange={(e) => updateField('instagramUrl', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3F3F46] mb-1">YouTube URL</label>
            <input
              type="url"
              value={form.youtubeUrl}
              onChange={(e) => updateField('youtubeUrl', e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
            />
          </div>
          <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Invoice Footer Note</label>
              <input
                type="text"
                value={form.invoiceFooterNote}
                onChange={(e) => updateField('invoiceFooterNote', e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Copyright Footer (EN)</label>
              <input
                type="text"
                value={form.copyrightTextEn}
                onChange={(e) => updateField('copyrightTextEn', e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
