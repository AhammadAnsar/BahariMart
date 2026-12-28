import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { AppRoute } from '../shared/router';
import { AppLink } from './AppLink';

export type CommerceCtaVariant = 'shop' | 'cart' | 'buy';
export type CommerceCtaSize = 'xs' | 'sm' | 'md' | 'lg';

const BASE_CTA_CLASSES =
  'relative inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold tracking-[0.005em] transition-colors duration-150 select-none cursor-pointer active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

const VARIANT_CLASSES: Record<CommerceCtaVariant, string> = {
  shop:
    'bg-[#14532D] hover:bg-[#0F3F22] text-white border border-[#14532D] hover:border-[#0F3F22] focus-visible:ring-[#14532D]',
  cart:
    'bg-white hover:bg-[#EDF5F0] text-[#14532D] border border-[#14532D]/35 hover:border-[#14532D] focus-visible:ring-[#14532D]',
  buy:
    'bg-[#14532D] hover:bg-[#0F3F22] text-white border border-[#14532D] hover:border-[#0F3F22] focus-visible:ring-[#14532D]',
};

const SIZE_CLASSES: Record<CommerceCtaSize, string> = {
  xs: 'h-8 px-3 text-[11px]',
  sm: 'h-9 px-3.5 text-xs',
  md: 'h-10 px-4 text-xs sm:text-[13px]',
  lg: 'h-11 px-6 text-sm',
};

export function getCommerceCtaClasses(
  variant: CommerceCtaVariant,
  size: CommerceCtaSize = 'md',
  extraClassName = ''
): string {
  return `${BASE_CTA_CLASSES} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${extraClassName}`.trim();
}

export interface CommerceCtaButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant: CommerceCtaVariant;
  size?: CommerceCtaSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function CommerceCtaButton({
  variant,
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: CommerceCtaButtonProps) {
  return (
    <button
      type={type}
      className={getCommerceCtaClasses(
        variant,
        size,
        `${fullWidth ? 'w-full' : ''} ${className}`.trim()
      )}
      {...rest}
    >
      <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
        {children}
      </span>
    </button>
  );
}

export interface CommerceCtaLinkProps {
  variant: CommerceCtaVariant;
  size?: CommerceCtaSize;
  fullWidth?: boolean;
  to: AppRoute;
  onNavigate: (route: AppRoute) => void;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}

export function CommerceCtaLink({
  variant,
  size = 'md',
  fullWidth = false,
  to,
  onNavigate,
  className = '',
  ariaLabel,
  children,
}: CommerceCtaLinkProps) {
  return (
    <AppLink
      to={to}
      onNavigate={onNavigate}
      aria-label={ariaLabel}
      className={getCommerceCtaClasses(
        variant,
        size,
        `${fullWidth ? 'w-full' : ''} ${className}`.trim()
      )}
    >
      <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
        {children}
      </span>
    </AppLink>
  );
}
