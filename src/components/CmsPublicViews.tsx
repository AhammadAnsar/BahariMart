import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Hash,
  MessageSquare,
  Send,
  Sparkles,
  Tag,
  User,
} from 'lucide-react';
import type { Language, ProductRecord } from '../shared/commerce';
import type {
  EventRecord,
  OfferRecord,
  PageRecord,
  PostRecord,
  PublicCmsPayload,
} from '../shared/cms';
import type { AppRoute } from '../shared/router';
import {
  formatCurrencyBdt,
  formatDateLocalized,
  formatNumber,
  formatPercent,
} from '../shared/localeFormat';
import { api, type PublicStudioPayload } from '../lib/api';
import { AppLink } from './AppLink';
import { ProductCard } from './ProductCard';
import { StorefrontSubnav, type CategorySummary } from './StorefrontSubnav';

interface PublicSellerItem {
  id: string;
  slug: string;
  storeName: string;
  storeNameBn: string;
  city: string;
  verified: boolean;
}

interface CmsCommonProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  categories: CategorySummary[];
  cms: PublicCmsPayload;
  onNavigate: (route: AppRoute) => void;
}

function formatIsoDate(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '';
  return formatDateLocalized(iso, lang);
}

function renderSafeParagraphs(content: string): string[] {
  return content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function BlogArchiveView({
  lang,
  onToggleLang,
  categories,
  cms,
  onNavigate,
}: CmsCommonProps) {
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');

  const tagMap = useMemo(() => new Map(cms.tags.map((t) => [t.id, t])), [cms.tags]);
  const topicMap = useMemo(() => new Map(cms.topics.map((t) => [t.id, t])), [cms.topics]);

  const filteredPosts = useMemo(() => {
    if (selectedTopicId === 'all') return cms.posts;
    return cms.posts.filter((p) => p.topicIds.includes(selectedTopicId));
  }, [cms.posts, selectedTopicId]);

  return (
    <main className="pb-16 bg-[#FAFAFA] min-h-screen">
      <StorefrontSubnav
        lang={lang}
        onToggleLang={onToggleLang}
        categories={categories}
        activeCategorySlug="all"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-500">
          <AppLink to={{ kind: 'home' }} onNavigate={onNavigate} className="hover:text-zinc-900">
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold">
            {lang === 'bn' ? 'ব্লগ ও গাইড' : 'Journal & Guides'}
          </span>
        </nav>

        <section className="bg-white border border-zinc-200/80 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-zinc-900">
              {lang === 'bn' ? 'বাহারিমার্ট ব্লগ' : 'BahariMart Journal'}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500">
              {lang === 'bn'
                ? 'খাঁটি পণ্য, বই ও দরকারি গাইড।'
                : 'Guides on authentic products, books, and essentials.'}
            </p>
          </div>
          {cms.topics.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="blog-topic-filter" className="text-xs text-zinc-500 shrink-0">
                {lang === 'bn' ? 'টপিক:' : 'Topic:'}
              </label>
              <select
                id="blog-topic-filter"
                value={selectedTopicId}
                onChange={(e) => setSelectedTopicId(e.target.value)}
                className="h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs font-medium text-zinc-900 focus:outline-none focus:border-zinc-900"
              >
                <option value="all">{lang === 'bn' ? 'সব টপিক' : 'All Topics'}</option>
                {cms.topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {lang === 'bn' ? topic.titleBn : topic.titleEn}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {filteredPosts.length === 0 ? (
          <section className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-2">
            <BookOpen className="w-7 h-7 text-zinc-400 mx-auto" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-zinc-900">
              {lang === 'bn' ? 'কোনো প্রকাশিত পোস্ট নেই' : 'No published posts yet'}
            </h2>
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPosts.map((post) => {
              const title = lang === 'bn' ? post.titleBn : post.titleEn;
              const excerpt = lang === 'bn' ? post.excerptBn : post.excerptEn;
              const firstTopic = post.topicIds.map((id) => topicMap.get(id)).find(Boolean);
              const postTags = post.tagIds
                .map((id) => tagMap.get(id))
                .filter((t): t is NonNullable<typeof t> => Boolean(t));

              return (
                <article
                  key={post.id}
                  className="bg-white border border-zinc-200/80 rounded-2xl overflow-hidden flex flex-col hover:border-zinc-400 transition-colors"
                >
                  {post.coverImage && (
                    <AppLink
                      to={{ kind: 'post', slug: post.slug }}
                      onNavigate={onNavigate}
                      className="block aspect-[16/9] bg-zinc-50 overflow-hidden"
                    >
                      <img
                        src={post.coverImage}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </AppLink>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-500">
                        {firstTopic && (
                          <AppLink
                            to={{ kind: 'topic', slug: firstTopic.slug }}
                            onNavigate={onNavigate}
                            className="font-semibold text-zinc-900 hover:underline"
                          >
                            {lang === 'bn' ? firstTopic.titleBn : firstTopic.titleEn}
                          </AppLink>
                        )}
                        {firstTopic && <span aria-hidden="true">·</span>}
                        <span>{formatIsoDate(post.publishedAt || post.createdAt, lang)}</span>
                      </div>

                      <h2 className="font-editorial text-base sm:text-lg font-bold text-zinc-900 leading-snug">
                        <AppLink
                          to={{ kind: 'post', slug: post.slug }}
                          onNavigate={onNavigate}
                          className="hover:underline"
                        >
                          {title}
                        </AppLink>
                      </h2>
                      <p className="text-xs text-zinc-500 leading-relaxed line-clamp-3">
                        {excerpt}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-500 truncate">
                        {post.authorName}
                        {postTags.length > 0 &&
                          ` · #${lang === 'bn' ? postTags[0].nameBn : postTags[0].nameEn}`}
                      </span>
                      <AppLink
                        to={{ kind: 'post', slug: post.slug }}
                        onNavigate={onNavigate}
                        className="inline-flex items-center gap-1 font-semibold text-zinc-900 hover:underline shrink-0"
                      >
                        <span>{lang === 'bn' ? 'পড়ুন' : 'Read'}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </AppLink>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}

interface PostDetailViewProps extends CmsCommonProps {
  slug: string;
  allProducts: ProductRecord[];
  sellers: PublicSellerItem[];
  recentlyAddedKey: string | null;
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onBuyNow: (product: ProductRecord, variantId: string) => void;
}

export function PostDetailView({
  slug,
  lang,
  onToggleLang,
  categories,
  cms,
  allProducts,
  sellers,
  recentlyAddedKey,
  onNavigate,
  onAddToCart,
  onBuyNow,
}: PostDetailViewProps) {
  const post: PostRecord | undefined = cms.posts.find((p) => p.slug === slug);

  const sellerSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.slug);
    return map;
  }, [sellers]);

  const linkedTags = useMemo(() => {
    if (!post) return [];
    const set = new Set(post.tagIds);
    return cms.tags.filter((t) => set.has(t.id));
  }, [post, cms.tags]);

  const linkedTopics = useMemo(() => {
    if (!post) return [];
    const set = new Set(post.topicIds);
    return cms.topics.filter((t) => set.has(t.id));
  }, [post, cms.topics]);

  const relatedProducts = useMemo(() => {
    if (!post) return [];
    const idSet = new Set(post.relatedProductIds);
    return allProducts.filter((p) => idSet.has(p.id));
  }, [post, allProducts]);

  const [postComments, setPostComments] = useState<
    Array<{
      id: string;
      authorName: string;
      content: string;
      replyText: string;
      createdAt: string;
    }>
  >([]);
  const [cmtAuthor, setCmtAuthor] = useState('');
  const [cmtEmail, setCmtEmail] = useState('');
  const [cmtText, setCmtText] = useState('');
  const [cmtBusy, setCmtBusy] = useState(false);
  const [cmtNotice, setCmtNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!post?.id) return;
    let cancelled = false;
    setPostComments([]);
    setCmtNotice(null);
    api
      .getPublicComments('post', post.id)
      .then((res) => {
        if (!cancelled) setPostComments(res.comments);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [post?.id]);

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    const author = cmtAuthor.trim();
    const text = cmtText.trim();
    if (author.length < 2 || text.length < 4) return;
    setCmtBusy(true);
    setCmtNotice(null);
    try {
      const res = await api.submitPublicComment({
        targetType: 'post',
        targetId: post.id,
        authorName: author,
        authorEmail: cmtEmail.trim() || undefined,
        content: text,
      });
      setCmtAuthor('');
      setCmtEmail('');
      setCmtText('');
      if (res.comment.status === 'APPROVED') {
        setPostComments((prev) => [res.comment, ...prev]);
        setCmtNotice(
          lang === 'bn' ? 'আপনার মন্তব্যটি প্রকাশিত হয়েছে।' : 'Your comment has been published.'
        );
      } else {
        setCmtNotice(
          lang === 'bn'
            ? 'আপনার মন্তব্যটি জমা হয়েছে — অনুমোদনের পর এখানে প্রকাশিত হবে।'
            : 'Thank you! Your comment has been submitted for moderation.'
        );
      }
    } catch {
      setCmtNotice(
        lang === 'bn'
          ? 'মন্তব্য জমা দেওয়া যায়নি। আবার চেষ্টা করুন।'
          : 'Unable to submit your comment right now.'
      );
    } finally {
      setCmtBusy(false);
    }
  };

  return (
    <main className="pb-16 bg-[#FAFAFA] min-h-screen">
      <StorefrontSubnav
        lang={lang}
        onToggleLang={onToggleLang}
        categories={categories}
        activeCategorySlug="all"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          <AppLink to={{ kind: 'home' }} onNavigate={onNavigate} className="hover:text-zinc-900">
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <AppLink to={{ kind: 'blog' }} onNavigate={onNavigate} className="hover:text-zinc-900">
            {lang === 'bn' ? 'ব্লগ' : 'Blog'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold truncate max-w-[260px] sm:max-w-lg">
            {post ? (lang === 'bn' ? post.titleBn : post.titleEn) : slug}
          </span>
        </nav>

        {!post ? (
          <section className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-3">
            <h1 className="font-editorial text-xl font-bold text-zinc-900">
              {lang === 'bn' ? 'পোস্টটি খুঁজে পাওয়া যায়নি' : 'Post not found'}
            </h1>
            <AppLink
              to={{ kind: 'blog' }}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 text-white text-xs font-semibold rounded-lg"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'সব পোস্টে ফিরুন' : 'Back to Blog'}</span>
            </AppLink>
          </section>
        ) : (
          <>
            <article className="bg-white border border-zinc-200/80 rounded-2xl overflow-hidden">
              {post.coverImage && (
                <div className="aspect-[21/8] max-h-[380px] w-full bg-zinc-50 overflow-hidden border-b border-zinc-200/80">
                  <img
                    src={post.coverImage}
                    alt={lang === 'bn' ? post.titleBn : post.titleEn}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-5 sm:p-8 max-w-3xl mx-auto space-y-5">
                <div className="space-y-2.5 border-b border-zinc-100 pb-5">
                  {linkedTopics.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-600">
                      {linkedTopics.map((topic, idx) => (
                        <span key={topic.id} className="inline-flex items-center gap-2">
                          {idx > 0 && <span className="text-zinc-300">·</span>}
                          <AppLink
                            to={{ kind: 'topic', slug: topic.slug }}
                            onNavigate={onNavigate}
                            className="hover:text-zinc-900 hover:underline"
                          >
                            {lang === 'bn' ? topic.titleBn : topic.titleEn}
                          </AppLink>
                        </span>
                      ))}
                    </div>
                  )}

                  <h1
                    className="font-editorial text-2xl sm:text-3xl font-bold text-zinc-900 leading-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    {lang === 'bn' ? post.titleBn : post.titleEn}
                  </h1>

                  <p className="text-sm text-zinc-500 leading-relaxed">
                    {lang === 'bn' ? post.excerptBn : post.excerptEn}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                      <span>{post.authorName}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                      <span>{formatIsoDate(post.publishedAt || post.createdAt, lang)}</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-4 text-sm sm:text-[15px] text-zinc-800 leading-7">
                  {renderSafeParagraphs(lang === 'bn' ? post.contentBn : post.contentEn).map(
                    (para, idx) => (
                      <p key={idx}>{para}</p>
                    )
                  )}
                </div>

                {linkedTags.length > 0 && (
                  <div className="pt-5 border-t border-zinc-100 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500">
                    <Hash className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    {linkedTags.map((tag) => (
                      <AppLink
                        key={tag.id}
                        to={{ kind: 'tag', slug: tag.slug }}
                        onNavigate={onNavigate}
                        className="hover:text-zinc-900 transition-colors"
                      >
                        #{lang === 'bn' ? tag.nameBn : tag.nameEn}
                      </AppLink>
                    ))}
                  </div>
                )}
              </div>
            </article>

            {relatedProducts.length > 0 && (
              <section className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-zinc-900">
                  {lang === 'bn' ? 'আর্টিকেলে উল্লিখিত পণ্য' : 'Featured Products'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                  {relatedProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      sellerSlug={sellerSlugById.get(product.sellerId)}
                      lang={lang}
                      recentlyAddedKey={recentlyAddedKey}
                      onNavigate={onNavigate}
                      onAddToCart={onAddToCart}
                      onBuyNow={onBuyNow}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Persisted Reader Discussion */}
            <section className="bg-white border border-zinc-200/80 rounded-2xl p-5 sm:p-8 max-w-3xl mx-auto space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3.5">
                <h2 className="font-editorial text-lg font-bold text-zinc-900 inline-flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-zinc-700" aria-hidden="true" />
                  <span>
                    {lang === 'bn' ? 'পাঠকদের মন্তব্য' : 'Reader Comments'} ({postComments.length})
                  </span>
                </h2>
              </div>

              <form onSubmit={handleCommentSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="post-cmt-name" className="block text-xs font-medium text-zinc-700 mb-1">
                      {lang === 'bn' ? 'আপনার নাম *' : 'Your Name *'}
                    </label>
                    <input
                      id="post-cmt-name"
                      type="text"
                      required
                      minLength={2}
                      value={cmtAuthor}
                      onChange={(e) => setCmtAuthor(e.target.value)}
                      placeholder={lang === 'bn' ? 'পূর্ণ নাম' : 'Full name'}
                      className="w-full h-9 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="post-cmt-email" className="block text-xs font-medium text-zinc-700 mb-1">
                      {lang === 'bn' ? 'ইমেইল (ঐচ্ছিক)' : 'Email (optional)'}
                    </label>
                    <input
                      id="post-cmt-email"
                      type="email"
                      value={cmtEmail}
                      onChange={(e) => setCmtEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-9 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="post-cmt-text" className="block text-xs font-medium text-zinc-700 mb-1">
                    {lang === 'bn' ? 'মন্তব্য *' : 'Comment *'}
                  </label>
                  <textarea
                    id="post-cmt-text"
                    rows={3}
                    required
                    minLength={4}
                    value={cmtText}
                    onChange={(e) => setCmtText(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'এই আর্টিকেল সম্পর্কে আপনার মতামত লিখুন...'
                        : 'Share your thoughts on this article...'
                    }
                    className="w-full p-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cmtBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{cmtBusy ? '...' : lang === 'bn' ? 'মন্তব্য পাঠান' : 'Post Comment'}</span>
                </button>
              </form>

              {cmtNotice && (
                <div className="p-3 bg-zinc-50 border border-zinc-200/80 rounded-xl text-xs text-zinc-700">
                  {cmtNotice}
                </div>
              )}

              {postComments.length === 0 ? (
                <p className="text-xs text-zinc-500 py-2">
                  {lang === 'bn'
                    ? 'এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনি করুন।'
                    : 'No comments yet. Be the first to join the discussion.'}
                </p>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {postComments.map((c) => (
                    <div key={c.id} className="py-3.5 first:pt-0 space-y-1.5 text-xs sm:text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-zinc-900">{c.authorName}</span>
                        <span className="text-[11px] text-zinc-400">
                          {formatIsoDate(c.createdAt, lang)}
                        </span>
                      </div>
                      <p className="text-zinc-700 leading-relaxed">{c.content}</p>
                      {c.replyText && (
                        <div className="mt-2 p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-700">
                          <span className="font-semibold text-zinc-900">
                            {lang === 'bn' ? 'সম্পাদকীয় উত্তর:' : 'Editorial Reply:'}{' '}
                          </span>
                          <span>{c.replyText}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

interface DynamicPageViewProps extends CmsCommonProps {
  slug: string;
  publicStudio?: PublicStudioPayload | null;
}

export function DynamicPageView({
  slug,
  lang,
  onToggleLang,
  categories,
  cms,
  onNavigate,
  publicStudio,
}: DynamicPageViewProps) {
  const page: PageRecord | undefined = cms.pages.find((p) => p.slug === slug);

  const matchedForm = useMemo(() => {
    const forms = publicStudio?.forms ?? [];
    if (forms.length === 0) return null;
    const direct = forms.find((f) => f.slug.toLowerCase() === slug.toLowerCase());
    if (direct) return direct;
    if (/contact|support|help|inquiry|wholesale/i.test(slug)) {
      return forms[0];
    }
    return null;
  }, [publicStudio?.forms, slug]);

  const showProjects = useMemo(() => {
    const projects = publicStudio?.projects ?? [];
    if (projects.length === 0) return [];
    if (/about|story|project|initiative/i.test(slug) || page?.template === 'LANDING') {
      return projects;
    }
    return [];
  }, [publicStudio?.projects, slug, page?.template]);

  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formBusy, setFormBusy] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setFormValues({});
    setFormSuccess(null);
    setFormError(null);
  }, [slug, matchedForm?.id]);

  const handleDynamicFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedForm) return;
    setFormBusy(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      await api.submitPublicForm(matchedForm.slug, formValues);
      setFormValues({});
      setFormSuccess(
        lang === 'bn'
          ? 'আপনার বার্তাটি সফলভাবে জমা হয়েছে।'
          : 'Thank you! Your submission has been received.'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit form');
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <main className="pb-16 bg-[#FAFAFA] min-h-screen">
      <StorefrontSubnav
        lang={lang}
        onToggleLang={onToggleLang}
        categories={categories}
        activeCategorySlug="all"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-500">
          <AppLink to={{ kind: 'home' }} onNavigate={onNavigate} className="hover:text-zinc-900">
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold">
            {page ? (lang === 'bn' ? page.titleBn : page.titleEn) : slug}
          </span>
        </nav>

        {!page ? (
          <section className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-3">
            <h1 className="font-editorial text-xl font-bold text-zinc-900">
              {lang === 'bn' ? 'পেইজটি পাওয়া যায়নি' : 'Page not found'}
            </h1>
            <AppLink
              to={{ kind: 'home' }}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 text-white text-xs font-semibold rounded-lg"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'হোমপেইজে ফিরুন' : 'Return Home'}</span>
            </AppLink>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <article className="lg:col-span-8 bg-white border border-zinc-200/80 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="border-b border-zinc-100 pb-4 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {page.template === 'POLICY'
                      ? lang === 'bn'
                        ? 'নীতিমালা'
                        : 'Policy'
                      : page.template === 'LANDING'
                        ? lang === 'bn'
                          ? 'বিশেষ পেইজ'
                          : 'Featured'
                        : lang === 'bn'
                          ? 'তথ্য'
                          : 'Information'}
                  </span>
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-zinc-900">
                  {lang === 'bn' ? page.titleBn : page.titleEn}
                </h1>
                {(page.subtitleBn || page.subtitleEn) && (
                  <p className="text-sm text-zinc-500">
                    {lang === 'bn' ? page.subtitleBn : page.subtitleEn}
                  </p>
                )}
              </div>

              <div className="space-y-4 text-sm sm:text-[15px] text-zinc-800 leading-7">
                {renderSafeParagraphs(lang === 'bn' ? page.contentBn : page.contentEn).map(
                  (para, idx) => (
                    <p key={idx}>{para}</p>
                  )
                )}
              </div>

              <p className="pt-4 border-t border-zinc-100 text-xs text-zinc-500">
                {lang === 'bn' ? 'সর্বশেষ হালনাগাদ:' : 'Last updated:'}{' '}
                {formatIsoDate(page.updatedAt, lang)}
              </p>

              {/* Dynamic Admin-Configured Form */}
              {matchedForm && (
                <div className="pt-6 border-t border-zinc-100 space-y-4">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-zinc-900">
                      {lang === 'bn' ? matchedForm.titleBn : matchedForm.titleEn}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {lang === 'bn'
                        ? 'নিচের ফর্মটি পূরণ করে আমাদের সরাসরি বার্তা পাঠান।'
                        : 'Complete the form below to reach our team directly.'}
                    </p>
                  </div>

                  {formSuccess && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
                      {formSuccess}
                    </div>
                  )}
                  {formError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                      {formError}
                    </div>
                  )}

                  <form onSubmit={handleDynamicFormSubmit} className="space-y-3">
                    {matchedForm.fields.map((field) => (
                      <div key={field.name}>
                        <label
                          htmlFor={`cms-form-${field.name}`}
                          className="block text-xs font-medium text-zinc-700 mb-1"
                        >
                          {field.label}
                          {field.required ? ' *' : ''}
                        </label>
                        {field.type === 'textarea' ? (
                          <textarea
                            id={`cms-form-${field.name}`}
                            rows={3}
                            required={field.required}
                            value={formValues[field.name] ?? ''}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                            }
                            className="w-full p-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs focus:outline-none"
                          />
                        ) : (
                          <input
                            id={`cms-form-${field.name}`}
                            type={field.type === 'phone' ? 'tel' : field.type}
                            required={field.required}
                            value={formValues[field.name] ?? ''}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                            }
                            className="w-full h-9 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs focus:outline-none"
                          />
                        )}
                      </div>
                    ))}
                    <button
                      type="submit"
                      disabled={formBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {formBusy
                          ? '...'
                          : lang === 'bn'
                            ? 'বার্তা পাঠান'
                            : 'Submit Form'}
                      </span>
                    </button>
                  </form>
                </div>
              )}

              {/* Published Projects / Initiatives */}
              {showProjects.length > 0 && (
                <div className="pt-6 border-t border-zinc-100 space-y-3">
                  <h2 className="font-editorial text-lg font-bold text-zinc-900">
                    {lang === 'bn' ? 'আমাদের উদ্যোগ ও প্রজেক্ট' : 'Featured Initiatives'}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {showProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="p-4 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-1.5"
                      >
                        <p className="text-[11px] font-medium text-zinc-500">{proj.category}</p>
                        <h3 className="text-sm font-semibold text-zinc-900">
                          {lang === 'bn' ? proj.titleBn : proj.titleEn}
                        </h3>
                        <p className="text-xs text-zinc-600 leading-relaxed">
                          {lang === 'bn' ? proj.summaryBn : proj.summaryEn}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>

            <aside className="lg:col-span-4 space-y-4">
              {cms.pages.length > 1 && (
                <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-zinc-900">
                    {lang === 'bn' ? 'অন্যান্য পেইজ' : 'More Pages'}
                  </h2>
                  <ul className="space-y-1.5 text-xs">
                    {cms.pages.map((item) => (
                      <li key={item.id}>
                        <AppLink
                          to={{ kind: 'page', slug: item.slug }}
                          onNavigate={onNavigate}
                          className={`block py-2 px-3 rounded-lg transition-colors ${
                            item.slug === page.slug
                              ? 'bg-zinc-900 text-white font-semibold'
                              : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'
                          }`}
                        >
                          {lang === 'bn' ? item.titleBn : item.titleEn}
                        </AppLink>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

interface OffersPublicViewProps extends CmsCommonProps {
  onApplyPromoCode?: (code: string) => void;
}

export function OffersPublicView({
  lang,
  onToggleLang,
  categories,
  cms,
  onNavigate,
  onApplyPromoCode,
}: OffersPublicViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const eventById = useMemo(
    () => new Map<string, EventRecord>(cms.events.map((e) => [e.id, e])),
    [cms.events]
  );

  const handleCopy = (offer: OfferRecord) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(offer.code).catch(() => {});
    }
    onApplyPromoCode?.(offer.code);
    setCopiedId(offer.id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === offer.id ? null : cur));
    }, 1800);
  };

  return (
    <main className="pb-16 bg-[#FAFAFA] min-h-screen">
      <StorefrontSubnav
        lang={lang}
        onToggleLang={onToggleLang}
        categories={categories}
        activeCategorySlug="all"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-500">
          <AppLink to={{ kind: 'home' }} onNavigate={onNavigate} className="hover:text-zinc-900">
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold">
            {lang === 'bn' ? 'অফার ও কুপন' : 'Offers & Promo Codes'}
          </span>
        </nav>

        <section className="bg-white border border-zinc-200/80 rounded-2xl p-5 sm:p-6">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'চেকআউট ডিসকাউন্ট' : 'Checkout Promotions'}</span>
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-zinc-900 mt-1">
            {lang === 'bn' ? 'সক্রিয় অফার ও কুপন কোড' : 'Active Offers & Voucher Codes'}
          </h1>
        </section>

        {cms.offers.length === 0 ? (
          <section className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-2">
            <Tag className="w-7 h-7 text-zinc-400 mx-auto" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-zinc-900">
              {lang === 'bn' ? 'কোনো সক্রিয় অফার নেই' : 'No active offers right now'}
            </h2>
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cms.offers.map((offer) => {
              const linkedEvent = offer.eventId ? eventById.get(offer.eventId) : undefined;
              const discountText =
                offer.discountType === 'PERCENT'
                  ? `${formatPercent(offer.discountValue, lang)}${
                      offer.maxDiscountBdt
                        ? lang === 'bn'
                          ? ` (সর্বোচ্চ ${formatCurrencyBdt(offer.maxDiscountBdt, 'bn')})`
                          : ` (up to ${formatCurrencyBdt(offer.maxDiscountBdt, 'en')})`
                        : ''
                    }`
                  : formatCurrencyBdt(offer.discountValue, lang);

              const scopeText =
                offer.appliesToProductType === 'book'
                  ? lang === 'bn'
                    ? 'বই ও ই-বুক'
                    : 'Books & E-Books'
                  : offer.appliesToProductType === 'digital'
                    ? lang === 'bn'
                      ? 'ডিজিটাল'
                      : 'Digital'
                    : offer.appliesToProductType === 'physical'
                      ? lang === 'bn'
                        ? 'ফিজিক্যাল'
                        : 'Physical'
                      : lang === 'bn'
                        ? 'সব পণ্য'
                        : 'All Products';

              return (
                <div
                  key={offer.id}
                  className="bg-white border border-zinc-200/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono-tabular text-lg font-bold text-zinc-900">
                        {discountText} {lang === 'bn' ? 'ছাড়' : 'OFF'}
                      </span>
                      <span className="text-[11px] text-zinc-500">{scopeText}</span>
                    </div>
                    <h2 className="font-editorial text-base font-bold text-zinc-900">
                      {lang === 'bn' ? offer.titleBn : offer.titleEn}
                    </h2>
                    <p className="text-xs text-zinc-500 leading-relaxed">
                      {lang === 'bn' ? offer.descriptionBn : offer.descriptionEn}
                    </p>
                    <p className="text-[11px] text-zinc-500 tabular-nums pt-1">
                      {offer.minOrderBdt > 0
                        ? lang === 'bn'
                          ? `ন্যূনতম অর্ডার: ${formatCurrencyBdt(offer.minOrderBdt, 'bn')}`
                          : `Min order: ${formatCurrencyBdt(offer.minOrderBdt, 'en')}`
                        : lang === 'bn'
                          ? 'ন্যূনতম অর্ডার শর্ত নেই'
                          : 'No minimum order'}
                      {offer.usageLimit !== null && (
                        <>
                          {' · '}
                          {lang === 'bn'
                            ? `ব্যবহৃত ${formatNumber(offer.usageCount, 'bn')}/${formatNumber(offer.usageLimit, 'bn')}`
                            : `Used ${offer.usageCount}/${offer.usageLimit}`}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 bg-zinc-50 border border-dashed border-zinc-300 rounded-xl px-3 py-2">
                      <code className="font-mono-tabular text-xs font-bold tracking-wider text-zinc-900">
                        {offer.code}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(offer)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-900 hover:underline cursor-pointer"
                      >
                        {copiedId === offer.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                            <span>{lang === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{lang === 'bn' ? 'কপি' : 'Copy'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    {linkedEvent && (
                      <AppLink
                        to={{ kind: 'event', slug: linkedEvent.slug }}
                        onNavigate={onNavigate}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900"
                      >
                        <span>
                          {lang === 'bn' ? linkedEvent.titleBn : linkedEvent.titleEn}
                        </span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </AppLink>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
