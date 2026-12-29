import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/locales/ja';
import { RedactPdfTool } from '@/components/tools/RedactPdfTool';
import { BatchSanitizeTool } from '@/components/tools/BatchSanitizeTool';
import { ToolModeSwitch } from '@/components/tools/ToolModeSwitch';
import { ToolPageScaffold } from './ToolPageScaffold';

interface RedactPdfPageProps {
  locale: Locale;
  dict: Dictionary;
}

export function RedactPdfPage({ locale, dict }: RedactPdfPageProps) {
  return (
    <ToolPageScaffold locale={locale} dict={dict} slug="redact-pdf">
      <ToolModeSwitch
        dict={dict}
        single={<RedactPdfTool dict={dict} />}
        batch={<BatchSanitizeTool dict={dict} />}
      />
    </ToolPageScaffold>
  );
}
