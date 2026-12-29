'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookmarkPlus, FileText, Loader2, Trash2 } from 'lucide-react';
import type { Dictionary } from '@/i18n/locales/ja';
import {
  DEFAULT_PROTECT_PERMISSIONS,
  protectPdf,
  type ProtectPermissions,
} from '@/lib/pdf/protect';
import type { HeavyProgress } from '@/lib/pdf/heavy-worker';
import {
  deleteProtectPreset,
  MAX_PROTECT_PRESETS,
  readPresets,
  saveProtectPreset,
  subscribePresets,
  type SavedProtectPreset,
} from '@/lib/presets';
import { FileDropzone } from './FileDropzone';
import { ToolShell } from './ToolShell';
import { ChainNext } from './ChainNext';
import { DownloadCard, formatBytes } from './DownloadCard';
import { EngineStatus } from './EngineStatus';
import { pdfBlob } from './blob';
import { toolErrorMessage } from './tool-error';
import { useProStatus } from './use-pro-status';

interface ProtectPdfToolProps {
  dict: Dictionary;
}

interface Result {
  name: string;
  size: number;
  url: string;
  blob: Blob;
}

const MAX_SIZE_BYTES = 100 * 1024 * 1024;
const MOBILE_MAX_BYTES = 50 * 1024 * 1024;
const MIN_PASSWORD_LENGTH = 6;
/** Approximate qpdf wasm size, shown in the first-run download note. */
const ENGINE_SIZE_MB = '1.2';

type Printing = ProtectPermissions['printing'];

