import { memo, useEffect, useMemo, useState } from 'react';

import {
  getCanvasGuideSettings,
  hasCanvasGuideVisuals,
  subscribeCanvasGuideSettings,
  type CanvasGuideMode,
} from '../../lib/canvas-guides';

type CanvasGuideOverlayProps = {
  open: boolean;
  frameWidth: number;
  frameHeight: number;
  accentColor: string;
  mode?: CanvasGuideMode;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const CanvasGuideOverlay = memo(function CanvasGuideOverlay({
  open,
  frameWidth,
  frameHeight,
  accentColor,
  mode = 'image',
}: CanvasGuideOverlayProps) {
  const [settings, setSettings] = useState(() => getCanvasGuideSettings());

  useEffect(() => subscribeCanvasGuideSettings(() => setSettings(getCanvasGuideSettings())), []);

  const hasVisualGuides = hasCanvasGuideVisuals(settings, mode);
  const safeInset = mode === 'type'
    ? Math.max(settings.safeInset, 0.07)
    : settings.safeInset;
  const titleInset = mode === 'type'
    ? Math.max(settings.titleInset, 0.14)
    : settings.titleInset;

  const columns = settings.columns;
  const rows = settings.rows;
  const baselineStepPx = clamp(
    mode === 'type' ? settings.baselineStep : Math.round(frameHeight / 18),
    14,
    42,
  );

  const gridVerticals = useMemo(
    () => Array.from({ length: columns - 1 }, (_, index) => (index + 1) / columns),
    [columns],
  );
  const gridHorizontals = useMemo(
    () => Array.from({ length: rows - 1 }, (_, index) => (index + 1) / rows),
    [rows],
  );
  const baselineLines = useMemo(() => {
    if (mode !== 'type' || !settings.baseline) return [];
    const step = baselineStepPx / Math.max(1, frameHeight);
    const start = clamp((frameHeight * 0.08) / Math.max(1, frameHeight), 0, 0.2);
    const lines: number[] = [];
    for (let position = start; position < 1; position += step) {
      lines.push(position);
    }
    return lines;
  }, [baselineStepPx, frameHeight, mode, settings.baseline]);

  const accentMajor = `color-mix(in oklab, ${accentColor} 28%, transparent)`;
  const accentSoft = `color-mix(in oklab, ${accentColor} 18%, transparent)`;
  const accentSafe = `color-mix(in oklab, ${accentColor} 40%, transparent)`;
  const accentSafeInner = `color-mix(in oklab, ${accentColor} 24%, transparent)`;

  if (!open || !hasVisualGuides) return null;

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none" style={{ contain: 'layout paint' }}>
      {settings.grid && (
        <>
          {gridVerticals.map((x, index) => {
            const isMajor = index + 1 === Math.round(columns / 2)
              || index + 1 === Math.round(columns / 3)
              || index + 1 === Math.round((columns * 2) / 3);
            return (
              <div
                key={`grid-v-${x}`}
                className="absolute top-0 bottom-0"
                style={{
                  left: `${x * 100}%`,
                  width: isMajor ? '1.5px' : '1px',
                  backgroundColor: isMajor ? accentMajor : 'var(--surface-border-soft)',
                }}
              />
            );
          })}
          {gridHorizontals.map((y, index) => {
            const isMajor = index + 1 === Math.round(rows / 2)
              || index + 1 === Math.round(rows / 3)
              || index + 1 === Math.round((rows * 2) / 3);
            return (
              <div
                key={`grid-h-${y}`}
                className="absolute left-0 right-0"
                style={{
                  top: `${y * 100}%`,
                  height: isMajor ? '1.5px' : '1px',
                  backgroundColor: isMajor ? accentMajor : 'var(--surface-border-soft)',
                }}
              />
            );
          })}
        </>
      )}

      {settings.safe && (
        <>
          <div
            className="absolute rounded-squircle-md border border-dashed"
            style={{
              inset: `${safeInset * 100}%`,
              borderColor: accentSafe,
              boxShadow: 'inset 0 0 0 1px var(--surface-border-soft)',
            }}
          />
          <div
            className="absolute rounded-squircle-sm border border-dashed"
            style={{
              inset: `${titleInset * 100}%`,
              borderColor: accentSafeInner,
            }}
          />
        </>
      )}

      {mode === 'type' && settings.baseline && baselineLines.map((y, index) => (
        <div
          key={`baseline-${y}`}
          className="absolute left-0 right-0"
          style={{
            top: `${y * 100}%`,
            height: index % 4 === 0 ? '1.5px' : '1px',
            backgroundColor: index % 4 === 0 ? accentMajor : accentSoft,
          }}
        />
      ))}
    </div>
  );
});
