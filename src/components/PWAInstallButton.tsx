import { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import type { Language } from '../shared/commerce';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !(window as { MSStream?: unknown }).MSStream);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setDeferredPrompt(null);
    return outcome === 'accepted';
  };

  return {
    canInstall: !isInstalled && (Boolean(deferredPrompt) || isIOS),
    isInstalled,
    isIOS,
    hasNativePrompt: Boolean(deferredPrompt),
    promptInstall,
  };
}

export function PWAInstallButton({ lang }: { lang: Language }) {
  const { canInstall, isIOS, hasNativePrompt, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#EDF5F0] hover:border-[#14532D]/40 text-[#14532D] text-[11px] font-semibold transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{lang === 'bn' ? 'অ্যাপ ইনস্টল করুন' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'bn' ? 'হোম স্ক্রিনে যুক্ত করুন' : 'Add to Home Screen'}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 max-w-sm w-full space-y-3 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#18181B]">
                {lang === 'bn' ? 'হোম স্ক্রিনে BahariMart যুক্ত করুন' : 'Install BahariMart'}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close"
                className="p-1 text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[#52525B] leading-relaxed">
              {lang === 'bn'
                ? 'সাফারি ব্রাউজারে শেয়ার আইকনে ট্যাপ করে “Add to Home Screen” নির্বাচন করুন।'
                : 'Tap the Share icon in Safari, then choose “Add to Home Screen” for faster access.'}
            </p>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14532D] bg-[#EDF5F0] px-3 py-2 rounded-lg">
              <Share className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{lang === 'bn' ? 'Share → Add to Home Screen' : 'Share → Add to Home Screen'}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ lang }: { lang: Language }) {
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#FEF6EC] border-b border-[#F5D5AD] text-[#92400E] text-xs py-2 px-4 text-center flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="font-medium">
        {lang === 'bn'
          ? 'আপনি এখন অফলাইনে আছেন। ইন্টারনেট ফিরে এলে পুনরায় চেষ্টা করুন।'
          : 'You are currently offline. Reconnect to browse live inventory or place orders.'}
      </span>
    </div>
  );
}