export function ProtectPdfTool({ dict }: ProtectPdfToolProps) {
  const ui = dict.toolUi;
  const copy = dict.toolPages['protect-pdf'];
  const { pro } = useProStatus();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [permissions, setPermissions] = useState<ProtectPermissions>(DEFAULT_PROTECT_PERMISSIONS);
  const [presets, setPresets] = useState<SavedProtectPreset[]>([]);
  const [presetLabel, setPresetLabel] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);
  const [maxSizeBytes, setMaxSizeBytes] = useState(MAX_SIZE_BYTES);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<HeavyProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const refresh = () => setPresets(readPresets().protect);
    refresh();
    return subscribePresets(refresh);
  }, []);

  useEffect(() => {
    if (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      setMaxSizeBytes(MOBILE_MAX_BYTES);
    }
  }, []);

  useEffect(() => {
    if (!result) return undefined;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);

  // Terminate the worker when the component unmounts mid-task.
  useEffect(() => () => abortRef.current?.abort(), []);

  function setFlag(key: keyof Omit<ProtectPermissions, 'printing'>, value: boolean) {
    setPermissions((current) => ({ ...current, [key]: value }));
  }

  function handleSavePreset() {
    setPresetError(null);
    const label = presetLabel.trim();
    if (!label) return;
    const res = saveProtectPreset({ label, permissions });
    if (!res.ok) {
      setPresetError(
        res.error === 'limit'
          ? dict.pro.presetsLimitReached.replace('{max}', String(MAX_PROTECT_PRESETS))
          : dict.pro.presetsStorageError,
      );
      return;
    }
    setPresetLabel('');
    setPresets(res.store.protect);
  }

  function handleDeletePreset(id: string) {
    setPresetError(null);
    if (!deleteProtectPreset(id)) {
      setPresetError(dict.pro.presetsStorageError);
      return;
    }
    setPresets(readPresets().protect);
  }

  async function process() {
    if (!file) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(copy.passwordTooShort);
      return;
    }
    // qpdf receives the password as a positional argv entry — a leading '-'
    // would be parsed as an option, so reject it before touching the engine.
    if (password.startsWith('-')) {
      setError(copy.passwordStartsWithDash);
      return;
    }
    if (password !== confirm) {
      setError(copy.passwordMismatch);
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const output = await protectPdf(bytes, password, permissions, setProgress, controller.signal);
      const blob = pdfBlob(output);
      setResult({ name: 'protected.pdf', size: blob.size, url: URL.createObjectURL(blob), blob });
    } catch (err) {
      setError(toolErrorMessage(err, dict));
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  }

  const flagToggles: Array<{
    key: keyof Omit<ProtectPermissions, 'printing'>;
    label: string;
  }> = [
    { key: 'copying', label: copy.allowCopying },
    { key: 'modifying', label: copy.allowModifying },
    { key: 'annotating', label: copy.allowAnnotating },
    { key: 'assembling', label: copy.allowAssembling },
    { key: 'accessibility', label: copy.allowAccessibility },
  ];

  const printingOptions: Array<{ value: Printing; label: string }> = [
    { value: 'full', label: copy.printFull },
    { value: 'low', label: copy.printLow },
    { value: 'none', label: copy.printNone },
  ];

  return (
    <ToolShell
      title={copy.heading}
      intro={
        <>
          {copy.intro}
          <span className="mt-2 block">
            かけ方の手順は「
            <Link href="/guides/how-to-password-protect-pdf/" className="font-medium text-brand-700 underline-offset-2 hover:underline">
              PDFにパスワードをかける方法
            </Link>
            」をご覧ください。
          </span>
        </>
      }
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
              setError(null);
              setResult(null);
              setFile(files[0] ?? null);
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
                  setFile(null);
                  setResult(null);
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
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-900">
              {copy.passwordLabel}
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-700 focus:border-brand-500 focus:outline-none"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-900">
              {copy.confirmLabel}
              <input
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-700 focus:border-brand-500 focus:outline-none"
              />
            </label>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                {dict.pro.presetsLabel}
                {!pro ? (
                  <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                    {dict.pro.proOnly}
                  </span>
                ) : null}
              </span>
              {!pro ? (
                <Link
                  href="/pricing/"
                  className="text-xs font-medium text-brand-700 underline-offset-2 hover:underline"
                >
                  {dict.pro.presetsProNote}
                </Link>
              ) : null}
            </div>
            {pro ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={presetLabel}
                  maxLength={40}
                  placeholder={dict.pro.presetsSavePlaceholder}
                  onChange={(e) => setPresetLabel(e.target.value)}
                  className="w-44 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  disabled={!presetLabel.trim() || presets.length >= MAX_PROTECT_PRESETS}
                  className="inline-flex items-center gap-1 rounded-md border border-brand-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-40"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden />
                  {dict.pro.presetsSave}
                </button>
              </div>
            ) : null}
            {presetError ? <p className="mt-1.5 text-xs text-red-600">{presetError}</p> : null}
            {presets.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setPermissions({ ...preset.permissions })}
                      className="font-medium text-slate-800 hover:text-brand-700"
                    >
                      {preset.label}
                    </button>
                    <button
                      type="button"
                      aria-label={`${dict.pro.presetsDelete}: ${preset.label}`}
                      onClick={() => handleDeletePreset(preset.id)}
                      className="rounded p-0.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            ) : pro ? (
              <p className="mt-1.5 text-xs text-slate-500">{dict.pro.presetsEmpty}</p>
            ) : null}
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">
              {copy.permissionsHeading}
            </legend>
            <div className="mt-2 space-y-3">
              <div>
                <span className="text-sm text-slate-700">{copy.printingLabel}</span>
                <div className="mt-1.5 flex flex-wrap gap-4">
                  {printingOptions.map((option) => (
                    <label key={option.value} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        name="protect-printing"
                        checked={permissions.printing === option.value}
                        onChange={() =>
                          setPermissions((current) => ({ ...current, printing: option.value }))
                        }
                        className="h-4 w-4 accent-brand-600"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              {flagToggles.map((toggle) => (
                <label key={toggle.key} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={permissions[toggle.key]}
                    onChange={(event) => setFlag(toggle.key, event.target.checked)}
                    className="h-4 w-4 accent-brand-600"
                  />
                  {toggle.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      }
      action={
        <button
          type="button"
          onClick={process}
          disabled={busy || !file}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}
          {busy ? ui.processing : copy.button}
        </button>
      }
      status={
        <>
          {progress ? (
            <EngineStatus progress={progress} dict={dict} engineSizeMb={ENGINE_SIZE_MB} />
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
            <ChainNext dict={dict} slug="protect-pdf" blob={result.blob} fileName={result.name} />
          </>
        ) : undefined
      }
    />
  );
}
