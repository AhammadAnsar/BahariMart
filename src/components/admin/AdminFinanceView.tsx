import { useMemo, useState } from 'react';
import {
  CreditCard,
  Download,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  PaymentGatewayConfig,
  TaxRuleRecord,
} from '../../types/commerce';
import type { PaymentMethod, ProductType } from '../../shared/commerce';
import type { TransactionStatus, TransactionType } from '../../shared/financeAndAccess';
import { api } from '../../lib/api';

interface AdminFinanceViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type FinanceTab = 'gateways' | 'transactions' | 'taxes';

export function AdminFinanceView({
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminFinanceViewProps) {
  const [subTab, setSubTab] = useState<FinanceTab>('gateways');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingGateway, setEditingGateway] = useState<PaymentGatewayConfig | null>(null);

  // Manual Ledger Entry Form
  const [txType, setTxType] = useState<TransactionType>('CHARGE');
  const [txGateway, setTxGateway] = useState<PaymentMethod | 'BANK_SETTLEMENT'>('BKASH');
  const [txAmount, setTxAmount] = useState('');
  const [txFee, setTxFee] = useState('0');
  const [txStatus, setTxStatus] = useState<TransactionStatus>('CLEARED');
  const [txRef, setTxRef] = useState('');
  const [txNote, setTxNote] = useState('');

  // Tax Rule Form
  const [taxName, setTaxName] = useState('');
  const [taxRate, setTaxRate] = useState('5');
  const [taxAppliesTo, setTaxAppliesTo] = useState<'all' | ProductType>('physical');
  const [taxDivision, setTaxDivision] = useState('ALL');
  const [taxInclusive, setTaxInclusive] = useState(true);

  const gateways = overview.paymentGateways ?? [];
  const transactions = overview.transactions ?? [];
  const taxRules = overview.taxRules ?? [];

  const financeSummary = useMemo(() => {
    const cleared = transactions
      .filter((t) => t.status === 'CLEARED' && t.type !== 'REFUND')
      .reduce((acc, t) => acc + t.netAmountBdt, 0);
    const codPending = transactions
      .filter((t) => t.status === 'PENDING')
      .reduce((acc, t) => acc + t.amountBdt, 0);
    const refunds = transactions
      .filter((t) => t.type === 'REFUND' || t.status === 'REFUNDED')
      .reduce((acc, t) => acc + Math.abs(t.amountBdt), 0);
    return { cleared, codPending, refunds };
  }, [transactions]);

  const handleSaveGateway = async (gw: PaymentGatewayConfig, patch: Partial<PaymentGatewayConfig>) => {
    setBusyId(gw.id);
    try {
      await api.updatePaymentGateway(gw.id, patch);
      onNotice(`Updated ${gw.nameEn} settings.`);
      setEditingGateway(null);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save payment gateway');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(txAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onError('Please enter a valid transaction amount in BDT.');
      return;
    }
    setBusyId('tx-create');
    try {
      await api.createTransaction({
        type: txType,
        gatewayMethod: txGateway,
        amountBdt: amount,
        feeBdt: Number(txFee) || 0,
        status: txStatus,
        reference: txRef.trim(),
        note: txNote.trim(),
      });
      setTxAmount('');
      setTxFee('0');
      setTxRef('');
      setTxNote('');
      onNotice('Recorded financial transaction to ledger.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create transaction');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportTransactionsCsv = () => {
    const header = ['Tx Number', 'Order', 'Gateway', 'Type', 'Amount BDT', 'Fee BDT', 'Net BDT', 'Status', 'Date'];
    const rows = transactions.map((t) => [
      t.txNumber,
      t.orderNumber || '-',
      t.gatewayMethod,
      t.type,
      String(t.amountBdt),
      String(t.feeBdt),
      String(t.netAmountBdt),
      t.status,
      t.createdAt,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baharimart-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateTaxRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taxName.trim()) return;
    setBusyId('tax-create');
    try {
      await api.createTaxRule({
        name: taxName.trim(),
        ratePct: Math.max(0, Math.min(35, Number(taxRate) || 0)),
        appliesTo: taxAppliesTo,
        division: taxDivision,
        taxInclusive,
        enabled: true,
      });
      setTaxName('');
      setTaxRate('5');
      onNotice('Created VAT / tax rule.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create tax rule');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTaxRule = async (rule: TaxRuleRecord) => {
    setBusyId(rule.id);
    try {
      await api.updateTaxRule(rule.id, { enabled: !rule.enabled });
      onNotice(`${rule.name} ${rule.enabled ? 'disabled' : 'enabled'}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update tax rule');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTaxRule = async (ruleId: string) => {
    setBusyId(ruleId);
    try {
      await api.deleteTaxRule(ruleId);
      onNotice('Removed tax rule.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete tax rule');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Finance &amp; Payments</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Unified payment manager for Bangladesh COD, bKash, Nagad, SSLCommerz, ledger records, and VAT rules.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Finance tabs"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
        >
          {(
            [
              { id: 'gateways', label: `Payment Gateways (${gateways.filter((g) => g.enabled).length}/${gateways.length})` },
              { id: 'transactions', label: `Transactions (${transactions.length})` },
              { id: 'taxes', label: `Taxes & VAT (${taxRules.length})` },
            ] as Array<{ id: FinanceTab; label: string }>
          ).map((item) => {
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(item.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Cleared Net Revenue</span>
            <CreditCard className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            ৳{financeSummary.cleared.toLocaleString('en-US')}
          </p>
        </div>
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>COD Pending Collection</span>
            <Wallet className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            ৳{financeSummary.codPending.toLocaleString('en-US')}
          </p>
        </div>
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Refunds Issued</span>
            <Receipt className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            ৳{financeSummary.refunds.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* TAB 1: Payment Gateways & Bangladesh Channels */}
      {subTab === 'gateways' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gateways.map((gw) => (
            <section
              key={gw.id}
              className="bg-white border border-[#E6EAF2] rounded-md p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)]"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">{gw.nameEn}</h2>
                    <p className="text-xs text-[#64748B]">{gw.nameBn}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === gw.id}
                      onClick={() =>
                        void handleSaveGateway(gw, { enabled: !gw.enabled })
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        gw.enabled
                          ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                          : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                      }`}
                    >
                      {gw.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">{gw.instructionsEn}</p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono-tabular text-[#64748B]">
                  <span>Channel: {gw.channelType}</span>
                  <span>Mode: {gw.sandboxMode ? 'Sandbox' : 'Live'}</span>
                  <span>Min: ৳{gw.minOrderBdt}</span>
                  <span>Max: {gw.maxOrderBdt ? `৳${gw.maxOrderBdt.toLocaleString('en-US')}` : 'No limit'}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={busyId === gw.id}
                  onClick={() => void handleSaveGateway(gw, { sandboxMode: !gw.sandboxMode })}
                  className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs font-medium text-[#334155] cursor-pointer"
                >
                  Switch to {gw.sandboxMode ? 'Live' : 'Sandbox'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGateway(gw)}
                  className="px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
                >
                  Configure Bounds &amp; Copy
                </button>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* TAB 2: Transactions & Financial Ledger */}
      {subTab === 'transactions' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTx}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
          >
            <div>
              <label htmlFor="tx-type" className="block text-[11px] font-medium text-[#475569] mb-1">
                Entry Type
              </label>
              <select
                id="tx-type"
                value={txType}
                onChange={(e) => setTxType(e.target.value as TransactionType)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              >
                <option value="CHARGE">CHARGE</option>
                <option value="COD_PENDING">COD_PENDING</option>
                <option value="REFUND">REFUND</option>
                <option value="SETTLEMENT">SETTLEMENT</option>
              </select>
            </div>
            <div>
              <label htmlFor="tx-gw" className="block text-[11px] font-medium text-[#475569] mb-1">
                Channel
              </label>
              <select
                id="tx-gw"
                value={txGateway}
                onChange={(e) => setTxGateway(e.target.value as PaymentMethod | 'BANK_SETTLEMENT')}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              >
                <option value="COD">COD</option>
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
                <option value="SSLCOMMERZ">SSLCommerz</option>
                <option value="BANK_SETTLEMENT">Bank Settlement</option>
              </select>
            </div>
            <div>
              <label htmlFor="tx-amount" className="block text-[11px] font-medium text-[#475569] mb-1">
                Amount (BDT)
              </label>
              <input
                id="tx-amount"
                type="number"
                required
                min={1}
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="1250"
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="tx-fee" className="block text-[11px] font-medium text-[#475569] mb-1">
                Gateway Fee
              </label>
              <input
                id="tx-fee"
                type="number"
                min={0}
                value={txFee}
                onChange={(e) => setTxFee(e.target.value)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="tx-ref" className="block text-[11px] font-medium text-[#475569] mb-1">
                Reference / TrxID
              </label>
              <input
                id="tx-ref"
                type="text"
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="BKASH-TRX..."
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label htmlFor="tx-status" className="block text-[11px] font-medium text-[#475569] mb-1">
                Status
              </label>
              <select
                id="tx-status"
                value={txStatus}
                onChange={(e) => setTxStatus(e.target.value as TransactionStatus)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              >
                <option value="CLEARED">CLEARED</option>
                <option value="PENDING">PENDING</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busyId === 'tx-create'}
                className="flex-1 h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Entry</span>
              </button>
              <button
                type="button"
                onClick={handleExportTransactionsCsv}
                title="Export CSV"
                className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs font-medium text-[#334155] inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Transaction #</th>
                  <th className="py-3 px-4 font-semibold">Order / Ref</th>
                  <th className="py-3 px-4 font-semibold">Gateway</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold text-right">Fee</th>
                  <th className="py-3 px-4 font-semibold text-right">Net</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-[#64748B]">
                      No ledger transactions recorded yet. Place an order or add a manual entry above.
                    </td>
                  </tr>
                ) : (
                  transactions.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F172A]">
                        {t.txNumber}
                      </td>
                      <td className="py-3 px-4 text-[#475569]">
                        <span className="font-mono-tabular">{t.orderNumber || t.reference || '—'}</span>
                        {t.note && <span className="block text-[11px] text-[#64748B]">{t.note}</span>}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#334155]">{t.gatewayMethod}</td>
                      <td className="py-3 px-4 text-[#475569]">{t.type}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        ৳{t.amountBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#64748B]">
                        ৳{t.feeBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0D9488]">
                        ৳{t.netAmountBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            t.status === 'CLEARED'
                              ? 'text-[#10B981]'
                              : t.status === 'PENDING'
                                ? 'text-[#D97706]'
                                : 'text-[#DC2626]'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 3: Tax & VAT Rules */}
      {subTab === 'taxes' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTaxRule}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label htmlFor="tax-name" className="block text-[11px] font-medium text-[#475569] mb-1">
                Rule Name
              </label>
              <input
                id="tax-name"
                type="text"
                required
                value={taxName}
                onChange={(e) => setTaxName(e.target.value)}
                placeholder="e.g. Digital Services VAT 5%"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label htmlFor="tax-rate" className="block text-[11px] font-medium text-[#475569] mb-1">
                Rate (%)
              </label>
              <input
                id="tax-rate"
                type="number"
                min={0}
                max={35}
                step={0.5}
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="tax-applies" className="block text-[11px] font-medium text-[#475569] mb-1">
                Product System
              </label>
              <select
                id="tax-applies"
                value={taxAppliesTo}
                onChange={(e) => setTaxAppliesTo(e.target.value as 'all' | ProductType)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              >
                <option value="all">All Systems</option>
                <option value="physical">Physical Goods</option>
                <option value="book">Books &amp; E-Books</option>
                <option value="digital">Digital Kits</option>
              </select>
            </div>
            <div>
              <label htmlFor="tax-div" className="block text-[11px] font-medium text-[#475569] mb-1">
                Division Scope
              </label>
              <select
                id="tax-div"
                value={taxDivision}
                onChange={(e) => setTaxDivision(e.target.value)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded text-xs"
              >
                <option value="ALL">All Bangladesh</option>
                <option value="Dhaka Metro">Dhaka Metro</option>
                <option value="Chattogram">Chattogram</option>
                <option value="Sylhet">Sylhet</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={taxInclusive}
                  onChange={(e) => setTaxInclusive(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                <span>Inclusive</span>
              </label>
              <button
                type="submit"
                disabled={busyId === 'tax-create'}
                className="flex-1 h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
              >
                Add Rule
              </button>
            </div>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Tax / VAT Rule</th>
                  <th className="py-3 px-4 font-semibold">Product System</th>
                  <th className="py-3 px-4 font-semibold">Division</th>
                  <th className="py-3 px-4 font-semibold text-right">Rate</th>
                  <th className="py-3 px-4 font-semibold">Mode</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {taxRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-semibold text-[#0F172A]">{rule.name}</td>
                    <td className="py-3 px-4 text-[#475569] uppercase text-[11px]">{rule.appliesTo}</td>
                    <td className="py-3 px-4 text-[#475569]">{rule.division}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      {rule.ratePct}%
                    </td>
                    <td className="py-3 px-4 text-[#64748B]">
                      {rule.taxInclusive ? 'Tax Inclusive' : 'Added at Checkout'}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={busyId === rule.id}
                        onClick={() => void handleToggleTaxRule(rule)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                          rule.enabled
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                        }`}
                      >
                        {rule.enabled ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === rule.id}
                        onClick={() => void handleDeleteTaxRule(rule.id)}
                        aria-label={`Delete ${rule.name}`}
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

      {/* Gateway Edit Modal */}
      {editingGateway && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingGateway(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveGateway(editingGateway, {
                minOrderBdt: editingGateway.minOrderBdt,
                maxOrderBdt: editingGateway.maxOrderBdt,
                merchantLabel: editingGateway.merchantLabel,
                instructionsEn: editingGateway.instructionsEn,
                instructionsBn: editingGateway.instructionsBn,
              });
            }}
            className="w-full max-w-lg bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#0F172A]">
              Configure {editingGateway.nameEn}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Min Order (BDT)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingGateway.minOrderBdt}
                  onChange={(e) =>
                    setEditingGateway({
                      ...editingGateway,
                      minOrderBdt: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Max Order (Blank = Unlimited)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingGateway.maxOrderBdt ?? ''}
                  onChange={(e) =>
                    setEditingGateway({
                      ...editingGateway,
                      maxOrderBdt: e.target.value === '' ? null : Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Merchant Label
              </label>
              <input
                type="text"
                value={editingGateway.merchantLabel}
                onChange={(e) =>
                  setEditingGateway({ ...editingGateway, merchantLabel: e.target.value })
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Checkout Instructions (EN)
              </label>
              <textarea
                rows={2}
                value={editingGateway.instructionsEn}
                onChange={(e) =>
                  setEditingGateway({ ...editingGateway, instructionsEn: e.target.value })
                }
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Checkout Instructions (BN)
              </label>
              <textarea
                rows={2}
                value={editingGateway.instructionsBn}
                onChange={(e) =>
                  setEditingGateway({ ...editingGateway, instructionsBn: e.target.value })
                }
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingGateway(null)}
                className="h-9 px-4 border border-[#E6EAF2] rounded text-xs font-medium text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editingGateway.id}
                className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
              >
                Save Gateway
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
