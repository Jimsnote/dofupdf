'use client';

import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { FileText, Loader2, Trash2 } from 'lucide-react';
import type { Dictionary } from '@/i18n/locales/ja';
import { applyNameRuleBatch, buildLogCsv, type BatchLogRow, type NameRule } from '@/lib/pdf/batch';
import { redactPdf, sanitizePdfMetadataOnly } from '@/lib/pdf/redact';
import { FileDropzone } from './FileDropzone';
import { ToolShell } from './ToolShell';
import { DownloadCard, formatBytes } from './DownloadCard';
import { ProGateBanner } from './ProGateBanner';
import { toolErrorMessage } from './tool-error';
import { useProStatus } from './use-pro-status';

interface BatchSanitizeToolProps {
  dict: Dictionary;
}

type RowStatus = 'idle' | 'working' | 'done' | 'failed';
type SanitizeMode = 'metadata' | 'raster';

interface Row {
  id: number;
  file: File;
  status: RowStatus;
  error?: string;
}

interface Result {
  name: string;
  size: number;
  url: string;
}

const FREE_BATCH_MAX = 3;
const PRO_BATCH_MAX = 50;
const DESKTOP_MAX_BYTES = 100 * 1024 * 1024;
const MOBILE_MAX_BYTES = 50 * 1024 * 1024;
const TOTAL_MAX_MB = 200;
const TOTAL_MAX_BYTES = TOTAL_MAX_MB * 1024 * 1024;

