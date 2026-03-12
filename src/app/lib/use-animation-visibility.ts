import { useEffect, useState, type RefObject } from 'react';

interface AnimationVisibilityOptions {
  threshold?: number;
  rootMargin?: string;
}

function getPageVisibility(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

export function useAnimationVisibility<T extends Element>(
  ref: RefObject<T | null>,
  { threshold = 0.06, rootMargin = '96px' }: AnimationVisibilityOptions = {},
): boolean {
  const [pageVisible, setPageVisible] = useState(getPageVisibility);
  const [intersecting, setIntersecting] = useState(true);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibility = () => setPageVisible(getPageVisibility());
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setIntersecting(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIntersecting(Boolean(entry?.isIntersecting || (entry?.intersectionRatio ?? 0) > 0));
      },
      {
        threshold: [0, threshold],
        rootMargin,
      },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, rootMargin, threshold]);

  return pageVisible && intersecting;
}
