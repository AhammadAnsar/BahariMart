import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Mail,
  Megaphone,
  Plus,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import type {
  AdCampaignRecord,
  AdminOverviewPayload,
  MarketingConfig,
} from '../../types/commerce';
import type { AdminTabRoute } from '../../shared/router';
import { createDefaultMarketingConfig, type CampaignChannel } from '../../shared/seoAndMarketing';
import { api } from '../../lib/api';

interface AdminMarketingViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onOpenTab: (tab: AdminTabRoute) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type MarketingTab = 'channels' | 'campaigns' | 'social' | 'newsletter';

export function AdminMarketingView({
  overview,
  onRefresh,
  onOpenTab,
  onNotice,
  onError,
}: AdminMarketingViewProps) {
  const [subTab, setSubTab] = useState<MarketingTab>('channels');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [config, setConfig] = useState<MarketingConfig>(
    () => overview.marketingConfig ?? createDefaultMarketingConfig()
  );

  // Campaign create state
  const [campName, setCampName] = useState('');
  const [campChannel, setCampChannel] = useState<CampaignChannel>('FACEBOOK');
  const [campBudget, setCampBudget] = useState('5000');
  const [campTarget, setCampTarget] = useState('/offers');

  // Social post state
  const [socialChannel, setSocialChannel] = useState<'FACEBOOK' | 'INSTAGRAM' | 'WHATSAPP'>('FACEBOOK');
  const [socialCaption, setSocialCaption] = useState('');
  const [socialLink, setSocialLink] = useState('/physical');

  // Newsletter campaign state
  const [nlSubject, setNlSubject] = useState('');
  const [nlPreview, setNlPreview] = useState('');
  const [nlBody, setNlBody] = useState('');

  useEffect(() => {
    if (overview.marketingConfig) {
      setConfig(overview.marketingConfig);
    }
  }, [overview.marketingConfig]);

  const campaigns = overview.campaigns ?? [];
  const socialPosts = overview.socialPosts ?? [];
  const subscribers = overview.newsletterSubscribers ?? [];
  const newsletterCampaigns = overview.newsletterCampaigns ?? [];

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('mkt-config');
    try {
      await api.updateMarketingConfig(config);
      onNotice('Saved marketing channel integrations (Facebook, Instagram, Google Merchant, WhatsApp).');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save marketing config');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campName.trim()) return;
    setBusyId('camp-create');
    try {
      await api.createCampaign({
        name: campName.trim(),
        channel: campChannel,
        budgetBdt: Number(campBudget) || 0,
        targetUrl: campTarget.trim() || '/',
        status: 'ACTIVE',
      });
      setCampName('');
      onNotice('Created advertising campaign.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create campaign');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCampaign = async (c: AdCampaignRecord) => {
    setBusyId(c.id);
    try {
      await api.updateCampaign(c.id, {
        status: c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
      });
      onNotice(`Campaign "${c.name}" updated.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update campaign');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteCampaign(id);
      onNotice('Removed campaign.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete campaign');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSocialPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialCaption.trim()) return;
    setBusyId('social-create');
    try {
      await api.createSocialPost({
        channel: socialChannel,
        caption: socialCaption.trim(),
        linkUrl: socialLink.trim() || '/',
        status: 'PUBLISHED',
      });
      setSocialCaption('');
      onNotice(`Logged ${socialChannel} social post.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to publish social post');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSocialPost = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteSocialPost(id);
      onNotice('Deleted social post.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete social post');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlSubject.trim() || !nlBody.trim()) return;
    setBusyId('nl-send');
    try {
      await api.createNewsletterCampaign({
        subject: nlSubject.trim(),
        previewText: nlPreview.trim(),
        bodyText: nlBody.trim(),
        sendNow: true,
      });
      setNlSubject('');
      setNlPreview('');
      setNlBody('');
      onNotice('Dispatched newsletter broadcast to subscribed audience.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to dispatch newsletter');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSubscriber = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteNewsletterSubscriber(id);
      onNotice('Removed newsletter subscriber.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove subscriber');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Marketing &amp; Growth Hub</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Unified campaign manager, Meta/Google Merchant feeds, WhatsApp Business, social publishing, and newsletter.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenTab('offers')}
            className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] cursor-pointer"
          >
            Offers &amp; Coupons ({overview.offers.length})
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('events')}
            className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] cursor-pointer"
          >
            Seasonal Events ({overview.events.length})
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div
        role="tablist"
        aria-label="Marketing workspace tabs"
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
      >
        {(
          [
            { id: 'channels', label: 'Channels & Merchant Feed' },
            { id: 'campaigns', label: `Ad Campaigns (${campaigns.length})` },
            { id: 'social', label: `Social Publishing (${socialPosts.length})` },
            { id: 'newsletter', label: `Newsletter (${subscribers.length} subscribers)` },
          ] as Array<{ id: MarketingTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={subTab === item.id}
            onClick={() => setSubTab(item.id)}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              subTab === item.id ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Channels & Google Merchant XML Feed */}
      {subTab === 'channels' && (
        <form onSubmit={handleSaveConfig} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Meta (Facebook &amp; Instagram) + Google Merchant Center
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Facebook Pixel ID
              </label>
              <input
                type="text"
                value={config.facebookPixelId}
                onChange={(e) => setConfig({ ...config, facebookPixelId: e.target.value })}
                placeholder="e.g. 123456789012345"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.facebookCatalogEnabled}
                  onChange={(e) => setConfig({ ...config, facebookCatalogEnabled: e.target.checked })}
                  className="accent-[#2563EB]"
                />
                <span>Facebook Catalog Sync</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.instagramShopEnabled}
                  onChange={(e) => setConfig({ ...config, instagramShopEnabled: e.target.checked })}
                  className="accent-[#2563EB]"
                />
                <span>Instagram Shopping</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.googleMerchantEnabled}
                  onChange={(e) => setConfig({ ...config, googleMerchantEnabled: e.target.checked })}
                  className="accent-[#2563EB]"
                />
                <span>Google Merchant Feed</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Google Merchant ID
              </label>
              <input
                type="text"
                value={config.googleMerchantId}
                onChange={(e) => setConfig({ ...config, googleMerchantId: e.target.value })}
                placeholder="Optional Merchant Center account ID"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-[#0F172A]">Live Google Merchant XML Feed</p>
                <p className="text-[11px] font-mono-tabular text-[#64748B]">
                  /api/v1/public/merchant-feed.xml
                </p>
              </div>
              <a
                href="/api/v1/public/merchant-feed.xml"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded text-xs font-medium text-[#2563EB] inline-flex items-center gap-1"
              >
                <span>Open XML</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">WhatsApp Business Order Desk</h2>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  WhatsApp Number (BD)
                </label>
                <input
                  type="text"
                  value={config.whatsappBusinessNumber}
                  onChange={(e) =>
                    setConfig({ ...config, whatsappBusinessNumber: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Default Greeting (Bangla)
                </label>
                <input
                  type="text"
                  value={config.whatsappGreetingBn}
                  onChange={(e) => setConfig({ ...config, whatsappGreetingBn: e.target.value })}
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Default Greeting (English)
                </label>
                <input
                  type="text"
                  value={config.whatsappGreetingEn}
                  onChange={(e) => setConfig({ ...config, whatsappGreetingEn: e.target.value })}
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyId === 'mkt-config'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium self-start cursor-pointer"
            >
              Save Channel Integrations
            </button>
          </section>
        </form>
      )}

      {/* TAB 2: Campaigns & ROAS */}
      {subTab === 'campaigns' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateCampaign}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Campaign Name
              </label>
              <input
                type="text"
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="Winter Honey Boost"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Channel</label>
              <select
                value={campChannel}
                onChange={(e) => setCampChannel(e.target.value as CampaignChannel)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="FACEBOOK">Facebook Ads</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="GOOGLE_SHOPPING">Google Shopping</option>
                <option value="WHATSAPP">WhatsApp Broadcast</option>
                <option value="EMAIL">Email</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Budget (BDT)
              </label>
              <input
                type="number"
                min={0}
                value={campBudget}
                onChange={(e) => setCampBudget(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Landing URL
              </label>
              <input
                type="text"
                value={campTarget}
                onChange={(e) => setCampTarget(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'camp-create'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Campaign</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Campaign</th>
                  <th className="py-3 px-4 font-semibold">Channel</th>
                  <th className="py-3 px-4 font-semibold text-right">Budget</th>
                  <th className="py-3 px-4 font-semibold text-right">Clicks / Conv.</th>
                  <th className="py-3 px-4 font-semibold text-right">Attributed Sales</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {campaigns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-[#64748B]">
                      No campaigns created yet.
                    </td>
                  </tr>
                ) : (
                  campaigns.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">{c.name}</td>
                      <td className="py-3 px-4 text-[#475569]">{c.channel}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        ৳{c.budgetBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#475569]">
                        {c.clicks} / {c.conversions}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0D9488]">
                        ৳{c.attributedRevenueBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleToggleCampaign(c)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                            c.status === 'ACTIVE'
                              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                              : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                          }`}
                        >
                          {c.status}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleDeleteCampaign(c.id)}
                          className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 3: Social Publishing */}
      {subTab === 'social' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreateSocialPost}
            className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Compose Social / WhatsApp Post</span>
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Channel</label>
              <select
                value={socialChannel}
                onChange={(e) =>
                  setSocialChannel(e.target.value as 'FACEBOOK' | 'INSTAGRAM' | 'WHATSAPP')
                }
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="FACEBOOK">Facebook Page</option>
                <option value="INSTAGRAM">Instagram Feed</option>
                <option value="WHATSAPP">WhatsApp Broadcast</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Caption</label>
              <textarea
                rows={4}
                required
                value={socialCaption}
                onChange={(e) => setSocialCaption(e.target.value)}
                placeholder="Write Bengali or English announcement..."
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Target Link</label>
              <input
                type="text"
                value={socialLink}
                onChange={(e) => setSocialLink(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'social-create'}
              className="w-full h-9 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
            >
              Publish Social Post
            </button>
          </form>

          <section className="lg:col-span-2 bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Published Social Queue</h2>
            {socialPosts.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6">No social updates logged yet.</p>
            ) : (
              socialPosts.map((sp) => (
                <div
                  key={sp.id}
                  className="p-3.5 border border-[#E6EAF2] rounded flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#2563EB]">
                      {sp.channel} · {sp.status}
                    </span>
                    <p className="text-[#0F172A] mt-1">{sp.caption}</p>
                    <p className="text-[11px] text-[#64748B] font-mono-tabular mt-1">{sp.linkUrl}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === sp.id}
                    onClick={() => void handleDeleteSocialPost(sp.id)}
                    className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Newsletter Subscribers & Broadcasts */}
      {subTab === 'newsletter' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleSendNewsletter}
            className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Compose Newsletter Broadcast</span>
            </h2>
            <input
              type="text"
              required
              value={nlSubject}
              onChange={(e) => setNlSubject(e.target.value)}
              placeholder="Email Subject (e.g. Boishakhi Book & Honey Fair — BAHARI100)"
              className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
            />
            <input
              type="text"
              value={nlPreview}
              onChange={(e) => setNlPreview(e.target.value)}
              placeholder="Preview snippet..."
              className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
            />
            <textarea
              rows={5}
              required
              value={nlBody}
              onChange={(e) => setNlBody(e.target.value)}
              placeholder="Write campaign message..."
              className="w-full p-3 border border-[#CBD5E1] rounded text-xs"
            />
            <button
              type="submit"
              disabled={busyId === 'nl-send'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send to {subscribers.length} Subscribers</span>
            </button>

            {newsletterCampaigns.length > 0 && (
              <div className="pt-4 border-t border-[#E6EAF2] space-y-2">
                <p className="text-xs font-semibold text-[#0F172A]">Past Broadcasts</p>
                {newsletterCampaigns.map((nc) => (
                  <div key={nc.id} className="p-2.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs">
                    <p className="font-semibold text-[#0F172A]">{nc.subject}</p>
                    <p className="text-[11px] text-[#64748B] font-mono-tabular">
                      {nc.status} · {nc.recipientCount} recipients
                    </p>
                  </div>
                ))}
              </div>
            )}
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center justify-between text-xs font-semibold text-[#0F172A]">
              <span>Subscriber List ({subscribers.length})</span>
              <Plus className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Email</th>
                  <th className="py-2.5 px-4 font-semibold">Source</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {subscribers.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 px-4 text-center text-[#64748B]">
                      No subscribers yet. Visitors can subscribe from the storefront footer.
                    </td>
                  </tr>
                ) : (
                  subscribers.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-mono-tabular text-[#0F172A]">{sub.email}</td>
                      <td className="py-2.5 px-4 text-[#64748B]">{sub.source}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={busyId === sub.id}
                          onClick={() => void handleDeleteSubscriber(sub.id)}
                          className="p-1 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
