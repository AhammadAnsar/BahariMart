import { Heart, Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';
import type { Language } from '../shared/commerce';
import { formatNumber } from '../shared/localeFormat';
import type { AppRoute } from '../shared/router';

interface MobileBottomNavProps {
  route: AppRoute;
  lang: Language;
  cartCount: number;
  wishlistCount: number;
  wishlistOpen: boolean;
  cartOpen: boolean;
  categoriesOpen?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenCategories?: () => void;
  onOpenWishlist: () => void;
  onOpenCart: () => void;
}

type DockTabKey = 'home' | 'categories' | 'cart' | 'wishlist' | 'account';

export function MobileBottomNav({
  route,
  lang,
  cartCount,
  wishlistCount,
  wishlistOpen,
  cartOpen,
  categoriesOpen = false,
  onNavigate,
  onOpenCategories,
  onOpenWishlist,
  onOpenCart,
}: MobileBottomNavProps) {
  if (
    route.kind === 'checkout' ||
    route.kind === 'admin' ||
    route.kind === 'seller' ||
    route.kind === 'product'
  ) {
    return null;
  }

  const activeTab: DockTabKey = cartOpen
    ? 'cart'
    : wishlistOpen
      ? 'wishlist'
      : categoriesOpen
        ? 'categories'
        : route.kind === 'home'
          ? 'home'
          : route.kind === 'account'
            ? 'account'
            : 'categories';

  const items: Array<{
    key: DockTabKey;
    label: string;
    icon: typeof Home;
    badgeCount?: number;
    onClick: () => void;
  }> = [
    {
      key: 'home',
      label: lang === 'bn' ? 'হোম' : 'Home',
      icon: Home,
      onClick: () => onNavigate({ kind: 'home' }),
    },
    {
      key: 'categories',
      label: lang === 'bn' ? 'বিভাগ' : 'Categories',
      icon: LayoutGrid,
      onClick: () => {
        if (onOpenCategories) onOpenCategories();
        else onNavigate({ kind: 'shop' });
      },
    },
    {
      key: 'cart',
      label: lang === 'bn' ? 'কার্ট' : 'Cart',
      icon: ShoppingBag,
      badgeCount: cartCount,
      onClick: onOpenCart,
    },
    {
      key: 'wishlist',
      label: lang === 'bn' ? 'পছন্দ' : 'Wishlist',
      icon: Heart,
      badgeCount: wishlistCount,
      onClick: onOpenWishlist,
    },
    {
      key: 'account',
      label: lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account',
      icon: User,
      onClick: () => onNavigate({ kind: 'account' }),
    },
  ];

  return (
    <nav
      aria-label={lang === 'bn' ? 'মোবাইল নেভিগেশন' : 'Mobile bottom navigation'}
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm text-[#52525B] border-t border-[#E5E4DF] shadow-[0_-4px_16px_rgba(24,24,27,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-[540px] mx-auto grid grid-cols-5 h-[58px]">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;

          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-current={isActive ? 'page' : undefined}
              aria-label={
                item.badgeCount && item.badgeCount > 0
                  ? `${item.label} (${formatNumber(item.badgeCount, lang)})`
                  : item.label
              }
              className={`relative flex flex-col items-center justify-center gap-1 h-full w-full transition-colors duration-150 active:scale-95 cursor-pointer focus-visible:outline-none ${
                isActive ? 'text-[#14532D]' : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-[2.5px] rounded-b-full bg-[#14532D]"
                />
              )}

              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className="w-[19px] h-[19px]"
                  strokeWidth={isActive ? 2.25 : 1.85}
                  aria-hidden="true"
                />
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#14532D] text-white text-[9.5px] font-bold font-mono-tabular inline-flex items-center justify-center ring-2 ring-white">
                    {formatNumber(item.badgeCount, lang)}
                  </span>
                ) : null}
              </span>

              <span
                className={`text-[10px] leading-none whitespace-nowrap ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
