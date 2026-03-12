import { useCallback, useEffect, useRef, useState } from 'react';
import type { RasterTaskStatus } from '../components/ui/RasterTaskStatus';

export function useRasterTaskStatus() {
  const [status, setStatus] = useState<RasterTaskStatus | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const clearStatusTimeout = useCallback(() => {
    if (timeoutRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const updateStatus = useCallback((next: RasterTaskStatus | null, clearAfterMs = 0) => {
    clearStatusTimeout();
    setStatus(next);
    if (next && clearAfterMs > 0 && typeof window !== 'undefined') {
      timeoutRef.current = window.setTimeout(() => {
        timeoutRef.current = null;
        setStatus(null);
      }, clearAfterMs);
    }
  }, [clearStatusTimeout]);

  useEffect(() => () => {
    clearStatusTimeout();
  }, [clearStatusTimeout]);

  return {
    status,
    setStatus: updateStatus,
    clearStatusTimeout,
  };
}
