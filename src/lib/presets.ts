import type { ProtectPermissions } from './pdf/protect';

/**
 * Local-only user presets stored in browser localStorage.
 * Presets never leave the device and are disclosed in the privacy policy.
 */

export const PRESETS_STORAGE_KEY = 'dofupdf-presets-v1';
export const MAX_SEAL_PRESETS = 5;
export const MAX_INVOICE_PRESETS = 10;
export const MAX_PROTECT_PRESETS = 5;

export interface SavedSealPreset {
  id: string;
  label: string;
  dataUrl: string;
  aspect: number;
  createdAt: number;
}

export interface SavedInvoicePreset {
  id: string;
  label: string;
  vendor: string;
  template: string;
  createdAt: number;
}

export interface SavedProtectPreset {
  id: string;
  label: string;
  permissions: ProtectPermissions;
  createdAt: number;
}

export interface UserPresetsStore {
  seals: SavedSealPreset[];
  invoices: SavedInvoicePreset[];
  protect: SavedProtectPreset[];
}

export type PresetSaveResult<T> =
  | { ok: true; item: T; store: UserPresetsStore }
  | { ok: false; error: 'storage' | 'limit' | 'invalid' };

const EMPTY_STORE: UserPresetsStore = {
  seals: [],
  invoices: [],
  protect: [],
};

const listeners = new Set<() => void>();
let storageListenerAttached = false;

function emit() {
  for (const listener of listeners) listener();
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function isValidPermissions(value: unknown): value is ProtectPermissions {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    (v.printing === 'full' || v.printing === 'low' || v.printing === 'none') &&
    typeof v.copying === 'boolean' &&
    typeof v.modifying === 'boolean' &&
    typeof v.annotating === 'boolean' &&
    typeof v.assembling === 'boolean' &&
    typeof v.accessibility === 'boolean'
  );
}

function sanitizeStore(raw: unknown): UserPresetsStore {
  if (!raw || typeof raw !== 'object') return { seals: [], invoices: [], protect: [] };
  const obj = raw as Record<string, unknown>;
  const seals = Array.isArray(obj.seals)
    ? obj.seals.filter(
        (x): x is SavedSealPreset =>
          Boolean(x) &&
          typeof x === 'object' &&
          typeof (x as SavedSealPreset).id === 'string' &&
          typeof (x as SavedSealPreset).label === 'string' &&
          typeof (x as SavedSealPreset).dataUrl === 'string' &&
          typeof (x as SavedSealPreset).aspect === 'number' &&
          typeof (x as SavedSealPreset).createdAt === 'number',
      )
    : [];
  const invoices = Array.isArray(obj.invoices)
    ? obj.invoices.filter(
        (x): x is SavedInvoicePreset =>
          Boolean(x) &&
          typeof x === 'object' &&
          typeof (x as SavedInvoicePreset).id === 'string' &&
          typeof (x as SavedInvoicePreset).label === 'string' &&
          typeof (x as SavedInvoicePreset).vendor === 'string' &&
          typeof (x as SavedInvoicePreset).template === 'string' &&
          typeof (x as SavedInvoicePreset).createdAt === 'number',
      )
    : [];
  const protect = Array.isArray(obj.protect)
    ? obj.protect.filter(
        (x): x is SavedProtectPreset =>
          Boolean(x) &&
          typeof x === 'object' &&
          typeof (x as SavedProtectPreset).id === 'string' &&
          typeof (x as SavedProtectPreset).label === 'string' &&
          isValidPermissions((x as SavedProtectPreset).permissions) &&
          typeof (x as SavedProtectPreset).createdAt === 'number',
      )
    : [];
  return {
    seals: seals.slice(0, MAX_SEAL_PRESETS),
    invoices: invoices.slice(0, MAX_INVOICE_PRESETS),
    protect: protect.slice(0, MAX_PROTECT_PRESETS),
  };
}

