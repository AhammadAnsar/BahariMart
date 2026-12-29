import React from 'react';
import {
  APPROVED_FONT_PRESETS,
  createDefaultBrandingSettings,
  normalizeBrandingSettings,
  type BrandingSettings,
} from '../shared/contentAndSystem';

export interface BrandLogoProps {
  branding?: Partial<BrandingSettings> | null;
  lang?: 'bn' | 'en';
  variant?: 'light' | 'dark' | 'compact' | 'admin' | 'login';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  branding,
  lang = 'en',
  variant = 'light',
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const b = branding ? normalizeBrandingSettings(branding) : createDefaultBrandingSettings();
  const isDarkSurface = variant === 'dark';
  const isCompact = variant === 'compact';

  const logoSrc = isCompact
    ? b.compactLogoUrl || b.primaryLogoUrl
    : isDarkSurface
      ? b.darkLogoUrl || b.primaryLogoUrl
      : b.primaryLogoUrl;

  const displayName = lang === 'bn' ? b.storeNameBn || b.storeNameEn : b.storeNameEn;
  const tagline = lang === 'bn' ? b.taglineBn || b.taglineEn : b.taglineEn;

  const imgHeightClass =
    size === 'sm' ? 'h-7 max-w-[132px]' : size === 'lg' ? 'h-11 max-w-[200px]' : 'h-8 max-w-[164px]';
  const badgeSizeClass = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const titleSizeClass =
    size === 'sm' ? 'text-[15px]' : size === 'lg' ? 'text-[20px]' : 'text-[16px]';

  if (logoSrc) {
    return (
      <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
        <img
          src={logoSrc}
          alt={displayName}
          className={`${imgHeightClass} w-auto object-contain shrink-0`}
        />
        {!isCompact && showTagline && tagline && (
          <span
            className={`hidden sm:block text-[11px] leading-tight truncate max-w-[180px] ${
              isDarkSurface ? 'text-white/75' : 'text-[#52525B]'
            }`}
          >
            {tagline}
          </span>
        )}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <span
        className={`${badgeSizeClass} rounded-lg flex items-center justify-center shrink-0 text-white font-bold shadow-xs`}
        style={{ backgroundColor: b.primaryColor || '#14532D' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="none">
          <path
            d="M4.5 8.5L12 4L19.5 8.5V15.5L12 20L4.5 15.5V8.5Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M8.5 12.2L11 14.7L15.8 9.6"
            stroke={b.accentColor || '#F59E0B'}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {!isCompact && (
        <span className="min-w-0 leading-tight text-left">
          <span
            className={`block font-extrabold tracking-tight truncate ${titleSizeClass} ${
              isDarkSurface ? 'text-white' : 'text-[#18181B]'
            }`}
          >
            {displayName}
          </span>
          {showTagline && tagline && (
            <span
              className={`${
                variant === 'light' ? 'hidden sm:block' : 'block'
              } text-[10.5px] font-medium truncate max-w-[245px] ${
                isDarkSurface ? 'text-white/70' : 'text-[#52525B]'
              }`}
            >
              {tagline}
            </span>
          )}
        </span>
      )}
    </span>
  );
};

export interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function getInitials(name: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'BM';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarUrl,
  size = 'sm',
  className = '',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'w-7 h-7 text-[11px]'
      : size === 'sm'
        ? 'w-8 h-8 text-[12px]'
        : size === 'lg'
          ? 'w-16 h-16 text-[20px]'
          : 'w-10 h-10 text-[13px]';

  if (avatarUrl && avatarUrl.trim()) {
    return (
      <img
        src={avatarUrl}
        alt={name || 'Account avatar'}
        className={`${sizeClass} rounded-full object-cover border border-[#E5E4DF] shrink-0 bg-[#FAFAF8] ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={name || 'Account avatar'}
      className={`${sizeClass} rounded-full inline-flex items-center justify-center font-bold bg-[#14532D] text-white border border-[#14532D]/15 shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};

export function applyBrandingToDocument(branding?: Partial<BrandingSettings> | null): void {
  if (typeof document === 'undefined') return;
  const b = branding ? normalizeBrandingSettings(branding) : createDefaultBrandingSettings();
  const root = document.documentElement;
  root.style.setProperty('--brand-primary', b.primaryColor);
  root.style.setProperty('--brand-accent', b.accentColor);
  root.style.setProperty('--brand-bg', b.backgroundColor);
  root.style.setProperty('--brand-surface', b.surfaceColor);
  root.style.setProperty('--brand-ink', b.inkColor);

  const fontPreset = APPROVED_FONT_PRESETS.find((p) => p.id === b.fontPreset) || APPROVED_FONT_PRESETS[0];
  root.style.setProperty('--brand-font-heading', fontPreset.headingFont);
  root.style.setProperty('--brand-font-body', fontPreset.bodyFont);

  // Sync live favicon when configured
  if (b.faviconUrl) {
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.href = b.faviconUrl;
  }

  // Sync og:image meta if configured
  if (b.socialShareImageUrl) {
    let ogImg = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (!ogImg) {
      ogImg = document.createElement('meta');
      ogImg.setAttribute('property', 'og:image');
      document.head.appendChild(ogImg);
    }
    ogImg.content = b.socialShareImageUrl;
  }
}
