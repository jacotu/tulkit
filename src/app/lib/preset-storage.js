import { useCallback, useState } from 'react';

const canUseStorage = (storage) => {
  if (!storage) return false;
  return typeof storage.getItem === 'function' && typeof storage.setItem === 'function';
};

const getDefaultStorage = () => {
  if (typeof window === 'undefined') return null;
  return window.localStorage;
};

export function readStoredList(storageKey, storage = getDefaultStorage()) {
  if (!canUseStorage(storage)) return [];

  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeStoredList(storageKey, values, storage = getDefaultStorage()) {
  if (!canUseStorage(storage)) return;

  try {
    storage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // Ignore storage write errors to keep UI responsive.
  }
}

export function useStoredPresets(storageKey) {
  const [presetsState, setPresetsState] = useState(() => readStoredList(storageKey));

  const setPresets = useCallback((next) => {
    setPresetsState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      const list = Array.isArray(resolved) ? resolved : [];
      writeStoredList(storageKey, list);
      return list;
    });
  }, [storageKey]);

  return [Array.isArray(presetsState) ? presetsState : [], setPresets];
}
