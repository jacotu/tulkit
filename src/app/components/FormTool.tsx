import { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Calligraph } from 'calligraph';
import { CalligraphAnimatedBounds } from './CalligraphAnimatedBounds';
import { Input } from './ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { X, Download, PanelRightClose, PanelRightOpen, Expand, ChevronDown, ChevronLeft, ChevronRight, Play, Pause, Save, FolderOpen, Trash2, Maximize2, Smartphone, RectangleVertical, Monitor, Copy } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { SiteColorPicker } from './ui/site-color-picker';
import { createNoise3D } from 'simplex-noise';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { useStoredPresets } from '../lib/preset-storage';
import { useTimedExportProgress } from '../lib/use-timed-export-progress';
import { getThemeDefaultStageBg, normalizeThemeColorLiteral } from '../lib/ui-theme';
import { getInteractiveCanvasDpr } from '../lib/render-profile';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface FormToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'flow' | 'nova' | 'thread' | 'form') => void;
  onTogglePreviewOnly?: () => void;
}

/** Effects are separated by intent; labels and behavior are intentionally distinct. */
type EffectType = 'bloom' | 'fold' | 'drift' | 'band' | 'spiral' | 'breathe' | 'cascade' | 'plait' | 'fringe' | 'hinge' | 'terrace' | 'fan' | 'aperture' | 'buttress' | 'keystone';
type ShapeType = 'circle' | 'ring' | 'triangle' | 'star' | 'hexagon' | 'cross' | 'square' | 'oval' | 'blob' | 'diamond' | 'petals' | 'checker';
type ColorMode = 'gradient' | 'noise' | 'sequence' | 'xor' | 'cycle' | 'fade' | 'pulse' | 'phase';
type DrawMode = 'fill' | 'stroke';
type CanvasFormat = 'full' | '9:16' | '4:5' | '16:9';
type FormPreset = Record<string, unknown>;
type FormP5Like = {
  canvas?: HTMLCanvasElement;
  resizeCanvas?: (w: number, h: number) => void;
  pixelDensity?: (value?: number) => number | void;
  loop?: () => void;
  noLoop?: () => void;
  remove?: () => void;
};

const FORMAT_RATIOS: Record<Exclude<CanvasFormat, 'full'>, number> = { '9:16': 9 / 16, '4:5': 4 / 5, '16:9': 16 / 9 };
const FORMAT_ICONS: { id: CanvasFormat; label: string; icon: LucideIcon }[] = [
  { id: 'full', label: 'Full', icon: Maximize2 },
  { id: '9:16', label: '9×16', icon: Smartphone },
  { id: '4:5', label: '4×5', icon: RectangleVertical },
  { id: '16:9', label: '16×9', icon: Monitor },
];

const COLORS = { bg: 'var(--color-3)', bgMain: 'var(--color-11)', accent: 'var(--color-accent)', text: 'var(--color-text)', textMuted: 'var(--color-text-muted)', border: 'var(--color-border)' };
const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();

type EasingPreset = 'linear' | 'easeInOut' | 'bounce' | 'elastic' | 'anticipate' | 'quart';
function applyEasing(phase: number, preset: EasingPreset): number {
  const t = Math.max(0, Math.min(1, phase));
  switch (preset) {
    case 'linear': return t;
    case 'easeInOut': return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'bounce': {
      const s = 1.70158;
      const t2 = t * 2;
      return t2 < 1 ? 0.5 * t2 * t2 * ((s + 1) * t2 - s) : 0.5 * ((t2 - 2) * (t2 - 2) * ((s + 1) * (t2 - 2) + s) + 2);
    }
    case 'elastic': {
      if (t === 0) return 0;
      if (t === 1) return 1;
      const period = 0.25;
      const amp = 1;
      const s = period / (2 * Math.PI) * Math.asin(1 / Math.max(amp, 0.001));
      return amp * Math.pow(2, -10 * t) * Math.sin((t - s) * (2 * Math.PI) / period) + 1;
    }
    case 'anticipate': {
      const s = 1.70158;
      return t * t * ((s + 1) * t - s);
    }
    case 'quart':
      return 1 - (1 - t) * (1 - t) * (1 - t) * (1 - t);
    default: return t;
  }
}
const EASING_LABELS: { id: EasingPreset; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeInOut', label: 'Ease in-out' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'elastic', label: 'Elastic' },
  { id: 'anticipate', label: 'Anticipate' },
  { id: 'quart', label: 'Quart' },
];

const EFFECT_DEFAULT_SHAPES: Record<EffectType, ShapeType> = {
  bloom: 'ring', fold: 'square', drift: 'ring', band: 'ring',
  spiral: 'circle', breathe: 'ring', cascade: 'ring', plait: 'cross', fringe: 'ring',
  hinge: 'square', terrace: 'square', fan: 'triangle', aperture: 'triangle', buttress: 'square', keystone: 'diamond',
};

const DEFAULT_COPIES_PER_EFFECT: Record<EffectType, number> = {
  bloom: 120, fold: 36, drift: 48, band: 42, spiral: 56, breathe: 48, cascade: 54, plait: 48, fringe: 96, hinge: 28, terrace: 42, fan: 38, aperture: 20, buttress: 36, keystone: 26,
};

type FormEffectDefaults = Partial<{
  shapeType: ShapeType;
  copies: number;
  speed: number;
  size: number;
  sequence: number;
  strokeW: number;
  opacity: number;
  foldAngle: number;
  foldSpan: number;
  foldDepth: number;
  cascadeBands: number;
  cascadeSpeed: number;
  cascadeOffset: number;
  bandWave: number;
  bandSpan: number;
  bandSpeed: number;
}>;

const FORM_EFFECT_DEFAULTS: Partial<Record<EffectType, FormEffectDefaults>> = {
  hinge: { shapeType: 'square', copies: 30, speed: 0.72, size: 0.78, sequence: 0.44, strokeW: 4.2, opacity: 0.86, foldAngle: 0.78, foldSpan: 0.42, foldDepth: 0.54 },
  aperture: { shapeType: 'triangle', copies: 24, speed: 0.42, size: 0.76, sequence: 0.38, strokeW: 4.1, opacity: 0.88, foldAngle: 0.64, foldSpan: 0.3, foldDepth: 0.46 },
  terrace: { shapeType: 'square', copies: 42, speed: 0.46, size: 0.8, sequence: 0.54, strokeW: 4.0, opacity: 0.84, cascadeBands: 0.58, cascadeSpeed: 0.28, cascadeOffset: 0.38 },
  buttress: { shapeType: 'square', copies: 32, speed: 0.34, size: 0.82, sequence: 0.48, strokeW: 4.3, opacity: 0.84, cascadeBands: 0.46, cascadeSpeed: 0.22, cascadeOffset: 0.24 },
  fan: { shapeType: 'triangle', copies: 34, speed: 0.42, size: 0.84, sequence: 0.44, strokeW: 3.9, opacity: 0.88, bandWave: 0.9, bandSpan: 0.62, bandSpeed: 0.32 },
  keystone: { shapeType: 'diamond', copies: 28, speed: 0.3, size: 0.82, sequence: 0.4, strokeW: 4.25, opacity: 0.86, bandWave: 0.54, bandSpan: 0.56, bandSpeed: 0.2 },
};

// ─── Paper.js init (lazy, browser-only, dynamic import) ──
let paperReady = false;
let paperLib: typeof import('paper') | null = null;
function ensurePaper() {
  if (paperReady || typeof document === 'undefined') return;
  try {
    if (!paperLib) return; // set when FormTool mounts
    const paper = paperLib.default || paperLib;
    paper.setup(document.createElement('canvas'));
    paperReady = true;
  } catch { /* ignore */ }
}

// ─── Simplex noise instances ────────────────────────────
const n3x = createNoise3D();
const n3y = createNoise3D();
const n3s = createNoise3D();
const n3r = createNoise3D();

