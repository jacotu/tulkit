import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

type EffectItem<T extends string> = {
  id: T;
};

type UseEffectGridKeyboardOptions<T extends string> = {
  items: ReadonlyArray<EffectItem<T>>;
  activeId: T;
  onApply: (id: T) => void;
  columns?: number;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const resolveNextIndex = (current: number, key: string, total: number, columns: number) => {
  if (total <= 0) return 0;

  switch (key) {
    case 'ArrowRight':
      return clamp(current + 1, 0, total - 1);
    case 'ArrowLeft':
      return clamp(current - 1, 0, total - 1);
    case 'ArrowDown': {
      const next = current + columns;
      return next >= total ? total - 1 : next;
    }
    case 'ArrowUp': {
      const next = current - columns;
      return next < 0 ? current % columns : next;
    }
    case 'Home':
      return 0;
    case 'End':
      return total - 1;
    default:
      return current;
  }
};

export function useEffectGridKeyboardNavigation<T extends string>({
  items,
  activeId,
  onApply,
  columns = 3,
}: UseEffectGridKeyboardOptions<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [cursorIndex, setCursorIndex] = useState(() => {
    const activeIndex = items.findIndex((item) => item.id === activeId);
    return activeIndex >= 0 ? activeIndex : 0;
  });

  useEffect(() => {
    const activeIndex = items.findIndex((item) => item.id === activeId);
    if (activeIndex >= 0) {
      setCursorIndex(activeIndex);
    } else if (items.length > 0) {
      setCursorIndex(0);
    }
  }, [items, activeId]);

  useEffect(() => {
    if (cursorIndex >= items.length && items.length > 0) {
      setCursorIndex(items.length - 1);
    }
  }, [cursorIndex, items.length]);

  const focusIndex = useCallback((index: number) => {
    const nextIndex = clamp(index, 0, Math.max(0, items.length - 1));
    setCursorIndex(nextIndex);
    const button = buttonRefs.current[nextIndex];
    button?.focus();
  }, [items.length]);

  const onButtonFocus = useCallback((index: number) => {
    setCursorIndex(index);
  }, []);

  const onButtonKeyDown = useCallback((event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const total = items.length;
    if (total <= 0) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const item = items[index];
      if (item) onApply(item.id);
      return;
    }

    if (
      event.key === 'ArrowRight'
      || event.key === 'ArrowLeft'
      || event.key === 'ArrowDown'
      || event.key === 'ArrowUp'
      || event.key === 'Home'
      || event.key === 'End'
    ) {
      event.preventDefault();
      const nextIndex = resolveNextIndex(index, event.key, total, columns);
      focusIndex(nextIndex);
    }
  }, [columns, focusIndex, items, onApply]);

  const setButtonRef = useCallback((index: number, element: HTMLButtonElement | null) => {
    buttonRefs.current[index] = element;
  }, []);

  return {
    cursorIndex,
    setButtonRef,
    onButtonFocus,
    onButtonKeyDown,
  };
}
