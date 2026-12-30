'use client';

import Link from 'next/link';
import { Lock } from 'lucide-react';
import type { Dictionary } from '@/i18n/locales/ja';

interface ProGateBannerProps {
  dict: Dictionary;
  count: number;
  freeMax?: number;
  onTrimToFree: () => void;
}

/**
 * Hard Pro conversion gate shown whenever a non-Pro user selects more than
 * `freeMax` (default 3) files in a batch workflow.
 */
export function ProGateBanner({
  dict,
  count,
  freeMax = 3,
  onTrimToFree,
}: ProGateBannerProps) {
  return (
    <div
      role="region"
      aria-label={dict.pro.gateTitle}
      className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-950"
    >
      <div className="flex items-start gap-2.5">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden />
        <div className="min-w-0 flex-1 space-y-2.5">
          <p className="font-semibold text-brand-900">{dict.pro.gateTitle}</p>
          <p className="leading-relaxed text-brand-900/90">
            {dict.pro.gateDesc
              .replace('{count}', String(count))
              .replace('{freeMax}', String(freeMax))}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <Link
              href="/pricing/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              {dict.pro.gateBuy}
            </Link>
            <button
              type="button"
              onClick={onTrimToFree}
              className="inline-flex items-center rounded-lg border border-brand-300 bg-white px-3.5 py-2 text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-100/60"
            >
              {dict.pro.gateTrim.replace('{freeMax}', String(freeMax))}
            </button>
            <Link
              href="/pricing/#license"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-brand-700 underline-offset-2 hover:underline"
            >
              {dict.pro.gateActivate}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
