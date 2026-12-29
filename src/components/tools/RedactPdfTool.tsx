'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type { Dictionary } from '@/i18n/locales/ja';
import {
  clampRedactionBox,
  redactPdf,
  type RedactionBox,
  type RedactionFill,
  type RedactProgress,
} from '@/lib/pdf/redact';
import { loadPdfJsDocument, type PdfJsDocument } from '@/lib/pdf/pdfjs';
import { warmPdfLib } from '@/lib/pdf/pdf-lib';
import { FileDropzone } from './FileDropzone';
import { ToolShell } from './ToolShell';
import { ChainNext } from './ChainNext';
import { DownloadCard, formatBytes } from './DownloadCard';
import { pdfBlob } from './blob';
import { toolErrorMessage } from './tool-error';

interface RedactPdfToolProps {
  dict: Dictionary;
}

interface BoxItem extends RedactionBox {
  id: number;
}

interface PageView {
  dataUrl: string;
  pageNumber: number;
  vw: number;
  vh: number;
}

interface DragDraft {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface Result {
  name: string;
  size: number;
  url: string;
  blob: Blob;
}

const MAX_SIZE_BYTES = 100 * 1024 * 1024;
const MOBILE_MAX_BYTES = 50 * 1024 * 1024;

export function RedactPdfTool({ dict }: RedactPdfToolProps) {
  const ui = dict.toolUi;
  const copy = dict.toolPages['redact-pdf'];

  const [file, setFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PdfJsDocument | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageView, setPageView] = useState<PageView | null>(null);

  const [boxes, setBoxes] = useState<BoxItem[]>([]);
  const [draft, setDraft] = useState<DragDraft | null>(null);
  const [fill, setFill] = useState<RedactionFill>('black');
  const [rasterizeAllPages, setRasterizeAllPages] = useState(false);
  const [dpi, setDpi] = useState<150 | 200 | 300>(200);
  const [stripMetadata, setStripMetadata] = useState(true);

  const [maxSizeBytes, setMaxSizeBytes] = useState(MAX_SIZE_BYTES);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<RedactProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const nextId = useRef(0);
  const loadSeq = useRef(0);
  const previewRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const drawingRef = useRef<DragDraft | null>(null);

  useEffect(() => {
    if (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      setMaxSizeBytes(MOBILE_MAX_BYTES);
    }
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!result) return undefined;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);

  useEffect(() => () => void pdfDoc?.destroy(), [pdfDoc]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { readonly promise: Promise<unknown>; cancel(): void } | null = null;
    if (!pdfDoc) {
      setPageView(null);
      return undefined;
    }
    void (async () => {
      try {
        const page = await pdfDoc.doc.getPage(currentPage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1400 / viewport.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width * scale));
        canvas.height = Math.max(1, Math.floor(viewport.height * scale));
        renderTask = page.render({
          canvas,
          viewport: page.getViewport({ scale }),
          background: '#ffffff',
        });
        await renderTask.promise;
        if (cancelled) {
          canvas.width = 0;
          canvas.height = 0;
          return;
        }
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        canvas.width = 0;
        canvas.height = 0;
        setPageView({
          dataUrl,
          pageNumber: currentPage,
          vw: viewport.width,
          vh: viewport.height,
        });
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'RenderingCancelledException' || /cancelled/i.test(name)) return;
        setError(toolErrorMessage(err, dict));
      }
    })();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, currentPage, dict]);

  async function onFile(incoming: File) {
    const seq = ++loadSeq.current;
    setError(null);
    setResult(null);
    setBoxes([]);
    setDraft(null);
    drawingRef.current = null;
    setPdfDoc(null);
    setPdfBytes(null);
    setPageCount(0);
    setFile(incoming);
    warmPdfLib();
    let doc: PdfJsDocument | null = null;
    try {
      const bytes = new Uint8Array(await incoming.arrayBuffer());
      if (seq !== loadSeq.current) return;
      doc = await loadPdfJsDocument(bytes);
      if (seq !== loadSeq.current) {
        await doc.destroy();
        return;
      }
      setPdfBytes(bytes);
      setPdfDoc(doc);
      setPageCount(doc.numPages);
      setCurrentPage(1);
    } catch (err) {
      if (doc) await doc.destroy();
      if (seq !== loadSeq.current) return;
      setFile(null);
      setError(toolErrorMessage(err, dict));
    }
  }

  function pointerToFrac(event: React.PointerEvent): { x: number; y: number } {
    const rect = previewRef.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
      y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
    };
  }

  function onSurfaceDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!readyView || busy || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = pointerToFrac(event);
    const next = { startX: x, startY: y, curX: x, curY: y };
    drawingRef.current = next;
    setDraft(next);
  }

  function onSurfaceMove(event: React.PointerEvent<HTMLDivElement>) {
    const cur = drawingRef.current;
    if (!cur || !readyView) return;
    const { x, y } = pointerToFrac(event);
    const next = { ...cur, curX: x, curY: y };
    drawingRef.current = next;
    setDraft(next);
  }

  function onSurfaceUp(event: React.PointerEvent<HTMLDivElement>) {
    const cur = drawingRef.current;
    if (!cur) return;
    drawingRef.current = null;
    setDraft(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const clamped = clampRedactionBox({
      page: currentPage - 1,
      xFrac: cur.startX,
      yFrac: cur.startY,
      wFrac: cur.curX - cur.startX,
      hFrac: cur.curY - cur.startY,
    });
    if (clamped) {
      setResult(null);
      setBoxes((prev) => [...prev, { ...clamped, id: nextId.current++ }]);
    }
  }

  function clearCurrentPage() {
    setResult(null);
    setBoxes((prev) => prev.filter((b) => b.page !== currentPage - 1));
  }

  function clearAllBoxes() {
    setResult(null);
    setBoxes([]);
  }

  async function process() {
    if (!pdfBytes || busy) return;
    if (boxes.length === 0 && !rasterizeAllPages && !stripMetadata) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const output = await redactPdf(
        pdfBytes,
        {
          boxes,
          fill,
          rasterizeAllPages,
          dpi,
          stripMetadata,
        },
        setProgress,
        controller.signal,
      );
      const blob = pdfBlob(output);
      setResult({ name: 'redacted.pdf', size: blob.size, url: URL.createObjectURL(blob), blob });
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(toolErrorMessage(err, dict));
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  }

  const readyView = pageView && pageView.pageNumber === currentPage ? pageView : null;
  const pageBoxes = boxes.filter((b) => b.page === currentPage - 1);
  const canProcess =
    Boolean(pdfBytes) && !busy && (boxes.length > 0 || rasterizeAllPages || stripMetadata);

  const draftRect = draft
    ? {
        left: Math.min(draft.startX, draft.curX),
        top: Math.min(draft.startY, draft.curY),
        width: Math.abs(draft.curX - draft.startX),
        height: Math.abs(draft.curY - draft.startY),
      }
    : null;

  return (
    <ToolShell
      title={copy.heading}
      intro={copy.intro}
      chips={ui.trustChips}
      privacyNote={ui.privacyNote}
      upload={
        <>
          <FileDropzone
            accept="pdf"
            multiple={false}
            maxFiles={1}
            currentCount={file ? 1 : 0}
            maxSizeBytes={maxSizeBytes}
            disabled={busy}
            onFiles={(files) => {
              if (files[0]) void onFile(files[0]);
            }}
            dict={dict}
          />
          {file ? (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5">
              <FileText className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                {file.name}
                <span className="ml-2 whitespace-nowrap text-xs text-slate-400">
                  {formatBytes(file.size)}
                </span>
              </span>
              <button
                type="button"
                aria-label={`${ui.remove}: ${file.name}`}
                disabled={busy}
                onClick={() => {
                  loadSeq.current += 1;
                  setFile(null);
                  setPdfBytes(null);
                  setPdfDoc(null);
                  setBoxes([]);
                  setResult(null);
                  setError(null);
                }}
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ) : null}
        </>
      }
      options={
        pdfDoc ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-slate-900">
                  {copy.fillLabel}
                </span>
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      ['black', copy.fillBlack],
                      ['white', copy.fillWhite],
                    ] as const
                  ).map(([val, label]) => (
                    <label key={val} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        name="redact-fill"
                        checked={fill === val}
                        onChange={() => {
                          setResult(null);
                          setFill(val);
                        }}
                        className="h-4 w-4 accent-brand-600"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="redact-dpi" className="mb-1.5 block text-sm font-semibold text-slate-900">
                  {copy.dpiLabel}
                </label>
                <select
                  id="redact-dpi"
                  value={dpi}
                  onChange={(e) => {
                    setResult(null);
                    setDpi(Number(e.target.value) as 150 | 200 | 300);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value={150}>{copy.dpi150}</option>
                  <option value={200}>{copy.dpi200}</option>
                  <option value={300}>{copy.dpi300}</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              <span className="block text-sm font-semibold text-slate-900">{copy.scopeLabel}</span>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="radio"
                    name="redact-scope"
                    checked={!rasterizeAllPages}
                    onChange={() => {
                      setResult(null);
                      setRasterizeAllPages(false);
                    }}
                    className="h-4 w-4 accent-brand-600"
                  />
                  {copy.scopeRedactedOnly}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="radio"
                    name="redact-scope"
                    checked={rasterizeAllPages}
                    onChange={() => {
                      setResult(null);
                      setRasterizeAllPages(true);
                    }}
                    className="h-4 w-4 accent-brand-600"
                  />
                  {copy.scopeAllPages}
                </label>
              </div>
            </div>

            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={stripMetadata}
                onChange={(e) => {
                  setResult(null);
                  setStripMetadata(e.target.checked);
                }}
                className="mt-0.5 h-4 w-4 accent-brand-600"
              />
              <span>
                <span className="font-semibold text-slate-900">{copy.stripMetadataLabel}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{copy.stripMetadataHint}</span>
              </span>
            </label>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    aria-label={copy.prevPage}
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden />
                  </button>
                  <span className="text-sm text-slate-700">
                    {copy.pageIndicator
                      .replace('{current}', String(currentPage))
                      .replace('{total}', String(pageCount))}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                    disabled={currentPage >= pageCount}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    aria-label={copy.nextPage}
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                    {copy.boxCount.replace('{count}', String(boxes.length))}
                  </span>
                  <button
                    type="button"
                    onClick={clearCurrentPage}
                    disabled={pageBoxes.length === 0 || busy}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Eraser className="h-3.5 w-3.5" aria-hidden />
                    {copy.clearPage}
                  </button>
                  <button
                    type="button"
                    onClick={clearAllBoxes}
                    disabled={boxes.length === 0 || busy}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    {copy.clearAll}
                  </button>
                </div>
              </div>

              <p className="mb-2 text-xs text-slate-500">{copy.drawHint}</p>

              <div
                ref={previewRef}
                onPointerDown={onSurfaceDown}
                onPointerMove={onSurfaceMove}
                onPointerUp={onSurfaceUp}
                onPointerCancel={onSurfaceUp}
                className="relative mx-auto w-full max-w-xl cursor-crosshair select-none touch-none overflow-hidden rounded-lg border border-slate-300 bg-slate-100"
                style={pageView ? { aspectRatio: `${pageView.vw}/${pageView.vh}` } : undefined}
              >
                {pageView ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={pageView.dataUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    draggable={false}
                  />
                ) : (
                  <div className="flex h-64 items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-hidden />
                  </div>
                )}

                {readyView &&
                  pageBoxes.map((box) => (
                    <div
                      key={box.id}
                      data-testid="redaction-box"
                      className={`absolute ${
                        fill === 'white'
                          ? 'border border-dashed border-slate-500 bg-white/95'
                          : 'bg-slate-950/90'
                      }`}
                      style={{
                        left: `${box.xFrac * 100}%`,
                        top: `${box.yFrac * 100}%`,
                        width: `${box.wFrac * 100}%`,
                        height: `${box.hFrac * 100}%`,
                      }}
                    >
                      <button
                        type="button"
                        aria-label={ui.remove}
                        onClick={(e) => {
                          e.stopPropagation();
                          setResult(null);
                          setBoxes((prev) => prev.filter((item) => item.id !== box.id));
                        }}
                        className="absolute -right-2 -top-2 rounded-full bg-white p-0.5 text-slate-600 shadow hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  ))}

                {draftRect ? (
                  <div
                    className={`pointer-events-none absolute border-2 border-brand-500 ${
                      fill === 'white' ? 'bg-white/70' : 'bg-slate-900/50'
                    }`}
                    style={{
                      left: `${draftRect.left * 100}%`,
                      top: `${draftRect.top * 100}%`,
                      width: `${draftRect.width * 100}%`,
                      height: `${draftRect.height * 100}%`,
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : undefined
      }
      action={
        <button
          type="button"
          onClick={() => void process()}
          disabled={!canProcess}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}
          {busy ? ui.processing : copy.button}
        </button>
      }
      status={
        <>
          {busy && progress ? (
            <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">
              {copy.processingPages
                .replace('{current}', String(progress.current))
                .replace('{total}', String(progress.total))}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          ) : null}
        </>
      }
      result={
        result ? (
          <>
            <DownloadCard
              fileName={result.name}
              sizeBytes={result.size}
              url={result.url}
              title={ui.readyTitle}
              downloadLabel={ui.download}
            />
            <ChainNext dict={dict} slug="redact-pdf" blob={result.blob} fileName={result.name} />
          </>
        ) : undefined
      }
    />
  );
}
