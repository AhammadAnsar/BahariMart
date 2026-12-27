# BahariMart Design System & Visual Constitution

## 1. Visual Philosophy
BahariMart synthesizes three proven Bangladeshi commerce strengths while stripping away template noise:
- **Ghorer Bazar**: High-trust, natural organic pantry presentation with zero friction to add items and inspect origin.
- **Rokomari**: Superfast catalog browsing, Bengali + English + Banglish transliteration search, and clear publisher/producer attribution.
- **Cartup**: Structured multi-vendor order splitting, seller isolation, and transparent commission & payout ledgers.

## 2. Color Palette (60-30-10 Budget)
Zero purple gradients or neon accents. Strict warm neutral foundation with one disciplined botanical forest accent:
- **60% Dominant Neutral Canvas**: `#FAFAF8` (Warm Paper)
- **30% Structural Surfaces & Borders**: `#FFFFFF` (Crisp Card Surface), `#F3F2EE` (Subdued Sand Panel), `#E5E4DF` (1px Hairline Border)
- **Typography Ink**: `#18181B` (Primary), `#52525B` (Secondary), `#71717A` (Muted)
- **10% Primary Action Accent**: `#14532D` (Botanical Forest Green, hover `#0F3F22`)

## 3. Typography
- **Display & Bengali Editorial**: `Noto Serif Bengali` (weights 400, 600, 700)
- **UI & Body Prose**: `Plus Jakarta Sans` (weights 400, 500, 600, 700)
- **Financial & SKU Numerals**: `JetBrains Mono` with `font-variant-numeric: tabular-nums`

## 4. Layout & Anti-Slop Rules
- **3-Zone Top Bar Contract**: `[BahariMart Wordmark] — [4 Single-Line Nav Links] — [Bag (N)]`. No taglines, pulsing dots, or badges in the header.
- **Asymmetric Editorial Grid**: 12-column editorial hero split (`7 cols` value proposition + `5 cols` `object-cover` hero visual), followed by a 4-column operations strip and asymmetric 7/5 curated pillars before the uniform `4:3` product catalog grid.
- **Zero-Pill Metadata**: Category, vendor, and stock tags render as plain unboxed text separated by `·`.
- **Motion Budget**: Zero scroll fade-in reveal animations. Routine interactive feedback settles in `<= 150ms` using `transform` or `opacity` only, honoring `prefers-reduced-motion`.
- **Single-Elevation Depth**: Flat surfaces with `1px solid #E5E4DF` borders; never nest cards within cards or use thick left accent stripes.
