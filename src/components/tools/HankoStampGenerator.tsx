'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import type { Dictionary } from '@/i18n/locales/ja';
import {
  renderHankoStampPng,
  todayDateStamp,
  type HankoColor,
  type HankoFont,
  type HankoStyle,
} from '@/lib/pdf/hanko-stamp';
import {
  deleteSealPreset,
  MAX_SEAL_PRESETS,
  readPresets,
  saveSealPreset,
  subscribePresets,
  type SavedSealPreset,
} from '@/lib/presets';
import { useProStatus } from './use-pro-status';

interface HankoStampGeneratorProps {
  dict: Dictionary;
  onChange: (stamp: { dataUrl: string; aspect: number } | null) => void;
}

const COLOR_OPTIONS: Array<{ value: HankoColor; key: 'colorShu' | 'colorKoishu' | 'colorAkane' }> = [
  { value: '#d62828', key: 'colorShu' },
  { value: '#b91c1c', key: 'colorKoishu' },
  { value: '#9b2226', key: 'colorAkane' },
];

/**
 * Local Canvas electronic Japanese hanko generator (丸印・データ印・角印).
 * Produces transparent PNG data URLs with zero uploads and supports Pro
 * localStorage presets (up to 5 seals).
 */
export function HankoStampGenerator({ dict, onChange }: HankoStampGeneratorProps) {
  const copy = dict.hankoStamp;
  const { pro } = useProStatus();

  const [style, setStyle] = useState<HankoStyle>('maru');
  const [text, setText] = useState('佐藤');
  const [topText, setTopText] = useState(copy.topTextDefault);
  const [dateText, setDateText] = useState(() => todayDateStamp());
  const [autoPadIn, setAutoPadIn] = useState(true);
  const [font, setFont] = useState<HankoFont>('mincho');
  const [color, setColor] = useState<HankoColor>('#d62828');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activePresetUrl, setActivePresetUrl] = useState<string | null>(null);

  const [presets, setPresets] = useState<SavedSealPreset[]>([]);
  const [presetLabel, setPresetLabel] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setPresets(readPresets().seals);
    refresh();
    return subscribePresets(refresh);
  }, []);

  useEffect(() => {
    if (activePresetUrl) return undefined;
    const cleaned = text.trim();
    if (!cleaned) {
      setPreviewUrl(null);
      onChange(null);
      return undefined;
    }
    let cancelled = false;
    void renderHankoStampPng({
      style,
      text: cleaned,
      topText,
      dateText,
      autoPadIn,
      font,
      color,
    })
      .then((res) => {
        if (cancelled) return;
        setPreviewUrl(res.dataUrl);
        onChange(res);
      })
      .catch(() => {
        if (cancelled) return;
        setPreviewUrl(null);
        onChange(null);
      });
    return () => {
      cancelled = true;
    };
    // onChange is a React state setter from parent tools.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style, text, topText, dateText, autoPadIn, font, color, activePresetUrl]);

  function clearPresetOverride() {
    if (activePresetUrl) setActivePresetUrl(null);
  }

  function handleSavePreset() {
    setPresetError(null);
    const dataUrl = activePresetUrl ?? previewUrl;
    if (!dataUrl) return;
    const label = (presetLabel.trim() || text.trim()).slice(0, 40);
    if (!label) return;
    const res = saveSealPreset({ label, dataUrl, aspect: 1 });
    if (!res.ok) {
      setPresetError(
        res.error === 'limit'
          ? dict.pro.presetsLimitReached.replace('{max}', String(MAX_SEAL_PRESETS))
          : dict.pro.presetsStorageError,
      );
      return;
    }
    setPresetLabel('');
    setPresets(res.store.seals);
  }

  function handleApplyPreset(preset: SavedSealPreset) {
    setPresetError(null);
    setActivePresetUrl(preset.dataUrl);
    setPreviewUrl(preset.dataUrl);
    onChange({ dataUrl: preset.dataUrl, aspect: preset.aspect });
  }

  function handleDeletePreset(id: string) {
    setPresetError(null);
    const target = presets.find((p) => p.id === id);
    if (!deleteSealPreset(id)) {
      setPresetError(dict.pro.presetsStorageError);
      return;
    }
    if (target && activePresetUrl === target.dataUrl) {
      setActivePresetUrl(null);
    }
    setPresets(readPresets().seals);
  }

  const maxLength = style === 'kaku' ? 16 : style === 'date' ? 5 : 6;

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <div className="space-y-3">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              {copy.styleLabel}
            </span>
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1">
              {(
                [
                  ['maru', copy.styleMaru],
                  ['date', copy.styleDate],
                  ['kaku', copy.styleKaku],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    clearPresetOverride();
                    setStyle(value);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    style === value && !activePresetUrl
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-xs font-semibold text-slate-700">
            {copy.textLabel}
            <input
              type="text"
              value={text}
              maxLength={maxLength}
              placeholder={copy.textPlaceholder}
              onChange={(e) => {
                clearPresetOverride();
                setText(e.target.value);
              }}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-brand-500 focus:outline-none"
            />
            <span className="mt-1 block font-normal text-slate-500">
              {style === 'kaku' ? copy.textHintKaku : copy.textHintMaru}
            </span>
          </label>

          {style === 'date' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                {copy.topTextLabel}
                <input
                  type="text"
                  value={topText}
                  maxLength={5}
                  onChange={(e) => {
                    clearPresetOverride();
                    setTopText(e.target.value);
                  }}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-normal text-slate-900 focus:border-brand-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {copy.dateTextLabel}
                <input
                  type="text"
                  value={dateText}
                  maxLength={14}
                  onChange={(e) => {
                    clearPresetOverride();
                    setDateText(e.target.value);
                  }}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm font-normal text-slate-900 focus:border-brand-500 focus:outline-none"
                />
              </label>
            </div>
          ) : null}

          {style === 'kaku' ? (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={autoPadIn}
                onChange={(e) => {
                  clearPresetOverride();
                  setAutoPadIn(e.target.checked);
                }}
                className="h-4 w-4 accent-brand-600"
              />
              {copy.autoPadInLabel}
            </label>
          ) : null}

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-700">
                {copy.fontLabel}
              </span>
              <div className="inline-flex gap-1">
                {(
                  [
                    ['mincho', copy.fontMincho],
                    ['gothic', copy.fontGothic],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      clearPresetOverride();
                      setFont(value);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      font === value
                        ? 'border-brand-500 bg-brand-50 text-brand-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-700">
                {copy.colorLabel}
              </span>
              <div className="inline-flex gap-1.5">
                {COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      clearPresetOverride();
                      setColor(opt.value);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                      color === opt.value
                        ? 'border-slate-900 bg-white font-semibold text-slate-900'
                        : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: opt.value }}
                      aria-hidden
                    />
                    {copy[opt.key]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center">
          <span className="mb-1.5 text-xs font-medium text-slate-500">{copy.previewLabel}</span>
          <div
            className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-lg border border-slate-300"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              backgroundColor: '#f8fafc',
            }}
          >
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="" className="h-28 w-28 object-contain" />
            ) : (
              <span className="px-2 text-center text-[11px] text-slate-400">{copy.emptyHint}</span>
            )}
          </div>
        </div>
      </div>

      {/* Saved seal presets (localStorage, Pro to save) */}
      <div className="border-t border-slate-200 pt-3">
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
              disabled={!previewUrl || presets.length >= MAX_SEAL_PRESETS}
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
                className={`inline-flex items-center gap-1.5 rounded-lg border bg-white px-2 py-1 text-xs ${
                  activePresetUrl === preset.dataUrl ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:text-brand-700"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preset.dataUrl} alt="" className="h-5 w-5 object-contain" />
                  <span>{preset.label}</span>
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
    </div>
  );
}
