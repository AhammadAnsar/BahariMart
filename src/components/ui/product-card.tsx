'use client';

// Adapted from chatcn (https://chatcn.dev) for shadcn + Tailwind CSS v4 + lucide-react

import * as React from 'react';
import {
  Ban,
  Check,
  CircleAlert,
  Clock,
  ImageOff,
  RotateCcw,
  SearchX,
  ShoppingCart,
  Star,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getCommerceCtaClasses } from '../CommerceCtaButton';

/** chatcn theme variables and utilities this file uses, light and dark. */
const CHATCN_CSS =
  ':root{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-accent-fg:var(--chatcn-bg);--chatcn-alpha-200:oklch(0 0 0 / 0.05);--chatcn-alpha-300:oklch(0 0 0 / 0.08);--chatcn-amber:oklch(0.555 0.125 60);--chatcn-bg:oklch(1 0 0);--chatcn-blue:oklch(0.550 0.180 258);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-hover:var(--chatcn-gray-500);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(1 0 0);--chatcn-ease-out:cubic-bezier(0.23, 1, 0.32, 1);--chatcn-ease-standard:ease;--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-active:var(--chatcn-gray-300);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.970 0 0);--chatcn-gray-1000:oklch(0.145 0 0);--chatcn-gray-200:oklch(0.950 0 0);--chatcn-gray-300:oklch(0.930 0 0);--chatcn-gray-400:oklch(0.910 0 0);--chatcn-gray-500:oklch(0.860 0 0);--chatcn-gray-600:oklch(0.800 0 0);--chatcn-gray-700:oklch(0.700 0 0);--chatcn-gray-800:oklch(0.525 0 0);--chatcn-gray-900:oklch(0.440 0 0);--chatcn-green:oklch(0.530 0.130 150);--chatcn-press-scale:0.97;--chatcn-press-scale-icon:0.94;--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-radius-lg:12px;--chatcn-radius-md:8px;--chatcn-radius-sm:6px;--chatcn-radius-xs:4px;--chatcn-red:oklch(0.560 0.200 27);--chatcn-shadow-sm:0 0 0 1px oklch(0 0 0 / 0.06), 0 1px 2px -1px oklch(0 0 0 / 0.06), 0 2px 4px oklch(0 0 0 / 0.04);--chatcn-shadow-xs:0 0 0 1px oklch(0 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.04)}.dark{--chatcn-accent:var(--chatcn-gray-1000);--chatcn-accent-fg:var(--chatcn-bg);--chatcn-alpha-200:oklch(1 0 0 / 0.06);--chatcn-alpha-300:oklch(1 0 0 / 0.09);--chatcn-amber:oklch(0.800 0.140 74);--chatcn-bg:oklch(0.145 0 0);--chatcn-blue:oklch(0.710 0.140 252);--chatcn-border:var(--chatcn-gray-400);--chatcn-border-hover:var(--chatcn-gray-500);--chatcn-border-strong:var(--chatcn-gray-600);--chatcn-card:oklch(0.175 0 0);--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-fill-active:var(--chatcn-gray-300);--chatcn-fill-hover:var(--chatcn-gray-200);--chatcn-gray-100:oklch(0.195 0 0);--chatcn-gray-1000:oklch(0.970 0 0);--chatcn-gray-200:oklch(0.225 0 0);--chatcn-gray-300:oklch(0.255 0 0);--chatcn-gray-400:oklch(0.285 0 0);--chatcn-gray-500:oklch(0.340 0 0);--chatcn-gray-600:oklch(0.410 0 0);--chatcn-gray-700:oklch(0.500 0 0);--chatcn-gray-800:oklch(0.620 0 0);--chatcn-gray-900:oklch(0.720 0 0);--chatcn-green:oklch(0.760 0.150 152);--chatcn-primary:var(--chatcn-gray-1000);--chatcn-primary-fg:var(--chatcn-bg);--chatcn-primary-hover:var(--chatcn-gray-900);--chatcn-red:oklch(0.700 0.175 22);--chatcn-shadow-sm:0 0 0 1px oklch(1 0 0 / 0.08), inset 0 1px 0 oklch(1 0 0 / 0.03), 0 2px 4px oklch(0 0 0 / 0.4);--chatcn-shadow-xs:0 0 0 1px oklch(1 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.4)}.chatcn-focus{}.chatcn-focus:focus-visible{outline: 2px solid var(--chatcn-accent); outline-offset: 2px;}.chatcn-spin{animation: chatcn-spin 0.8s linear infinite;}@keyframes chatcn-spin { to { transform: rotate(360deg); } }@media (prefers-reduced-motion: reduce){:root{--chatcn-press-scale:1;--chatcn-press-scale-icon:1;--chatcn-enter-scale:1}}';

if (typeof document !== 'undefined' && !document.getElementById('chatcn-product-card')) {
  const style = document.createElement('style');
  style.id = 'chatcn-product-card';
  style.textContent = CHATCN_CSS;
  document.head.appendChild(style);
}

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export interface ProductVariantOption {
  value: string;
  /** Read aloud and shown next to the group name: "Sage", "EU 42", "500g". */
  label: string;
  /** Any CSS color. Makes the option a swatch. */
  swatch?: string;
  /** `false` keeps the option visible but unavailable. */
  available?: boolean;
}