// ─── LCH Color Math ────────────────────────────────────
function srgbToLinear(v: number): number { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function linearToSrgb(v: number): number { return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055; }
const WP = [0.95047, 1.0, 1.08883];
function rgbToXyz(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r), gl = srgbToLinear(g), bl = srgbToLinear(b);
  return [0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl, 0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl, 0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl];
}
function xyzToRgb(x: number, y: number, z: number): [number, number, number] {
  return [linearToSrgb(3.2404542 * x - 1.5371385 * y - 0.4985314 * z), linearToSrgb(-0.9692660 * x + 1.8760108 * y + 0.0415560 * z), linearToSrgb(0.0556434 * x - 0.2040259 * y + 1.0572252 * z)];
}
function labF(t: number): number { return t > 0.008856 ? Math.pow(t, 1 / 3) : 7.787 * t + 16 / 116; }
function labFi(t: number): number { return t > 0.206897 ? t * t * t : (t - 16 / 116) / 7.787; }
function xyzToLab(x: number, y: number, z: number): [number, number, number] {
  const fx = labF(x / WP[0]), fy = labF(y / WP[1]), fz = labF(z / WP[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function labToXyz(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116; return [labFi(a / 500 + fy) * WP[0], labFi(fy) * WP[1], labFi(fy - b / 200) * WP[2]];
}
function labToLch(L: number, a: number, b: number): [number, number, number] {
  let H = Math.atan2(b, a) * 180 / Math.PI; if (H < 0) H += 360;
  return [L, Math.sqrt(a * a + b * b), H];
}
function lchToLab(L: number, C: number, H: number): [number, number, number] {
  const r = H * Math.PI / 180; return [L, C * Math.cos(r), C * Math.sin(r)];
}
function hexToLch(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const xyz = rgbToXyz(r, g, b); const lab = xyzToLab(...xyz); return labToLch(...lab);
}
function lchToHex(L: number, C: number, H: number): string {
  const lab = lchToLab(L, C, H); const xyz = labToXyz(...lab); const rgb = xyzToRgb(...xyz);
  const cl = (v: number) => Math.max(0, Math.min(1, v));
  const hx = (v: number) => Math.round(cl(v) * 255).toString(16).padStart(2, '0');
  return `#${hx(rgb[0])}${hx(rgb[1])}${hx(rgb[2])}`;
}
function interpolateLCH(h1: string, h2: string, t: number): string {
  const [L1, C1, H1] = hexToLch(h1), [L2, C2, H2] = hexToLch(h2);
  let dH = H2 - H1; if (dH > 180) dH -= 360; if (dH < -180) dH += 360;
  return lchToHex(L1 + (L2 - L1) * t, C1 + (C2 - C1) * t, ((H1 + dH * t) % 360 + 360) % 360);
}
function getLCHColor(frac: number, palette: string[]): string {
  if (palette.length < 2) return palette[0] || '#fff';
  const s = frac * (palette.length - 1), lo = Math.floor(s), hi = Math.min(lo + 1, palette.length - 1);
  return interpolateLCH(palette[lo], palette[hi], s - lo);
}

// ─── Basic color helpers ────────────────────────────────
function colorWithAlpha(hex: string, a: number): string {
  const r = parseInt(hex.slice(1, 3), 16) || 0, g = parseInt(hex.slice(3, 5), 16) || 0, b = parseInt(hex.slice(5, 7), 16) || 0;
  return `rgba(${r},${g},${b},${a})`;
}
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  const hx = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(b)}`;
}
function hexToHSL(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0;
  const l = (mx + mn) / 2, s = mx === mn ? 0 : l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn);
  if (mx !== mn) { const d = mx - mn; if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60; else if (mx === g) h = ((b - r) / d + 2) * 60; else h = ((r - g) / d + 4) * 60; }
  return [h, s, l];
}

// ─── Palette generation: 7-color rich LCH-style ──────────
const PALETTE_SIZE = 7;
function generatePalette(baseHex: string, spread: number): string[] {
  ensurePaper();
  const [h, s, l] = hexToHSL(baseHex);
  const range = Math.min(220, spread * 240);
  const out: string[] = [];
  if (paperReady && paperLib) {
    try {
      const paper = paperLib.default || paperLib;
      const base = new paper.Color(baseHex);
      const h0 = base.hue ?? h, s0 = Math.max(0.5, base.saturation ?? s), l0 = base.lightness ?? l;
      const mk = (hue: number, sat: number, lig: number): string => {
        const c = new paper.Color({ hue: ((hue % 360) + 360) % 360, saturation: Math.max(0.45, Math.min(1, sat)), lightness: Math.max(0.12, Math.min(0.92, lig)) });
        const rr = Math.round(Math.max(0, Math.min(1, c.red)) * 255), gg = Math.round(Math.max(0, Math.min(1, c.green)) * 255), bb = Math.round(Math.max(0, Math.min(1, c.blue)) * 255);
        return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
      };
      for (let i = 0; i < PALETTE_SIZE; i++) {
        const t = i / (PALETTE_SIZE - 1);
        const hue = h0 + (t - 0.5) * 2 * range;
        const sat = Math.max(0.5, s0 * (0.9 + 0.4 * Math.sin(t * Math.PI)));
        const lig = l0 + (t - 0.5) * 0.55 + 0.1 * Math.sin(t * Math.PI * 2);
        out.push(mk(hue, sat, lig));
      }
      return out;
    } catch { /* fallback below */ }
  }
  for (let i = 0; i < PALETTE_SIZE; i++) {
    const t = i / (PALETTE_SIZE - 1);
    const hue = (h + (t - 0.5) * 2 * range + 360) % 360;
    const sat = Math.max(0.5, Math.min(1, s * (0.95 + 0.35 * Math.sin(t * Math.PI))));
    const lig = Math.max(0.15, Math.min(0.9, l + (t - 0.5) * 0.55 + 0.08 * Math.sin(t * Math.PI * 2)));
    out.push(hslToHex(hue, sat, lig));
  }
  return out;
}

// ─── Color mode helpers ─────────────────────────────────
function getGradientRGB(i: number, n: number, pal: string[], a: number): string {
  const f = n > 1 ? i / (n - 1) : 0, idx = f * (pal.length - 1), lo = Math.floor(idx), hi = Math.min(lo + 1, pal.length - 1), t = idx - lo;
  const r1 = parseInt(pal[lo].slice(1, 3), 16), g1 = parseInt(pal[lo].slice(3, 5), 16), b1 = parseInt(pal[lo].slice(5, 7), 16);
  const r2 = parseInt(pal[hi].slice(1, 3), 16), g2 = parseInt(pal[hi].slice(3, 5), 16), b2 = parseInt(pal[hi].slice(5, 7), 16);
  const alpha = Math.min(1, a * 1.08);
  return `rgba(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)},${alpha})`;
}
/** Noise — organic distribution: index by frac plus noise, not a linear gradient. */
function getNoiseColor(i: number, frac: number, frame: number, pal: string[], a: number, noiseAmount: number): string {
  const n = n3s(frac * 4 + 77, frame * 0.15, i * 0.02); // [-1, 1]
  const idx = Math.max(0, Math.min(1, frac + n * noiseAmount));
  const si = idx * (pal.length - 1), lo = Math.floor(si), hi = Math.min(lo + 1, pal.length - 1), t = si - lo;
  const r1 = parseInt(pal[lo].slice(1, 3), 16), g1 = parseInt(pal[lo].slice(3, 5), 16), b1 = parseInt(pal[lo].slice(5, 7), 16);
  const r2 = parseInt(pal[hi].slice(1, 3), 16), g2 = parseInt(pal[hi].slice(3, 5), 16), b2 = parseInt(pal[hi].slice(5, 7), 16);
  return `rgba(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)},${Math.min(1, a * 1.06)})`;
}
function getSeqColor(i: number, pal: string[], a: number): string {
  const hex = pal[i % pal.length]; return colorWithAlpha(hex, a);
}
/** Cycle — banded stripes: each palette color repeats in blocks (not 1:1 as sequence). */
function getCycleColor(i: number, copies: number, pal: string[], a: number): string {
  const bandSize = Math.max(1, Math.ceil(copies / pal.length));
  const idx = Math.floor(i / bandSize) % pal.length;
  return colorWithAlpha(pal[idx], a);
}
/** Fade — single color with opacity gradient from faint to full. */
function getFadeColor(i: number, copies: number, pal: string[], a: number): string {
  const frac = copies > 1 ? i / (copies - 1) : 0;
  const op = 0.28 + frac * 0.72;
  const hex = pal[Math.floor(pal.length / 2)]; return colorWithAlpha(hex, Math.min(1, op * a * 1.05));
}
/** Pulse — opacity pulses over time (wave per element). */
function getPulseColor(i: number, frame: number, pal: string[], a: number): string {
  const op = 0.42 + 0.5 * (0.5 + 0.5 * Math.sin(frame * 1.2 + i * 0.4));
  const hex = pal[Math.floor(pal.length / 2)]; return colorWithAlpha(hex, Math.min(1, op * a * 1.05));
}
/** Phase — wave mode: two palette colors blend across elements over time. */
function getPhaseColor(i: number, frame: number, pal: string[], a: number): string {
  if (pal.length < 2) return colorWithAlpha(pal[0] || '#fff', a);
  const t = 0.5 + 0.5 * Math.sin(frame * 1.4 + i * 0.32);
  const A = pal[0], B = pal[pal.length - 1];
  const r1 = parseInt(A.slice(1, 3), 16), g1 = parseInt(A.slice(3, 5), 16), b1 = parseInt(A.slice(5, 7), 16);
  const r2 = parseInt(B.slice(1, 3), 16), g2 = parseInt(B.slice(3, 5), 16), b2 = parseInt(B.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * t), g = Math.round(g1 + (g2 - g1) * t), b = Math.round(b1 + (b2 - b1) * t);
  return `rgba(${r},${g},${b},${Math.min(1, a * 1.06)})`;
}

// ─── Easing ─────────────────────────────────────────────
function springy(t: number, ten = 0.35): number {
  return Math.sin(t) + ten * Math.sin(t * 2.618) * Math.exp(-Math.abs(t) * 0.25);
}

// ─── Shape System (Path2D) ──────────────────────────────
function createShapePath(type: string, size: number): { path: Path2D; w: number; h: number } {
  const s = size, p = new Path2D(), T = Math.PI * 2;
  switch (type) {
    case 'circle': p.arc(s / 2, s / 2, s / 2, 0, T); return { path: p, w: s, h: s };
    case 'triangle': { const hh = s * 0.866; p.moveTo(s / 2, 0); p.lineTo(s, hh); p.lineTo(0, hh); p.closePath(); return { path: p, w: s, h: hh }; }
    case 'square': p.rect(0, 0, s, s); return { path: p, w: s, h: s };
    case 'star': {
      for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? s / 2 : s / 5, a = (i / 10) * T - Math.PI / 2; if (i === 0) p.moveTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r); else p.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r); }
      p.closePath(); return { path: p, w: s, h: s };
    }
    case 'blob': {
      for (let i = 0; i <= 80; i++) { const a = (i / 80) * T, r = s * 0.42 * (1 + 0.22 * Math.sin(a * 3) + 0.12 * Math.cos(a * 5) + 0.08 * Math.sin(a * 7)); const x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r; if (i === 0) p.moveTo(x, y); else p.lineTo(x, y); }
      p.closePath(); return { path: p, w: s, h: s };
    }
    case 'cross': { const arm = s * 0.15; p.rect(s / 2 - arm, 0, arm * 2, s); p.rect(0, s / 2 - arm, s, arm * 2); return { path: p, w: s, h: s }; }
    case 'ring': p.arc(s / 2, s / 2, s / 2, 0, T); p.arc(s / 2, s / 2, s * 0.32, 0, T); return { path: p, w: s, h: s };
    case 'diamond': p.moveTo(s / 2, 0); p.lineTo(s, s / 2); p.lineTo(s / 2, s); p.lineTo(0, s / 2); p.closePath(); return { path: p, w: s, h: s };
    case 'oval': p.ellipse(s / 2, s * 0.375, s / 2, s * 0.375, 0, 0, T); return { path: p, w: s, h: s * 0.75 };
    case 'hexagon': { for (let i = 0; i < 6; i++) { const a = (i / 6) * T - Math.PI / 6; if (i === 0) p.moveTo(s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2); else p.lineTo(s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2); } p.closePath(); return { path: p, w: s, h: s }; }
    case 'petals': {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * T, px = s / 2 + Math.cos(a) * s * 0.22, py = s / 2 + Math.sin(a) * s * 0.22; p.moveTo(px + s * 0.2, py); p.arc(px, py, s * 0.2, 0, T); }
      return { path: p, w: s, h: s };
    }
    case 'checker': {
      const cells = 4, cell = s / cells;
      for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) if ((r + c) % 2 === 0) p.rect(c * cell, r * cell, cell, cell);
      return { path: p, w: s, h: s };
    }
    default: p.arc(s / 2, s / 2, s / 2, 0, T); return { path: p, w: s, h: s };
  }
}

// ─── CustomSlider ───────────────────────────────────────
function CustomSlider({ value, onValueChange, min, max, step = 0.01, label, hideLabel }: { value: number; onValueChange: (v: number) => void; min: number; max: number; step?: number; label: string; hideLabel?: boolean }) {
  const [isDragging, setIsDragging] = useState(false);
  const sliderRef = useRef<HTMLDivElement>(null);
  const pct = ((value - min) / (max - min)) * 100;
  const update = useCallback((e: MouseEvent | React.MouseEvent) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const p = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    onValueChange(Math.max(min, Math.min(max, Math.round((min + (p / 100) * (max - min)) / step) * step)));
  }, [min, max, step, onValueChange]);
  useEffect(() => {
    if (!isDragging) return;
    const mv = (e: MouseEvent) => update(e), up = () => setIsDragging(false);
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); };
  }, [isDragging, update]);
  const minPW = hideLabel ? 24 : Math.max(110, label.length * 9 + 28);
  return (
    <div className="flex items-center gap-[6px] w-full">
      <div ref={sliderRef} className="relative flex-1 h-[34px] cursor-pointer rounded-squircle-xl overflow-hidden min-w-0"
        style={{ backgroundColor: 'var(--color-surface-rest)', border: `1px solid ${COLORS.border}`, transition: 'background-color 0.35s cubic-bezier(0.34,1.2,0.64,1)' }}
        onMouseDown={(e) => { setIsDragging(true); update(e); }}>
        <div className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{ width: `max(${minPW}px, ${pct}%)`, top: '2px', bottom: '2px', backgroundColor: 'var(--color-selected-bg)', border: '1px solid var(--color-accent-border)', transition: 'width 0.55s cubic-bezier(0.34,1.2,0.64,1)' }}>
          {!hideLabel && <span style={{ fontFamily: FONT, color: 'var(--color-accent)', fontSize: '15px', fontFeatureSettings: FONT_FEATURES, fontWeight: 500, whiteSpace: 'nowrap' }}>{label}</span>}
          <div className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
            style={{ backgroundColor: 'var(--color-accent)', opacity: isDragging ? 1 : 0.24, transition: 'opacity 0.2s ease-out, background-color 0.2s ease-out' }} />
        </div>
      </div>
      <div className="relative w-[42px] h-[34px] shrink-0">
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none rounded-[10px]"
          style={{
            fontFamily: FONT,
            fontFeatureSettings: FONT_FEATURES,
            fontVariantNumeric: 'tabular-nums',
            fontSize: '13px',
            color: 'white',
          }}
        >
          <Calligraph variant="number" animation="snappy">
            {Number(value.toFixed(step < 1 ? 2 : 0))}
          </Calligraph>
        </div>
        <Input
          type="number"
          value={Number(value.toFixed(step < 1 ? 2 : 0))}
          onChange={(e) => onValueChange(parseFloat(e.target.value) || min)}
          min={min}
          max={max}
          step={step}
          style={{
            fontFamily: FONT,
            fontFeatureSettings: FONT_FEATURES,
            backgroundColor: 'var(--color-surface-rest)',
            border: `1px solid ${COLORS.border}`,
            borderRadius: '10px',
            transition: 'all 0.35s cubic-bezier(0.34,1.2,0.64,1)',
            textAlign: 'center',
            lineHeight: '34px',
            padding: '0',
            fontVariantNumeric: 'tabular-nums',
            color: 'transparent',
            caretColor: 'white',
          }}
          className="w-full h-full text-[13px] text-center px-0 py-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>
    </div>
  );
}

const effectTypes: { id: EffectType; label: string }[] = [
  { id: 'bloom', label: 'Bloom' }, { id: 'fold', label: 'Fold' }, { id: 'drift', label: 'Drift' }, { id: 'band', label: 'Band' },
  { id: 'spiral', label: 'Spiral' }, { id: 'breathe', label: 'Breathe' }, { id: 'cascade', label: 'Cascade' },
  { id: 'plait', label: 'Plait' }, { id: 'fringe', label: 'Opwave' },
];
const REMOVED_FORM_EFFECT_TYPES = new Set<EffectType>(['hinge', 'terrace', 'fan', 'aperture', 'buttress', 'keystone']);
const FORM_EFFECT_DESCRIPTIONS: Partial<Record<EffectType, string>> = {
  bloom: 'Radiant layered bloom forms',
  fold: 'Angular folded plane deformations',
  drift: 'Drifting offset shape swarms',
  band: 'Band-limited rhythmic layering',
  spiral: 'Rotational spiral geometry growth',
  breathe: 'Pulsing inhale-exhale scaling',
  cascade: 'Stepwise cascading displacement',
  plait: 'Braided interwoven line motion',
  fringe: 'Optical wave fringe interference',
  hinge: 'Panel hinge swings around a central spine',
  terrace: 'Stepped terrace stacks with rising tiers',
  fan: 'Radial fan deployment from a shared hinge',
  aperture: 'Iris-like aperture blades around a dark core',
  buttress: 'Mirrored buttress masses bracing inward',
  keystone: 'Arch assembly with a crowned keystone block',
};
const getFormEffectDescription = (id: EffectType) => FORM_EFFECT_DESCRIPTIONS[id];

const shapeTypes: { id: ShapeType; label: string }[] = [
  { id: 'circle', label: 'Circle' }, { id: 'ring', label: 'Ring' }, { id: 'square', label: 'Square' }, { id: 'oval', label: 'Oval' },
  { id: 'triangle', label: 'Triangle' }, { id: 'diamond', label: 'Diamond' }, { id: 'star', label: 'Star' }, { id: 'hexagon', label: 'Hexagon' },
  { id: 'cross', label: 'Cross' }, { id: 'blob', label: 'Blob' }, { id: 'petals', label: 'Petals' }, { id: 'checker', label: 'Checker' },
];

// ═══════════════════════════════════════════════════════════
// ─── MAIN COMPONENT ───────────────────────────────────────
// ═══════════════════════════════════════════════════════════
export function FormTool({ onClose, onSwitchTool, onTogglePreviewOnly }: FormToolProps) {
  const [effectType, setEffectType] = useState<EffectType>('bloom');
  const [shapeType, setShapeType] = useState<ShapeType>('triangle');
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const p5Ref = useRef<FormP5Like | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const isAnimationVisible = useAnimationVisibility(canvasContainerRef);
  const timeRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'mp4'>('png');
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });
  const [canvasError, setCanvasError] = useState(false);
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');
  const [exportingVideo, setExportingVideo] = useState(false);
  const exportProgress = useTimedExportProgress(5000);

  // Common
  const [copies, setCopies] = useState(DEFAULT_COPIES_PER_EFFECT['bloom']);
  const [speed, setSpeed] = useState(1.0);
  const [size, setSize] = useState(0.8);
  const [sequence, setSequence] = useState(0.6);
  const [transX, setTransX] = useState(0);
  const [transY, setTransY] = useState(0);
  const [globalRot, setGlobalRot] = useState(0);
  const [strokeW, setStrokeW] = useState(4);
  const [opacity, setOpacity] = useState(0.9);

  // Color / Draw
  const [colorMode, setColorMode] = useState<ColorMode>('noise');
  const [drawMode, setDrawMode] = useState<DrawMode>('fill');
  const [strokeColor, setStrokeColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const [hueSpread, setHueSpread] = useState(0.5);
  const [noiseAmount, setNoiseAmount] = useState(0.35);

  // Effect-specific
  const [vibSpread, setVibSpread] = useState(0.8);
  const [vibNoise, setVibNoise] = useState(0.25);
  const [vibPhase, setVibPhase] = useState(0.5);
  const [bloomRays, setBloomRays] = useState(0.5);
  const [bloomBreath, setBloomBreath] = useState(0.35);
  const [bloomSpeed, setBloomSpeed] = useState(0.3);
  const [bloomSectors, setBloomSectors] = useState(0);
  const [foldAngle, setFoldAngle] = useState(0.7);
  const [foldSpan, setFoldSpan] = useState(0.5);
  const [foldDepth, setFoldDepth] = useState(0.35);
  const [driftBands, setDriftBands] = useState(0.4);
  const [driftSpeed, setDriftSpeed] = useState(0.5);
  const [driftSpread, setDriftSpread] = useState(0.5);
  const [bandWave, setBandWave] = useState(1.2);
  const [bandSpan, setBandSpan] = useState(0.6);
  const [bandSpeed, setBandSpeed] = useState(0.4);
  const [spiralTight, setSpiralTight] = useState(0.5);
  const [spiralSpin, setSpiralSpin] = useState(0.4);
  const [pulseAmp, setPulseAmp] = useState(0.4);
  const [pulseFreq, setPulseFreq] = useState(1.2);
  const [cascadeBands, setCascadeBands] = useState(0.5);
  const [cascadeSpeed, setCascadeSpeed] = useState(0.4);
  const [cascadeOffset, setCascadeOffset] = useState(0.3);
  const [plaitBands, setPlaitBands] = useState(0.5);
  const [plaitWave, setPlaitWave] = useState(0.4);
  const [plaitAmp, setPlaitAmp] = useState(0.45);
  const [plaitOver, setPlaitOver] = useState(0.95);
  const [plaitUnder, setPlaitUnder] = useState(0.62);
  const [fringeRings, setFringeRings] = useState(0.5);
  const [fringeFreq, setFringeFreq] = useState(0.5);
  const [fringeSpread, setFringeSpread] = useState(0.5);
  const [fringeSpeed, setFringeSpeed] = useState(0.5);
  const [fringeDepth, setFringeDepth] = useState(0.55);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const syncThemeBg = () => {
      const previousDefault = themeDefaultBgRef.current;
      const nextDefault = getThemeDefaultStageBg();
      themeDefaultBgRef.current = nextDefault;
      setBgColor((current) => (
        normalizeThemeColorLiteral(current) === normalizeThemeColorLiteral(previousDefault)
          ? nextDefault
          : current
      ));
    };
    const observer = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => mutation.attributeName === 'data-ui-theme')) syncThemeBg();
    });
    syncThemeBg();
    observer.observe(root, { attributes: true, attributeFilter: ['data-ui-theme'] });
    return () => observer.disconnect();
  }, []);

  const paramsRef = useRef<FormPreset>({});
  paramsRef.current = {
    effectType, shapeType, copies, speed, size, sequence, transX, transY, globalRot, strokeW, opacity,
    colorMode, drawMode, strokeColor, bgColor, hueSpread, noiseAmount, isPlaying, canvasFormat, easingPreset,
    vibSpread, vibNoise, vibPhase, bloomRays, bloomBreath, bloomSpeed, bloomSectors,
    foldAngle, foldSpan, foldDepth, driftBands, driftSpeed, driftSpread, bandWave, bandSpan, bandSpeed,
    spiralTight, spiralSpin, pulseAmp, pulseFreq,
    cascadeBands, cascadeSpeed, cascadeOffset,
    plaitBands, plaitWave, plaitAmp, plaitOver, plaitUnder, fringeRings, fringeFreq, fringeSpread, fringeSpeed, fringeDepth,
  };


  // Callback refs for p5 to update React state
  const setDimsRef = useRef(setCanvasDims);
  setDimsRef.current = setCanvasDims;

  // Presets
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presets, setPresets] = useStoredPresets<FormPreset>('formPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  const applyFormEffectDefaults = useCallback((type: EffectType) => {
    setEffectType(type);
    const defaultShape = EFFECT_DEFAULT_SHAPES[type];
    if (defaultShape) setShapeType(defaultShape);
    setCopies(DEFAULT_COPIES_PER_EFFECT[type]);
    const defaults = FORM_EFFECT_DEFAULTS[type];
    if (!defaults) return;
    if (defaults.shapeType) setShapeType(defaults.shapeType);
    if (defaults.copies !== undefined) setCopies(defaults.copies);
    if (defaults.speed !== undefined) setSpeed(defaults.speed);
    if (defaults.size !== undefined) setSize(defaults.size);
    if (defaults.sequence !== undefined) setSequence(defaults.sequence);
    if (defaults.strokeW !== undefined) setStrokeW(defaults.strokeW);
    if (defaults.opacity !== undefined) setOpacity(defaults.opacity);
    if (defaults.foldAngle !== undefined) setFoldAngle(defaults.foldAngle);
    if (defaults.foldSpan !== undefined) setFoldSpan(defaults.foldSpan);
    if (defaults.foldDepth !== undefined) setFoldDepth(defaults.foldDepth);
    if (defaults.cascadeBands !== undefined) setCascadeBands(defaults.cascadeBands);
    if (defaults.cascadeSpeed !== undefined) setCascadeSpeed(defaults.cascadeSpeed);
    if (defaults.cascadeOffset !== undefined) setCascadeOffset(defaults.cascadeOffset);
    if (defaults.bandWave !== undefined) setBandWave(defaults.bandWave);
    if (defaults.bandSpan !== undefined) setBandSpan(defaults.bandSpan);
    if (defaults.bandSpeed !== undefined) setBandSpeed(defaults.bandSpeed);
  }, []);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = { name: presetName.trim(), ...paramsRef.current };
    delete p.isPlaying; delete p.canvasFormat;
    p.effectType = effectType; p.shapeType = shapeType;
    const np = [...presets, p];
    setPresets(np);
    setPresetName(''); setShowPresetInput(false);
  };
  const loadPreset = (p: FormPreset) => {
    let effect = ['fan', 'wave', 'orbit', 'throb', 'stagger', 'mist', 'scatter', 'radial', 'grid'].includes(p.effectType) ? 'bloom' : p.effectType;
    if (effect === 'moire') effect = 'fringe';
    if (effect && REMOVED_FORM_EFFECT_TYPES.has(effect)) effect = 'bloom';
    if (effect) setEffectType(effect);
    if (p.shapeType) setShapeType(p.shapeType);
    if (p.easingPreset) setEasingPreset(p.easingPreset);
    if (p.copies !== undefined) setCopies(p.copies);
    if (p.speed !== undefined) setSpeed(p.speed);
    if (p.size !== undefined) setSize(p.size);
    if (p.sequence !== undefined) setSequence(p.sequence);
    if (p.transX !== undefined) setTransX(p.transX);
    if (p.transY !== undefined) setTransY(p.transY);
    if (p.globalRot !== undefined) setGlobalRot(p.globalRot);
    if (p.strokeW !== undefined) setStrokeW(p.strokeW);
    if (p.opacity !== undefined) setOpacity(p.opacity);
    if (p.colorMode !== undefined) setColorMode(p.colorMode);
    if (p.drawMode !== undefined) setDrawMode(p.drawMode);
    if (p.strokeColor !== undefined) setStrokeColor(p.strokeColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.hueSpread !== undefined) setHueSpread(p.hueSpread);
    if (p.vibSpread !== undefined) setVibSpread(p.vibSpread);
    if (p.vibNoise !== undefined) setVibNoise(p.vibNoise);
    if (p.vibPhase !== undefined) setVibPhase(p.vibPhase);
    if (p.bloomRays !== undefined) setBloomRays(p.bloomRays);
    if (p.bloomBreath !== undefined) setBloomBreath(p.bloomBreath);
    if (p.bloomSpeed !== undefined) setBloomSpeed(p.bloomSpeed);
    if (p.bloomSectors !== undefined) setBloomSectors(p.bloomSectors);
    if (p.foldAngle !== undefined) setFoldAngle(p.foldAngle);
    if (p.foldSpan !== undefined) setFoldSpan(p.foldSpan);
    if (p.foldDepth !== undefined) setFoldDepth(p.foldDepth);
    if (p.driftBands !== undefined) setDriftBands(p.driftBands);
    if (p.driftSpeed !== undefined) setDriftSpeed(p.driftSpeed);
    if (p.driftSpread !== undefined) setDriftSpread(p.driftSpread);
    if (p.orbitRings !== undefined) setDriftBands(p.orbitRings);
    if (p.orbitSpeed !== undefined) setDriftSpeed(p.orbitSpeed);
    if (p.orbitEcc !== undefined) setDriftSpread(p.orbitEcc);
    if (p.swarmOrbit !== undefined) setDriftBands(p.swarmOrbit);
    if (p.swarmCycle !== undefined) setDriftSpeed(p.swarmCycle);
    if (p.bandWave !== undefined) setBandWave(p.bandWave);
    if (p.bandSpan !== undefined) setBandSpan(p.bandSpan);
    if (p.bandSpeed !== undefined) setBandSpeed(p.bandSpeed);
    if (p.noiseAmount !== undefined) setNoiseAmount(p.noiseAmount);
    if (p.spiralTight !== undefined) setSpiralTight(p.spiralTight);
    if (p.spiralSpin !== undefined) setSpiralSpin(p.spiralSpin);
    if (p.pulseAmp !== undefined) setPulseAmp(p.pulseAmp);
    if (p.pulseFreq !== undefined) setPulseFreq(p.pulseFreq);
    if (p.cascadeBands !== undefined) setCascadeBands(p.cascadeBands);
    if (p.cascadeSpeed !== undefined) setCascadeSpeed(p.cascadeSpeed);
    if (p.cascadeOffset !== undefined) setCascadeOffset(p.cascadeOffset);
    if (p.sectorsSides !== undefined) setBloomSectors(Math.round(2 + (p.sectorsSides ?? 0.5) * 6));
    if (p.sectorsNoise !== undefined) setBloomBreath(p.sectorsNoise);
    if (p.plaitBands !== undefined) setPlaitBands(p.plaitBands);
    if (p.plaitWave !== undefined) setPlaitWave(p.plaitWave);
    if (p.plaitAmp !== undefined) setPlaitAmp(p.plaitAmp);
    if (p.plaitOver !== undefined) setPlaitOver(p.plaitOver);
    if (p.plaitUnder !== undefined) setPlaitUnder(p.plaitUnder);
    if (p.fringeRings !== undefined) setFringeRings(p.fringeRings);
    if (p.fringeFreq !== undefined) setFringeFreq(p.fringeFreq);
    if (p.fringeSpread !== undefined) setFringeSpread(p.fringeSpread);
    if (p.fringeSpeed !== undefined) setFringeSpeed(p.fringeSpeed);
    if (p.fringeDepth !== undefined) setFringeDepth(p.fringeDepth);
    if (p.moireRings !== undefined) setFringeRings(p.moireRings);
    if (p.moireFringe !== undefined) setFringeFreq(p.moireFringe);
    if (p.moireSpread !== undefined) setFringeSpread(p.moireSpread);
    if (p.moireSpeed !== undefined) setFringeSpeed(p.moireSpeed);
    if (p.moireDepth !== undefined) setFringeDepth(p.moireDepth);
    if (p.morphSides !== undefined) setBloomSectors(Math.round(2 + (p.morphSides ?? 0.5) * 6));
    if (p.morphNoise !== undefined) setBloomBreath(p.morphNoise);
    if (p.weaveSpread !== undefined) setPlaitBands(p.weaveSpread);
    if (p.weaveWave !== undefined) setPlaitWave(p.weaveWave);
    if (p.rippleSpeed !== undefined) setFringeSpeed(p.rippleSpeed);
    if (p.rippleAmp !== undefined) setFringeFreq(p.rippleAmp);
    if (p.laceSpread !== undefined) setPlaitBands(p.laceSpread);
    if (p.laceWave !== undefined) setPlaitWave(p.laceWave);
  };
  const deletePreset = (idx: number) => {
    const np = presets.filter((_, i) => i !== idx);
    setPresets(np);
  };

  // ═══════════════════════════════════════════════════════
  // ─── P5.JS SKETCH ─────────────────────────────────────
  // ═══════════════════════════════════════════════════════
  useEffect(() => {
    setCanvasError(false);
    if (!canvasContainerRef.current) return;
    const container = canvasContainerRef.current;

    const calcSize = (): [number, number] => {
      const rect = container.getBoundingClientRect();
      let w = rect.width, h = rect.height;
      const fmt = paramsRef.current.canvasFormat || 'full';
      if (fmt !== 'full' && fmt in FORMAT_RATIOS) {
        const aspect = FORMAT_RATIOS[fmt as Exclude<CanvasFormat, 'full'>];
        if (w / h > aspect) { w = h * aspect; } else { h = w / aspect; }
      }
      return [Math.max(10, Math.round(w)), Math.max(10, Math.round(h))];
    };

    const sketch = (p: FormP5Like & Record<string, unknown>) => {
      p.setup = () => {
        const [w, h] = calcSize();
        const c = p.createCanvas(w, h);
        const canvasEl = (c && (c.elt || c.canvas)) || (p as { canvas?: HTMLCanvasElement }).canvas;
        if (canvasEl) canvasElRef.current = canvasEl;
        if (c && c.style) c.style('display', 'block');
        if (typeof p.pixelDensity === 'function') p.pixelDensity(getInteractiveCanvasDpr(2));
        const dpr = typeof p.pixelDensity === 'function' ? (p.pixelDensity() ?? 1) : 1;
        setDimsRef.current({ w: Math.round(w * dpr), h: Math.round(h * dpr) });
      };

      p.draw = () => {
        if (!p.drawingContext) return;
        const P = paramsRef.current;
        const dt = (p.deltaTime !== undefined ? p.deltaTime : 16) / 1000;
        if (P.isPlaying) timeRef.current += dt;
        const t = timeRef.current;
        const frameRaw = t * P.speed;
        const phase = frameRaw % 1;
        const easedPhase = applyEasing(phase, (P.easingPreset || 'linear') as EasingPreset);
        const frame = Math.floor(frameRaw) + easedPhase;
        const TWO_PI = Math.PI * 2;

        // Background
        p.background(P.bgColor);

        const w = p.width, h = p.height;
        const previewBudget = getEffectBudget({ pixelCount: Math.max(1, w * h) });
        const copies = budgetCount(P.copies, previewBudget, 2, P.copies);
        const cx = w / 2, cy = h / 2;
        const effectScale: Record<string, number> = {
          bloom: 1.28, fold: 1.22, drift: 1.05, band: 1.18, spiral: 1.2, breathe: 1.12, cascade: 1.25, plait: 1.15, fringe: 0.95, hinge: 1.16, terrace: 1.18, fan: 1.24, aperture: 1.12, buttress: 1.18, keystone: 1.2,
        };
        const sizeMul = effectScale[P.effectType] ?? 1;
        const baseSize = Math.min(w, h) * P.size * sizeMul;
        const palette = generatePalette(P.strokeColor, P.hueSpread);
        const shapeName = (P.shapeType || 'circle') as string;
        const shape = createShapePath(shapeName, baseSize);

        p.push();
        p.translate(cx, cy);
        p.rotate(P.globalRot * Math.PI / 180);

        if (P.colorMode === 'xor' && P.drawMode === 'fill') {
          p.drawingContext.globalCompositeOperation = 'xor';
        }

        const seqA = P.sequence >= 0 ? 1 : 1 + P.sequence;
        const seqB = P.sequence >= 0 ? 1 - P.sequence : 1;
        const ns = 0.18; // noise speed multiplier

        for (let i = 0; i < copies; i++) {
          const frac = copies > 1 ? i / (copies - 1) : 0;
          const nf = frac * 3; // noise spatial freq

          let tx = (frac - 0.5) * 2 * cx;
          let ty = (frac - 0.5) * 2 * cy;
          let sc = seqA + (seqB - seqA) * frac;
          let rot = 0;
          let depthAlpha = 1;

          switch (P.effectType) {
            case 'bloom': {
              const useSectors = (P.bloomSectors ?? 0) >= 2;
              const N = useSectors ? Math.max(2, Math.min(12, Math.round(P.bloomSectors ?? 6))) : Math.max(3, Math.round(3 + (P.bloomRays ?? 0.5) * 10));
              const rayIdx = i % N;
              const layerIdx = Math.floor(i / N);
              const layerFrac = copies > N ? layerIdx / Math.max(1, Math.ceil(copies / N) - 1) : 0;
              const breath = 1 + (P.bloomBreath ?? 0.35) * 0.25 * springy(frame * 1.2 + layerFrac * 6, 0.2);
              let angle: number;
              let radius: number;
              if (useSectors) {
                const sector = TWO_PI / N;
                angle = rayIdx * sector + frame * 0.2;
                const dist = baseSize * (0.32 + 0.55 * layerFrac) * (1 + n3x(layerFrac * 2 + 80, frame * ns, i * 0.01) * (P.bloomBreath ?? 0.35));
                radius = dist * (cx / baseSize) * 0.52;
                sc *= 0.58 + 0.5 * (1 - layerFrac * 0.55);
                rot = angle + n3r(layerFrac * 3 + 90, frame * ns, 0) * (P.bloomBreath ?? 0.35) * 0.5;
              } else {
                angle = (rayIdx / N) * TWO_PI + frame * (P.bloomSpeed ?? 0.3) * 0.2;
                radius = baseSize * (0.22 + 0.68 * layerFrac) * breath;
                sc *= 0.6 + 0.52 * (1 - layerFrac * 0.5);
                rot = angle + (P.bloomBreath ?? 0.35) * 0.3 * Math.sin(frame * 0.5 + layerFrac * 4);
              }
              tx = Math.cos(angle) * radius;
              ty = Math.sin(angle) * radius * (cy / cx);
              depthAlpha = 0.6 + 0.4 * (1 - layerFrac);
              break;
            }
            case 'fold': {
              const foldPhase = frame * (P.speed ?? 1) * 0.5;
              ty += (frac - 0.5) * baseSize * (P.foldSpan ?? 0.5) * 1.35 + Math.sin(foldPhase + frac * 4) * cy * 0.03;
              sc *= (1 - frac * (P.foldDepth ?? 0.35) * 0.5) * (1 + 0.08 * Math.sin(foldPhase + i * 0.3)) * 1.05;
              rot = (frac - 0.5) * (P.foldAngle ?? 0.7) * Math.PI + frame * (P.speed ?? 1) * 0.12;
              break;
            }
            case 'hinge': {
              const leaves = Math.max(4, Math.ceil(copies / 2));
              const page = Math.floor(i / 2);
              const pageFrac = leaves > 1 ? page / (leaves - 1) : 0;
              const side = i % 2 === 0 ? -1 : 1;
              const swing = 0.1 + (P.foldAngle ?? 0.7) * 0.78;
              const hingePhase = frame * (P.speed ?? 1) * 0.18;
              const spineX = -cx * 0.16;
              const rise = -cy * 0.58 + pageFrac * cy * 1.12;
              const spread = cx * (0.1 + (P.foldSpan ?? 0.5) * 0.18);
              const swingPhase = Math.sin(hingePhase + pageFrac * 3.6);
              tx = spineX + side * spread * (0.32 + pageFrac * 0.86) + side * swingPhase * cx * 0.018;
              ty = rise + Math.cos(hingePhase * 0.8 + pageFrac * 4) * cy * 0.015;
              sc *= 0.8 + (1 - pageFrac) * 0.22 + (P.foldDepth ?? 0.35) * 0.12;
              rot = side * (0.12 + swing * (0.18 + pageFrac * 0.5)) + side * swingPhase * 0.05;
              depthAlpha = 0.4 + (1 - pageFrac) * 0.6;
              break;
            }
            case 'aperture': {
              const blades = Math.max(6, Math.min(16, Math.round(7 + (P.foldSpan ?? 0.5) * 8)));
              const blade = i % blades;
              const layer = Math.floor(i / blades);
              const layers = Math.max(1, Math.ceil(copies / blades));
              const layerFrac = layers > 1 ? layer / (layers - 1) : 0;
              const open = 0.08 + (P.foldSpan ?? 0.5) * 0.18;
              const irisAngle = (blade / blades) * TWO_PI + frame * (P.speed ?? 1) * 0.08;
              const shell = baseSize * (0.22 + layerFrac * 0.12);
              const bite = baseSize * open * (1 - layerFrac * 0.4);
              tx = Math.cos(irisAngle) * shell - Math.cos(irisAngle) * bite;
              ty = Math.sin(irisAngle) * shell * 0.86 - Math.sin(irisAngle) * bite * 0.72;
              sc *= 0.74 + (1 - layerFrac) * 0.18 + (P.foldDepth ?? 0.35) * 0.08;
              rot = irisAngle + Math.PI * 0.5 + (blade % 2 === 0 ? -1 : 1) * (0.08 + (P.foldAngle ?? 0.7) * 0.42);
              depthAlpha = 0.38 + (1 - layerFrac) * 0.62;
              break;
            }
            case 'drift': {
              const numBands = Math.max(3, Math.round(3 + (P.driftBands ?? 0.4) * 6));
              const band = i % numBands;
              const idxInBand = Math.floor(i / numBands);
              const perBand = Math.max(1, Math.ceil(copies / numBands));
              const along = perBand > 1 ? idxInBand / (perBand - 1) : 0;
              const bandSign = (band / Math.max(1, numBands - 1)) - 0.5;
              const move = frame * (P.driftSpeed ?? 0.5) * 1.5 * (0.5 + (P.driftSpread ?? 0.5) * bandSign * 2);
              const rawTx = (along - 0.5) * 2 * cx * 0.94 + move * cx * 0.38;
              tx = ((rawTx + cx * 1.5) % (cx * 2)) - cx;
              ty = (band / Math.max(1, numBands - 1) - 0.5) * 2 * cy * 0.9;
              sc *= 0.88 - Math.abs(bandSign) * 0.12;
              rot = move * 0.12;
              break;
            }
            case 'band': {
              const bandY = (frac - 0.5) * 2 * cy * (P.bandSpan ?? 0.6);
              const phase = frac * Math.PI * (2 + (P.bandWave ?? 1.2) * 3) + frame * (P.bandSpeed ?? 0.4) * 1.5;
              const waveX = springy(phase, 0.2) * cx * (P.bandWave ?? 1.2) * 0.45;
              tx = waveX; ty = bandY;
              sc *= 0.92 - Math.abs(frac - 0.5) * 0.3;
              rot = Math.sin(phase * 0.6) * 0.22;
              break;
            }
            case 'spiral': {
              const angle = frac * TWO_PI * 4 + frame * (P.spiralSpin ?? 0.4) * 2;
              const r = baseSize * (0.22 + 0.62 * frac) * (1 + (P.spiralTight ?? 0.5) * 0.5);
              tx = Math.cos(angle) * r * (cx / baseSize);
              ty = Math.sin(angle) * r * (cy / baseSize);
              sc *= 0.72 + 0.38 * (1 - frac * 0.5);
              rot = angle;
              depthAlpha = 0.55 + 0.45 * (1 - frac * 0.9);
              break;
            }
            case 'breathe': {
              const phase = frame * (P.pulseFreq ?? 1.2) - frac * 4;
              const wave = Math.sin(phase) + (P.pulseAmp ?? 0.4) * 0.5 * Math.sin(phase * 2) * Math.exp(-Math.abs(Math.sin(phase)) * 2);
              sc *= (1 + wave * 0.28) * 1.02;
              tx = (frac - 0.5) * 2 * cx * 0.95;
              ty = (frac - 0.5) * 2 * cy * 0.95;
              tx += n3x(nf + 11, frame * ns, 6) * cx * (P.pulseAmp ?? 0.4) * 0.12;
              ty += n3y(nf + 22, frame * ns, 16) * cy * (P.pulseAmp ?? 0.4) * 0.12;
              rot = n3r(nf + 33, frame * ns, 7) * (P.pulseAmp ?? 0.4) * 0.4;
              break;
            }
            case 'cascade': {
              const bands = Math.max(3, Math.round(3 + (P.cascadeBands ?? 0.5) * 8));
              const band = i % bands;
              const idxInBand = Math.floor(i / bands);
              const perBand = Math.max(1, Math.ceil(copies / bands));
              const along = perBand > 1 ? idxInBand / (perBand - 1) : 0;
              const slide = frame * (P.cascadeSpeed ?? 0.4) * 2 + band * (P.cascadeOffset ?? 0.3) * 4;
              tx = ((along - 0.5) * 2 * cx * 0.88 + (slide % 1) * cx * 0.42 - cx * 0.2);
              ty = (band / Math.max(1, bands - 1) - 0.5) * 2 * cy * 0.92;
              sc *= 0.8 + 0.28 * (1 - Math.abs(along - 0.5) * 2);
              rot = slide * 0.1;
              break;
            }
            case 'terrace': {
              const steps = Math.max(5, Math.round(5 + (P.cascadeBands ?? 0.5) * 8));
              const stepIndex = i % steps;
              const layer = Math.floor(i / steps);
              const layers = Math.max(1, Math.ceil(copies / steps));
              const stepFrac = steps > 1 ? stepIndex / (steps - 1) : 0;
              const layerFrac = layers > 1 ? layer / (layers - 1) : 0;
              const setback = cx * (0.1 + (P.cascadeOffset ?? 0.3) * 0.16);
              tx = -cx * 0.54 + stepFrac * cx * 1.08 + layerFrac * setback + Math.sin(frame * (P.cascadeSpeed ?? 0.4) * 0.55 + stepIndex * 0.35) * cx * 0.012;
              ty = cy * 0.7 - stepFrac * cy * 0.98 - layerFrac * cy * 0.1;
              sc *= 0.68 + stepFrac * 0.42 + layerFrac * 0.08;
              rot = -0.03 + stepFrac * 0.06;
              depthAlpha = 0.32 + stepFrac * 0.68;
              break;
            }
            case 'buttress': {
              const tiers = Math.max(4, Math.ceil(copies / 2));
              const tier = Math.floor(i / 2);
              const tierFrac = tiers > 1 ? tier / (tiers - 1) : 0;
              const side = i % 2 === 0 ? -1 : 1;
              const lean = 0.12 + (P.cascadeOffset ?? 0.3) * 0.2;
              tx = side * cx * (0.28 + tierFrac * lean) + Math.sin(frame * (P.cascadeSpeed ?? 0.4) * 0.42 + tierFrac * 4) * cx * 0.01;
              ty = cy * 0.74 - tierFrac * cy * 1.04;
              sc *= 0.76 + tierFrac * 0.28 + (1 - tierFrac) * 0.04;
              rot = side * (-0.14 + tierFrac * 0.06);
              depthAlpha = 0.38 + tierFrac * 0.62;
              break;
            }
            case 'plait': {
              const numBands = Math.max(4, Math.round(4 + (P.plaitBands ?? 0.5) * 10));
              const band = i % numBands;
              const along = Math.floor(i / numBands) / Math.max(1, Math.ceil(copies / numBands) - 1);
              const amp = 0.38 + (P.plaitAmp ?? 0.45) * 0.35;
              const phase = along * Math.PI * 4 + frame * (P.plaitWave ?? 0.4) * 2.5 + band * 0.4;
              const waveX = springy(phase, 0.25) * cx * amp;
              ty = (band / Math.max(1, numBands - 1) - 0.5) * 2 * cy * 0.94;
              tx = (along - 0.5) * 2 * cx * 0.92 + waveX;
              const isOver = (band % 2) === 0;
              sc *= isOver ? (P.plaitOver ?? 0.95) : (P.plaitUnder ?? 0.65);
              if (!isOver) ty += cy * 0.04;
              rot = Math.sin(phase * 0.7) * 0.18;
              break;
            }
            case 'fan': {
              const sweep = Math.PI * (0.22 + (P.bandSpan ?? 0.6) * 0.34);
              const anchorX = -cx * 0.36;
              const anchorY = cy * 0.5;
              const angle = -Math.PI * 0.72 + frac * sweep + Math.sin(frame * (P.bandSpeed ?? 0.4) * 0.5 + frac * 3) * 0.03 * (P.bandWave ?? 1.2);
              const radius = baseSize * (0.22 + frac * (0.62 + (P.bandWave ?? 1.2) * 0.05));
              tx = anchorX + Math.cos(angle) * radius;
              ty = anchorY + Math.sin(angle) * radius * 0.72;
              sc *= 0.58 + (1 - frac) * 0.48;
              rot = angle + Math.PI * 0.5;
              depthAlpha = 0.44 + (1 - frac) * 0.56;
              break;
            }
            case 'keystone': {
              const voussoirs = Math.max(5, Math.round(5 + (P.bandSpan ?? 0.6) * 7));
              const slot = i % voussoirs;
              const layer = Math.floor(i / voussoirs);
              const layers = Math.max(1, Math.ceil(copies / voussoirs));
              const layerFrac = layers > 1 ? layer / (layers - 1) : 0;
              const centerSlot = Math.floor((voussoirs - 1) / 2);
              const archU = voussoirs > 1 ? slot / (voussoirs - 1) : 0.5;
              const angle = Math.PI - archU * Math.PI;
              const radius = baseSize * (0.28 + layerFrac * 0.16);
              tx = Math.cos(angle) * radius * (0.82 + (P.bandSpan ?? 0.6) * 0.12);
              ty = -Math.sin(angle) * radius * (0.68 + (P.bandWave ?? 1.2) * 0.05) + cy * 0.16;
              sc *= slot === centerSlot ? 1.12 + (1 - layerFrac) * 0.14 : 0.68 + layerFrac * 0.2;
              rot = slot === centerSlot ? 0 : (Math.PI * 0.5 - angle) * 0.62;
              depthAlpha = 0.42 + (1 - layerFrac) * 0.58;
              break;
            }
            case 'fringe': {
              const layerCount = Math.max(32, Math.round(32 + (P.fringeRings ?? 0.5) * 124));
              const layerIndex = Math.min(layerCount - 1, Math.floor(frac * layerCount));
              const z = layerCount > 1 ? layerIndex / (layerCount - 1) : 0;
              const outward = 1 - z;

              const spread = 0.18 + (P.fringeSpread ?? 0.5) * 0.7;
              const freq = 1.05 + (P.fringeFreq ?? 0.5) * 4.7;
              const speed = 0.14 + (P.fringeSpeed ?? 0.5) * 0.95;
              const depth = 0.2 + (P.fringeDepth ?? 0.55) * 0.85;

              const flow = frame * speed;
              const phase = outward * (12.5 + freq * 18.5);
              const stripeA = Math.sin(phase - flow * 2.1);
              const stripeB = Math.sin(phase * (0.72 + spread * 0.46) + flow * 0.96 + Math.PI * 0.5);
              const seam = Math.sin((outward - 0.5) * Math.PI * (8.2 + freq * 5.8) - flow * 1.22);
              const field = stripeA * 0.54 + stripeB * 0.31 + seam * 0.15;

              // Center-first motif with progressively larger copies moving into depth.
              const growth = 0.5 + outward * (1.18 + depth * 0.95);
              const arch = Math.sin((outward - 0.5) * Math.PI * (1.7 + spread * 3.2));
              const sideDrift = Math.sin(phase * 0.53 - flow * 0.72);
              const shellX = sideDrift * cx * (0.05 + outward * spread * 0.06);
              const shellY = arch * cy * (0.04 + spread * 0.11) + seam * cy * 0.03;
              tx = shellX + field * cx * (0.02 + spread * 0.03);
              ty = shellY + field * cy * 0.016;

              sc *= growth * (1 + field * depth * 0.075);
              depthAlpha = 0.22 + z * 0.72;
              rot = seam * (0.09 + spread * 0.24) + field * 0.065;
              break;
            }
          }

          tx *= 1 + (P.transX ?? 0);
          ty *= 1 + (P.transY ?? 0);
          sc = Math.max(0.001, sc);

          // ─── Color ────────────────────────
          let color: string;
          switch (P.colorMode) {
            case 'gradient': color = getGradientRGB(i, copies, palette, P.opacity); break;
            case 'noise': color = getNoiseColor(i, frac, frame, palette, P.opacity, P.noiseAmount ?? 0.35); break;
            case 'sequence': color = getSeqColor(i, palette, P.opacity); break;
            case 'xor': {
              const xorA = palette[0];
              const xorB = palette[palette.length - 1];
              color = (i % 2 === 0) ? colorWithAlpha(xorA, 1) : colorWithAlpha(xorB, 1);
              break;
            }
            case 'cycle': color = getCycleColor(i, copies, palette, P.opacity); break;
            case 'fade': color = getFadeColor(i, copies, palette, P.opacity); break;
            case 'pulse': color = getPulseColor(i, frame, palette, P.opacity); break;
            case 'phase': color = getPhaseColor(i, frame, palette, P.opacity); break;
            default: color = colorWithAlpha(palette[Math.floor(palette.length / 2)], P.opacity); break;
          }

          // ─── Draw ─────────────────────────
          if (depthAlpha < 1) {
            p.drawingContext.save();
            p.drawingContext.globalAlpha = depthAlpha;
          }
          p.push();
          p.translate(tx, ty);
          p.scale(sc, sc);
          p.rotate(rot);
          p.translate(-shape.w / 2, -shape.h / 2);

          if (P.drawMode === 'fill') {
            p.drawingContext.fillStyle = color;
            p.drawingContext.fill(shape.path, 'evenodd');
          } else {
            p.drawingContext.strokeStyle = color;
            p.drawingContext.lineWidth = P.strokeW / Math.max(0.01, sc);
            p.drawingContext.stroke(shape.path);
          }

          p.pop();
          if (depthAlpha < 1) p.drawingContext.restore();
        }

        p.drawingContext.globalCompositeOperation = 'source-over';
        p.pop();
      };
    };

    let rafId: number;
    let cancelled = false;
    Promise.all([import('paper'), import('p5')]).then(([paperModule, p5Module]) => {
      if (cancelled) return;
      paperLib = paperModule;
      ensurePaper();
      const p5 = p5Module.default;
      rafId = requestAnimationFrame(() => {
        if (cancelled) return;
        try {
          p5Ref.current = new p5(sketch, container);
          if (canvasElRef.current == null && p5Ref.current && (p5Ref.current as { canvas?: HTMLCanvasElement }).canvas)
            canvasElRef.current = (p5Ref.current as { canvas?: HTMLCanvasElement }).canvas ?? null;
          if (!isAnimationVisible) p5Ref.current?.noLoop?.();
        } catch (err) {
          if (import.meta.env.DEV) console.warn('FormTool p5 init:', err);
          setCanvasError(true);
        }
      });
    }).catch((err) => {
      if (import.meta.env.DEV) console.warn('FormTool load libs:', err);
      setCanvasError(true);
    });

    // ResizeObserver for responsive canvas
    const observer = new ResizeObserver(() => {
      if (!p5Ref.current || typeof p5Ref.current.resizeCanvas !== 'function') return;
      const [w, h] = calcSize();
      try {
        p5Ref.current.resizeCanvas(w, h);
        const d = p5Ref.current.pixelDensity?.() ?? 1;
        setDimsRef.current({ w: Math.round(w * d), h: Math.round(h * d) });
      } catch { /* ignore */ }
    });
    observer.observe(container);

    return () => {
      cancelled = true;
      if (typeof rafId === 'number') cancelAnimationFrame(rafId);
      observer.disconnect();
      try { p5Ref.current?.remove(); } catch { /* ignore */ }
      p5Ref.current = null;
      canvasElRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const instance = p5Ref.current;
    if (!instance) return;
    try {
      if (isAnimationVisible) instance.loop?.();
      else instance.noLoop?.();
    } catch {
      // Ignore loop-control issues from partially initialized p5 instances.
    }
  }, [isAnimationVisible]);

  // Handle format/panel changes → trigger resize
  useEffect(() => {
    if (!canvasContainerRef.current || !p5Ref.current) return;
    const rect = canvasContainerRef.current.getBoundingClientRect();
    let w = rect.width, h = rect.height;
    if (canvasFormat !== 'full' && canvasFormat in FORMAT_RATIOS) {
      const aspect = FORMAT_RATIOS[canvasFormat as Exclude<CanvasFormat, 'full'>];
      if (w / h > aspect) { w = h * aspect; } else { h = w / aspect; }
    }
    const ww = Math.max(10, Math.round(w)), hh = Math.max(10, Math.round(h));
    try { p5Ref.current.resizeCanvas(ww, hh); } catch { /* ignore */ }
    setCanvasDims({ w: Math.round(ww * (p5Ref.current.pixelDensity?.() || 1)), h: Math.round(hh * (p5Ref.current.pixelDensity?.() || 1)) });
  }, [canvasFormat, panelOpen]);

  const exportCanvas = async () => {
    const canvas = canvasElRef.current;
    if (!canvas) return;
    if (exportFormat === 'mp4') {
      setExportingVideo(true);
      try {
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 8000000 });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = `form-${effectType}.webm`; a.click();
          URL.revokeObjectURL(url);
          exportProgress.finish();
          setExportingVideo(false);
        };
        exportProgress.start();
        recorder.start(100);
        await new Promise((r) => setTimeout(r, 5000));
        recorder.stop();
      } catch (err) {
        if (import.meta.env.DEV) console.warn('Video export failed:', err);
        exportProgress.cancel();
        setExportingVideo(false);
      }
      return;
    }
    const mime = exportFormat === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `form-${effectType}.${exportFormat}`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copyFrameToClipboard = useCallback(async () => {
    const canvas = canvasElRef.current;
    if (!canvas) {
      toast('Copy failed', { description: 'Canvas is not ready yet.' });
      return;
    }
    if (!navigator.clipboard || typeof window === 'undefined' || !('ClipboardItem' in window)) {
      toast('Copy unavailable', { description: 'Image clipboard is not supported in this browser.' });
      return;
    }
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        toast('Copy failed', { description: 'Unable to prepare image data.' });
        return;
      }
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      toast.success('Frame copied', {
        description: 'PNG copied to clipboard. Paste with Cmd/Ctrl + V.',
        className: 'copy-toast',
        duration: 2800,
      });
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Copy frame failed:', error);
      toast('Copy failed', {
        description: 'Clipboard permission was denied. Check browser settings and try again.',
      });
    }
  }, []);

  // ═══════════════════════════════════════════════════════
  // ─── JSX ──────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════
  const canvasGap = 14;
  const canvasLeftGap = 0;
  const panelWidth = 350;
  const canvasRightInset = panelOpen ? canvasGap + panelWidth + canvasGap : canvasGap;

  return (
    <div className="w-full h-full relative" style={{ backgroundColor: bgColor }}>
      <div
        ref={canvasContainerRef}
        className="absolute flex items-center justify-center overflow-hidden"
        style={{
          left: canvasLeftGap,
          right: canvasRightInset,
          top: canvasGap,
          bottom: canvasGap,
          transition: 'right 0.4s cubic-bezier(0.34,1.2,0.64,1)',
          borderRadius: '26px',
        }}
      >
        {canvasError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-lg p-6 text-center">
            <div style={{ fontFamily: FONT, color: COLORS.text, fontSize: '16px', maxWidth: '280px' }}>
              Canvas failed to load. Try refreshing the page.
            </div>
          </div>
        )}
        <CanvasGuideOverlay
          open={canvasDims.w > 0 && canvasDims.h > 0}
          frameWidth={canvasDims.w / getInteractiveCanvasDpr(2)}
          frameHeight={canvasDims.h / getInteractiveCanvasDpr(2)}
          accentColor={COLORS.accent}
          mode="type"
        />
      </div>

      {/* Right Panel */}
      <motion.div
        initial={{ x: panelOpen ? 0 : 380 }} animate={{ x: panelOpen ? 0 : 380 }}
        transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="side"
        className="absolute right-[14px] top-[14px] w-[350px] rounded-squircle-xl shadow-xl overflow-hidden z-10 flex flex-col backdrop-blur-[20px]"
        style={{ backgroundColor: 'var(--surface-elevated-bg)', backdropFilter: 'var(--surface-elevated-filter)', WebkitBackdropFilter: 'var(--surface-elevated-filter)', border: '1px solid var(--surface-border-strong)', borderRadius: '28px', bottom: '70px', boxShadow: 'var(--shadow-elevated)', transition: 'bottom 0.5s cubic-bezier(0.34,1.2,0.64,1)' }}>
        <div className="px-[24px] pt-[22px] pb-[42px] space-y-[12px] overflow-y-auto flex-1 min-h-0">
          {/* Header */}
          <div className="pb-[14px]" style={{ borderBottom: `1px solid ${COLORS.border}` }}>
            <div className="flex items-center justify-between mb-[10px]">
              <div className="flex items-center gap-[4px]" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '12px', lineHeight: '1', color: COLORS.textMuted }}>
                <span>built by</span>
                <a
                  href="https://www.are.na/daniel-tulchinsky/channels"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-opacity hover:opacity-80"
                  style={{ color: COLORS.accent }}
                >
                  jacotu
                </a>
              </div>
              <div className="flex gap-[6px]">
                <CanvasGuideControls
                  accentColor={COLORS.accent}
                  fontFamily={FONT}
                  fontFeatureSettings={FONT_FEATURES}
                  mode="type"
                  side="bottom"
                  align="end"
                />
                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                  onClick={() => setIsPlaying(!isPlaying)}
                  title={isPlaying ? 'Pause animation' : 'Play animation'}
                  className="p-[7px] rounded-squircle-sm transition-all mr-[1px]"
                  style={{
                    backgroundColor: isPlaying ? 'var(--color-selected-bg)' : 'color-mix(in oklab, var(--color-selected-bg) 72%, transparent)',
                    border: isPlaying ? '1px solid var(--color-accent-border)' : '1px solid color-mix(in oklab, var(--color-accent-border) 82%, transparent)',
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-[15px] h-[15px]" style={{ color: COLORS.accent }} aria-hidden />
                  ) : (
                    <Play className="w-[15px] h-[15px]" style={{ color: COLORS.accent }} aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Copy current frame"
                  onClick={copyFrameToClipboard}
                  title="Copy frame"
                  className="p-[7px] rounded-squircle-sm"
                  style={{ backgroundColor: 'var(--color-surface)' }}
                >
                  <Copy className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>
                <button type="button" aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"} title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--color-surface)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  )}
                </button>
                {onClose && <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--color-surface)' }}><X className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden /></button>}
              </div>
            </div>
            {/* Tool switcher */}
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--color-surface-rest)', border: '1px solid var(--color-border)' }}>
              {(['flow', 'nova', 'thread', 'form'] as const).map((tool) => (
                <button key={tool} onClick={() => onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'form' ? 'var(--color-selected-bg)' : 'transparent',
                    border: tool === 'form' ? '1px solid var(--color-accent-border)' : '1px solid transparent',
                    color: tool === 'form' ? COLORS.accent : COLORS.textMuted,
                    fontFamily: "'Visual', sans-serif", fontWeight: 600, fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34,1.2,0.64,1)', cursor: tool === 'form' ? 'default' : 'pointer'
                  }}>{tool}</button>
              ))}
            </div>
          </div>

          {/* Effect — like Blur/Warp: Type + Calligraph for current selection */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Effect
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'var(--color-surface-rest)', border: '1px solid var(--color-accent-border)' }}>
                  <CalligraphAnimatedBounds as="span" wrapperAs="span" animation="snappy" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    {effectTypes.find((e) => e.id === effectType)?.label ?? effectType}
                  </CalligraphAnimatedBounds>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {effectTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => applyFormEffectDefaults(t.id)}
                        data-effect-option="true"
                        aria-label={getFormEffectDescription(t.id) ? `${t.label}: ${getFormEffectDescription(t.id)}` : t.label}
                        aria-pressed={effectType === t.id}
                        className="px-[4px] py-[6px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor: effectType === t.id ? 'var(--color-selected-bg)' : 'var(--color-surface-rest)',
                          border: effectType === t.id ? '1px solid var(--color-accent-border)' : '1px solid var(--color-border)',
                          color: effectType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34,1.2,0.64,1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`form-${t.id}`} label={t.label} description={getFormEffectDescription(t.id) ?? 'Form effect'} showPreview={false} />
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Shape — same grid as Effect, heading with Calligraph */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Shape
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'var(--color-surface-rest)', border: '1px solid var(--color-accent-border)' }}>
                  <CalligraphAnimatedBounds as="span" wrapperAs="span" animation="snappy" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    {shapeTypes.find((s) => s.id === shapeType)?.label ?? shapeType}
                  </CalligraphAnimatedBounds>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-4 gap-[4px]">
                {shapeTypes.map((s) => (
                  <button key={s.id} onClick={() => setShapeType(s.id)}
                    className="px-[4px] py-[6px] rounded-squircle-sm transition-all text-center truncate"
                    style={{
                      backgroundColor: shapeType === s.id ? 'var(--color-selected-bg)' : 'var(--color-surface-rest)',
                      border: shapeType === s.id ? '1px solid var(--color-accent-border)' : '1px solid var(--color-border)',
                      color: shapeType === s.id ? COLORS.accent : COLORS.text,
                      fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.3s cubic-bezier(0.34,1.2,0.64,1)',
                    }}>{s.label}</button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Canvas — second block, like Nova/Thread */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Canvas</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <p className="tabular-nums" style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{canvasDims.w}×{canvasDims.h}px</p>
              <div className="grid grid-cols-4 gap-[4px]">
                {FORMAT_ICONS.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setCanvasFormat(id)}
                    className="flex flex-col items-center gap-[4px] py-[8px] rounded-squircle-md transition-all"
                    style={{
                      backgroundColor: canvasFormat === id ? 'var(--color-selected-bg)' : 'var(--color-surface-rest)',
                      border: canvasFormat === id ? '1px solid var(--color-accent-border)' : '1px solid var(--color-border)',
                      color: canvasFormat === id ? COLORS.accent : COLORS.text,
                      fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.3s cubic-bezier(0.34,1.2,0.64,1)',
                    }}><Icon className="w-[16px] h-[16px]" /><span>{label}</span></button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Color + Easing: one grid, aligned labels and controls */}
          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Color</span>
            <div className="min-w-0">
              <SiteColorPicker label="Color" value={strokeColor} onChange={setStrokeColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Background</span>
            <div className="min-w-0">
              <SiteColorPicker label="Background" value={bgColor} onChange={setBgColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Easing</span>
            <div className="flex items-center min-w-0 rounded-squircle-sm" style={{ backgroundColor: 'var(--color-surface-rest)', border: '1px solid var(--color-border)' }}>
              <button type="button" aria-label="Previous easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i - 1 + EASING_LABELS.length) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-l-[inherit] transition-colors hover:bg-white/10" style={{ color: COLORS.textMuted }}><ChevronLeft className="w-[14px] h-[14px]" /></button>
              <span className="flex-1 px-[8px] py-[6px] text-center truncate" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.text }}>{EASING_LABELS.find(e => e.id === easingPreset)?.label ?? easingPreset}</span>
              <button type="button" aria-label="Next easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i + 1) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-r-[inherit] transition-colors hover:bg-white/10" style={{ color: COLORS.textMuted }}><ChevronRight className="w-[14px] h-[14px]" /></button>
            </div>
          </div>

          {/* Palette: same grid as Color/Easing — label on the left, control on the right */}
          <div className="pt-[12px]">
            <p style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600, marginBottom: '10px' }}>Palette</p>
            <div className="grid grid-cols-[4.25rem_1fr] gap-x-[12px] gap-y-[10px]">
              <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Hue spread</span>
              <div className="min-w-0">
                <CustomSlider label="hue spread" value={hueSpread} onValueChange={setHueSpread} min={0} max={1} step={0.05} hideLabel />
              </div>
              <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Color mode</span>
              <div className="grid grid-cols-2 gap-[6px] min-w-0">
                {(['gradient', 'noise', 'sequence', 'xor', 'cycle', 'fade', 'pulse', 'phase'] as const).map((m) => (
                  <button key={m} onClick={() => setColorMode(m)} className="py-[6px] rounded-squircle-sm transition-all capitalize"
                    style={{
                      backgroundColor: colorMode === m ? 'var(--color-selected-bg)' : 'var(--color-surface-rest)',
                      border: colorMode === m ? '1px solid var(--color-accent-border)' : '1px solid var(--color-border)',
                      color: colorMode === m ? COLORS.accent : COLORS.text,
                      fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.2s ease',
                    }}>{m.charAt(0).toUpperCase() + m.slice(1)}</button>
                ))}
              </div>
              {colorMode === 'noise' && (
                <>
                  <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Noise</span>
                  <div className="min-w-0">
                    <CustomSlider label="noise" value={noiseAmount} onValueChange={setNoiseAmount} min={0.1} max={0.8} step={0.05} hideLabel />
                  </div>
                </>
              )}
              <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Draw</span>
              <div className="flex gap-[6px] min-w-0">
                {(['fill', 'stroke'] as const).map((m) => (
                  <button key={m} onClick={() => setDrawMode(m)} className="flex-1 py-[6px] rounded-squircle-sm transition-all capitalize"
                    style={{
                      backgroundColor: drawMode === m ? 'var(--color-selected-bg)' : 'var(--color-surface-rest)',
                      border: drawMode === m ? '1px solid var(--color-accent-border)' : '1px solid var(--color-border)',
                      color: drawMode === m ? COLORS.accent : COLORS.text,
                      fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.2s ease',
                    }}>{m}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Settings */}
          <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div key={effectType} layout initial={{ opacity: 0.72, scale: 0.995 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }} className="space-y-[12px]">
                <CustomSlider label="copies" value={copies} onValueChange={setCopies} min={2} max={200} step={1} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={-3} max={3} step={0.1} />
                <CustomSlider label="size" value={size} onValueChange={setSize} min={0.2} max={1.8} step={0.05} />
                <CustomSlider label="sequence" value={sequence} onValueChange={setSequence} min={-1} max={1} step={0.05} />
                <CustomSlider label="trans x" value={transX} onValueChange={setTransX} min={-1} max={1} step={0.05} />
                <CustomSlider label="trans y" value={transY} onValueChange={setTransY} min={-1} max={1} step={0.05} />
                <CustomSlider label="rotation" value={globalRot} onValueChange={setGlobalRot} min={0} max={360} step={1} />
                <CustomSlider label="stroke" value={strokeW} onValueChange={setStrokeW} min={0.5} max={12} step={0.5} />
                <CustomSlider label="opacity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />

                {['cascade', 'terrace', 'buttress'].includes(effectType) && (<>
                  <CustomSlider label="bands" value={cascadeBands} onValueChange={setCascadeBands} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="speed" value={cascadeSpeed} onValueChange={setCascadeSpeed} min={0.2} max={0.8} step={0.05} />
                  <CustomSlider label="offset" value={cascadeOffset} onValueChange={setCascadeOffset} min={0.1} max={0.6} step={0.05} />
                </>)}
                {effectType === 'bloom' && (<>
                  <CustomSlider label="rays" value={bloomRays} onValueChange={setBloomRays} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="sectors" value={bloomSectors} onValueChange={setBloomSectors} min={0} max={8} step={1} />
                  <CustomSlider label="breath" value={bloomBreath} onValueChange={setBloomBreath} min={0} max={0.8} step={0.05} />
                  <CustomSlider label="speed" value={bloomSpeed} onValueChange={setBloomSpeed} min={0} max={0.8} step={0.05} />
                </>)}
                {['fold', 'hinge', 'aperture'].includes(effectType) && (<>
                  <CustomSlider label="angle" value={foldAngle} onValueChange={setFoldAngle} min={0.1} max={2} step={0.05} />
                  <CustomSlider label="span" value={foldSpan} onValueChange={setFoldSpan} min={0} max={1} step={0.05} />
                  <CustomSlider label="depth" value={foldDepth} onValueChange={setFoldDepth} min={0} max={0.8} step={0.05} />
                </>)}
                {effectType === 'drift' && (<>
                  <CustomSlider label="bands" value={driftBands} onValueChange={setDriftBands} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="speed" value={driftSpeed} onValueChange={setDriftSpeed} min={0.2} max={0.95} step={0.05} />
                  <CustomSlider label="spread" value={driftSpread} onValueChange={setDriftSpread} min={0.2} max={0.9} step={0.05} />
                </>)}
                {['band', 'fan', 'keystone'].includes(effectType) && (<>
                  <CustomSlider label="wave" value={bandWave} onValueChange={setBandWave} min={0.3} max={2.5} step={0.1} />
                  <CustomSlider label="span" value={bandSpan} onValueChange={setBandSpan} min={0.2} max={1} step={0.05} />
                  <CustomSlider label="speed" value={bandSpeed} onValueChange={setBandSpeed} min={0} max={0.8} step={0.05} />
                </>)}
                {effectType === 'spiral' && (<>
                  <CustomSlider label="tight" value={spiralTight} onValueChange={setSpiralTight} min={0.2} max={1} step={0.05} />
                  <CustomSlider label="spin" value={spiralSpin} onValueChange={setSpiralSpin} min={0} max={0.8} step={0.05} />
                </>)}
                {effectType === 'breathe' && (<>
                  <CustomSlider label="amplitude" value={pulseAmp} onValueChange={setPulseAmp} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="frequency" value={pulseFreq} onValueChange={setPulseFreq} min={0.5} max={2.5} step={0.1} />
                </>)}
                {effectType === 'plait' && (<>
                  <CustomSlider label="bands" value={plaitBands} onValueChange={setPlaitBands} min={0.2} max={1} step={0.05} />
                  <CustomSlider label="wave" value={plaitWave} onValueChange={setPlaitWave} min={0.1} max={0.9} step={0.05} />
                  <CustomSlider label="amp" value={plaitAmp} onValueChange={setPlaitAmp} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="over" value={plaitOver} onValueChange={setPlaitOver} min={0.6} max={1.2} step={0.03} />
                  <CustomSlider label="under" value={plaitUnder} onValueChange={setPlaitUnder} min={0.35} max={0.9} step={0.03} />
                </>)}
                {effectType === 'fringe' && (<>
                  <CustomSlider label="rings" value={fringeRings} onValueChange={setFringeRings} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="freq" value={fringeFreq} onValueChange={setFringeFreq} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="spread" value={fringeSpread} onValueChange={setFringeSpread} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="speed" value={fringeSpeed} onValueChange={setFringeSpeed} min={0.2} max={0.9} step={0.05} />
                  <CustomSlider label="depth" value={fringeDepth} onValueChange={setFringeDepth} min={0.2} max={0.9} step={0.05} />
                </>)}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          {/* Presets */}
          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'var(--accent-ghost-bg)', border: '1px solid var(--accent-soft-border)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between px-[24px] py-[10px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Presets</span>
                  <span className="tabular-nums px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--color-selected-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{presets.length}</span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] px-[24px] pb-[16px]">
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="name..." aria-label="Preset name" className="flex-1 px-[8px] py-[5px] rounded-squircle-sm outline-none text-[13px]"
                      style={{ backgroundColor: 'var(--color-surface-hover)', border: '1px solid var(--color-border)', color: COLORS.text, fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }} />
                    <button type="button" aria-label="Save preset" onClick={savePreset} className="px-[10px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--color-selected-bg)', border: '1px solid var(--color-accent-border)', color: COLORS.accent }}><Save className="w-[12px] h-[12px]" aria-hidden /></button>
                    <button type="button" aria-label="Cancel" onClick={() => setShowPresetInput(false)} className="px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--color-surface-rest)', border: '1px solid var(--color-border)', color: COLORS.textMuted }}><X className="w-[12px] h-[12px]" aria-hidden /></button>
                  </div>
                ) : (
                  <button onClick={() => setShowPresetInput(true)} className="w-full px-[10px] py-[6px] rounded-squircle-sm transition-all flex items-center justify-center gap-[6px]"
                    style={{ backgroundColor: 'var(--color-selected-bg)', border: '1px solid var(--color-accent-border)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                    <Save className="w-[12px] h-[12px]" /> Save current
                  </button>
                )}
                {presets.length > 0 ? (
                  <div className="space-y-[6px]">
                    {presets.map((p, i) => (
                      <div key={i} className="flex items-center gap-[6px] px-[8px] py-[5px] rounded-squircle-sm"
                        style={{ backgroundColor: 'var(--color-surface-rest)', border: '1px solid var(--color-border)' }}>
                        <span className="flex-1 truncate" style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.text, fontFeatureSettings: FONT_FEATURES }}>{p.name}</span>
                        <span className="px-[4px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--color-selected-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>{p.effectType || p.type}</span>
                        <button type="button" aria-label={`Load preset ${p.name}`} onClick={() => loadPreset(p)} style={{ color: COLORS.accent }}><FolderOpen className="w-[12px] h-[12px]" aria-hidden /></button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(i)} style={{ color: 'var(--color-text-muted)' }}><Trash2 className="w-[12px] h-[12px]" aria-hidden /></button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-[8px] py-[7px] rounded-squircle-md" style={{ backgroundColor: 'var(--color-surface-rest)', border: '1px dashed var(--color-border)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                    No presets yet. Save your current settings here.
                  </div>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </motion.div>

      {/* Export bar */}
      <motion.div
        initial={{ x: panelOpen ? 0 : 380, opacity: 0, y: 10, scale: 0.95 }}
        animate={{ x: panelOpen ? 0 : 380, opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="bottom"
        className="absolute right-[14px] bottom-[14px] w-[350px] rounded-squircle-lg shadow-xl overflow-hidden z-20 backdrop-blur-[20px]"
        style={{ backgroundColor: 'var(--panel-shell-strong-bg)', backdropFilter: 'var(--surface-elevated-filter)', WebkitBackdropFilter: 'var(--surface-elevated-filter)', border: '1px solid var(--surface-border-strong)', boxShadow: 'var(--shadow-floating)' }}>
        <div className="p-[10px] flex items-center gap-[6px]">
          <button onClick={() => exportCanvas()} disabled={exportingVideo} className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
            style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: COLORS.accent, fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: exportingVideo ? 'wait' : 'pointer', height: '28px', opacity: exportingVideo ? 0.7 : 1 }}>
            <Download className="w-[14px] h-[14px]" /> {exportingVideo ? `Recording ${Math.max(1, exportProgress.progress)}%` : 'Export'}
          </button>
          <div className="flex gap-[2px]">
            {(['png', 'jpg', 'mp4'] as const).map((format) => (
              <button key={format} onClick={() => setExportFormat(format)} className="px-[12px] py-[6px] rounded-squircle-md transition-all uppercase flex items-center justify-center"
                style={{
                  backgroundColor: exportFormat === format ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                  border: exportFormat === format ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                  color: exportFormat === format ? COLORS.accent : COLORS.text,
                  fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px',
                }}>{format}</button>
            ))}
          </div>
        </div>
      </motion.div>

      {!panelOpen && (
        <motion.button type="button" aria-label="Show settings panel" title="Show settings panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg z-20"
          style={{ backgroundColor: COLORS.bg }}>
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
