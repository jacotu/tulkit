export type CanvasGuideMode = 'image' | 'type';

export type CanvasGuideSettings = {
  grid: boolean;
  safe: boolean;
  baseline: boolean;
  snap: boolean;
  columns: number;
  rows: number;
  safeInset: number;
  titleInset: number;
  baselineStep: number;
};

type RectHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const STORAGE_KEY = 'tulkit-canvas-guides-v2';

export const DEFAULT_CANVAS_GUIDE_SETTINGS: CanvasGuideSettings = {
  grid: false,
  safe: false,
  baseline: false,
  snap: false,
  columns: 12,
  rows: 12,
  safeInset: 0.06,
  titleInset: 0.12,
  baselineStep: 24,
};

const LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS: CanvasGuideSettings = {
  ...DEFAULT_CANVAS_GUIDE_SETTINGS,
  safe: true,
};

let cachedSettings: CanvasGuideSettings | null = null;
const listeners = new Set<() => void>();

const isBrowser = () => typeof window !== 'undefined';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const readStoredSettings = (): CanvasGuideSettings => {
  if (!isBrowser()) return DEFAULT_CANVAS_GUIDE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CANVAS_GUIDE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<CanvasGuideSettings>;
    const matchesLegacyDefaults = (
      (parsed.grid ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.grid) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.grid
      && (parsed.safe ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.safe) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.safe
      && (parsed.baseline ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.baseline) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.baseline
      && (parsed.snap ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.snap) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.snap
      && Math.round(parsed.columns ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.columns) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.columns
      && Math.round(parsed.rows ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.rows) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.rows
      && (parsed.safeInset ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.safeInset) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.safeInset
      && (parsed.titleInset ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.titleInset) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.titleInset
      && Math.round(parsed.baselineStep ?? LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.baselineStep) === LEGACY_DEFAULT_CANVAS_GUIDE_SETTINGS.baselineStep
    );
    if (matchesLegacyDefaults) {
      return DEFAULT_CANVAS_GUIDE_SETTINGS;
    }
    return {
      ...DEFAULT_CANVAS_GUIDE_SETTINGS,
      ...parsed,
      columns: clamp(Math.round(parsed.columns ?? DEFAULT_CANVAS_GUIDE_SETTINGS.columns), 3, 24),
      rows: clamp(Math.round(parsed.rows ?? DEFAULT_CANVAS_GUIDE_SETTINGS.rows), 3, 24),
      safeInset: clamp(parsed.safeInset ?? DEFAULT_CANVAS_GUIDE_SETTINGS.safeInset, 0.02, 0.16),
      titleInset: clamp(parsed.titleInset ?? DEFAULT_CANVAS_GUIDE_SETTINGS.titleInset, 0.05, 0.24),
      baselineStep: clamp(Math.round(parsed.baselineStep ?? DEFAULT_CANVAS_GUIDE_SETTINGS.baselineStep), 12, 48),
    };
  } catch {
    return DEFAULT_CANVAS_GUIDE_SETTINGS;
  }
};

const emit = () => {
  listeners.forEach((listener) => listener());
};

export const getCanvasGuideSettings = (): CanvasGuideSettings => {
  if (!cachedSettings) {
    cachedSettings = readStoredSettings();
  }
  return cachedSettings;
};

export const updateCanvasGuideSettings = (
  next:
    | Partial<CanvasGuideSettings>
    | ((current: CanvasGuideSettings) => Partial<CanvasGuideSettings> | CanvasGuideSettings),
) => {
  const current = getCanvasGuideSettings();
  const patch = typeof next === 'function' ? next(current) : next;
  cachedSettings = {
    ...current,
    ...patch,
    columns: clamp(Math.round((patch as Partial<CanvasGuideSettings>).columns ?? current.columns), 3, 24),
    rows: clamp(Math.round((patch as Partial<CanvasGuideSettings>).rows ?? current.rows), 3, 24),
    safeInset: clamp((patch as Partial<CanvasGuideSettings>).safeInset ?? current.safeInset, 0.02, 0.16),
    titleInset: clamp((patch as Partial<CanvasGuideSettings>).titleInset ?? current.titleInset, 0.05, 0.24),
    baselineStep: clamp(Math.round((patch as Partial<CanvasGuideSettings>).baselineStep ?? current.baselineStep), 12, 48),
  };
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedSettings));
  }
  emit();
};

export const subscribeCanvasGuideSettings = (listener: () => void) => {
  listeners.add(listener);
  if (isBrowser()) {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      cachedSettings = readStoredSettings();
      emit();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }
  return () => {
    listeners.delete(listener);
  };
};

export const hasCanvasGuideVisuals = (
  settings: CanvasGuideSettings,
  mode: CanvasGuideMode = 'image',
) => settings.grid || settings.safe || (mode === 'type' && settings.baseline);

export const hasCanvasGuideAssist = (
  settings: CanvasGuideSettings,
  mode: CanvasGuideMode = 'image',
) => hasCanvasGuideVisuals(settings, mode) || settings.snap;