export interface ProductVariantGroup {
  /** "Color", "Size", "Format". Also the key in the selection. */
  name: string;
  options: ProductVariantOption[];
}

export type ProductStock = 'in-stock' | 'low-stock' | 'out-of-stock' | 'preorder';

export type ProductCartState = 'idle' | 'adding' | 'added';

/** Every word the card shows or announces. Pass any of them through `labels` to translate. */
export interface ProductCardLabels {
  inStock: string;
  lowStock: string;
  onlyLeft: (count: number) => string;
  outOfStock: string;
  preorder: string;
  soldOutOption: (option: string) => string;
  rated: string;
  reviews: string;
  salePrice: string;
  regularPrice: string;
  percentOff: (percent: number) => string;
  compare: string;
  addToCart: string;
  buyNow: string;
  selectOption: (group: string) => string;
  adding: string;
  addedToCart: string;
  addingToCart: string;
  addAnother: string;
  addedAnnouncement: (title: string) => string;
  cartError: string;
  unavailable: string;
  retry: string;
  noProduct: string;
  noMatch: string;
}

export interface ProductCardProps
  extends Omit<React.ComponentProps<'div'>, 'title' | 'children'> {
  title?: string;
  merchant?: string;
  merchantHref?: string;
  onMerchantClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  href?: string;
  onTitleClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  openInNewTab?: boolean;
  image?: string;
  imageAlt?: string;
  /** Optional custom fallback visual when no external image URL is available. */
  imageFallback?: React.ReactNode;
  /** A short label on the image: "Best match", "Bestseller", "Print + E-Book". */
  badge?: string;
  /** Regular price in major units. */
  price?: number;
  /** Discounted price. The regular price is struck through next to it. */
  salePrice?: number;
  currency?: string;
  locale?: string;
  /** Optional custom formatter (e.g. `৳1,320` for BDT without decimal noise). */
  formatPrice?: (amount: number) => string;
  /** Out of 5. */
  rating?: number;
  reviewCount?: number;
  variants?: ProductVariantGroup[];
  /** Controlled selection by group name. */
  selection?: Record<string, string>;
  defaultSelection?: Record<string, string>;
  onSelectionChange?: (selection: Record<string, string>) => void;
  stock?: ProductStock;
  /** Units left. Shown for `low-stock`. */
  stockCount?: number;
  /** "Ships Dec 2" for preorders, or a delivery promise: "Free delivery Thu, Oct 29". */
  shipping?: string;
  /** Return a promise to show progress. A rejection shows an error and keeps the button. */
  onAddToCart?: (selection: Record<string, string>) => unknown | Promise<unknown>;
  /** Instant buy action that adds item and opens checkout immediately. */
  onBuyNow?: (selection: Record<string, string>) => unknown | Promise<unknown>;
  /** Direct showcase link to open the Product Page via the primary Buy Now CTA. */
  buyNowHref?: string;
  onBuyNowClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  /** Controlled cart state. */
  cartState?: ProductCartState;
  /** Show the compare checkbox. On when `compared` or `onComparedChange` is set. */
  comparable?: boolean;
  compared?: boolean;
  defaultCompared?: boolean;
  onComparedChange?: (compared: boolean) => void;
  layout?: 'grid' | 'list';
  /** Tighter spacing for dense 5-column horizontal shelves. */
  compact?: boolean;
  loading?: boolean;
  error?: React.ReactNode;
  onRetry?: () => void;
  empty?: React.ReactNode;
  /** Translate or reword any text the card shows or announces. */
  labels?: Partial<ProductCardLabels>;
}

const DEFAULT_LABELS: ProductCardLabels = {
  inStock: 'In stock',
  lowStock: 'Low stock',
  onlyLeft: (count) => `Only ${count} left`,
  outOfStock: 'Out of stock',
  preorder: 'Pre-order',
  soldOutOption: (option) => `${option}, sold out`,
  rated: 'Rated',
  reviews: 'reviews',
  salePrice: 'Sale price',
  regularPrice: 'Regular price',
  percentOff: (percent) => `${percent}% off`,
  compare: 'Compare',
  addToCart: 'Add to cart',
  buyNow: 'Buy now',
  selectOption: (group) => `Select ${group.replace(/\s*\(.*\)$/, '').toLowerCase()}`,
  adding: 'Adding',
  addedToCart: 'Added to cart',
  addingToCart: 'Adding to cart',
  addAnother: 'Added to cart, add another',
  addedAnnouncement: (title) => `${title} added to cart`,
  cartError: 'Not added. The store did not respond, so try again in a moment.',
  unavailable: 'Product unavailable',
  retry: 'Try again',
  noProduct: 'No product found',
  noMatch: 'Nothing matched. Try a wider price range or fewer filters.',
};

