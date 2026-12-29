import { canvasToBlob } from './pdfjs';

export type HankoStyle = 'maru' | 'date' | 'kaku';
export type HankoFont = 'mincho' | 'gothic';
export type HankoColor = '#d62828' | '#b91c1c' | '#9b2226';

export interface HankoStampOptions {
  style: HankoStyle;
  /** Primary name / company name text. */
  text: string;
  /** Top label for date stamp (e.g. "確認"). */
  topText?: string;
  /** Date string for date stamp (e.g. "2026.12.29"). */
  dateText?: string;
  /** Pad kaku stamp with "印" or "之印" to fill a square grid nicely. */
  autoPadIn?: boolean;
  font?: HankoFont;
  color?: HankoColor;
  /** Output canvas width/height in pixels (default 480). */
  size?: number;
}

export interface StampGlyphCell {
  char: string;
  /** Center position in normalized coordinates [0, 1]. */
  x: number;
  y: number;
  /** Font size ratio relative to stamp diameter/width. */
  sizeRatio: number;
  /** Rotate 90° clockwise for Japanese prolonged sound mark "ー". */
  rotate90: boolean;
}

const MINCHO_STACK =
  "'Hiragino Mincho ProN', 'Yu Mincho', 'YuMincho', 'MS PMincho', 'Noto Serif JP', serif";
const GOTHIC_STACK =
  "'Hiragino Kaku Gothic ProN', 'Hiragino Sans', 'Yu Gothic', 'YuGothic', 'Meiryo', sans-serif";

function splitGlyphs(raw: string): string[] {
  return Array.from(raw.replace(/[\s\u3000]+/g, ''));
}

function isVerticalRotChar(ch: string): boolean {
  return ch === 'ー' || ch === '－' || ch === '―' || ch === '–' || ch === '—';
}

export function todayDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

/**
 * Computes normalized glyph positions for a round seal (丸印・認印).
 * - 1–3 chars: single vertical column
 * - 4 chars: 2 columns, right-to-left (top-right, bottom-right, top-left, bottom-left)
 * - 5–6 chars: 2 balanced columns, right-to-left
 */
export function layoutMaruGlyphs(text: string): StampGlyphCell[] {
  const chars = splitGlyphs(text).slice(0, 6);
  if (chars.length === 0) return [];

  if (chars.length === 1) {
    return [{ char: chars[0], x: 0.5, y: 0.5, sizeRatio: 0.54, rotate90: isVerticalRotChar(chars[0]) }];
  }
  if (chars.length === 2) {
    return [
      { char: chars[0], x: 0.5, y: 0.34, sizeRatio: 0.34, rotate90: isVerticalRotChar(chars[0]) },
      { char: chars[1], x: 0.5, y: 0.66, sizeRatio: 0.34, rotate90: isVerticalRotChar(chars[1]) },
    ];
  }
  if (chars.length === 3) {
    return [
      { char: chars[0], x: 0.5, y: 0.255, sizeRatio: 0.245, rotate90: isVerticalRotChar(chars[0]) },
      { char: chars[1], x: 0.5, y: 0.5, sizeRatio: 0.245, rotate90: isVerticalRotChar(chars[1]) },
      { char: chars[2], x: 0.5, y: 0.745, sizeRatio: 0.245, rotate90: isVerticalRotChar(chars[2]) },
    ];
  }

  // 4–6 chars: 2 columns, right column first (traditional Japanese seal reading order).
  const rightCount = Math.ceil(chars.length / 2);
  const leftCount = chars.length - rightCount;
  const cols: [string[], number][] = [
    [chars.slice(0, rightCount), 0.64],
    [chars.slice(rightCount), 0.36],
  ];
  const cells: StampGlyphCell[] = [];
  const sizeRatio = Math.max(rightCount, leftCount) === 2 ? 0.235 : 0.195;
  for (const [colChars, x] of cols) {
    const span = colChars.length === 2 ? 0.34 : 0.46;
    const step = colChars.length > 1 ? span / (colChars.length - 1) : 0;
    const startY = 0.5 - span / 2;
    colChars.forEach((char, idx) => {
      cells.push({
        char,
        x,
        y: colChars.length === 1 ? 0.5 : startY + idx * step,
        sizeRatio,
        rotate90: isVerticalRotChar(char),
      });
    });
  }
  return cells;
}

/**
 * Pads square-seal (角印) text with "印" / "之印" when autoPadIn is enabled
 * so the characters fill a neat 2×2, 3×3, or 4×4 grid.
 */
export function padKakuText(text: string, autoPadIn: boolean): string[] {
  const chars = splitGlyphs(text).slice(0, 16);
  if (chars.length === 0) return [];
  if (!autoPadIn) return chars;

  const last = chars[chars.length - 1];
  const endsWithIn = last === '印';
  const gridTarget = chars.length <= 4 ? 4 : chars.length <= 9 ? 9 : 16;
  const missing = gridTarget - chars.length;

  if (missing === 0 || endsWithIn) return chars;
  if (missing === 1) return [...chars, '印'];
  if (missing >= 2) return [...chars, '之', '印'];
  return chars;
}

