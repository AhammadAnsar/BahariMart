import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import {
  DEFAULT_FRAUD_RULES,
  normalizeFraudRules,
  parsePhoneBatchInput,
  type FraudRuleConfig,
  type PhoneRiskReport,
  type RiskDecision,
} from '../../shared/fraudRisk';
import { api } from '../../lib/api';

interface AdminFraudCheckViewProps {
  overview: AdminOverviewPayload;
  initialPhone?: string;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

const DECISION_META: Record<
  RiskDecision,
  { label: string; badgeClass: string; desc: string }
> = {
  allow: {
    label: 'Allow COD',
    badgeClass: 'bg-[#E9F9F1] text-[#0B7A52] border border-[#BDEFD6]',
    desc: 'Standard Cash on Delivery & online checkout permitted.',
  },
  confirm_call: {
    label: 'Confirm Call',
    badgeClass: 'bg-[#FFF4EB] text-[#9A4A00] border border-[#FDD6B5]',
    desc: 'Place a quick confirmation call before courier dispatch.',
  },
  otp: {
    label: 'OTP Verify',
    badgeClass: 'bg-[#EEF1FF] text-[#2D49CE] border border-[#C9D3FC]',
    desc: 'Require phone verification prior to dispatch.',
  },
  advance_delivery: {
    label: 'Advance / Block COD',
    badgeClass: 'bg-[#FDECEC] text-[#C42B31] border border-[#F9C6C8]',
    desc: 'COD restricted — collect delivery fee or online prepayment.',
  },
  manual_review: {
    label: 'Manual Review',
    badgeClass: 'bg-[#FDECEC] text-[#C42B31] border border-[#F9C6C8]',
    desc: 'High risk or blocklisted — hold for senior operator review.',
  },
};

function SuccessRateRing({ ratePct, score }: { ratePct: number | null; score: number }) {
  const effectivePct = ratePct !== null ? ratePct : Math.max(0, 100 - score);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.max(0, Math.min(100, effectivePct)) / 100) * circumference;

  const strokeColor =
    effectivePct >= 80 ? '#34BF87' : effectivePct >= 55 ? '#F2852A' : '#E5484D';

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 92 92" aria-hidden="true">
        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          stroke="#E3E6EE"
          strokeWidth="8"
        />
        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[19px] font-bold text-[#02061D] font-mono-tabular leading-none">
          {ratePct !== null ? `${ratePct}%` : `${Math.max(0, 100 - score)}%`}
        </span>
        <span className="text-[10px] font-medium text-[#636B7D] mt-0.5">
          {ratePct !== null ? 'Delivery' : 'Trust'}
        </span>
      </div>
    </div>
  );
}