/* -------------------------------------------------------------------------------------------------
 * Primitives
 * -----------------------------------------------------------------------------------------------*/

const surface =
  'text-[0.875rem]/[1.25rem] tracking-[-0.003em] text-[#18181B] rounded-xl bg-white border border-[#E5E4DF] hover:border-[#14532D]/45 hover:shadow-[0_6px_18px_rgba(20,83,45,0.07)] flex min-w-0 transition-all duration-150';

type ButtonVariant = 'solid' | 'outline' | 'ghost' | 'subtle';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon-xs' | 'icon-sm' | 'icon-md' | 'icon-lg';

interface ButtonProps extends React.ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const buttonBase = cn(
  'chatcn-focus inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none cursor-pointer',
  'ease-(--chatcn-ease-standard) transition-[background-color,color,box-shadow,scale] duration-150',
  'active:scale-(--chatcn-press-scale) active:duration-100 disabled:pointer-events-none disabled:opacity-50',
  '[&_svg]:pointer-events-none [&_svg]:shrink-0'
);

const buttonVariantMap: Record<ButtonVariant, string> = {
  solid:
    'bg-(color:--chatcn-primary) text-(color:--chatcn-primary-fg) hover:bg-(color:--chatcn-primary-hover)',
  outline:
    'bg-(color:--chatcn-card) text-(color:--chatcn-fg) shadow-(--chatcn-shadow-xs) hover:bg-(color:--chatcn-fill-hover)',
  ghost:
    'text-(color:--chatcn-fg-muted) hover:bg-(color:--chatcn-fill-hover) hover:text-(color:--chatcn-fg)',
  subtle:
    'bg-(color:--chatcn-fill) text-(color:--chatcn-fg) hover:bg-(color:--chatcn-fill-hover)',
};

const buttonSizeMap: Record<ButtonSize, string> = {
  xs: 'h-6 rounded-(--chatcn-radius-sm) px-2 text-[0.75rem]/[1rem] [&_svg]:size-3.5',
  sm: 'h-7 rounded-(--chatcn-radius-sm) px-2.5 text-[0.8125rem]/[1.25rem] [&_svg]:size-3.5',
  md: 'h-8 rounded-(--chatcn-radius-md) px-3 text-[0.875rem]/[1.25rem] tracking-[-0.003em] [&_svg]:size-4',
  lg: 'h-9 rounded-(--chatcn-radius-md) px-3.5 text-[0.875rem]/[1.25rem] tracking-[-0.003em] [&_svg]:size-4',
  'icon-xs':
    'size-6 rounded-(--chatcn-radius-sm) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-3.5',
  'icon-sm':
    'size-7 rounded-(--chatcn-radius-sm) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-3.5',
  'icon-md':
    'size-8 rounded-(--chatcn-radius-md) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-4',
  'icon-lg':
    'size-9 rounded-(--chatcn-radius-md) active:scale-(--chatcn-press-scale-icon) [&_svg]:size-4',
};

function Button({
  variant = 'ghost',
  size = 'md',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      data-variant={variant}
      className={cn(buttonBase, buttonVariantMap[variant], buttonSizeMap[size], className)}
      {...props}
    />
  );
}

/** Crisp inline spinner for the adding state. */
function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot="spinner"
      className={cn('chatcn-spin size-3.5 shrink-0', className)}
    >
      <circle
        cx="8"
        cy="8"
        r="6.25"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="1.5"
      />
      <path
        d="M8 1.75A6.25 6.25 0 0 1 14.25 8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------------------------------
 * Sub-components
 * -----------------------------------------------------------------------------------------------*/