/**
 * Computes normalized glyph positions for a square seal (角印・社印).
 * Characters flow in vertical columns from right to left, top to bottom.
 */
export function layoutKakuGlyphs(text: string, autoPadIn = true): StampGlyphCell[] {
  const chars = padKakuText(text, autoPadIn);
  if (chars.length === 0) return [];

  const n = chars.length;
  const gridCols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
  const gridRows = Math.ceil(n / gridCols);
  const pad = 0.17;
  const inner = 1 - pad * 2;
  const cellW = inner / gridCols;
  const cellH = inner / gridRows;
  const sizeRatio = Math.min(cellW, cellH) * 0.84;

  const cells: StampGlyphCell[] = [];
  for (let i = 0; i < n; i += 1) {
    const colFromRight = Math.floor(i / gridRows);
    const row = i % gridRows;
    const col = gridCols - 1 - colFromRight;
    cells.push({
      char: chars[i],
      x: pad + cellW * (col + 0.5),
      y: pad + cellH * (row + 0.5),
      sizeRatio,
      rotate90: isVerticalRotChar(chars[i]),
    });
  }
  return cells;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  cell: StampGlyphCell,
  size: number,
  fontStack: string,
) {
  const px = Math.round(cell.sizeRatio * size);
  ctx.save();
  ctx.translate(cell.x * size, cell.y * size);
  if (cell.rotate90) ctx.rotate(Math.PI / 2);
  ctx.font = `700 ${px}px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cell.char, 0, 0);
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Generates a transparent PNG Japanese electronic hanko stamp locally on Canvas.
 * Never uses fetch('data:...'), honoring strict CSP connect-src 'self' blob:.
 */
export async function renderHankoStampPng(
  opts: HankoStampOptions,
): Promise<{ dataUrl: string; aspect: number }> {
  const size = opts.size ?? 480;
  const color = opts.color ?? '#d62828';
  const fontStack = opts.font === 'gothic' ? GOTHIC_STACK : MINCHO_STACK;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('Canvas 2D is not available');
  }

  try {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    if (opts.style === 'maru') {
      const border = Math.round(size * 0.045);
      const radius = size / 2 - border - size * 0.03;
      ctx.lineWidth = border;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      ctx.stroke();

      const cells = layoutMaruGlyphs(opts.text);
      for (const cell of cells) drawGlyph(ctx, cell, size, fontStack);
    } else if (opts.style === 'date') {
      const border = Math.round(size * 0.04);
      const radius = size / 2 - border - size * 0.03;
      const lineTopY = size * 0.36;
      const lineBottomY = size * 0.64;

      ctx.lineWidth = border;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius - border / 2, 0, Math.PI * 2);
      ctx.clip();

      ctx.lineWidth = Math.max(2, Math.round(size * 0.022));
      ctx.beginPath();
      ctx.moveTo(0, lineTopY);
      ctx.lineTo(size, lineTopY);
      ctx.moveTo(0, lineBottomY);
      ctx.lineTo(size, lineBottomY);
      ctx.stroke();

      // Top text (e.g. "確認")
      const top = (opts.topText ?? '確認').trim().slice(0, 5);
      if (top) {
        const len = Array.from(top).length;
        const px = Math.round(size * (len <= 2 ? 0.145 : len === 3 ? 0.125 : 0.105));
        ctx.font = `700 ${px}px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(top, size / 2, size * 0.235, radius * 1.4);
      }

      // Middle date text (e.g. "2026.12.29")
      const dateStr = (opts.dateText ?? todayDateStamp()).trim().slice(0, 14);
      if (dateStr) {
        const px = Math.round(size * 0.12);
        ctx.font = `700 ${px}px ${GOTHIC_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dateStr, size / 2, size * 0.5, radius * 1.72);
      }

      // Bottom name text (1–5 chars)
      const bottom = splitGlyphs(opts.text).slice(0, 5).join('');
      if (bottom) {
        const len = Array.from(bottom).length;
        const px = Math.round(size * (len <= 2 ? 0.15 : len === 3 ? 0.13 : len === 4 ? 0.11 : 0.095));
        ctx.font = `700 ${px}px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bottom, size / 2, size * 0.765, radius * 1.4);
      }

      ctx.restore();
    } else {
      // Kaku (square company seal)
      const border = Math.round(size * 0.048);
      const inset = size * 0.075;
      const side = size - inset * 2;
      ctx.lineWidth = border;
      drawRoundedRect(ctx, inset, inset, side, side, size * 0.04);
      ctx.stroke();

      const cells = layoutKakuGlyphs(opts.text, opts.autoPadIn ?? true);
      for (const cell of cells) drawGlyph(ctx, cell, size, fontStack);
    }

    const blob = await canvasToBlob(canvas, 'image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      dataUrl: `data:image/png;base64,${bytesToBase64(bytes)}`,
      aspect: 1,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
