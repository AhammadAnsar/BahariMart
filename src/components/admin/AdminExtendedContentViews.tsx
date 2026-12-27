import { useState } from 'react';
import {
  Briefcase,
  Check,
  Copy,
  FileSpreadsheet,
  ImagePlus,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  FormDefinition,
  ProjectRecord,
} from '../../types/commerce';
import type { AdminTabRoute } from '../../shared/router';
import { api } from '../../lib/api';

export type ExtendedContentSection = 'media' | 'comments' | 'projects' | 'forms';

interface AdminExtendedContentViewsProps {
  section: ExtendedContentSection;
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onOpenTab?: (tab: AdminTabRoute) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminExtendedContentViews({
  section,
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminExtendedContentViewsProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Media Library
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaAlt, setMediaAlt] = useState('');
  const [mediaFolder, setMediaFolder] = useState<'products' | 'editorial' | 'branding' | 'documents'>('products');

  // Comments Moderation
  const [commentFilter, setCommentFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'SPAM'>('ALL');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Projects CRUD
  const [projTitleEn, setProjTitleEn] = useState('');
  const [projTitleBn, setProjTitleBn] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projCategory, setProjCategory] = useState('Institutional Digital Kit');
  const [projSummary, setProjSummary] = useState('');
  const [projUrl, setProjUrl] = useState('/digital');

  // Forms CRUD & Submissions
  const [formsTab, setFormsTab] = useState<'submissions' | 'forms'>('submissions');
  const [formTitleEn, setFormTitleEn] = useState('');
  const [formTitleBn, setFormTitleBn] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formEmail, setFormEmail] = useState('baharimart.sales@gmail.com');
  const [formDesc, setFormDesc] = useState('');