function VariantGroup({
  group,
  value,
  onChange,
  name,
  labels,
  compact,
}: {
  group: ProductVariantGroup;
  value?: string;
  onChange: (value: string) => void;
  name: string;
  labels: ProductCardLabels;
  compact?: boolean;
}) {
  const options = group.options.filter((o) => o?.value);
  const swatches = options.some((o) => o.swatch);
  const current = options.find((o) => o.value === value);

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) mb-1 truncate max-w-full">
        {group.name}
        {current ? (
          <span className="text-(color:--chatcn-fg-muted)">: {current.label}</span>
        ) : null}
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const unavailable = option.available === false;
          const input = (
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={unavailable}
              onChange={() => onChange(option.value)}
              aria-label={unavailable ? labels.soldOutOption(option.label) : option.label}
              className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-[inherit] outline-none disabled:cursor-not-allowed"
            />
          );
          return swatches ? (
            <label
              key={option.value}
              title={unavailable ? labels.soldOutOption(option.label) : option.label}
              className={cn(
                'relative grid size-7 place-items-center rounded-full pointer-coarse:size-10',
                'ease-(--chatcn-ease-standard) transition-[box-shadow] duration-150',
                'has-[:checked]:shadow-[0_0_0_1.5px_var(--chatcn-accent)]',
                'has-[:focus-visible]:outline-(color:--chatcn-accent) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-solid'
              )}
            >
              {input}
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none relative size-5 overflow-hidden rounded-full shadow-[inset_0_0_0_1px_var(--chatcn-alpha-300)]',
                  unavailable && 'opacity-40'
                )}
                style={{ background: option.swatch }}
              >
                {unavailable ? (
                  <span className="bg-(color:--chatcn-fg) absolute top-1/2 left-1/2 h-px w-[140%] -translate-1/2 -rotate-45" />
                ) : null}
              </span>
            </label>
          ) : (
            <label
              key={option.value}
              className={cn(
                compact
                  ? 'text-[0.72rem]/[1.1rem] h-6 min-w-7 px-1.5'
                  : 'text-[0.78rem]/[1.15rem] h-7 min-w-8 px-2',
                'rounded-(--chatcn-radius-sm) text-(color:--chatcn-fg) relative inline-flex items-center justify-center tabular-nums select-none max-w-full',
                'shadow-[inset_0_0_0_1px_var(--chatcn-border)] hover:shadow-[inset_0_0_0_1px_var(--chatcn-border-hover)]',
                'ease-(--chatcn-ease-standard) transition-[box-shadow,background-color,color] duration-150',
                'has-[:checked]:bg-(color:--chatcn-fill) has-[:checked]:shadow-[inset_0_0_0_1.5px_var(--chatcn-accent)]',
                'has-[:focus-visible]:outline-(color:--chatcn-accent) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-solid',
                unavailable &&
                  'text-(color:--chatcn-fg-subtle) line-through hover:shadow-[inset_0_0_0_1px_var(--chatcn-border)]'
              )}
            >
              {input}
              <span aria-hidden="true" className="pointer-events-none truncate">
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ProductImage({
  src,
  alt,
  fallback,
  className,
}: {
  src?: string;
  alt?: string;
  fallback?: React.ReactNode;
  className?: string;
}) {
  const [state, setState] = React.useState<'loading' | 'loaded' | 'error'>(
    src ? 'loading' : 'error'
  );
  const ref = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    setState(src ? 'loading' : 'error');
  }, [src]);

  React.useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth > 0) setState('loaded');
  }, [src]);

  return (
    <span className={cn('bg-(color:--chatcn-fill) relative block overflow-hidden', className)}>
      {src && state !== 'error' ? (
        <img
          ref={ref}
          src={src}
          alt={alt ?? ''}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setState('loaded')}
          onError={() => setState('error')}
          className={cn(
            'absolute inset-0 size-full object-cover',
            'ease-(--chatcn-ease-out) transition-opacity duration-200 motion-reduce:transition-none',
            state === 'loaded' ? 'opacity-100' : 'opacity-0'
          )}
        />
      ) : fallback ? (
        <span className="absolute inset-0 block size-full">{fallback}</span>
      ) : (
        <span className="text-(color:--chatcn-fg-faint) absolute inset-0 grid place-items-center">
          <ImageOff aria-hidden="true" className="size-5" />
        </span>
      )}
      {/* A hairline keeps light product shots from bleeding into the card. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_var(--chatcn-alpha-200)]"
      />
    </span>
  );
}

/** Five stars filled to the rating, so 4.6 reads as a shape before it reads as a number. */
function Rating({
  value,
  count,
  locale,
  labels,
}: {
  value: number;
  count?: number;
  locale: string;
  labels: ProductCardLabels;
}) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const stars = (
    <span className="flex gap-px">
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} className="size-3 shrink-0 fill-current [stroke-width:0]" />
      ))}
    </span>
  );
  return (
    <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) inline-flex items-center gap-1.5 tabular-nums">
      <span aria-hidden="true" className="relative inline-flex">
        <span className="text-(color:--chatcn-fill-active)">{stars}</span>
        <span
          className="text-(color:--chatcn-fg) absolute inset-y-0 start-0 overflow-hidden"
          style={{ width: `${pct}%` }}
        >
          {stars}
        </span>
      </span>
      <span className="sr-only">{labels.rated}</span>
      <span className="text-(color:--chatcn-fg-muted)">
        {locale?.startsWith('bn')
          ? value.toFixed(1).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] ?? d)
          : value.toFixed(1)}
      </span>
      {count !== undefined ? (
        <span>
          <span aria-hidden="true">(</span>
          {(() => {
            const raw = new Intl.NumberFormat('en-US', {
              notation: count >= 10_000 ? 'compact' : 'standard',
            }).format(count);
            return locale?.startsWith('bn')
              ? raw.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] ?? d)
              : raw;
          })()}
          <span className="sr-only"> {labels.reviews}</span>
          <span aria-hidden="true">)</span>
        </span>
      ) : null}
    </span>
  );
}

const factRow = 'flex flex-wrap overflow-hidden gap-x-3';
const fact =
  "relative -ms-3 ps-3 before:absolute before:start-0 before:w-3 before:text-center before:text-(color:--chatcn-fg-subtle) before:content-['·']";

