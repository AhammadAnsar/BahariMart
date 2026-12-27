'use client';

import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SVGAttributes } from 'react';
import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { mergeProps } from '@base-ui/react/merge-props';
import { Separator as SeparatorPrimitive } from '@base-ui/react/separator';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { ArrowRight, Check, ChevronLeft, ChevronRight, ShoppingCartIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

// ---- Badge ----
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground [a]:hover:bg-primary/80',
        secondary: 'bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80',
        destructive:
          'bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20',
        outline: 'border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground',
        ghost: 'hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50',
        link: 'text-primary underline-offset-4 hover:underline',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export function Badge({
  className,
  variant = 'default',
  render,
  ...props
}: useRender.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: 'badge',
      variant,
    },
  });
}

// ---- Button ----
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none cursor-pointer focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/80',
        outline:
          'border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
        ghost:
          'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
        destructive:
          'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        icon: 'size-8',
        'icon-xs':
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg',
        'icon-lg': 'size-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

// ---- Card ----
export function Card({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<'div'> & { size?: 'default' | 'sm' }) {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cn(
        'group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(3)] sm:[--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl',
        className
      )}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('px-(--card-spacing)', className)} {...props} />;
}

// ---- Separator ----
export function Separator({
  className,
  orientation = 'horizontal',
  ...props
}: SeparatorPrimitive.Props) {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        'shrink-0 bg-border',
        orientation === 'vertical' ? 'w-px self-stretch' : 'h-px w-full',
        className
      )}
      {...props}
    />
  );
}

// ---- Heart icon ----
const Heart = (props: SVGAttributes<SVGElement>) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />
    </svg>
  );
};

// ---- Product list ----
export type ProductItem = {
  id?: string;
  href?: string;
  image?: string | null;
  imgAlt: string;
  fallbackVisual?: React.ReactNode;
  name: string;
  price: number;
  salePrice?: number | null;
  saleBadgeLabel?: string;
  formattedPrice?: string;
  formattedSalePrice?: string | null;
  badges: string[];
  liked?: boolean;
  addedToCart?: boolean;
  cartDisabled?: boolean;
  cartLabel?: string;
  cartTextLabel?: string;
  cartAddedLabel?: string;
  likeLabel?: string;
  onOpen?: (e: React.MouseEvent) => void;
  onToggleLike?: () => void;
  onCartAction?: () => void;
};

export type ProductProps = {
  products: ProductItem[];
  eyebrow?: string;
  heading?: string;
  viewAllLabel?: string;
  viewAllHref?: string;
  onViewAll?: (e: React.MouseEvent) => void;
  prevLabel?: string;
  nextLabel?: string;
  sectionClassName?: string;
};