export function AdminFraudCheckView({
  overview,
  initialPhone,
  onRefresh,
  onNotice,
  onError,
}: AdminFraudCheckViewProps) {
  const [subTab, setSubTab] = useState<'lookup' | 'rules' | 'lists'>('lookup');
  const [phoneInput, setPhoneInput] = useState(initialPhone || '');
  const [subtotalInput, setSubtotalInput] = useState('1500');
  const [checking, setChecking] = useState(false);
  const [reports, setReports] = useState<PhoneRiskReport[]>([]);
  const [busyPhone, setBusyPhone] = useState<string | null>(null);

  // Quick manual add forms in Trusted & Blocklist tab
  const [newBlockPhone, setNewBlockPhone] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('Repeated fake COD returns');
  const [newTrustPhone, setNewTrustPhone] = useState('');
  const [newTrustNote, setNewTrustNote] = useState('Verified VIP repeat customer');
  const [savingList, setSavingList] = useState(false);

  // Rules editor state
  const [rulesDraft, setRulesDraft] = useState<FraudRuleConfig>(() =>
    normalizeFraudRules(overview.fraudRules ?? DEFAULT_FRAUD_RULES)
  );
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setRulesDraft(normalizeFraudRules(overview.fraudRules ?? DEFAULT_FRAUD_RULES));
  }, [overview.fraudRules]);

  const runCheck = async (rawInput: string) => {
    const phones = parsePhoneBatchInput(rawInput);
    if (phones.length === 0) {
      onError('Enter at least one valid Bangladesh mobile number (e.g. 01711223344).');
      return;
    }
    setChecking(true);
    try {
      const subtotalNum = Number(subtotalInput) || 0;
      const res = await api.checkAdminFraud(
        phones.length === 1
          ? { phone: phones[0], subtotalBdt: subtotalNum }
          : { phones, subtotalBdt: subtotalNum }
      );
      setReports(res.results);
      setSubTab('lookup');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to evaluate fraud risk.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (initialPhone && initialPhone.trim()) {
      setPhoneInput(initialPhone);
      setSubTab('lookup');
      void runCheck(initialPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhone]);

  const blocklist = overview.fraudBlocklist ?? [];
  const trustedPhones = overview.fraudTrustedPhones ?? [];

  const recentCustomerPhones = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ phone: string; name: string }> = [];
    for (const o of overview.orders) {
      if (o.phone && !seen.has(o.phone)) {
        seen.add(o.phone);
        list.push({ phone: o.phone, name: o.customerName });
        if (list.length >= 6) break;
      }
    }
    return list;
  }, [overview.orders]);

  const handleTrustPhone = async (phone: string, note = 'Marked trusted from Fraud Check') => {
    setBusyPhone(phone);
    try {
      await api.trustAdminPhone(phone, note);
      onNotice(`Marked ${phone} as Trusted. COD is now always permitted.`);
      await onRefresh();
      if (reports.some((r) => r.phone === phone)) {
        await runCheck(reports.map((r) => r.phone).join(', '));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to trust phone number.');
    } finally {
      setBusyPhone(null);
    }
  };

  const handleUntrustPhone = async (phone: string) => {
    setBusyPhone(phone);
    try {
      await api.untrustAdminPhone(phone);
      onNotice(`Removed ${phone} from Trusted phones.`);
      await onRefresh();
      if (reports.some((r) => r.phone === phone)) {
        await runCheck(reports.map((r) => r.phone).join(', '));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove trusted phone.');
    } finally {
      setBusyPhone(null);
    }
  };

  const handleBlockPhone = async (phone: string, reason = 'Blocked by admin fraud desk') => {
    setBusyPhone(phone);
    try {
      await api.blockAdminPhone(phone, reason);
      onNotice(`Added ${phone} to Fraud Blocklist. COD is now blocked.`);
      await onRefresh();
      if (reports.some((r) => r.phone === phone)) {
        await runCheck(reports.map((r) => r.phone).join(', '));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to block phone number.');
    } finally {
      setBusyPhone(null);
    }
  };

  const handleUnblockPhone = async (phone: string) => {
    setBusyPhone(phone);
    try {
      await api.unblockAdminPhone(phone);
      onNotice(`Removed ${phone} from Fraud Blocklist.`);
      await onRefresh();
      if (reports.some((r) => r.phone === phone)) {
        await runCheck(reports.map((r) => r.phone).join(', '));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to unblock phone number.');
    } finally {
      setBusyPhone(null);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await api.updateAdminFraudRules(rulesDraft);
      onNotice('Fraud risk rules saved and active across checkout & order desk.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save fraud rules.');
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#02061D] flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-lg bg-[#E7ECFE] text-[#2D49CE] inline-flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </span>
            <span>Fraud Check &amp; COD Shield</span>
          </h1>
          <p className="text-[12.5px] text-[#636B7D] mt-1">
            Inspect Bangladesh phone delivery history across BahariMart orders &amp; courier dispatches,
            protect against fake COD returns, and manage Trusted / Blocklisted numbers.
          </p>
        </div>

        {/* Sub-Navigation Pills */}
        <div
          role="tablist"
          aria-label="Fraud check sections"
          className="inline-flex items-center p-1 bg-[#E6E9F2] rounded-lg self-start"
        >
          {(
            [
              { id: 'lookup', label: 'Fraud Lookup', icon: Search },
              {
                id: 'lists',
                label: `Blocklist & Trusted (${blocklist.length + trustedPhones.length})`,
                icon: Ban,
              },
              { id: 'rules', label: 'Risk Rules', icon: Settings2 },
            ] as const
          ).map((item) => {
            const active = subTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(item.id)}
                className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#02061D] shadow-xs'
                    : 'text-[#444B5E] hover:text-[#02061D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* TAB 1: HELLO-SQUARE CENTERED FRAUD LOOKUP */}
      {subTab === 'lookup' && (
        <div className="space-y-5">
          {/* Centered White Card with Pill Search Input */}
          <section className="bg-white border border-[#E3E6EE] rounded-2xl p-6 sm:p-8 shadow-[0_1px_3px_rgba(2,6,29,0.03)]">
            <div className="max-w-2xl mx-auto text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E7ECFE] text-[#2D49CE] text-[11.5px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Instant Delivery Success Ratio &amp; Courier Risk Check</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#02061D] tracking-tight">
                Check Customer Phone Number Before Dispatch
              </h2>
              <p className="text-[13px] text-[#636B7D]">
                Enter a single BD phone number (e.g. <span className="font-mono-tabular">01711223344</span>) or
                paste multiple comma-separated numbers to run a batch courier &amp; order history scan.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runCheck(phoneInput);
                }}
                className="pt-1 space-y-3"
              >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-[#F5F6FA] border border-[#E3E6EE] focus-within:border-[#2D49CE] focus-within:bg-white rounded-[28px] p-1.5 pl-4 transition-colors">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Phone className="w-4 h-4 text-[#636B7D] shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="017XXXXXXXX or 017..., 018..., 019..."
                      aria-label="Customer phone number to check"
                      className="w-full min-h-[42px] bg-transparent text-sm text-[#02061D] placeholder:text-[#8C93A6] focus:outline-none font-mono-tabular"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={checking}
                    className="h-[44px] px-6 rounded-[24px] bg-[#2D49CE] hover:bg-[#1B2B85] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {checking ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{checking ? 'Checking...' : 'Check Fraud Risk'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 text-[11.5px] text-[#636B7D]">
                  <label className="inline-flex items-center gap-1.5">
                    <span>Simulated Order Value (৳):</span>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={subtotalInput}
                      onChange={(e) => setSubtotalInput(e.target.value)}
                      className="w-24 h-7 px-2 bg-[#F5F6FA] border border-[#E3E6EE] rounded-md text-xs font-mono-tabular text-[#02061D]"
                    />
                  </label>
                  <span className="text-[#CBD2E1]">|</span>
                  <span>
                    Engine:{' '}
                    <strong className={rulesDraft.enabled ? 'text-[#0B7A52]' : 'text-[#C42B31]'}>
                      {rulesDraft.enabled ? 'Active' : 'Paused'}
                    </strong>
                  </span>
                </div>
              </form>

              {/* Recent Order Phones Quick-Pick */}
              {recentCustomerPhones.length > 0 && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#636B7D] mr-1">Recent orders:</span>
                  {recentCustomerPhones.map((c) => (
                    <button
                      key={c.phone}
                      type="button"
                      onClick={() => {
                        setPhoneInput(c.phone);
                        void runCheck(c.phone);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#F5F6FA] hover:bg-[#E7ECFE] border border-[#E3E6EE] hover:border-[#C9D3FC] text-[11px] font-mono-tabular text-[#444B5E] hover:text-[#2D49CE] transition-colors cursor-pointer"
                    >
                      {c.phone}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Lookup Results */}
          {reports.length > 0 && (
            <div className="space-y-4">
              {reports.map((report) => {
                const decisionMeta = DECISION_META[report.decision];
                const waNumber = `88${report.phone.replace(/^(\+?88)/, '')}`;
                const isBusy = busyPhone === report.phone;

                return (
                  <article
                    key={report.phone}
                    className="bg-white border border-[#E3E6EE] rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(2,6,29,0.03)] space-y-5"
                  >
                    {/* Top Summary Strip */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-[#E3E6EE]">
                      <div className="flex items-center gap-5">
                        <SuccessRateRing
                          ratePct={report.deliverySuccessRatePct}
                          score={report.score}
                        />
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xl font-bold font-mono-tabular text-[#02061D]">
                              {report.phone}
                            </h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${decisionMeta.badgeClass}`}
                            >
                              {decisionMeta.label}
                            </span>
                            {report.isTrusted && (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E9F9F1] text-[#0B7A52] inline-flex items-center gap-1">
                                <UserCheck className="w-3 h-3" aria-hidden="true" />
                                Trusted
                              </span>
                            )}
                            {report.isBlocked && (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDECEC] text-[#C42B31] inline-flex items-center gap-1">
                                <Ban className="w-3 h-3" aria-hidden="true" />
                                Blocklisted
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#444B5E]">{decisionMeta.desc}</p>
                          <p className="text-[11.5px] text-[#636B7D] font-mono-tabular">
                            Risk Score: <strong className="text-[#02061D]">{report.score}/100</strong> · COD:{' '}
                            <strong
                              className={report.codAllowed ? 'text-[#0B7A52]' : 'text-[#C42B31]'}
                            >
                              {report.codAllowed ? 'Allowed' : 'Restricted'}
                            </strong>{' '}
                            · 24h Orders: <strong className="text-[#02061D]">{report.recentOrders24h}</strong>
                          </p>
                        </div>
                      </div>

                      {/* Quick Staff Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={`tel:${report.phone}`}
                          className="h-9 px-3 rounded-lg border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-xs font-medium text-[#02061D] inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#1F3C8C]" aria-hidden="true" />
                          <span>Call</span>
                        </a>
                        <a
                          href={`https://wa.me/${waNumber}`}
                          target="_blank"
                          rel="noreferrer"
                          className="h-9 px-3 rounded-lg border border-[#BDEFD6] bg-[#E9F9F1] hover:bg-[#D5F4E4] text-xs font-medium text-[#0B7A52] inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                        {report.isTrusted ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUntrustPhone(report.phone)}
                            className="h-9 px-3 rounded-lg border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-xs font-medium text-[#444B5E] cursor-pointer disabled:opacity-50"
                          >
                            Remove Trust
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTrustPhone(report.phone)}
                            className="h-9 px-3.5 rounded-lg bg-[#34BF87] hover:bg-[#24A471] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mark Trusted</span>
                          </button>
                        )}
                        {report.isBlocked ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnblockPhone(report.phone)}
                            className="h-9 px-3 rounded-lg border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-xs font-medium text-[#444B5E] cursor-pointer disabled:opacity-50"
                          >
                            Unblock
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleBlockPhone(report.phone)}
                            className="h-9 px-3.5 rounded-lg bg-[#E5484D] hover:bg-[#C42B31] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ShieldX className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Blocklist</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Grid: Store History + Courier Breakdown + Risk Signals */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Own Store History */}
                      <div className="lg:col-span-4 bg-[#F5F6FA] border border-[#E3E6EE] rounded-xl p-4 space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#636B7D]">
                          Store Order History
                        </h4>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-white border border-[#E3E6EE] rounded-lg p-3">
                            <p className="text-[11px] text-[#636B7D]">Total Orders</p>
                            <p className="text-lg font-bold font-mono-tabular text-[#02061D]">
                              {report.totalOrders}
                            </p>
                          </div>
                          <div className="bg-white border border-[#E3E6EE] rounded-lg p-3">
                            <p className="text-[11px] text-[#636B7D]">Delivered</p>
                            <p className="text-lg font-bold font-mono-tabular text-[#0B7A52]">
                              {report.deliveredOrders}
                            </p>
                          </div>
                          <div className="bg-white border border-[#E3E6EE] rounded-lg p-3">
                            <p className="text-[11px] text-[#636B7D]">Cancelled / Returned</p>
                            <p className="text-lg font-bold font-mono-tabular text-[#C42B31]">
                              {report.cancelledOrReturnedOrders}
                            </p>
                          </div>
                          <div className="bg-white border border-[#E3E6EE] rounded-lg p-3">
                            <p className="text-[11px] text-[#636B7D]">In Transit</p>
                            <p className="text-lg font-bold font-mono-tabular text-[#2D49CE]">
                              {report.inTransitOrders}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Courier Breakdown Table */}
                      <div className="lg:col-span-5 bg-white border border-[#E3E6EE] rounded-xl overflow-hidden flex flex-col">
                        <div className="px-4 py-2.5 bg-[#F5F6FA] border-b border-[#E3E6EE] flex items-center justify-between">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#636B7D]">
                            Courier Delivery Ratio
                          </h4>
                          <span className="text-[11px] text-[#636B7D]">
                            {report.courierBreakdown.length} carrier
                            {report.courierBreakdown.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        {report.courierBreakdown.length === 0 ? (
                          <div className="p-5 text-center text-xs text-[#636B7D] my-auto">
                            No courier parcel dispatches recorded for this phone yet.
                          </div>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#E3E6EE] text-[#636B7D]">
                              <tr>
                                <th className="py-2 px-4 font-medium">Courier</th>
                                <th className="py-2 px-3 font-medium text-right">Total</th>
                                <th className="py-2 px-3 font-medium text-right">Delivered</th>
                                <th className="py-2 px-3 font-medium text-right">Cancelled</th>
                                <th className="py-2 px-4 font-medium text-right">Success</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F3F8]">
                              {report.courierBreakdown.map((c) => (
                                <tr key={c.courier}>
                                  <td className="py-2.5 px-4 font-semibold text-[#02061D]">
                                    {c.courier}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono-tabular">
                                    {c.total}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono-tabular text-[#0B7A52]">
                                    {c.delivered}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono-tabular text-[#C42B31]">
                                    {c.cancelled}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">
                                    {c.successRatePct !== null ? `${c.successRatePct}%` : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>

                      {/* Risk Signals */}
                      <div className="lg:col-span-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-xl p-4 space-y-2.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#636B7D]">
                          Evaluated Signals
                        </h4>
                        <ul className="space-y-1.5 text-xs text-[#444B5E]">
                          {report.reasons.map((reason, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              {reason.startsWith('+') ? (
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-[#F2852A] shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-[#34BF87] shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRUSTED & BLOCKLISTED PHONES */}
      {subTab === 'lists' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Blocklist Card */}
          <section className="bg-white border border-[#E3E6EE] rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#E3E6EE] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#02061D] flex items-center gap-2">
                  <ShieldX className="w-4 h-4 text-[#E5484D]" aria-hidden="true" />
                  <span>Fraud Blocklist ({blocklist.length})</span>
                </h2>
                <p className="text-xs text-[#636B7D] mt-0.5">
                  Blocklisted numbers cannot place Cash on Delivery orders.
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newBlockPhone.trim()) return;
                setSavingList(true);
                try {
                  await api.blockAdminPhone(newBlockPhone.trim(), newBlockReason.trim());
                  setNewBlockPhone('');
                  onNotice('Phone added to fraud blocklist.');
                  await onRefresh();
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Unable to block phone.');
                } finally {
                  setSavingList(false);
                }
              }}
              className="p-4 bg-[#F5F6FA] border-b border-[#E3E6EE] grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                required
                value={newBlockPhone}
                onChange={(e) => setNewBlockPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="sm:col-span-4 h-9 px-3 bg-white border border-[#E3E6EE] rounded-lg text-xs font-mono-tabular"
              />
              <input
                type="text"
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
                placeholder="Reason for blocking"
                className="sm:col-span-5 h-9 px-3 bg-white border border-[#E3E6EE] rounded-lg text-xs"
              />
              <button
                type="submit"
                disabled={savingList}
                className="sm:col-span-3 h-9 px-3 rounded-lg bg-[#E5484D] hover:bg-[#C42B31] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Block Phone
              </button>
            </form>

            <div className="divide-y divide-[#F1F3F8]">
              {blocklist.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#636B7D]">
                  No blocklisted phone numbers yet.
                </p>
              ) : (
                blocklist.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-tabular font-semibold text-[#02061D]">
                        {entry.phone}
                      </p>
                      <p className="text-[#636B7D] truncate">{entry.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleUnblockPhone(entry.phone)}
                      className="h-8 px-2.5 rounded-lg border border-[#E3E6EE] hover:bg-[#FDECEC] hover:text-[#C42B31] text-[#636B7D] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Trusted Phones Card */}
          <section className="bg-white border border-[#E3E6EE] rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#E3E6EE] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#02061D] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#34BF87]" aria-hidden="true" />
                  <span>Trusted Customers ({trustedPhones.length})</span>
                </h2>
                <p className="text-xs text-[#636B7D] mt-0.5">
                  Trusted phones bypass automated risk scoring and always allow COD.
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newTrustPhone.trim()) return;
                setSavingList(true);
                try {
                  await api.trustAdminPhone(newTrustPhone.trim(), newTrustNote.trim());
                  setNewTrustPhone('');
                  onNotice('Phone added to trusted customers list.');
                  await onRefresh();
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Unable to trust phone.');
                } finally {
                  setSavingList(false);
                }
              }}
              className="p-4 bg-[#F5F6FA] border-b border-[#E3E6EE] grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                required
                value={newTrustPhone}
                onChange={(e) => setNewTrustPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="sm:col-span-4 h-9 px-3 bg-white border border-[#E3E6EE] rounded-lg text-xs font-mono-tabular"
              />
              <input
                type="text"
                value={newTrustNote}
                onChange={(e) => setNewTrustNote(e.target.value)}
                placeholder="VIP note"
                className="sm:col-span-5 h-9 px-3 bg-white border border-[#E3E6EE] rounded-lg text-xs"
              />
              <button
                type="submit"
                disabled={savingList}
                className="sm:col-span-3 h-9 px-3 rounded-lg bg-[#34BF87] hover:bg-[#24A471] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Trust Phone
              </button>
            </form>

            <div className="divide-y divide-[#F1F3F8]">
              {trustedPhones.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#636B7D]">
                  No trusted phone overrides configured yet.
                </p>
              ) : (
                trustedPhones.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-tabular font-semibold text-[#02061D]">
                        {entry.phone}
                      </p>
                      <p className="text-[#636B7D] truncate">{entry.note}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleUntrustPhone(entry.phone)}
                      className="h-8 px-2.5 rounded-lg border border-[#E3E6EE] hover:bg-[#FDECEC] hover:text-[#C42B31] text-[#636B7D] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: FRAUD ENGINE RULES */}
      {subTab === 'rules' && (
        <form
          onSubmit={handleSaveRules}
          className="bg-white border border-[#E3E6EE] rounded-2xl p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E3E6EE]">
            <div>
              <h2 className="text-base font-semibold text-[#02061D]">
                Automated Fraud Scoring &amp; COD Policy Rules
              </h2>
              <p className="text-xs text-[#636B7D] mt-0.5">
                Controls live checkout COD eligibility and order risk scoring thresholds.
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#02061D] cursor-pointer">
              <input
                type="checkbox"
                checked={rulesDraft.enabled}
                onChange={(e) => setRulesDraft((r) => ({ ...r, enabled: e.target.checked }))}
                className="h-4 w-4 accent-[#2D49CE]"
              />
              <span>Enable Live Fraud Engine</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                Disable COD Below Delivery Rate (%)
              </span>
              <input
                type="number"
                min={0}
                max={95}
                value={rulesDraft.noCodBelowPct}
                onChange={(e) =>
                  setRulesDraft((r) => ({ ...r, noCodBelowPct: Number(e.target.value) || 0 }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg font-mono-tabular"
              />
              <span className="text-[11px] text-[#636B7D] block">
                Set 0 to rely on risk score only, or e.g. 60 to block COD below 60% delivery rate.
              </span>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                No-COD Enforcement Mode
              </span>
              <select
                value={rulesDraft.noCodAction}
                onChange={(e) =>
                  setRulesDraft((r) => ({
                    ...r,
                    noCodAction: e.target.value as FraudRuleConfig['noCodAction'],
                  }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg"
              >
                <option value="advance_delivery">Require Advance Delivery Fee</option>
                <option value="partial_payment">Require Partial Prepayment</option>
                <option value="full_payment">Require Full Online Payment</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                High-Value Order Threshold (৳)
              </span>
              <input
                type="number"
                min={500}
                max={500000}
                value={rulesDraft.highValueAmountBdt}
                onChange={(e) =>
                  setRulesDraft((r) => ({
                    ...r,
                    highValueAmountBdt: Number(e.target.value) || 5000,
                  }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg font-mono-tabular"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                24h Order Velocity Threshold
              </span>
              <input
                type="number"
                min={1}
                max={20}
                value={rulesDraft.velocityPhoneOrders24h}
                onChange={(e) =>
                  setRulesDraft((r) => ({
                    ...r,
                    velocityPhoneOrders24h: Number(e.target.value) || 3,
                  }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg font-mono-tabular"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                Poor Store Delivery Penalty (pts)
              </span>
              <input
                type="number"
                min={0}
                max={80}
                value={rulesDraft.ownPoorScore}
                onChange={(e) =>
                  setRulesDraft((r) => ({ ...r, ownPoorScore: Number(e.target.value) || 0 }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg font-mono-tabular"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold text-[#444B5E] block">
                Poor Courier Delivery Penalty (pts)
              </span>
              <input
                type="number"
                min={0}
                max={80}
                value={rulesDraft.courierPoorScore}
                onChange={(e) =>
                  setRulesDraft((r) => ({ ...r, courierPoorScore: Number(e.target.value) || 0 }))
                }
                className="w-full h-9 px-3 bg-[#F5F6FA] border border-[#E3E6EE] rounded-lg font-mono-tabular"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3E6EE]">
            <button
              type="button"
              onClick={() => setRulesDraft({ ...DEFAULT_FRAUD_RULES })}
              className="h-9 px-4 rounded-lg border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-xs font-medium text-[#444B5E] cursor-pointer"
            >
              Reset Defaults
            </button>
            <button
              type="submit"
              disabled={savingRules}
              className="h-9 px-5 rounded-lg bg-[#2D49CE] hover:bg-[#1B2B85] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingRules && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Save Fraud Rules</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
