import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Calligraph } from 'calligraph';
import type { CalligraphProps } from 'calligraph';

/** ResizeObserver: measure content size for smooth container bounds animation. */
function useMeasure<T extends HTMLElement = HTMLElement>(): [
  (node: T | null) => void,
  { width: number; height: number },
] {
  const [element, setElement] = useState<T | null>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });

  const ref = useCallback((node: T | null) => {
    setElement(node);
  }, []);

  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setBounds({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return [ref, bounds];
}

type WrapperAs = 'div' | 'span';

/** Calligraph with smooth container-width animation when text changes (see https://www.userinterface.wiki/animating-container-bounds). */
export function CalligraphAnimatedBounds({
  wrapperAs = 'div',
  onComplete,
  animation,
  text,
  children,
  ...rest
}: CalligraphProps & { wrapperAs?: WrapperAs; children?: unknown }) {
  const [ref, bounds] = useMeasure<HTMLDivElement>();
  const Outer = motion[wrapperAs] as typeof motion.div;
  const resolvedText = typeof text === 'string'
    ? text
    : typeof children === 'string'
      ? children
      : children == null
        ? ''
        : String(children);

  return (
    <Outer
      animate={{
        width: bounds.width > 0 ? bounds.width : 'auto',
      }}
      transition={{
        type: 'tween',
        duration: 0.4,
        ease: [0.19, 1, 0.22, 1],
        delay: 0.04,
      }}
      style={{
        display: 'inline-block',
        verticalAlign: 'top',
        overflow: 'hidden',
      }}
    >
      <div ref={ref} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
        <Calligraph {...rest} animation={animation ?? 'smooth'} onComplete={onComplete}>
          {resolvedText}
        </Calligraph>
      </div>
    </Outer>
  );
}