const pushUnique = (bucket: number[], value: number) => {
  if (value < 0 || value > 1) return;
  if (!bucket.some((entry) => Math.abs(entry - value) < 0.0001)) {
    bucket.push(value);
  }
};

const buildTargets = (
  width: number,
  height: number,
  mode: CanvasGuideMode,
  settings: CanvasGuideSettings,
) => {
  const xs: number[] = [];
  const ys: number[] = [];
  const safeInset = mode === 'type'
    ? Math.max(settings.safeInset, 0.07)
    : settings.safeInset;
  const titleInset = mode === 'type'
    ? Math.max(settings.titleInset, 0.14)
    : settings.titleInset;

  [0, 0.5, 1 / 3, 2 / 3, 0.25, 0.75, 1].forEach((value) => {
    pushUnique(xs, value);
    pushUnique(ys, value);
  });

  for (let index = 0; index <= settings.columns; index += 1) {
    pushUnique(xs, index / settings.columns);
  }
  for (let index = 0; index <= settings.rows; index += 1) {
    pushUnique(ys, index / settings.rows);
  }

  [safeInset, 1 - safeInset, titleInset, 1 - titleInset].forEach((value) => {
    pushUnique(xs, value);
    pushUnique(ys, value);
  });

  if (mode === 'type') {
    const baselineStep = clamp(settings.baselineStep / Math.max(1, height), 0.012, 0.12);
    const baselineOffset = clamp((height * 0.08) / Math.max(1, height), 0, 0.2);
    for (let value = baselineOffset; value <= 1; value += baselineStep) {
      pushUnique(ys, value);
    }
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  return { xs, ys };
};

const snapScalar = (value: number, targets: number[], sizePx: number, thresholdPx = 14) => {
  const threshold = thresholdPx / Math.max(1, sizePx);
  let snapped = value;
  let minDistance = threshold + 0.0001;
  for (const target of targets) {
    const distance = Math.abs(target - value);
    if (distance <= minDistance) {
      minDistance = distance;
      snapped = target;
    }
  }
  return snapped;
};

export const snapCanvasPoint = (
  x: number,
  y: number,
  width: number,
  height: number,
  mode: CanvasGuideMode,
) => {
  const settings = getCanvasGuideSettings();
  if (!settings.snap) return { x, y };
  const targets = buildTargets(width, height, mode, settings);
  return {
    x: snapScalar(x, targets.xs, width),
    y: snapScalar(y, targets.ys, height),
  };
};

export const snapCanvasRect = (
  rect: { x: number; y: number; width: number; height: number },
  widthPx: number,
  heightPx: number,
  mode: CanvasGuideMode,
  handle: RectHandle,
) => {
  const settings = getCanvasGuideSettings();
  if (!settings.snap) return rect;

  const { xs, ys } = buildTargets(widthPx, heightPx, mode, settings);
  let nextX = rect.x;
  let nextY = rect.y;
  let nextWidth = rect.width;
  let nextHeight = rect.height;

  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const centerX = rect.x + rect.width * 0.5;
  const centerY = rect.y + rect.height * 0.5;

  if (handle === 'move') {
    const snapMoveAxis = (
      start: number,
      center: number,
      end: number,
      length: number,
      targets: number[],
      sizePx: number,
    ) => {
      const options = [
        { value: start, offset: 0 },
        { value: center, offset: -length * 0.5 },
        { value: end, offset: -length },
      ];
      let best = start;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const option of options) {
        const snapped = snapScalar(option.value, targets, sizePx);
        const distance = Math.abs(snapped - option.value);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = snapped + option.offset;
        }
      }
      return best;
    };

    nextX = clamp(snapMoveAxis(rect.x, centerX, right, rect.width, xs, widthPx), 0, 1 - rect.width);
    nextY = clamp(snapMoveAxis(rect.y, centerY, bottom, rect.height, ys, heightPx), 0, 1 - rect.height);
    return { x: nextX, y: nextY, width: rect.width, height: rect.height };
  }

  if (handle.includes('w')) {
    nextX = clamp(snapScalar(rect.x, xs, widthPx), 0, right - 0.08);
    nextWidth = right - nextX;
  }
  if (handle.includes('e')) {
    const snappedRight = clamp(snapScalar(right, xs, widthPx), nextX + 0.08, 1);
    nextWidth = snappedRight - nextX;
  }
  if (handle.includes('n')) {
    nextY = clamp(snapScalar(rect.y, ys, heightPx), 0, bottom - 0.08);
    nextHeight = bottom - nextY;
  }
  if (handle.includes('s')) {
    const snappedBottom = clamp(snapScalar(bottom, ys, heightPx), nextY + 0.08, 1);
    nextHeight = snappedBottom - nextY;
  }

  return {
    x: nextX,
    y: nextY,
    width: nextWidth,
    height: nextHeight,
  };
};
