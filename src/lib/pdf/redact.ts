import { PdfToolError } from './errors';
import { getPdfLib } from './pdf-lib';
import { canvasToBlob, loadPdfJsDocument } from './pdfjs';

export interface RedactionBox {
  /** 0-based page index. */
  page: number;
  /** Normalized top-left coordinates in display viewport space [0, 1]. */
  xFrac: number;
  yFrac: number;
  wFrac: number;
  hFrac: number;
}

export type RedactionFill = 'black' | 'white';

export interface RedactPdfOptions {
  boxes: RedactionBox[];
  fill: RedactionFill;
  /** True = rasterize every page even without boxes; false = only pages with boxes. */
  rasterizeAllPages: boolean;
  /** DPI used when rasterizing redacted/sanitized pages (150, 200, or 300). */
  dpi: number;
  /** Remove /Info dictionary fields and XMP /Metadata stream from output. */
  stripMetadata: boolean;
}

export interface RedactProgress {
  current: number;
  total: number;
}

const IOS_MAX_CANVAS_PIXELS = 16_777_216;
const MIN_BOX_FRAC = 0.005;

/** Clamps a redaction box into [0, 1] and rejects tiny/empty boxes. */
export function clampRedactionBox(box: RedactionBox): RedactionBox | null {
  if (!Number.isInteger(box.page) || box.page < 0) return null;
  if (
    !Number.isFinite(box.xFrac) ||
    !Number.isFinite(box.yFrac) ||
    !Number.isFinite(box.wFrac) ||
    !Number.isFinite(box.hFrac)
  ) {
    return null;
  }
  const x0 = Math.min(Math.max(box.xFrac, 0), 1);
  const y0 = Math.min(Math.max(box.yFrac, 0), 1);
  const x1 = Math.min(Math.max(box.xFrac + box.wFrac, 0), 1);
  const y1 = Math.min(Math.max(box.yFrac + box.hFrac, 0), 1);
  const left = Math.min(x0, x1);
  const top = Math.min(y0, y1);
  const wFrac = Math.abs(x1 - x0);
  const hFrac = Math.abs(y1 - y0);
  if (wFrac < MIN_BOX_FRAC || hFrac < MIN_BOX_FRAC) return null;
  return { page: box.page, xFrac: left, yFrac: top, wFrac, hFrac };
}

type PdfDocLike = Awaited<ReturnType<Awaited<ReturnType<typeof getPdfLib>>['PDFDocument']['load']>>;

/**
 * Strips /Info trailer dictionary and catalog XMP /Metadata stream so hidden
 * document history (author, title, creator, dates, XMP) cannot leak.
 */
export async function stripDocumentMetadata(doc: PdfDocLike): Promise<void> {
  const { PDFName } = await getPdfLib();

  // Clear trailer /Info dict and drop the reference entirely.
  const trailerInfo = doc.context.trailerInfo;
  if (trailerInfo.Info) {
    const infoDict = doc.context.lookup(trailerInfo.Info);
    if (infoDict && typeof (infoDict as { keys?: () => unknown[] }).keys === 'function') {
      const dict = infoDict as unknown as {
        keys: () => ReturnType<typeof PDFName.of>[];
        delete: (k: ReturnType<typeof PDFName.of>) => void;
      };
      for (const key of Array.from(dict.keys())) {
        dict.delete(key);
      }
    }
    delete trailerInfo.Info;
  }

  // Delete catalog XMP /Metadata stream if present.
  doc.catalog.delete(PDFName.of('Metadata'));
}

/**
 * Fast metadata-only sanitize: copies pages into a fresh PDFDocument and
 * strips /Info + XMP /Metadata while preserving vector text and layout.
 */
export async function sanitizePdfMetadataOnly(bytes: Uint8Array): Promise<Uint8Array> {
  const { PDFDocument } = await getPdfLib();
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const out = await PDFDocument.create({ updateMetadata: false });
  const indices = src.getPageIndices();
  if (indices.length > 0) {
    const copied = await out.copyPages(src, indices);
    for (const page of copied) out.addPage(page);
  }
  await stripDocumentMetadata(out);
  return out.save();
}

