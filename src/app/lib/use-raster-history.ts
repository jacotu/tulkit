import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SnapshotEntry<T> = {
  signature: string;
  data: T;
};

type UseRasterHistoryOptions<T> = {
  snapshot: T;
  applySnapshot: (snapshot: T) => void;
  enabled?: boolean;
  limit?: number;
  debounceMs?: number;
};

const cloneSnapshot = <T,>(snapshot: T): T => JSON.parse(JSON.stringify(snapshot)) as T;

export function useRasterHistory<T>({
  snapshot,
  applySnapshot,
  enabled = true,
  limit = 48,
  debounceMs = 180,
}: UseRasterHistoryOptions<T>) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const signature = useMemo(() => JSON.stringify(snapshot), [snapshot]);
  const latestEntry = useMemo<SnapshotEntry<T>>(() => ({
    signature,
    data: cloneSnapshot(snapshot),
  }), [signature, snapshot]);

  const currentRef = useRef<SnapshotEntry<T> | null>(null);
  const latestRef = useRef<SnapshotEntry<T> | null>(latestEntry);
  const pastRef = useRef<SnapshotEntry<T>[]>([]);
  const futureRef = useRef<SnapshotEntry<T>[]>([]);
  const applyingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  latestRef.current = latestEntry;

  const syncFlags = useCallback(() => {
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const commitLatest = useCallback(() => {
    clearTimer();
    if (!enabled) return;
    const latest = latestRef.current;
    if (!latest) return;

    if (applyingRef.current) {
      currentRef.current = latest;
      applyingRef.current = false;
      syncFlags();
      return;
    }

    if (!currentRef.current) {
      currentRef.current = latest;
      syncFlags();
      return;
    }

    if (latest.signature === currentRef.current.signature) return;

    pastRef.current.push(currentRef.current);
    if (pastRef.current.length > limit) {
      pastRef.current.shift();
    }
    futureRef.current = [];
    currentRef.current = latest;
    syncFlags();
  }, [clearTimer, enabled, limit, syncFlags]);

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      pastRef.current = [];
      futureRef.current = [];
      currentRef.current = null;
      applyingRef.current = false;
      syncFlags();
      return;
    }

    if (applyingRef.current) {
      commitLatest();
      return;
    }

    if (!currentRef.current) {
      currentRef.current = latestEntry;
      syncFlags();
      return;
    }

    if (latestEntry.signature === currentRef.current.signature) return;

    clearTimer();
    if (typeof window === 'undefined') {
      commitLatest();
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      commitLatest();
    }, debounceMs);

    return clearTimer;
  }, [clearTimer, commitLatest, debounceMs, enabled, latestEntry, syncFlags]);

  useEffect(() => () => {
    clearTimer();
  }, [clearTimer]);

  const reset = useCallback((nextSnapshot?: T) => {
    clearTimer();
    pastRef.current = [];
    futureRef.current = [];
    applyingRef.current = false;

    if (nextSnapshot === undefined) {
      currentRef.current = latestRef.current;
    } else {
      currentRef.current = {
        signature: JSON.stringify(nextSnapshot),
        data: cloneSnapshot(nextSnapshot),
      };
    }
    syncFlags();
  }, [clearTimer, syncFlags]);

  const undo = useCallback(() => {
    if (!enabled) return;
    commitLatest();
    const current = currentRef.current;
    const previous = pastRef.current.pop();
    if (!current || !previous) {
      syncFlags();
      return;
    }
    futureRef.current.unshift(current);
    currentRef.current = previous;
    applyingRef.current = true;
    syncFlags();
    applySnapshot(cloneSnapshot(previous.data));
  }, [applySnapshot, commitLatest, enabled, syncFlags]);

  const redo = useCallback(() => {
    if (!enabled) return;
    commitLatest();
    const current = currentRef.current;
    const next = futureRef.current.shift();
    if (!current || !next) {
      syncFlags();
      return;
    }
    pastRef.current.push(current);
    currentRef.current = next;
    applyingRef.current = true;
    syncFlags();
    applySnapshot(cloneSnapshot(next.data));
  }, [applySnapshot, commitLatest, enabled, syncFlags]);

  return {
    canUndo,
    canRedo,
    undo,
    redo,
    reset,
  };
}
