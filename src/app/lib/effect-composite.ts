export type EffectBlendMode =
  | 'normal'
  | 'screen'
  | 'multiply'
  | 'overlay'
  | 'softLight'
  | 'hardLight'
  | 'lighten'
  | 'darken'
  | 'difference'
  | 'exclusion'
  | 'colorDodge'
  | 'colorBurn'
  | 'linearDodge'
  | 'linearBurn'
  | 'interference'
  | 'caustic'
  | 'phoenix';

export const EFFECT_BLEND_MODE_OPTIONS: Array<{ id: EffectBlendMode; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'softLight', label: 'Soft Light' },
  { id: 'hardLight', label: 'Hard Light' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'darken', label: 'Darken' },
  { id: 'difference', label: 'Difference' },
  { id: 'exclusion', label: 'Exclusion' },
  { id: 'colorDodge', label: 'Color Dodge' },
  { id: 'colorBurn', label: 'Color Burn' },
  { id: 'linearDodge', label: 'Linear Dodge' },
  { id: 'linearBurn', label: 'Linear Burn' },
  { id: 'interference', label: 'Interference' },
  { id: 'caustic', label: 'Caustic' },
  { id: 'phoenix', label: 'Phoenix' },
];

export type EffectMaskMode = 'none' | 'radial' | 'linear';

export interface EffectCompositeSettings {
  blendMode: EffectBlendMode;
  opacity: number;
  maskMode: EffectMaskMode;
  maskCenterX: number;
  maskCenterY: number;
  maskRadius: number;
  maskFeather: number;
  maskAngle: number;
  invertMask: boolean;
  /** 0..1, applied after blend. Optional global vignette. */
  vignetteStrength?: number;
  /** 0..1, applied after blend. Optional global film grain. */
  grainStrength?: number;
}

