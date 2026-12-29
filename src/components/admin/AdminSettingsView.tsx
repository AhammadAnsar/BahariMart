import { useEffect, useState } from 'react';
import {
  Database,
  Download,
  HelpCircle,
  Play,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AdminOverviewPayload, SystemSettings } from '../../types/commerce';
import type { AdminTabRoute } from '../../shared/router';
import { HELP_ARTICLES, createDefaultSystemSettings } from '../../shared/contentAndSystem';
import { api } from '../../lib/api';

interface AdminSettingsViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onStudioPublished?: () => void;
  onOpenTab: (tab: AdminTabRoute) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type SettingsTab = 'general' | 'security-maintenance' | 'backup-import' | 'health-cron' | 'help';

export function AdminSettingsView({
  overview,
  onRefresh,
  onStudioPublished,
  onOpenTab,
  onNotice,
  onError,
}: AdminSettingsViewProps) {
  const [subTab, setSubTab] = useState<SettingsTab>('general');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settings, setSettings] = useState<SystemSettings>(
    () => overview.systemSettings ?? createDefaultSystemSettings()
  );
  const [helpQuery, setHelpQuery] = useState('');
  const [consolidationReport, setConsolidationReport] = useState<{
    dryRun: boolean;
    summary: {
      attributes: {
        legacyTotal: number;
        migrated: number;
        valuesMigrated: number;
        alreadyCanonical: number;
      };
      promotions: {
        legacyTotal: number;
        migrated: number;
        alreadyCanonical: number;
      };
      redirects: {
        legacyTotal: number;
        migrated: number;
        alreadyCanonical: number;
      };
    };
    executedAt: string;
  } | null>(null);

  const handleConsolidation = async (dryRun: boolean) => {
    setBusyId(dryRun ? 'consolidation-dry' : 'consolidation-commit');
    try {
      const res = await api.runConsolidationMigration(dryRun);
      setConsolidationReport(res);
      onNotice(
        dryRun
          ? `Consolidation dry-run complete: ${res.summary.attributes.migrated} attributes, ${res.summary.promotions.migrated} promotions, and ${res.summary.redirects.migrated} redirects queued.`
          : `Consolidation migration committed: ${res.summary.attributes.migrated} attributes, ${res.summary.promotions.migrated} promotions, and ${res.summary.redirects.migrated} redirects normalized.`
      );
      if (!dryRun) {
        await onRefresh();
        onStudioPublished?.();
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Consolidation migration failed');
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    if (overview.systemSettings) {
      setSettings(overview.systemSettings);
    }
  }, [overview.systemSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('sys-save');
    try {
      await api.saveSystemSettings(settings);
      onNotice('Saved system settings, localization, security policies, and maintenance controls.');
      await onRefresh();
      onStudioPublished?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save system settings');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportBackup = async () => {
    setBusyId('backup-export');
    try {
      const data = await api.exportBackupJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `baharimart-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotice('Downloaded full BahariMart JSON backup snapshot.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Backup export failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(typeof reader.result === 'string' ? reader.result : '{}');
        setBusyId('backup-restore');
        const res = await api.restoreBackupJson(parsed);
        onNotice(
          `Restored snapshot: ${res.summary?.products ?? 0} products, ${res.summary?.orders ?? 0} orders, ${res.summary?.sellers ?? 0} vendors.`
        );
        await onRefresh();
        onStudioPublished?.();
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Invalid backup JSON file');
      } finally {
        setBusyId(null);
      }
    };
    reader.readAsText(file);
  };

  const handlePurgeCache = async () => {
    setBusyId('cache-purge');
    try {
      await api.purgeCache();
      onNotice('Purged catalog query cache.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cache purge failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunCron = async () => {
    setBusyId('cron-run');
    try {
      const res = await api.runCronBatch();
      onNotice(`Cron batch executed: ${res.processed} processed, ${res.succeeded} succeeded.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cron execution failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#0F172A]">System &amp; Settings</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          General store configuration, localization, security policies, maintenance mode, JSON backup/restore, cache &amp; health, and support guides.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="System settings tabs"
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
      >
        {(
          [
            { id: 'general', label: 'General & Localization' },
            { id: 'security-maintenance', label: 'Security & Maintenance' },
            { id: 'backup-import', label: 'Backup, Restore & Import' },
            { id: 'health-cron', label: 'Health, Cache & Cron' },
            { id: 'help', label: 'Help & Support' },
          ] as Array<{ id: SettingsTab; label: string }>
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

      {/* TAB 1: General & Localization */}
      {subTab === 'general' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Store Identity &amp; Support Desk</h2>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Store Name</label>
              <input
                type="text"
                value={settings.general.storeName}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    general: { ...settings.general, storeName: e.target.value },
                  })
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Support Phone</label>
                <input
                  type="text"
                  value={settings.general.supportPhone}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, supportPhone: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Support Email</label>
                <input
                  type="email"
                  value={settings.general.supportEmail}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      general: { ...settings.general, supportEmail: e.target.value },
                    })
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Business Address (Bangladesh)
              </label>
              <input
                type="text"
                value={settings.general.businessAddress}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    general: { ...settings.general, businessAddress: e.target.value },
                  })
                }
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">Bangladesh Localization</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Default Language
                  </label>
                  <select
                    value={settings.general.defaultLanguage}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        general: {
                          ...settings.general,
                          defaultLanguage: e.target.value as 'bn' | 'en',
                        },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
                  >
                    <option value="bn">Bangla (বাংলা)</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Timezone</label>
                  <input
                    type="text"
                    value={settings.localization.timezone}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        localization: { ...settings.localization, timezone: e.target.value },
                      })
                    }
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.localization.enableBilingualToggle}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      localization: {
                        ...settings.localization,
                        enableBilingualToggle: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#2563EB]"
                />
                <span>Allow Customers to Toggle Bangla / English in Storefront Header</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busyId === 'sys-save'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium self-start cursor-pointer"
            >
              Save General &amp; Localization
            </button>
          </section>
        </form>
      )}

      {/* TAB 2: Security & Live Maintenance Mode */}
      {subTab === 'security-maintenance' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Security Policies</h2>
            <div className="space-y-2.5 text-xs">
              <label className="inline-flex items-center gap-2 text-[#334155] cursor-pointer block">
                <input
                  type="checkbox"
                  checked={settings.security.enforceStrongStaffPasswords}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      security: {
                        ...settings.security,
                        enforceStrongStaffPasswords: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#2563EB]"
                />
                <span>Enforce minimum password length &amp; scrypt hashing for staff</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[#334155] cursor-pointer block">
                <input
                  type="checkbox"
                  checked={settings.security.requireReviewModeration}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      security: {
                        ...settings.security,
                        requireReviewModeration: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#2563EB]"
                />
                <span>Hold public comments/reviews for moderator approval</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[#334155] cursor-pointer block">
                <input
                  type="checkbox"
                  checked={settings.security.allowGuestCheckout}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      security: {
                        ...settings.security,
                        allowGuestCheckout: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#2563EB]"
                />
                <span>Allow instant guest checkout with BD phone verification</span>
              </label>
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                <span>Storefront Maintenance Gate</span>
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.maintenance.enabled}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      maintenance: { ...settings.maintenance, enabled: e.target.checked },
                    })
                  }
                  className="accent-[#DC2626]"
                />
                <span className={settings.maintenance.enabled ? 'text-[#DC2626]' : 'text-[#64748B]'}>
                  {settings.maintenance.enabled ? 'Maintenance ACTIVE' : 'Live Storefront'}
                </span>
              </label>
            </div>
            <input
              type="text"
              value={settings.maintenance.titleEn}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maintenance: { ...settings.maintenance, titleEn: e.target.value },
                })
              }
              placeholder="Maintenance Title (EN)"
              className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
            />
            <textarea
              rows={2}
              value={settings.maintenance.messageEn}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maintenance: { ...settings.maintenance, messageEn: e.target.value },
                })
              }
              className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
            />
            <button
              type="submit"
              disabled={busyId === 'sys-save'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer"
            >
              Save Security &amp; Maintenance
            </button>
          </section>
        </form>
      )}

      {/* TAB 3: Backup, Restore & WP Import */}
      {subTab === 'backup-import' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Full Store JSON Backup &amp; Restore</span>
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Export all products, orders, customers, couriers, Studio designs, CMS entities, and RBAC configurations in a single portable JSON snapshot.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busyId === 'backup-export'}
                onClick={() => void handleExportBackup()}
                className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Full JSON Backup</span>
              </button>

              <label className="h-9 px-4 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore from JSON File</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFile}
                  className="sr-only"
                />
              </label>
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">WordPress WXR &amp; WooCommerce Migration</h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Import WordPress XML exports (baharimart.WordPress.2026-12-06.xml) or bulk WooCommerce REST JSON payloads directly into BahariMart.
            </p>
            <button
              type="button"
              onClick={() => onOpenTab('migration')}
              className="h-9 px-4 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] rounded text-xs font-medium cursor-pointer"
            >
              Open WP / Woo Importer Workspace
            </button>
          </section>

          <section className="lg:col-span-2 bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Legacy-to-Canonical Data Consolidation (Idempotent)
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                  Normalize legacy attributes into canonical PIM attributes, verify multi-variant products, sync canonical Business Branding, and audit media references without losing existing slugs or order records.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === 'consolidation-dry' || busyId === 'consolidation-commit'}
                  onClick={() => void handleConsolidation(true)}
                  className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] rounded text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyId === 'consolidation-dry' ? 'Checking...' : 'Preview Dry Run'}
                </button>
                <button
                  type="button"
                  disabled={busyId === 'consolidation-dry' || busyId === 'consolidation-commit'}
                  onClick={() => void handleConsolidation(false)}
                  className="h-9 px-4 bg-[#14532D] hover:bg-[#0F3F22] text-white rounded text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyId === 'consolidation-commit' ? 'Migrating...' : 'Run Idempotent Consolidation'}
                </button>
              </div>
            </div>

            {consolidationReport && (
              <div className="p-3.5 bg-[#FAFAF8] border border-[#E5E4DF] rounded-md text-xs space-y-1.5">
                <p className="font-semibold text-[#0F172A]">
                  {consolidationReport.dryRun ? 'Dry-Run Parity Report' : 'Committed Consolidation Summary'}
                </p>
                <p className="font-mono-tabular text-[#475569]">
                  Attributes: {consolidationReport.summary.attributes.migrated} migrated ({consolidationReport.summary.attributes.alreadyCanonical} already canonical) ·
                  Promotions: {consolidationReport.summary.promotions.migrated} migrated ({consolidationReport.summary.promotions.alreadyCanonical} already canonical) ·
                  Redirects: {consolidationReport.summary.redirects.migrated} migrated ({consolidationReport.summary.redirects.alreadyCanonical} already canonical)
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Health, Cache & Cron */}
      {subTab === 'health-cron' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E6EAF2] rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Runtime Health, Cache &amp; Background Queue</h2>
              <p className="text-xs font-mono-tabular text-[#64748B] mt-1">
                Cache Entries: {overview.cacheStats.entries} · Hits: {overview.cacheStats.hits} · Misses:{' '}
                {overview.cacheStats.misses} · Pending Jobs: {overview.metrics.pendingJobs}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyId === 'cache-purge'}
                onClick={() => void handlePurgeCache()}
                className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Purge Catalog Cache</span>
              </button>
              <button
                type="button"
                disabled={busyId === 'cron-run'}
                onClick={() => void handleRunCron()}
                className="h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Execute Cron Batch</span>
              </button>
              <button
                type="button"
                onClick={() => void onRefresh()}
                className="h-9 px-3 bg-white border border-[#E6EAF2] rounded text-xs font-medium text-[#334155] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Job Type</th>
                  <th className="py-3 px-4 font-semibold">Idempotency Key</th>
                  <th className="py-3 px-4 font-semibold">Attempts</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.jobs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-[#64748B]">
                      No background jobs queued.
                    </td>
                  </tr>
                ) : (
                  overview.jobs.map((job) => (
                    <tr key={job.id}>
                      <td className="py-2.5 px-4 font-mono-tabular font-medium text-[#0F172A]">
                        {job.type}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#64748B]">
                        {job.idempotencyKey}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular">
                        {job.attempts}/{job.maxAttempts}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#10B981]">{job.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 5: Help & Support Center */}
      {subTab === 'help' && (
        <div className="space-y-4">
          <input
            type="search"
            value={helpQuery}
            onChange={(e) => setHelpQuery(e.target.value)}
            placeholder="Search documentation (e.g. SteadFast, Studio, Backup, Zones)..."
            className="w-full sm:w-96 h-9 px-3 bg-white border border-[#CBD5E1] rounded text-xs"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {HELP_ARTICLES.filter((a) => {
              const q = helpQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                a.title.toLowerCase().includes(q) ||
                a.summary.toLowerCase().includes(q) ||
                a.category.toLowerCase().includes(q)
              );
            }).map((article) => (
              <section
                key={article.id}
                className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-2.5 text-xs"
              >
                <p className="text-[11px] font-semibold text-[#2563EB] uppercase tracking-wider">
                  {article.category}
                </p>
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                  <span>{article.title}</span>
                </h2>
                <p className="text-[#475569] leading-relaxed">{article.summary}</p>
                <ol className="list-decimal list-inside space-y-1 text-[#334155] pt-1">
                  {article.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