export function readPresets(): UserPresetsStore {
  if (typeof window === 'undefined') return { ...EMPTY_STORE, seals: [], invoices: [], protect: [] };
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return { seals: [], invoices: [], protect: [] };
    return sanitizeStore(JSON.parse(raw));
  } catch {
    return { seals: [], invoices: [], protect: [] };
  }
}

function writePresets(store: UserPresetsStore): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(store));
    emit();
    return true;
  } catch {
    return false;
  }
}

export function subscribePresets(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== 'undefined' && !storageListenerAttached) {
    storageListenerAttached = true;
    window.addEventListener('storage', (event) => {
      if (event.key === PRESETS_STORAGE_KEY || event.key === null) emit();
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

export function saveSealPreset(input: {
  label: string;
  dataUrl: string;
  aspect: number;
}): PresetSaveResult<SavedSealPreset> {
  const label = input.label.trim();
  if (!label || !input.dataUrl.startsWith('data:image/') || !(input.aspect > 0)) {
    return { ok: false, error: 'invalid' };
  }
  const store = readPresets();
  if (store.seals.length >= MAX_SEAL_PRESETS) {
    return { ok: false, error: 'limit' };
  }
  const item: SavedSealPreset = {
    id: makeId(),
    label: label.slice(0, 40),
    dataUrl: input.dataUrl,
    aspect: input.aspect,
    createdAt: Date.now(),
  };
  const next: UserPresetsStore = { ...store, seals: [item, ...store.seals] };
  if (!writePresets(next)) return { ok: false, error: 'storage' };
  return { ok: true, item, store: next };
}

export function deleteSealPreset(id: string): boolean {
  const store = readPresets();
  const next: UserPresetsStore = { ...store, seals: store.seals.filter((x) => x.id !== id) };
  return writePresets(next);
}

export function saveInvoicePreset(input: {
  label: string;
  vendor: string;
  template: string;
}): PresetSaveResult<SavedInvoicePreset> {
  const label = input.label.trim();
  const template = input.template.trim();
  if (!label || !template) {
    return { ok: false, error: 'invalid' };
  }
  const store = readPresets();
  if (store.invoices.length >= MAX_INVOICE_PRESETS) {
    return { ok: false, error: 'limit' };
  }
  const item: SavedInvoicePreset = {
    id: makeId(),
    label: label.slice(0, 40),
    vendor: input.vendor.trim().slice(0, 80),
    template: template.slice(0, 120),
    createdAt: Date.now(),
  };
  const next: UserPresetsStore = { ...store, invoices: [item, ...store.invoices] };
  if (!writePresets(next)) return { ok: false, error: 'storage' };
  return { ok: true, item, store: next };
}

export function deleteInvoicePreset(id: string): boolean {
  const store = readPresets();
  const next: UserPresetsStore = { ...store, invoices: store.invoices.filter((x) => x.id !== id) };
  return writePresets(next);
}

export function saveProtectPreset(input: {
  label: string;
  permissions: ProtectPermissions;
}): PresetSaveResult<SavedProtectPreset> {
  const label = input.label.trim();
  if (!label || !isValidPermissions(input.permissions)) {
    return { ok: false, error: 'invalid' };
  }
  const store = readPresets();
  if (store.protect.length >= MAX_PROTECT_PRESETS) {
    return { ok: false, error: 'limit' };
  }
  const item: SavedProtectPreset = {
    id: makeId(),
    label: label.slice(0, 40),
    permissions: { ...input.permissions },
    createdAt: Date.now(),
  };
  const next: UserPresetsStore = { ...store, protect: [item, ...store.protect] };
  if (!writePresets(next)) return { ok: false, error: 'storage' };
  return { ok: true, item, store: next };
}

export function deleteProtectPreset(id: string): boolean {
  const store = readPresets();
  const next: UserPresetsStore = { ...store, protect: store.protect.filter((x) => x.id !== id) };
  return writePresets(next);
}
