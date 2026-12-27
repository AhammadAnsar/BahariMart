import { useEffect, useState } from 'react';
import {
  Code2,
  Key,
  Layers,
  Plus,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';
import type { AdminOverviewPayload, CustomCodeConfig } from '../../types/commerce';
import { createDefaultCustomCode } from '../../shared/contentAndSystem';
import { api } from '../../lib/api';

interface AdminIntegrationsViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onStudioPublished?: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type IntegrationsTab = 'extensions' | 'webhooks' | 'custom-code' | 'licenses';

export function AdminIntegrationsView({
  overview,
  onRefresh,
  onStudioPublished,
  onNotice,
  onError,
}: AdminIntegrationsViewProps) {
  const [subTab, setSubTab] = useState<IntegrationsTab>('extensions');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Outbound Webhook form
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [newSigningSecret, setNewSigningSecret] = useState<string | null>(null);

  // Custom Code
  const [customCode, setCustomCode] = useState<CustomCodeConfig>(
    () => overview.customCode ?? createDefaultCustomCode()
  );

  // License Keys
  const [licProductId, setLicProductId] = useState('');
  const [licPhone, setLicPhone] = useState('');
  const [licEmail, setLicEmail] = useState('');
  const [licOrderNum, setLicOrderNum] = useState('');

  useEffect(() => {
    if (overview.customCode) {
      setCustomCode(overview.customCode);
    }
  }, [overview.customCode]);

  const extensions = overview.extensions ?? [];
  const webhooks = overview.webhooks ?? [];
  const licenseKeys = overview.licenseKeys ?? [];
  const digitalProducts = overview.products.filter(
    (p) => p.productType === 'digital' || p.productType === 'book'
  );

  const handleToggleExtension = async (id: string, enabled: boolean) => {
    setBusyId(id);
    try {
      await api.updateExtension(id, enabled);
      onNotice(`Extension ${enabled ? 'enabled' : 'disabled'}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update extension');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) return;
    setBusyId('wh-create');
    try {
      const res = await api.createWebhook({
        name: whName.trim(),
        url: whUrl.trim(),
        events: ['order.created', 'order.status_updated', 'courier.dispatched'],
      });
      setNewSigningSecret(res.signingSecretOnce);
      setWhName('');
      setWhUrl('');
      onNotice('Created outbound webhook endpoint. Copy your one-time HMAC signing secret below.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create webhook');
    } finally {
      setBusyId(null);
    }
  };

  const handleTestWebhook = async (id: string) => {
    setBusyId(id);
    try {
      const res = await api.testWebhook(id);
      if (res.ok) {
        onNotice(`Webhook ping delivered (${res.statusText}).`);
      } else {
        onError(`Webhook ping failed: ${res.statusText}`);
      }
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Webhook test failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCustomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('code-save');
    try {
      await api.saveCustomCode(customCode);
      onNotice('Saved sanitized custom CSS & storefront injection notes.');
      await onRefresh();
      onStudioPublished?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save custom code');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueLicenseKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('lic-create');
    try {
      const res = await api.createLicenseKey({
        productId: licProductId || undefined,
        customerPhone: licPhone.trim() || undefined,
        customerEmail: licEmail.trim() || undefined,
        orderNumber: licOrderNum.trim() || undefined,
        maxActivations: 3,
      });
      setLicPhone('');
      setLicEmail('');
      setLicOrderNum('');
      onNotice(`Issued digital license key ${res.licenseKey.keyCode}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to issue license key');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Integrations &amp; Developer Hub</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Extension manager, outbound signed webhooks, safe custom CSS manager, and digital license key vault.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Integrations tabs"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
        >
          {(
            [
              { id: 'extensions', label: `Extensions (${extensions.length})` },
              { id: 'webhooks', label: `Webhooks & APIs (${webhooks.length})` },
              { id: 'custom-code', label: 'Custom Code' },
              { id: 'licenses', label: `License Keys (${licenseKeys.length})` },
            ] as Array<{ id: IntegrationsTab; label: string }>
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
      </div>

      {/* TAB 1: Extension Manager */}
      {subTab === 'extensions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {extensions.map((ext) => (
            <section
              key={ext.id}
              className="bg-white border border-[#E6EAF2] rounded-md p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                      <span>{ext.name}</span>
                    </h2>
                    <p className="text-[11px] font-mono-tabular text-[#64748B] mt-0.5">
                      v{ext.version} · {ext.category}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === ext.id}
                    onClick={() => void handleToggleExtension(ext.id, !ext.enabled)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                      ext.enabled
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                    }`}
                  >
                    {ext.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">{ext.description}</p>
              </div>
              <p className="text-[11px] font-mono-tabular text-[#64748B] pt-3 border-t border-[#F1F5F9]">
                {ext.configSummary}
              </p>
            </section>
          ))}
        </div>
      )}

      {/* TAB 2: Outbound Webhooks */}
      {subTab === 'webhooks' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateWebhook}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Webhook Name
              </label>
              <input
                type="text"
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="ERP / Accounting Sync"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Endpoint URL (HTTPS)
              </label>
              <input
                type="url"
                required
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://hooks.example.com/baharimart"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'wh-create'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Webhook className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Register Webhook</span>
            </button>
          </form>

          {newSigningSecret && (
            <div className="p-3.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-md text-xs text-[#1E3A8A]">
              <p className="font-semibold">One-Time Signing Secret (save now):</p>
              <p className="font-mono-tabular mt-1 select-all">{newSigningSecret}</p>
            </div>
          )}

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Endpoint</th>
                  <th className="py-3 px-4 font-semibold">URL</th>
                  <th className="py-3 px-4 font-semibold">Secret Preview</th>
                  <th className="py-3 px-4 font-semibold">Last Ping</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {webhooks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-[#64748B]">
                      No outbound webhooks registered yet.
                    </td>
                  </tr>
                ) : (
                  webhooks.map((wh) => (
                    <tr key={wh.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">{wh.name}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#475569]">{wh.url}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#64748B]">{wh.secretPreview}</td>
                      <td className="py-3 px-4 text-[#475569]">
                        {wh.lastDeliveryStatus || 'Never tested'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={busyId === wh.id}
                          onClick={() => void handleTestWebhook(wh.id)}
                          className="px-2.5 py-1 bg-white border border-[#E6EAF2] rounded text-xs font-medium text-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                          <span>Test Ping</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === wh.id}
                          onClick={() => void api.deleteWebhook(wh.id).then(onRefresh)}
                          className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer align-middle"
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

      {/* TAB 3: Secure Custom Code Manager */}
      {subTab === 'custom-code' && (
        <form
          onSubmit={handleSaveCustomCode}
          className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Code2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Sanitized Storefront Custom CSS &amp; Notes</span>
            </h2>
            <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={customCode.enabled}
                onChange={(e) => setCustomCode({ ...customCode, enabled: e.target.checked })}
                className="accent-[#2563EB]"
              />
              <span>Enable Custom Code on Storefront</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">
              Storefront Custom CSS (script tags automatically stripped)
            </label>
            <textarea
              rows={6}
              value={customCode.headCss}
              onChange={(e) => setCustomCode({ ...customCode, headCss: e.target.value })}
              placeholder="/* e.g. .bm-promo-highlight { letter-spacing: 0.02em; } */"
              className="w-full p-3 border border-[#CBD5E1] rounded font-mono-tabular text-xs bg-[#F8FAFC]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Optional Custom Top Banner Override
              </label>
              <input
                type="text"
                value={customCode.storefrontBannerText}
                onChange={(e) =>
                  setCustomCode({ ...customCode, storefrontBannerText: e.target.value })
                }
                placeholder="Leave blank to use Studio header banner"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Optional Footer Trust Note
              </label>
              <input
                type="text"
                value={customCode.footerNoteText}
                onChange={(e) => setCustomCode({ ...customCode, footerNoteText: e.target.value })}
                placeholder="Trade License / DBID reference"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busyId === 'code-save'}
            className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
          >
            Save Custom Code
          </button>
        </form>
      )}

      {/* TAB 4: Digital License Keys */}
      {subTab === 'licenses' && (
        <div className="space-y-4">
          <form
            onSubmit={handleIssueLicenseKey}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Digital Product
              </label>
              <select
                value={licProductId}
                onChange={(e) => setLicProductId(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="">General Digital License</option>
                {digitalProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titleEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Customer Phone
              </label>
              <input
                type="text"
                value={licPhone}
                onChange={(e) => setLicPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                value={licEmail}
                onChange={(e) => setLicEmail(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Order # (Optional)
              </label>
              <input
                type="text"
                value={licOrderNum}
                onChange={(e) => setLicOrderNum(e.target.value)}
                placeholder="BM-..."
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'lic-create'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Issue License Key</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">License Key</th>
                  <th className="py-3 px-4 font-semibold">Product</th>
                  <th className="py-3 px-4 font-semibold">Customer / Order</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {licenseKeys.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-[#64748B]">
                      No license keys issued yet. Digital orders auto-issue keys or issue manually above.
                    </td>
                  </tr>
                ) : (
                  licenseKeys.map((lk) => (
                    <tr key={lk.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Key className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
                        <span>{lk.keyCode}</span>
                      </td>
                      <td className="py-3 px-4 text-[#334155]">{lk.productTitle}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#64748B]">
                        {lk.customerPhone || lk.customerEmail || '—'} · {lk.orderNumber}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            lk.status === 'ACTIVE' ? 'text-[#10B981]' : 'text-[#DC2626]'
                          }`}
                        >
                          {lk.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void api
                              .updateLicenseKey(
                                lk.id,
                                lk.status === 'ACTIVE' ? 'REVOKED' : 'ACTIVE'
                              )
                              .then(onRefresh)
                          }
                          className="px-2.5 py-1 bg-white border border-[#E6EAF2] rounded text-xs font-medium text-[#334155] cursor-pointer"
                        >
                          {lk.status === 'ACTIVE' ? 'Revoke' : 'Reactivate'}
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
