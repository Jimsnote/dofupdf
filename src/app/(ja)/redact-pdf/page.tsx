import type { Metadata } from 'next';
import { getDictionary } from '@/i18n/get-dictionary';
import { pageMetadata } from '@/lib/seo';
import { SiteShell } from '@/components/layout/SiteShell';
import { RedactPdfPage } from '@/components/pages/tools/RedactPdfPage';

const locale = 'ja' as const;

export function generateMetadata(): Metadata {
  const dict = getDictionary(locale);
  return pageMetadata(
    locale,
    '/redact-pdf',
    dict.toolPages['redact-pdf'].metaTitle,
    dict.toolPages['redact-pdf'].metaDescription,
  );
}

export default function Page() {
  const dict = getDictionary(locale);
  return (
    <SiteShell locale={locale} dict={dict}>
      <RedactPdfPage locale={locale} dict={dict} />
    </SiteShell>
  );
}