const ProductList = ({
  products,
  eyebrow = 'Electronics & Care',
  heading = 'All New Collection',
  viewAllLabel,
  viewAllHref = '#',
  onViewAll,
  prevLabel = 'Previous',
  nextLabel = 'Next',
  sectionClassName,
}: ProductProps) => {
  const [localLiked, setLocalLiked] = useState<Record<number, boolean>>({});
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    syncScrollState();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState);
    return () => {
      el.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
    };
  }, [products.length, syncScrollState]);

  const scrollByViewport = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.85));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <section
      aria-label={heading}
      className={cn('w-full', sectionClassName)}
    >
      <div className="space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-muted-foreground mb-0.5">
              {eyebrow}
            </p>
            <h2 className="font-editorial text-xl sm:text-2xl lg:text-[28px] font-bold text-foreground leading-tight">
              {heading}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {viewAllLabel && (
              <a
                href={viewAllHref}
                onClick={onViewAll}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-foreground hover:text-foreground/75 transition-colors mr-1"
              >
                <span>{viewAllLabel}</span>
                <ArrowRight className="size-3.5 sm:size-4" aria-hidden="true" />
              </a>
            )}

            <Button
              variant="outline"
              size="icon"
              disabled={!canPrev}
              aria-label={prevLabel}
              onClick={() => scrollByViewport(-1)}
              className="size-8 bg-card border-border/80"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              disabled={!canNext}
              aria-label={nextLabel}
              onClick={() => scrollByViewport(1)}
              className="size-8 bg-card border-border/80"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Swipeable 2-col (mobile) / 3-col (tablet) / 4-col (desktop) horizontal track */}
        <div
          ref={trackRef}
          className="flex overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth touch-pan-x gap-3 sm:gap-4 lg:gap-5 pb-1"
        >
          {products.map((product, index) => {
            const isLiked =
              typeof product.liked === 'boolean' ? product.liked : Boolean(localLiked[index]);
            const hasSale =
              typeof product.salePrice === 'number' &&
              product.salePrice > 0 &&
              product.salePrice < product.price;
            const regularText = product.formattedPrice ?? `$${product.price.toFixed(2)}`;
            const saleText =
              product.formattedSalePrice ??
              (hasSale && typeof product.salePrice === 'number'
                ? `$${product.salePrice.toFixed(2)}`
                : null);

            const handleOpen = (e: React.MouseEvent) => {
              if (product.onOpen) {
                e.preventDefault();
                product.onOpen(e);
              }
            };

            const handleToggleLike = () => {
              if (product.onToggleLike) {
                product.onToggleLike();
              } else {
                setLocalLiked((prev) => ({
                  ...prev,
                  [index]: !prev[index],
                }));
              }
            };

            return (
              <Card
                key={product.id ?? index}
                className={cn(
                  'shrink-0 snap-start w-[calc((100%-0.75rem)/2)] sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3.75rem)/4)] border border-border/80 ring-0 shadow-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,23,42,0.06)]',
                  hasSale && 'relative'
                )}
              >
                {/* Sale Badge */}
                {hasSale && (
                  <Badge className="bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/5 absolute top-3 left-3 sm:top-4 sm:left-4 z-10 h-5 sm:h-6 rounded-md px-2 sm:px-2.5 py-0.5 text-[10px] sm:text-xs uppercase focus-visible:outline-none">
                    {product.saleBadgeLabel ?? 'Sale'}
                  </Badge>
                )}

                <CardContent className="pt-0.5">
                  {/* Product Image */}
                  <a href={product.href || '#'} onClick={handleOpen} className="block group">
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.imgAlt}
                        referrerPolicy="no-referrer"
                        className="mx-auto size-32 sm:size-40 lg:size-44 object-contain rounded-lg transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : product.fallbackVisual ? (
                      <div className="mx-auto w-full aspect-square max-w-[176px] rounded-xl overflow-hidden transition-transform duration-300 group-hover:scale-[1.02]">
                        {product.fallbackVisual}
                      </div>
                    ) : (
                      <div className="mx-auto w-full aspect-square max-w-[176px] rounded-xl bg-muted/60" />
                    )}
                  </a>
                </CardContent>

                <CardContent className="flex flex-1 flex-col justify-between">
                  {/* Product Details */}
                  <div className="space-y-3">
                    <div className="flex flex-col gap-2 text-center">
                      <a href={product.href || '#'} onClick={handleOpen}>
                        <h3 className="text-[13.5px] sm:text-[15px] lg:text-[15.5px] font-semibold text-card-foreground leading-snug line-clamp-2 min-h-[2.45rem] sm:min-h-[2.75rem] hover:text-primary/80 transition-colors">
                          {product.name}
                        </h3>
                      </a>

                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {product.badges.map((badge, idx) => (
                          <Badge
                            key={idx}
                            className="h-4.5 sm:h-5 max-w-full truncate rounded-sm bg-green-600/10 px-1.5 sm:px-2 text-[10px] sm:text-[11px] text-green-600 focus-visible:ring-green-600/20 focus-visible:outline-none dark:bg-green-400/10 dark:text-green-400 dark:focus-visible:ring-green-400/40"
                          >
                            {badge}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    <Separator />

                    {/* Product Price & Actions */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        {!hasSale && (
                          <span className="font-mono-tabular block text-[14.5px] sm:text-base lg:text-lg font-semibold text-card-foreground leading-tight truncate">
                            {regularText}
                          </span>
                        )}
                        {hasSale && saleText && (
                          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-1.5">
                            <span className="font-mono-tabular text-[14.5px] sm:text-base lg:text-lg font-semibold text-card-foreground leading-tight">
                              {saleText}
                            </span>
                            <span className="font-mono-tabular text-muted-foreground text-[10.5px] sm:text-xs font-medium line-through leading-tight">
                              {regularText}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={product.likeLabel ?? 'Toggle wishlist'}
                          aria-pressed={isLiked}
                          onClick={handleToggleLike}
                          className="size-7 sm:size-8"
                        >
                          <Heart
                            className={cn('size-3.5 sm:size-4', {
                              'fill-destructive stroke-destructive': isLiked,
                            })}
                          />
                          <span className="sr-only">{product.likeLabel ?? 'Wishlist'}</span>
                        </Button>

                        <Button
                          variant={product.addedToCart ? 'outline' : 'default'}
                          size="sm"
                          className={cn(
                            'h-7 sm:h-8 px-2 sm:px-2.5 gap-1 text-[11px] sm:text-xs font-medium rounded-md',
                            product.addedToCart &&
                              'border-green-600/40 bg-green-600/10 text-green-700 hover:bg-green-600/15'
                          )}
                          disabled={product.cartDisabled}
                          aria-label={product.cartLabel ?? product.cartTextLabel ?? 'Buy'}
                          title={product.cartLabel}
                          onClick={product.onCartAction}
                        >
                          {product.addedToCart ? (
                            <Check className="size-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ShoppingCartIcon className="size-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {product.addedToCart
                              ? (product.cartAddedLabel ?? 'Added')
                              : (product.cartTextLabel ?? 'Buy')}
                          </span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default ProductList;
