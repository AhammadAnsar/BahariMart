import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  SearchCheck,
  Trash2,
} from 'lucide-react';
import type { AdminOverviewPayload, SeoConfig } from '../../types/commerce';
import { createDefaultSeoConfig, type SeoAuditReport } from '../../shared/seoAndMarketing';
import { api } from '../../lib/api';

interface AdminSeoAiViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type SeoTab = 'meta' | 'crawl' | 'redirects' | 'audit' | 'ai';

export function AdminSeoAiView({
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminSeoAiViewProps) {
  const [subTab, setSubTab] = useState<SeoTab>('meta');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seoConfig, setSeoConfig] = useState<SeoConfig>(
    () => overview.seoConfig ?? createDefaultSeoConfig()
  );

  // Redirections
  const [srcPath, setSrcPath] = useState('');
  const [dstPath, setDstPath] = useState('');
  const [statusCode, setStatusCode] = useState<301 | 302>(301);

  // Live SEO Audit & Crawler Previews
  const [auditReport, setAuditReport] = useState<SeoAuditReport | null>(null);
  const [crawlPreviews, setCrawlPreviews] = useState<{
    sitemapXml: string;
    robotsTxt: string;
    llmsTxt: string;
  } | null>(null);

  // AI Content Assistant
  const [aiProductId, setAiProductId] = useState('');
  const [aiTopic, setAiTopic] = useState('');
  const [aiLang, setAiLang] = useState<'en' | 'bn' | 'bilingual'>('bilingual');
  const [aiResult, setAiResult] = useState<{ output: string; model: string; generatedAt: string } | null>(
    null
  );

  useEffect(() => {
    if (overview.seoConfig) {
      setSeoConfig(overview.seoConfig);
    }
  }, [overview.seoConfig]);

  const redirections = overview.redirections ?? [];

  const handleSaveSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('seo-save');
    try {
      await api.updateSeoConfig(seoConfig);
      onNotice('Saved global SEO, Schema JSON-LD, Search Console, and AI crawler settings.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save SEO config');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunAudit = async () => {
    setBusyId('seo-audit');
    try {
      const res = await api.runSeoAudit();
      setAuditReport(res.audit);
      setCrawlPreviews(res.previews);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to run SEO audit');
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    if ((subTab === 'audit' || subTab === 'crawl') && !auditReport) {
      void handleRunAudit();
    }
  }, [subTab]);

  const handleAddRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcPath.trim() || !dstPath.trim()) return;
    setBusyId('redir-add');
    try {
      await api.createRedirection({
        sourcePath: srcPath.trim(),
        targetPath: dstPath.trim(),
        statusCode,
      });
      setSrcPath('');
      setDstPath('');
      onNotice('Added live URL redirection rule.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create redirection rule');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunAiAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiProductId && !aiTopic.trim()) {
      onError('Select a product or enter a topic to generate SEO copy.');
      return;
    }
    setBusyId('seo-ai');
    try {
      const res = await api.runSeoAiAssist({
        productId: aiProductId || undefined,
        customTopic: aiTopic.trim() || undefined,
        targetLanguage: aiLang,
      });
      setAiResult(res);
      onNotice(`Generated bilingual SEO kit via ${res.model}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AI Content Assistant failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">SEO &amp; AI Visibility</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Titles &amp; Meta, JSON-LD Schema, live XML Sitemap, robots.txt, llms.txt, 301/302 redirections, SEO audit, and AI Content Assistant.
          </p>
        </div>
        <button
          type="button"
          disabled={busyId === 'seo-audit'}
          onClick={() => void handleRunAudit()}
          className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Run Live Audit</span>
        </button>
      </div>

      {/* Sub-navigation */}
      <div
        role="tablist"
        aria-label="SEO and AI tabs"
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
      >
        {(
          [
            { id: 'meta', label: 'Meta, Schema & Search Console' },
            { id: 'crawl', label: 'Sitemap, Robots & llms.txt' },
            { id: 'redirects', label: `Redirections (${redirections.length})` },
            { id: 'audit', label: 'SEO Audit & Internal Links' },
            { id: 'ai', label: 'AI Content Assistant' },
          ] as Array<{ id: SeoTab; label: string }>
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

      {/* TAB 1: Meta & Schema */}
      {subTab === 'meta' && (
        <form onSubmit={handleSaveSeo} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Titles, Canonical &amp; Meta Tags</h2>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Canonical Base URL
              </label>
              <input
                type="url"
                value={seoConfig.canonicalBaseUrl}
                onChange={(e) => setSeoConfig({ ...seoConfig, canonicalBaseUrl: e.target.value })}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Page Title Template
              </label>
              <input
                type="text"
                value={seoConfig.siteTitleTemplate}
                onChange={(e) => setSeoConfig({ ...seoConfig, siteTitleTemplate: e.target.value })}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Default Meta Description (English)
              </label>
              <textarea
                rows={2}
                value={seoConfig.defaultMetaDescEn}
                onChange={(e) => setSeoConfig({ ...seoConfig, defaultMetaDescEn: e.target.value })}
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Default Meta Description (Bangla)
              </label>
              <textarea
                rows={2}
                value={seoConfig.defaultMetaDescBn}
                onChange={(e) => setSeoConfig({ ...seoConfig, defaultMetaDescBn: e.target.value })}
                className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Schema JSON-LD, Search Console &amp; AI Summary
              </h2>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seoConfig.enableJsonLdProduct}
                    onChange={(e) =>
                      setSeoConfig({ ...seoConfig, enableJsonLdProduct: e.target.checked })
                    }
                    className="accent-[#2563EB]"
                  />
                  <span>Product / Book JSON-LD</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={seoConfig.enableJsonLdOrganization}
                    onChange={(e) =>
                      setSeoConfig({ ...seoConfig, enableJsonLdOrganization: e.target.checked })
                    }
                    className="accent-[#2563EB]"
                  />
                  <span>Organization JSON-LD</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Google Site Verification Token
                  </label>
                  <input
                    type="text"
                    value={seoConfig.googleSiteVerification}
                    onChange={(e) =>
                      setSeoConfig({ ...seoConfig, googleSiteVerification: e.target.value })
                    }
                    placeholder="Verification token"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Bing Webmaster Verification
                  </label>
                  <input
                    type="text"
                    value={seoConfig.bingSiteVerification}
                    onChange={(e) =>
                      setSeoConfig({ ...seoConfig, bingSiteVerification: e.target.value })
                    }
                    placeholder="Optional Bing code"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  AI Visibility Summary (/llms.txt)
                </label>
                <textarea
                  rows={3}
                  value={seoConfig.llmsTxtSummary}
                  onChange={(e) => setSeoConfig({ ...seoConfig, llmsTxtSummary: e.target.value })}
                  className="w-full p-2.5 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyId === 'seo-save'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium self-start cursor-pointer"
            >
              Save SEO &amp; Schema Config
            </button>
          </section>
        </form>
      )}

      {/* TAB 2: Live Sitemap, Robots & llms.txt */}
      {subTab === 'crawl' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[
            { title: 'XML Sitemap', path: '/sitemap.xml', content: crawlPreviews?.sitemapXml },
            { title: 'Robots Directives', path: '/robots.txt', content: crawlPreviews?.robotsTxt },
            { title: 'AI Crawler llms.txt', path: '/llms.txt', content: crawlPreviews?.llmsTxt },
          ].map((item) => (
            <section
              key={item.path}
              className="bg-white border border-[#E6EAF2] rounded-md p-4 space-y-3 flex flex-col"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#0F172A]">{item.title}</h2>
                <a
                  href={item.path}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-mono-tabular text-[#2563EB] inline-flex items-center gap-1 hover:underline"
                >
                  <span>{item.path}</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
              <pre className="flex-1 max-h-72 overflow-auto p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-[11px] font-mono-tabular text-[#334155] whitespace-pre-wrap">
                {item.content || 'Loading preview...'}
              </pre>
            </section>
          ))}
        </div>
      )}

      {/* TAB 3: Redirections Manager */}
      {subTab === 'redirects' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddRedirect}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Source Path
              </label>
              <input
                type="text"
                required
                value={srcPath}
                onChange={(e) => setSrcPath(e.target.value)}
                placeholder="/old-honey-offer"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Target Path
              </label>
              <input
                type="text"
                required
                value={dstPath}
                onChange={(e) => setDstPath(e.target.value)}
                placeholder="/physical"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                HTTP Status
              </label>
              <select
                value={statusCode}
                onChange={(e) => setStatusCode(Number(e.target.value) as 301 | 302)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value={301}>301 Permanent</option>
                <option value={302}>302 Temporary</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busyId === 'redir-add'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Redirect</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">From</th>
                  <th className="py-3 px-4 font-semibold">To</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold text-right">Hits</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {redirections.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-[#64748B]">
                      No URL redirections configured yet.
                    </td>
                  </tr>
                ) : (
                  redirections.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-mono-tabular text-[#0F172A]">{r.sourcePath}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#2563EB]">{r.targetPath}</td>
                      <td className="py-3 px-4 font-mono-tabular">{r.statusCode}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{r.hits}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void api.updateRedirection(r.id, !r.active).then(onRefresh)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                            r.active
                              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                              : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                          }`}
                        >
                          {r.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void api.deleteRedirection(r.id).then(onRefresh)}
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

      {/* TAB 4: SEO Audit & Internal Linking */}
      {subTab === 'audit' && (
        <div className="space-y-5">
          {auditReport && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
                  <span className="text-xs text-[#64748B]">Overall SEO Score</span>
                  <p className="text-2xl font-semibold text-[#2563EB] font-mono-tabular mt-1">
                    {auditReport.score} / 100
                  </p>
                </div>
                <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
                  <span className="text-xs text-[#64748B]">Entities Audited</span>
                  <p className="text-2xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                    {auditReport.checkedCount}
                  </p>
                </div>
                <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
                  <span className="text-xs text-[#64748B]">Critical Errors</span>
                  <p className="text-2xl font-semibold text-[#DC2626] font-mono-tabular mt-1">
                    {auditReport.errorsCount}
                  </p>
                </div>
                <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
                  <span className="text-xs text-[#64748B]">Warnings</span>
                  <p className="text-2xl font-semibold text-[#D97706] font-mono-tabular mt-1">
                    {auditReport.warningsCount}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                    <SearchCheck className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>SEO Issues &amp; Recommendations</span>
                  </h2>
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {auditReport.issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="p-3 border border-[#E6EAF2] rounded text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0F172A]">{issue.entityTitle}</span>
                          <span
                            className={`uppercase text-[10px] font-semibold ${
                              issue.severity === 'error'
                                ? 'text-[#DC2626]'
                                : issue.severity === 'warning'
                                  ? 'text-[#D97706]'
                                  : 'text-[#2563EB]'
                            }`}
                          >
                            {issue.severity}
                          </span>
                        </div>
                        <p className="text-[#475569]">{issue.message}</p>
                        <p className="text-[11px] text-[#64748B]">{issue.recommendation}</p>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
                    <span>Internal Linking Opportunities</span>
                  </h2>
                  {auditReport.internalLinkSuggestions.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      All matching blog-to-product keywords are already linked.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {auditReport.internalLinkSuggestions.map((link, idx) => (
                        <div
                          key={idx}
                          className="p-3 border border-[#E6EAF2] rounded text-xs space-y-1"
                        >
                          <p className="text-[#0F172A] font-semibold">{link.fromTitle}</p>
                          <p className="text-[#475569]">
                            Link keyword <strong>“{link.matchedKeyword}”</strong> →{' '}
                            <span className="font-mono-tabular text-[#2563EB]">
                              {link.suggestedTargetPath}
                            </span>
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: AI Content Assistant */}
      {subTab === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleRunAiAssist}
            className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Server-Side AI SEO Content Assistant</span>
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Generate search-optimized titles, meta descriptions, keyword tags, and FAQ snippets directly from your catalog using server-side Gemini.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Select Catalog Product (Optional)
              </label>
              <select
                value={aiProductId}
                onChange={(e) => setAiProductId(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="">-- Or write custom topic below --</option>
                {overview.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titleEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Custom Topic / Campaign Focus
              </label>
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="e.g. Sundarbans Raw Honey winter health benefits in Bangladesh"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Output Language</label>
              <select
                value={aiLang}
                onChange={(e) => setAiLang(e.target.value as 'en' | 'bn' | 'bilingual')}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="bilingual">Bilingual (Bangla + English)</option>
                <option value="en">English Only</option>
                <option value="bn">Bangla Only</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busyId === 'seo-ai'}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {busyId === 'seo-ai' ? 'Generating SEO Copy...' : 'Generate SEO Copy'}
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Generated SEO Output</h2>
            {aiResult ? (
              <div className="space-y-2">
                <p className="text-[11px] font-mono-tabular text-[#64748B]">
                  Model: {aiResult.model} · {new Date(aiResult.generatedAt).toLocaleString('en-GB')}
                </p>
                <pre className="p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs text-[#0F172A] whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
                  {aiResult.output}
                </pre>
              </div>
            ) : (
              <div className="p-6 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-xs text-[#64748B] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Select a product or topic on the left and click Generate SEO Copy. Requires server{' '}
                  <span className="font-mono-tabular">GEMINI_API_KEY</span> environment variable.
                </span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