function StockLine({
  stock,
  stockCount,
  shipping,
  labels,
}: {
  stock?: ProductStock;
  stockCount?: number;
  shipping?: string;
  labels: ProductCardLabels;
}) {
  if (!stock && !shipping) return null;
  const status =
    stock === 'in-stock' ? (
      <span className="text-(color:--chatcn-green) inline-flex items-center gap-1">
        <Check aria-hidden="true" className="size-3.5 shrink-0" />
        {labels.inStock}
      </span>
    ) : stock === 'low-stock' ? (
      <span className="text-(color:--chatcn-amber) inline-flex items-center gap-1">
        <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
        {stockCount !== undefined ? labels.onlyLeft(stockCount) : labels.lowStock}
      </span>
    ) : stock === 'out-of-stock' ? (
      <span className="text-(color:--chatcn-fg-subtle) inline-flex items-center gap-1">
        <Ban aria-hidden="true" className="size-3.5 shrink-0" />
        {labels.outOfStock}
      </span>
    ) : stock === 'preorder' ? (
      <span className="text-(color:--chatcn-blue) inline-flex items-center gap-1">
        <Clock aria-hidden="true" className="size-3.5 shrink-0" />
        {labels.preorder}
      </span>
    ) : null;

  return (
    <p
      className={cn(
        factRow,
        'text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) items-center gap-y-1'
      )}
    >
      {status ? <span className={cn(fact, 'inline-flex')}>{status}</span> : null}
      {shipping ? (
        <span className={cn(fact, 'inline-flex min-w-0 items-center gap-1')}>
          {status ? null : <Truck aria-hidden="true" className="size-3.5 shrink-0" />}
          <span className="truncate">{shipping}</span>
        </span>
      ) : null}
    </p>
  );
}

function Price({
  price,
  salePrice,
  formatAmount,
  large,
  labels,
}: {
  price: number;
  salePrice?: number;
  formatAmount: (amount: number) => string;
  large?: boolean;
  labels: ProductCardLabels;
}) {
  const onSale = salePrice !== undefined && salePrice < price;
  const off = onSale ? Math.round((1 - salePrice / price) * 100) : 0;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
      <span
        className={cn(
          'text-[#14532D] font-bold',
          large
            ? 'text-[1.0625rem]/[1.5rem] tracking-[-0.015em]'
            : 'text-[0.9375rem]/[1.4rem] tracking-[-0.006em]'
        )}
      >
        {onSale ? <span className="sr-only">{labels.salePrice} </span> : null}
        {formatAmount(onSale ? salePrice : price)}
      </span>
      {onSale ? (
        <>
          <span className="text-[0.78rem]/[1.2rem] text-[#71717A] line-through">
            <span className="sr-only">{labels.regularPrice} </span>
            {formatAmount(price)}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[#FEF6EC] text-[#B45309] border border-[#F5D5AD] text-[0.68rem]/[1rem] font-bold">
            {labels.percentOff(off)}
          </span>
        </>
      ) : null}
    </span>
  );
}

function CompareBox({
  checked,
  onChange,
  overlay,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  overlay?: boolean;
  label: string;
}) {
  return (
    <label
      className={cn(
        'text-[0.72rem]/[1rem] text-(color:--chatcn-fg) relative inline-flex h-6 cursor-pointer items-center gap-1.5 select-none',
        overlay
          ? 'bg-(color:--chatcn-card)/95 backdrop-blur-[2px] rounded-(--chatcn-radius-sm) shadow-(--chatcn-shadow-xs) px-2'
          : 'text-(color:--chatcn-fg-muted) hover:text-(color:--chatcn-fg) ease-(--chatcn-ease-standard) transition-colors duration-150',
        'has-[:focus-visible]:outline-(color:--chatcn-accent) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-solid'
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          'rounded-(--chatcn-radius-xs) grid size-3.5 place-items-center shadow-[inset_0_0_0_1px_var(--chatcn-border-strong)]',
          'ease-(--chatcn-ease-standard) transition-[background-color,box-shadow] duration-150',
          'peer-checked:bg-(color:--chatcn-accent) peer-checked:text-(color:--chatcn-accent-fg) peer-checked:shadow-none',
          '[&_svg]:opacity-0 peer-checked:[&_svg]:opacity-100'
        )}
      >
        <Check className="size-2.5 [stroke-width:2.5]" />
      </span>
      {label}
    </label>
  );
}

/* -------------------------------------------------------------------------------------------------
 * ProductCard
 * -----------------------------------------------------------------------------------------------*/

