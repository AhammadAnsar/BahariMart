import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Coins, KeyRound, ShieldCheck, Store, Wallet } from 'lucide-react';
import type { AdminOverviewPayload, SellerRecord } from '../../types/commerce';
import { api } from '../../lib/api';

interface AdminMarketplaceViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type MarketplaceTab = 'vendors' | 'settlements' | 'performance';

export function AdminMarketplaceView({
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminMarketplaceViewProps) {
  const [subTab, setSubTab] = useState<MarketplaceTab>('vendors');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [commissionEdits, setCommissionEdits] = useState<Record<string, string>>({});
  const [passwordTargetId, setPasswordTargetId] = useState<string | null>(null);
  const [newVendorPassword, setNewVendorPassword] = useState('');

  const sellerStats = useMemo(() => {
    const map = new Map<
      string,
      {
        ordersCount: number;
        grossBdt: number;
        commissionBdt: number;
        netPayoutBdt: number;
        deliveredCount: number;
        productCount: number;
      }
    >();

    for (const s of overview.sellers) {
      map.set(s.id, {
        ordersCount: 0,
        grossBdt: 0,
        commissionBdt: 0,
        netPayoutBdt: 0,
        deliveredCount: 0,
        productCount: 0,
      });
    }

    for (const p of overview.products) {
      const row = map.get(p.sellerId);
      if (row) row.productCount += 1;
    }

    for (const sub of overview.subOrders) {
      const row = map.get(sub.sellerId);
      if (!row) continue;
      if (sub.status === 'CANCELLED') continue;
      row.ordersCount += 1;
      row.grossBdt += sub.subtotalBdt;
      row.commissionBdt += sub.commissionAmountBdt;
      row.netPayoutBdt += sub.netSellerPayoutBdt;
      if (sub.status === 'DELIVERED') row.deliveredCount += 1;
    }

    return map;
  }, [overview.sellers, overview.products, overview.subOrders]);

  const rankedSellers = useMemo(() => {
    return [...overview.sellers].sort((a, b) => {
      const ga = sellerStats.get(a.id)?.grossBdt ?? 0;
      const gb = sellerStats.get(b.id)?.grossBdt ?? 0;
      return gb - ga;
    });
  }, [overview.sellers, sellerStats]);

  const pendingSettlements = useMemo(
    () => overview.settlements.filter((s) => s.status === 'REQUESTED'),
    [overview.settlements]
  );

  const handleUpdateSeller = async (
    seller: SellerRecord,
    payload: { status?: 'ACTIVE' | 'PENDING' | 'SUSPENDED'; commissionRatePct?: number; verified?: boolean },
    successMsg: string
  ) => {
    setBusyId(seller.id);
    try {
      await api.updateAdminSeller(seller.id, payload);
      onNotice(successMsg);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update vendor');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (settlementId: string) => {
    setBusyId(settlementId);
    try {
      await api.markSettlementPaid(settlementId);
      onNotice('Seller settlement marked as PAID.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to mark settlement paid');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetVendorPassword = async (seller: SellerRecord) => {
    if (newVendorPassword.length < 8) {
      onError('Vendor password must be at least 8 characters.');
      return;
    }
    setBusyId(`pwd:${seller.id}`);
    try {
      await api.setAdminSellerPassword(seller.id, newVendorPassword);
      onNotice(`Login password updated for ${seller.storeName} (${seller.email}).`);
      setPasswordTargetId(null);
      setNewVendorPassword('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update vendor password');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Marketplace & Vendors</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage verified vendor stores, commission tiers, payout settlements, and seller performance.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Marketplace workspace tabs"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
        >
          {(
            [
              { id: 'vendors', label: `Vendors & Stores (${overview.sellers.length})` },
              { id: 'settlements', label: `Settlements (${pendingSettlements.length} pending)` },
              { id: 'performance', label: 'Vendor Performance' },
            ] as Array<{ id: MarketplaceTab; label: string }>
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

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Active Vendors</span>
            <Store className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            {overview.sellers.filter((s) => s.status === 'ACTIVE').length} / {overview.sellers.length}
          </p>
        </div>
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Verified Stores</span>
            <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            {overview.sellers.filter((s) => s.verified).length}
          </p>
        </div>
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Platform Commission</span>
            <Coins className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            ৳{overview.metrics.commissionRevenueBdt.toLocaleString('en-US')}
          </p>
        </div>
        <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Pending Payout Requests</span>
            <Wallet className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
          </div>
          <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
            ৳
            {pendingSettlements
              .reduce((acc, s) => acc + s.amountBdt, 0)
              .toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* TAB 1: Vendors & Stores */}
      {subTab === 'vendors' && (
        <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[820px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
              <tr>
                <th className="py-3 px-4 font-semibold">Vendor Store</th>
                <th className="py-3 px-4 font-semibold">Location &amp; Contact</th>
                <th className="py-3 px-4 font-semibold text-right">SKUs / Orders</th>
                <th className="py-3 px-4 font-semibold text-right">Commission %</th>
                <th className="py-3 px-4 font-semibold">Verification</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {overview.sellers.map((s) => {
                const stats = sellerStats.get(s.id);
                const draftRate = commissionEdits[s.id] ?? String(s.commissionRatePct);
                const rateChanged = Number(draftRate) !== s.commissionRatePct;
                return (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#0F172A]">{s.storeName}</p>
                      <p className="text-[11px] text-[#64748B]">{s.storeNameBn || s.slug}</p>
                    </td>
                    <td className="py-3.5 px-4 text-[#475569]">
                      <p>{s.city}</p>
                      <p className="text-[11px] text-[#64748B]">{s.email}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#334155]">
                      {stats?.productCount ?? 0} SKUs · {stats?.ordersCount ?? 0} orders
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={45}
                          step={0.5}
                          aria-label={`Commission rate for ${s.storeName}`}
                          value={draftRate}
                          onChange={(e) =>
                            setCommissionEdits((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          className="w-16 h-8 px-2 bg-white border border-[#CBD5E1] rounded text-right font-mono-tabular text-xs focus:outline-none focus:border-[#2563EB]"
                        />
                        {rateChanged && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() =>
                              void handleUpdateSeller(
                                s,
                                { commissionRatePct: Math.max(0, Math.min(45, Number(draftRate) || 0)) },
                                `Updated commission tier for ${s.storeName} to ${draftRate}%.`
                              )
                            }
                            className="px-2 py-1 bg-[#2563EB] text-white rounded text-[11px] font-medium cursor-pointer"
                          >
                            Save
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() =>
                          void handleUpdateSeller(
                            s,
                            { verified: !s.verified },
                            `${s.storeName} ${s.verified ? 'unverified' : 'marked as verified store'}.`
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                          s.verified
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>{s.verified ? 'Verified' : 'Unverified'}</span>
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`font-semibold ${
                          s.status === 'ACTIVE'
                            ? 'text-[#10B981]'
                            : s.status === 'PENDING'
                              ? 'text-[#D97706]'
                              : 'text-[#EF4444]'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {passwordTargetId === s.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="password"
                              minLength={8}
                              value={newVendorPassword}
                              onChange={(e) => setNewVendorPassword(e.target.value)}
                              placeholder="Min 8 chars"
                              aria-label={`New password for ${s.storeName}`}
                              className="w-28 h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs"
                            />
                            <button
                              type="button"
                              disabled={busyId === `pwd:${s.id}`}
                              onClick={() => void handleSetVendorPassword(s)}
                              className="px-2.5 py-1.5 bg-[#0F172A] text-white rounded text-[11px] font-medium cursor-pointer disabled:opacity-50"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordTargetId(null);
                                setNewVendorPassword('');
                              }}
                              className="px-2 py-1.5 bg-white border border-[#E6EAF2] text-[#64748B] rounded text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordTargetId(s.id);
                              setNewVendorPassword('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] font-medium rounded transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" aria-hidden="true" />
                            <span>Password</span>
                          </button>
                        )}
                        {s.status === 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() =>
                              void handleUpdateSeller(
                                s,
                                { status: 'SUSPENDED' },
                                `Suspended vendor ${s.storeName}.`
                              )
                            }
                            className="px-3 py-1.5 bg-white hover:bg-[#FEF2F2] hover:text-[#DC2626] border border-[#E6EAF2] text-[#334155] font-medium rounded transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() =>
                              void handleUpdateSeller(
                                s,
                                { status: 'ACTIVE' },
                                `Activated vendor ${s.storeName}.`
                              )
                            }
                            className="px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium rounded transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Approve / Activate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 2: Settlements & Payouts */}
      {subTab === 'settlements' && (
        <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
              <tr>
                <th className="py-3 px-4 font-semibold">Vendor</th>
                <th className="py-3 px-4 font-semibold">Payout Destination</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold">Requested</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {overview.settlements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-[#64748B]">
                    No vendor payout requests submitted yet.
                  </td>
                </tr>
              ) : (
                overview.settlements.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4 font-semibold text-[#0F172A]">{st.sellerName}</td>
                    <td className="py-3.5 px-4 font-mono-tabular text-[#475569]">
                      {st.bankOrWalletRef}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{st.amountBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3.5 px-4 text-[#64748B] font-mono-tabular">
                      {new Date(st.requestedAt).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`font-semibold ${
                          st.status === 'PAID' ? 'text-[#10B981]' : 'text-[#D97706]'
                        }`}
                      >
                        {st.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {st.status === 'REQUESTED' ? (
                        <button
                          type="button"
                          disabled={busyId === st.id}
                          onClick={() => void handleMarkPaid(st.id)}
                          className="px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium rounded cursor-pointer disabled:opacity-50"
                        >
                          Mark Paid
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#64748B] font-mono-tabular">
                          Paid {st.paidAt ? new Date(st.paidAt).toLocaleDateString('en-GB') : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 3: Vendor Performance Leaderboard */}
      {subTab === 'performance' && (
        <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <Award className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Vendor Revenue & Fulfillment Leaderboard</span>
            </div>
          </div>
          <table className="w-full text-left text-xs min-w-[740px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
              <tr>
                <th className="py-3 px-4 font-semibold">Rank</th>
                <th className="py-3 px-4 font-semibold">Vendor</th>
                <th className="py-3 px-4 font-semibold text-right">Sub-Orders</th>
                <th className="py-3 px-4 font-semibold text-right">Delivered Rate</th>
                <th className="py-3 px-4 font-semibold text-right">Gross GMV</th>
                <th className="py-3 px-4 font-semibold text-right">Commission</th>
                <th className="py-3 px-4 font-semibold text-right">Net Seller Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {rankedSellers.map((s, idx) => {
                const st = sellerStats.get(s.id) ?? {
                  ordersCount: 0,
                  grossBdt: 0,
                  commissionBdt: 0,
                  netPayoutBdt: 0,
                  deliveredCount: 0,
                  productCount: 0,
                };
                const deliveryPct =
                  st.ordersCount > 0 ? Math.round((st.deliveredCount / st.ordersCount) * 100) : 0;
                return (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4 font-mono-tabular font-semibold text-[#64748B]">
                      #{idx + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#0F172A]">{s.storeName}</p>
                      <p className="text-[11px] text-[#64748B]">{s.city}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#334155]">
                      {st.ordersCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#0F172A]">
                      {deliveryPct}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{st.grossBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#0D9488]">
                      ৳{st.commissionBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#2563EB]">
                      ৳{st.netPayoutBdt.toLocaleString('en-US')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
