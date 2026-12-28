# BahariMart Design System & Visual Constitution

## 1. Visual Philosophy
BahariMart is an original, Bangladesh-first, multi-vendor commerce marketplace built on **Editorial Commerce** principles:
- **Intelligent Discovery**: Fast bilingual (Bengali + English + Banglish + typo-tolerant) search, dynamic category hierarchy, and structured server-side faceted filtering.
- **High-Trust Presentation**: Authentic origin, unit pricing, author/publisher metadata, warranty terms, and verified seller attribution without fabricated claims.
- **Zero-Friction Conversion**: Scannable purchase modules, clear division-based delivery estimates, and transparent payment options (COD, bKash, Nagad, SSLCommerz).
- **Anti-AI Slop Discipline**: No generic gradients, no decorative pulsing dots, no fake reviews or countdowns, and automatic hiding of empty, unpublished, or expired blocks.

## 2. Color Palette (Strict 60-30-10 Budget)
- **Primary Brand**: Forest Green `#14532D` (Hover `#0F3F22`, Soft Tint `#EDF5F0`, Border Tint `#C5DFCF`)
- **Accent**: Warm Amber `#B45309` (Hover `#92400E`, Soft Tint `#FEF6EC`, Border Tint `#F5D5AD`)
- **Canvas Background**: Warm Paper `#FAFAF8`
- **Card Surface**: Crisp White `#FFFFFF`
- **Subtle Panel / Surface Alt**: Warm Sand `#F3F2EE`
- **Text Hierarchy**: Ink `#18181B`, Secondary `#52525B`, Muted `#71717A`
- **Hairline Border**: `#E5E4DF`
- **Semantic Status**: Success `#15803D`, Warning `#B45309`, Danger `#DC2626`, Info `#1D4ED8`

## 3. Typography
- **English UI**: `Manrope` (weights 400, 500, 600, 700, 800)
- **Bengali UI**: `Noto Sans Bengali` (weights 400, 500, 600, 700)
- **Editorial / Headings**: `Manrope` + `Noto Serif Bengali` (weights 500, 600, 700)
- **Financial & SKU Numerals**: `tabular-nums` (`font-variant-numeric: tabular-nums`) with `IBM Plex Mono` for SKUs/codes.

## 4. Layout & Accessibility Contract
- **Compact Utility Header**: Forest Green utility strip with Bangladesh delivery division selector, hotline, and EN/বাংলা toggle; main navigation row with brand mark, server-backed autocomplete search bar, account, wishlist, and cart; DB-driven parent/child category mega menu.
- **Mobile-First Dock**: Clean white bottom navigation bar with Forest Green active indicator and safe-area padding (`Home | Categories | Cart | Wishlist | Account`), automatically hidden on PDP, Checkout, Admin, and Seller routes.
- **Single-Elevation Depth**: Crisp `1px solid #E5E4DF` hairline borders, `rounded-xl` cards, `rounded-lg` buttons, and restrained transitions (`<= 150ms`) honoring `prefers-reduced-motion`.
