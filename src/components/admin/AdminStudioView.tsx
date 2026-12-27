import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  History,
  Layout,
  Palette,
  Plus,
  Rocket,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  StudioConfig,
  StudioState,
} from '../../types/commerce';
import {
  STUDIO_TEMPLATE_PRESETS,
  createDefaultStudioState,
  type ReusableBlockRecord,
  type StudioMenuItem,
  type StudioOverlayRecord,
  type StudioTemplateId,
  type StudioWidgetRecord,
} from '../../shared/storefrontStudio';
import { api } from '../../lib/api';

interface AdminStudioViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onStudioPublished?: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type StudioTab = 'design' | 'header-footer' | 'menus' | 'sections' | 'widgets-overlays' | 'history';

export function AdminStudioView({
  overview,
  onRefresh,
  onStudioPublished,
  onNotice,
  onError,
}: AdminStudioViewProps) {
  const studioState: StudioState = overview.studioState ?? createDefaultStudioState();
  const [draft, setDraft] = useState<StudioConfig>(() => structuredClone(studioState.draft));
  const [subTab, setSubTab] = useState<StudioTab>('design');
  const [busy, setBusy] = useState(false);
  const [publishLabel, setPublishLabel] = useState('');

  // Quick add states
  const [newMenuLabelEn, setNewMenuLabelEn] = useState('');
  const [newMenuLabelBn, setNewMenuLabelBn] = useState('');
  const [newMenuPath, setNewMenuPath] = useState('/offers');
  const [newMenuLoc, setNewMenuLoc] = useState<StudioMenuItem['location']>('header');

  const [newBlockName, setNewBlockName] = useState('');
  const [newBlockHeadingEn, setNewBlockHeadingEn] = useState('');
  const [newBlockBodyEn, setNewBlockBodyEn] = useState('');

  useEffect(() => {
    if (overview.studioState?.draft) {
      setDraft(structuredClone(overview.studioState.draft));
    }
  }, [overview.studioState]);

  const applyPreset = (templateId: StudioTemplateId) => {
    const preset = STUDIO_TEMPLATE_PRESETS[templateId];
    setDraft((prev) => ({
      ...prev,
      templateId,
      radiusStyle: preset.radiusStyle,
      colors: { ...preset.colors },
    }));
  };

  const handleSaveDraft = async () => {
    setBusy(true);
    try {
      await api.saveStudioDraft(draft);
      onNotice('Storefront Studio draft saved (live storefront remains unchanged until Publish).');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save Studio draft');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setBusy(true);
    try {
      await api.saveStudioDraft(draft);
      await api.publishStudio(publishLabel.trim() || 'Studio Live Update');
      setPublishLabel('');
      onNotice('Published Storefront Studio changes to live storefront.');
      await onRefresh();
      onStudioPublished?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to publish Studio');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    setBusy(true);
    try {
      await api.restoreStudioVersion(versionId);
      onNotice('Restored snapshot into Studio draft. Click Publish Live when ready.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to restore Studio version');
    } finally {
      setBusy(false);
    }
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.sections.length) return;
    const copy = [...draft.sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setDraft((prev) => ({
      ...prev,
      sections: copy.map((sec, idx) => ({ ...sec, order: idx + 1 })),
    }));
  };

  const addMenuItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMenuLabelEn.trim() || !newMenuPath.trim()) return;
    const item: StudioMenuItem = {
      id: `menu-${Date.now().toString(36)}`,
      location: newMenuLoc,
      labelEn: newMenuLabelEn.trim(),
      labelBn: newMenuLabelBn.trim() || newMenuLabelEn.trim(),
      targetPath: newMenuPath.trim().startsWith('/') ? newMenuPath.trim() : `/${newMenuPath.trim()}`,
      visible: true,
      order: draft.menus.length + 1,
    };
    setDraft((prev) => ({ ...prev, menus: [...prev.menus, item] }));
    setNewMenuLabelEn('');
    setNewMenuLabelBn('');
  };

  const addReusableBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockName.trim() || !newBlockHeadingEn.trim()) return;
    const block: ReusableBlockRecord = {
      id: `blk-${Date.now().toString(36)}`,
      name: newBlockName.trim(),
      slug: newBlockName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-'),
      headingEn: newBlockHeadingEn.trim(),
      headingBn: newBlockHeadingEn.trim(),
      bodyEn: newBlockBodyEn.trim(),
      bodyBn: newBlockBodyEn.trim(),
      ctaLabel: 'Browse Catalog',
      ctaHref: '/physical',
      tone: 'light',
      updatedAt: new Date().toISOString(),
    };
    setDraft((prev) => ({
      ...prev,
      reusableBlocks: [...prev.reusableBlocks, block],
    }));
    setNewBlockName('');
    setNewBlockHeadingEn('');
    setNewBlockBodyEn('');
  };

  const addOverlay = () => {
    const ov: StudioOverlayRecord = {
      id: `ov-${Date.now().toString(36)}`,
      kind: 'announcement-bar',
      titleBn: 'বিশেষ ঘোষণা',
      titleEn: 'Special Notice',
      bodyBn: 'নতুন মৌসুমী সংগ্রহ এখন স্টকে রয়েছে।',
      bodyEn: 'New seasonal arrivals now available across 64 districts.',
      ctaLabel: 'Explore Now',
      ctaHref: '/offers',
      active: true,
      showOnMobile: true,
    };
    setDraft((prev) => ({ ...prev, overlays: [...prev.overlays, ov] }));
  };

  const addWidget = () => {
    const wid: StudioWidgetRecord = {
      id: `wid-${Date.now().toString(36)}`,
      area: 'checkout-trust',
      titleBn: 'কুরিয়ার ট্র্যাকিং নিশ্চয়তা',
      titleEn: 'Verified Courier Tracking',
      contentBn: 'SteadFast এবং দেশব্যাপী কুরিয়ার সাপোর্ট।',
      contentEn: 'Instant consignment ID issued upon vendor dispatch.',
      visible: true,
    };
    setDraft((prev) => ({ ...prev, widgets: [...prev.widgets, wid] }));
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* Studio Header & Draft/Publish Controls */}
      <div className="bg-white border border-[#E6EAF2] rounded-md p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Storefront Studio</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Unified visual builder for templates, colors, typography, header &amp; footer, menus, sections, widgets, and overlays.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={publishLabel}
            onChange={(e) => setPublishLabel(e.target.value)}
            placeholder="Release note (optional)"
            aria-label="Studio version label"
            className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs w-48"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveDraft()}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePublish()}
            className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Publish Live</span>
          </button>
        </div>
      </div>

      {/* Studio Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Storefront Studio workspace sections"
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
      >
        {(
          [
            { id: 'design', label: 'Templates & Styles' },
            { id: 'header-footer', label: 'Header & Footer' },
            { id: 'menus', label: `Navigation (${draft.menus.length})` },
            { id: 'sections', label: `Sections & Blocks (${draft.sections.length})` },
            { id: 'widgets-overlays', label: `Widgets & Overlays (${draft.widgets.length + draft.overlays.length})` },
            { id: 'history', label: `Version History (${studioState.versions.length})` },
          ] as Array<{ id: StudioTab; label: string }>
        ).map((item) => {
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(item.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                active ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Templates, Global Colors & Typography */}
      {subTab === 'design' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <section className="lg:col-span-2 bg-white border border-[#E6EAF2] rounded-md p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <Layout className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Template Presets</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(Object.keys(STUDIO_TEMPLATE_PRESETS) as StudioTemplateId[]).map((tid) => {
                const preset = STUDIO_TEMPLATE_PRESETS[tid];
                const selected = draft.templateId === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => applyPreset(tid)}
                    className={`p-4 rounded-md border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                        : 'border-[#E6EAF2] hover:border-[#CBD5E1] bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A]">{preset.name}</span>
                      {selected && <CheckCircle2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />}
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">
                      {preset.description}
                    </p>
                    <div className="flex items-center gap-1.5 mt-3">
                      {Object.values(preset.colors).map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-full border border-[#E6EAF2]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#E6EAF2] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <Palette className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                <span>Global Color Palette &amp; Layout Tokens</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ['primary', 'Primary Brand'],
                    ['accent', 'Commerce Accent'],
                    ['background', 'Canvas Background'],
                    ['surface', 'Card Surface'],
                    ['ink', 'Text Ink'],
                    ['border', 'Border Line'],
                  ] as Array<[keyof StudioConfig['colors'], string]>
                ).map(([key, label]) => (
                  <label key={key} className="block text-xs">
                    <span className="text-[#475569] font-medium block mb-1">{label}</span>
                    <div className="flex items-center gap-2 border border-[#CBD5E1] rounded px-2 h-9 bg-white">
                      <input
                        type="color"
                        value={draft.colors[key]}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            colors: { ...prev.colors, [key]: e.target.value },
                          }))
                        }
                        className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                      />
                      <input
                        type="text"
                        value={draft.colors[key]}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            colors: { ...prev.colors, [key]: e.target.value },
                          }))
                        }
                        className="w-full text-xs font-mono-tabular focus:outline-none"
                      />
                    </div>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <label className="text-xs">
                  <span className="block font-medium text-[#475569] mb-1">Corner Radius</span>
                  <select
                    value={draft.radiusStyle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        radiusStyle: e.target.value as StudioConfig['radiusStyle'],
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded bg-white text-xs"
                  >
                    <option value="sharp">Sharp Editorial</option>
                    <option value="rounded">Balanced Rounded</option>
                    <option value="soft">Soft Superstore</option>
                  </select>
                </label>

                <label className="text-xs">
                  <span className="block font-medium text-[#475569] mb-1">Heading Typography</span>
                  <select
                    value={draft.typography.headingFont}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        typography: {
                          ...prev.typography,
                          headingFont: e.target.value as StudioConfig['typography']['headingFont'],
                        },
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded bg-white text-xs"
                  >
                    <option value="editorial-serif">Manrope + Noto Serif Bengali</option>
                    <option value="noto-serif-bengali">Noto Serif Bengali Unified</option>
                    <option value="dm-sans">DM Sans + Noto Serif Bengali</option>
                  </select>
                </label>

                <label className="text-xs">
                  <span className="block font-medium text-[#475569] mb-1">Container Width</span>
                  <select
                    value={draft.containerMaxWidth}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        containerMaxWidth: e.target.value as StudioConfig['containerMaxWidth'],
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded bg-white text-xs"
                  >
                    <option value="1240px">1240px Compact</option>
                    <option value="1320px">1320px Standard</option>
                    <option value="1440px">1440px Wide</option>
                  </select>
                </label>
              </div>
            </div>
          </section>

          {/* Live Theme Token Preview Card */}
          <aside className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Live Surface Preview</h2>
            <div
              className="p-4 rounded-md border space-y-3"
              style={{
                backgroundColor: draft.colors.background,
                borderColor: draft.colors.border,
                color: draft.colors.ink,
              }}
            >
              <div
                className="p-3 rounded border"
                style={{ backgroundColor: draft.colors.surface, borderColor: draft.colors.border }}
              >
                <p className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: draft.colors.accent }}>
                  64-District Delivery
                </p>
                <p className="text-sm font-semibold mt-1">{draft.sections[0]?.titleEn}</p>
                <p className="text-xs opacity-75 mt-1">{draft.sections[0]?.subtitleEn}</p>
                <span
                  className="inline-block mt-3 px-3 py-1.5 rounded text-xs font-medium text-white"
                  style={{ backgroundColor: draft.colors.primary }}
                >
                  {draft.sections[0]?.ctaLabelEn || 'Browse Catalog'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#64748B] leading-relaxed">
              Changes remain isolated in Draft until you press <strong>Publish Live</strong>.
            </p>
          </aside>
        </div>
      )}

      {/* TAB 2: Header & Footer Builder */}
      {subTab === 'header-footer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Header Builder</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  ['sticky', 'Sticky Header'],
                  ['showSearch', 'Search Bar'],
                  ['showLanguageToggle', 'BN / EN Switcher'],
                  ['showTrackLink', 'Track Order Link'],
                  ['showSellerLink', 'Seller Center Link'],
                ] as Array<[keyof StudioConfig['header'], string]>
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.header[key])}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        header: { ...prev.header, [key]: e.target.checked },
                      }))
                    }
                    className="accent-[#2563EB]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Announcement Promo Bar (Bangla)
              </label>
              <input
                type="text"
                value={draft.header.promoTextBn}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    header: { ...prev.header, promoTextBn: e.target.value },
                  }))
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Announcement Promo Bar (English)
              </label>
              <input
                type="text"
                value={draft.header.promoTextEn}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    header: { ...prev.header, promoTextEn: e.target.value },
                  }))
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Footer &amp; Newsletter Builder</h2>
            <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.footer.showNewsletter}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, showNewsletter: e.target.checked },
                  }))
                }
                className="accent-[#2563EB]"
              />
              <span>Show Live Newsletter Subscription Box in Footer</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Support Phone</label>
                <input
                  type="text"
                  value={draft.footer.supportPhone}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, supportPhone: e.target.value },
                    }))
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Support Email</label>
                <input
                  type="email"
                  value={draft.footer.supportEmail}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, supportEmail: e.target.value },
                    }))
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Brand Blurb (EN)</label>
              <textarea
                rows={2}
                value={draft.footer.brandBlurbEn}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, brandBlurbEn: e.target.value },
                  }))
                }
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Copyright Line</label>
              <input
                type="text"
                value={draft.footer.copyrightText}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, copyrightText: e.target.value },
                  }))
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Navigation Menus */}
      {subTab === 'menus' && (
        <div className="space-y-4">
          <form
            onSubmit={addMenuItem}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Location</label>
              <select
                value={newMenuLoc}
                onChange={(e) => setNewMenuLoc(e.target.value as StudioMenuItem['location'])}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="header">Header</option>
                <option value="mobile">Mobile Nav</option>
                <option value="footer">Footer</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Label (EN)</label>
              <input
                type="text"
                required
                value={newMenuLabelEn}
                onChange={(e) => setNewMenuLabelEn(e.target.value)}
                placeholder="Books"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Label (BN)</label>
              <input
                type="text"
                value={newMenuLabelBn}
                onChange={(e) => setNewMenuLabelBn(e.target.value)}
                placeholder="বই"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Target Path</label>
              <input
                type="text"
                required
                value={newMenuPath}
                onChange={(e) => setNewMenuPath(e.target.value)}
                placeholder="/offers"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Link</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold">English Label</th>
                  <th className="py-3 px-4 font-semibold">Bangla Label</th>
                  <th className="py-3 px-4 font-semibold">Path</th>
                  <th className="py-3 px-4 font-semibold">Visible</th>
                  <th className="py-3 px-4 font-semibold text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {draft.menus.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-4 uppercase text-[11px] text-[#64748B]">{m.location}</td>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        value={m.labelEn}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            menus: prev.menus.map((x) =>
                              x.id === m.id ? { ...x, labelEn: e.target.value } : x
                            ),
                          }))
                        }
                        className="h-8 px-2 border border-[#E6EAF2] rounded text-xs w-36"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        value={m.labelBn}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            menus: prev.menus.map((x) =>
                              x.id === m.id ? { ...x, labelBn: e.target.value } : x
                            ),
                          }))
                        }
                        className="h-8 px-2 border border-[#E6EAF2] rounded text-xs w-36"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#475569]">{m.targetPath}</td>
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={m.visible}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            menus: prev.menus.map((x) =>
                              x.id === m.id ? { ...x, visible: e.target.checked } : x
                            ),
                          }))
                        }
                        className="accent-[#2563EB]"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            menus: prev.menus.filter((x) => x.id !== m.id),
                          }))
                        }
                        aria-label={`Remove ${m.labelEn}`}
                        className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 4: Homepage Sections & Reusable Component Library */}
      {subTab === 'sections' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Homepage Section Order &amp; Copy</h2>
            <div className="space-y-2.5">
              {draft.sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="p-3.5 border border-[#E6EAF2] rounded-md bg-[#F8FAFC] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sec.visible}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: prev.sections.map((s) =>
                              s.id === sec.id ? { ...s, visible: e.target.checked } : s
                            ),
                          }))
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>{sec.type}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        aria-label="Move section up"
                        className="p-1 bg-white border border-[#E6EAF2] rounded disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        aria-label="Move section down"
                        className="p-1 bg-white border border-[#E6EAF2] rounded disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={sec.titleEn}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s) =>
                            s.id === sec.id ? { ...s, titleEn: e.target.value } : s
                          ),
                        }))
                      }
                      placeholder="Heading (EN)"
                      className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
                    />
                    <input
                      type="text"
                      value={sec.titleBn}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s) =>
                            s.id === sec.id ? { ...s, titleBn: e.target.value } : s
                          ),
                        }))
                      }
                      placeholder="Heading (BN)"
                      className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Reusable Component Library</h2>
            <form onSubmit={addReusableBlock} className="space-y-2.5 p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md">
              <input
                type="text"
                required
                value={newBlockName}
                onChange={(e) => setNewBlockName(e.target.value)}
                placeholder="Block Name (e.g. Eid Courier Notice)"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              />
              <input
                type="text"
                required
                value={newBlockHeadingEn}
                onChange={(e) => setNewBlockHeadingEn(e.target.value)}
                placeholder="Heading (EN)"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              />
              <textarea
                rows={2}
                value={newBlockBodyEn}
                onChange={(e) => setNewBlockBodyEn(e.target.value)}
                placeholder="Body copy..."
                className="w-full p-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              />
              <button
                type="submit"
                className="h-8 px-3 bg-[#2563EB] text-white rounded text-xs font-medium cursor-pointer"
              >
                Add Reusable Block
              </button>
            </form>

            <div className="space-y-2">
              {draft.reusableBlocks.map((blk) => (
                <div
                  key={blk.id}
                  className="p-3 border border-[#E6EAF2] rounded flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{blk.name}</p>
                    <p className="text-[#475569] mt-0.5">{blk.headingEn}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        reusableBlocks: prev.reusableBlocks.filter((b) => b.id !== blk.id),
                      }))
                    }
                    className="p-1 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Widgets & Overlays */}
      {subTab === 'widgets-overlays' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">Widget Manager</h2>
              <button
                type="button"
                onClick={addWidget}
                className="h-8 px-3 bg-[#2563EB] text-white rounded text-xs font-medium cursor-pointer"
              >
                + Add Widget
              </button>
            </div>
            {draft.widgets.map((w) => (
              <div key={w.id} className="p-3.5 border border-[#E6EAF2] rounded space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-[11px] uppercase text-[#64748B]">{w.area}</span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={w.visible}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            widgets: prev.widgets.map((item) =>
                              item.id === w.id ? { ...item, visible: e.target.checked } : item
                            ),
                          }))
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>Visible</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          widgets: prev.widgets.filter((item) => item.id !== w.id),
                        }))
                      }
                      className="text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={w.titleEn}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      widgets: prev.widgets.map((item) =>
                        item.id === w.id ? { ...item, titleEn: e.target.value } : item
                      ),
                    }))
                  }
                  className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded text-xs"
                />
                <input
                  type="text"
                  value={w.contentEn}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      widgets: prev.widgets.map((item) =>
                        item.id === w.id ? { ...item, contentEn: e.target.value } : item
                      ),
                    }))
                  }
                  className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            ))}
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">Overlay &amp; Announcement Manager</h2>
              <button
                type="button"
                onClick={addOverlay}
                className="h-8 px-3 bg-[#2563EB] text-white rounded text-xs font-medium cursor-pointer"
              >
                + Add Overlay
              </button>
            </div>
            {draft.overlays.map((ov) => (
              <div key={ov.id} className="p-3.5 border border-[#E6EAF2] rounded space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-[11px] uppercase text-[#64748B]">{ov.kind}</span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ov.active}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            overlays: prev.overlays.map((item) =>
                              item.id === ov.id ? { ...item, active: e.target.checked } : item
                            ),
                          }))
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>Active</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          overlays: prev.overlays.filter((item) => item.id !== ov.id),
                        }))
                      }
                      className="text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={ov.bodyEn}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      overlays: prev.overlays.map((item) =>
                        item.id === ov.id ? { ...item, bodyEn: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="English text"
                  className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded text-xs"
                />
                <input
                  type="text"
                  value={ov.bodyBn}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      overlays: prev.overlays.map((item) =>
                        item.id === ov.id ? { ...item, bodyBn: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="Bangla text"
                  className="w-full h-8 px-2.5 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            ))}
          </section>
        </div>
      )}

      {/* TAB 6: Version History */}
      {subTab === 'history' && (
        <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
              <tr>
                <th className="py-3 px-4 font-semibold">Snapshot Label</th>
                <th className="py-3 px-4 font-semibold">Template</th>
                <th className="py-3 px-4 font-semibold">Published By</th>
                <th className="py-3 px-4 font-semibold">Saved At</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {studioState.versions.map((ver) => (
                <tr key={ver.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-semibold text-[#0F172A] flex items-center gap-2">
                    <History className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                    <span>{ver.label}</span>
                  </td>
                  <td className="py-3 px-4 text-[#475569]">{ver.config.templateId}</td>
                  <td className="py-3 px-4 text-[#475569]">{ver.savedBy}</td>
                  <td className="py-3 px-4 font-mono-tabular text-[#64748B]">
                    {new Date(ver.savedAt).toLocaleString('en-GB')}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRestoreVersion(ver.id)}
                      className="px-3 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded font-medium text-[#334155] cursor-pointer"
                    >
                      Restore to Draft
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
