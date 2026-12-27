import * as React from 'react';
import { ArrowRight, Check, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface ProductCard1Item {
  id: string;
  href?: string;
  title: string;
  image?: string | null;
  fallbackVisual?: React.ReactNode;
  price: number;
  originalPrice?: number | null;
  formattedPrice?: string;
  formattedOriginalPrice?: string | null;
  hasVariants?: boolean;
  addedToCart?: boolean;
  disabled?: boolean;
  addToCartLabel?: string;
  addedLabel?: string;
  buyNowLabel?: string;
  onOpen?: (e: React.MouseEvent) => void;
  onAddToCart?: () => void;
  onBuyNow?: () => void;
}

export interface ProductCard1Props {
  products: ProductCard1Item[];
  heading: string;
  eyebrow?: string;
  viewAllLabel?: string;
  viewAllHref?: string;
  onViewAll?: (e: React.MouseEvent) => void;
  maxItems?: number;
  className?: string;
}

export function ProductCard1({
  products,
  heading,
  eyebrow,
  viewAllLabel,
  viewAllHref = '#',
  onViewAll,
  maxItems = 8,
  className,
}: ProductCard1Props) {
  const displayedProducts = products.slice(0, maxItems);

  if (displayedProducts.length === 0) return null;

  return (
    <section aria-label={heading} className={cn('w-full', className)}>
      <div className="mb-4 sm:mb-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] sm:text-xs font-medium text-muted-foreground mb-0.5">
              {eyebrow}
            </p>
          )}
          <h2 className="font-editorial text-xl sm:text-2xl lg:text-[28px] font-bold text-foreground text-balance leading-tight">
            {heading}
          </h2>
        </div>

        {viewAllLabel && (
          <a
            href={viewAllHref}
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-foreground hover:text-foreground/75 transition-colors shrink-0"
          >
            <span>{viewAllLabel}</span>
            <ArrowRight className="size-3.5 sm:size-4" aria-hidden="true" />
          </a>
        )}
      </div>

      {/* Mobile: 2 columns (up to 6 items) · Desktop: 4 columns (up to 8 items) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        {displayedProducts.map((product) => {
          const priceText = product.formattedPrice ?? `$${product.price.toFixed(2)}`;
          const originalText =
            product.formattedOriginalPrice ??
            (typeof product.originalPrice === 'number' && product.originalPrice > product.price
              ? `$${product.originalPrice.toFixed(2)}`
              : null);

          const handleOpen = (e: React.MouseEvent) => {
            if (product.onOpen) {
              e.preventDefault();
              product.onOpen(e);
            }
          };

          return (
            <Card
              key={product.id}
              className="flex flex-col gap-3 overflow-hidden rounded-lg py-3 sm:py-3.5 shadow-none transition-shadow duration-300 hover:shadow-md"
            >
              <CardContent className="flex flex-1 flex-col gap-2.5 sm:gap-3 px-3 sm:px-3.5">
                <a
                  href={product.href || '#'}
                  onClick={handleOpen}
                  className="block aspect-square overflow-hidden rounded-md bg-muted/60 group"
                >
                  {product.image ? (
                    <img
                      src={product.image}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      className="size-full rounded-md object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                      width={400}
                      height={400}
                    />
                  ) : product.fallbackVisual ? (
                    <div className="size-full">{product.fallbackVisual}</div>
                  ) : (
                    <div className="size-full bg-muted" />
                  )}
                </a>

                <div className="flex flex-1 flex-col">
                  <a href={product.href || '#'} onClick={handleOpen}>
                    <h3 className="mb-1.5 text-[13.5px] sm:text-[15px] font-medium text-card-foreground leading-snug line-clamp-2 min-h-[2.4rem] sm:min-h-[2.7rem] text-balance hover:text-primary/80 transition-colors">
                      {product.title}
                    </h3>
                  </a>

                  <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="font-mono-tabular text-[15px] sm:text-base font-semibold text-card-foreground">
                      {priceText}
                    </p>
                    {originalText && (
                      <p className="font-mono-tabular text-muted-foreground text-xs sm:text-sm line-through">
                        {originalText}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>

              <CardFooter className="px-3 sm:px-3.5 pb-0 pt-0 bg-transparent border-t-0">
                {product.hasVariants ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleOpen}
                    className="h-8 px-2.5 text-xs sm:text-[13px] w-full cursor-pointer font-medium"
                  >
                    {product.buyNowLabel ?? 'Buy Now'}
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5 w-full">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={product.disabled}
                      onClick={product.onAddToCart}
                      aria-label={product.addToCartLabel ?? 'Add to Cart'}
                      title={product.addToCartLabel ?? 'Add to Cart'}
                      className={cn(
                        'h-8 w-9 sm:w-auto sm:flex-1 px-0 sm:px-2 text-xs shrink-0 cursor-pointer font-medium',
                        product.addedToCart && 'border-emerald-600/40 bg-emerald-50 text-emerald-700'
                      )}
                    >
                      {product.addedToCart ? (
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShoppingCart className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline truncate">
                        {product.addedToCart
                          ? (product.addedLabel ?? 'Added')
                          : (product.addToCartLabel ?? 'Add to Cart')}
                      </span>
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      disabled={product.disabled}
                      onClick={product.onBuyNow}
                      className="h-8 flex-1 sm:flex-none px-2.5 text-xs cursor-pointer font-medium"
                    >
                      <span className="truncate">{product.buyNowLabel ?? 'Buy Now'}</span>
                    </Button>
                  </div>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export default ProductCard1;
