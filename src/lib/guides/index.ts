import type { Guide } from './types';
import { howToPasswordProtectPdf } from './how-to-password-protect-pdf';
import { howToUnlockPdf } from './how-to-unlock-pdf';
import { howToRedactPdf } from './how-to-redact-pdf';
import { howToMergePdf } from './how-to-merge-pdf';
import { howToSplitPdf } from './how-to-split-pdf';
import { howToCompressPdf } from './how-to-compress-pdf';
import { howToOrganizePdfPages } from './how-to-organize-pdf-pages';
import { howToConvertJpgToPdf } from './how-to-convert-jpg-to-pdf';
import { howToPrintReceiptsOnOneA4 } from './how-to-print-receipts-on-one-a4';
import { howToAddHankoSealToPdf } from './how-to-add-hanko-seal-to-pdf';
import { howToRenameInvoicePdfs } from './how-to-rename-invoice-pdfs';
import { howToCheckPdfBeforeSubmitting } from './how-to-check-pdf-before-submitting';
import { nenmatsuChoseiPdf } from './nenmatsu-chosei-pdf';
import { kakuteiShinkokuPdfPassword } from './kakutei-shinkoku-pdf-password';
import { ppapPdfPassword } from './ppap-pdf-password';
import { pdfPasswordKakeWindows } from './pdf-password-kake-windows';
import { pdfPasswordKakeMac } from './pdf-password-kake-mac';
import { pdfPasswordKakeMobile } from './pdf-password-kake-mobile';
import { excelPdfPassword } from './excel-pdf-password';
import { pdfPasswordSetteiDekinai } from './pdf-password-settei-dekinai';
import { pdfPasswordChange } from './pdf-password-change';
import { pdfPasswordCheck } from './pdf-password-check';
import { invoiceSeikyushoPdfRestriction } from './invoice-seikyusho-pdf-restriction';
import { rirekishoShokumukeirekishoPdfPassword } from './rirekisho-shokumukeirekisho-pdf-password';
import { companyConfidentialPdfLocalTool } from './company-confidential-pdf-local-tool';

/**
 * Central guide registry, in display order. Guides are Japanese long-form
 * tutorials rendered at /guides/<slug>/; the sitemap and both guide routes
 * derive from this list, so adding a guide here is enough to publish it.
 *
 * 25 live guides covering password security, redaction, electronic hanko,
 * invoicing/bookkeeping, pre-submit check, and core PDF editing. The other
 * 10 guide data files remain in this folder (unpublished) and return 410
 * via src/worker/index.js.
 */
export const guides: Guide[] = [
  howToPasswordProtectPdf,
  howToUnlockPdf,
  howToRedactPdf,
  // Japanese business & bookkeeping tools
  howToRenameInvoicePdfs,
  howToCheckPdfBeforeSubmitting,
  howToPrintReceiptsOnOneA4,
  howToAddHankoSealToPdf,
  // Core PDF utilities
  howToCompressPdf,
  howToMergePdf,
  howToSplitPdf,
  howToOrganizePdfPages,
  howToConvertJpgToPdf,
  // W4 cluster — seasonal first (nenmatsu-chosei is in season Oct–Dec)
  nenmatsuChoseiPdf,
  kakuteiShinkokuPdfPassword,
  // policy / how-to family
  ppapPdfPassword,
  pdfPasswordKakeWindows,
  pdfPasswordKakeMac,
  pdfPasswordKakeMobile,
  excelPdfPassword,
  // troubleshooting
  pdfPasswordSetteiDekinai,
  pdfPasswordChange,
  pdfPasswordCheck,
  // W5 scenario cluster (B2B / job seekers / corporate IT)
  invoiceSeikyushoPdfRestriction,
  rirekishoShokumukeirekishoPdfPassword,
  companyConfidentialPdfLocalTool,
];

/** Looks up a guide by its URL slug. */
export function getGuide(slug: string): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}

/** Finds the guide attached to a tool, if one has been written for it. */
export function getGuideForTool(toolSlug: string): Guide | undefined {
  // Preset variants of the organizer share the umbrella organize guide.
  const alias: Record<string, string> = { 'reorder-pages': 'organize-pdf' };
  const slug = alias[toolSlug] ?? toolSlug;
  return guides.find((guide) => guide.toolSlug === slug);
}