  const mediaAssets = overview.mediaLibrary ?? [];
  const comments = overview.comments ?? [];
  const projects = overview.projects ?? [];
  const forms = overview.cmsForms ?? [];
  const submissions = overview.formSubmissions ?? [];

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      onError('Unable to copy URL to clipboard.');
    }
  };

  const handleMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      onError('Image file exceeds 2.5 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataBase64 = typeof reader.result === 'string' ? reader.result : '';
      if (!dataBase64) return;
      setBusyId('media-upload');
      try {
        await api.uploadMediaAsset({
          filename: file.name,
          dataBase64,
          altText: mediaAlt.trim() || file.name,
          folder: mediaFolder,
        });
        setMediaAlt('');
        onNotice(`Uploaded "${file.name}" to Media Library.`);
        await onRefresh();
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Media upload failed');
      } finally {
        setBusyId(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddExternalMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl.trim()) return;
    setBusyId('media-url');
    try {
      await api.uploadMediaAsset({
        url: mediaUrl.trim(),
        altText: mediaAlt.trim() || 'Storefront asset',
        folder: mediaFolder,
      });
      setMediaUrl('');
      setMediaAlt('');
      onNotice('Added external image asset to Media Library.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register media URL');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMedia = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteMediaAsset(id);
      onNotice('Deleted media asset.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete media asset');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateComment = async (
    id: string,
    payload: { status?: 'APPROVED' | 'PENDING' | 'SPAM'; replyText?: string }
  ) => {
    setBusyId(id);
    try {
      await api.updateComment(id, payload);
      onNotice('Updated comment moderation status.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update comment');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteComment = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteComment(id);
      onNotice('Deleted comment.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete comment');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitleEn.trim()) return;
    setBusyId('proj-create');
    try {
      await api.createProject({
        titleEn: projTitleEn.trim(),
        titleBn: projTitleBn.trim() || projTitleEn.trim(),
        clientName: projClient.trim() || 'Bangladesh Partner',
        category: projCategory.trim(),
        summaryEn: projSummary.trim(),
        summaryBn: projSummary.trim(),
        externalUrl: projUrl.trim() || '/',
        status: 'PUBLISHED',
      });
      setProjTitleEn('');
      setProjTitleBn('');
      setProjClient('');
      setProjSummary('');
      onNotice('Published new portfolio project.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProjectStatus = async (proj: ProjectRecord) => {
    setBusyId(proj.id);
    try {
      await api.updateProject(proj.id, {
        status: proj.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED',
      });
      onNotice(`Project "${proj.titleEn}" status updated.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update project');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProject = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteProject(id);
      onNotice('Deleted project.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete project');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitleEn.trim()) return;
    setBusyId('form-create');
    try {
      await api.createForm({
        titleEn: formTitleEn.trim(),
        titleBn: formTitleBn.trim() || formTitleEn.trim(),
        slug: formSlug.trim() || formTitleEn.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        notifyEmail: formEmail.trim(),
        description: formDesc.trim(),
        submitLabel: 'Submit Form',
        active: true,
        fields: [
          { id: 'f-name', label: 'Full Name', name: 'name', type: 'text', required: true },
          { id: 'f-phone', label: 'Phone Number', name: 'phone', type: 'phone', required: true },
          { id: 'f-msg', label: 'Message', name: 'message', type: 'textarea', required: true },
        ],
      });
      setFormTitleEn('');
      setFormTitleBn('');
      setFormSlug('');
      setFormDesc('');
      onNotice('Created custom form.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create form');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFormActive = async (form: FormDefinition) => {
    setBusyId(form.id);
    try {
      await api.updateForm(form.id, { active: !form.active });
      onNotice(`Form "${form.titleEn}" updated.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update form');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteForm = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteForm(id);
      onNotice('Deleted form.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete form');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmissionStatus = async (
    id: string,
    status: 'NEW' | 'REVIEWED' | 'ARCHIVED'
  ) => {
    setBusyId(id);
    try {
      await api.updateFormSubmission(id, status);
      onNotice(`Submission marked as ${status}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update submission');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* MEDIA LIBRARY */}
      {section === 'media' && (
        <>
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">Media Library</h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Upload local product/editorial images or register CDN asset URLs for reuse across Storefront &amp; CMS.
            </p>
          </div>

          <form
            onSubmit={handleAddExternalMedia}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Image / Asset URL
              </label>
              <input
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Alt Text / Label
              </label>
              <input
                type="text"
                value={mediaAlt}
                onChange={(e) => setMediaAlt(e.target.value)}
                placeholder="Sundarbans honey jar"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Folder
              </label>
              <select
                value={mediaFolder}
                onChange={(e) =>
                  setMediaFolder(e.target.value as 'products' | 'editorial' | 'branding' | 'documents')
                }
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                <option value="products">Products</option>
                <option value="editorial">Editorial</option>
                <option value="branding">Branding</option>
                <option value="documents">Documents</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busyId === 'media-url' || !mediaUrl.trim()}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Register URL</span>
            </button>
            <label className="h-9 px-3 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] rounded text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload File</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleMediaFile}
                className="sr-only"
              />
            </label>
          </form>

          {mediaAssets.length === 0 ? (
            <div className="bg-white border border-[#E6EAF2] rounded-md p-10 text-center text-xs text-[#64748B]">
              No assets uploaded yet. Upload an image or register an image URL above.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {mediaAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden flex flex-col justify-between"
                >
                  <div className="h-36 bg-[#F8FAFC] border-b border-[#E6EAF2] flex items-center justify-center overflow-hidden">
                    <img
                      src={asset.url}
                      alt={asset.altText || asset.filename}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3 space-y-2 text-xs">
                    <p className="font-semibold text-[#0F172A] truncate">{asset.filename}</p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {asset.folder} · {Math.max(1, Math.round(asset.sizeBytes / 1024))} KB
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(asset.id, asset.url)}
                        className="px-2.5 py-1 bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E6EAF2] rounded text-[11px] font-medium text-[#334155] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{copiedId === asset.id ? 'Copied' : 'Copy URL'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === asset.id}
                        onClick={() => void handleDeleteMedia(asset.id)}
                        aria-label={`Delete ${asset.filename}`}
                        className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* COMMENTS MODERATION */}
      {section === 'comments' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">Comments Moderation</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Approve, reply to, or filter reader comments on blog posts and products.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md">
              {(['ALL', 'PENDING', 'APPROVED', 'SPAM'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setCommentFilter(status)}
                  className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                    commentFilter === status
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {comments
              .filter((c) => commentFilter === 'ALL' || c.status === commentFilter)
              .map((c) => (
                <div
                  key={c.id}
                  className="bg-white border border-[#E6EAF2] rounded-md p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#0F172A] flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>{c.authorName}</span>
                        <span className="text-[11px] font-normal text-[#64748B]">
                          on {c.targetType}: {c.targetTitle}
                        </span>
                      </p>
                      <p className="text-[#334155] mt-1.5 leading-relaxed">{c.content}</p>
                    </div>
                    <span
                      className={`font-semibold ${
                        c.status === 'APPROVED'
                          ? 'text-[#10B981]'
                          : c.status === 'PENDING'
                            ? 'text-[#D97706]'
                            : 'text-[#DC2626]'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">
                    <input
                      type="text"
                      value={replyDrafts[c.id] ?? c.replyText}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Write official reply..."
                      className="flex-1 min-w-[200px] h-8 px-2.5 border border-[#CBD5E1] rounded text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() =>
                        void handleModerateComment(c.id, {
                          status: 'APPROVED',
                          replyText: replyDrafts[c.id] ?? c.replyText,
                        })
                      }
                      className="h-8 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded font-medium cursor-pointer"
                    >
                      Approve &amp; Reply
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleModerateComment(c.id, { status: 'SPAM' })}
                      className="h-8 px-2.5 bg-white border border-[#E6EAF2] rounded text-[#475569] cursor-pointer"
                    >
                      Mark Spam
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => void handleDeleteComment(c.id)}
                      className="h-8 px-2.5 bg-white border border-[#FECACA] text-[#DC2626] rounded cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            {comments.filter((c) => commentFilter === 'ALL' || c.status === commentFilter).length === 0 && (
              <div className="bg-white border border-[#E6EAF2] rounded-md p-10 text-center text-xs text-[#64748B]">
                No comments in this moderation view.
              </div>
            )}
          </div>
        </>
      )}

      {/* PROJECTS & CASE STUDIES */}
      {section === 'projects' && (
        <>
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">Projects &amp; Institutional Showcases</h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Highlight institutional deployments, wholesale pantry supply runs, and school digitization projects.
            </p>
          </div>

          <form
            onSubmit={handleCreateProject}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Project Title (EN)
              </label>
              <input
                type="text"
                required
                value={projTitleEn}
                onChange={(e) => setProjTitleEn(e.target.value)}
                placeholder="District Library Book Supply"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Title (BN)
              </label>
              <input
                type="text"
                value={projTitleBn}
                onChange={(e) => setProjTitleBn(e.target.value)}
                placeholder="জেলা লাইব্রেরি বই সরবরাহ"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Client / Partner
              </label>
              <input
                type="text"
                value={projClient}
                onChange={(e) => setProjClient(e.target.value)}
                placeholder="Cumilla Zilla School"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Category
              </label>
              <input
                type="text"
                value={projCategory}
                onChange={(e) => setProjCategory(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Link / Summary
              </label>
              <input
                type="text"
                value={projSummary}
                onChange={(e) => setProjSummary(e.target.value)}
                placeholder="Brief milestone summary"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'proj-create'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Project</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Project</th>
                  <th className="py-3 px-4 font-semibold">Client</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {projects.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>{p.titleEn}</span>
                      </p>
                      <p className="text-[11px] text-[#64748B]">{p.summaryEn}</p>
                    </td>
                    <td className="py-3 px-4 text-[#475569]">{p.clientName}</td>
                    <td className="py-3 px-4 text-[#475569]">{p.category}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleToggleProjectStatus(p)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                          p.status === 'PUBLISHED'
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                        }`}
                      >
                        {p.status}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleDeleteProject(p.id)}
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
        </>
      )}

      {/* FORMS & SUBMISSIONS */}
      {section === 'forms' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">Forms &amp; Submissions</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Build customer inquiry/wholesale forms and manage incoming form submissions.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md">
              <button
                type="button"
                onClick={() => setFormsTab('submissions')}
                className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  formsTab === 'submissions' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
                }`}
              >
                Submissions ({submissions.length})
              </button>
              <button
                type="button"
                onClick={() => setFormsTab('forms')}
                className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  formsTab === 'forms' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
                }`}
              >
                Form Definitions ({forms.length})
              </button>
            </div>
          </div>

          {formsTab === 'submissions' && (
            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[680px]">
                <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Form</th>
                    <th className="py-3 px-4 font-semibold">Submitted Data</th>
                    <th className="py-3 px-4 font-semibold">Received</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {submissions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 px-4 text-center text-[#64748B]">
                        No customer form submissions received yet.
                      </td>
                    </tr>
                  ) : (
                    submissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-semibold text-[#0F172A]">{sub.formTitle}</td>
                        <td className="py-3 px-4 text-[#334155]">
                          {Object.entries(sub.data).map(([k, v]) => (
                            <span key={k} className="inline-block mr-3">
                              <strong className="text-[#64748B]">{k}:</strong> {v}
                            </span>
                          ))}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#64748B]">
                          {new Date(sub.submittedAt).toLocaleString('en-GB')}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={sub.status}
                            disabled={busyId === sub.id}
                            onChange={(e) =>
                              void handleSubmissionStatus(
                                sub.id,
                                e.target.value as 'NEW' | 'REVIEWED' | 'ARCHIVED'
                              )
                            }
                            className="h-8 px-2 border border-[#CBD5E1] rounded bg-white text-xs"
                          >
                            <option value="NEW">NEW</option>
                            <option value="REVIEWED">REVIEWED</option>
                            <option value="ARCHIVED">ARCHIVED</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}

          {formsTab === 'forms' && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateForm}
                className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Form Title (EN)
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitleEn}
                    onChange={(e) => setFormTitleEn(e.target.value)}
                    placeholder="Corporate Bulk Request"
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Slug
                  </label>
                  <input
                    type="text"
                    value={formSlug}
                    onChange={(e) => setFormSlug(e.target.value)}
                    placeholder="corporate-bulk"
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Notify Email
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder="Instructions for users"
                    className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyId === 'form-create'}
                  className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Create Form</span>
                </button>
              </form>

              <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[640px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Form</th>
                      <th className="py-3 px-4 font-semibold">Endpoint Slug</th>
                      <th className="py-3 px-4 font-semibold">Fields</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {forms.map((f) => (
                      <tr key={f.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0F172A]">{f.titleEn}</p>
                          <p className="text-[11px] text-[#64748B]">{f.description}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#475569]">/forms/{f.slug}</td>
                        <td className="py-3 px-4 font-mono-tabular text-[#475569]">
                          {f.fields.length} fields
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            disabled={busyId === f.id}
                            onClick={() => void handleToggleFormActive(f)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                              f.active
                                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                : 'bg-[#F8FAFC] border-[#E6EAF2] text-[#64748B]'
                            }`}
                          >
                            {f.active ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyId === f.id}
                            onClick={() => void handleDeleteForm(f.id)}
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
        </>
      )}
    </div>
  );
}