export const DEFAULT_EFFECT_COMPOSITE_SETTINGS: EffectCompositeSettings = {
  blendMode: 'normal',
  opacity: 1,
  maskMode: 'none',
  maskCenterX: 0.5,
  maskCenterY: 0.5,
  maskRadius: 0.6,
  maskFeather: 0.45,
  maskAngle: 0,
  invertMask: false,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const maskWeight = (x: number, y: number, w: number, h: number, settings: EffectCompositeSettings): number => {
  if (settings.maskMode === 'none') return 1;

  const cx = settings.maskCenterX * (w - 1);
  const cy = settings.maskCenterY * (h - 1);
  let weight = 1;

  if (settings.maskMode === 'radial') {
    const radiusPx = Math.max(1, settings.maskRadius * Math.min(w, h));
    const inner = radiusPx * Math.max(0, 1 - settings.maskFeather);
    const d = Math.hypot(x - cx, y - cy);
    if (d <= inner) weight = 1;
    else if (d >= radiusPx) weight = 0;
    else weight = 1 - (d - inner) / Math.max(1e-4, radiusPx - inner);
  } else {
    const a = settings.maskAngle * Math.PI / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const halfSpan = Math.max(1, settings.maskRadius * Math.max(w, h));
    const inner = halfSpan * Math.max(0, 1 - settings.maskFeather);
    const proj = Math.abs((x - cx) * dx + (y - cy) * dy);
    if (proj <= inner) weight = 1;
    else if (proj >= halfSpan) weight = 0;
    else weight = 1 - (proj - inner) / Math.max(1e-4, halfSpan - inner);
  }

  if (settings.invertMask) weight = 1 - weight;
  return clamp01(weight);
};

const blend01 = (b: number, e: number, mode: EffectBlendMode): number => {
  switch (mode) {
    case 'normal':
      return e;
    case 'screen':
      return 1 - (1 - b) * (1 - e);
    case 'multiply':
      return b * e;
    case 'overlay':
      return b < 0.5 ? 2 * b * e : 1 - 2 * (1 - b) * (1 - e);
    case 'softLight':
      return (1 - 2 * e) * b * b + 2 * e * b;
    case 'hardLight':
      return e < 0.5 ? 2 * b * e : 1 - 2 * (1 - b) * (1 - e);
    case 'lighten':
      return Math.max(b, e);
    case 'darken':
      return Math.min(b, e);
    case 'difference':
      return Math.abs(b - e);
    case 'exclusion':
      return b + e - 2 * b * e;
    case 'colorDodge':
      return e >= 1 ? 1 : Math.min(1, b / Math.max(1e-4, 1 - e));
    case 'colorBurn':
      return e <= 0 ? 0 : 1 - Math.min(1, (1 - b) / Math.max(1e-4, e));
    case 'linearDodge':
      return Math.min(1, b + e);
    case 'linearBurn':
      return Math.max(0, b + e - 1);
    case 'interference':
      return clamp01(0.5 + 0.5 * Math.sin((e - b) * Math.PI * 2 + (e + b) * Math.PI));
    case 'caustic': {
      const ridge = Math.abs(Math.sin((b * 1.9 + e * 2.7) * Math.PI));
      return clamp01(Math.max(b, e) * 0.4 + ridge * 0.72 - 0.08);
    }
    case 'phoenix':
      return Math.min(b, e) - Math.max(b, e) + 1;
    default:
      return e;
  }
};

export function compositeEffectImageData(
  original: Uint8ClampedArray,
  effected: Uint8ClampedArray,
  out: Uint8ClampedArray,
  w: number,
  h: number,
  settings: EffectCompositeSettings,
) {
  const op = clamp01(settings.opacity);
  const useMask = settings.maskMode !== 'none';
  const hasPost = (settings.vignetteStrength ?? 0) > 0.0001 || (settings.grainStrength ?? 0) > 0.0001;

  if (op >= 0.999 && !useMask && settings.blendMode === 'normal' && !settings.invertMask && !hasPost) {
    out.set(effected);
    return;
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const alpha = op * (useMask ? maskWeight(x, y, w, h, settings) : 1);
      if (alpha <= 0.0001) {
        out[i] = original[i];
        out[i + 1] = original[i + 1];
        out[i + 2] = original[i + 2];
        out[i + 3] = original[i + 3];
        continue;
      }

      const br = original[i] / 255;
      const bg = original[i + 1] / 255;
      const bb = original[i + 2] / 255;
      const er = effected[i] / 255;
      const eg = effected[i + 1] / 255;
      const eb = effected[i + 2] / 255;

      const mr = blend01(br, er, settings.blendMode);
      const mg = blend01(bg, eg, settings.blendMode);
      const mb = blend01(bb, eb, settings.blendMode);

      let r = (br + (mr - br) * alpha) * 255;
      let g = (bg + (mg - bg) * alpha) * 255;
      let b = (bb + (mb - bb) * alpha) * 255;

      const vStr = settings.vignetteStrength ?? 0;
      if (vStr > 0.0001) {
        const cx = (w - 1) * 0.5;
        const cy = (h - 1) * 0.5;
        const d = Math.hypot((x - cx) / Math.max(1, w), (y - cy) / Math.max(1, h));
        const v = 1 - clamp01(d * 1.4) * vStr;
        r *= v;
        g *= v;
        b *= v;
      }

      const gStr = settings.grainStrength ?? 0;
      if (gStr > 0.0001) {
        const t = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const n = t - Math.floor(t);
        const amount = (n - 0.5) * gStr * 24;
        r = r + amount;
        g = g + amount;
        b = b + amount;
      }

      out[i] = Math.round(clamp01(r / 255) * 255);
      out[i + 1] = Math.round(clamp01(g / 255) * 255);
      out[i + 2] = Math.round(clamp01(b / 255) * 255);
      out[i + 3] = Math.round(original[i + 3] + (effected[i + 3] - original[i + 3]) * alpha);
    }
  }
}
