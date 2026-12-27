import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  BANGLADESH_COURIER_PRESETS,
  buildCourierWebhookUrl,
  type CourierDispatchRecord,
  type CourierEnvironment,
  type CourierInvoiceSettings,
  type CourierProviderType,
  type CourierPublicView,
} from '../../shared/courierIntegrations';
import type { AdminOverviewPayload } from '../../types/commerce';

interface AdminCourierViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  embedded?: boolean;
}

function formatSignalTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Never';
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveDisplayOrigin(): string {
  if (typeof window === 'undefined') return 'https://baharimart.com';
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return 'https://baharimart.com';
  }
  return window.location.origin;
}

export function AdminCourierView({
  overview,
  onRefresh,
  onNotice,
  onError,
  embedded = false,
}: AdminCourierViewProps) {
  const couriers = overview.couriers || [];
  const dispatches = overview.courierDispatches || [];

  const [selectedCourierId, setSelectedCourierId] = useState<string>(
    couriers[0]?.id || 'courier-steadfast'
  );

  // Selected courier editable state
  const activeCourier: CourierPublicView | undefined = useMemo(
    () => couriers.find((c) => c.id === selectedCourierId) || couriers[0],
    [couriers, selectedCourierId]
  );

  const activePreset = activeCourier
    ? BANGLADESH_COURIER_PRESETS[activeCourier.providerType]
    : BANGLADESH_COURIER_PRESETS.steadfast;

  const [enabled, setEnabled] = useState(false);
  const [environment, setEnvironment] = useState<CourierEnvironment>('production');
  const [sendCustomerNotes, setSendCustomerNotes] = useState(true);
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [secretKeyInput, setSecretKeyInput] = useState('');
  const [webhookTokenInput, setWebhookTokenInput] = useState('');
  const [revealedFreshToken, setRevealedFreshToken] = useState<string | null>(null);
  const [extraConfig, setExtraConfig] = useState<Record<string, string>>({});
  const [extraSecretsInput, setExtraSecretsInput] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [showWebhookToken, setShowWebhookToken] = useState(false);

  const [savingCourier, setSavingCourier] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedField, setCopiedField] = useState<'url' | 'token' | null>(null);

  // Invoice Print Settings state
  const [invoiceForm, setInvoiceForm] = useState<CourierInvoiceSettings>(
    overview.courierInvoiceSettings
  );
  const [invoiceFieldErrors, setInvoiceFieldErrors] = useState<Record<string, string>>({});
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [selectedLogoFileName, setSelectedLogoFileName] = useState<string>('');
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Quick Dispatch state
  const physicalOrders = useMemo(
    () =>
      overview.orders.filter(
        (o) => o.cartComposition !== 'DIGITAL_ONLY'
      ),
    [overview.orders]
  );
  const [dispatchOrderId, setDispatchOrderId] = useState<string>(physicalOrders[0]?.id || '');
  const [dispatchNote, setDispatchNote] = useState('');
  const [dispatching, setDispatching] = useState(false);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newCourierName, setNewCourierName] = useState('');
  const [newCourierType, setNewCourierType] = useState<CourierProviderType>('custom');
  const [newCourierUrl, setNewCourierUrl] = useState('');
  const [newCourierApiKey, setNewCourierApiKey] = useState('');
  const [newCourierSecretKey, setNewCourierSecretKey] = useState('');
  const [newCourierNotes, setNewCourierNotes] = useState(true);
  const [creatingCourier, setCreatingCourier] = useState(false);

  const [invoicePreviewDispatch, setInvoicePreviewDispatch] =
    useState<CourierDispatchRecord | null>(null);
  const [invoicePreviewOpen, setInvoicePreviewOpen] = useState(false);

  // Sync courier form when switching selected courier or after refresh
  useEffect(() => {
    if (!activeCourier) return;
    setSelectedCourierId(activeCourier.id);
    setEnabled(activeCourier.enabled);
    setEnvironment(activeCourier.environment);
    setSendCustomerNotes(activeCourier.sendCustomerNotes);
    setApiBaseUrl(activeCourier.apiBaseUrl);
    setApiKeyInput('');
    setSecretKeyInput('');
    setWebhookTokenInput('');
    setExtraConfig({ ...activeCourier.extraConfig });
    setExtraSecretsInput({});
    setFieldErrors({});
  }, [activeCourier?.id, activeCourier?.updatedAt]);

  // Clear one-time revealed token when switching couriers
  useEffect(() => {
    setRevealedFreshToken(null);
  }, [selectedCourierId]);

  useEffect(() => {
    setInvoiceForm(overview.courierInvoiceSettings);
  }, [overview.courierInvoiceSettings]);

  useEffect(() => {
    if (!dispatchOrderId && physicalOrders[0]) {
      setDispatchOrderId(physicalOrders[0].id);
    }
  }, [physicalOrders, dispatchOrderId]);

  const webhookCallbackUrl = useMemo(() => {
    if (!activeCourier) return 'https://baharimart.com/wp-json/stdf-api/v1/webhook';
    return buildCourierWebhookUrl(resolveDisplayOrigin(), activeCourier);
  }, [activeCourier]);

  const copyToClipboard = async (value: string, field: 'url' | 'token') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      onError('Clipboard copy failed. Please copy the field manually.');
    }
  };

  const handleSaveCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourier) return;

    const nextErrors: Record<string, string> = {};
    const willHaveApiKey = activeCourier.hasApiKey || apiKeyInput.trim().length > 0;
    const willHaveSecretKey = activeCourier.hasSecretKey || secretKeyInput.trim().length > 0;

    if (enabled) {
      if (activePreset.primaryKeyRequired && !willHaveApiKey) {
        nextErrors.apiKey = 'This field is required';
      }
      if (activePreset.secondaryKeyRequired && !willHaveSecretKey) {
        nextErrors.secretKey = 'This field is required';
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      onError(
        `Please enter required credentials before enabling ${activeCourier.name}.`
      );
      return;
    }

    setSavingCourier(true);
    setFieldErrors({});
    try {
      const payload: Parameters<typeof api.updateAdminCourier>[1] = {
        enabled,
        environment,
        sendCustomerNotes,
        apiBaseUrl: apiBaseUrl.trim() || undefined,
        extraConfig,
      };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();
      if (secretKeyInput.trim()) payload.secretKey = secretKeyInput.trim();
      if (webhookTokenInput.trim()) payload.webhookSecretToken = webhookTokenInput.trim();

      const nonEmptyExtraSecrets: Record<string, string> = {};
      for (const [k, v] of Object.entries(extraSecretsInput)) {
        if (v.trim()) nonEmptyExtraSecrets[k] = v.trim();
      }
      if (Object.keys(nonEmptyExtraSecrets).length > 0) {
        payload.extraSecrets = nonEmptyExtraSecrets;
      }

      await api.updateAdminCourier(activeCourier.id, payload);
      if (webhookTokenInput.trim()) {
        setRevealedFreshToken(webhookTokenInput.trim());
      }
      setApiKeyInput('');
      setSecretKeyInput('');
      setWebhookTokenInput('');
      setExtraSecretsInput({});
      await onRefresh();
      onNotice(`${activeCourier.name} settings saved.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save courier settings.');
    } finally {
      setSavingCourier(false);
    }
  };

  const handleTestConnection = async () => {
    if (!activeCourier) return;
    setTestingConnection(true);
    try {
      const res = await api.testCourierConnection(activeCourier.id);
      await onRefresh();
      onNotice(res.message);
    } catch (err) {
      await onRefresh();
      onError(err instanceof Error ? err.message : 'Courier connection test failed.');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleRotateWebhookToken = async () => {
    if (!activeCourier) return;
    setRotatingToken(true);
    try {
      const res = await api.rotateCourierWebhookToken(activeCourier.id);
      setRevealedFreshToken(res.generatedWebhookSecretToken);
      setWebhookTokenInput('');
      setShowWebhookToken(true);
      await onRefresh();
      onNotice(
        `Generated new Webhook Secret Token for ${activeCourier.name}. Copy and paste it into your dashboard.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to generate webhook token.');
    } finally {
      setRotatingToken(false);
    }
  };

  const handleDeleteCustomCourier = async () => {
    if (!activeCourier || activeCourier.isBuiltIn) return;
    try {
      await api.deleteAdminCourier(activeCourier.id);
      setSelectedCourierId(couriers[0]?.id || 'courier-steadfast');
      await onRefresh();
      onNotice(`Removed custom courier "${activeCourier.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete courier.');
    }
  };

  const handleCreateCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCourierName.trim().length < 2) {
      onError('Please enter a courier name.');
      return;
    }
    setCreatingCourier(true);
    try {
      const preset = BANGLADESH_COURIER_PRESETS[newCourierType];
      const res = await api.createAdminCourier({
        name: newCourierName.trim(),
        providerType: newCourierType,
        apiBaseUrl: newCourierUrl.trim() || preset.apiBaseUrl,
        apiKey: newCourierApiKey.trim() || undefined,
        secretKey: newCourierSecretKey.trim() || undefined,
        sendCustomerNotes: newCourierNotes,
      });
      setAddModalOpen(false);
      setNewCourierName('');
      setNewCourierType('custom');
      setNewCourierUrl('');
      setNewCourierApiKey('');
      setNewCourierSecretKey('');
      setNewCourierNotes(true);
      await onRefresh();
      setSelectedCourierId(res.courier.id);
      setRevealedFreshToken(res.generatedWebhookSecretToken);
      setShowWebhookToken(true);
      onNotice(`Added courier "${res.courier.name}". Enter credentials and save to activate.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add courier.');
    } finally {
      setCreatingCourier(false);
    }
  };

  const handleSaveInvoiceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (invoiceForm.businessName.trim().length < 2) {
      errs.businessName = 'Please enter your business name.';
    }
    if (invoiceForm.businessAddress.trim().length < 5) {
      errs.businessAddress = 'Please enter your business address.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invoiceForm.businessEmail.trim())) {
      errs.businessEmail = 'Please enter your business email.';
    }
    if (invoiceForm.businessNumber.replace(/[^\d+]/g, '').length < 10) {
      errs.businessNumber = 'Please enter your business number.';
    }
    if (Object.keys(errs).length > 0) {
      setInvoiceFieldErrors(errs);
      return;
    }

    setSavingInvoice(true);
    setInvoiceFieldErrors({});
    try {
      await api.saveCourierInvoiceSettings({
        businessName: invoiceForm.businessName.trim(),
        businessAddress: invoiceForm.businessAddress.trim(),
        businessEmail: invoiceForm.businessEmail.trim(),
        businessNumber: invoiceForm.businessNumber.trim(),
        termsAndConditions: invoiceForm.termsAndConditions,
      });
      await onRefresh();
      onNotice('Invoice print profile updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save invoice print settings.');
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleLogoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onError('Please upload a PNG, JPG, or WebP logo image.');
      return;
    }
    if (file.size > 1024 * 1024) {
      onError('Business Logo must be smaller than 1 MB.');
      return;
    }

    setSelectedLogoFileName(file.name);
    setUploadingLogo(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        await api.uploadCourierInvoiceLogo({
          filename: file.name,
          dataBase64: result,
        });
        await onRefresh();
        onNotice(`Business Logo "${file.name}" uploaded.`);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Logo upload failed.');
      } finally {
        setUploadingLogo(false);
        if (logoInputRef.current) logoInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setUploadingLogo(false);
      onError('Could not read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      await api.deleteCourierInvoiceLogo();
      setSelectedLogoFileName('');
      await onRefresh();
      onNotice('Business Logo removed.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove logo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleDispatchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourier || !dispatchOrderId) return;
    setDispatching(true);
    try {
      const res = await api.dispatchOrderToCourier(activeCourier.id, {
        orderId: dispatchOrderId,
        note: dispatchNote.trim() || undefined,
      });
      setDispatchNote('');
      await onRefresh();
      onNotice(
        `Consignment ${res.dispatch.trackingCode} created via ${activeCourier.name} (${res.dispatch.mode === 'live' ? 'Live API' : 'Sandbox Preview'}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Courier dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  const openInvoicePreview = (dispatch: CourierDispatchRecord | null) => {
    setInvoicePreviewDispatch(dispatch);
    setInvoicePreviewOpen(true);
  };

  const effectiveTokenDisplay =
    revealedFreshToken || webhookTokenInput || activeCourier?.webhookSecretTokenMasked || '';

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* Top Bar Contract: Breadcrumb + Title on left, at most 2 action buttons on right */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {!embedded && <p className="text-[11px] font-medium text-[#64748B]">Sales / Courier</p>}
          <h1 className="text-xl font-semibold text-[#0F172A] mt-0.5">
            {embedded ? 'Courier API & Invoice Settings' : 'Courier Integrations'}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openInvoicePreview(dispatches[0] || null)}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            Print Invoice Preview
          </button>
          <button
            type="button"
            onClick={() => {
              setNewCourierType('custom');
              setNewCourierUrl('');
              setAddModalOpen(true);
            }}
            className="h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add New Courier
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Left Bangladesh Courier Selector + Right Configuration Workspace */}
      <div className="flex flex-col xl:flex-row gap-5 items-start">
        {/* Left Rail: Configured Bangladesh Couriers */}
        <aside className="w-full xl:w-[276px] shrink-0 xl:sticky xl:top-20 bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#0F172A] uppercase tracking-[0.04em]">
              Bangladesh Couriers
            </h2>
            <span className="font-mono-tabular text-[11px] text-[#64748B]">
              {couriers.filter((c) => c.enabled).length}/{couriers.length} active
            </span>
          </div>

          <ul className="divide-y divide-[#F1F5F9]" aria-label="Configured couriers">
            {couriers.map((c) => {
              const isSelected = activeCourier?.id === c.id;
              const preset = BANGLADESH_COURIER_PRESETS[c.providerType];
              const credsConfigured =
                c.hasApiKey && (!preset.secondaryKeyRequired || c.hasSecretKey);

              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedCourierId(c.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-start justify-between gap-2.5 ${
                      isSelected ? 'bg-[#EEF5FF]/80' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-[13px] font-semibold truncate ${
                          isSelected ? 'text-[#1D4ED8]' : 'text-[#0F172A]'
                        }`}
                      >
                        {c.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                        {preset.shortLabel} · {credsConfigured ? 'Credentials saved' : 'Credentials needed'}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 mt-0.5 ${
                        c.enabled ? 'text-[#16A34A]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {c.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="px-4 py-3 bg-[#FAFBFD] border-t border-[#E6EAF2]">
            <p className="text-[11px] text-[#64748B] leading-relaxed">
              API keys can be entered here or stored in{' '}
              <span className="font-medium text-[#334155]">Settings → Secrets</span>{' '}
              (e.g. <code className="font-mono text-[10px] text-[#0F172A]">STEADFAST_API_KEY</code>).
            </p>
          </div>
        </aside>

        {/* Right Primary Settings Stack */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Card 1: Active Courier Settings (SteadFast / Selected BD Courier) */}
          {activeCourier && (
            <form
              onSubmit={handleSaveCourier}
              className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#E6EAF2] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                    <h2 className="text-[15px] font-semibold text-[#0F172A] truncate">
                      {activeCourier.name} Settings
                    </h2>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">{activePreset.coverageLabel}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {!activeCourier.isBuiltIn && (
                    <button
                      type="button"
                      onClick={handleDeleteCustomCourier}
                      className="h-8 px-2.5 bg-white hover:bg-[#FEF2F2] border border-[#E6EAF2] hover:border-[#FECACA] text-[#64748B] hover:text-[#DC2626] rounded text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testingConnection}
                    className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#64748B] ${testingConnection ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {testingConnection ? 'Checking...' : 'Test Connection'}
                  </button>
                  <button
                    type="submit"
                    disabled={savingCourier}
                    className="h-8 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {savingCourier ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </div>

              {/* Real Last Connection Check Result (Only shown after a real check) */}
              {activeCourier.lastConnectionMessage && (
                <div
                  className={`px-5 py-2.5 border-b border-[#E6EAF2] text-xs flex items-center justify-between gap-3 ${
                    activeCourier.lastConnectionStatus === 'connected'
                      ? 'bg-[#F0FDF4] text-[#15803D]'
                      : 'bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  <span className="font-medium">{activeCourier.lastConnectionMessage}</span>
                  {activeCourier.lastConnectionCheckAt && (
                    <span className="font-mono-tabular text-[11px] opacity-80 shrink-0">
                      {formatSignalTimestamp(activeCourier.lastConnectionCheckAt)}
                    </span>
                  )}
                </div>
              )}

              {/* Settings Form Table Layout */}
              <div className="divide-y divide-[#F1F5F9]">
                {/* Row 1: Enable/Disable */}
                <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                  <label
                    htmlFor="courier-enable-toggle"
                    className="text-[13px] font-medium text-[#0F172A] md:pt-0.5"
                  >
                    Enable/Disable
                  </label>
                  <div>
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        id="courier-enable-toggle"
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => {
                          setEnabled(e.target.checked);
                          if (!e.target.checked) setFieldErrors({});
                        }}
                        className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                      />
                      <span className="text-[13px] text-[#334155]">
                        Enable {activeCourier.name} for order dispatch & tracking
                      </span>
                    </label>
                  </div>
                </div>

                {/* Row 2: Notes */}
                <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                  <label
                    htmlFor="courier-send-notes"
                    className="text-[13px] font-medium text-[#0F172A] md:pt-0.5"
                  >
                    Notes
                  </label>
                  <div>
                    <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        id="courier-send-notes"
                        type="checkbox"
                        checked={sendCustomerNotes}
                        onChange={(e) => setSendCustomerNotes(e.target.checked)}
                        className="h-4 w-4 mt-0.5 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                      />
                      <span className="text-[13px] text-[#334155]">
                        Please enable this checkbox for send customer notes
                      </span>
                    </label>
                  </div>
                </div>

                {/* Row 3: Primary Credential (API Key *) */}
                <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                  <label
                    htmlFor="courier-api-key"
                    className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                  >
                    {activePreset.primaryKeyLabel}{' '}
                    {activePreset.primaryKeyRequired && (
                      <span className="text-[#DC2626]" aria-hidden="true">
                        *
                      </span>
                    )}
                  </label>
                  <div className="max-w-xl">
                    {activeCourier.apiKeyEnvManaged ? (
                      <div className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[#334155] truncate">
                          {activeCourier.apiKeyMasked}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-medium shrink-0">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Secret ({activeCourier.apiKeyEnvVar})
                        </span>
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          id="courier-api-key"
                          type={showApiKey ? 'text' : 'password'}
                          value={apiKeyInput}
                          onChange={(e) => {
                            setApiKeyInput(e.target.value);
                            if (fieldErrors.apiKey) {
                              setFieldErrors((prev) => ({ ...prev, apiKey: '' }));
                            }
                          }}
                          autoComplete="off"
                          placeholder={
                            activeCourier.hasApiKey
                              ? `Saved (${activeCourier.apiKeyMasked}) — leave blank to keep`
                              : `Enter ${activeCourier.name} ${activePreset.primaryKeyLabel}`
                          }
                          className={`w-full h-9 pl-3 pr-9 bg-white border rounded-md text-[13px] font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] ${
                            fieldErrors.apiKey ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((v) => !v)}
                          aria-label={showApiKey ? 'Hide API Key' : 'Show API Key'}
                          className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                        >
                          {showApiKey ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    )}
                    <p
                      className={`text-[11px] mt-1.5 ${
                        fieldErrors.apiKey ? 'text-[#DC2626] font-medium' : 'text-[#64748B]'
                      }`}
                    >
                      {fieldErrors.apiKey ||
                        (activeCourier.hasApiKey
                          ? `Configured on server${activeCourier.apiKeyEnvVar ? ` · Supports ${activeCourier.apiKeyEnvVar}` : ''}`
                          : 'This field is required')}
                    </p>
                  </div>
                </div>

                {/* Row 4: Secondary Credential (Secret Key *) */}
                {activePreset.secondaryKeyLabel && (
                  <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                    <label
                      htmlFor="courier-secret-key"
                      className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                    >
                      {activePreset.secondaryKeyLabel}{' '}
                      {activePreset.secondaryKeyRequired && (
                        <span className="text-[#DC2626]" aria-hidden="true">
                          *
                        </span>
                      )}
                    </label>
                    <div className="max-w-xl">
                      {activeCourier.secretKeyEnvManaged ? (
                        <div className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-[#334155] truncate">
                            {activeCourier.secretKeyMasked}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#15803D] font-medium shrink-0">
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Secret ({activeCourier.secretKeyEnvVar})
                          </span>
                        </div>
                      ) : (
                        <div className="relative">
                          <input
                            id="courier-secret-key"
                            type={showSecretKey ? 'text' : 'password'}
                            value={secretKeyInput}
                            onChange={(e) => {
                              setSecretKeyInput(e.target.value);
                              if (fieldErrors.secretKey) {
                                setFieldErrors((prev) => ({ ...prev, secretKey: '' }));
                              }
                            }}
                            autoComplete="off"
                            placeholder={
                              activeCourier.hasSecretKey
                                ? `Saved (${activeCourier.secretKeyMasked}) — leave blank to keep`
                                : `Enter ${activeCourier.name} ${activePreset.secondaryKeyLabel}`
                            }
                            className={`w-full h-9 pl-3 pr-9 bg-white border rounded-md text-[13px] font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] ${
                              fieldErrors.secretKey ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecretKey((v) => !v)}
                            aria-label={showSecretKey ? 'Hide Secret Key' : 'Show Secret Key'}
                            className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                          >
                            {showSecretKey ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      )}
                      <p
                        className={`text-[11px] mt-1.5 ${
                          fieldErrors.secretKey ? 'text-[#DC2626] font-medium' : 'text-[#64748B]'
                        }`}
                      >
                        {fieldErrors.secretKey ||
                          (activeCourier.hasSecretKey
                            ? `Configured on server${activeCourier.secretKeyEnvVar ? ` · Supports ${activeCourier.secretKeyEnvVar}` : ''}`
                            : 'This field is required')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Provider-Specific Extra Fields (Pathao Store ID, RedX Pickup Store, Paperfly Username, etc.) */}
                {activePreset.extraFields.map((field) => {
                  const isSecret = Boolean(field.secret);
                  const secretStatus = activeCourier.extraSecretsStatus[field.key];
                  return (
                    <div
                      key={field.key}
                      className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start"
                    >
                      <label
                        htmlFor={`courier-extra-${field.key}`}
                        className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                      >
                        {field.label}{' '}
                        {field.required && (
                          <span className="text-[#DC2626]" aria-hidden="true">
                            *
                          </span>
                        )}
                      </label>
                      <div className="max-w-xl">
                        <input
                          id={`courier-extra-${field.key}`}
                          type={isSecret ? 'password' : 'text'}
                          value={
                            isSecret
                              ? extraSecretsInput[field.key] ?? ''
                              : extraConfig[field.key] ?? ''
                          }
                          onChange={(e) => {
                            if (isSecret) {
                              setExtraSecretsInput((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }));
                            } else {
                              setExtraConfig((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }));
                            }
                          }}
                          autoComplete="off"
                          placeholder={
                            isSecret && secretStatus?.configured
                              ? `Saved (${secretStatus.masked}) — leave blank to keep`
                              : field.placeholder
                          }
                          className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                        />
                        <p className="text-[11px] text-[#64748B] mt-1.5">{field.helperText}</p>
                      </div>
                    </div>
                  );
                })}

                {/* Custom Courier Endpoint Row (or Sandbox Toggle for Pathao/RedX/Paperfly/eCourier) */}
                {(activeCourier.providerType === 'custom' ||
                  activePreset.sandboxBaseUrl !== activePreset.apiBaseUrl) && (
                  <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                    <label
                      htmlFor="courier-api-base-url"
                      className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                    >
                      API Endpoint
                    </label>
                    <div className="max-w-xl space-y-2">
                      {activePreset.sandboxBaseUrl !== activePreset.apiBaseUrl && (
                        <div className="flex items-center gap-4 text-xs">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="courier-env"
                              checked={environment === 'production'}
                              onChange={() => {
                                setEnvironment('production');
                                setApiBaseUrl(activePreset.apiBaseUrl);
                              }}
                              className="text-[#2563EB]"
                            />
                            <span className="text-[#334155]">Production</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="courier-env"
                              checked={environment === 'sandbox'}
                              onChange={() => {
                                setEnvironment('sandbox');
                                setApiBaseUrl(activePreset.sandboxBaseUrl);
                              }}
                              className="text-[#2563EB]"
                            />
                            <span className="text-[#334155]">Sandbox</span>
                          </label>
                        </div>
                      )}
                      <input
                        id="courier-api-base-url"
                        type="url"
                        value={apiBaseUrl}
                        onChange={(e) => setApiBaseUrl(e.target.value)}
                        readOnly={activeCourier.providerType !== 'custom'}
                        className="w-full h-9 px-3 bg-[#FAFBFD] border border-[#CBD5E1] rounded-md text-xs font-mono text-[#334155] focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                  </div>
                )}

                {/* Row 5: Webhook Callback URL */}
                <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                  <label
                    htmlFor="courier-webhook-url"
                    className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                  >
                    Webhook Callback URL
                  </label>
                  <div className="max-w-xl space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        id="courier-webhook-url"
                        type="text"
                        readOnly
                        value={webhookCallbackUrl}
                        className="flex-1 min-w-0 h-9 px-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(webhookCallbackUrl, 'url')}
                        className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                      >
                        {copiedField === 'url' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          activeCourier.lastSignalReceivedAt ? 'bg-[#16A34A]' : 'bg-[#94A3B8]'
                        }`}
                      />
                      <span className="text-[#475569] font-mono-tabular">
                        Last signal received:{' '}
                        <strong className="font-semibold text-[#0F172A]">
                          {formatSignalTimestamp(activeCourier.lastSignalReceivedAt)}
                        </strong>
                        {activeCourier.lastSignalStatus
                          ? ` · ${activeCourier.lastSignalStatus}`
                          : ''}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#64748B]">
                      {activeCourier.providerType === 'steadfast'
                        ? 'Copy and paste this URL into your SteadFast Merchant Dashboard API Webhook section.'
                        : `Copy and paste this URL into your ${activeCourier.name} Merchant Dashboard Webhook section.`}
                    </p>
                  </div>
                </div>

                {/* Row 6: Webhook Secret Token */}
                <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                  <label
                    htmlFor="courier-webhook-token"
                    className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                  >
                    Webhook Secret Token
                  </label>
                  <div className="max-w-xl space-y-2">
                    {activeCourier.webhookTokenEnvManaged ? (
                      <div className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[#334155] truncate">
                          {activeCourier.webhookSecretTokenMasked}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-medium shrink-0">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Secret ({activeCourier.webhookTokenEnvVar})
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="relative flex-1 min-w-0">
                          <input
                            id="courier-webhook-token"
                            type={showWebhookToken ? 'text' : 'password'}
                            value={
                              webhookTokenInput ||
                              (revealedFreshToken ?? '')
                            }
                            onChange={(e) => {
                              setRevealedFreshToken(null);
                              setWebhookTokenInput(e.target.value);
                            }}
                            autoComplete="off"
                            placeholder={
                              activeCourier.hasWebhookSecretToken
                                ? `Saved (${activeCourier.webhookSecretTokenMasked}) — generate or paste to replace`
                                : 'Click Generate Token or paste a secret token'
                            }
                            className="w-full h-9 pl-3 pr-9 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowWebhookToken((v) => !v)}
                            aria-label={
                              showWebhookToken ? 'Hide Webhook Token' : 'Show Webhook Token'
                            }
                            className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                          >
                            {showWebhookToken ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {(revealedFreshToken || webhookTokenInput) && (
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(
                                  revealedFreshToken || webhookTokenInput,
                                  'token'
                                )
                              }
                              className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedField === 'token' ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                                  Copy
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleRotateWebhookToken}
                            disabled={rotatingToken}
                            className="h-9 px-3 bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-md text-xs font-medium text-[#1E3A5F] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                            {rotatingToken
                              ? 'Generating...'
                              : activeCourier.hasWebhookSecretToken
                                ? 'Regenerate'
                                : 'Generate Token'}
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-[#64748B]">
                      {activeCourier.providerType === 'steadfast'
                        ? 'Copy and paste this Token as the Authorization Token in your SteadFast Dashboard.'
                        : `Copy and paste this Token as the Authorization Token in your ${activeCourier.name} Dashboard.`}
                      {effectiveTokenDisplay && !revealedFreshToken && !webhookTokenInput && (
                        <span className="ml-1 text-[#475569]">
                          (Stored securely; click Regenerate to issue a copyable token.)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* Card 2: Invoice Print Settings ("Please use this fields for print your invoice") */}
          <form
            onSubmit={handleSaveInvoiceSettings}
            className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E6EAF2] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                  <h2 className="text-[15px] font-semibold text-[#0F172A]">
                    Please use this fields for print your invoice
                  </h2>
                </div>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Shared merchant header, contact details, logo, and terms rendered on printed courier labels & invoices.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingInvoice}
                className="h-8 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingInvoice ? 'Saving...' : 'Save Invoice Fields'}
              </button>
            </div>

            <div className="divide-y divide-[#F1F5F9]">
              {/* Business Name */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-business-name"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                >
                  Business Name
                </label>
                <div className="max-w-xl">
                  <input
                    id="invoice-business-name"
                    type="text"
                    value={invoiceForm.businessName}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({ ...prev, businessName: e.target.value }))
                    }
                    className={`w-full h-9 px-3 bg-white border rounded-md text-[13px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] ${
                      invoiceFieldErrors.businessName ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                    }`}
                  />
                  <p
                    className={`text-[11px] mt-1.5 ${
                      invoiceFieldErrors.businessName ? 'text-[#DC2626]' : 'text-[#64748B]'
                    }`}
                  >
                    {invoiceFieldErrors.businessName || 'Please enter your business name.'}
                  </p>
                </div>
              </div>

              {/* Business Address */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-business-address"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                >
                  Business Address
                </label>
                <div className="max-w-xl">
                  <input
                    id="invoice-business-address"
                    type="text"
                    value={invoiceForm.businessAddress}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({ ...prev, businessAddress: e.target.value }))
                    }
                    className={`w-full h-9 px-3 bg-white border rounded-md text-[13px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] ${
                      invoiceFieldErrors.businessAddress ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                    }`}
                  />
                  <p
                    className={`text-[11px] mt-1.5 ${
                      invoiceFieldErrors.businessAddress ? 'text-[#DC2626]' : 'text-[#64748B]'
                    }`}
                  >
                    {invoiceFieldErrors.businessAddress || 'Please enter your business address.'}
                  </p>
                </div>
              </div>

              {/* Business Email */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-business-email"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                >
                  Business Email
                </label>
                <div className="max-w-xl">
                  <input
                    id="invoice-business-email"
                    type="email"
                    value={invoiceForm.businessEmail}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({ ...prev, businessEmail: e.target.value }))
                    }
                    className={`w-full h-9 px-3 bg-white border rounded-md text-[13px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] ${
                      invoiceFieldErrors.businessEmail ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                    }`}
                  />
                  <p
                    className={`text-[11px] mt-1.5 ${
                      invoiceFieldErrors.businessEmail ? 'text-[#DC2626]' : 'text-[#64748B]'
                    }`}
                  >
                    {invoiceFieldErrors.businessEmail || 'Please enter your business email.'}
                  </p>
                </div>
              </div>

              {/* Business Number */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-business-number"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                >
                  Business Number
                </label>
                <div className="max-w-xl">
                  <input
                    id="invoice-business-number"
                    type="tel"
                    value={invoiceForm.businessNumber}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({ ...prev, businessNumber: e.target.value }))
                    }
                    className={`w-full h-9 px-3 bg-white border rounded-md text-[13px] font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#2563EB] ${
                      invoiceFieldErrors.businessNumber ? 'border-[#DC2626]' : 'border-[#CBD5E1]'
                    }`}
                  />
                  <p
                    className={`text-[11px] mt-1.5 ${
                      invoiceFieldErrors.businessNumber ? 'text-[#DC2626]' : 'text-[#64748B]'
                    }`}
                  >
                    {invoiceFieldErrors.businessNumber || 'Please enter your business number.'}
                  </p>
                </div>
              </div>

              {/* Terms & Conditions */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-terms"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-2"
                >
                  Terms & Conditions
                </label>
                <div className="max-w-xl">
                  <textarea
                    id="invoice-terms"
                    rows={3}
                    value={invoiceForm.termsAndConditions}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        termsAndConditions: e.target.value,
                      }))
                    }
                    placeholder="Enter delivery, return, or COD inspection terms printed at the footer of the invoice..."
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {/* Business Logo */}
              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-2 md:gap-6 items-start">
                <label
                  htmlFor="invoice-business-logo"
                  className="text-[13px] font-medium text-[#0F172A] md:pt-1"
                >
                  Business Logo
                </label>
                <div className="max-w-xl space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={logoInputRef}
                      id="invoice-business-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoFileSelected}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      disabled={uploadingLogo}
                      className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                      {uploadingLogo ? 'Uploading...' : 'Choose File'}
                    </button>
                    <span className="text-xs text-[#64748B]">
                      {invoiceForm.businessLogoName || selectedLogoFileName || 'No file chosen'}
                    </span>
                    {invoiceForm.businessLogoUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        disabled={uploadingLogo}
                        className="text-xs font-medium text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {/* Uploaded Image Preview Box */}
                  <div className="inline-flex flex-col gap-1.5">
                    <div className="w-36 h-20 rounded-md border border-[#E6EAF2] bg-[#FAFBFD] flex items-center justify-center overflow-hidden p-2">
                      {invoiceForm.businessLogoUrl ? (
                        <img
                          src={invoiceForm.businessLogoUrl}
                          alt="Uploaded business invoice logo"
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-[#94A3B8]">Uploaded Image</span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      PNG, JPG, or WebP · Max 1 MB
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </form>

          {/* Card 3: Quick Consignment Dispatch & Recent Dispatches Table */}
          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E6EAF2] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-[#0F172A]">
                  Courier Consignments & Quick Dispatch
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Book physical orders to {activeCourier?.name || 'your active courier'} and print ready-to-stick courier invoices.
                </p>
              </div>

              {physicalOrders.length > 0 && activeCourier && (
                <form
                  onSubmit={handleDispatchOrder}
                  className="flex flex-wrap items-center gap-2"
                >
                  <select
                    aria-label="Select order to dispatch"
                    value={dispatchOrderId}
                    onChange={(e) => setDispatchOrderId(e.target.value)}
                    className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  >
                    {physicalOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} · {o.customerName} (৳{o.totalPayableBdt.toLocaleString()})
                      </option>
                    ))}
                  </select>
                  {sendCustomerNotes && (
                    <input
                      type="text"
                      value={dispatchNote}
                      onChange={(e) => setDispatchNote(e.target.value)}
                      placeholder="Optional courier note..."
                      className="h-8 px-2.5 w-44 bg-white border border-[#CBD5E1] rounded text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={dispatching}
                    className="h-8 px-3 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3 h-3" aria-hidden="true" />
                    {dispatching ? 'Booking...' : `Book via ${activePreset.shortLabel}`}
                  </button>
                </form>
              )}
            </div>

            {dispatches.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-xs font-medium text-[#334155]">No courier consignments booked yet</p>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Select an order above and click Book to generate a consignment tracking code and printable shipping invoice.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[740px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                    <tr>
                      <th className="py-2.5 px-5 font-semibold">Order / Tracking</th>
                      <th className="py-2.5 px-4 font-semibold">Courier</th>
                      <th className="py-2.5 px-4 font-semibold">Recipient</th>
                      <th className="py-2.5 px-4 font-semibold text-right">COD Amount</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-5 font-semibold text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {dispatches.slice(0, 15).map((d) => (
                      <tr key={d.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-5">
                          <p className="font-semibold text-[#0F172A] font-mono-tabular">
                            {d.orderNumber}
                          </p>
                          <p className="text-[11px] text-[#64748B] font-mono-tabular">
                            {d.trackingCode}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#0F172A]">{d.courierName}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {d.mode === 'live' ? 'Live API' : 'Sandbox Preview'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#0F172A]">{d.recipientName}</p>
                          <p className="text-[11px] text-[#64748B] font-mono-tabular">
                            {d.recipientPhone}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          ৳{d.codAmountBdt.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-[#334155] capitalize">
                            {d.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => openInvoicePreview(d)}
                            className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded text-[11px] font-medium text-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" aria-hidden="true" />
                            Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modal 1: Add New Courier */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-courier-modal-title"
          className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E6EAF2] rounded-md shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E6EAF2] flex items-center justify-between">
              <h2 id="add-courier-modal-title" className="text-sm font-semibold text-[#0F172A]">
                Add New Courier Provider
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateCourier} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="new-courier-type"
                  className="block text-xs font-medium text-[#334155] mb-1"
                >
                  Provider Adapter
                </label>
                <select
                  id="new-courier-type"
                  value={newCourierType}
                  onChange={(e) => {
                    const nextType = e.target.value as CourierProviderType;
                    setNewCourierType(nextType);
                    const preset = BANGLADESH_COURIER_PRESETS[nextType];
                    setNewCourierUrl(preset.apiBaseUrl);
                    if (!newCourierName.trim() && nextType !== 'custom') {
                      setNewCourierName(`${preset.defaultName} (Branch 2)`);
                    }
                  }}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="custom">Custom REST Courier API (Bangladesh / Regional)</option>
                  <option value="steadfast">SteadFast Courier (Additional Merchant Account)</option>
                  <option value="pathao">Pathao Courier (Additional Store)</option>
                  <option value="redx">RedX Logistics</option>
                  <option value="paperfly">Paperfly Courier</option>
                  <option value="ecourier">eCourier</option>
                  <option value="sundarban">Sundarban Courier Service</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-courier-name"
                  className="block text-xs font-medium text-[#334155] mb-1"
                >
                  Courier Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="new-courier-name"
                  type="text"
                  required
                  value={newCourierName}
                  onChange={(e) => setNewCourierName(e.target.value)}
                  placeholder="e.g. SA Paribahan, CarryBee, SteadFast Cumilla Hub"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-courier-url"
                  className="block text-xs font-medium text-[#334155] mb-1"
                >
                  API Base URL (HTTPS) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="new-courier-url"
                  type="url"
                  required
                  value={newCourierUrl}
                  onChange={(e) => setNewCourierUrl(e.target.value)}
                  placeholder="https://api.courier-example.com.bd/v1"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-courier-api-key"
                    className="block text-xs font-medium text-[#334155] mb-1"
                  >
                    API Key (Optional now)
                  </label>
                  <input
                    id="new-courier-api-key"
                    type="password"
                    value={newCourierApiKey}
                    onChange={(e) => setNewCourierApiKey(e.target.value)}
                    placeholder="Configure now or later"
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-courier-secret-key"
                    className="block text-xs font-medium text-[#334155] mb-1"
                  >
                    Secret Key (Optional now)
                  </label>
                  <input
                    id="new-courier-secret-key"
                    type="password"
                    value={newCourierSecretKey}
                    onChange={(e) => setNewCourierSecretKey(e.target.value)}
                    placeholder="Configure now or later"
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCourierNotes}
                  onChange={(e) => setNewCourierNotes(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
                />
                Send customer delivery notes with consignments
              </label>

              <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs font-medium text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCourier}
                  className="h-8 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {creatingCourier ? 'Adding...' : 'Add Courier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Printable Courier Shipping Invoice */}
      {invoicePreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="invoice-preview-title"
          className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-[#E6EAF2] rounded-md shadow-xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between print:hidden">
              <h2 id="invoice-preview-title" className="text-sm font-semibold text-[#0F172A]">
                Courier Shipping Invoice Preview
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setInvoicePreviewOpen(false)}
                  aria-label="Close invoice preview"
                  className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 text-[#0F172A]">
              {/* Merchant Header */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-start gap-3.5">
                  {invoiceForm.businessLogoUrl && (
                    <img
                      src={invoiceForm.businessLogoUrl}
                      alt={invoiceForm.businessName}
                      className="w-16 h-16 object-contain border border-[#E2E8F0] rounded p-1 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="text-lg font-bold tracking-tight">
                      {invoiceForm.businessName || 'BahariMart'}
                    </h3>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {invoiceForm.businessAddress}
                    </p>
                    <p className="text-xs text-[#475569] font-mono-tabular">
                      Phone: {invoiceForm.businessNumber} · {invoiceForm.businessEmail}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
                    {invoicePreviewDispatch?.courierName || activeCourier?.name || 'SteadFast Courier'}
                  </p>
                  <p className="text-sm font-bold font-mono-tabular mt-0.5">
                    {invoicePreviewDispatch?.trackingCode ||
                      `${(activeCourier?.slug || 'stf').slice(0, 3).toUpperCase()}-SAMPLE-90421`}
                  </p>
                  <p className="text-[11px] text-[#64748B] font-mono-tabular">
                    Order: {invoicePreviewDispatch?.orderNumber || physicalOrders[0]?.orderNumber || 'BM-2026-1001'}
                  </p>
                </div>
              </div>

              {/* Recipient & COD Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="border border-[#E2E8F0] rounded p-3.5 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Deliver To
                  </p>
                  <p className="font-semibold text-sm">
                    {invoicePreviewDispatch?.recipientName ||
                      physicalOrders[0]?.customerName ||
                      'Sample Customer'}
                  </p>
                  <p className="font-mono-tabular text-[#334155]">
                    {invoicePreviewDispatch?.recipientPhone ||
                      physicalOrders[0]?.phone ||
                      '01711000000'}
                  </p>
                  <p className="text-[#475569]">
                    {invoicePreviewDispatch?.recipientAddress ||
                      (physicalOrders[0]
                        ? `${physicalOrders[0].address}, ${physicalOrders[0].division}`
                        : 'House 12, Road 4, Dhanmondi, Dhaka')}
                  </p>
                </div>

                <div className="border border-[#E2E8F0] rounded p-3.5 flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Cash on Delivery (COD)
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular mt-1">
                      ৳
                      {(
                        invoicePreviewDispatch?.codAmountBdt ??
                        physicalOrders[0]?.totalPayableBdt ??
                        1250
                      ).toLocaleString()}
                    </p>
                  </div>
                  {(invoicePreviewDispatch?.note || sendCustomerNotes) && (
                    <p className="text-[11px] text-[#475569] mt-2 pt-2 border-t border-[#F1F5F9]">
                      Note:{' '}
                      {invoicePreviewDispatch?.note ||
                        'Call recipient 15 minutes prior to delivery.'}
                    </p>
                  )}
                </div>
              </div>

              {/* Terms & Conditions Footer */}
              {invoiceForm.termsAndConditions.trim() && (
                <div className="pt-3 border-t border-[#E2E8F0]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Terms & Conditions
                  </p>
                  <p className="text-[11px] text-[#475569] mt-1 leading-relaxed whitespace-pre-line">
                    {invoiceForm.termsAndConditions}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
