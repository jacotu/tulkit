export type FrameCropSettings = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FrameCropRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
};

export type FrameCropNormalizedRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const DEFAULT_FRAME_CROP_SETTINGS: FrameCropSettings = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

const MIN_FRAME_CROP_WIDTH = 0.08;
const MIN_FRAME_CROP_HEIGHT = 0.08;
const MAX_LEGACY_FRAME_CROP_ZOOM = 10;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const readSourceDimensions = (source: CanvasImageSource): { width: number; height: number } => {
  if ('videoWidth' in source && 'videoHeight' in source) {
    return { width: Math.max(1, source.videoWidth), height: Math.max(1, source.videoHeight) };
  }
  if ('naturalWidth' in source && 'naturalHeight' in source) {
    return { width: Math.max(1, source.naturalWidth), height: Math.max(1, source.naturalHeight) };
  }
  const width = 'width' in source && typeof source.width === 'number' ? source.width : 1;
  const height = 'height' in source && typeof source.height === 'number' ? source.height : 1;
  return { width: Math.max(1, width), height: Math.max(1, height) };
};

export const normalizeFrameCropSettings = (
  value: (Partial<FrameCropSettings> & {
    zoom?: number;
    centerX?: number;
    centerY?: number;
  }) | null | undefined,
): FrameCropSettings => ({
  ...(() => {
    const hasExplicitRect =
      Number.isFinite(value?.x) ||
      Number.isFinite(value?.y) ||
      Number.isFinite(value?.width) ||
      Number.isFinite(value?.height);
    if (hasExplicitRect) {
      const width = clamp(
        Number.isFinite(value?.width) ? Number(value?.width) : DEFAULT_FRAME_CROP_SETTINGS.width,
        MIN_FRAME_CROP_WIDTH,
        1,
      );
      const height = clamp(
        Number.isFinite(value?.height) ? Number(value?.height) : DEFAULT_FRAME_CROP_SETTINGS.height,
        MIN_FRAME_CROP_HEIGHT,
        1,
      );
      const x = clamp(
        Number.isFinite(value?.x) ? Number(value?.x) : DEFAULT_FRAME_CROP_SETTINGS.x,
        0,
        1 - width,
      );
      const y = clamp(
        Number.isFinite(value?.y) ? Number(value?.y) : DEFAULT_FRAME_CROP_SETTINGS.y,
        0,
        1 - height,
      );
      return { x, y, width, height };
    }
    const zoom = clamp(Number.isFinite(value?.zoom) ? Number(value?.zoom) : 1, 1, MAX_LEGACY_FRAME_CROP_ZOOM);
    const size = clamp(1 / zoom, Math.max(MIN_FRAME_CROP_WIDTH, MIN_FRAME_CROP_HEIGHT), 1);
    const centerX = clamp(Number.isFinite(value?.centerX) ? Number(value?.centerX) : 0.5, 0, 1);
    const centerY = clamp(Number.isFinite(value?.centerY) ? Number(value?.centerY) : 0.5, 0, 1);
    const x = clamp(centerX - size * 0.5, 0, 1 - size);
    const y = clamp(centerY - size * 0.5, 0, 1 - size);
    return { x, y, width: size, height: size };
  })(),
});

export const frameCropSettingsToNormalizedRect = (
  crop: (Partial<FrameCropSettings> & {
    zoom?: number;
    centerX?: number;
    centerY?: number;
  }) | null | undefined,
): FrameCropNormalizedRect => {
  return normalizeFrameCropSettings(crop);
};

export const frameCropNormalizedRectToSettings = (
  rect: Partial<FrameCropNormalizedRect> | null | undefined,
): FrameCropSettings => {
  return normalizeFrameCropSettings({
    x: Number.isFinite(rect?.x) ? Number(rect?.x) : undefined,
    y: Number.isFinite(rect?.y) ? Number(rect?.y) : undefined,
    width: Number.isFinite(rect?.width) ? Number(rect?.width) : undefined,
    height: Number.isFinite(rect?.height) ? Number(rect?.height) : undefined,
  });
};

export const getFrameCropRect = (
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  crop: FrameCropSettings,
): FrameCropRect => {
  const safe = normalizeFrameCropSettings(crop);
  const safeSourceW = Math.max(1, sourceWidth);
  const safeSourceH = Math.max(1, sourceHeight);
  const sw = clamp(safe.width * safeSourceW, 1, safeSourceW);
  const sh = clamp(safe.height * safeSourceH, 1, safeSourceH);
  const maxX = Math.max(0, safeSourceW - sw);
  const maxY = Math.max(0, safeSourceH - sh);
  const sx = clamp(safe.x * safeSourceW, 0, maxX);
  const sy = clamp(safe.y * safeSourceH, 0, maxY);

  return { sx, sy, sw, sh };
};

export const drawFrameCropToCanvas = (
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  targetWidth: number,
  targetHeight: number,
  crop: FrameCropSettings,
): FrameCropRect => {
  const { width: sourceWidth, height: sourceHeight } = readSourceDimensions(source);
  const rect = getFrameCropRect(sourceWidth, sourceHeight, targetWidth, targetHeight, crop);
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, targetWidth, targetHeight);
  return rect;
};