/**
 * True irreversible PDF redaction:
 * Pages containing redaction boxes (or every page when `rasterizeAllPages`)
 * are rendered to bitmap via pdf.js, filled with solid black/white over the
 * marked regions (+1px anti-alias padding), and embedded as flat JPEG pages
 * so underlying text, vectors, and form fields cannot be copied or extracted.
 */
export async function redactPdf(
  bytes: Uint8Array,
  options: RedactPdfOptions,
  onProgress?: (progress: RedactProgress) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const validBoxes: RedactionBox[] = [];
  for (const raw of options.boxes) {
    const clamped = clampRedactionBox(raw);
    if (clamped) validBoxes.push(clamped);
  }

  if (validBoxes.length === 0 && !options.rasterizeAllPages) {
    if (options.stripMetadata) {
      return sanitizePdfMetadataOnly(bytes);
    }
    throw new PdfToolError('generic');
  }

  const boxesByPage = new Map<number, RedactionBox[]>();
  for (const box of validBoxes) {
    const list = boxesByPage.get(box.page);
    if (list) list.push(box);
    else boxesByPage.set(box.page, [box]);
  }

  const { PDFDocument } = await getPdfLib();
  const srcPdfLib = await PDFDocument.load(bytes, { updateMetadata: !options.stripMetadata });
  const outDoc = await PDFDocument.create({ updateMetadata: !options.stripMetadata });
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const fillColor = options.fill === 'white' ? '#ffffff' : '#000000';
  const dpi = Math.min(Math.max(Math.round(options.dpi || 200), 72), 300);

  try {
    const total = srcPdfLib.getPageCount();
    for (let i = 0; i < total; i += 1) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      onProgress?.({ current: i + 1, total });
      const pageBoxes = boxesByPage.get(i) ?? [];
      const shouldRasterize = options.rasterizeAllPages || pageBoxes.length > 0;

      if (!shouldRasterize) {
        const [copied] = await outDoc.copyPages(srcPdfLib, [i]);
        outDoc.addPage(copied);
        continue;
      }

      const jsPage = await pdfJsDoc.doc.getPage(i + 1);
      const baseViewport = jsPage.getViewport({ scale: 1 });
      let scale = dpi / 72;
      if (baseViewport.width * baseViewport.height * scale * scale > IOS_MAX_CANVAS_PIXELS) {
        scale = Math.sqrt(IOS_MAX_CANVAS_PIXELS / (baseViewport.width * baseViewport.height));
      }
      const MAX_EDGE = 32767;
      const longest = Math.max(baseViewport.width * scale, baseViewport.height * scale);
      if (longest > MAX_EDGE) scale *= MAX_EDGE / longest;

      const renderViewport = jsPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));

      let jpegBytes: Uint8Array;
      try {
        await jsPage.render({ canvas, viewport: renderViewport, background: '#ffffff' }).promise;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new PdfToolError('generic');

        ctx.fillStyle = fillColor;
        for (const box of pageBoxes) {
          const x = Math.max(0, Math.floor(box.xFrac * canvas.width) - 1);
          const y = Math.max(0, Math.floor(box.yFrac * canvas.height) - 1);
          const w = Math.min(canvas.width - x, Math.ceil(box.wFrac * canvas.width) + 2);
          const h = Math.min(canvas.height - y, Math.ceil(box.hFrac * canvas.height) + 2);
          ctx.fillRect(x, y, w, h);
        }

        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        jpegBytes = new Uint8Array(await blob.arrayBuffer());
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }

      const jpg = await outDoc.embedJpg(jpegBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(jpg, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });
    }

    if (options.stripMetadata) {
      await stripDocumentMetadata(outDoc);
    }

    return outDoc.save();
  } finally {
    await pdfJsDoc.destroy();
  }
}
