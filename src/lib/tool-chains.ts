import type { Dictionary } from '@/i18n/locales/ja';

type ToolKey = keyof Dictionary['tools'];

/**
 * 工具链推荐表：工具完成后推荐的下游工具（按任务流排序，最多 4 个）。
 * 参考 siritools.com 的 "next" 机制。只列出接受 PDF 输入的工具；
 * 输出非单 PDF 的工具（ZIP / Markdown / 图片）不参与发送侧。
 * protect-pdf 的输出是加密 PDF，下游工具都无法打开，因此不参与发送侧；
 * 接收侧均可接受（保护针对的是未加密输入）。
 */
export const TOOL_CHAINS: Partial<Record<ToolKey, ToolKey[]>> = {
  'merge-pdf': ['redact-pdf', 'compress-pdf', 'protect-pdf', 'pdf-check'],
  'split-pdf': ['merge-pdf', 'redact-pdf', 'compress-pdf', 'protect-pdf'],
  'compress-pdf': ['pdf-check', 'protect-pdf', 'merge-pdf', 'redact-pdf'],
  'rotate-pdf': ['compress-pdf', 'merge-pdf', 'page-numbers', 'protect-pdf'],
  'organize-pdf': ['redact-pdf', 'compress-pdf', 'merge-pdf', 'protect-pdf'],
  'unlock-pdf': ['protect-pdf', 'redact-pdf', 'invoice-rename', 'compress-pdf'],
  'redact-pdf': ['protect-pdf', 'compress-pdf', 'pdf-check', 'merge-pdf'],
  'watermark-pdf': ['compress-pdf', 'protect-pdf', 'page-numbers', 'merge-pdf'],
  'page-numbers': ['compress-pdf', 'protect-pdf', 'watermark-pdf', 'merge-pdf'],
  'sign-pdf': ['hanko-pdf', 'compress-pdf', 'protect-pdf', 'pdf-check'],
  'hanko-pdf': ['compress-pdf', 'protect-pdf', 'pdf-check', 'merge-pdf'],
  'jpg-to-pdf': ['receipt-sheet', 'compress-pdf', 'pdf-check', 'protect-pdf'],
  'heic-to-pdf': ['receipt-sheet', 'compress-pdf', 'pdf-check', 'protect-pdf'],
  'ocr-pdf': ['pdf-to-markdown', 'receipt-sheet', 'compress-pdf', 'protect-pdf'],
  'receipt-sheet': ['compress-pdf', 'pdf-check', 'protect-pdf', 'merge-pdf'],
};
