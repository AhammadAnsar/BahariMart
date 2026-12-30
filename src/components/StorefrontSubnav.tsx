import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Language, ProductType } from '../shared/commerce';
import type { AppRoute } from '../shared/router';
import { t } from '../i18n/copy';

export interface CategorySummary {
  id?: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  count: number;
  parentId?: string | null;
  imageUrl?: string | null;
}

interface StorefrontSubnavProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  categories: CategorySummary[];
  activeCategorySlug?: string;
  activeProductType?: ProductType;
  initialSearchQuery?: string;
  onNavigate: (route: AppRoute) => void;
}

export function StorefrontSubnav({
  lang,
  onToggleLang,
  categories,
  activeCategorySlug = 'all',
  activeProductType,
  initialSearchQuery = '',
  onNavigate,
}: StorefrontSubnavProps) {
  const copy = t(lang);
  const [draftQuery, setDraftQuery] = useState(initialSearchQuery);

  useEffect(() => {
    setDraftQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const currentSelectValue = activeProductType
    ? `type:${activeProductType}`
    : activeCategorySlug;

  const handleCategorySelect = (value: string) => {
    if (value === 'all') {
      onNavigate({ kind: 'home' });
    } else if (value === 'type:book' || value === 'type:digital' || value === 'type:physical') {
      onNavigate({ kind: 'product-type', productType: value.slice(5) as ProductType });
    } else {
      onNavigate({ kind: 'category', slug: value });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate({ kind: 'search', query: draftQuery.trim() });
  };

  return (
    <div className="bg-white border-b border-zinc-200/80">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <form
          onSubmit={handleSearchSubmit}
          className="flex-1 max-w-2xl flex items-stretch border border-[#E5E4DF] focus-within:border-[#14532D] rounded-lg overflow-hidden bg-[#FAFAF8] focus-within:bg-white transition-colors"
        >
          <label htmlFor="search-scope" className="sr-only">
            {lang === 'bn' ? 'বিভাগ নির্বাচন' : 'Search scope'}
          </label>
          <select
            id="search-scope"
            value={currentSelectValue}
            onChange={(e) => handleCategorySelect(e.target.value)}
            className="hidden sm:block h-10 px-3 bg-transparent border-r border-zinc-200 text-xs font-medium text-zinc-700 focus:outline-none cursor-pointer max-w-[155px]"
          >
            <option value="all">{lang === 'bn' ? 'সব বিভাগ' : 'All Departments'}</option>
            <option value="type:book">{lang === 'bn' ? 'বই ও ই-বুক' : 'Books & E-Books'}</option>
            <option value="type:digital">{lang === 'bn' ? 'ডিজিটাল' : 'Digital'}</option>
            <option value="type:physical">{lang === 'bn' ? 'ফিজিক্যাল' : 'Physical'}</option>
            {categories
              .filter((c) => c.slug !== 'common')
              .map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {lang === 'bn' ? cat.nameBn : cat.nameEn}
                </option>
              ))}
          </select>

          <div className="relative flex-1 flex items-center min-w-0">
            <label htmlFor="storefront-search" className="sr-only">
              {copy.searchPlaceholder}
            </label>
            <input
              id="storefront-search"
              type="search"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="w-full h-10 pl-3.5 pr-8 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none bg-transparent"
            />
            {draftQuery && (
              <button
                type="button"
                onClick={() => setDraftQuery('')}
                aria-label="Clear search"
                className="absolute right-2 p-1 text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            className="h-10 px-4 bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{copy.searchButton}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