export function ProductCard({
  title,
  merchant,
  merchantHref,
  onMerchantClick,
  href,
  onTitleClick,
  openInNewTab = false,
  image,
  imageAlt,
  imageFallback,
  badge,
  price,
  salePrice,
  currency = 'USD',
  locale = 'en-US',
  formatPrice,
  rating,
  reviewCount,
  variants,
  selection: selectionProp,
  defaultSelection,
  onSelectionChange,
  stock,
  stockCount,
  shipping,
  onAddToCart,
  onBuyNow,
  buyNowHref,
  onBuyNowClick,
  cartState: cartProp,
  comparable,
  compared: comparedProp,
  defaultCompared = false,
  onComparedChange,
  layout = 'grid',
  compact = false,
  loading = false,
  error,
  onRetry,
  empty,
  labels: labelsProp,
  className,
  ...props
}: ProductCardProps) {
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const id = React.useId();
  const groups = (variants ?? []).filter((g) => g?.name && g.options?.length);
  const [selectionState, setSelectionState] = React.useState<Record<string, string>>(() => {
    if (defaultSelection) return defaultSelection;
    const initial: Record<string, string> = {};
    for (const g of groups) {
      const open = g.options.filter((o) => o.available !== false);
      if (open.length === 1 && open[0]) initial[g.name] = open[0].value;
    }
    return initial;
  });
  const selection = selectionProp ?? selectionState;
  const [cartState, setCartState] = React.useState<ProductCartState>('idle');
  const [cartError, setCartError] = React.useState<string | null>(null);
  const cart = cartProp ?? cartState;
  const [comparedState, setComparedState] = React.useState(defaultCompared);
  const compared = comparedProp ?? comparedState;
  const showCompare =
    comparable ?? (comparedProp !== undefined || onComparedChange !== undefined);
  const list = layout === 'list';

  const money = React.useMemo(() => {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency });
    } catch {
      return new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
  }, [locale, currency]);

  const formatAmount = React.useCallback(
    (amount: number) => (formatPrice ? formatPrice(amount) : money.format(amount)),
    [formatPrice, money]
  );

  const select = (group: string, value: string) => {
    const next = { ...selection, [group]: value };
    setSelectionState(next);
    onSelectionChange?.(next);
    if (cart === 'added') setCartState('idle');
  };

  const missing = groups.find((g) => !selection[g.name]);
  const soldOut = stock === 'out-of-stock';

  const add = async () => {
    if (missing || soldOut || cart === 'adding') return;
    setCartError(null);
    const result = onAddToCart?.(selection);
    if (!(result instanceof Promise)) {
      setCartState('added');
      return;
    }
    setCartState('adding');
    try {
      await result;
      setCartState('added');
    } catch {
      setCartState('idle');
      setCartError(labels.cartError);
    }
  };

  const buyNow = () => {
    if (missing || soldOut) return;
    setCartError(null);
    onBuyNow?.(selection);
  };

  if (error) {
    return (
      <div
        data-slot="product-card"
        data-product-state="error"
        role="alert"
        className={cn(surface, 'flex-col gap-2 p-4', className)}
        {...props}
      >
        <div className="flex items-center gap-2">
          <CircleAlert aria-hidden="true" className="text-(color:--chatcn-red) size-4 shrink-0" />
          <span className="font-medium">{labels.unavailable}</span>
        </div>
        <p className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) ps-6 text-pretty">
          {error}
        </p>
        {onRetry ? (
          <Button size="sm" variant="outline" className="ms-6 self-start" onClick={onRetry}>
            <RotateCcw />
            {labels.retry}
          </Button>
        ) : null}
      </div>
    );
  }

  if (loading) {
    return (
      <div
        data-slot="product-card"
        data-product-state="loading"
        data-layout={layout}
        aria-busy="true"
        className={cn(
          surface,
          list ? '@container items-start gap-3 p-3' : 'flex-col overflow-hidden',
          className
        )}
        {...props}
      >
        <span className="sr-only">Loading product</span>
        <span
          aria-hidden="true"
          className={cn(
            'bg-(color:--chatcn-fill) block shrink-0 animate-pulse',
            list
              ? 'rounded-(--chatcn-radius-md) size-20 @[30rem]:size-24 @[40rem]:size-28'
              : 'aspect-[4/3] w-full'
          )}
        />
        <span aria-hidden="true" className={cn('flex flex-1 flex-col gap-2.5', !list && 'p-4')}>
          <span className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) h-2.5 w-1/4 animate-pulse" />
          <span className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) h-3.5 w-4/5 animate-pulse" />
          <span className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) h-2.5 w-1/3 animate-pulse" />
          <span className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) mt-1 h-4 w-1/4 animate-pulse" />
          {list ? null : (
            <span className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-md) mt-2 h-8 w-full animate-pulse" />
          )}
        </span>
      </div>
    );
  }

  if (!title) {
    return (
      <div
        data-slot="product-card"
        data-product-state="empty"
        className={cn(surface, 'items-start gap-3 p-4', className)}
        {...props}
      >
        <SearchX
          aria-hidden="true"
          className="text-(color:--chatcn-fg-subtle) mt-0.5 size-4 shrink-0"
        />
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{labels.noProduct}</span>
          <span className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) text-pretty">
            {empty ?? labels.noMatch}
          </span>
        </div>
      </div>
    );
  }

  const linkTargetProps = openInNewTab ? { target: '_blank', rel: 'noreferrer' } : {};

  const titleNode = href ? (
    <a
      href={href}
      onClick={onTitleClick}
      {...linkTargetProps}
      className="chatcn-focus rounded-(--chatcn-radius-xs) hover:decoration-(color:--chatcn-border-strong) underline-offset-2 hover:underline"
    >
      {title}
    </a>
  ) : (
    title
  );

  const merchantNode = merchant ? (
    merchantHref ? (
      <a
        href={merchantHref}
        onClick={onMerchantClick}
        className="chatcn-focus rounded-(--chatcn-radius-xs) hover:text-(color:--chatcn-fg) hover:underline underline-offset-2 truncate"
      >
        {merchant}
      </a>
    ) : (
      <span className="truncate">{merchant}</span>
    )
  ) : null;

  const imageSurface = (imgClassName: string) => {
    const inner = (
      <ProductImage
        src={image}
        alt={imageAlt ?? title}
        fallback={imageFallback}
        className={imgClassName}
      />
    );
    return href ? (
      <a
        href={href}
        onClick={onTitleClick}
        {...linkTargetProps}
        aria-label={title}
        className="chatcn-focus block rounded-[inherit]"
      >
        {inner}
      </a>
    ) : (
      inner
    );
  };

  const hasDualActions = Boolean(onBuyNow && (onAddToCart || cartProp) && !soldOut && !missing);

  const cartButton = soldOut || missing ? (
    <button
      type="button"
      disabled
      className={cn(
        'inline-flex items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500 font-semibold',
        list || compact ? 'h-8 px-3 text-[11px]' : 'h-9 px-4 text-xs',
        !list && 'w-full'
      )}
    >
      {soldOut ? labels.outOfStock : missing ? labels.selectOption(missing.name) : labels.outOfStock}
    </button>
  ) : (
    <button
      type="button"
      disabled={cart === 'adding'}
      onClick={add}
      aria-label={
        cart === 'adding' ? labels.addingToCart : cart === 'added' ? labels.addAnother : undefined
      }
      className={getCommerceCtaClasses(
        'cart',
        list || compact ? 'xs' : 'sm',
        cn(
          !list && 'w-full',
          hasDualActions && !list && (compact ? 'px-2 text-[10.5px]' : 'px-2.5 text-[11.5px]')
        )
      )}
    >
      <span className="relative z-10 grid place-items-center">
        {(['idle', 'adding', 'added'] as const).map((s) => (
          <span
            key={s}
            aria-hidden={cart !== s}
            className={cn(
              'col-start-1 row-start-1 inline-flex items-center justify-center gap-1 whitespace-nowrap',
              'ease-(--chatcn-ease-out) transition-[opacity,filter,scale] duration-150 motion-reduce:transition-none',
              cart === s ? 'scale-100 opacity-100' : 'scale-95 opacity-0 blur-[2px]'
            )}
          >
            {s === 'idle' ? (
              <>
                {!compact && <ShoppingCart className="size-3.5 shrink-0" aria-hidden="true" />}
                <span>{labels.addToCart}</span>
              </>
            ) : s === 'adding' ? (
              <>
                <Spinner />
                <span>{labels.adding}</span>
              </>
            ) : (
              <>
                <Check className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{labels.addedToCart}</span>
              </>
            )}
          </span>
        ))}
      </span>
    </button>
  );

  const buyNowLinkButton = buyNowHref ? (
    soldOut ? (
      <a
        href={buyNowHref}
        onClick={onBuyNowClick}
        {...linkTargetProps}
        className={cn(
          'inline-flex items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500 font-semibold transition-colors hover:bg-zinc-200/70',
          list || compact ? 'h-8 px-3 text-[11px]' : 'h-9 px-4 text-xs',
          !list && 'w-full'
        )}
      >
        {labels.outOfStock}
      </a>
    ) : (
      <a
        href={buyNowHref}
        onClick={onBuyNowClick}
        {...linkTargetProps}
        className={getCommerceCtaClasses(
          'buy',
          list || compact ? 'xs' : 'sm',
          !list ? 'w-full' : ''
        )}
      >
        <span className="relative z-10 inline-flex items-center justify-center whitespace-nowrap">
          {labels.buyNow}
        </span>
      </a>
    )
  ) : null;

  const buyNowButton = hasDualActions ? (
    <button
      type="button"
      onClick={buyNow}
      className={getCommerceCtaClasses(
        'buy',
        list || compact ? 'xs' : 'sm',
        cn(
          !list && 'w-full',
          !list && (compact ? 'px-2 text-[10.5px]' : 'px-2.5 text-[11.5px]')
        )
      )}
    >
      <span className="relative z-10 inline-flex items-center justify-center whitespace-nowrap">
        {labels.buyNow}
      </span>
    </button>
  ) : null;

  const actionControls = buyNowLinkButton ? (
    buyNowLinkButton
  ) : onAddToCart || cartProp || onBuyNow ? (
    hasDualActions ? (
      <div className={cn(list ? 'flex items-center gap-1.5' : 'grid grid-cols-2 gap-1.5')}>
        {cartButton}
        {buyNowButton}
      </div>
    ) : (
      cartButton
    )
  ) : null;

  const variantPickers = groups.length ? (
    <div className={cn('flex flex-col gap-2.5', list && 'flex-row flex-wrap gap-x-5')}>
      {groups.map((g) => (
        <VariantGroup
          key={g.name}
          group={g}
          name={`${id}-${g.name}`}
          value={selection[g.name]}
          onChange={(v) => select(g.name, v)}
          labels={labels}
          compact={compact}
        />
      ))}
    </div>
  ) : null;

  const errorLine = cartError ? (
    <p
      role="alert"
      className="text-[0.75rem]/[1rem] text-(color:--chatcn-red) flex items-start gap-1.5"
    >
      <CircleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      {cartError}
    </p>
  ) : null;

  const status = (
    <span role="status" className="sr-only">
      {cart === 'adding'
        ? labels.addingToCart
        : cart === 'added'
          ? labels.addedAnnouncement(title ?? '')
          : ''}
    </span>
  );

  if (list) {
    return (
      <div
        data-slot="product-card"
        data-product-state={cart}
        data-layout="list"
        className={cn(surface, '@container block p-3.5', className)}
        {...props}
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-3 @[30rem]:grid-cols-[auto_minmax(0,1fr)_auto] @[30rem]:gap-x-4">
          <span className="relative shrink-0 rounded-(--chatcn-radius-md)">
            {imageSurface(
              'rounded-(--chatcn-radius-md) size-20 @[30rem]:size-24 @[40rem]:size-28'
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2 py-0.5">
            <div className="flex min-w-0 flex-col gap-1">
              {merchant || badge ? (
                <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) inline-flex items-center gap-1 min-w-0 truncate">
                  {merchantNode}
                  {badge ? (
                    <span className="text-(color:--chatcn-fg-muted) shrink-0">
                      {merchant ? <span aria-hidden="true"> · </span> : null}
                      {badge}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <h3 className="line-clamp-2 font-medium text-pretty">{titleNode}</h3>
              {rating !== undefined ? (
                <Rating value={rating} count={reviewCount} locale={locale} labels={labels} />
              ) : null}
            </div>
            {variantPickers}
            <StockLine
              stock={stock}
              stockCount={stockCount}
              shipping={shipping}
              labels={labels}
            />
            {errorLine}
          </div>
          <div className="col-span-2 flex shrink-0 items-center justify-between gap-3 @[30rem]:col-span-1 @[30rem]:h-full @[30rem]:flex-col @[30rem]:items-end @[30rem]:justify-start @[30rem]:gap-2 @[30rem]:py-0.5 @[30rem]:text-end">
            {price !== undefined ? (
              <Price
                price={price}
                salePrice={salePrice}
                formatAmount={formatAmount}
                labels={labels}
              />
            ) : null}
            <div className="flex flex-row-reverse items-center gap-3 @[30rem]:mt-auto @[30rem]:flex-col @[30rem]:items-end @[30rem]:gap-1.5">
              {actionControls}
              {showCompare ? (
                <CompareBox
                  label={labels.compare}
                  checked={compared}
                  onChange={(next) => {
                    setComparedState(next);
                    onComparedChange?.(next);
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>
        {status}
      </div>
    );
  }

  return (
    <div
      data-slot="product-card"
      data-product-state={cart}
      data-layout="grid"
      className={cn(surface, 'flex-col overflow-hidden hover:-translate-y-0.5', className)}
      {...props}
    >
      <span className="relative block">
        {imageSurface('aspect-[4/3] w-full')}
        {badge ? (
          <span className="bg-[#14532D] text-white text-[0.68rem]/[1rem] rounded-md absolute start-2 top-2 inline-flex h-5 items-center px-1.5 font-semibold max-w-[60%] truncate shadow-xs">
            {badge}
          </span>
        ) : null}
        {showCompare ? (
          <span className="absolute end-2 top-2">
            <CompareBox
              label={labels.compare}
              overlay
              checked={compared}
              onChange={(next) => {
                setComparedState(next);
                onComparedChange?.(next);
              }}
            />
          </span>
        ) : null}
      </span>
      <div className={cn('flex flex-1 flex-col', compact ? 'gap-2.5 p-3' : 'gap-3 p-3.5 sm:p-4')}>
        <div className="flex min-w-0 flex-col gap-1">
          {merchantNode ? (
            <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) inline-flex min-w-0">
              {merchantNode}
            </span>
          ) : null}
          <h3
            className={cn(
              'line-clamp-2 font-medium text-pretty leading-snug',
              compact ? 'text-[0.8125rem]' : 'text-[0.875rem]'
            )}
          >
            {titleNode}
          </h3>
          {rating !== undefined ? (
            <Rating value={rating} count={reviewCount} locale={locale} labels={labels} />
          ) : null}
        </div>
        {price !== undefined ? (
          <Price
            price={price}
            salePrice={salePrice}
            formatAmount={formatAmount}
            large={!compact}
            labels={labels}
          />
        ) : null}
        {variantPickers}
        <StockLine stock={stock} stockCount={stockCount} shipping={shipping} labels={labels} />
        {actionControls ? <div className="mt-auto pt-1">{actionControls}</div> : null}
        {errorLine}
      </div>
      {status}
    </div>
  );
}

export default ProductCard;
