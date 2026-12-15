'use client';

import { X } from 'lucide-react';

export type ToastTone = 'info' | 'error' | 'success' | 'warning';

export interface ToastBannerProps {
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
}

const TONE_CLASSES: Record<ToastTone, string> = {
  info: 'bg-sky-tint text-ink',
  success: 'bg-forest text-paper-white',
  error: 'bg-crimson text-ink',
  warning: 'bg-caution-yellow text-ink',
};

/**
 * Flat zine-style notification strip enforcing Venue Contrast pairings and >= 44px dismiss tap target.
 */
export function ToastBanner({ message, tone = 'info', onDismiss }: ToastBannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 ${TONE_CLASSES[tone]}`}
    >
      <p className="text-base font-medium leading-[1.38] tracking-[-0.015em]">{message}</p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-2xl border-[1.5px] border-current hover:opacity-75 transition-opacity duration-100"
        >
          <X className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
