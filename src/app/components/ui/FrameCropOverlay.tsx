import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type FrameCropNormalizedRect,
  type FrameCropSettings,
  frameCropNormalizedRectToSettings,
  frameCropSettingsToNormalizedRect,
} from '../../lib/frame-crop';
import { snapCanvasRect, type CanvasGuideMode } from '../../lib/canvas-guides';

type DragHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

type DragState = {
  handle: DragHandle;
  startX: number;
  startY: number;
  startRect: FrameCropNormalizedRect;
};

type FrameCropOverlayProps = {
  open: boolean;
  crop: FrameCropSettings;
  onCommit: (next: FrameCropSettings) => void;
  accentColor: string;
  fontFamily: string;
  fontFeatureSettings: string;
  guideMode?: CanvasGuideMode;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const handleCursor: Record<DragHandle, string> = {
  move: 'move',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  sw: 'nesw-resize',
};

const updateRectFromDrag = (state: DragState, x: number, y: number): FrameCropNormalizedRect => {
  const minWidth = 0.08;
  const minHeight = 0.08;
  const dx = x - state.startX;
  const dy = y - state.startY;
  const left = state.startRect.x;
  const top = state.startRect.y;
  const right = state.startRect.x + state.startRect.width;
  const bottom = state.startRect.y + state.startRect.height;
  let nextLeft = left;
  let nextTop = top;
  let nextRight = right;
  let nextBottom = bottom;

  if (state.handle === 'move') {
    const width = right - left;
    const height = bottom - top;
    nextLeft = clamp(left + dx, 0, 1 - width);
    nextTop = clamp(top + dy, 0, 1 - height);
    nextRight = nextLeft + width;
    nextBottom = nextTop + height;
  } else {
    const handle = state.handle;
    if (handle === 'w' || handle === 'nw' || handle === 'sw') {
      nextLeft = clamp(left + dx, 0, right - minWidth);
    }
    if (handle === 'e' || handle === 'ne' || handle === 'se') {
      nextRight = clamp(right + dx, nextLeft + minWidth, 1);
    }
    if (handle === 'n' || handle === 'nw' || handle === 'ne') {
      nextTop = clamp(top + dy, 0, bottom - minHeight);
    }
    if (handle === 's' || handle === 'sw' || handle === 'se') {
      nextBottom = clamp(bottom + dy, nextTop + minHeight, 1);
    }
  }

  return {
    x: nextLeft,
    y: nextTop,
    width: nextRight - nextLeft,
    height: nextBottom - nextTop,
  };
};

export function FrameCropOverlay({
  open,
  crop,
  onCommit,
  accentColor,
  fontFamily,
  fontFeatureSettings,
  guideMode = 'image',
}: FrameCropOverlayProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [draftRect, setDraftRect] = useState<FrameCropNormalizedRect>(() => frameCropSettingsToNormalizedRect(crop));
  const draftRectRef = useRef<FrameCropNormalizedRect>(draftRect);

  useEffect(() => {
    draftRectRef.current = draftRect;
  }, [draftRect]);

  useEffect(() => {
    if (!open) return;
    setDragState(null);
    const next = frameCropSettingsToNormalizedRect(crop);
    setDraftRect(next);
    draftRectRef.current = next;
  }, [open, crop.x, crop.y, crop.width, crop.height]);

  const readPointer = useCallback((clientX: number, clientY: number) => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1),
    };
  }, []);

  useEffect(() => {
    if (!dragState) return;
    const onPointerMove = (event: PointerEvent) => {
      event.preventDefault();
      const point = readPointer(event.clientX, event.clientY);
      if (!point) return;
      const next = snapCanvasRect(
        updateRectFromDrag(dragState, point.x, point.y),
        point.width,
        point.height,
        guideMode,
        dragState.handle,
      );
      setDraftRect(next);
      draftRectRef.current = next;
    };
    const onPointerUp = () => {
      const nextSettings = frameCropNormalizedRectToSettings(draftRectRef.current);
      onCommit(nextSettings);
      setDragState(null);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragState, onCommit, readPointer]);

  const startHandleDrag = useCallback((handle: DragHandle, event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!open) return;
    const point = readPointer(event.clientX, event.clientY);
    if (!point) return;
    setDragState({
      handle,
      startX: point.x,
      startY: point.y,
      startRect: draftRectRef.current,
    });
  }, [open, readPointer]);

  const rect = useMemo(() => draftRect, [draftRect]);
  const left = `${rect.x * 100}%`;
  const top = `${rect.y * 100}%`;
  const width = `${rect.width * 100}%`;
  const height = `${rect.height * 100}%`;

  if (!open) return null;

  return (
    <div
      ref={surfaceRef}
      className="absolute inset-0 z-40 pointer-events-auto touch-none"
      style={{ cursor: dragState ? handleCursor[dragState.handle] : 'default' }}
    >
      <div className="absolute left-0 right-0 top-0" style={{ height: top, backgroundColor: 'oklch(0 0 0 / 0.44)' }} />
      <div className="absolute left-0 right-0 bottom-0" style={{ height: `calc(100% - (${top} + ${height}))`, backgroundColor: 'oklch(0 0 0 / 0.44)' }} />
      <div className="absolute left-0" style={{ top, width: left, height, backgroundColor: 'oklch(0 0 0 / 0.44)' }} />
      <div className="absolute right-0" style={{ top, width: `calc(100% - (${left} + ${width}))`, height, backgroundColor: 'oklch(0 0 0 / 0.44)' }} />

      <div
        className="absolute"
        style={{
          left,
          top,
          width,
          height,
          border: `1.5px solid ${accentColor}`,
          boxShadow: '0 0 0 1px oklch(0 0 0 / 0.35)',
          cursor: handleCursor.move,
        }}
        onPointerDown={(event) => startHandleDrag('move', event)}
      >
        <div className="absolute left-[33.333%] top-0 bottom-0 w-px" style={{ backgroundColor: 'var(--surface-border-soft)' }} />
        <div className="absolute left-[66.666%] top-0 bottom-0 w-px" style={{ backgroundColor: 'var(--surface-border-soft)' }} />
        <div className="absolute top-[33.333%] left-0 right-0 h-px" style={{ backgroundColor: 'var(--surface-border-soft)' }} />
        <div className="absolute top-[66.666%] left-0 right-0 h-px" style={{ backgroundColor: 'var(--surface-border-soft)' }} />

        <div className="absolute left-0 top-0 size-[12px] -translate-x-1/2 -translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.nw }} onPointerDown={(event) => startHandleDrag('nw', event)} />
        <div className="absolute left-1/2 top-0 h-[10px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.n }} onPointerDown={(event) => startHandleDrag('n', event)} />
        <div className="absolute right-0 top-0 size-[12px] translate-x-1/2 -translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.ne }} onPointerDown={(event) => startHandleDrag('ne', event)} />
        <div className="absolute right-0 top-1/2 h-[22px] w-[10px] translate-x-1/2 -translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.e }} onPointerDown={(event) => startHandleDrag('e', event)} />
        <div className="absolute right-0 bottom-0 size-[12px] translate-x-1/2 translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.se }} onPointerDown={(event) => startHandleDrag('se', event)} />
        <div className="absolute left-1/2 bottom-0 h-[10px] w-[22px] -translate-x-1/2 translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.s }} onPointerDown={(event) => startHandleDrag('s', event)} />
        <div className="absolute left-0 bottom-0 size-[12px] -translate-x-1/2 translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.sw }} onPointerDown={(event) => startHandleDrag('sw', event)} />
        <div className="absolute left-0 top-1/2 h-[22px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-squircle-xs border" style={{ backgroundColor: 'var(--panel-shell-strong-bg)', borderColor: accentColor, cursor: handleCursor.w }} onPointerDown={(event) => startHandleDrag('w', event)} />
      </div>

      <div
        className="absolute left-[10px] top-[10px] rounded-squircle-sm px-[8px] py-[5px]"
        style={{
          backgroundColor: 'var(--panel-shell-bg)',
          border: '1px solid var(--surface-border-strong)',
          color: 'var(--color-text-soft)',
          fontFamily,
          fontFeatureSettings,
          fontSize: '12px',
          lineHeight: '14px',
        }}
      >
        Drag frame edges or move inside
      </div>
    </div>
  );
}
