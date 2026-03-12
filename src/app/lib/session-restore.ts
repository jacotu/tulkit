export const SESSION_RESTORE_STORAGE_KEY = 'tulkit-session-restore';

export type RestorableTool = 'blur' | 'warp' | 'color';

export type SessionRestorePayload = {
  v: 1;
  tool: RestorableTool;
  savedAt: number;
  data: Record<string, unknown>;
};

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const RESTORABLE_TOOLS = new Set<RestorableTool>(['blur', 'warp', 'color']);

const canUseStorage = (storage: StorageLike | null | undefined): storage is StorageLike => {
  if (!storage) return false;
  return (
    typeof storage.getItem === 'function'
    && typeof storage.setItem === 'function'
    && typeof storage.removeItem === 'function'
  );
};

const getDefaultStorage = () => {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

export const isSessionRestorePayload = (value: unknown): value is SessionRestorePayload => {
  if (!isRecord(value)) return false;
  if (value.v !== 1) return false;
  if (typeof value.tool !== 'string' || !RESTORABLE_TOOLS.has(value.tool as RestorableTool)) return false;
  if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt) || value.savedAt <= 0) return false;
  if (!isRecord(value.data)) return false;
  return true;
};

export function readSessionRestore(storage: StorageLike | null = getDefaultStorage()): SessionRestorePayload | null {
  if (!canUseStorage(storage)) return null;

  try {
    const raw = storage.getItem(SESSION_RESTORE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isSessionRestorePayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSessionRestore(
  payload: SessionRestorePayload,
  storage: StorageLike | null = getDefaultStorage(),
) {
  if (!canUseStorage(storage)) return;

  try {
    storage.setItem(SESSION_RESTORE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage failures so tool interaction stays responsive.
  }
}

export function clearSessionRestore(storage: StorageLike | null = getDefaultStorage()) {
  if (!canUseStorage(storage)) return;

  try {
    storage.removeItem(SESSION_RESTORE_STORAGE_KEY);
  } catch {
    // Ignore storage failures so dismissal never blocks the UI.
  }
}