export function BatchSanitizeTool({ dict }: BatchSanitizeToolProps) {
  const ui = dict.toolUi;
  const batch = ui.errors.batch;
  const copy = dict.toolPages['redact-pdf'];
  const { pro, loading: proLoading } = useProStatus();

  const [rows, setRows] = useState<Row[]>([]);
  const [sanitizeMode, setSanitizeMode] = useState<SanitizeMode>('metadata');
  const [dpi, setDpi] = useState<150 | 200>(150);
  const [nameRule, setNameRule] = useState<NameRule>('original');
  const [maxSizeBytes, setMaxSizeBytes] = useState(DESKTOP_MAX_BYTES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partialNote, setPartialNote] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const nextId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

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

  const patch = (id: number, next: Partial<Row>) =>
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...next } : row)));

  function addFiles(files: File[]) {
    setError(null);
    setResult(null);
    setPartialNote(null);
    const room = PRO_BATCH_MAX - rows.length;
    const accepted = files.slice(0, Math.max(0, room));
    if (files.length > room) {
      setError(ui.errors.tooManyFiles.replace('{max}', String(pro ? PRO_BATCH_MAX : FREE_BATCH_MAX)));
    }
    if (accepted.length === 0) return;
    const totalBytes =
      rows.reduce((sum, row) => sum + row.file.size, 0) +
      accepted.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > TOTAL_MAX_BYTES) {
      setError(ui.errors.totalTooLarge.replace('{max}', String(TOTAL_MAX_MB)));
      return;
    }
    setRows((prev) => [
      ...prev,
      ...accepted.map((file) => ({ id: nextId.current++, file, status: 'idle' as const })),
    ]);
  }

  function removeRow(id: number) {
    setResult(null);
    setRows((prev) => prev.filter((row) => row.id !== id));
  }

  function trimToFree() {
    setResult(null);
    setRows((prev) => prev.slice(0, FREE_BATCH_MAX));
  }

  const blockedByPro = rows.length > FREE_BATCH_MAX && !pro;

  async function processBatch() {
    if (rows.length === 0 || busy || blockedByPro) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setPartialNote(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const finalNames = applyNameRuleBatch(
      rows.map((row) => row.file.name),
      pro ? nameRule : 'original',
      '_sanitized',
    );
    const zip = new JSZip();
    const log: BatchLogRow[] = [];
    let failed = 0;
    let completed = 0;
    let aborted = false;

    try {
      for (let i = 0; i < rows.length; i += 1) {
        if (controller.signal.aborted) {
          aborted = true;
          break;
        }
        const row = rows[i];
        patch(row.id, { status: 'working', error: undefined });
        try {
          const bytes = new Uint8Array(await row.file.arrayBuffer());
          const output =
            sanitizeMode === 'metadata'
              ? await sanitizePdfMetadataOnly(bytes)
              : await redactPdf(
                  bytes,
                  {
                    boxes: [],
                    fill: 'black',
                    rasterizeAllPages: true,
                    dpi,
                    stripMetadata: true,
                  },
                  undefined,
                  controller.signal,
                );
          zip.file(finalNames[i], output);
          completed += 1;
          patch(row.id, { status: 'done' });
          log.push({
            originalName: row.file.name,
            outputName: finalNames[i],
            status: batch.statusDone,
            processedAt: new Date().toISOString(),
          });
        } catch (err) {
          if (controller.signal.aborted) {
            patch(row.id, { status: 'idle' });
            aborted = true;
            break;
          }
          failed += 1;
          const message = toolErrorMessage(err, dict);
          patch(row.id, { status: 'failed', error: message });
          log.push({
            originalName: row.file.name,
            outputName: '',
            status: `${batch.statusFailed}（${message}）`,
            processedAt: new Date().toISOString(),
          });
        }
      }

      if (aborted) {
        if (completed > 0) {
          if (pro) zip.file('log.csv', buildLogCsv(log));
          const blob = await zip.generateAsync({ type: 'blob' });
          setResult({
            name: 'sanitized-batch.zip',
            size: blob.size,
            url: URL.createObjectURL(blob),
          });
          setPartialNote(batch.interrupted.replace('{done}', String(completed)));
        } else {
          setPartialNote(batch.interruptedNone);
        }
        return;
      }

      if (failed === rows.length) {
        setError(ui.errors.generic);
        return;
      }
      if (pro) zip.file('log.csv', buildLogCsv(log));
      if (failed > 0) {
        setPartialNote(batch.partialFailure.replace('{failed}', String(failed)));
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      setResult({
        name: 'sanitized-batch.zip',
        size: blob.size,
        url: URL.createObjectURL(blob),
      });
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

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
            multiple
            maxFiles={PRO_BATCH_MAX}
            currentCount={rows.length}
            maxSizeBytes={maxSizeBytes}
            disabled={busy}
            onFiles={addFiles}
            dict={dict}
          />
          {rows.length > 0 ? (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                    <th className="px-3 py-2 font-semibold">{batch.queueFile}</th>
                    <th className="px-3 py-2 font-semibold">{batch.queueSize}</th>
                    <th className="px-3 py-2 font-semibold">{batch.queueStatus}</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="max-w-[240px] px-3 py-2">
                        <span className="flex items-center gap-2">
                          {row.status === 'working' ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" aria-hidden />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                          )}
                          <span className="truncate text-slate-700" title={row.file.name}>
                            {row.file.name}
                          </span>
                        </span>
                        {row.status === 'failed' && row.error ? (
                          <span className="mt-0.5 block text-xs text-red-600">{row.error}</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-slate-500">{formatBytes(row.file.size)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={
                            row.status === 'done'
                              ? 'text-emerald-700'
                              : row.status === 'failed'
                                ? 'text-red-600'
                                : row.status === 'working'
                                  ? 'text-brand-700'
                                  : 'text-slate-500'
                          }
                        >
                          {row.status === 'idle'
                            ? batch.statusIdle
                            : row.status === 'working'
                              ? batch.statusWorking
                              : row.status === 'done'
                                ? batch.statusDone
                                : batch.statusFailed}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          aria-label={`${ui.remove}: ${row.file.name}`}
                          onClick={() => removeRow(row.id)}
                          disabled={busy}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      }
      options={
        rows.length > 0 ? (
          <div className="space-y-5">
            {blockedByPro && !proLoading ? (
              <ProGateBanner
                dict={dict}
                count={rows.length}
                freeMax={FREE_BATCH_MAX}
                onTrimToFree={trimToFree}
              />
            ) : null}

            <fieldset className="space-y-2.5">
              <legend className="text-sm font-semibold text-slate-900">
                {dict.pro.batchSanitizeModeLabel}
              </legend>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  name="sanitize-mode"
                  checked={sanitizeMode === 'metadata'}
                  onChange={() => {
                    setResult(null);
                    setSanitizeMode('metadata');
                  }}
                  className="h-4 w-4 accent-brand-600"
                />
                {dict.pro.batchSanitizeModeMeta}
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="radio"
                  name="sanitize-mode"
                  checked={sanitizeMode === 'raster'}
                  onChange={() => {
                    setResult(null);
                    setSanitizeMode('raster');
                  }}
                  className="h-4 w-4 accent-brand-600"
                />
                {dict.pro.batchSanitizeModeRaster}
              </label>
            </fieldset>

            {sanitizeMode === 'raster' ? (
              <div>
                <label htmlFor="sanitize-dpi" className="text-sm font-semibold text-slate-900">
                  {dict.pro.batchSanitizeDpiLabel}
                </label>
                <select
                  id="sanitize-dpi"
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value) as 150 | 200)}
                  className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:max-w-xs"
                >
                  <option value={150}>{copy.dpi150}</option>
                  <option value={200}>{copy.dpi200}</option>
                </select>
              </div>
            ) : null}

            <div>
              <label htmlFor="sanitize-name-rule" className="text-sm font-semibold text-slate-900">
                {batch.nameRuleLabel}
                {!pro ? (
                  <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700">
                    {dict.pro.proOnly}
                  </span>
                ) : null}
              </label>
              <select
                id="sanitize-name-rule"
                value={pro ? nameRule : 'original'}
                onChange={(e) => setNameRule(e.target.value as NameRule)}
                disabled={!pro || busy}
                className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 sm:max-w-md"
              >
                <option value="original">{batch.nameRuleOriginal}</option>
                <option value="suffix">{dict.pro.batchSanitizeNameSuffix}</option>
                <option value="serial">{batch.nameRuleSerial}</option>
              </select>
            </div>
          </div>
        ) : undefined
      }
      action={
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void processBatch()}
            disabled={rows.length === 0 || busy || blockedByPro}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}
            {busy ? ui.processing : dict.pro.batchSanitizeButton}
          </button>
          {busy ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              {batch.interrupt}
            </button>
          ) : null}
        </div>
      }
      status={
        <>
          {partialNote ? (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{partialNote}</p>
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
          <DownloadCard
            fileName={result.name}
            sizeBytes={result.size}
            url={result.url}
            title={ui.readyTitle}
            downloadLabel={ui.download}
          />
        ) : undefined
      }
    />
  );
}
