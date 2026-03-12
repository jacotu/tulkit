import { useCallback, useEffect, useRef, useState } from 'react';

export function useTimedExportProgress(durationMs = 5000) {
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const frameRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  const clearFrame = useCallback(() => {
    if (frameRef.current != null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (finishTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    clearFrame();
    startRef.current = null;
    setRunning(false);
    setProgress(0);
  }, [clearFrame]);

  const start = useCallback(() => {
    clearFrame();
    startRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setRunning(true);
    setProgress(0);

    const tick = (now: number) => {
      if (startRef.current == null) return;
      const elapsed = now - startRef.current;
      const normalized = Math.min(0.98, elapsed / durationMs);
      setProgress(Math.round(normalized * 100));
      frameRef.current = window.requestAnimationFrame(tick);
    };

    frameRef.current = window.requestAnimationFrame(tick);
  }, [clearFrame, durationMs]);

  const finish = useCallback(() => {
    clearFrame();
    startRef.current = null;
    setRunning(false);
    setProgress(100);
    if (typeof window !== 'undefined') {
      finishTimerRef.current = window.setTimeout(() => {
        setProgress(0);
        finishTimerRef.current = null;
      }, 320);
    }
  }, [clearFrame]);

  useEffect(() => () => {
    clearFrame();
  }, [clearFrame]);

  return {
    progress,
    running,
    start,
    finish,
    cancel,
  };
}
