import { Heart, Home, ShoppingBag, Store, User } from 'lucide-react';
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
  onNavigate: (route: AppRoute) => void;
  onOpenWishlist: () => void;
  onOpenCart: () => void;
}

type DockTabKey = 'home' | 'shop' | 'bag' | 'saved' | 'account';

export function MobileBottomNav({
  route,
  lang,
  cartCount,
  wishlistCount,
  wishlistOpen,
  cartOpen,
  onNavigate,
  onOpenWishlist,
  onOpenCart,
}: MobileBottomNavProps) {
  if (
    route.kind === 'checkout' ||
    route.kind === 'admin' ||
    route.kind === 'seller'
  ) {
    return null;
  }

  const activeTab: DockTabKey = cartOpen
    ? 'bag'
    : wishlistOpen
      ? 'saved'
      : route.kind === 'home'
        ? 'home'
        : route.kind === 'account'
          ? 'account'
          : 'shop';

  const items: Array<{
    key: DockTabKey;
    label: string;
    icon: typeof Home;
    badgeCount?: number;
    onClick: () => void;
  }> = [
    {
      key: 'home',
      label: lang === 'bn' ? 'হোম' : 'HOME',
      icon: Home,
      onClick: () => onNavigate({ kind: 'home' }),
    },
    {
      key: 'shop',
      label: lang === 'bn' ? 'শপ' : 'SHOP',
      icon: Store,
      onClick: () => onNavigate({ kind: 'shop' }),
    },
    {
      key: 'bag',
      label: lang === 'bn' ? 'কার্ট' : 'CART',
      icon: ShoppingBag,
      badgeCount: cartCount,
      onClick: onOpenCart,
    },
    {
      key: 'saved',
      label: lang === 'bn' ? 'পছন্দ' : 'SAVED',
      icon: Heart,
      badgeCount: wishlistCount,
      onClick: onOpenWishlist,
    },
    {
      key: 'account',
      label: lang === 'bn' ? 'অ্যাকাউন্ট' : 'ACCOUNT',
      icon: User,
      onClick: () => onNavigate({ kind: 'account' }),
    },
  ];

  return (
    <nav
      aria-label={lang === 'bn' ? 'মোবাইল নেভিগেশন' : 'Mobile bottom navigation'}
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#F2852A] text-white border-t border-[#D96F17] shadow-[0_-4px_18px_rgba(15,23,42,0.14)] pb-[env(safe-area-inset-bottom)]"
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
                isActive ? 'bg-[#D96F17] text-white' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className="w-[19px] h-[19px]"
                  strokeWidth={isActive ? 2.25 : 1.85}
                  aria-hidden="true"
                />
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#05211F] text-white text-[9.5px] font-bold font-mono-tabular inline-flex items-center justify-center ring-1 ring-white/80">
                    {formatNumber(item.badgeCount, lang)}
                  </span>
                ) : null}
              </span>

              <span className="text-[10px] leading-none font-semibold tracking-wide whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
