import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calligraph } from 'calligraph';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { X, Upload, Download, PanelRightClose, PanelRightOpen, Expand, ChevronDown, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, Save, FolderOpen, Trash2, ImageOff, Columns2, Copy, Crop } from 'lucide-react';
import { toast } from 'sonner';
import rasterDemoImage from '../../assets/e1f9e603598fa5ad1f54d703528af62a778c41ac.png';
import { useStoredPresets } from '../lib/preset-storage';
import { compositeEffectImageData, DEFAULT_EFFECT_COMPOSITE_SETTINGS, EFFECT_BLEND_MODE_OPTIONS, type EffectBlendMode, type EffectMaskMode } from '../lib/effect-composite';
import { COLOR_EFFECTS, getColorEffectDescription, type ColorEffect } from '../lib/effect-catalog';
import { getAdaptivePreviewSize, getInteractiveCanvasDpr, getProgressivePreviewSize, getRenderProfile } from '../lib/render-profile';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { FrameCropOverlay } from './ui/FrameCropOverlay';
import { CanvasControlOverlay } from './ui/CanvasControlOverlay';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { RasterExamplesTray } from './ui/RasterExamplesTray';
import { DEFAULT_FRAME_CROP_SETTINGS, drawFrameCropToCanvas, normalizeFrameCropSettings, type FrameCropSettings } from '../lib/frame-crop';
import { clampSeedToFourDigits, normalizeColorPresetType } from '../lib/preset-normalization';
import { useEffectGridKeyboardNavigation } from '../lib/effect-grid-keyboard';
import { buildSharedPresetUrl, downloadPresetPayload } from '../lib/preset-share';
import { useRasterHistory } from '../lib/use-raster-history';
import { useRasterTaskStatus } from '../lib/use-raster-task-status';
import { RasterTaskStatus } from './ui/RasterTaskStatus';
import { RasterResolutionNotice } from './ui/RasterResolutionNotice';
import { canvasToUrlWithFallback, clearManagedObjectUrl, replaceManagedObjectUrl, revokeObjectUrl } from '../lib/object-url';

interface ColorToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'blur' | 'color' | 'warp') => void;
  onTogglePreviewOnly?: () => void;
  initialColorType?: ColorType;
  onInitialEffectApplied?: () => void;
  initialSharedPresetData?: Record<string, unknown> | null;
  onInitialSharedPresetApplied?: () => void;
  initialSessionRestoreData?: Record<string, unknown> | null;
  onInitialSessionRestoreApplied?: () => void;
  onSessionSnapshotChange?: (snapshot: Record<string, unknown>) => void;
}

type LegacyColorType =
  | 'voronoi' | 'liquidChroma' | 'fluidMorph' | 'pixelStretch' | 'chromaticWarp'
  | 'dataGlitch' | 'hueVortex' | 'refraction' | 'spectralEtch' | 'petrochrome' | 'diffraction'
  | 'xenonBleed' | 'enamelMelt' | 'topoWire' | 'quantumTiles' | 'velvetNoir'
  | 'risoheat' | 'anodic' | 'cyanotype' | 'infrared' | 'velvia' | 'monolith'
  | 'laplace' | 'moire' | 'reaction' | 'harmonic'
  | 'spectrine' | 'acidwash' | 'vapor' | 'ember' | 'prismata' | 'silkscreen';
type ColorType = ColorEffect | LegacyColorType;

type AdvancedColorType =
  | 'duotone' | 'splitToning' | 'filmLut' | 'bleachBypass' | 'crossProcess'
  | 'laplace' | 'moire' | 'reaction' | 'harmonic'
  | 'nebula' | 'mirage' | 'oxide' | 'plasma' | 'opal' | 'mercury'
  | 'phaseportrait'
  | 'cinema' | 'lumen' | 'toxic' | 'saffron' | 'haze' | 'splitgrade' | 'relight' | 'datamosh'
  | 'glyphic' | 'quantum' | 'ultravox'
  | 'isophote' | 'eigenmap';

type AdvancedParamKey =
  | 'xIntensity' | 'xPhase' | 'xScale' | 'xDetail' | 'xWarp' | 'xContrast'
  | 'xSplit' | 'xGrain' | 'xHue' | 'xGlow' | 'xThreshold' | 'xPosterize' | 'xBlend';

type AdvancedControlConfig = {
  key: AdvancedParamKey;
  label: string;
  min?: number;
  max?: number;
  step?: number;
};

type FilmLutPresetId =
  | 'kodak2383'
  | 'fuji400h'
  | 'portra400'
  | 'kodachrome64'
  | 'bleachedPrint'
  | 'risoPrint'
  | 'sepia'
  | 'custom';
type FilmLutInputTransform = 'srgb' | 'linear' | 'log';
type ParsedCubeLut = {
  size: number;
  data: Float32Array;
  name: string;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
};

const FILM_LUT_PRESETS: ReadonlyArray<{ id: Exclude<FilmLutPresetId, 'custom'>; label: string; description: string }> = [
  { id: 'kodak2383', label: 'Kodak 2383', description: 'Warm highlights, teal shadows, print-style contrast.' },
  { id: 'fuji400h', label: 'Fuji 400H', description: 'Cool greens, soft contrast, airy skin tones.' },
  { id: 'portra400', label: 'Portra 400', description: 'Soft portrait palette, warm mids, restrained blues.' },
  { id: 'kodachrome64', label: 'Kodachrome 64', description: 'Dense reds, luminous yellows, higher chrome contrast.' },
  { id: 'bleachedPrint', label: 'Bleached Print', description: 'Silvered highlights, cooler shadows, crushed chroma.' },
  { id: 'risoPrint', label: 'Riso Print', description: 'Ink-like print separation with posterized tonal structure.' },
  { id: 'sepia', label: 'Sepia', description: 'Classic monochrome sepia with lifted highlights.' },
];

const DUOTONE_DEFAULT_SHADOW = '#1B3D73';
const DUOTONE_DEFAULT_HIGHLIGHT = '#F6D86A';

const normalizeHexColor = (value: string, fallback: string): string => {
  const trimmed = value.trim().toLowerCase();
  const match = /^#([0-9a-f]{6})$/.exec(trimmed);
  return match ? `#${match[1]}` : fallback;
};

const toLowercaseSliderLabel = (label: string): string => {
  if (!label) return label;
  return label
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

const hexToRgb01 = (value: string): [number, number, number] => {
  const normalized = normalizeHexColor(value, '#000000');
  const hex = normalized.slice(1);
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return [r, g, b];
};

const parseCubeLut = (content: string, name: string): ParsedCubeLut => {
  const lines = content.split(/\r?\n/);
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const upper = line.toUpperCase();
    if (upper.startsWith('TITLE')) continue;
    if (upper.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every((item) => Number.isFinite(item))) {
        domainMin = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every((item) => Number.isFinite(item))) {
        domainMax = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      const parsed = Number(parts[1]);
      if (!Number.isFinite(parsed) || parsed < 2 || parsed > 128) {
        throw new Error('Unsupported LUT_3D_SIZE. Expected 2..128.');
      }
      size = Math.floor(parsed);
      continue;
    }
    const numbers = line.split(/\s+/).map(Number);
    if (numbers.length !== 3 || numbers.some((item) => !Number.isFinite(item))) continue;
    values.push(numbers[0], numbers[1], numbers[2]);
  }
  if (!size) {
    throw new Error('LUT_3D_SIZE was not found.');
  }
  const expected = size * size * size * 3;
  if (values.length !== expected) {
    throw new Error(`Invalid LUT data length. Expected ${expected / 3} rows, got ${Math.floor(values.length / 3)}.`);
  }
  return { size, data: Float32Array.from(values), name, domainMin, domainMax };
};

const clamp01Unit = (value: number) => Math.max(0, Math.min(1, value));
const srgbToLinearUnit = (value: number) => {
  const v = clamp01Unit(value);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const linearToSrgbUnit = (value: number) => {
  const v = Math.max(0, value);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
};
const linearToLogLikeUnit = (value: number) => {
  const v = Math.max(0, value);
  return clamp01Unit(Math.log2(1 + v * 15) / Math.log2(16));
};
const logLikeToLinearUnit = (value: number) => {
  const v = clamp01Unit(value);
  return (Math.pow(16, v) - 1) / 15;
};

const sampleCubeLut = (lut: ParsedCubeLut, r: number, g: number, b: number): [number, number, number] => {
  const size = lut.size;
  const data = lut.data;
  const maxIndex = size - 1;
  const mapInput = (value: number, minValue: number, maxValue: number) => {
    const span = Math.max(1e-5, maxValue - minValue);
    return Math.max(0, Math.min(1, (value - minValue) / span));
  };
  const rx = Math.max(0, Math.min(maxIndex, mapInput(r, lut.domainMin[0], lut.domainMax[0]) * maxIndex));
  const gx = Math.max(0, Math.min(maxIndex, mapInput(g, lut.domainMin[1], lut.domainMax[1]) * maxIndex));
  const bx = Math.max(0, Math.min(maxIndex, mapInput(b, lut.domainMin[2], lut.domainMax[2]) * maxIndex));
  const r0 = Math.floor(rx);
  const g0 = Math.floor(gx);
  const b0 = Math.floor(bx);
  const r1 = Math.min(maxIndex, r0 + 1);
  const g1 = Math.min(maxIndex, g0 + 1);
  const b1 = Math.min(maxIndex, b0 + 1);
  const tr = rx - r0;
  const tg = gx - g0;
  const tb = bx - b0;
  // Standard .cube ordering is red-fastest, then green, then blue.
  const index = (ri: number, gi: number, bi: number) => ((bi * size + gi) * size + ri) * 3;
  const samplePoint = (ri: number, gi: number, bi: number): [number, number, number] => {
    const base = index(ri, gi, bi);
    return [data[base], data[base + 1], data[base + 2]];
  };
  const tetra = (
    base: [number, number, number],
    a: [number, number, number],
    wa: number,
    b0: [number, number, number],
    wb: number,
    c: [number, number, number],
    wc: number,
  ): [number, number, number] => ([
    base[0] + (a[0] - base[0]) * wa + (b0[0] - a[0]) * wb + (c[0] - b0[0]) * wc,
    base[1] + (a[1] - base[1]) * wa + (b0[1] - a[1]) * wb + (c[1] - b0[1]) * wc,
    base[2] + (a[2] - base[2]) * wa + (b0[2] - a[2]) * wb + (c[2] - b0[2]) * wc,
  ]);

  const c000 = samplePoint(r0, g0, b0);
  const c100 = samplePoint(r1, g0, b0);
  const c010 = samplePoint(r0, g1, b0);
  const c110 = samplePoint(r1, g1, b0);
  const c001 = samplePoint(r0, g0, b1);
  const c101 = samplePoint(r1, g0, b1);
  const c011 = samplePoint(r0, g1, b1);
  const c111 = samplePoint(r1, g1, b1);

  // Tetrahedral interpolation gives more stable color transitions for real .cube LUTs.
  if (tr >= tg) {
    if (tg >= tb) {
      return tetra(c000, c100, tr, c110, tg, c111, tb);
    }
    if (tr >= tb) {
      return tetra(c000, c100, tr, c101, tb, c111, tg);
    }
    return tetra(c000, c001, tb, c101, tr, c111, tg);
  }
  if (tb >= tg) {
    return tetra(c000, c001, tb, c011, tg, c111, tr);
  }
  if (tb >= tr) {
    return tetra(c000, c010, tg, c011, tb, c111, tr);
  }
  return tetra(c000, c010, tg, c110, tr, c111, tb);
};

const CUSTOM_FILM_LUT_CONTROL_KEYS = new Set<AdvancedParamKey>(['xIntensity', 'xBlend']);

const ADVANCED_COLOR_IDS: AdvancedColorType[] = [
  'duotone', 'splitToning', 'filmLut', 'bleachBypass', 'crossProcess',
  'laplace', 'moire', 'reaction', 'harmonic',
  'nebula', 'mirage', 'oxide', 'plasma', 'opal', 'mercury',
  'phaseportrait',
  'cinema', 'lumen', 'toxic', 'saffron', 'haze',
  'splitgrade', 'relight', 'datamosh',
  'glyphic', 'quantum', 'ultravox',
  'isophote', 'eigenmap'
];

const COLOR_COMPOSITE_SEED_ENABLED_TYPES = new Set<ColorType>([
  'nebula',
  'mirage',
  'oxide',
  'plasma',
  'opal',
  'mercury',
  'phaseportrait',
  'glitch',
  'aurora',
  'hologram',
  'guilloche',
  'pixelSort',
  'risoMatrix',
  'datamosh',
  'glyphic',
  'quantum',
  'ultravox',
  'isophote',
  'eigenmap',
]);

const HEAVY_COLOR_PREVIEW_TYPES = new Set<ColorType>([
  'filmLut',
  'duotone',
  'splitToning',
  'bleachBypass',
  'crossProcess',
  'pixelSort',
  'voronoi',
  'liquidChroma',
  'fluidMorph',
  'hologram',
  'pixelStretch',
  'dataGlitch',
  'refraction',
  'risoMatrix',
  'spectralEtch',
  'petrochrome',
  'diffraction',
  'xenonBleed',
  'enamelMelt',
  'topoWire',
  'quantumTiles',
  'velvetNoir',
  'laplace',
  'moire',
  'reaction',
  'harmonic',
  'nebula',
  'mirage',
  'oxide',
  'plasma',
  'opal',
  'mercury',
  'phaseportrait',
  'cinema',
  'lumen',
  'toxic',
  'saffron',
  'haze',
  'splitgrade',
  'relight',
  'datamosh',
  'glyphic',
  'quantum',
  'ultravox',
  'isophote',
  'eigenmap',
]);

const COLOR_POST_HIDDEN_TYPES = new Set<ColorType>([
  'duotone',
  'splitToning',
  'filmLut',
  'bleachBypass',
  'crossProcess',
  'cinema',
  'lumen',
  'toxic',
  'saffron',
  'haze',
  'splitgrade',
  'relight',
]);

const ADVANCED_CONTROL_PRESETS: Record<AdvancedColorType, AdvancedControlConfig[]> = {
  duotone: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xSplit', label: 'Pivot' },
    { key: 'xScale', label: 'Contrast curve' },
    { key: 'xWarp', label: 'Shadow hue' },
    { key: 'xGlow', label: 'Highlight hue' },
    { key: 'xHue', label: 'Global hue', min: -180, max: 180, step: 1 },
    { key: 'xContrast', label: 'Tone contrast' },
    { key: 'xDetail', label: 'Mid rolloff' },
    { key: 'xGrain', label: 'Paper grain' },
    { key: 'xBlend', label: 'Base blend' }
  ],
  splitToning: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xSplit', label: 'Pivot' },
    { key: 'xScale', label: 'Softness' },
    { key: 'xWarp', label: 'Shadow tint' },
    { key: 'xGlow', label: 'Highlight tint' },
    { key: 'xHue', label: 'Hue drift', min: -180, max: 180, step: 1 },
    { key: 'xContrast', label: 'Tone contrast' },
    { key: 'xDetail', label: 'Mid protection' },
    { key: 'xGrain', label: 'Film grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  filmLut: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Curve pressure' },
    { key: 'xPhase', label: 'Stock drift' },
    { key: 'xSplit', label: 'Cross split' },
    { key: 'xContrast', label: 'Print contrast' },
    { key: 'xWarp', label: 'Halation tint' },
    { key: 'xGlow', label: 'Highlight bloom' },
    { key: 'xGrain', label: 'Film grain' },
    { key: 'xBlend', label: 'Base blend' }
  ],
  bleachBypass: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xSplit', label: 'Edge position' },
    { key: 'xPhase', label: 'Angle' },
    { key: 'xScale', label: 'Softness' },
    { key: 'xGlow', label: 'Spread' },
    { key: 'xHue', label: 'Color shift', min: -180, max: 180, step: 1 },
    { key: 'xContrast', label: 'Exposure' },
    { key: 'xDetail', label: 'Falloff' },
    { key: 'xWarp', label: 'Secondary leak' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  crossProcess: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Dot size' },
    { key: 'xPhase', label: 'Angle' },
    { key: 'xSplit', label: 'Channel split' },
    { key: 'xWarp', label: 'Dot shape' },
    { key: 'xContrast', label: 'Ink density' },
    { key: 'xDetail', label: 'Edge softness' },
    { key: 'xPosterize', label: 'Tone steps', min: 2, max: 14, step: 1 },
    { key: 'xHue', label: 'Ink hue', min: -180, max: 180, step: 1 },
    { key: 'xBlend', label: 'Source blend' }
  ],
  laplace: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Neighborhood' },
    { key: 'xDetail', label: 'Laplacian gain' },
    { key: 'xPhase', label: 'Contour phase' },
    { key: 'xWarp', label: 'Anisotropy' },
    { key: 'xContrast', label: 'Edge contrast' },
    { key: 'xSplit', label: 'Bipolar split' },
    { key: 'xHue', label: 'Hue offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Rim lift' },
    { key: 'xThreshold', label: 'Edge gate' },
    { key: 'xGrain', label: 'Texture grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  moire: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Frequency' },
    { key: 'xPhase', label: 'Phase drift' },
    { key: 'xWarp', label: 'Rotation skew' },
    { key: 'xDetail', label: 'Interference detail' },
    { key: 'xContrast', label: 'Band contrast' },
    { key: 'xSplit', label: 'Chroma split' },
    { key: 'xHue', label: 'Palette offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Band glow' },
    { key: 'xPosterize', label: 'Steps', min: 2, max: 14, step: 1 },
    { key: 'xGrain', label: 'Carrier grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  reaction: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Cell size' },
    { key: 'xPhase', label: 'Feed phase' },
    { key: 'xWarp', label: 'Feed rate' },
    { key: 'xDetail', label: 'Kill rate' },
    { key: 'xContrast', label: 'Pattern contrast' },
    { key: 'xSplit', label: 'Pigment split' },
    { key: 'xHue', label: 'Hue offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Activator glow' },
    { key: 'xThreshold', label: 'Activation gate' },
    { key: 'xGrain', label: 'Substrate grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  harmonic: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Frequency' },
    { key: 'xPhase', label: 'Phase' },
    { key: 'xWarp', label: 'Mode coupling' },
    { key: 'xDetail', label: 'Overtones' },
    { key: 'xContrast', label: 'Energy contrast' },
    { key: 'xSplit', label: 'Spectrum span' },
    { key: 'xHue', label: 'Hue bias', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Resonance glow' },
    { key: 'xThreshold', label: 'Gate' },
    { key: 'xGrain', label: 'Film grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  phaseportrait: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Field scale' },
    { key: 'xPhase', label: 'Time phase' },
    { key: 'xWarp', label: 'Flow coupling' },
    { key: 'xDetail', label: 'Trajectory detail' },
    { key: 'xContrast', label: 'Field contrast' },
    { key: 'xSplit', label: 'Spectrum split' },
    { key: 'xHue', label: 'Hue offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Orbit glow' },
    { key: 'xThreshold', label: 'Attractor gate' },
    { key: 'xGrain', label: 'Phase grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  nebula: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Manifold scale' },
    { key: 'xPhase', label: 'Flow phase' },
    { key: 'xWarp', label: 'Coupling' },
    { key: 'xDetail', label: 'Trajectory detail' },
    { key: 'xContrast', label: 'Field contrast' },
    { key: 'xSplit', label: 'Channel split' },
    { key: 'xGrain', label: 'Micro grain' },
    { key: 'xHue', label: 'Hue orbit', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Filament glow' },
    { key: 'xThreshold', label: 'Activation gate' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  mirage: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Wave scale' },
    { key: 'xPhase', label: 'Heat phase' },
    { key: 'xWarp', label: 'Refraction' },
    { key: 'xDetail', label: 'Line detail' },
    { key: 'xContrast', label: 'Air contrast' },
    { key: 'xSplit', label: 'Channel drift' },
    { key: 'xGrain', label: 'Sensor grit' },
    { key: 'xHue', label: 'Grade shift', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Sun bloom' },
    { key: 'xThreshold', label: 'Horizon gate' },
    { key: 'xBlend', label: 'Base preserve' }
  ],
  oxide: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Patch scale' },
    { key: 'xPhase', label: 'Oxide phase' },
    { key: 'xWarp', label: 'Streak warp' },
    { key: 'xDetail', label: 'Pitting detail' },
    { key: 'xContrast', label: 'Patina contrast' },
    { key: 'xSplit', label: 'Dual pigment' },
    { key: 'xGrain', label: 'Rust grain' },
    { key: 'xHue', label: 'Alloy bias', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Specular lift' },
    { key: 'xThreshold', label: 'Corrosion gate' },
    { key: 'xBlend', label: 'Metal preserve' }
  ],
  plasma: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Field scale' },
    { key: 'xPhase', label: 'Arc phase' },
    { key: 'xWarp', label: 'Current warp' },
    { key: 'xDetail', label: 'Edge charge' },
    { key: 'xContrast', label: 'Arc contrast' },
    { key: 'xSplit', label: 'Ion split' },
    { key: 'xGrain', label: 'Spark grain' },
    { key: 'xHue', label: 'Voltage hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Electric glow' },
    { key: 'xThreshold', label: 'Spark gate' },
    { key: 'xBlend', label: 'Energy blend' }
  ],
  opal: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Facet scale' },
    { key: 'xPhase', label: 'Iridescence phase' },
    { key: 'xWarp', label: 'Shell warp' },
    { key: 'xDetail', label: 'Interference' },
    { key: 'xContrast', label: 'Pearl contrast' },
    { key: 'xSplit', label: 'Spectral split' },
    { key: 'xGrain', label: 'Micro grain' },
    { key: 'xHue', label: 'Stone hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Pearl glow' },
    { key: 'xThreshold', label: 'Facet gate' },
    { key: 'xBlend', label: 'Opal mix' }
  ],
  mercury: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Flow scale' },
    { key: 'xPhase', label: 'Ripple phase' },
    { key: 'xWarp', label: 'Flow strength' },
    { key: 'xDetail', label: 'Spec detail' },
    { key: 'xContrast', label: 'Metal contrast' },
    { key: 'xSplit', label: 'Mirror split' },
    { key: 'xGrain', label: 'Oxide grain' },
    { key: 'xHue', label: 'Tint offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Specular glow' },
    { key: 'xThreshold', label: 'Highlight gate' },
    { key: 'xBlend', label: 'Reflect mix' }
  ],
  cinema: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Vector density' },
    { key: 'xPhase', label: 'Vector phase' },
    { key: 'xWarp', label: 'Direction warp' },
    { key: 'xDetail', label: 'Line detail' },
    { key: 'xContrast', label: 'Line contrast' },
    { key: 'xSplit', label: 'Tone split' },
    { key: 'xGrain', label: 'Texture grain' },
    { key: 'xHue', label: 'Vector hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Edge glow' },
    { key: 'xThreshold', label: 'Band gate' },
    { key: 'xBlend', label: 'Base blend' }
  ],
  lumen: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Night scale' },
    { key: 'xPhase', label: 'Pulse phase' },
    { key: 'xWarp', label: 'Pulse warp' },
    { key: 'xDetail', label: 'Pulse detail' },
    { key: 'xContrast', label: 'Pulse contrast' },
    { key: 'xSplit', label: 'Dual glow' },
    { key: 'xGrain', label: 'Sensor grain' },
    { key: 'xHue', label: 'Neon hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Bloom' },
    { key: 'xThreshold', label: 'Dark gate' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  toxic: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Vein scale' },
    { key: 'xPhase', label: 'Marble phase' },
    { key: 'xWarp', label: 'Crack warp' },
    { key: 'xDetail', label: 'Fracture detail' },
    { key: 'xContrast', label: 'Depth contrast' },
    { key: 'xSplit', label: 'Warm/cool split' },
    { key: 'xGrain', label: 'Mineral grain' },
    { key: 'xHue', label: 'Pigment hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Glaze sheen' },
    { key: 'xThreshold', label: 'Crack gate' },
    { key: 'xBlend', label: 'Base blend' }
  ],
  saffron: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Weave scale' },
    { key: 'xPhase', label: 'Weave phase' },
    { key: 'xWarp', label: 'Loom skew' },
    { key: 'xDetail', label: 'Thread detail' },
    { key: 'xContrast', label: 'Fiber contrast' },
    { key: 'xSplit', label: 'Dyed split' },
    { key: 'xGrain', label: 'Fabric grain' },
    { key: 'xHue', label: 'Dye hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Satin sheen' },
    { key: 'xThreshold', label: 'Crossing gate' },
    { key: 'xBlend', label: 'Fabric blend' }
  ],
  haze: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Depth scale' },
    { key: 'xPhase', label: 'Drift phase' },
    { key: 'xWarp', label: 'Layer warp' },
    { key: 'xDetail', label: 'Layer detail' },
    { key: 'xContrast', label: 'Aerial contrast' },
    { key: 'xSplit', label: 'Depth split' },
    { key: 'xGrain', label: 'Mist grain' },
    { key: 'xHue', label: 'Sky hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Light scatter' },
    { key: 'xThreshold', label: 'Depth gate' },
    { key: 'xBlend', label: 'Altitude blend' }
  ],
  splitgrade: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Rolloff' },
    { key: 'xSplit', label: 'Pivot' },
    { key: 'xWarp', label: 'Shadow tint' },
    { key: 'xGlow', label: 'Highlight tint' },
    { key: 'xPhase', label: 'Hue phase' },
    { key: 'xHue', label: 'Palette hue', min: -180, max: 180, step: 1 },
    { key: 'xContrast', label: 'Tone contrast' },
    { key: 'xDetail', label: 'Mid detail' },
    { key: 'xGrain', label: 'Texture grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  relight: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xPhase', label: 'Light angle' },
    { key: 'xScale', label: 'Elevation' },
    { key: 'xWarp', label: 'Normal boost' },
    { key: 'xContrast', label: 'Key contrast' },
    { key: 'xDetail', label: 'Spec focus' },
    { key: 'xSplit', label: 'Tint balance' },
    { key: 'xHue', label: 'Tint hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Specular' },
    { key: 'xThreshold', label: 'Shadow floor' },
    { key: 'xGrain', label: 'Ambient grain' },
    { key: 'xBlend', label: 'Base preserve' }
  ],
  datamosh: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Macroblock' },
    { key: 'xWarp', label: 'Vector drift' },
    { key: 'xPhase', label: 'Stream phase' },
    { key: 'xSplit', label: 'Chroma split' },
    { key: 'xThreshold', label: 'Gate' },
    { key: 'xContrast', label: 'Luma gate' },
    { key: 'xDetail', label: 'Tear density' },
    { key: 'xPosterize', label: 'Codec steps', min: 2, max: 14, step: 1 },
    { key: 'xGrain', label: 'Packet noise' },
    { key: 'xGlow', label: 'Edge bleed' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  quantum: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Burn scale' },
    { key: 'xPhase', label: 'Burn phase' },
    { key: 'xWarp', label: 'Distort warp' },
    { key: 'xDetail', label: 'Edge detail' },
    { key: 'xContrast', label: 'Burn contrast' },
    { key: 'xSplit', label: 'Chromatic split' },
    { key: 'xGrain', label: 'Film grain' },
    { key: 'xHue', label: 'Tint hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Hot glow' },
    { key: 'xThreshold', label: 'Burn gate' },
    { key: 'xPosterize', label: 'Tone steps', min: 2, max: 14, step: 1 },
    { key: 'xBlend', label: 'Source blend' }
  ],
  ultravox: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Sweep scale' },
    { key: 'xPhase', label: 'Sweep phase' },
    { key: 'xWarp', label: 'Tangent drift' },
    { key: 'xDetail', label: 'Spoke detail' },
    { key: 'xContrast', label: 'Beam contrast' },
    { key: 'xSplit', label: 'Prism split' },
    { key: 'xGrain', label: 'Carrier grain' },
    { key: 'xHue', label: 'Carrier hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Beam glow' },
    { key: 'xThreshold', label: 'Beam gate' },
    { key: 'xBlend', label: 'Base blend' }
  ],
  glyphic: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Contour scale' },
    { key: 'xPhase', label: 'Contour phase' },
    { key: 'xWarp', label: 'Contour warp' },
    { key: 'xDetail', label: 'Edge detail' },
    { key: 'xContrast', label: 'Stroke contrast' },
    { key: 'xSplit', label: 'Contour split' },
    { key: 'xGrain', label: 'Glyph grain' },
    { key: 'xHue', label: 'Ink hue', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Rim glow' },
    { key: 'xThreshold', label: 'Line gate' },
    { key: 'xPosterize', label: 'Bands', min: 2, max: 14, step: 1 },
    { key: 'xBlend', label: 'Substrate blend' }
  ],
  isophote: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Contour scale' },
    { key: 'xDetail', label: 'Contour density' },
    { key: 'xPhase', label: 'Phase drift' },
    { key: 'xWarp', label: 'Flow bend' },
    { key: 'xContrast', label: 'Edge contrast' },
    { key: 'xSplit', label: 'Chroma span' },
    { key: 'xHue', label: 'Hue offset', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Contour glow' },
    { key: 'xGrain', label: 'Surface grain' },
    { key: 'xBlend', label: 'Source blend' }
  ],
  eigenmap: [
    { key: 'xIntensity', label: 'Intensity' },
    { key: 'xScale', label: 'Neighborhood' },
    { key: 'xDetail', label: 'Structure gain' },
    { key: 'xPhase', label: 'Basis phase' },
    { key: 'xWarp', label: 'Axis coupling' },
    { key: 'xContrast', label: 'Tensor contrast' },
    { key: 'xSplit', label: 'Eigen split' },
    { key: 'xHue', label: 'Hue basis', min: -180, max: 180, step: 1 },
    { key: 'xGlow', label: 'Spec emphasis' },
    { key: 'xThreshold', label: 'Edge gate' },
    { key: 'xGrain', label: 'Micro grain' },
    { key: 'xBlend', label: 'Source blend' }
  ]
};

const resolveColorType = (value: ColorType | null | undefined): ColorType => {
  return normalizeColorPresetType(value ?? 'kaleidoscope');
};

const COLOR_GPU_PREVIEW_ELIGIBLE = new Set<ColorType>();

// Theme colors
const COLORS = {
  bg: 'var(--panel-shell-strong-bg)',
  bgMain: 'var(--surface-elevated-bg)',
  accent: 'var(--color-accent)',
  text: 'var(--color-text-strong)',
  textMuted: 'var(--color-text-muted)',
  border: 'var(--surface-border-strong)',
};
const CANVAS_ACCENT = 'oklch(0.8555 0.1224 164.62)';

const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";

// Custom slider
function CustomSlider({ value, onValueChange, min, max, step = 0.01, label }: {
  value: number; onValueChange: (v: number) => void; min: number; max: number; step?: number; label: string;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const sliderRef = useRef<HTMLDivElement>(null);
  const percentage = ((value - min) / (max - min)) * 100;

  const updateValue = useCallback((e: MouseEvent | React.MouseEvent) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const newValue = Math.round((min + (pct / 100) * (max - min)) / step) * step;
    onValueChange(Math.max(min, Math.min(max, newValue)));
  }, [min, max, step, onValueChange]);

  useEffect(() => {
    if (!isDragging) return;
    const move = (e: MouseEvent) => updateValue(e);
    const up = () => setIsDragging(false);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [isDragging, updateValue]);

  const minPillWidth = Math.max(110, label.length * 9 + 28);

  return (
    <div className="flex items-center gap-[6px] w-full">
      <div
        ref={sliderRef}
        className="relative flex-1 h-[34px] cursor-pointer rounded-squircle-xl overflow-hidden"
        style={{
          backgroundColor: 'var(--panel-hover-strong-bg)',
          border: `1px solid ${COLORS.border}`,
          transition: 'background-color 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)'
        }}
        onMouseDown={(e) => {
          setIsDragging(true);
          updateValue(e);
        }}
      >
        <div
          className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{
            width: `max(${minPillWidth}px, ${percentage}%)`,
            top: '2px',
            bottom: '2px',
            boxSizing: 'border-box',
            backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.22)',
            border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.34)',
            transition: 'width 0.55s cubic-bezier(0.34, 1.2, 0.64, 1)'
          }}
        >
          <span
            style={{
              fontFamily: FONT,
              color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)',
              fontSize: '15px',
              fontFeatureSettings: FONT_FEATURES,
              fontWeight: 500,
              whiteSpace: 'nowrap'
            }}
          >
            {label}
          </span>
          <div
            className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
            style={{
              backgroundColor: isDragging ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 1)' : 'var(--color-text-faint)',
              opacity: isDragging ? 1 : 0.22,
              transition: 'opacity 0.2s ease-out, background-color 0.2s ease-out'
            }}
          />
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
            color: COLORS.text,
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
            backgroundColor: 'var(--panel-hover-strong-bg)',
            border: `1px solid ${COLORS.border}`,
            borderRadius: '10px',
            transition: 'all 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)',
            textAlign: 'center',
            lineHeight: '34px',
            padding: '0',
            fontVariantNumeric: 'tabular-nums',
            color: 'transparent',
            caretColor: COLORS.text,
          }}
          className="w-full h-full text-[13px] text-center px-0 py-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>
    </div>
  );
}

// Temperature Control - visual scale from cool to warm
function TemperatureControl({ temp, tint, onTempChange, onTintChange }: {
  temp: number; tint: number; onTempChange: (v: number) => void; onTintChange: (v: number) => void;
}) {
  const tempRef = useRef<HTMLDivElement>(null);
  const tintRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState<'temp' | 'tint' | null>(null);

  const updateTemp = useCallback((e: MouseEvent | React.MouseEvent) => {
    if (!tempRef.current) return;
    const rect = tempRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    onTempChange(Math.round(-100 + (pct / 100) * 200));
  }, [onTempChange]);

  const updateTint = useCallback((e: MouseEvent | React.MouseEvent) => {
    if (!tintRef.current) return;
    const rect = tintRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    onTintChange(Math.round(-100 + (pct / 100) * 200));
  }, [onTintChange]);

  useEffect(() => {
    if (!isDragging) return;
    const move = (e: MouseEvent) => {
      if (isDragging === 'temp') updateTemp(e);
      else updateTint(e);
    };
    const up = () => setIsDragging(null);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [isDragging, updateTemp, updateTint]);

  const tempPct = ((temp + 100) / 200) * 100;
  const tintPct = ((tint + 100) / 200) * 100;

  return (
    <div className="space-y-[12px]">
      <div>
        <Label style={{ fontFamily: FONT, color: COLORS.text, fontSize: '13px', fontFeatureSettings: FONT_FEATURES, marginBottom: '6px', display: 'block' }}>
          Temperature
        </Label>
        <div 
          ref={tempRef}
          className="relative h-[32px] rounded-squircle-md cursor-pointer overflow-hidden"
          style={{ background: 'linear-gradient(to right, #4A90E2, #7AE9BB, #FFB347)' }}
          onMouseDown={(e) => {
            setIsDragging('temp');
            updateTemp(e);
          }}
        >
          <div 
            className="absolute top-0 bottom-0 w-[2px] bg-white"
            style={{ left: `${tempPct}%`, boxShadow: '0 0 4px oklch(1 0 0 / 0.8)' }}
          />
        </div>
        <Input type="number" value={temp} onChange={(e) => onTempChange(parseInt(e.target.value) || 0)}
          min={-100} max={100} step={1} 
          style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
          className="w-full h-[24px] text-[13px] bg-white/10 border-white/20 text-white text-center px-[6px] mt-[6px]" />
      </div>
      <div>
        <Label style={{ fontFamily: FONT, color: COLORS.text, fontSize: '13px', fontFeatureSettings: FONT_FEATURES, marginBottom: '6px', display: 'block' }}>
          Tint
        </Label>
        <div 
          ref={tintRef}
          className="relative h-[32px] rounded-squircle-md cursor-pointer overflow-hidden"
          style={{ background: 'linear-gradient(to right, #FF6B9D, #7AE9BB, #4A90E2)' }}
          onMouseDown={(e) => {
            setIsDragging('tint');
            updateTint(e);
          }}
        >
          <div 
            className="absolute top-0 bottom-0 w-[2px] bg-white"
            style={{ left: `${tintPct}%`, boxShadow: '0 0 4px oklch(1 0 0 / 0.8)' }}
          />
        </div>
        <Input type="number" value={tint} onChange={(e) => onTintChange(parseInt(e.target.value) || 0)}
          min={-100} max={100} step={1} 
          style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
          className="w-full h-[24px] text-[13px] bg-white/10 border-white/20 text-white text-center px-[6px] mt-[6px]" />
      </div>
    </div>
  );
}

// Channel Mix Matrix - visual channel-mixing matrix
function ChannelMixMatrix({ 
  rr, rg, rb, gr, gg, gb, br, bg, bb,
  onRR, onRG, onRB, onGR, onGG, onGB, onBR, onBG, onBB
}: {
  rr: number; rg: number; rb: number;
  gr: number; gg: number; gb: number;
  br: number; bg: number; bb: number;
  onRR: (v: number) => void; onRG: (v: number) => void; onRB: (v: number) => void;
  onGR: (v: number) => void; onGG: (v: number) => void; onGB: (v: number) => void;
  onBR: (v: number) => void; onBG: (v: number) => void; onBB: (v: number) => void;
}) {
  const matrix = [
    [{ label: 'R→R', value: rr, onChange: onRR, color: '#FF4444' },
     { label: 'G→R', value: rg, onChange: onRG, color: '#44FF44' },
     { label: 'B→R', value: rb, onChange: onRB, color: '#4444FF' }],
    [{ label: 'R→G', value: gr, onChange: onGR, color: '#FF4444' },
     { label: 'G→G', value: gg, onChange: onGG, color: '#44FF44' },
     { label: 'B→G', value: gb, onChange: onGB, color: '#4444FF' }],
    [{ label: 'R→B', value: br, onChange: onBR, color: '#FF4444' },
     { label: 'G→B', value: bg, onChange: onBG, color: '#44FF44' },
     { label: 'B→B', value: bb, onChange: onBB, color: '#4444FF' }]
  ];

  return (
    <div className="space-y-[8px]">
      <div className="grid grid-cols-4 gap-[4px] text-[12px]" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}>
        <div></div>
        <div className="text-center" style={{ color: COLORS.textMuted }}>R</div>
        <div className="text-center" style={{ color: COLORS.textMuted }}>G</div>
        <div className="text-center" style={{ color: COLORS.textMuted }}>B</div>
      </div>
      {matrix.map((row, i) => (
        <div key={i} className="grid grid-cols-4 gap-[4px] items-center">
          <div className="text-[12px]" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>
            {i === 0 ? 'R' : i === 1 ? 'G' : 'B'}→
          </div>
          {row.map((cell, j) => (
            <div key={j} className="relative">
              <CustomSlider 
                label="" 
                value={cell.value} 
                onValueChange={cell.onChange} 
                min={0} 
                max={2} 
                step={0.01}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// Direction Control - visual direction control
function DirectionControl({ angle, onAngleChange }: { angle: number; onAngleChange: (v: number) => void }) {
  const size = 120;
  const center = size / 2;
  const radius = size / 2 - 10;
  const rad = (angle * Math.PI) / 180;
  const x = center + radius * Math.cos(rad);
  const y = center + radius * Math.sin(rad);
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'oklch(1 0 0 / 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.stroke();
    
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const x1 = center + radius * Math.cos(a);
      const y1 = center + radius * Math.sin(a);
      const x2 = center + (radius - 5) * Math.cos(a);
      const y2 = center + (radius - 5) * Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    
    ctx.strokeStyle = CANVAS_ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.lineTo(x, y);
    ctx.stroke();
    
    ctx.fillStyle = CANVAS_ACCENT;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }, [angle, center, radius]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left - center;
    const my = e.clientY - rect.top - center;
    const newAngle = (Math.atan2(my, mx) * 180) / Math.PI;
    onAngleChange((newAngle + 360) % 360);
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;
    const move = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const mx = e.clientX - rect.left - center;
      const my = e.clientY - rect.top - center;
      const newAngle = (Math.atan2(my, mx) * 180) / Math.PI;
      onAngleChange((newAngle + 360) % 360);
    };
    const up = () => setIsDragging(false);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [isDragging, onAngleChange]);

  return (
    <div className="flex flex-col items-center gap-[8px]">
      <canvas 
        ref={canvasRef}
        width={size} 
        height={size} 
        className="cursor-pointer"
        onMouseDown={handleMouseDown}
        style={{ backgroundColor: 'var(--panel-hover-strong-bg)', borderRadius: '6px' }}
      />
      <Input 
        type="number" 
        value={Math.round(angle)} 
        onChange={(e) => onAngleChange(parseInt(e.target.value) || 0)}
        min={0} 
        max={360} 
        step={1} 
        style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
        className="w-[80px] h-[24px] text-[13px] bg-white/10 border-white/20 text-white text-center px-[6px]"
      />
    </div>
  );
}

// Curves Control - visual curves graph
function CurvesControl({ contrast, brightness, gamma, onContrastChange, onBrightnessChange, onGammaChange }: {
  contrast: number; brightness: number; gamma: number;
  onContrastChange: (v: number) => void; onBrightnessChange: (v: number) => void; onGammaChange: (v: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = 200;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'oklch(1 0 0 / 0.2)';
    ctx.lineWidth = 1;
    
    // Grid
    for (let i = 0; i <= 4; i++) {
      const pos = (i / 4) * size;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
    
    // Curve
    ctx.strokeStyle = CANVAS_ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= size; x++) {
      const normalized = x / size;
      let adjusted = Math.pow(normalized, 1 / gamma);
      adjusted = (adjusted - 0.5) * contrast + 0.5 + (brightness / 255);
      adjusted = Math.max(0, Math.min(1, adjusted));
      const y = size - (adjusted * size);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    
    // Diagonal reference
    ctx.strokeStyle = 'oklch(1 0 0 / 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(size, 0);
    ctx.stroke();
  }, [contrast, brightness, gamma]);

  return (
    <div className="space-y-[12px]">
      <div className="flex justify-center">
        <canvas ref={canvasRef} width={size} height={size} style={{ backgroundColor: 'var(--panel-hover-strong-bg)', borderRadius: '6px' }} />
      </div>
      <CustomSlider label="Contrast" value={contrast} onValueChange={onContrastChange} min={0} max={2} step={0.01} />
      <CustomSlider label="Brightness" value={brightness} onValueChange={onBrightnessChange} min={-100} max={100} step={1} />
      <CustomSlider label="Gamma" value={gamma} onValueChange={onGammaChange} min={0.1} max={3} step={0.01} />
    </div>
  );
}

export function ColorTool({
  onClose,
  onSwitchTool,
  onTogglePreviewOnly,
  initialColorType,
  onInitialEffectApplied,
  initialSharedPresetData,
  onInitialSharedPresetApplied,
  initialSessionRestoreData,
  onInitialSessionRestoreApplied,
  onSessionSnapshotChange,
}: ColorToolProps) {
  const [colorType, setColorType] = useState<ColorType>(() => resolveColorType(initialColorType));
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const { status: taskStatus, setStatus: updateTaskStatus } = useRasterTaskStatus();
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [imageDisplaySize, setImageDisplaySize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadHovered, setIsUploadHovered] = useState(false);
  const [rejectShake, setRejectShake] = useState(0);
  const [isChanging, setIsChanging] = useState(false);
  const [exportFormat, setExportFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [presets, setPresets] = useStoredPresets<{ id: string; name: string; data: Record<string, unknown> }>('colorPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(true);
  
  // Kaleidoscope (rich mirror symmetry)
  const [kalSegments, setKalSegments] = useState(8);
  const [kalRotation, setKalRotation] = useState(0);
  const [kalOffset, setKalOffset] = useState(0);
  const [kalMirrorType, setKalMirrorType] = useState(0);
  const [kalReflections, setKalReflections] = useState(3);
  const [kalDistortion, setKalDistortion] = useState(0);
  const [kalColorShift, setKalColorShift] = useState(0);
  const [kalScale, setKalScale] = useState(1.12);
  const [kalCenterX, setKalCenterX] = useState(0.5);
  const [kalCenterY, setKalCenterY] = useState(0.5);
  
  // Glitch (bold digital glitch)
  const [glIntensity, setGlIntensity] = useState(0.62);
  const [glRGBShift, setGlRGBShift] = useState(8);
  const [glNoise, setGlNoise] = useState(0.38);
  const [glScanLines, setGlScanLines] = useState(0.48);
  const [glBlockSize, setGlBlockSize] = useState(24);
  const [glSpeed, setGlSpeed] = useState(1.2);
  
  // Prism (vivid chromatic split)
  const [prAngle, setPrAngle] = useState(52);
  const [prSpread, setPrSpread] = useState(0.58);
  const [prIntensity, setPrIntensity] = useState(0.82);
  const [prChromatic, setPrChromatic] = useState(0.9);
  const [prBlur, setPrBlur] = useState(0.28);
  const [prOffset, setPrOffset] = useState(0);
  
  // Chromatic Distort
  const [fbLeakX, setFbLeakX] = useState(0.25);
  const [fbLeakY, setFbLeakY] = useState(0.35);
  const [fbBurnHue, setFbBurnHue] = useState(28);
  const [fbBurnAmount, setFbBurnAmount] = useState(0.48);
  const [fbFade, setFbFade] = useState(0.38);
  const [fbVignette, setFbVignette] = useState(0.62);
  
  // Aurora (flowing color bands)
  const [auScale, setAuScale] = useState(0.38);
  const [auFlow, setAuFlow] = useState(0.35);
  const [auHue1, setAuHue1] = useState(175);
  const [auHue2, setAuHue2] = useState(285);
  const [auSoftness, setAuSoftness] = useState(0.65);
  const [auIntensity, setAuIntensity] = useState(0.85);
  
  // Guilloche
  const [guScale, setGuScale] = useState(28);
  const [guMix, setGuMix] = useState(100);
  const [guFrequency, setGuFrequency] = useState(110);
  const [guAmplitude, setGuAmplitude] = useState(105);
  const [guAngle, setGuAngle] = useState(0);
  const [guWidth, setGuWidth] = useState(52);
  const [guContrast, setGuContrast] = useState(55);
  const [guColorHue, setGuColorHue] = useState(55);
  const [guColorSaturation, setGuColorSaturation] = useState(52);
  const [guColorBrightness, setGuColorBrightness] = useState(80);
  
  // CRT (retro monitor)
  const [crtStyle, setCrtStyle] = useState(0);
  const [crtDistortion, setCrtDistortion] = useState(55);
  const [crtBrightness, setCrtBrightness] = useState(52);
  const [crtScanline, setCrtScanline] = useState(55);
  const [crtVignette, setCrtVignette] = useState(55);
  const [crtMix, setCrtMix] = useState(100);
  const [crtFlicker, setCrtFlicker] = useState(45);
  
  // Sketch (hand-drawn)
  const [skEdgeWidth, setSkEdgeWidth] = useState(55);
  const [skHatching, setSkHatching] = useState(55);
  const [skNoise, setSkNoise] = useState(35);
  const [skContrast, setSkContrast] = useState(55);
  const [skIntensity, setSkIntensity] = useState(100);
  
  // Pixel Sort
  const [psThreshold, setPsThreshold] = useState(0.48);
  const [psIntensity, setPsIntensity] = useState(0.85);
  const [psDirection, setPsDirection] = useState(0);
  const [psSortBy, setPsSortBy] = useState(0);
  const [psAxis, setPsAxis] = useState(0);
  const [psMinRun, setPsMinRun] = useState(3);
  const [psSkip, setPsSkip] = useState(1);

  // Voronoi
  const [voCells, setVoCells] = useState(70);
  const [voIntensity, setVoIntensity] = useState(0.88);
  const [voBlend, setVoBlend] = useState(0.35);
  const [voJitter, setVoJitter] = useState(0.55);
  const [voEdgeSoft, setVoEdgeSoft] = useState(0.25);
  const [voColorMode, setVoColorMode] = useState(0);

  // Liquid Chroma
  const [lcIntensity, setLcIntensity] = useState(0.78);
  const [lcFlow, setLcFlow] = useState(0.55);
  const [lcScale, setLcScale] = useState(0.38);
  const [lcTurbulence, setLcTurbulence] = useState(0.45);
  const [lcAngle, setLcAngle] = useState(0);
  const [lcViscosity, setLcViscosity] = useState(0.55);
  const [lcChromatic, setLcChromatic] = useState(0.58);
  const [lcSwirl, setLcSwirl] = useState(0.35);

  // Fluid Morph
  const [fmAngle, setFmAngle] = useState(0);
  const [fmStrength, setFmStrength] = useState(0.58);
  const [fmTurbulence, setFmTurbulence] = useState(0.55);
  const [fmViscosity, setFmViscosity] = useState(0.52);
  const [fmScale, setFmScale] = useState(0.38);
  const [fmIntensity, setFmIntensity] = useState(0.82);

  // Hologram
  const [hgScanDensity, setHgScanDensity] = useState(0.65);
  const [hgChromatic, setHgChromatic] = useState(0.58);
  const [hgNoise, setHgNoise] = useState(0.35);
  const [hgThreshold, setHgThreshold] = useState(0.48);
  const [hgTilt, setHgTilt] = useState(0.35);
  const [hgIntensity, setHgIntensity] = useState(0.85);

  // Pixel Stretch
  const [pxAngle, setPxAngle] = useState(0);
  const [pxLength, setPxLength] = useState(0.58);
  const [pxThreshold, setPxThreshold] = useState(0.48);
  const [pxFalloff, setPxFalloff] = useState(0.55);
  const [pxSoftness, setPxSoftness] = useState(0.35);
  const [pxIntensity, setPxIntensity] = useState(0.82);

  // Chromatic Warp
  const [cwAmount, setCwAmount] = useState(0.58);
  const [cwRPhase, setCwRPhase] = useState(0);
  const [cwGPhase, setCwGPhase] = useState(0.33);
  const [cwBPhase, setCwBPhase] = useState(0.66);
  const [cwCenter, setCwCenter] = useState(0.5);
  const [cwIntensity, setCwIntensity] = useState(0.85);

  // Data Glitch
  const [dgBlockSize, setDgBlockSize] = useState(18);
  const [dgBits, setDgBits] = useState(4);
  const [dgShift, setDgShift] = useState(0.45);
  const [dgNoise, setDgNoise] = useState(0.35);
  const [dgScanline, setDgScanline] = useState(0.45);
  const [dgIntensity, setDgIntensity] = useState(0.85);

  // Hue Vortex
  const [hvCenterX, setHvCenterX] = useState(0.5);
  const [hvCenterY, setHvCenterY] = useState(0.5);
  const [hvHueSpread, setHvHueSpread] = useState(0.48);
  const [hvFalloff, setHvFalloff] = useState(0.55);
  const [hvTwist, setHvTwist] = useState(0.32);
  const [hvIntensity, setHvIntensity] = useState(0.82);

  // Refraction
  const [rfFocusX, setRfFocusX] = useState(0.5);
  const [rfFocusY, setRfFocusY] = useState(0.5);
  const [rfRadius, setRfRadius] = useState(0.45);
  const [rfChromatic, setRfChromatic] = useState(0.58);
  const [rfSoftness, setRfSoftness] = useState(0.55);
  const [rfIntensity, setRfIntensity] = useState(0.85);

  // Riso Matrix
  const [rsDotSize, setRsDotSize] = useState(7);
  const [rsAngleA, setRsAngleA] = useState(15);
  const [rsAngleB, setRsAngleB] = useState(75);
  const [rsAngleC, setRsAngleC] = useState(135);
  const [rsInkAHue, setRsInkAHue] = useState(347);
  const [rsInkBHue, setRsInkBHue] = useState(188);
  const [rsInkCHue, setRsInkCHue] = useState(52);
  const [rsMisregister, setRsMisregister] = useState(0.22);
  const [rsContrast, setRsContrast] = useState(1.18);
  const [rsPaperGrain, setRsPaperGrain] = useState(0.28);
  const [rsLayersMode, setRsLayersMode] = useState(1);
  const [rsIntensity, setRsIntensity] = useState(0.9);

  // Spectral Etch
  const [seDensity, setSeDensity] = useState(0.58);
  const [seTwist, setSeTwist] = useState(0.34);
  const [sePrism, setSePrism] = useState(0.62);
  const [seEdge, setSeEdge] = useState(0.7);
  const [seNoise, setSeNoise] = useState(0.26);
  const [seHueShift, setSeHueShift] = useState(38);
  const [seIntensity, setSeIntensity] = useState(0.86);

  // Petrochrome
  const [pcFlow, setPcFlow] = useState(0.62);
  const [pcMarble, setPcMarble] = useState(0.58);
  const [pcViscosity, setPcViscosity] = useState(0.54);
  const [pcHeat, setPcHeat] = useState(0.42);
  const [pcSaturation, setPcSaturation] = useState(0.68);
  const [pcLumaLock, setPcLumaLock] = useState(0.35);
  const [pcIntensity, setPcIntensity] = useState(0.84);

  // Diffraction
  const [dfBands, setDfBands] = useState(0.64);
  const [dfDispersion, setDfDispersion] = useState(0.58);
  const [dfAngle, setDfAngle] = useState(32);
  const [dfInterference, setDfInterference] = useState(0.57);
  const [dfSoftness, setDfSoftness] = useState(0.35);
  const [dfSparkle, setDfSparkle] = useState(0.33);
  const [dfIntensity, setDfIntensity] = useState(0.82);

  // Xenon Bleed
  const [xbThreshold, setXbThreshold] = useState(0.56);
  const [xbGlow, setXbGlow] = useState(0.62);
  const [xbAberration, setXbAberration] = useState(0.44);
  const [xbPulse, setXbPulse] = useState(0.36);
  const [xbBlueShift, setXbBlueShift] = useState(0.58);
  const [xbBloom, setXbBloom] = useState(0.52);
  const [xbIntensity, setXbIntensity] = useState(0.84);

  // Enamel Melt
  const [emDrip, setEmDrip] = useState(0.46);
  const [emHeat, setEmHeat] = useState(0.57);
  const [emWarp, setEmWarp] = useState(0.5);
  const [emSaturation, setEmSaturation] = useState(0.62);
  const [emShadow, setEmShadow] = useState(0.38);
  const [emSheen, setEmSheen] = useState(0.52);
  const [emIntensity, setEmIntensity] = useState(0.82);

  // Topo Wire
  const [twContours, setTwContours] = useState(0.58);
  const [twSlope, setTwSlope] = useState(0.63);
  const [twHueDrift, setTwHueDrift] = useState(0.4);
  const [twEmboss, setTwEmboss] = useState(0.55);
  const [twNoise, setTwNoise] = useState(0.28);
  const [twSpacing, setTwSpacing] = useState(0.52);
  const [twIntensity, setTwIntensity] = useState(0.8);

  // Quantum Tiles
  const [qtCell, setQtCell] = useState(0.5);
  const [qtPhase, setQtPhase] = useState(0.37);
  const [qtScatter, setQtScatter] = useState(0.46);
  const [qtSplit, setQtSplit] = useState(0.54);
  const [qtBits, setQtBits] = useState(5);
  const [qtWarp, setQtWarp] = useState(0.41);
  const [qtIntensity, setQtIntensity] = useState(0.83);

  // Velvet Noir
  const [vnDepth, setVnDepth] = useState(0.62);
  const [vnGrain, setVnGrain] = useState(0.32);
  const [vnTintHue, setVnTintHue] = useState(282);
  const [vnVignette, setVnVignette] = useState(0.66);
  const [vnLift, setVnLift] = useState(0.24);
  const [vnSoft, setVnSoft] = useState(0.48);
  const [vnIntensity, setVnIntensity] = useState(0.86);

  // Advanced color set parameters
  const [xIntensity, setXIntensity] = useState(0.86);
  const [xPhase, setXPhase] = useState(0.36);
  const [xScale, setXScale] = useState(0.52);
  const [xDetail, setXDetail] = useState(0.58);
  const [xWarp, setXWarp] = useState(0.46);
  const [xContrast, setXContrast] = useState(0.62);
  const [xSplit, setXSplit] = useState(0.5);
  const [xGrain, setXGrain] = useState(0.34);
  const [xHue, setXHue] = useState(0);
  const [xGlow, setXGlow] = useState(0.48);
  const [xThreshold, setXThreshold] = useState(0.44);
  const [xPosterize, setXPosterize] = useState(6);
  const [xBlend, setXBlend] = useState(0.72);
  const [duotoneShadowColor, setDuotoneShadowColor] = useState(DUOTONE_DEFAULT_SHADOW);
  const [duotoneHighlightColor, setDuotoneHighlightColor] = useState(DUOTONE_DEFAULT_HIGHLIGHT);
  const [filmLutPreset, setFilmLutPreset] = useState<FilmLutPresetId>('kodak2383');
  const [filmLutUpload, setFilmLutUpload] = useState<ParsedCubeLut | null>(null);
  const [filmLutInputTransform, setFilmLutInputTransform] = useState<FilmLutInputTransform>('srgb');
  const [blendMode, setBlendMode] = useState<EffectBlendMode>(DEFAULT_EFFECT_COMPOSITE_SETTINGS.blendMode);
  const [effectOpacity, setEffectOpacity] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.opacity);
  const [maskMode, setMaskMode] = useState<EffectMaskMode>(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskMode);
  const [maskCenterX, setMaskCenterX] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskCenterX);
  const [maskCenterY, setMaskCenterY] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskCenterY);
  const [maskRadius, setMaskRadius] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskRadius);
  const [maskFeather, setMaskFeather] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskFeather);
  const [maskAngle, setMaskAngle] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskAngle);
  const [invertMask, setInvertMask] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.invertMask);
  const [vignetteStrength, setVignetteStrength] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.vignetteStrength ?? 0);
  const [grainStrength, setGrainStrength] = useState(DEFAULT_EFFECT_COMPOSITE_SETTINGS.grainStrength ?? 0);
  const [seedLock, setSeedLock] = useState(true);
  const [effectSeed, setEffectSeed] = useState(clampSeedToFourDigits(1337));
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(0.5);
  const [isCompareDragging, setIsCompareDragging] = useState(false);
  const [frameCropX, setFrameCropX] = useState(DEFAULT_FRAME_CROP_SETTINGS.x);
  const [frameCropY, setFrameCropY] = useState(DEFAULT_FRAME_CROP_SETTINGS.y);
  const [frameCropWidth, setFrameCropWidth] = useState(DEFAULT_FRAME_CROP_SETTINGS.width);
  const [frameCropHeight, setFrameCropHeight] = useState(DEFAULT_FRAME_CROP_SETTINGS.height);
  const [frameControlsOpen, setFrameControlsOpen] = useState(false);
  const [isCanvasOverlayHovered, setIsCanvasOverlayHovered] = useState(false);
  const [basePreviewImage, setBasePreviewImage] = useState<string | null>(null);
  const [, setPreviewBackend] = useState<'gpu' | 'cpu'>('cpu');
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalImageRef = useRef<HTMLImageElement | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const compareFrameRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filmLutInputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const queuedProcessRef = useRef<boolean | null>(null);
  const previewRequestIdRef = useRef(0);
  const previewRefineTimerRef = useRef<number | null>(null);
  const canvasSizeRef = useRef<{ width: number; height: number } | null>(null);
  const demoImageLoadedRef = useRef(false);
  const gpuTempARef = useRef<HTMLCanvasElement | null>(null);
  const gpuTempBRef = useRef<HTMLCanvasElement | null>(null);
  const gpuNoiseRef = useRef<HTMLCanvasElement | null>(null);
  const appliedSharedPresetSignatureRef = useRef<string | null>(null);
  const appliedSessionRestoreSignatureRef = useRef<string | null>(null);
  const sessionSnapshotRef = useRef<Record<string, unknown> | null>(null);
  const lastReportedSessionSnapshotRef = useRef<string | null>(null);
  const lastAppliedInitialColorTypeRef = useRef<ColorType | null>(null);
  const renderProfileRef = useRef(getRenderProfile());
  const gpuFailureCountRef = useRef(0);
  const gpuRetryAfterRef = useRef(0);
  const uploadedImageUrlRef = useRef<string | null>(null);
  const processedImageUrlRef = useRef<string | null>(null);
  const basePreviewImageUrlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    clearManagedObjectUrl(uploadedImageUrlRef);
    clearManagedObjectUrl(processedImageUrlRef);
    clearManagedObjectUrl(basePreviewImageUrlRef);
  }, []);

  const clearBasePreview = useCallback(() => {
    clearManagedObjectUrl(basePreviewImageUrlRef);
    setBasePreviewImage(null);
  }, []);

  const commitCanvasPreview = useCallback(async (
    canvas: HTMLCanvasElement,
    target: 'processed' | 'base',
    previewRequestId?: number,
  ) => {
    const next = await canvasToUrlWithFallback(canvas, 'image/png');
    if (previewRequestId !== undefined && previewRequestId !== previewRequestIdRef.current) {
      if (next.managed) {
        revokeObjectUrl(next.url);
      }
      return null;
    }
    const ref = target === 'processed' ? processedImageUrlRef : basePreviewImageUrlRef;
    const setState = target === 'processed' ? setProcessedImage : setBasePreviewImage;
    if (next.managed) {
      replaceManagedObjectUrl(ref, next.url);
    } else {
      clearManagedObjectUrl(ref);
    }
    setState(next.url);
    return next.url;
  }, []);

  useEffect(() => {
    if (compareMode) return;
    clearBasePreview();
  }, [compareMode, clearBasePreview]);

  const selectedFilmLutPresetId: FilmLutPresetId =
    filmLutPreset === 'kodak2383'
    || filmLutPreset === 'fuji400h'
    || filmLutPreset === 'portra400'
    || filmLutPreset === 'kodachrome64'
    || filmLutPreset === 'bleachedPrint'
    || filmLutPreset === 'risoPrint'
    || filmLutPreset === 'sepia'
    || filmLutPreset === 'custom'
      ? filmLutPreset
      : 'kodak2383';
  const activeFilmLutPresetId: FilmLutPresetId =
    selectedFilmLutPresetId === 'custom' && !filmLutUpload ? 'kodak2383' : selectedFilmLutPresetId;
  const customFilmLut = activeFilmLutPresetId === 'custom' ? filmLutUpload : null;

  // Helper function to convert RGB to HSL
  const rgbToHsl = (r: number, g: number, b: number): [number, number, number] => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
        case g: h = ((b - r) / d + 2) / 6; break;
        case b: h = ((r - g) / d + 4) / 6; break;
      }
    }
    return [h * 360, s, l];
  };

  // Helper function to convert HSL to RGB
  const hslToRgb = (h: number, s: number, l: number): [number, number, number] => {
    h = (h % 360) / 360;
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  };

  const getGpuTempCanvas = (ref: React.MutableRefObject<HTMLCanvasElement | null>, w: number, h: number) => {
    if (!ref.current) ref.current = document.createElement('canvas');
    if (ref.current.width !== w || ref.current.height !== h) {
      ref.current.width = w;
      ref.current.height = h;
    }
    return ref.current;
  };

  const getGpuNoiseCanvas = useCallback(() => {
    if (gpuNoiseRef.current) return gpuNoiseRef.current;
    const n = document.createElement('canvas');
    n.width = 96;
    n.height = 96;
    const nctx = n.getContext('2d');
    if (!nctx) return n;
    const img = nctx.createImageData(n.width, n.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const seed = i / 4;
      const rnd = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
      const v = Math.floor((rnd - Math.floor(rnd)) * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
    gpuNoiseRef.current = n;
    return n;
  }, []);

  const tryGpuPreview = useCallback((
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    w: number,
    h: number,
    effectType: ColorType,
    time: number,
  ): boolean => {
    if (!COLOR_GPU_PREVIEW_ELIGIBLE.has(effectType)) return false;

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    const tempA = getGpuTempCanvas(gpuTempARef, w, h);
    const tempB = getGpuTempCanvas(gpuTempBRef, w, h);
    const tctxA = tempA.getContext('2d');
    const tctxB = tempB.getContext('2d');
    if (!tctxA || !tctxB) {
      ctx.restore();
      return false;
    }

    const clearTemp = (tctx: CanvasRenderingContext2D) => {
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.clearRect(0, 0, w, h);
      tctx.globalAlpha = 1;
      tctx.globalCompositeOperation = 'source-over';
      tctx.filter = 'none';
      tctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in tctx) tctx.imageSmoothingQuality = 'high';
    };

    clearTemp(tctxA);
    clearTemp(tctxB);

    switch (effectType) {
      case 'glitch': {
        const intensity = clamp(glIntensity, 0, 1);
        const split = clamp(glRGBShift * (0.22 + intensity * 0.9), 0, 28);
        const blockSize = Math.max(8, Math.round(glBlockSize));

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.filter = 'saturate(140%)';
        ctx.globalAlpha = (0.1 + intensity * 0.2) * (0.8 + glNoise * 0.4);
        ctx.drawImage(img, split, 0, w, h);
        ctx.globalAlpha = (0.09 + intensity * 0.2) * (0.8 + glNoise * 0.4);
        ctx.drawImage(img, -split, 0, w, h);

        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
        const rows = Math.max(2, Math.round(h / blockSize));
        for (let row = 0; row < rows; row++) {
          const gate = Math.sin(time * (3.5 + glSpeed * 2.4) + row * 3.11);
          if (gate <= 0.55) continue;
          const y0 = Math.floor((row / rows) * h);
          const y1 = Math.min(h, y0 + Math.max(2, Math.floor(blockSize * 0.75)));
          const sliceH = y1 - y0;
          if (sliceH <= 0) continue;
          const shift = Math.sin(time * (12 + glSpeed * 8) + row * 7.31) * (blockSize * (0.12 + intensity * 0.6));
          ctx.drawImage(img, 0, y0, w, sliceH, shift, y0, w, sliceH);
        }

        if (glScanLines > 0.01) {
          ctx.save();
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = clamp(glScanLines * (0.18 + intensity * 0.22), 0, 0.3);
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
          ctx.restore();
        }

        if (glNoise > 0.01) {
          const noise = getGpuNoiseCanvas();
          ctx.save();
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = clamp(glNoise * (0.09 + intensity * 0.12), 0, 0.26);
          for (let y = -noise.height; y < h; y += noise.height) {
            for (let x = -noise.width; x < w; x += noise.width) {
              ctx.drawImage(noise, x + (time * 32) % noise.width, y + (time * 21) % noise.height);
            }
          }
          ctx.restore();
        }
        break;
      }
      case 'prism': {
        const intensity = clamp(prIntensity, 0, 1);
        const angle = prAngle * Math.PI / 180;
        const split = clamp((2 + prSpread * 22) * prChromatic * 0.45, 0, 28);
        const dx = Math.cos(angle) * split;
        const dy = Math.sin(angle) * split;
        const blurPx = clamp(prBlur * 18, 0, 18);

        tctxA.filter = `blur(${blurPx}px)`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp((0.12 + prSpread * 0.2) * intensity, 0, 0.55);
        ctx.filter = `saturate(${110 + prChromatic * 60}%) hue-rotate(${prOffset * 0.6}deg)`;
        ctx.drawImage(tempA, dx, dy, w, h);
        ctx.globalAlpha = clamp((0.09 + prSpread * 0.17) * intensity, 0, 0.5);
        ctx.drawImage(tempA, -dx, -dy, w, h);
        ctx.globalAlpha = clamp((0.06 + prBlur * 0.2) * intensity, 0, 0.42);
        ctx.filter = `saturate(${115 + prChromatic * 70}%) hue-rotate(${prOffset * -0.45}deg)`;
        ctx.drawImage(tempA, dy * 0.5, -dx * 0.5, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = 'none';
        break;
      }
      case 'filmBurn': {
        const burn = clamp(fbBurnAmount, 0, 1);
        const keep = clamp(fbFade, 0, 1);
        const cx = w * clamp(fbLeakX, 0, 1);
        const cy = h * clamp(fbLeakY, 0, 1);
        const radius = Math.max(w, h) * (0.2 + clamp(fbVignette, 0, 1) * 0.62);

        ctx.drawImage(img, 0, 0, w, h);
        const leak = tctxA.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
        leak.addColorStop(0, `hsla(${fbBurnHue}, 98%, 70%, ${0.22 + burn * 0.5})`);
        leak.addColorStop(0.45, `hsla(${(fbBurnHue + 28) % 360}, 92%, 62%, ${0.12 + burn * 0.34})`);
        leak.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
        tctxA.fillStyle = leak;
        tctxA.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.34 + burn * 0.42;
        ctx.drawImage(tempA, 0, 0, w, h);

        tctxB.clearRect(0, 0, w, h);
        tctxB.filter = `blur(${clamp(6 + burn * 26, 6, 32)}px)`;
        tctxB.drawImage(tempA, 0, 0, w, h);
        tctxB.filter = 'none';
        ctx.globalAlpha = 0.18 + burn * 0.28;
        ctx.drawImage(tempB, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;

        if (fbVignette > 0.01) {
          const edge = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.18, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.55);
          edge.addColorStop(0, 'rgba(0,0,0,0)');
          edge.addColorStop(1, `rgba(0,0,0,${clamp(fbVignette * 0.35, 0, 0.35)})`);
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = edge;
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = 'source-over';
        }

        if (keep > 0.01) {
          ctx.globalAlpha = clamp(keep * 0.45, 0, 0.45);
          ctx.drawImage(img, 0, 0, w, h);
          ctx.globalAlpha = 1;
        }
        break;
      }
      case 'aurora': {
        const intensity = clamp(auIntensity, 0, 1);
        ctx.drawImage(img, 0, 0, w, h);
        tctxA.clearRect(0, 0, w, h);
        const phase = time * (0.3 + auFlow * 1.2);
        const bands = 4;
        for (let i = 0; i < bands; i++) {
          const shift = (phase * (24 + i * 9) + i * 31) % (h * 1.4);
          const grad = tctxA.createLinearGradient(0, shift - h * 0.7, w, shift + h * 0.7);
          const hueA = (auHue1 + i * (8 + auSoftness * 18)) % 360;
          const hueB = (auHue2 - i * (6 + auSoftness * 14) + 360) % 360;
          grad.addColorStop(0, `hsla(${hueA}, 88%, 55%, 0)`);
          grad.addColorStop(0.45, `hsla(${hueA}, 92%, 62%, ${0.22 + intensity * 0.22})`);
          grad.addColorStop(0.55, `hsla(${hueB}, 94%, 64%, ${0.2 + intensity * 0.2})`);
          grad.addColorStop(1, `hsla(${hueB}, 86%, 58%, 0)`);
          tctxA.fillStyle = grad;
          tctxA.fillRect(0, 0, w, h);
        }

        tctxB.clearRect(0, 0, w, h);
        tctxB.filter = `blur(${clamp(6 + auSoftness * 24, 6, 28)}px)`;
        tctxB.drawImage(tempA, 0, 0, w, h);
        tctxB.filter = 'none';

        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.16 + intensity * 0.34, 0.12, 0.58);
        ctx.drawImage(tempB, 0, 0, w, h);
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = clamp(0.08 + auFlow * 0.16, 0.08, 0.26);
        for (let y = 0; y < h; y += 2) {
          const a = 0.2 + 0.8 * Math.sin(y * (0.02 + auScale * 0.08) + phase * 2);
          ctx.fillStyle = `rgba(255,255,255,${Math.max(0, a) * 0.04})`;
          ctx.fillRect(0, y, w, 1);
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      case 'crt': {
        const mix = clamp(crtMix / 100, 0, 1);
        const dist = clamp(crtDistortion / 100, 0, 1);
        const scan = clamp(crtScanline / 100, 0, 1);
        const vignette = clamp(crtVignette / 100, 0, 1);
        const flicker = clamp(crtFlicker / 100, 0, 1);
        const bright = 0.9 + clamp(crtBrightness / 100, 0, 1) * 1.15;

        const inset = dist * 0.07;
        const dx = w * inset;
        const dy = h * inset;
        const dw = w - dx * 2;
        const dh = h - dy * 2;

        tctxA.filter = `contrast(${1.08 + scan * 0.24}) brightness(${bright}) saturate(${1.03 + scan * 0.22})`;
        tctxA.drawImage(img, dx, dy, dw, dh);
        tctxA.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalAlpha = mix;
        ctx.drawImage(tempA, 0, 0, w, h);

        const split = 0.4 + dist * 2.2;
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = mix * 0.12;
        ctx.drawImage(tempA, split, -split * 0.35, w, h);
        ctx.globalAlpha = mix * 0.12;
        ctx.drawImage(tempA, -split, split * 0.35, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;

        if (scan > 0.01) {
          ctx.save();
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = 0.06 + scan * 0.16;
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
          ctx.globalAlpha = 0.05 + scan * 0.12;
          for (let x = 0; x < w; x += 3) ctx.fillRect(x, 0, 1, h);
          ctx.restore();
        }

        if (vignette > 0.01) {
          const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.18, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.58);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, `rgba(0,0,0,${0.15 + vignette * 0.35})`);
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = 'source-over';
        }

        if (flicker > 0.01) {
          const pulse = 0.985 + 0.02 * Math.sin(time * 120);
          const alpha = clamp((1 - pulse) * flicker * 0.5, 0, 0.14);
          if (alpha > 0) {
            ctx.fillStyle = `rgba(0,0,0,${alpha})`;
            ctx.fillRect(0, 0, w, h);
          }
        }
        break;
      }
      default:
        ctx.restore();
        return false;
    }

    ctx.restore();
    return true;
  }, [
    colorType,
    glIntensity,
    glRGBShift,
    glNoise,
    glScanLines,
    glBlockSize,
    glSpeed,
    prAngle,
    prSpread,
    prIntensity,
    prChromatic,
    prBlur,
    prOffset,
    fbLeakX,
    fbLeakY,
    fbBurnHue,
    fbBurnAmount,
    fbFade,
    fbVignette,
    auScale,
    auFlow,
    auHue1,
    auHue2,
    auSoftness,
    auIntensity,
    crtDistortion,
    crtBrightness,
    crtScanline,
    crtVignette,
    crtMix,
    crtFlicker,
    getGpuNoiseCanvas,
  ]);

  const applyColorEffect = useCallback((
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    overrideType?: ColorType,
    seedValue = 0,
    timeOverride?: number,
  ) => {
    const activeType = overrideType ?? colorType;
    const colorType = activeType;
    const seedBias = (seedValue % 100000) * 0.017;
    const effectTime = timeOverride ?? Date.now() * 0.001;
    if (colorType === 'pixelSort') {
      output.set(input);
      const thresh = psThreshold * 255;
      const minRun = Math.max(2, Math.floor(psMinRun));
      const skip = Math.max(1, Math.floor(psSkip));
      const getSortKey = (r: number, g: number, b: number) => {
        if (psSortBy === 0) return r * 0.299 + g * 0.587 + b * 0.114;
        const [hue, sat, lum] = rgbToHsl(r, g, b);
        if (psSortBy === 1) return hue;
        return sat * 100;
      };
      const processLine = (getIdx: (i: number) => number, len: number, setIdx: (i: number, r: number, g: number, b: number, a: number) => void) => {
        const buf: { key: number; r: number; g: number; b: number; a: number }[] = [];
        for (let i = 0; i < len; i++) {
          const idx = getIdx(i);
          const r = input[idx], g = input[idx + 1], b = input[idx + 2], a = input[idx + 3];
          buf.push({ key: getSortKey(r, g, b), r, g, b, a });
        }
        let start = -1;
        for (let col = 0; col <= len; col++) {
          const key = col < len ? buf[col].key : 0;
          const isBright = col < len && (input[getIdx(col)] * 0.299 + input[getIdx(col) + 1] * 0.587 + input[getIdx(col) + 2] * 0.114) > thresh;
          if (isBright && start < 0) start = col;
          if (!isBright && start >= 0) {
            if (col - start >= minRun) {
              const slice = buf.slice(start, col);
              slice.sort((a, b) => (psDirection === 0 ? a.key - b.key : b.key - a.key));
              for (let k = 0; k < slice.length; k++) setIdx(start + k, slice[k].r, slice[k].g, slice[k].b, slice[k].a);
            }
            start = -1;
          }
        }
      };
      if (psAxis === 0) {
        for (let row = 0; row < h; row += skip) {
          processLine(
            (i) => (row * w + i) * 4,
            w,
            (i, nr, ng, nb, na) => {
              const idx = (row * w + i) * 4;
              output[idx] = nr; output[idx + 1] = ng; output[idx + 2] = nb; output[idx + 3] = na;
            }
          );
        }
      } else {
        for (let col = 0; col < w; col += skip) {
          processLine(
            (i) => (i * w + col) * 4,
            h,
            (i, nr, ng, nb, na) => {
              const idx = (i * w + col) * 4;
              output[idx] = nr; output[idx + 1] = ng; output[idx + 2] = nb; output[idx + 3] = na;
            }
          );
        }
      }
      if (psIntensity < 1) {
        for (let i = 0; i < input.length; i += 4) {
          output[i] = Math.round(input[i] * (1 - psIntensity) + output[i] * psIntensity);
          output[i + 1] = Math.round(input[i + 1] * (1 - psIntensity) + output[i + 1] * psIntensity);
          output[i + 2] = Math.round(input[i + 2] * (1 - psIntensity) + output[i + 2] * psIntensity);
        }
      }
      return;
    }

    const clampIndex = (value: number, max: number) => Math.max(0, Math.min(max, Math.round(value)));
    const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
    const smoothstep = (edge0: number, edge1: number, value: number) => {
      const t = clamp01((value - edge0) / Math.max(1e-6, edge1 - edge0));
      return t * t * (3 - 2 * t);
    };
    const fract = (value: number) => value - Math.floor(value);
    const sampleChannel = (sx: number, sy: number, channel: 0 | 1 | 2) => {
      const ix = clampIndex(sx, w - 1);
      const iy = clampIndex(sy, h - 1);
      return input[(iy * w + ix) * 4 + channel];
    };
    const sampleLuma = (sx: number, sy: number) => {
      const sr = sampleChannel(sx, sy, 0);
      const sg = sampleChannel(sx, sy, 1);
      const sb = sampleChannel(sx, sy, 2);
      return (sr * 0.299 + sg * 0.587 + sb * 0.114) / 255;
    };
    const hash2 = (ix: number, iy: number, seed: number) => {
      const n = Math.sin((ix + seed * 19.19 + seedBias) * 127.1 + (iy + seed * 7.13 - seedBias) * 311.7) * 43758.5453123;
      return n - Math.floor(n);
    };
    const mixUnit = (a: number, b: number, t: number) => a + (b - a) * t;
    const saturateRgb = (rr: number, gg: number, bb: number, amount: number): [number, number, number] => {
      const avg = (rr + gg + bb) / 3;
      return [
        clamp01(avg + (rr - avg) * amount),
        clamp01(avg + (gg - avg) * amount),
        clamp01(avg + (bb - avg) * amount),
      ];
    };
    const filmCurve = (value: number, contrast: number, toe: number, shoulder: number, lift = 0) => {
      const v = clamp01(value + lift);
      const toeMapped = Math.pow(v, Math.max(0.6, 1 - toe * 0.22));
      const shoulderMapped = 1 - Math.pow(1 - toeMapped, 1 + shoulder * 1.55);
      return clamp01((shoulderMapped - 0.5) * contrast + 0.5);
    };
    const tintColor = (hue: number, sat: number, light: number) => hslToRgb((hue + 360) % 360, clamp01(sat), clamp01(light));
    const applyTint = (
      rr: number,
      gg: number,
      bb: number,
      tint: [number, number, number],
      amount: number,
    ): [number, number, number] => ([
      mixUnit(rr, tint[0], amount),
      mixUnit(gg, tint[1], amount),
      mixUnit(bb, tint[2], amount),
    ]);
    const applyBuiltInFilmPreset = (presetId: Exclude<FilmLutPresetId, 'custom'>, rn: number, gn: number, bn: number, lum: number) => {
      const baseContrast = 1 + (xContrast - 0.5) * 0.46;
      const splitBias = xSplit - 0.5;
      const hueBias = xHue * 0.18;
      let rr = rn;
      let gg = gn;
      let bb = bn;

      switch (presetId) {
        case 'kodak2383': {
          rr = filmCurve(rn * 1.05 + gn * 0.05 - bn * 0.025 + 0.012, baseContrast * 1.08, 0.18, 0.34);
          gg = filmCurve(rn * 0.02 + gn * 1.02 + bn * 0.02, baseContrast * 1.02, 0.14, 0.28);
          bb = filmCurve(rn * 0.018 + gn * 0.045 + bn * 0.88 - 0.01, baseContrast * 0.98, 0.1, 0.22);
          const [sr, sg, sb] = tintColor(202 + hueBias, 0.22 + xWarp * 0.2, 0.33);
          const [hr, hg, hb] = tintColor(34 + hueBias * 0.7, 0.26 + xGlow * 0.24, 0.72);
          [rr, gg, bb] = applyTint(rr, gg, bb, [sr, sg, sb], clamp01((1 - lum) * (0.12 + splitBias * 0.18 + xWarp * 0.08)));
          [rr, gg, bb] = applyTint(rr, gg, bb, [hr, hg, hb], clamp01(lum * (0.11 + xGlow * 0.12 - splitBias * 0.05)));
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 1.08 + xDetail * 0.16);
          break;
        }
        case 'fuji400h': {
          rr = filmCurve(rn * 0.98 + gn * 0.04 + bn * 0.008, baseContrast * 0.96, 0.12, 0.2, 0.008);
          gg = filmCurve(rn * 0.014 + gn * 1.05 + bn * 0.032, baseContrast * 0.94, 0.1, 0.18, 0.012);
          bb = filmCurve(rn * 0.05 + gn * 0.016 + bn * 0.96, baseContrast * 0.93, 0.08, 0.16, 0.01);
          const [sr, sg, sb] = tintColor(172 + hueBias, 0.18 + xWarp * 0.14, 0.38);
          const [hr, hg, hb] = tintColor(86 + hueBias * 0.4, 0.08 + xGlow * 0.08, 0.78);
          [rr, gg, bb] = applyTint(rr, gg, bb, [sr, sg, sb], clamp01((1 - lum) * (0.1 + xSplit * 0.12)));
          [rr, gg, bb] = applyTint(rr, gg, bb, [hr, hg, hb], clamp01(lum * (0.06 + xGlow * 0.06)));
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 0.98 + xDetail * 0.08);
          break;
        }
        case 'portra400': {
          rr = filmCurve(rn * 1.03 + gn * 0.04 + 0.008, baseContrast * 0.98, 0.12, 0.22, 0.01);
          gg = filmCurve(rn * 0.016 + gn * 1.02 + bn * 0.018, baseContrast * 0.94, 0.11, 0.19, 0.014);
          bb = filmCurve(rn * 0.025 + gn * 0.02 + bn * 0.92, baseContrast * 0.9, 0.08, 0.16, 0.02);
          const [skinR, skinG, skinB] = tintColor(28 + hueBias * 0.55, 0.2 + xGlow * 0.12, 0.7);
          const [coolR, coolG, coolB] = tintColor(212 + hueBias, 0.1 + xWarp * 0.08, 0.42);
          [rr, gg, bb] = applyTint(rr, gg, bb, [skinR, skinG, skinB], clamp01(lum * (0.1 + xGlow * 0.08)));
          [rr, gg, bb] = applyTint(rr, gg, bb, [coolR, coolG, coolB], clamp01((1 - lum) * (0.05 + xSplit * 0.08)));
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 0.96 + xDetail * 0.06);
          break;
        }
        case 'kodachrome64': {
          rr = filmCurve(rn * 1.08 + gn * 0.04 + 0.01, baseContrast * 1.12, 0.16, 0.32);
          gg = filmCurve(rn * 0.016 + gn * 1.03 + bn * 0.012, baseContrast * 1.06, 0.12, 0.24);
          bb = filmCurve(rn * 0.01 + gn * 0.03 + bn * 0.86 - 0.014, baseContrast * 1.02, 0.08, 0.18);
          const [warmR, warmG, warmB] = tintColor(42 + hueBias * 0.45, 0.28 + xGlow * 0.18, 0.74);
          const [redR, redG, redB] = tintColor(6 + hueBias * 0.4, 0.3 + xWarp * 0.16, 0.56);
          [rr, gg, bb] = applyTint(rr, gg, bb, [warmR, warmG, warmB], clamp01(lum * (0.08 + xGlow * 0.08)));
          [rr, gg, bb] = applyTint(rr, gg, bb, [redR, redG, redB], clamp01(rr * (0.06 + xSplit * 0.08)));
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 1.12 + xDetail * 0.18);
          break;
        }
        case 'bleachedPrint': {
          rr = filmCurve(rn * 1.02 + gn * 0.02 + 0.02, baseContrast * 1.04, 0.2, 0.36, 0.03);
          gg = filmCurve(rn * 0.01 + gn * 0.98 + bn * 0.02, baseContrast, 0.18, 0.3, 0.028);
          bb = filmCurve(rn * 0.024 + gn * 0.02 + bn * 0.9, baseContrast * 0.98, 0.16, 0.24, 0.026);
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 0.72 + xDetail * 0.06);
          const [coolR, coolG, coolB] = tintColor(214 + hueBias, 0.16 + xWarp * 0.08, 0.44);
          [rr, gg, bb] = applyTint(rr, gg, bb, [coolR, coolG, coolB], clamp01((1 - lum) * (0.12 + xSplit * 0.1)));
          break;
        }
        case 'risoPrint': {
          const poster = Math.max(3, Math.round(4 + xPosterize * 0.9));
          rr = Math.round(filmCurve(rn, 1.08, 0.1, 0.18) * poster) / poster;
          gg = Math.round(filmCurve(gn, 1.02, 0.08, 0.16) * poster) / poster;
          bb = Math.round(filmCurve(bn, 0.96, 0.06, 0.14) * poster) / poster;
          const [inkR, inkG, inkB] = tintColor(166 + hueBias, 0.32 + xWarp * 0.16, 0.56);
          const [paperR, paperG, paperB] = tintColor(42 + hueBias * 0.25, 0.08, 0.88);
          [rr, gg, bb] = applyTint(rr, gg, bb, [inkR, inkG, inkB], 0.14 + xGlow * 0.12);
          [rr, gg, bb] = applyTint(rr, gg, bb, [paperR, paperG, paperB], clamp01((1 - lum) * 0.06));
          [rr, gg, bb] = saturateRgb(rr, gg, bb, 1.02 + xDetail * 0.1);
          break;
        }
        case 'sepia':
        default: {
          rr = clamp01(rn * 0.393 + gn * 0.769 + bn * 0.189);
          gg = clamp01(rn * 0.349 + gn * 0.686 + bn * 0.168);
          bb = clamp01(rn * 0.272 + gn * 0.534 + bn * 0.131);
          rr = filmCurve(rr, baseContrast * 0.92, 0.08, 0.14, 0.015);
          gg = filmCurve(gg, baseContrast * 0.9, 0.08, 0.14, 0.012);
          bb = filmCurve(bb, baseContrast * 0.88, 0.06, 0.1, 0.008);
          break;
        }
      }

      if (xGlow > 0.5) {
        const halation = Math.pow(clamp01(lum), 1.55) * (xGlow - 0.5) * 0.12;
        rr = clamp01(rr + halation);
        gg = clamp01(gg + halation * 0.48);
        bb = clamp01(bb + halation * 0.18);
      }
      if (xGrain > 0.24) {
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.4)), Math.floor(y * (1 + xGrain * 3.4)), 613) - 0.5) * (xGrain - 0.24) * 0.045;
        rr = clamp01(rr + grain * 1.08);
        gg = clamp01(gg + grain * 0.9);
        bb = clamp01(bb + grain * 1.14);
      }
      return [rr, gg, bb] as const;
    };
    const [duotoneShadowR, duotoneShadowG, duotoneShadowB] = hexToRgb01(duotoneShadowColor);
    const [duotoneHighlightR, duotoneHighlightG, duotoneHighlightB] = hexToRgb01(duotoneHighlightColor);
    for (let i = 0; i < input.length; i += 4) {
      const x = (i / 4) % w;
      const y = Math.floor((i / 4) / w);
      const r = input[i];
      const g = input[i + 1];
      const b = input[i + 2];
      const a = input[i + 3];
      
      let newR = r, newG = g, newB = b;
      
      if (colorType === 'kaleidoscope') {
        const centerX = w * kalCenterX;
        const centerY = h * kalCenterY;
        const scale = Math.max(0.05, kalScale);
        const rot = (kalRotation + kalOffset * 0.35) * (Math.PI / 180);
        const dx = (x - centerX) / Math.max(1, Math.min(w, h));
        const dy = (y - centerY) / Math.max(1, Math.min(w, h));
        const u = (dx * Math.cos(rot) - dy * Math.sin(rot)) * scale;
        const v = (dx * Math.sin(rot) + dy * Math.cos(rot)) * scale;
        const folds = Math.max(2, Math.round(kalSegments));
        const reflections = Math.max(1, Math.round(kalReflections));
        const distortion = Math.max(0, kalDistortion);
        const foldX = Math.abs(fract(u * folds + kalOffset * 0.01) - 0.5) * 2;
        const foldY = Math.abs(fract(v * (1 + reflections * 0.22) - kalOffset * 0.007) - 0.5) * 2;
        const ridge = clamp01(1 - Math.pow(Math.min(foldX, foldY), 0.42 + distortion * 0.9));
        const groove = Math.sin((u + v) * (12 + reflections * 3.4) + rot * 2.2);
        const mode = kalMirrorType % 5;
        const modeWarp =
          mode === 0 ? groove :
          mode === 1 ? Math.sin((u - v) * (18 + folds * 1.4) + rot * 1.2) :
          mode === 2 ? Math.cos((u * 0.8 + v * 1.4) * (16 + reflections * 2.2) - rot * 1.6) :
          mode === 3 ? Math.sin(Math.atan2(v, u) * (4 + reflections) + Math.hypot(u, v) * (22 + folds * 1.1)) :
          Math.cos((u * v) * (70 + folds * 8) + rot);
        const disp = (ridge - 0.5 + modeWarp * 0.35) * (2 + distortion * 38);
        const chroma = (kalColorShift / 180) * (0.8 + ridge * 1.8);
        const sxR = x + disp * (1 + chroma * 0.4);
        const syR = y - disp * (0.25 + modeWarp * 0.2);
        const sxG = x + disp * 0.45;
        const syG = y - disp * 0.12;
        const sxB = x - disp * (0.9 + chroma * 0.45);
        const syB = y + disp * (0.2 + modeWarp * 0.22);
        let rr = sampleChannel(sxR, syR, 0);
        let rg = sampleChannel(sxG, syG, 1);
        let rb = sampleChannel(sxB, syB, 2);
        const [hh, hs, hl] = rgbToHsl(rr, rg, rb);
        const hueShift = kalColorShift + ridge * (24 + reflections * 4) + modeWarp * 22;
        const sat = clamp01(hs * (0.88 + distortion * 0.44) + ridge * 0.22);
        const lum = clamp01(hl * (0.86 + distortion * 0.28) + ridge * 0.12);
        const [cr, cg, cb] = hslToRgb((hh + hueShift + 360) % 360, sat, lum);
        const blend = clamp01(0.38 + ridge * 0.44);
        rr = rr * (1 - blend) + cr * blend;
        rg = rg * (1 - blend) + cg * blend;
        rb = rb * (1 - blend) + cb * blend;
        newR = Math.round(rr);
        newG = Math.round(rg);
        newB = Math.round(rb);
      } else if (colorType === 'glitch') {
        // Glitch: RGB shift, noise, scan lines, block distortion
        const time = effectTime * glSpeed;
        const noise = (Math.sin(x * 12.9898 + y * 78.233 + time) * 43758.5453) % 1;
        
        // RGB channel shift
        const shift = Math.floor(glRGBShift * glIntensity);
        let rIdx = Math.max(0, Math.min(w - 1, x + shift));
        let gIdx = Math.max(0, Math.min(w - 1, x));
        let bIdx = Math.max(0, Math.min(w - 1, x - shift));
        
        // Block distortion
        const blockX = Math.floor(x / glBlockSize) * glBlockSize;
        const blockY = Math.floor(y / glBlockSize) * glBlockSize;
        const blockNoise = (Math.sin(blockX * 0.1 + blockY * 0.1 + time) * 1000) % 1;
        if (blockNoise > 0.7) {
          rIdx = Math.max(0, Math.min(w - 1, blockX + Math.floor(blockNoise * glBlockSize)));
          bIdx = Math.max(0, Math.min(w - 1, blockX - Math.floor(blockNoise * glBlockSize)));
        }
        
        const rVal = input[(y * w + rIdx) * 4];
        const gVal = input[(y * w + gIdx) * 4 + 1];
        const bVal = input[(y * w + bIdx) * 4 + 2];
        
        // Noise
        const noiseAmount = (noise - 0.5) * glNoise * 255;
        newR = rVal + noiseAmount;
        newG = gVal + noiseAmount;
        newB = bVal + noiseAmount;
        
        // Scan lines
        if (Math.floor(y) % 2 === 0 && glScanLines > 0) {
          const scanIntensity = glScanLines * glIntensity;
          newR = newR * (1 - scanIntensity * 0.3);
          newG = newG * (1 - scanIntensity * 0.3);
          newB = newB * (1 - scanIntensity * 0.3);
        }
        
        // Blend with original
        newR = Math.round(r * (1 - glIntensity) + Math.max(0, Math.min(255, newR)) * glIntensity);
        newG = Math.round(g * (1 - glIntensity) + Math.max(0, Math.min(255, newG)) * glIntensity);
        newB = Math.round(b * (1 - glIntensity) + Math.max(0, Math.min(255, newB)) * glIntensity);
      } else if (colorType === 'prism') {
        const angle = prAngle * Math.PI / 180;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const axis = nx * Math.cos(angle) + ny * Math.sin(angle);
        const radial = Math.sqrt(nx * nx + ny * ny);
        const waveA = Math.sin(axis * (18 + prSpread * 130) + prOffset * 0.05);
        const waveB = Math.cos(radial * (26 + prBlur * 110) - prOffset * 0.03 + waveA * 1.8);
        const interference = clamp01((waveA * 0.5 + waveB * 0.5) * 0.48 + 0.52);
        const split = prChromatic * (2 + prSpread * 22) * (0.45 + radial * 1.2);
        const rr = sampleChannel(x - split * Math.cos(angle), y - split * Math.sin(angle), 0);
        const rg = sampleChannel(x, y, 1);
        const rb = sampleChannel(x + split * Math.cos(angle), y + split * Math.sin(angle), 2);
        const [hue, sat, lum] = rgbToHsl(rr, rg, rb);
        const hueShift = interference * (180 + prChromatic * 120) + prOffset * 0.3;
        const targetHue = (hue + hueShift + 360) % 360;
        const targetSat = clamp01(sat * (0.72 + prSpread * 0.55) + interference * 0.26);
        const targetLum = clamp01(lum * (0.82 + (1 - prBlur) * 0.3) + interference * 0.14);
        const [ir, ig, ib] = hslToRgb(targetHue, targetSat, targetLum);
        const blurMix = clamp01(prBlur * 0.65);
        const outR = ir * (1 - blurMix) + rr * blurMix;
        const outG = ig * (1 - blurMix) + rg * blurMix;
        const outB = ib * (1 - blurMix) + rb * blurMix;
        newR = Math.round(r * (1 - prIntensity) + outR * prIntensity);
        newG = Math.round(g * (1 - prIntensity) + outG * prIntensity);
        newB = Math.round(b * (1 - prIntensity) + outB * prIntensity);
      } else if (colorType === 'filmBurn') {
        const cx = w * fbLeakX;
        const cy = h * fbLeakY;
        const dx = x - cx;
        const dy = y - cy;
        const angle = Math.atan2(dy, dx);
        const dist = Math.hypot(dx, dy) / Math.max(1, Math.hypot(w, h));
        const phase = fbBurnHue * (Math.PI / 180);
        const warpA = Math.sin(angle * (3 + fbBurnAmount * 11) + phase + dist * (26 + fbVignette * 80));
        const warpB = Math.cos((x * 0.012 - y * 0.01) * (6 + fbFade * 18) - phase * 1.2);
        const warp = (warpA * 0.62 + warpB * 0.38) * (0.8 + fbBurnAmount * 12);
        const radialPush = (0.25 + fbVignette * 1.25) * dist * (1 + fbFade * 1.1);
        const tanX = -dy / Math.max(1, Math.hypot(dx, dy));
        const tanY = dx / Math.max(1, Math.hypot(dx, dy));
        const rx = x + dx * radialPush * 0.35 + tanX * warp * (1.05 + fbFade * 0.8);
        const ry = y + dy * radialPush * 0.35 + tanY * warp * (1.05 + fbFade * 0.8);
        const gx = x + dx * radialPush * 0.18 + tanX * warp * 0.45;
        const gy = y + dy * radialPush * 0.18 + tanY * warp * 0.45;
        const bx = x - dx * radialPush * 0.28 - tanX * warp * (0.9 + fbFade * 0.9);
        const by = y - dy * radialPush * 0.28 - tanY * warp * (0.9 + fbFade * 0.9);
        const sr = sampleChannel(rx, ry, 0);
        const sg = sampleChannel(gx, gy, 1);
        const sb = sampleChannel(bx, by, 2);
        const [hh, hs, hl] = rgbToHsl(sr, sg, sb);
        const hue = (hh + fbBurnHue * 0.45 + warpA * 24 + dist * 120 + 360) % 360;
        const sat = clamp01(hs * (0.74 + fbBurnAmount * 0.64) + fbVignette * 0.18);
        const lig = clamp01(hl * (0.82 + (1 - fbFade) * 0.26) + warpB * 0.04);
        const [cr, cg, cb] = hslToRgb(hue, sat, lig);
        const edgeGate = clamp01(1 - dist * (0.5 + fbVignette * 1.35));
        const keep = clamp01(0.18 + fbFade * 0.5);
        const outR = (cr * edgeGate + sr * (1 - edgeGate) + warp * 2.2) * (1 - keep) + r * keep;
        const outG = (cg * edgeGate + sg * (1 - edgeGate) + warp * 1.5) * (1 - keep) + g * keep;
        const outB = (cb * edgeGate + sb * (1 - edgeGate) + warp * 3.1) * (1 - keep) + b * keep;
        const amount = clamp01(0.22 + fbBurnAmount * 0.78);
        newR = Math.round(r * (1 - amount) + Math.max(0, Math.min(255, outR)) * amount);
        newG = Math.round(g * (1 - amount) + Math.max(0, Math.min(255, outG)) * amount);
        newB = Math.round(b * (1 - amount) + Math.max(0, Math.min(255, outB)) * amount);
      } else if (colorType === 'aurora') {
        const phase = auFlow * Math.PI * 2;
        const nx = x / Math.max(1, w - 1);
        const ny = y / Math.max(1, h - 1);
        const bandFreq = 12 + auScale * 180;
        const scanA = Math.sin((ny * bandFreq + nx * (3 + auSoftness * 14)) * Math.PI * 2 + phase);
        const scanB = Math.cos((ny * (bandFreq * 0.58) - nx * (5 + auSoftness * 18)) * Math.PI * 2 - phase * 0.7);
        const weave = Math.sin((nx * (20 + auScale * 80) + ny * (7 + auSoftness * 24)) + phase * 1.3);
        const interlace = clamp01((scanA * 0.46 + scanB * 0.38 + weave * 0.16) * 0.5 + 0.5);
        const stripeMask = smoothstep(0.12, 0.88, Math.abs(scanA) * (0.62 + auSoftness * 0.68));
        const drift = (scanA * 0.9 + weave * 0.4) * (2 + auFlow * 26) * (0.18 + stripeMask * 1.12);
        const chromaOffset = (0.5 + auSoftness * 6.2) * stripeMask;
        const sr = sampleChannel(x + drift + chromaOffset, y + scanB * 1.4, 0);
        const sg = sampleChannel(x + drift * 0.45, y + scanB * 0.6, 1);
        const sb = sampleChannel(x + drift - chromaOffset, y - scanB * 1.25, 2);
        const [baseHue, baseSat, baseLum] = rgbToHsl(sr, sg, sb);
        const paletteHue = (auHue1 + (auHue2 - auHue1) * interlace + baseHue * 0.18 + stripeMask * 34 + 360) % 360;
        const paletteSat = clamp01(baseSat * (0.68 + stripeMask * 0.46) + 0.14 + auSoftness * 0.14);
        const phosphor = 0.78 + 0.22 * Math.sin((y + phase * 20) * (0.16 + auScale * 0.14));
        const paletteLum = clamp01((0.1 + baseLum * 0.52 + interlace * 0.3 + stripeMask * 0.16) * phosphor);
        const [pr, pg, pb] = hslToRgb(paletteHue, paletteSat, paletteLum);
        const scanMix = 1 - stripeMask * (0.16 + auSoftness * 0.22);
        const outR = pr * scanMix + sr * (1 - scanMix);
        const outG = pg * scanMix + sg * (1 - scanMix);
        const outB = pb * scanMix + sb * (1 - scanMix);
        const amount = auIntensity * (0.26 + stripeMask * 0.74);
        newR = Math.round(r * (1 - amount) + outR * amount);
        newG = Math.round(g * (1 - amount) + outG * amount);
        newB = Math.round(b * (1 - amount) + outB * amount);
      } else if (colorType === 'guilloche') {
        // Guilloche: Decorative interweaving pattern based on GLSL shader
        const PI = Math.PI;
        const levels = 3.0;
        const baseAngle = PI / levels;
        const spacing = 0.005 + 0.015 * (guScale / 100);
        const frequency = 20.0 + 40.0 * (guFrequency / 100);
        const height = 0.001 + 0.005 * (guAmplitude / 100);
        const width = 0.005 + 0.020 * (guWidth / 100);
        const alias = 0.002;
        const bright = 1.2;
        const dist = 0.2;
        const mix = guMix / 100;
        const angle = guAngle * PI / 180;
        const contrastThreshold = 0.4 + 0.4 * (guContrast / 100);
        
        // Color parameters
        const colorHue = guColorHue;
        const colorSaturation = guColorSaturation / 100;
        const colorBrightness = guColorBrightness / 100;
        
        // Normalized coordinates (0 to 1)
        const uvx = x / w;
        const uvy = 1.0 - (y / h);
        
        // Get texture value (luminance)
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255.0;
        const t = lum;
        
        let result = 0.0;
        
        // Rotate function
        const rotate2d = (a: number, u: [number, number]): [number, number] => {
          const cosA = Math.cos(a);
          const sinA = Math.sin(a);
          return [
            cosA * u[0] - sinA * u[1],
            sinA * u[0] + cosA * u[1]
          ];
        };
        
        // Apply base rotation
        let nuv: [number, number] = [uvx - 0.5, uvy - 0.5];
        nuv = rotate2d(angle, nuv);
        nuv[0] += 0.5;
        nuv[1] += 0.5;
        
        // Diagonal waves for each level
        for (let i = 0; i < levels; i++) {
          // Rotate UV coordinates
          const rotAngle = baseAngle + baseAngle * i;
          let levelUV: [number, number] = [nuv[0] - 0.5, nuv[1] - 0.5];
          levelUV = rotate2d(rotAngle, levelUV);
          levelUV[0] += 0.5;
          levelUV[1] += 0.5;
          
          // Calculate wave
          const wave = Math.sin(levelUV[0] * frequency) * height;
          const xPos = (spacing / 2.0) + wave;
          const yPos = spacing - (levelUV[1] % spacing);
          
          // Wave lines
          const line = width * (1.0 - (t * bright) - (i * dist));
          const distFromLine = Math.abs(xPos - yPos);
          
          // Smoothstep equivalent
          const waves = distFromLine < line ? 
            (distFromLine > line - alias ? 
              (line - distFromLine) / alias : 
              1.0) : 
            (distFromLine < line + alias ? 
              (1.0 - (distFromLine - line) / alias) : 
              0.0);
          
          result += waves;
        }
        
        result /= levels;
        
        // Increase contrast (smoothstep equivalent)
        const contrastRange = 1.0 - contrastThreshold;
        result = result < contrastThreshold ? 0 : (result > 1.0 ? 1.0 : (result - contrastThreshold) / contrastRange);
        
        // Invert result so pattern is light on dark background
        result = 1.0 - result;
        
        // Apply color based on HSL
        const [baseR, baseG, baseB] = hslToRgb(colorHue, colorSaturation, colorBrightness);
        const patternIntensity = result;
        
        // Mix pattern color with base color
        const patternR = baseR * patternIntensity;
        const patternG = baseG * patternIntensity;
        const patternB = baseB * patternIntensity;
        
        // Blend with original
        newR = Math.round(r * (1 - mix) + patternR * mix);
        newG = Math.round(g * (1 - mix) + patternG * mix);
        newB = Math.round(b * (1 - mix) + patternB * mix);
      } else if (colorType === 'crt') {
        // CRT: Authentic CRT monitor effect based on GLSL shader
        const time = effectTime;
        const mix = crtMix / 100;
        const distortionAmount = crtDistortion / 100;
        const brightnessAmount = 1.0 + 2.0 * (crtBrightness / 100);
        const scanlineAmount = crtScanline / 100;
        const vignetteAmount = crtVignette / 100;
        const flickerAmount = crtFlicker / 100;
        
        // Normalized coordinates (0 to 1)
        const qx = x / w;
        const qy = y / h;
        
        // Curve function - barrel distortion
        let uvx = (qx - 0.5) * 2.0;
        let uvy = (qy - 0.5) * 2.0;
        uvx *= 1.0 + 0.2 * distortionAmount;
        uvy *= 1.0 + 0.2 * distortionAmount;
        uvx *= 1.0 + Math.pow(Math.abs(uvy) / 5.0, 2.0) * distortionAmount;
        uvy *= 1.0 + Math.pow(Math.abs(uvx) / 4.0, 2.0) * distortionAmount;
        uvx = (uvx / 2.0) + 0.5;
        uvy = (uvy / 2.0) + 0.5;
        uvx = uvx * (0.92 + 0.08 * (1 - distortionAmount)) + 0.04 * distortionAmount;
        uvy = uvy * (0.92 + 0.08 * (1 - distortionAmount)) + 0.04 * distortionAmount;
        
        // Check bounds
        if (uvx < 0.0 || uvx > 1.0 || uvy < 0.0 || uvy > 1.0) {
          newR = 0; newG = 0; newB = 0;
        } else {
          // Chromatic aberration with scanline wobble
          const wobble = Math.sin(0.3 * time + uvy * 21.0) * Math.sin(0.7 * time + uvy * 29.0) * Math.sin(0.3 + 0.33 * time + uvy * 31.0) * 0.0017;
          
          // Sample RGB channels with offsets
          const sampleX = Math.max(0, Math.min(w - 1, Math.floor(uvx * w)));
          const sampleY = Math.max(0, Math.min(h - 1, Math.floor(uvy * h)));
          
          const rX = Math.max(0, Math.min(w - 1, Math.floor((uvx + wobble + 0.001) * w)));
          const rY = Math.max(0, Math.min(h - 1, Math.floor((uvy + 0.001) * h)));
          const gX = Math.max(0, Math.min(w - 1, Math.floor((uvx + wobble) * w)));
          const gY = Math.max(0, Math.min(h - 1, Math.floor((uvy - 0.002) * h)));
          const bX = Math.max(0, Math.min(w - 1, Math.floor((uvx + wobble - 0.002) * w)));
          const bY = Math.max(0, Math.min(h - 1, Math.floor(uvy * h)));
          
          let colR = input[(rY * w + rX) * 4] / 255.0 + 0.05;
          let colG = input[(gY * w + gX) * 4 + 1] / 255.0 + 0.05;
          let colB = input[(bY * w + bX) * 4 + 2] / 255.0 + 0.05;
          
          // Additional chromatic samples
          const rX2 = Math.max(0, Math.min(w - 1, Math.floor((0.75 * (wobble + 0.025) + uvx + 0.001) * w)));
          const rY2 = Math.max(0, Math.min(h - 1, Math.floor((0.75 * (-0.027) + uvy + 0.001) * h)));
          const gX2 = Math.max(0, Math.min(w - 1, Math.floor((0.75 * (wobble - 0.022) + uvx) * w)));
          const gY2 = Math.max(0, Math.min(h - 1, Math.floor((0.75 * (-0.02) + uvy - 0.002) * h)));
          const bX2 = Math.max(0, Math.min(w - 1, Math.floor((0.75 * (wobble - 0.02) + uvx - 0.002) * w)));
          const bY2 = Math.max(0, Math.min(h - 1, Math.floor((0.75 * (-0.018) + uvy) * h)));
          
          colR += 0.08 * (input[(rY2 * w + rX2) * 4] / 255.0);
          colG += 0.05 * (input[(gY2 * w + gX2) * 4 + 1] / 255.0);
          colB += 0.08 * (input[(bY2 * w + bX2) * 4 + 2] / 255.0);
          
          // Color curve
          colR = Math.max(0, Math.min(1, colR * 0.6 + 0.4 * colR * colR * 1.0));
          colG = Math.max(0, Math.min(1, colG * 0.6 + 0.4 * colG * colG * 1.0));
          colB = Math.max(0, Math.min(1, colB * 0.6 + 0.4 * colB * colB * 1.0));
          
          // Vignette
          const vig = 0.0 + 1.0 * 16.0 * uvx * uvy * (1.0 - uvx) * (1.0 - uvy);
          const vigFactor = Math.pow(vig, 0.3);
          const vigBlend = 1.0 - vignetteAmount * (1.0 - vigFactor);
          colR *= vigBlend;
          colG *= vigBlend;
          colB *= vigBlend;
          
          // Color tint
          colR *= 0.95;
          colG *= 1.05;
          colB *= 0.95;
          
          // Brightness
          colR *= brightnessAmount;
          colG *= brightnessAmount;
          colB *= brightnessAmount;
          
          // Scanlines
          const scans = Math.max(0, Math.min(1, 0.35 + 0.35 * Math.sin(3.5 * time + uvy * h * 1.5)));
          const s = Math.pow(scans, 1.7);
          const scanlineFactor = 0.4 + 0.7 * s;
          const scanlineBlend = 1.0 - scanlineAmount * (1.0 - scanlineFactor);
          colR *= scanlineBlend;
          colG *= scanlineBlend;
          colB *= scanlineBlend;
          
          // Flicker
          const flicker = 1.0 + 0.01 * Math.sin(110.0 * time) * flickerAmount;
          colR *= flicker;
          colG *= flicker;
          colB *= flicker;
          
          // Vertical scanlines
          const verticalScan = 1.0 - 0.65 * Math.max(0, Math.min(1, (x % 2.0 - 1.0) * 2.0));
          colR *= verticalScan;
          colG *= verticalScan;
          colB *= verticalScan;
          
          // Convert back to 0-255 and apply style variations
          let nr = colR * 255;
          let ng = colG * 255;
          let nb = colB * 255;
          
          // Apply CRT style variations
          if (crtStyle === 1) {
            nr = Math.min(255, nr * 1.1);
            ng = Math.min(255, ng * 1.05);
            nb = Math.min(255, nb * 0.95);
          } else if (crtStyle === 2) {
            nr = Math.min(255, nr * 0.95);
            ng = Math.min(255, ng * 1.0);
            nb = Math.min(255, nb * 1.1);
          } else if (crtStyle === 3) {
            nr = Math.max(0, Math.min(255, (nr - 128) * 1.3 + 128));
            ng = Math.max(0, Math.min(255, (ng - 128) * 1.3 + 128));
            nb = Math.max(0, Math.min(255, (nb - 128) * 1.3 + 128));
          } else if (crtStyle === 4) {
            const [h, s, l] = rgbToHsl(nr, ng, nb);
            const [hr, hg, hb] = hslToRgb((h + 10) % 360, s * 0.9, l * 0.95);
            nr = hr;
            ng = hg;
            nb = hb;
          }
          
          // Blend with original
          newR = Math.round(r * (1 - mix) + Math.max(0, Math.min(255, nr)) * mix);
          newG = Math.round(g * (1 - mix) + Math.max(0, Math.min(255, ng)) * mix);
          newB = Math.round(b * (1 - mix) + Math.max(0, Math.min(255, nb)) * mix);
        }
      } else if (colorType === 'sketch') {
        // Sketch: Hand-drawn sketch effect with edge detection and hatching
        const time = effectTime;
        const edgeWidth = skEdgeWidth / 100;
        const hatchingAmount = skHatching / 100;
        const noiseAmount = skNoise / 100;
        const contrastAmount = skContrast / 100;
        const intensity = skIntensity / 100;
        
        // Edge detection using Sobel operator
        let edgeX = 0, edgeY = 0;
        const sobelX = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]];
        const sobelY = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]];
        
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const idx2 = (ny * w + nx) * 4;
              const lum = (input[idx2] * 0.299 + input[idx2 + 1] * 0.587 + input[idx2 + 2] * 0.114) / 255;
              edgeX += lum * sobelX[dy + 1][dx + 1];
              edgeY += lum * sobelY[dy + 1][dx + 1];
            }
          }
        }
        
        const edgeStrength = Math.sqrt(edgeX * edgeX + edgeY * edgeY);
        const edge = edgeStrength > edgeWidth ? 1.0 : 0.0;
        
        // Get luminance
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const diffuse = 1.0 - lum;
        
        // Hatching pattern (cross-hatching)
        const rand1 = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const rand2 = (Math.sin(x * 78.233 + y * 12.9898) * 43758.5453) % 1;
        const xs = (rand1 * 0.1 + 0.9);
        const ys = (rand2 * 0.1 + 0.9);
        
        const hatching1 = Math.max(0, Math.min(1, 
          (Math.sin(x * xs * (170.0 + rand1 * 30.0) + y * ys * (110.0 + rand2 * 30.0)) * 0.5 + 0.5) - diffuse
        ));
        const hatching2 = Math.max(0, Math.min(1,
          (Math.sin(x * xs * (-110.0 + rand1 * 30.0) + y * ys * (170.0 + rand2 * 30.0)) * 0.5 + 0.5) - diffuse - 0.4
        ));
        const hatching = Math.max(hatching1, hatching2) * hatchingAmount;
        
        // Noise for hand-drawn effect
        const noise = ((Math.sin(x * 12.9898 + y * 78.233 + time) * 43758.5453) % 1) * noiseAmount;
        const jitterX = (Math.sin(x * 3.1 + y * 8.7 + time) * 43758.5453) % 1;
        const jitterY = (Math.sin(x * 1.1 + y * 6.7 + time) * 43758.5453) % 1;
        
        // Combine edge, hatching, and noise
        const sketchValue = Math.min(1.0, edge + hatching + noise);
        
        // Apply contrast
        const contrast = 0.5 + contrastAmount;
        const adjustedValue = Math.pow(sketchValue, 1.0 / contrast);
        
        // Paper color (warm white)
        const paperR = 255;
        const paperG = 230;
        const paperB = 204;
        
        // Mix with paper color
        const sketchR = paperR * (1.0 - adjustedValue * 0.5);
        const sketchG = paperG * (1.0 - adjustedValue * 0.5);
        const sketchB = paperB * (1.0 - adjustedValue * 0.5);
        
        // Blend with original
        newR = Math.round(r * (1 - intensity) + sketchR * intensity);
        newG = Math.round(g * (1 - intensity) + sketchG * intensity);
        newB = Math.round(b * (1 - intensity) + sketchB * intensity);
      } else if (colorType === 'voronoi') {
        const cellSize = Math.max(7, Math.sqrt((w * h) / Math.max(8, voCells)));
        const jitter = 0.12 + voJitter * 0.85;
        const gx = Math.floor(x / cellSize);
        const gy = Math.floor(y / cellSize);
        let nearest = Number.POSITIVE_INFINITY;
        let second = Number.POSITIVE_INFINITY;
        let seedX = x;
        let seedY = y;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const cellX = gx + ox;
            const cellY = gy + oy;
            const rx = hash2(cellX, cellY, 1);
            const ry = hash2(cellX, cellY, 2);
            const px = (cellX + 0.5 + (rx - 0.5) * jitter) * cellSize;
            const py = (cellY + 0.5 + (ry - 0.5) * jitter) * cellSize;
            const d = (x - px) * (x - px) + (y - py) * (y - py);
            if (d < nearest) {
              second = nearest;
              nearest = d;
              seedX = px;
              seedY = py;
            } else if (d < second) {
              second = d;
            }
          }
        }
        const sampleR = sampleChannel(seedX, seedY, 0);
        const sampleG = sampleChannel(seedX, seedY, 1);
        const sampleB = sampleChannel(seedX, seedY, 2);
        const edgeDistance = Math.sqrt(Math.max(0, second)) - Math.sqrt(Math.max(0, nearest));
        const edgeWidth = (0.8 + voEdgeSoft * 2.6) * (cellSize * 0.13);
        const edgeFactor = Math.max(0, Math.min(1, edgeDistance / (edgeWidth + 1e-4)));

        const modeMix = voColorMode === 0 ? 1 : voColorMode === 1 ? 0.55 : edgeFactor;
        const cellR = sampleR * modeMix + r * (1 - modeMix);
        const cellG = sampleG * modeMix + g * (1 - modeMix);
        const cellB = sampleB * modeMix + b * (1 - modeMix);
        const blendedR = cellR * (1 - voBlend) + ((cellR + r) * 0.5) * voBlend;
        const blendedG = cellG * (1 - voBlend) + ((cellG + g) * 0.5) * voBlend;
        const blendedB = cellB * (1 - voBlend) + ((cellB + b) * 0.5) * voBlend;
        const edgeLift = 0.85 + edgeFactor * 0.22;

        newR = Math.round(r * (1 - voIntensity) + Math.min(255, blendedR * edgeLift) * voIntensity);
        newG = Math.round(g * (1 - voIntensity) + Math.min(255, blendedG * edgeLift) * voIntensity);
        newB = Math.round(b * (1 - voIntensity) + Math.min(255, blendedB * edgeLift) * voIntensity);
      } else if (colorType === 'liquidChroma') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const angleRad = lcAngle * Math.PI / 180;
        const baseDirX = Math.cos(angleRad);
        const baseDirY = Math.sin(angleRad);
        const scale = 8 + lcScale * 42;
        const wave1 = Math.sin((nx + ny * 0.72) * scale + lcSwirl * 2.1);
        const wave2 = Math.cos((ny - nx * 0.58) * (scale * 0.85) + lcSwirl * 3.4);
        const turbulence = lcTurbulence * (wave1 * 0.62 + wave2 * 0.38);
        const radial = Math.sqrt(nx * nx + ny * ny);
        const swirlGain = lcSwirl * Math.max(0, 1 - radial * 1.6);
        const swirlX = -ny * swirlGain * 18;
        const swirlY = nx * swirlGain * 18;
        const visc = 0.55 + lcViscosity * 1.25;
        const lumBias = Math.pow(lum, 0.6 + lcViscosity * 0.9);
        const flowDistance = (6 + lcFlow * 34) * (0.45 + lumBias * visc);
        const flowX = (baseDirX + turbulence * 1.6) * flowDistance + swirlX;
        const flowY = (baseDirY + turbulence * 1.2) * flowDistance + swirlY;
        const chromaOffset = lcChromatic * (1.5 + lcFlow * 3.5);

        const sampledR = sampleChannel(x + flowX - chromaOffset, y + flowY, 0);
        const sampledG = sampleChannel(x + flowX, y + flowY, 1);
        const sampledB = sampleChannel(x + flowX + chromaOffset, y + flowY, 2);
        const preserveDetail = 0.18 + lcViscosity * 0.26;
        const liquidR = sampledR * (1 - preserveDetail) + r * preserveDetail;
        const liquidG = sampledG * (1 - preserveDetail) + g * preserveDetail;
        const liquidB = sampledB * (1 - preserveDetail) + b * preserveDetail;

        newR = Math.round(r * (1 - lcIntensity) + liquidR * lcIntensity);
        newG = Math.round(g * (1 - lcIntensity) + liquidG * lcIntensity);
        newB = Math.round(b * (1 - lcIntensity) + liquidB * lcIntensity);
      } else if (colorType === 'fluidMorph') {
        const angleRad = fmAngle * Math.PI / 180;
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const scale = 12 + fmScale * 48;
        const fieldA = Math.sin((nx * Math.cos(angleRad) + ny * Math.sin(angleRad)) * scale * 1.4);
        const fieldB = Math.cos((ny * Math.cos(angleRad) - nx * Math.sin(angleRad)) * scale * 1.1);
        const curl = Math.sin((nx + ny) * scale * 0.9) + Math.cos((ny - nx) * scale * 1.3);
        const visc = 0.35 + fmViscosity * 1.15;
        const lumBias = Math.pow(lum, 0.75 + fmViscosity * 0.6);
        const displacement = (4 + fmStrength * 34) * (0.35 + lumBias * visc);
        const noiseX = (fieldA * 0.6 + curl * 0.25) * fmTurbulence * 18;
        const noiseY = (fieldB * 0.6 - curl * 0.25) * fmTurbulence * 18;
        const dx = Math.cos(angleRad) * displacement + noiseX;
        const dy = Math.sin(angleRad) * displacement + noiseY;
        const leadR = sampleChannel(x + dx, y + dy, 0);
        const leadG = sampleChannel(x + dx, y + dy, 1);
        const leadB = sampleChannel(x + dx, y + dy, 2);
        const trailR = sampleChannel(x - dx * 0.35, y - dy * 0.35, 0);
        const trailG = sampleChannel(x - dx * 0.35, y - dy * 0.35, 1);
        const trailB = sampleChannel(x - dx * 0.35, y - dy * 0.35, 2);
        const morphedR = leadR * 0.72 + trailR * 0.28;
        const morphedG = leadG * 0.72 + trailG * 0.28;
        const morphedB = leadB * 0.72 + trailB * 0.28;

        newR = Math.round(r * (1 - fmIntensity) + morphedR * fmIntensity);
        newG = Math.round(g * (1 - fmIntensity) + morphedG * fmIntensity);
        newB = Math.round(b * (1 - fmIntensity) + morphedB * fmIntensity);
      } else if (colorType === 'hologram') {
        const nx = x / Math.max(1, w - 1);
        const ny = y / Math.max(1, h - 1);
        const scanFreq = 16 + hgScanDensity * 118;
        const scan = 0.65 + 0.35 * Math.sin((ny * scanFreq + nx * hgTilt * 5.5) * Math.PI * 2);
        const scanGlow = 0.78 + scan * (0.22 + hgScanDensity * 0.14);
        const chromShift = (0.5 + 1.5 * Math.abs(Math.sin((nx + ny * hgTilt) * Math.PI * 2))) * hgChromatic * 5;
        const rV = sampleChannel(x - chromShift, y, 0);
        const gV = sampleChannel(x, y, 1);
        const bV = sampleChannel(x + chromShift, y, 2);
        const noise = (hash2(x, y, 5) - 0.5) * hgNoise * 70;
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const thresholdGate = Math.max(0, Math.min(1, (lum - hgThreshold) * 3.2 + 0.5));
        const tintMix = 0.14 + hgIntensity * 0.24;
        const holoR = (rV * (1 - tintMix) + 96 * tintMix) * scanGlow + noise;
        const holoG = (gV * (1 - tintMix) + 220 * tintMix) * scanGlow + noise * 0.65;
        const holoB = (bV * (1 - tintMix) + 255 * tintMix) * scanGlow + noise * 0.5;
        const litR = holoR + thresholdGate * (22 + hgChromatic * 18);
        const litG = holoG + thresholdGate * (14 + hgChromatic * 12);
        const litB = holoB + thresholdGate * (38 + hgChromatic * 26);

        newR = Math.round(r * (1 - hgIntensity) + Math.max(0, Math.min(255, litR)) * hgIntensity);
        newG = Math.round(g * (1 - hgIntensity) + Math.max(0, Math.min(255, litG)) * hgIntensity);
        newB = Math.round(b * (1 - hgIntensity) + Math.max(0, Math.min(255, litB)) * hgIntensity);
      } else if (colorType === 'pixelStretch') {
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const thresholdSpan = Math.max(0.03, 1 - pxThreshold);
        const maskRaw = Math.max(0, (lum - pxThreshold) / thresholdSpan);
        const mask = Math.pow(maskRaw, 0.55 + (1 - pxFalloff) * 1.45);
        const angleRad = pxAngle * Math.PI / 180;
        const dirX = Math.cos(angleRad);
        const dirY = Math.sin(angleRad);
        const stretchLength = mask * (8 + pxLength * 95);
        const samples = 3 + Math.floor(pxSoftness * 9);
        const softnessExp = 1 + pxSoftness * 7;

        let accR = 0;
        let accG = 0;
        let accB = 0;
        let totalWeight = 0;
        for (let s = 0; s <= samples; s++) {
          const t = s / Math.max(1, samples);
          const wgt = 1 - Math.pow(t, softnessExp);
          const sx = x + dirX * stretchLength * t;
          const sy = y + dirY * stretchLength * t;
          accR += sampleChannel(sx, sy, 0) * wgt;
          accG += sampleChannel(sx, sy, 1) * wgt;
          accB += sampleChannel(sx, sy, 2) * wgt;
          totalWeight += wgt;
        }
        const stretchedR = totalWeight > 0 ? accR / totalWeight : r;
        const stretchedG = totalWeight > 0 ? accG / totalWeight : g;
        const stretchedB = totalWeight > 0 ? accB / totalWeight : b;
        const localIntensity = pxIntensity * mask;

        newR = Math.round(r * (1 - localIntensity) + stretchedR * localIntensity);
        newG = Math.round(g * (1 - localIntensity) + stretchedG * localIntensity);
        newB = Math.round(b * (1 - localIntensity) + stretchedB * localIntensity);
      } else if (colorType === 'chromaticWarp') {
        const cx = w * cwCenter;
        const cy = h * 0.5;
        const nx = (x - cx) / Math.max(1, w);
        const ny = (y - cy) / Math.max(1, h);
        const radius = Math.sqrt(nx * nx + ny * ny);
        const wave = Math.sin(nx * Math.PI * 6 + ny * Math.PI * 3) + Math.cos(radius * Math.PI * 12);
        const amountPx = (2 + cwAmount * 22) * (0.65 + 0.35 * Math.cos(radius * Math.PI * 4));
        const baseOffset = wave * amountPx;
        const phaseOffset = (phase: number) => {
          const theta = phase * Math.PI * 2;
          return {
            dx: Math.cos(theta) * 0.65 + Math.sin(theta) * 0.35,
            dy: Math.sin(theta) * 0.65 - Math.cos(theta) * 0.2,
          };
        };
        const rPhase = phaseOffset(cwRPhase);
        const gPhase = phaseOffset(cwGPhase);
        const bPhase = phaseOffset(cwBPhase);
        const warpedR = sampleChannel(x + baseOffset * rPhase.dx, y + baseOffset * rPhase.dy, 0);
        const warpedG = sampleChannel(x + baseOffset * gPhase.dx, y + baseOffset * gPhase.dy, 1);
        const warpedB = sampleChannel(x + baseOffset * bPhase.dx, y + baseOffset * bPhase.dy, 2);
        const radialMask = 0.55 + Math.max(0, 0.45 - radius * 0.6);
        const warpMix = Math.max(0, Math.min(1, cwIntensity * radialMask));

        newR = Math.round(r * (1 - warpMix) + warpedR * warpMix);
        newG = Math.round(g * (1 - warpMix) + warpedG * warpMix);
        newB = Math.round(b * (1 - warpMix) + warpedB * warpMix);
      } else if (colorType === 'dataGlitch') {
        const block = Math.max(4, Math.floor(dgBlockSize));
        const bx = Math.floor(x / block);
        const by = Math.floor(y / block);
        const seed = hash2(bx, by, 7);
        const lineSeed = hash2(by, Math.floor(y / Math.max(1, block / 2)), 9);
        const shift = (seed - 0.5) * (block * (0.8 + dgShift * 2.5));
        const lineJitter = (lineSeed - 0.5) * dgShift * 12;
        const baseX = x + shift + lineJitter;
        const channelSkew = (hash2(bx, by, 11) - 0.5) * dgShift * 14;
        const bits = Math.max(2, Math.min(8, Math.floor(dgBits)));
        const levels = Math.pow(2, bits);
        const step = 255 / (levels - 1);
        const quantize = (v: number) => Math.floor(v / step + 0.5) * step;

        const gr = quantize(sampleChannel(baseX + channelSkew, y, 0));
        const gg = quantize(sampleChannel(baseX, y, 1));
        const gb = quantize(sampleChannel(baseX - channelSkew, y, 2));
        const scanPattern = Math.sin((y / Math.max(2, block)) * Math.PI * 2) * 0.5 + 0.5;
        const scanDark = 1 - dgScanline * (0.18 + scanPattern * 0.28);
        const noise = (hash2(x, y, 13) - 0.5) * (8 + dgNoise * 72);
        const dropout = hash2(bx * 3, by * 5, 17) < dgNoise * 0.08 ? 0.25 : 1;

        const glitchR = gr * scanDark * dropout + noise;
        const glitchG = gg * scanDark * dropout + noise * 0.75;
        const glitchB = gb * scanDark * dropout + noise * 0.9;
        newR = Math.round(r * (1 - dgIntensity) + Math.max(0, Math.min(255, glitchR)) * dgIntensity);
        newG = Math.round(g * (1 - dgIntensity) + Math.max(0, Math.min(255, glitchG)) * dgIntensity);
        newB = Math.round(b * (1 - dgIntensity) + Math.max(0, Math.min(255, glitchB)) * dgIntensity);
      } else if (colorType === 'hueVortex') {
        const cx = w * hvCenterX;
        const cy = h * hvCenterY;
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy) / (Math.max(w, h) * 0.5 + 1);
        const angle = Math.atan2(dy, dx);
        const radius = 0.15 + hvFalloff * 1.35;
        const radial = Math.max(0, 1 - dist / radius);
        const envelope = Math.pow(radial, 0.55 + (1 - hvFalloff) * 1.2);
        const [baseHue, baseSat, baseLum] = rgbToHsl(r, g, b);
        const twist = angle + dist * hvTwist * Math.PI * 3;
        const shiftNorm = (twist + Math.PI) / (2 * Math.PI) - 0.5;
        const hueShift = shiftNorm * hvHueSpread * 360;
        const targetHue = (baseHue + hueShift + 360) % 360;
        const targetSat = Math.min(1, baseSat * (0.75 + envelope * 0.45) + 0.12 * hvHueSpread);
        const targetLum = Math.max(0.08, Math.min(0.95, baseLum * (0.85 + envelope * 0.25)));
        const [vr, vg, vb] = hslToRgb(targetHue, targetSat, targetLum);
        const vortexMix = hvIntensity * (0.35 + envelope * 0.65);

        newR = Math.round(r * (1 - vortexMix) + vr * vortexMix);
        newG = Math.round(g * (1 - vortexMix) + vg * vortexMix);
        newB = Math.round(b * (1 - vortexMix) + vb * vortexMix);
      } else if (colorType === 'refraction') {
        const fx = rfFocusX * w;
        const fy = rfFocusY * h;
        const dx = x - fx;
        const dy = y - fy;
        const radiusPx = Math.max(8, Math.min(w, h) * rfRadius);
        const distance = Math.sqrt(dx * dx + dy * dy);
        const norm = distance / radiusPx;
        const baseDirX = distance > 1e-4 ? dx / distance : 0;
        const baseDirY = distance > 1e-4 ? dy / distance : 0;
        const inside = Math.max(0, 1 - norm);
        const lensStrength = Math.pow(inside, 0.65 + rfSoftness * 1.4) * rfIntensity;
        const refractOffset = (0.15 + lensStrength * 0.85) * (1 - norm * 0.7) * 26;
        const sampleX = x - baseDirX * refractOffset;
        const sampleY = y - baseDirY * refractOffset;
        const chromaOffset = rfChromatic * (1 - Math.min(1, norm)) * 8;
        const refrR = sampleChannel(sampleX + baseDirX * chromaOffset, sampleY + baseDirY * chromaOffset, 0);
        const refrG = sampleChannel(sampleX, sampleY, 1);
        const refrB = sampleChannel(sampleX - baseDirX * chromaOffset, sampleY - baseDirY * chromaOffset, 2);
        const rim = Math.max(0, 1 - Math.abs(norm - 1) * 3.2);
        const lensLight = rim * rfChromatic * 24;
        const mixAmount = Math.max(0, Math.min(1, rfIntensity * (0.4 + lensStrength * 0.6)));

        newR = Math.round(r * (1 - mixAmount) + Math.max(0, Math.min(255, refrR + lensLight)) * mixAmount);
        newG = Math.round(g * (1 - mixAmount) + Math.max(0, Math.min(255, refrG + lensLight * 0.6)) * mixAmount);
        newB = Math.round(b * (1 - mixAmount) + Math.max(0, Math.min(255, refrB + lensLight * 1.1)) * mixAmount);
      } else if (colorType === 'risoMatrix') {
        const baseLum = sampleLuma(x, y);
        const contrastLum = clamp01((baseLum - 0.5) * rsContrast + 0.5);
        const dotSize = Math.max(2, rsDotSize);
        const mis = rsMisregister * dotSize * 0.95;
        const paperNoise = (hash2(x, y, 44) - 0.5) * rsPaperGrain;
        let outR = 244 + paperNoise * 18;
        let outG = 241 + paperNoise * 14;
        let outB = 233 + paperNoise * 10;

        const applyLayer = (hue: number, angleDeg: number, ox: number, oy: number, strength: number) => {
          const sx = x + ox;
          const sy = y + oy;
          const lum = clamp01((sampleLuma(sx, sy) - 0.5) * rsContrast + 0.5);
          const a = angleDeg * Math.PI / 180;
          const rx = (sx * Math.cos(a) - sy * Math.sin(a)) / dotSize;
          const ry = (sx * Math.sin(a) + sy * Math.cos(a)) / dotSize;
          const wave = 0.5 + 0.5 * Math.sin(rx * Math.PI * 2 + Math.cos(ry * Math.PI * 1.3));
          const grain = (hash2(Math.floor(sx), Math.floor(sy), 45) - 0.5) * rsPaperGrain * 0.7;
          const coverage = clamp01((1 - lum) * (0.52 + wave * 0.48 + grain));
          const ink = coverage * strength;
          const [ir, ig, ib] = hslToRgb(hue, 0.82, 0.53);
          outR = outR * (1 - ink) + ir * ink;
          outG = outG * (1 - ink) + ig * ink;
          outB = outB * (1 - ink) + ib * ink;
        };

        applyLayer(rsInkAHue, rsAngleA, -mis, mis * 0.6, 0.64 + contrastLum * 0.28);
        applyLayer(rsInkBHue, rsAngleB, mis * 0.8, -mis * 0.45, 0.62 + (1 - contrastLum) * 0.3);
        if (rsLayersMode === 1) {
          applyLayer(rsInkCHue, rsAngleC, mis * 0.35, mis * 0.75, 0.55 + Math.abs(contrastLum - 0.5) * 0.35);
        }

        newR = Math.round(r * (1 - rsIntensity) + Math.max(0, Math.min(255, outR)) * rsIntensity);
        newG = Math.round(g * (1 - rsIntensity) + Math.max(0, Math.min(255, outG)) * rsIntensity);
        newB = Math.round(b * (1 - rsIntensity) + Math.max(0, Math.min(255, outB)) * rsIntensity);
      } else if (colorType === 'nebula') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const freq = 2.8 + xScale * 14.5;
        const coupling = 0.35 + xWarp * 1.65;
        const dt = 0.04 + xDetail * 0.11;
        const steps = 4 + Math.round(xDetail * 5);
        let px = nx * (1 + xWarp * 1.55);
        let py = ny * (1 + xWarp * 1.18);
        let pathLength = 0;
        let flowX = 0;
        let flowY = 0;
        let curlSum = 0;

        for (let i = 0; i < steps; i++) {
          const driveA = Math.sin((py + px * 0.41) * freq + phase + i * 0.58);
          const driveB = Math.cos((px - py * 0.54) * (freq * 1.18) - phase * 0.75 - i * 0.37);
          const vx = (driveA + driveB * 0.66) * (0.56 + coupling * 0.52) + py * (0.18 + xWarp * 0.16);
          const vy = (
            Math.cos((px + py * 0.32) * (freq * 1.08) + phase * 0.42)
            - Math.sin((px * 0.74 - py) * (freq * 0.88) - phase * 0.48) * 0.62
          ) * (0.56 + coupling * 0.52) - px * (0.18 + xWarp * 0.16);
          const rot = coupling * 0.72 + i * 0.08;
          const c = Math.cos(rot);
          const s = Math.sin(rot);
          flowX = vx * c - vy * s;
          flowY = vx * s + vy * c;
          curlSum += flowX * py - flowY * px;
          px += flowX * dt;
          py += flowY * dt;
          pathLength += Math.hypot(flowX, flowY);
        }

        const radius = Math.hypot(px, py);
        const curvature = clamp01(Math.abs(curlSum) / (steps * (0.34 + xContrast * 1.4)));
        const field = clamp01(pathLength * (0.13 + xContrast * 0.28));
        const sheetA = Math.sin(
          (px * 0.82 - py * 0.58) * (18 + xScale * 74)
          + pathLength * (0.46 + xDetail * 0.34)
          + phase * 1.2
        );
        const sheetB = Math.cos((px * 0.46 + py * 0.86) * (8 + xWarp * 34) - phase * 0.84 + curvature * 5.2);
        const seam = clamp01((1 - Math.abs(sheetA)) * (0.1 + xDetail * 0.46) + curvature * (0.2 + xContrast * 0.68));
        const foliation = clamp01(0.5 + sheetA * 0.16 + sheetB * 0.12 + field * (0.1 + xContrast * 0.16));
        const atlasLevels = Math.max(3, Math.round(4 + xDetail * 4));
        const atlas = Math.round(foliation * (atlasLevels - 1)) / Math.max(1, atlasLevels - 1);
        const gate = smoothstep(0.08 + xThreshold * 0.48, 1, atlas * 0.7 + seam * 0.65 + field * 0.4);
        const disp = (1.6 + xWarp * 22) * (0.22 + gate * 0.96);
        const split = xSplit * (0.6 + gate * 5.4);
        const sx = x + px * disp * (w / 15);
        const sy = y + py * disp * (h / 15);
        const sr = sampleChannel(sx + split, sy, 0);
        const sg = sampleChannel(sx, sy, 1);
        const sb = sampleChannel(sx - split, sy, 2);
        const [bh, bs, bl] = rgbToHsl(sr, sg, sb);
        const shadowHue = (204 + xHue * 0.46 + sheetB * 18 + 360) % 360;
        const chartHue = (bh + xHue * 0.62 + atlas * 96 + seam * 44 + 360) % 360;
        const ridgeHue = (34 + xHue * 0.18 + sheetA * 26 + 360) % 360;
        const [shadowR, shadowG, shadowB] = hslToRgb(
          shadowHue,
          clamp01(0.16 + xSplit * 0.1),
          clamp01(0.12 + bl * 0.22 + (1 - atlas) * 0.1)
        );
        const [chartR, chartG, chartB] = hslToRgb(
          chartHue,
          clamp01(bs * (0.58 + xContrast * 0.4) + atlas * (0.12 + xSplit * 0.14)),
          clamp01(bl * (0.58 + xContrast * 0.28) + atlas * 0.18)
        );
        const [ridgeR, ridgeG, ridgeB] = hslToRgb(
          ridgeHue,
          clamp01(0.28 + xSplit * 0.16 + seam * 0.12),
          clamp01(0.34 + seam * (0.24 + xGlow * 0.18))
        );
        const shadowWeight = clamp01((1 - atlas) * (0.42 + xContrast * 0.18) + (1 - radius) * 0.08);
        const ridgeWeight = clamp01(seam * (0.44 + xGlow * 0.26) + gate * 0.12);
        let outR = shadowR * shadowWeight + chartR * (1 - shadowWeight);
        let outG = shadowG * shadowWeight + chartG * (1 - shadowWeight);
        let outB = shadowB * shadowWeight + chartB * (1 - shadowWeight);
        outR = outR * (1 - ridgeWeight * 0.72) + ridgeR * ridgeWeight * 0.72;
        outG = outG * (1 - ridgeWeight * 0.72) + ridgeG * ridgeWeight * 0.72;
        outB = outB * (1 - ridgeWeight * 0.72) + ridgeB * ridgeWeight * 0.72;
        const ridgeGlow = Math.pow(seam, 1.24) * (4 + xGlow * 34);
        const grain = (hash2(Math.floor(sx * (1 + xGrain * 3.2)), Math.floor(sy * (1 + xGrain * 3.2)), 132) - 0.5) * (2 + xGrain * 18);
        const preserve = clamp01(xBlend * 0.56);
        outR = (outR + ridgeGlow + grain) * (1 - preserve) + r * preserve;
        outG = (outG + ridgeGlow * 0.76 + grain * 0.88) * (1 - preserve) + g * preserve;
        outB = (outB + ridgeGlow * 0.92 + grain) * (1 - preserve) + b * preserve;
        const amount = xIntensity * (0.24 + gate * 0.76);
        newR = Math.round(r * (1 - amount) + Math.max(0, Math.min(255, outR)) * amount);
        newG = Math.round(g * (1 - amount) + Math.max(0, Math.min(255, outG)) * amount);
        newB = Math.round(b * (1 - amount) + Math.max(0, Math.min(255, outB)) * amount);
      } else if (colorType === 'mirage') {
        const phase = xPhase * Math.PI * 2;
        const ny = y / Math.max(1, h - 1);
        const nx = x / Math.max(1, w - 1);
        const horizon = clamp01(0.22 + xThreshold * 0.62);
        const waveY = Math.sin(ny * (16 + xScale * 94) + phase);
        const waveX = Math.cos(nx * (7 + xDetail * 36) - phase * 0.9);
        const thermal = Math.exp(-Math.pow((ny - horizon) * (3 + xWarp * 7), 2));
        const displacement = (waveY * 0.7 + waveX * 0.3) * (1.6 + xWarp * 30) * (0.2 + ny * 1.45);
        const split = (0.4 + ny * 1.9) * xSplit * 8.5;
        const baseR = sampleChannel(x + displacement - split, y, 0);
        const baseG = sampleChannel(x + displacement, y, 1);
        const baseB = sampleChannel(x + displacement + split, y, 2);
        const ghostLift = thermal * (4 + xWarp * 34);
        const ghostR = sampleChannel(x + displacement * 0.35, y + ghostLift, 0);
        const ghostG = sampleChannel(x + displacement * 0.2, y + ghostLift, 1);
        const ghostB = sampleChannel(x - displacement * 0.2, y + ghostLift, 2);
        const ghostMix = clamp01(thermal * (0.18 + xBlend * 0.62));
        const mixedR = baseR * (1 - ghostMix) + ghostR * ghostMix;
        const mixedG = baseG * (1 - ghostMix) + ghostG * ghostMix;
        const mixedB = baseB * (1 - ghostMix) + ghostB * ghostMix;
        const [mh, ms, ml] = rgbToHsl(mixedR, mixedG, mixedB);
        const hue = (mh + xHue + (ny - horizon) * 110 + waveX * 18 + 360) % 360;
        const sat = clamp01(ms * (0.76 + xDetail * 0.54));
        const lig = clamp01(ml * (0.82 + xContrast * 0.42) + thermal * (0.08 + xGlow * 0.2));
        const [fr, fg, fb] = hslToRgb(hue, sat, lig);
        const sunMist = clamp01(Math.pow(Math.max(0, ny - horizon + 0.28), 1.12) * (0.12 + xGlow * 0.48));
        const rr = fr * (1 - sunMist) + 255 * sunMist;
        const rg = fg * (1 - sunMist) + 230 * sunMist;
        const rb = fb * (1 - sunMist) + 184 * sunMist;
        newR = Math.round(r * (1 - xIntensity) + rr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + rg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + rb * xIntensity);
      } else if (colorType === 'oxide') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.hypot(gx, gy) * (1.1 + xContrast * 3.1));
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const localAvg = (
          sampleLuma(x - 2, y)
          + sampleLuma(x + 2, y)
          + sampleLuma(x, y - 2)
          + sampleLuma(x, y + 2)
          + lum
        ) / 5;
        const cavity = clamp01((localAvg - lum) * (1.5 + xContrast * 2.8) + 0.18);
        const ridge = clamp01((lum - localAvg) * (1.4 + xGlow * 1.8) + edge * (0.18 + xGlow * 0.28));
        const macroA = Math.sin(nx * (8 + xScale * 26) + ny * (3 + xWarp * 12) + phase);
        const macroB = Math.cos(ny * (11 + xScale * 20) - nx * (5 + xWarp * 14) - phase * 0.72);
        const oreField = clamp01(0.5 + macroA * 0.2 + macroB * 0.18 + macroA * macroB * 0.14 + cavity * 0.18);
        const runoffWave = Math.sin(nx * (12 + xWarp * 34) + ny * (4 + xWarp * 16) + phase * 1.1 + oreField * 4.8);
        const runoff = clamp01((0.5 + runoffWave * 0.5 - (0.36 - xWarp * 0.12)) * (0.9 + xDetail * 1.6)) * clamp01(ny + 0.54);
        const bloomWave = Math.cos((nx - ny * 0.62) * (18 + xDetail * 46) - phase * 0.74 + oreField * 3.6);
        const bloom = clamp01((0.5 + bloomWave * 0.5 - (0.44 - xDetail * 0.12)) * (0.9 + xDetail * 1.8));
        const pitMask = clamp01(cavity * (0.48 + xDetail * 0.34) + bloom * 0.18);
        const corrosionGate = smoothstep(0.12 + xThreshold * 0.48, 1, oreField * 0.82 + cavity * 0.48 + runoff * 0.24);
        const rustAmount = clamp01((oreField * (0.34 + xContrast * 0.24) + runoff * 0.24 + pitMask * 0.14) * corrosionGate);
        const patinaAmount = clamp01(cavity * (0.26 + xWarp * 0.24) + runoff * 0.18 + (1 - oreField) * 0.14);
        const sootAmount = clamp01((1 - ridge) * (0.06 + pitMask * 0.22) + edge * 0.08);
        const baseHue = (34 + xHue * 0.08 + macroB * 5 + 360) % 360;
        const rustHue = (18 + xHue * 0.14 + macroA * 8 + runoffWave * 6 + 360) % 360;
        const patinaHue = (164 + xHue * 0.2 - runoffWave * 10 + 360) % 360;
        const sootHue = (222 + xHue * 0.04 + 360) % 360;
        const [alloyR, alloyG, alloyB] = hslToRgb(
          baseHue,
          clamp01(0.06 + xSplit * 0.08),
          clamp01(0.14 + lum * 0.4 + ridge * 0.08)
        );
        const [rustR, rustG, rustB] = hslToRgb(
          rustHue,
          clamp01(0.42 + xSplit * 0.16 + rustAmount * 0.12),
          clamp01(0.14 + lum * 0.22 + rustAmount * 0.04)
        );
        const [patinaR, patinaG, patinaB] = hslToRgb(
          patinaHue,
          clamp01(0.22 + xSplit * 0.18 + patinaAmount * 0.08),
          clamp01(0.14 + lum * 0.26 + patinaAmount * 0.04)
        );
        const [sootR, sootG, sootB] = hslToRgb(sootHue, 0.08, clamp01(0.08 + lum * 0.12));
        let rr = alloyR * (1 - rustAmount * 0.52) + rustR * rustAmount * 0.52;
        let rg = alloyG * (1 - rustAmount * 0.52) + rustG * rustAmount * 0.52;
        let rb = alloyB * (1 - rustAmount * 0.52) + rustB * rustAmount * 0.52;
        rr = rr * (1 - patinaAmount * 0.32) + patinaR * patinaAmount * 0.32;
        rg = rg * (1 - patinaAmount * 0.32) + patinaG * patinaAmount * 0.32;
        rb = rb * (1 - patinaAmount * 0.32) + patinaB * patinaAmount * 0.32;
        rr = rr * (1 - sootAmount * 0.34) + sootR * sootAmount * 0.34;
        rg = rg * (1 - sootAmount * 0.34) + sootG * sootAmount * 0.34;
        rb = rb * (1 - sootAmount * 0.34) + sootB * sootAmount * 0.34;
        const burnish = Math.pow(clamp01(ridge * (0.52 + xGlow * 0.48) + edge * 0.16), 1.12) * (8 + xGlow * 32);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 2.8)), Math.floor(y * (1 + xGrain * 2.8)), 207) - 0.5) * (1 + xGrain * 8);
        rr = rr * (0.86 + ridge * 0.18) + burnish + grain;
        rg = rg * (0.86 + ridge * 0.18) + burnish * 0.76 + grain * 0.88;
        rb = rb * (0.86 + ridge * 0.18) + burnish * 0.42 + grain * 0.72;
        const preserve = clamp01(xBlend * 0.62);
        const outR = rr * (1 - preserve) + r * preserve;
        const outG = rg * (1 - preserve) + g * preserve;
        const outB = rb * (1 - preserve) + b * preserve;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'plasma') {
        const phase = xPhase * Math.PI * 2;
        const l = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.sqrt(gx * gx + gy * gy) * (2 + xDetail * 6.2));
        const fieldA = Math.sin((x * 0.03 + y * 0.018) * (4 + xScale * 22) + phase);
        const fieldB = Math.cos((x - y) * 0.026 * (2 + xWarp * 11) - phase * 0.86);
        const sparkGate = 0.48 - xThreshold * 0.35;
        const arc = clamp01((fieldA * 0.5 + fieldB * 0.5 + 0.5 - sparkGate) * (2.3 + xWarp * 2.4));
        const energy = clamp01(edge * (0.44 + xContrast * 0.92) + arc * (0.36 + xWarp * 0.74));
        const hue = (254 + xHue + energy * 128 + fieldA * 54 + 360) % 360;
        const sat = clamp01(0.58 + energy * 0.36 + xSplit * 0.2);
        const lig = clamp01(0.05 + energy * (0.67 + xGlow * 0.3) + l * 0.08);
        const [pr, pg, pb] = hslToRgb(hue, sat, lig);
        const corona = Math.pow(energy, 1.2) * (8 + xGlow * 64);
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, pr + corona * 0.72)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, pg + corona * 0.44)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, pb + corona * 1.12)) * xIntensity);
      } else if (colorType === 'opal') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radial = Math.sqrt(nx * nx + ny * ny);
        const angle = Math.atan2(ny, nx);
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const grad = clamp01(Math.hypot(gx, gy) * (1.6 + xContrast * 2.2));
        const normalAngle = Math.atan2(gy, gx);
        const shellBands = Math.sin(radial * (18 + xScale * 82) - phase * 1.6 + normalAngle * (1.1 + xDetail * 4.2));
        const fireBands = Math.cos(angle * (4 + xWarp * 18) + radial * (14 + xScale * 54) + phase * 1.1);
        const flake = hash2(
          Math.floor((x + shellBands * 18) * (0.45 + xDetail * 1.9)),
          Math.floor((y - fireBands * 18) * (0.45 + xDetail * 1.9)),
          133
        );
        const body = clamp01(0.56 + shellBands * 0.16 + (1 - radial) * 0.22 + lum * 0.08);
        const fire = clamp01((0.38 + fireBands * 0.22 + shellBands * 0.18 + flake * 0.34 - (0.5 - xThreshold * 0.18)) * (0.92 + xDetail * 1.5));
        const nacre = clamp01(body * (0.72 + xContrast * 0.24) + grad * (0.08 + xGlow * 0.14));
        const milkHue = (38 + xHue * 0.14 + shellBands * 10 + 360) % 360;
        const fireHue = (154 + xHue * 0.72 + fire * 180 + fireBands * 24 + 360) % 360;
        const rimHue = (282 + xHue * 0.36 + angle * 18 + 360) % 360;
        const [bodyR, bodyG, bodyB] = hslToRgb(
          milkHue,
          clamp01(0.06 + xSplit * 0.08 + nacre * 0.04),
          clamp01(0.62 + nacre * 0.18)
        );
        const [fireR, fireG, fireB] = hslToRgb(
          fireHue,
          clamp01(0.28 + xSplit * 0.34 + fire * 0.2),
          clamp01(0.28 + fire * (0.34 + xGlow * 0.18))
        );
        const [rimR, rimG, rimB] = hslToRgb(
          rimHue,
          clamp01(0.18 + xSplit * 0.16),
          clamp01(0.34 + nacre * 0.18)
        );
        const rim = clamp01((1 - Math.abs(shellBands)) * 0.12 + Math.pow(Math.max(0, 1 - radial * 1.55), 1.2) * 0.24);
        let rr = bodyR * (0.78 + nacre * 0.12);
        let rg = bodyG * (0.78 + nacre * 0.12);
        let rb = bodyB * (0.78 + nacre * 0.12);
        const fireMix = fire * (0.56 + xSplit * 0.18);
        rr = rr * (1 - fireMix) + fireR * fireMix;
        rg = rg * (1 - fireMix) + fireG * fireMix;
        rb = rb * (1 - fireMix) + fireB * fireMix;
        rr = rr * (1 - rim * 0.32) + rimR * rim * 0.32;
        rg = rg * (1 - rim * 0.32) + rimG * rim * 0.32;
        rb = rb * (1 - rim * 0.32) + rimB * rim * 0.32;
        const pearlDust = clamp01(Math.pow(1 - radial, 1.5) * (0.08 + xGlow * 0.18) + fire * 0.12) * (8 + xGlow * 18);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 2.4)), Math.floor(y * (1 + xGrain * 2.4)), 134) - 0.5) * (1 + xGrain * 6);
        const preserve = clamp01(xBlend * 0.34);
        const outR = (rr + pearlDust + grain) * (1 - preserve) + r * preserve;
        const outG = (rg + pearlDust * 0.86 + grain * 0.9) * (1 - preserve) + g * preserve;
        const outB = (rb + pearlDust * 1.1 + grain) * (1 - preserve) + b * preserve;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'mercury') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const grad = clamp01(Math.hypot(gx, gy) * (1.6 + xContrast * 3.4));
        const inv = 1 / Math.max(1e-4, Math.hypot(gx, gy));
        const dirX = gx * inv;
        const dirY = gy * inv;
        const flowA = Math.sin((x * dirX + y * dirY) * (0.03 + xDetail * 0.09) + phase);
        const flowB = Math.cos((x * 0.014 - y * 0.011) * (3 + xScale * 16) - phase * 0.72);
        const meniscus = Math.sin((x * (0.018 + xWarp * 0.032) + y * (0.01 + xScale * 0.024)) + phase * 1.1);
        const flow = flowA * 0.54 + flowB * 0.26 + meniscus * 0.2;
        const shift = flow * (1.6 + xWarp * 32);
        const sx = x + dirX * shift + dirY * meniscus * (0.6 + xWarp * 5);
        const sy = y + dirY * shift - dirX * meniscus * (0.6 + xWarp * 5);
        const sr = sampleChannel(sx, sy, 0);
        const sg = sampleChannel(sx - dirX * xSplit * 3.4, sy - dirY * xSplit * 3.4, 1);
        const sb = sampleChannel(sx - dirX * xSplit * 5.2, sy - dirY * xSplit * 5.2, 2);
        const sampleLum = (sr * 0.299 + sg * 0.587 + sb * 0.114) / 255;
        const mirror = clamp01(Math.pow(sampleLum, 0.54 - xContrast * 0.18) + grad * (0.38 + xGlow * 0.72));
        const steelHue = (214 + xHue * 0.12 + flow * 8 + 360) % 360;
        const flashHue = (28 + xHue * 0.08 + meniscus * 8 + 360) % 360;
        const [steelR, steelG, steelB] = hslToRgb(
          steelHue,
          clamp01(0.02 + xSplit * 0.08),
          clamp01(0.08 + sampleLum * 0.62)
        );
        const [flashR, flashG, flashB] = hslToRgb(
          flashHue,
          clamp01(0.05 + xSplit * 0.08),
          clamp01(0.48 + mirror * 0.34)
        );
        const rippleSpec = clamp01((1 - Math.abs(meniscus)) * (0.12 + xDetail * 0.36) + mirror * (0.18 + xGlow * 0.26));
        const pool = clamp01(0.32 + flow * 0.08 + sampleLum * 0.46 + lum * 0.1);
        let rr = steelR * (0.74 + pool * 0.32);
        let rg = steelG * (0.74 + pool * 0.32);
        let rb = steelB * (0.74 + pool * 0.32);
        rr = rr * (1 - rippleSpec * 0.42) + flashR * rippleSpec * 0.42;
        rg = rg * (1 - rippleSpec * 0.42) + flashG * rippleSpec * 0.42;
        rb = rb * (1 - rippleSpec * 0.42) + flashB * rippleSpec * 0.42;
        const reflectMix = clamp01(0.36 + xBlend * 0.32 + mirror * 0.18);
        rr = rr * (1 - reflectMix) + sr * reflectMix;
        rg = rg * (1 - reflectMix) + sg * reflectMix;
        rb = rb * (1 - reflectMix) + sb * reflectMix;
        const highlight = Math.pow(rippleSpec, 1.25) * (8 + xGlow * 38);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 2.2)), Math.floor(y * (1 + xGrain * 2.2)), 135) - 0.5) * (1 + xGrain * 4);
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, rr + highlight + grain)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, rg + highlight * 0.82 + grain * 0.88)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, rb + highlight * 0.68 + grain * 0.92)) * xIntensity);
      } else if (colorType === 'phaseportrait') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const scale = 1.3 + xScale * 4.8;
        let px = nx * scale;
        let py = ny * scale;
        const dt = 0.05 + xDetail * 0.07;
        const damping = 0.08 + (1 - xContrast) * 0.28;
        const coupling = 0.35 + xWarp * 1.95;
        const steps = 6 + Math.round(xDetail * 8);
        const aX = Math.sin(phase * 0.73) * 0.9;
        const aY = Math.cos(phase * 0.89) * 0.76;
        const bX = Math.cos(phase * 0.51 + 1.7) * 0.82;
        const bY = Math.sin(phase * 0.62 + 0.8) * 0.84;
        let speedSum = 0;
        let curlSum = 0;

        for (let i = 0; i < steps; i++) {
          const dAx = aX - px;
          const dAy = aY - py;
          const dBx = bX - px;
          const dBy = bY - py;
          const invA = 1 / (0.32 + dAx * dAx + dAy * dAy);
          const invB = 1 / (0.35 + dBx * dBx + dBy * dBy);
          const rotX = py;
          const rotY = -px;
          const attractX = dAx * invA - dBx * invB;
          const attractY = dAy * invA - dBy * invB;
          const perturbX = Math.sin((py * (1.8 + coupling) + phase) * 1.25 + i * 0.12) * 0.11;
          const perturbY = Math.cos((px * (1.7 + coupling) - phase) * 1.2 - i * 0.1) * 0.11;
          const vx = rotX * (0.7 - damping * 0.45) + attractX * coupling + perturbX;
          const vy = rotY * (0.7 - damping * 0.45) + attractY * coupling + perturbY;
          const speed = Math.hypot(vx, vy);
          speedSum += speed;
          curlSum += vx * py - vy * px;
          px += vx * dt;
          py += vy * dt;
        }

        const radius = Math.hypot(px, py);
        const speed = clamp01(speedSum / (steps * (0.28 + xContrast * 0.64)));
        const spin = clamp01(Math.abs(curlSum) / (steps * 2.2));
        const attractFocus = clamp01(1 - Math.min(1, Math.hypot(px - aX, py - aY) * (0.34 + xThreshold * 1.1)));
        const ring = clamp01(1 - Math.abs(radius - (0.76 + xThreshold * 0.46)) / (0.22 + xThreshold * 0.72));
        const field = clamp01(speed * 0.5 + spin * 0.2 + attractFocus * 0.3);
        const disp = (1 + xWarp * 20) * (0.16 + field * 0.96);
        const split = xSplit * (0.6 + field * 4.6);
        const sx = x + px * disp * (w / 16);
        const sy = y + py * disp * (h / 16);
        const sr = sampleChannel(sx + split, sy, 0);
        const sg = sampleChannel(sx, sy, 1);
        const sb = sampleChannel(sx - split, sy, 2);
        const [bh, bs, bl] = rgbToHsl(sr, sg, sb);
        const hue = (bh + xHue + field * 126 + spin * 82 + ring * 44 + phase * 14 + 360) % 360;
        const sat = clamp01(bs * (0.56 + xContrast * 0.5) + field * (0.16 + xSplit * 0.14));
        const lig = clamp01(bl * (0.68 + xContrast * 0.28) + ring * (0.12 + xGlow * 0.22) + attractFocus * 0.1);
        const [pr, pg, pb] = hslToRgb(hue, sat, lig);
        const lumaDrift = ((pr * 0.299 + pg * 0.587 + pb * 0.114) / 255);
        const glow = (ring * 0.45 + attractFocus * 0.55) * (2 + xGlow * 24) * (0.4 + lumaDrift * 0.6);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.2)), Math.floor(y * (1 + xGrain * 3.2)), 134) - 0.5) * (2 + xGrain * 18);
        const preserve = clamp01(xBlend * 0.48);
        const outR = (pr + glow * 0.78 + grain) * (1 - preserve) + r * preserve;
        const outG = (pg + glow * 0.56 + grain * 0.9) * (1 - preserve) + g * preserve;
        const outB = (pb + glow * 0.96 + grain * 1.06) * (1 - preserve) + b * preserve;
        const amount = xIntensity * (0.24 + field * 0.76);
        newR = Math.round(r * (1 - amount) + Math.max(0, Math.min(255, outR)) * amount);
        newG = Math.round(g * (1 - amount) + Math.max(0, Math.min(255, outG)) * amount);
        newB = Math.round(b * (1 - amount) + Math.max(0, Math.min(255, outB)) * amount);
      } else if (colorType === 'cinema') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.hypot(gx, gy) * (1.4 + xDetail * 5.2));
        const dir = Math.atan2(gy, gx);
        const axisX = Math.cos(dir + phase * 0.22);
        const axisY = Math.sin(dir + phase * 0.22);
        const crossX = -axisY;
        const crossY = axisX;
        const plateCoord = (x * axisX + y * axisY) * (0.012 + xScale * 0.032);
        const screenCoord = (x * crossX + y * crossY) * (0.008 + xWarp * 0.024);
        const screenA = Math.sin(plateCoord * (7 + xDetail * 20) + phase);
        const screenB = Math.cos(screenCoord * (5 + xWarp * 14) - phase * 0.74);
        const tone = filmCurve(lum, 1.08 + xContrast * 0.28, 0.22 + xScale * 0.16, 0.24 + xGlow * 0.22);
        const levels = Math.max(3, Math.round(4 + xDetail * 4));
        const stepped = Math.round(tone * (levels - 1)) / Math.max(1, levels - 1);
        const keyline = clamp01((1 - Math.abs(screenA)) * (0.14 + xDetail * 0.36) + edge * (0.18 + xContrast * 0.52));
        const band = clamp01(0.5 + screenA * 0.16 + screenB * 0.14 + stepped * (0.18 + xContrast * 0.14));
        const paperHue = (48 + xHue * 0.08 + 360) % 360;
        const shadowHue = (220 + xHue * 0.4 + dir * 18 + 360) % 360;
        const spotHue = (18 + xHue * 0.32 + band * 84 + 360) % 360;
        const [paperR, paperG, paperB] = hslToRgb(
          paperHue,
          clamp01(0.08 + xSplit * 0.06),
          clamp01(0.82 - xContrast * 0.08)
        );
        const [inkR, inkG, inkB] = hslToRgb(
          shadowHue,
          clamp01(0.18 + xSplit * 0.16),
          clamp01(0.1 + stepped * 0.16)
        );
        const [spotR, spotG, spotB] = hslToRgb(
          spotHue,
          clamp01(0.34 + xSplit * 0.22 + band * 0.1),
          clamp01(0.24 + stepped * 0.32 + xGlow * 0.06)
        );
        const inkWeight = clamp01((1 - stepped) * (0.48 + xContrast * 0.24) + keyline * 0.22);
        const spotWeight = clamp01(stepped * (0.32 + xGlow * 0.2) + band * 0.18);
        let outR = paperR * (1 - inkWeight) + inkR * inkWeight;
        let outG = paperG * (1 - inkWeight) + inkG * inkWeight;
        let outB = paperB * (1 - inkWeight) + inkB * inkWeight;
        outR = outR * (1 - spotWeight * 0.72) + spotR * spotWeight * 0.72;
        outG = outG * (1 - spotWeight * 0.72) + spotG * spotWeight * 0.72;
        outB = outB * (1 - spotWeight * 0.72) + spotB * spotWeight * 0.72;
        const misreg = xWarp * (0.5 + band * 1.8);
        const overprintR = sampleChannel(x + misreg, y - misreg * 0.3, 0);
        const overprintG = sampleChannel(x - misreg * 0.5, y + misreg * 0.25, 1);
        const overprintB = sampleChannel(x + misreg * 0.25, y - misreg * 0.45, 2);
        outR = mixUnit(outR, overprintR, 0.08 + xSplit * 0.08);
        outG = mixUnit(outG, overprintG, 0.08 + xSplit * 0.08);
        outB = mixUnit(outB, overprintB, 0.08 + xSplit * 0.08);
        const gloss = Math.pow(keyline, 1.18) * (4 + xGlow * 20);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.4)), Math.floor(y * (1 + xGrain * 3.4)), 175) - 0.5) * (2 + xGrain * 14);
        const keep = clamp01(xBlend * 0.36);
        outR = (outR + gloss + grain) * (1 - keep) + r * keep;
        outG = (outG + gloss * 0.76 + grain * 0.86) * (1 - keep) + g * keep;
        outB = (outB + gloss * 0.34 + grain * 0.82) * (1 - keep) + b * keep;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'lumen') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.hypot(gx, gy) * (2 + xDetail * 6.4));
        const scanY = Math.sin((y * (0.02 + xScale * 0.04)) + phase * (3 + xWarp * 3));
        const scanX = Math.cos((x * (0.016 + xWarp * 0.028)) - phase * 1.8);
        const darkGate = clamp01(((1 - lum) - (0.06 + xThreshold * 0.54)) * (1.8 + xContrast * 3.2));
        const highlightGate = smoothstep(0.38, 1, lum + edge * 0.24);
        const phosphor = clamp01(
          darkGate * (0.38 + xGlow * 0.24)
          + edge * (0.26 + xDetail * 0.24)
          + (scanY * 0.5 + scanX * 0.5 + 0.5) * 0.1
        );
        const shadowHue = (208 + xHue * 0.38 + scanY * 16 + 360) % 360;
        const midHue = (220 + xHue * 0.32 + 360) % 360;
        const warmHue = (34 + xHue * 0.2 + scanX * 12 + 360) % 360;
        const [shadowR, shadowG, shadowB] = hslToRgb(
          shadowHue,
          clamp01(0.2 + darkGate * 0.22 + xSplit * 0.12),
          clamp01(0.05 + darkGate * (0.28 + xContrast * 0.18))
        );
        const [midR, midG, midB] = hslToRgb(
          midHue,
          clamp01(0.1 + xSplit * 0.08),
          clamp01(0.08 + lum * 0.26)
        );
        const [warmR, warmG, warmB] = hslToRgb(
          warmHue,
          clamp01(0.24 + xSplit * 0.18 + highlightGate * 0.18),
          clamp01(0.18 + highlightGate * (0.38 + xGlow * 0.18))
        );
        const trailOffset = (1 + xWarp * 12) * (0.25 + darkGate * 0.95);
        const trailR = sampleChannel(x - trailOffset, y + trailOffset * 0.2, 0);
        const trailG = sampleChannel(x - trailOffset * 0.6, y, 1);
        const trailB = sampleChannel(x, y, 2);
        let outR = shadowR * darkGate + midR * (1 - darkGate);
        let outG = shadowG * darkGate + midG * (1 - darkGate);
        let outB = shadowB * darkGate + midB * (1 - darkGate);
        outR = outR * (1 - highlightGate * 0.46) + warmR * highlightGate * 0.46;
        outG = outG * (1 - highlightGate * 0.46) + warmG * highlightGate * 0.46;
        outB = outB * (1 - highlightGate * 0.46) + warmB * highlightGate * 0.46;
        outR = mixUnit(outR, trailR, 0.12 + xWarp * 0.12);
        outG = mixUnit(outG, trailG, 0.1 + xWarp * 0.1);
        outB = mixUnit(outB, trailB, 0.08 + xWarp * 0.08);
        const bloom = Math.pow(clamp01(highlightGate * 0.6 + phosphor * 0.4), 1.2) * (6 + xGlow * 34);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 2.6)), Math.floor(y * (1 + xGrain * 2.6)), 176) - 0.5) * (1 + xGrain * 8);
        const keepBase = clamp01(xBlend * 0.5);
        outR = (outR + bloom * 0.82 + grain) * (1 - keepBase) + r * keepBase;
        outG = (outG + bloom * 0.6 + grain * 0.84) * (1 - keepBase) + g * keepBase;
        outB = (outB + bloom + grain * 0.96) * (1 - keepBase) + b * keepBase;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'toxic') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.hypot(gx, gy) * (1.7 + xDetail * 5.6));
        const curl = Math.sin((nx * (18 + xScale * 68) + ny * (9 + xWarp * 26)) + phase)
          + Math.cos((ny * (22 + xScale * 54) - nx * (12 + xWarp * 24)) - phase * 1.1);
        const marble = Math.sin((nx + curl * 0.06) * (34 + xDetail * 88) + phase * 0.4);
        const crack = clamp01((1 - Math.abs(marble)) * (0.34 + xDetail * 1.2) + edge * (0.2 + xContrast * 0.6));
        const emberGate = smoothstep(0.12 + xThreshold * 0.52, 1, crack * 0.9 + (1 - lum) * 0.24);
        const soot = clamp01((1 - lum) * (0.56 + xContrast * 0.24) + (0.5 + 0.5 * curl) * 0.08);
        const ash = clamp01(edge * (0.18 + xDetail * 0.16) + (1 - emberGate) * 0.12);
        const coalHue = (18 + xHue * 0.18 + curl * 6 + 360) % 360;
        const emberHue = (24 + xHue * 0.4 + emberGate * 22 + 360) % 360;
        const smokeHue = (214 + xHue * 0.08 - curl * 8 + 360) % 360;
        const [coalR, coalG, coalB] = hslToRgb(
          coalHue,
          clamp01(0.14 + xSplit * 0.08),
          clamp01(0.06 + lum * 0.16)
        );
        const [emberR, emberG, emberB] = hslToRgb(
          emberHue,
          clamp01(0.54 + emberGate * 0.24 + xSplit * 0.16),
          clamp01(0.18 + emberGate * (0.44 + xGlow * 0.18))
        );
        const [smokeR, smokeG, smokeB] = hslToRgb(
          smokeHue,
          clamp01(0.08 + xSplit * 0.12),
          clamp01(0.16 + ash * 0.22)
        );
        let rr = coalR * (0.78 + soot * 0.14);
        let rg = coalG * (0.78 + soot * 0.14);
        let rb = coalB * (0.78 + soot * 0.14);
        rr = rr * (1 - ash * 0.28) + smokeR * ash * 0.28;
        rg = rg * (1 - ash * 0.28) + smokeG * ash * 0.28;
        rb = rb * (1 - ash * 0.28) + smokeB * ash * 0.28;
        rr = rr * (1 - emberGate * 0.62) + emberR * emberGate * 0.62;
        rg = rg * (1 - emberGate * 0.62) + emberG * emberGate * 0.62;
        rb = rb * (1 - emberGate * 0.62) + emberB * emberGate * 0.62;
        const glaze = Math.pow(emberGate, 1.25) * (4 + xGlow * 26);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.2)), Math.floor(y * (1 + xGrain * 3.2)), 222) - 0.5) * (2 + xGrain * 12);
        const keepBase = clamp01(xBlend * 0.44);
        rr = (rr + glaze + grain) * (1 - keepBase) + r * keepBase;
        rg = (rg + glaze * 0.78 + grain * 0.86) * (1 - keepBase) + g * keepBase;
        rb = (rb + glaze * 0.42 + grain) * (1 - keepBase) + b * keepBase;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, rr)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, rg)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, rb)) * xIntensity);
      } else if (colorType === 'saffron') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const baseAngleA = phase * 0.18 + 0.74;
        const baseAngleB = -phase * 0.14 + 2.12;
        const scaleA = 0.014 + xScale * 0.046;
        const scaleB = 0.012 + xWarp * 0.05;
        const ax = x * Math.cos(baseAngleA) + y * Math.sin(baseAngleA);
        const ay = -x * Math.sin(baseAngleA) + y * Math.cos(baseAngleA);
        const bx = x * Math.cos(baseAngleB) + y * Math.sin(baseAngleB);
        const by = -x * Math.sin(baseAngleB) + y * Math.cos(baseAngleB);
        const weaveA = Math.sin(ax * (6 + xDetail * 22) * scaleA + Math.sin(ay * scaleA * (3 + xWarp * 9)) + phase);
        const weaveB = Math.cos(bx * (7 + xDetail * 24) * scaleB - Math.cos(by * scaleB * (2 + xScale * 8)) - phase * 0.9);
        const crossing = 0.5 + 0.5 * Math.sin((weaveA - weaveB) * Math.PI);
        const overMask = clamp01((crossing - (0.2 + xThreshold * 0.52)) * (1.6 + xContrast * 2.5));
        const underMask = clamp01((1 - crossing) * (0.7 + xContrast * 0.8));
        const relief = clamp01(Math.abs(overMask - underMask) * (0.62 + xContrast * 0.28) + (1 - Math.abs(weaveA)) * 0.14 + (1 - Math.abs(weaveB)) * 0.14);
        const threadShadow = clamp01((0.5 - (overMask - underMask) * 0.5) * (0.22 + xWarp * 0.18) + (1 - lum) * 0.08);
        const travel = (overMask - underMask) * (1.2 + xWarp * 20);
        const sr = sampleChannel(x + travel * 0.8, y - travel * 0.2, 0);
        const sg = sampleChannel(x - travel * 0.4, y + travel * 0.7, 1);
        const sb = sampleChannel(x + travel * 0.25, y - travel * 0.75, 2);
        const [bh, bs, bl] = rgbToHsl(sr, sg, sb);
        const hueA = (bh + xHue + weaveA * 34 + 22 + 360) % 360;
        const hueB = (bh + xHue * 0.72 + 156 + weaveB * 28 + 360) % 360;
        const [fr, fg, fb] = hslToRgb(
          hueA,
          clamp01(0.42 + xSplit * 0.32 + overMask * 0.2),
          clamp01(0.16 + bl * 0.46 + overMask * 0.24)
        );
        const [br, bg, bb] = hslToRgb(
          hueB,
          clamp01(0.26 + xSplit * 0.24 + underMask * 0.22),
          clamp01(0.1 + bl * 0.28 + underMask * 0.14)
        );
        const stitch = clamp01((1 - Math.abs(weaveA)) * (0.24 + xDetail * 0.7) + (1 - Math.abs(weaveB)) * (0.2 + xDetail * 0.62));
        const sheen = Math.pow(clamp01(overMask * (0.52 + xGlow * 0.48) + relief * 0.18), 1.18) * (5 + xGlow * 34);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.6)), Math.floor(y * (1 + xGrain * 3.6)), 76) - 0.5) * (2 + xGrain * 12);
        let rr = fr * overMask + br * (1 - overMask);
        let rg = fg * overMask + bg * (1 - overMask);
        let rb = fb * overMask + bb * (1 - overMask);
        rr = rr * (1 - threadShadow * 0.24) + stitch * 6 + sheen + grain;
        rg = rg * (1 - threadShadow * 0.24) + stitch * 5 + sheen * 0.74 + grain * 0.86;
        rb = rb * (1 - threadShadow * 0.24) + stitch * 4 + sheen * 0.48 + grain * 0.92;
        const keepBase = clamp01(xBlend * 0.3);
        const outR = rr * (1 - keepBase) + r * keepBase;
        const outG = rg * (1 - keepBase) + g * keepBase;
        const outB = rb * (1 - keepBase) + b * keepBase;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'haze') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radial = Math.sqrt(nx * nx + ny * ny);
        const lum = sampleLuma(x, y);
        const horizon = clamp01(0.12 + xThreshold * 0.54);
        const depth = clamp01((ny + 0.5) * (0.42 + xScale * 0.82) + radial * (0.1 + xWarp * 0.34));
        const strata = Math.sin(ny * (12 + xDetail * 22) + nx * (2 + xWarp * 8) + phase * 1.1);
        const drift = (Math.sin((x + y) * 0.005 * (5 + xDetail * 12) + phase) * 0.5 + 0.5) * (0.08 + xGrain * 0.32);
        const fog = clamp01(depth + drift * 0.6 + strata * 0.08);
        const nearShift = fog * (1.4 + xWarp * 24);
        const midShift = fog * (2 + xWarp * 31);
        const farShift = fog * (2.6 + xWarp * 38);
        const nearR = sampleChannel(x - nearShift * 0.4, y - nearShift, 0);
        const nearG = sampleChannel(x, y - nearShift, 1);
        const nearB = sampleChannel(x + nearShift * 0.4, y - nearShift, 2);
        const midR = sampleChannel(x - midShift * 0.28, y - midShift * 1.08, 0);
        const midG = sampleChannel(x, y - midShift * 1.08, 1);
        const midB = sampleChannel(x + midShift * 0.28, y - midShift * 1.08, 2);
        const farR = sampleChannel(x - farShift * 0.2, y - farShift * 1.25, 0);
        const farG = sampleChannel(x, y - farShift * 1.25, 1);
        const farB = sampleChannel(x + farShift * 0.2, y - farShift * 1.25, 2);
        const layMix = clamp01(0.32 + fog * 0.62);
        const midMix = clamp01(0.28 + fog * 0.4);
        const mixR = mixUnit(nearR, midR, midMix) * (1 - layMix) + farR * layMix;
        const mixG = mixUnit(nearG, midG, midMix) * (1 - layMix) + farG * layMix;
        const mixB = mixUnit(nearB, midB, midMix) * (1 - layMix) + farB * layMix;
        const [nh, ns, nl] = rgbToHsl(mixR, mixG, mixB);
        const hazeHue = (nh + xHue + fog * 26 + 360) % 360;
        const sat = clamp01(ns * (0.82 - fog * (0.46 + xContrast * 0.18)) + xSplit * 0.08);
        const lig = clamp01(nl * (0.88 + xContrast * 0.2) + fog * (0.2 + xGlow * 0.22) - lum * fog * 0.08);
        const [baseR, baseG, baseB] = hslToRgb(hazeHue, sat, lig);
        const [coolR, coolG, coolB] = hslToRgb((208 + xHue * 0.36 + strata * 8 + 360) % 360, clamp01(0.12 + xSplit * 0.12), 0.78);
        const [warmR, warmG, warmB] = hslToRgb((38 + xHue * 0.18 + phase * 12 + 360) % 360, clamp01(0.18 + xGlow * 0.12), 0.74);
        const horizonBloom = Math.exp(-Math.pow((ny - (horizon - 0.08)) * (3 + xWarp * 5), 2)) * (0.06 + xGlow * 0.28);
        let rr = baseR * (1 - fog) + coolR * fog;
        let rg = baseG * (1 - fog) + coolG * fog;
        let rb = baseB * (1 - fog) + coolB * fog;
        rr = rr * (1 - horizonBloom) + warmR * horizonBloom;
        rg = rg * (1 - horizonBloom) + warmG * horizonBloom;
        rb = rb * (1 - horizonBloom) + warmB * horizonBloom;
        newR = Math.round(r * (1 - xIntensity) + rr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + rg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + rb * xIntensity);
      } else if (colorType === 'splitgrade') {
        const lum = sampleLuma(x, y);
        const pivot = clamp01(0.28 + xSplit * 0.44);
        const softness = 0.04 + xScale * 0.26;
        const shadowWeight = 1 - smoothstep(pivot - softness, pivot + softness, lum);
        const highlightWeight = smoothstep(pivot - softness, pivot + softness, lum);
        const midWeight = clamp01(1 - shadowWeight - highlightWeight);
        const baseHue = xHue + xPhase * 46;
        const shadowHue = (226 + baseHue * 0.9 + xWarp * 26 + 360) % 360;
        const midHue = (shadowHue + 92 + xDetail * 18) % 360;
        const highlightHue = (shadowHue + 186 + xGlow * 54) % 360;
        const shadowSat = clamp01(0.24 + xWarp * 0.6);
        const midSat = clamp01(0.16 + xDetail * 0.4);
        const highlightSat = clamp01(0.24 + xGlow * 0.68);
        const curveLum = Math.pow(clamp01(lum), 1.16 - xContrast * 0.62);
        const shadowLum = clamp01(curveLum * (0.56 + xThreshold * 0.36));
        const midLum = clamp01(curveLum * (0.82 + xDetail * 0.2));
        const highlightLum = clamp01(curveLum * (0.92 + xGlow * 0.24) + highlightWeight * 0.08);
        const [sr, sg, sb] = hslToRgb(shadowHue, shadowSat, shadowLum);
        const [mr, mg, mb] = hslToRgb(midHue, midSat, midLum);
        const [hr, hg, hb] = hslToRgb(highlightHue, highlightSat, highlightLum);
        const gradedR = sr * shadowWeight + mr * midWeight + hr * highlightWeight;
        const gradedG = sg * shadowWeight + mg * midWeight + hg * highlightWeight;
        const gradedB = sb * shadowWeight + mb * midWeight + hb * highlightWeight;
        const toneLift = (highlightWeight - shadowWeight) * (7 + xContrast * 16);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 4)), Math.floor(y * (1 + xGrain * 4)), 404) - 0.5) * (2 + xGrain * 14);
        const preserve = clamp01(xBlend * 0.58);
        const mixR = clamp01(((gradedR + toneLift + grain) * (1 - preserve) + r * preserve) / 255) * 255;
        const mixG = clamp01(((gradedG + toneLift * 0.75 + grain * 0.86) * (1 - preserve) + g * preserve) / 255) * 255;
        const mixB = clamp01(((gradedB + toneLift * 0.42 + grain * 1.12) * (1 - preserve) + b * preserve) / 255) * 255;
        newR = Math.round(r * (1 - xIntensity) + mixR * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + mixG * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + mixB * xIntensity);
      } else if (colorType === 'relight') {
        const lum = sampleLuma(x, y);
        const gx1 = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy1 = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const gx2 = sampleLuma(x + 2, y) - sampleLuma(x - 2, y);
        const gy2 = sampleLuma(x, y + 2) - sampleLuma(x, y - 2);
        const gx = gx1 * 0.68 + gx2 * 0.32;
        const gy = gy1 * 0.68 + gy2 * 0.32;
        const localAvg = (
          sampleLuma(x - 2, y)
          + sampleLuma(x + 2, y)
          + sampleLuma(x, y - 2)
          + sampleLuma(x, y + 2)
          + lum
        ) / 5;
        const cavity = clamp01((localAvg - lum) * (1.8 + xThreshold * 3.8));
        const bump = 0.7 + xWarp * 3.6;
        let nx = -gx * bump;
        let ny = -gy * bump;
        let nz = 1;
        const nLen = Math.max(1e-5, Math.hypot(nx, ny, nz));
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
        const azimuth = xPhase * Math.PI * 2;
        const elevation = 0.24 + xScale * 0.92;
        const lx = Math.cos(azimuth) * Math.cos(elevation);
        const ly = Math.sin(azimuth) * Math.cos(elevation);
        const lz = Math.sin(elevation);
        const key = clamp01(nx * lx + ny * ly + nz * lz);
        const flx = -lx * 0.72;
        const fly = -ly * 0.48;
        const flz = 0.46;
        const fLen = Math.max(1e-5, Math.hypot(flx, fly, flz));
        const fill = clamp01(nx * (flx / fLen) + ny * (fly / fLen) + nz * (flz / fLen));
        const hx = lx + flx / fLen;
        const hy = ly + fly / fLen;
        const hz = lz + flz / fLen;
        const hLen = Math.max(1e-5, Math.hypot(hx, hy, hz));
        const spec = Math.pow(clamp01(nx * (hx / hLen) + ny * (hy / hLen) + nz * (hz / hLen)), 10 + xDetail * 68) * (0.04 + xGlow * 1.18);
        const side = Math.abs(nx * ly - ny * lx);
        const rim = Math.pow(clamp01(side * (1 - key * 0.55)), 1.1 + (1 - xDetail) * 1.8) * (0.05 + xSplit * 0.32);
        const ambient = 0.22 + xThreshold * 0.2;
        const relight = clamp01(ambient + key * (0.54 + xContrast * 0.74) + fill * (0.12 + (1 - xContrast) * 0.22) + rim * 0.7 - cavity * (0.12 + xThreshold * 0.24));
        const coolHue = (214 + xHue * 0.66 + xSplit * 22 + 360) % 360;
        const warmHue = (32 + xHue * 0.42 - xSplit * 20 + 360) % 360;
        const [coolR, coolG, coolB] = hslToRgb(coolHue, clamp01(0.18 + xSplit * 0.26), 0.3);
        const [warmR, warmG, warmB] = hslToRgb(warmHue, clamp01(0.24 + xSplit * 0.22), 0.64);
        const warmth = smoothstep(0.16, 0.84, key);
        const tintR = coolR * (1 - warmth) + warmR * warmth;
        const tintG = coolG * (1 - warmth) + warmG * warmth;
        const tintB = coolB * (1 - warmth) + warmB * warmth;
        const tintAmount = 0.04 + xSplit * 0.16 + rim * 0.08;
        const relitR = r * (0.66 + relight * 0.74) + tintR * tintAmount + spec * 24;
        const relitG = g * (0.66 + relight * 0.74) + tintG * tintAmount + spec * 18;
        const relitB = b * (0.66 + relight * 0.74) + tintB * tintAmount + spec * 12;
        const preserve = clamp01(xBlend * 0.58);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 2.8)), Math.floor(y * (1 + xGrain * 2.8)), 405) - 0.5) * (1 + xGrain * 6);
        const mixR = clamp01(((relitR + grain) * (1 - preserve) + r * preserve) / 255) * 255;
        const mixG = clamp01(((relitG + grain * 0.88) * (1 - preserve) + g * preserve) / 255) * 255;
        const mixB = clamp01(((relitB + grain * 1.04) * (1 - preserve) + b * preserve) / 255) * 255;
        newR = Math.round(r * (1 - xIntensity) + mixR * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + mixG * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + mixB * xIntensity);
      } else if (colorType === 'datamosh') {
        const phase = xPhase * Math.PI * 2;
        const blockSize = Math.max(4, Math.round(8 + xScale * 56));
        const bx = Math.floor(x / blockSize);
        const by = Math.floor(y / blockSize);
        const bandStep = Math.max(2, Math.round(5 + xDetail * 44));
        const band = Math.floor(y / bandStep);
        const bandNoise = hash2(band, 700 + Math.floor(xPhase * 1000), 540);
        const bandShift = (bandNoise - 0.5) * (10 + xWarp * 220);
        const gateThreshold = clamp01(0.18 + xThreshold * 0.7);
        const blockNoise = hash2(bx + Math.floor(phase * 6), by, 541);
        const glitchMask = blockNoise > gateThreshold ? 1 : 0;
        const driftNoise = (hash2(bx, by, 542) - 0.5) * (4 + xWarp * 64);
        const driftX = (bandShift + driftNoise) * glitchMask;
        const driftY = (hash2(by, bx, 543) - 0.5) * (xWarp * 22) * glitchMask;
        const tearMask = hash2(Math.floor((x + phase * 160) / blockSize), band, 544) > (0.986 - xDetail * 0.14) ? 1 : 0;
        const tearShift = tearMask * (14 + xWarp * 210);
        const rowWave = Math.sin((y * (0.015 + xDetail * 0.05)) + phase * 1.4) * (1 + xWarp * 26) * glitchMask;
        const shiftX = driftX + tearShift + rowWave;
        const shiftY = driftY;
        const smearLen = (1 + xSplit * 28) * (0.5 + glitchMask * 1.1);
        const chroma = (1 + xSplit * 9) * (0.45 + glitchMask * 0.55);
        const s1r = sampleChannel(x + shiftX + chroma, y + shiftY, 0);
        const s1g = sampleChannel(x + shiftX, y + shiftY, 1);
        const s1b = sampleChannel(x + shiftX - chroma, y + shiftY, 2);
        const s2r = sampleChannel(x + shiftX - smearLen * 0.9 + chroma * 0.6, y + shiftY, 0);
        const s2g = sampleChannel(x + shiftX - smearLen * 0.7, y + shiftY, 1);
        const s2b = sampleChannel(x + shiftX - smearLen * 1.1 - chroma * 0.5, y + shiftY, 2);
        const s3r = sampleChannel(x + shiftX - smearLen * 1.8 + chroma * 0.35, y + shiftY, 0);
        const s3g = sampleChannel(x + shiftX - smearLen * 1.45, y + shiftY, 1);
        const s3b = sampleChannel(x + shiftX - smearLen * 2.1 - chroma * 0.3, y + shiftY, 2);
        const trailR = s1r * 0.56 + s2r * 0.31 + s3r * 0.13;
        const trailG = s1g * 0.58 + s2g * 0.29 + s3g * 0.13;
        const trailB = s1b * 0.52 + s2b * 0.3 + s3b * 0.18;
        const levels = Math.max(3, Math.round(2 + xPosterize));
        const qStep = 255 / Math.max(1, levels - 1);
        const quantize = (value: number) => Math.round(value / qStep) * qStep;
        const codecR = quantize(trailR);
        const codecG = quantize(trailG);
        const codecB = quantize(trailB);
        const bleed = clamp01(xGlow * (0.22 + glitchMask * 0.78));
        const prevR = sampleChannel(x - (2 + xSplit * 9), y, 0);
        const prevG = sampleChannel(x - (1 + xSplit * 6), y, 1);
        const prevB = sampleChannel(x - (3 + xSplit * 11), y, 2);
        const bleedR = codecR * (1 - bleed) + prevR * bleed;
        const bleedG = codecG * (1 - bleed * 0.9) + prevG * bleed * 0.9;
        const bleedB = codecB * (1 - bleed * 1.05) + prevB * Math.min(1, bleed * 1.05);
        const luma = sampleLuma(x + shiftX, y + shiftY);
        const lumaGate = clamp01((luma - (0.04 + xContrast * 0.7)) * (1.2 + xDetail * 3.8) + glitchMask * 0.34);
        const packetNoise = (hash2(Math.floor(x * (1 + xGrain * 7)), Math.floor(y * (1 + xGrain * 7)), 545) - 0.5) * (8 + xGrain * 64);
        const dropout = hash2(bx * 3, by * 5, 546) > (0.992 - xDetail * 0.045) ? 1 : 0;
        const dropR = dropout ? 255 : 0;
        const dropG = dropout ? 255 : 0;
        const dropB = dropout ? 255 : 0;
        const outR = bleedR + packetNoise + lumaGate * (22 + xGlow * 28) + dropR * 0.25;
        const outG = bleedG + packetNoise * 0.84 + lumaGate * (15 + xGlow * 19) + dropG * 0.2;
        const outB = bleedB + packetNoise * 1.16 + lumaGate * (28 + xGlow * 34) + dropB * 0.3;
        const preserve = clamp01(xBlend * 0.58);
        const mixR = clamp01((outR * (1 - preserve) + r * preserve) / 255) * 255;
        const mixG = clamp01((outG * (1 - preserve) + g * preserve) / 255) * 255;
        const mixB = clamp01((outB * (1 - preserve) + b * preserve) / 255) * 255;
        newR = Math.round(r * (1 - xIntensity) + mixR * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + mixG * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + mixB * xIntensity);
      } else if (colorType === 'quantum') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radial = Math.sqrt(nx * nx + ny * ny);
        const angle = Math.atan2(ny, nx);
        const fieldA = Math.sin((nx * (18 + xScale * 70) + ny * (9 + xWarp * 30)) + phase);
        const fieldB = Math.cos((nx * (11 + xWarp * 42) - ny * (15 + xScale * 58)) - phase * 1.15);
        const flow = (fieldA * 0.6 + fieldB * 0.4);
        const disp = flow * (1.2 + xWarp * 24) * (0.25 + radial * 0.95);
        const sr = sampleChannel(x + disp, y - disp * 0.4, 0);
        const sg = sampleChannel(x - disp * 0.6, y + disp * 0.55, 1);
        const sb = sampleChannel(x + disp * 0.32, y - disp * 0.8, 2);
        const lum = (sr * 0.299 + sg * 0.587 + sb * 0.114) / 255;
        const steps = Math.max(3, Math.round(xPosterize));
        const stepped = Math.round(lum * (steps - 1)) / Math.max(1, steps - 1);
        const burnGate = smoothstep(0.1 + xThreshold * 0.62, 1, stepped * 0.72 + Math.abs(flow) * 0.18 + (1 - radial) * 0.12);
        const edgeGlow = clamp01(
          (1 - Math.abs(Math.sin((nx - ny * 0.44) * (18 + xDetail * 68) + phase + flow * 4.4))) * (0.08 + xDetail * 0.28)
          + burnGate * 0.16
        );
        const [paperR, paperG, paperB] = hslToRgb((36 + xHue * 0.1 + 360) % 360, clamp01(0.12 + xSplit * 0.08), clamp01(0.78 - burnGate * 0.14));
        const [stainR, stainG, stainB] = hslToRgb(
          (14 + xHue * 0.34 + angle * 8 + 360) % 360,
          clamp01(0.32 + xSplit * 0.18),
          clamp01(0.16 + stepped * 0.32)
        );
        const [emberR, emberG, emberB] = hslToRgb(
          (24 + xHue * 0.4 + flow * 12 + 360) % 360,
          clamp01(0.56 + xSplit * 0.18),
          clamp01(0.24 + burnGate * (0.34 + xGlow * 0.16))
        );
        const [ashR, ashG, ashB] = hslToRgb((224 + xHue * 0.08 + 360) % 360, clamp01(0.04 + xSplit * 0.06), clamp01(0.18 + stepped * 0.26));
        const char = clamp01((1 - stepped) * (0.48 + xContrast * 0.24) + burnGate * 0.22);
        let rr = paperR * (1 - char) + stainR * char;
        let rg = paperG * (1 - char) + stainG * char;
        let rb = paperB * (1 - char) + stainB * char;
        rr = rr * (1 - burnGate * 0.62) + emberR * burnGate * 0.62;
        rg = rg * (1 - burnGate * 0.62) + emberG * burnGate * 0.62;
        rb = rb * (1 - burnGate * 0.62) + emberB * burnGate * 0.62;
        const smoke = clamp01((1 - burnGate) * (0.12 + radial * 0.12) + edgeGlow * 0.14);
        rr = rr * (1 - smoke * 0.24) + ashR * smoke * 0.24;
        rg = rg * (1 - smoke * 0.24) + ashG * smoke * 0.24;
        rb = rb * (1 - smoke * 0.24) + ashB * smoke * 0.24;
        const scorch = Math.pow(clamp01(burnGate * 0.68 + edgeGlow * 0.32), 1.18) * (6 + xGlow * 28);
        const grain = (hash2(Math.floor(x * (1 + xDetail * 4.4)), Math.floor(y * (1 + xDetail * 4.4)), 188) - 0.5) * (2 + xGrain * 16);
        const keepBase = clamp01(xBlend * 0.58);
        const mixR = clamp01((((rr + scorch * 0.8 + grain) * (1 - keepBase)) + r * keepBase) / 255) * 255;
        const mixG = clamp01((((rg + scorch * 0.56 + grain * 0.82) * (1 - keepBase)) + g * keepBase) / 255) * 255;
        const mixB = clamp01((((rb + scorch * 0.32 + grain) * (1 - keepBase)) + b * keepBase) / 255) * 255;
        newR = Math.round(r * (1 - xIntensity) + mixR * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + mixG * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + mixB * xIntensity);
      } else if (colorType === 'ultravox') {
        const phase = xPhase * Math.PI * 2;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const angle = Math.atan2(ny, nx);
        const radial = Math.sqrt(nx * nx + ny * ny);
        const invR = 1 / Math.max(1e-4, radial);
        const tangentX = -ny * invR;
        const tangentY = nx * invR;
        const ring = Math.sin(angle * (6 + xDetail * 24) + radial * (30 + xScale * 130) - phase * (1.6 + xWarp * 2.2));
        const spoke = Math.cos((nx * (34 + xWarp * 108) - ny * (24 + xWarp * 92)) + phase * 1.35);
        const carrier = Math.sin((x * 0.016 + y * 0.009) * (6 + xScale * 18) + phase * 2.4);
        const beam = smoothstep(0.08 + xThreshold * 0.58, 1, 0.5 + ring * 0.24 + spoke * 0.2 + carrier * 0.16 + (1 - radial) * 0.1);
        const drift = beam * (0.8 + xWarp * 22);
        const tr = sampleChannel(x + tangentX * drift, y + tangentY * drift, 0);
        const tg = sampleChannel(x - tangentX * drift * 0.65, y - tangentY * drift * 0.65, 1);
        const tb = sampleChannel(x + tangentY * drift * 0.48, y - tangentX * drift * 0.48, 2);
        const [bh, bs, bl] = rgbToHsl(tr, tg, tb);
        const mesh = Math.sin(x * (0.08 + xScale * 0.14)) * Math.sin(y * (0.08 + xScale * 0.14));
        const meshMask = clamp01((mesh * 0.5 + 0.5) * (0.14 + xDetail * 0.18));
        const accent = clamp01((0.5 + 0.5 * carrier) * (0.24 + xGlow * 0.18) + beam * 0.18);
        const [stockR, stockG, stockB] = hslToRgb((228 + xHue * 0.18 + 360) % 360, clamp01(0.1 + xSplit * 0.08), clamp01(0.08 + bl * 0.2));
        const [inkAR, inkAG, inkAB] = hslToRgb(
          (bh + xHue + 302 + beam * 54 + 360) % 360,
          clamp01(bs * (0.42 + xSplit * 0.28) + beam * 0.16),
          clamp01(0.16 + beam * (0.34 + xGlow * 0.18))
        );
        const [inkBR, inkBG, inkBB] = hslToRgb(
          (bh + xHue + 62 + accent * 48 + 360) % 360,
          clamp01(0.34 + xSplit * 0.3),
          clamp01(0.2 + accent * (0.28 + xGlow * 0.16))
        );
        let outR = stockR * (1 - beam * 0.68) + inkAR * beam * 0.68;
        let outG = stockG * (1 - beam * 0.68) + inkAG * beam * 0.68;
        let outB = stockB * (1 - beam * 0.68) + inkAB * beam * 0.68;
        outR = outR * (1 - accent * 0.42) + inkBR * accent * 0.42;
        outG = outG * (1 - accent * 0.42) + inkBG * accent * 0.42;
        outB = outB * (1 - accent * 0.42) + inkBB * accent * 0.42;
        const scan = 0.88 + 0.12 * Math.sin(y * (0.11 + xDetail * 0.18) + phase * 3.2);
        const halation = Math.pow(clamp01(beam * 0.74 + accent * 0.26), 1.22) * (5 + xGlow * 26);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.2)), Math.floor(y * (1 + xGrain * 3.2)), 199) - 0.5) * (2 + xGrain * 10 + meshMask * 6);
        outR = outR * scan + halation + grain;
        outG = outG * scan + halation * 0.74 + grain * 0.84;
        outB = outB * scan + halation * 1.02 + grain;
        const keepBase = clamp01(xBlend * 0.42);
        newR = Math.round(r * (1 - xIntensity) + (Math.max(0, Math.min(255, outR)) * (1 - keepBase) + r * keepBase) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (Math.max(0, Math.min(255, outG)) * (1 - keepBase) + g * keepBase) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (Math.max(0, Math.min(255, outB)) * (1 - keepBase) + b * keepBase) * xIntensity);
      } else if (colorType === 'glyphic') {
        const phase = xPhase * Math.PI * 2;
        const lum = sampleLuma(x, y);
        const levels = Math.max(2, Math.round(xPosterize));
        const stepped = Math.round(lum * (levels - 1)) / Math.max(1, levels - 1);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.sqrt(gx * gx + gy * gy) * (2.1 + xDetail * 4.8));
        const dir = Math.atan2(gy, gx);
        const strokeScale = 0.028 * (8 + xScale * 24);
        const stripeA = Math.sin((x * Math.cos(dir + phase * 0.35) + y * Math.sin(dir + phase * 0.35)) * strokeScale);
        const stripeB = Math.sin((x * Math.cos(dir + Math.PI * 0.5) + y * Math.sin(dir + Math.PI * 0.5)) * strokeScale * (0.72 + xWarp * 0.95) + phase * 0.75);
        const contour = fract(stepped * (4 + xDetail * 16) + phase * 0.22 + stripeB * 0.18);
        const lineWidth = 0.026 + (1 - xThreshold) * 0.15;
        const contourLine = contour < lineWidth || contour > 1 - lineWidth ? 1 : 0;
        const hatch = clamp01((1 - Math.abs(stripeA)) * (0.38 + xDetail * 0.8) + (1 - Math.abs(stripeB)) * (xSplit * 0.42));
        const hue = (204 + xHue + stepped * 154 + dir * 22 + 360) % 360;
        const sat = clamp01(0.28 + stepped * 0.46 + xSplit * 0.22);
        const lig = clamp01(0.08 + stepped * 0.58 + edge * 0.16 + xGlow * 0.08);
        const [gr, gg, gb] = hslToRgb(hue, sat, lig);
        const inkMask = clamp01(contourLine * (0.54 + xContrast * 0.36) + hatch * 0.32);
        const paperMix = clamp01(xBlend * 0.38);
        const paperR = 226;
        const paperG = 220;
        const paperB = 210;
        const rr = (gr * (1 - inkMask) + 18 * inkMask) * (1 - paperMix) + paperR * paperMix;
        const rg = (gg * (1 - inkMask) + 20 * inkMask) * (1 - paperMix) + paperG * paperMix;
        const rb = (gb * (1 - inkMask) + 24 * inkMask) * (1 - paperMix) + paperB * paperMix;
        newR = Math.round(r * (1 - xIntensity) + rr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + rg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + rb * xIntensity);
      } else if (colorType === 'spectralEtch') {
        const l = sampleLuma(x, y);
        const lR = sampleLuma(x + 1, y);
        const lL = sampleLuma(x - 1, y);
        const lU = sampleLuma(x, y - 1);
        const lD = sampleLuma(x, y + 1);
        const gx = lR - lL;
        const gy = lD - lU;
        const edge = clamp01(Math.sqrt(gx * gx + gy * gy) * (1.8 + seEdge * 3));
        const angle = Math.atan2(gy, gx);
        const density = 8 + seDensity * 72;
        const sweep = 0.5 + 0.5 * Math.sin((x + y) / Math.max(1, w + h) * density * Math.PI * 2 + angle * (1 + seTwist * 4));
        const prismWave = Math.sin((x * 0.012 + y * 0.008) * (10 + sePrism * 28) + angle * 2.4);
        const [baseHue, baseSat, baseLum] = rgbToHsl(r, g, b);
        const hue = (baseHue + seHueShift + (sweep - 0.5) * (160 * sePrism) + prismWave * 24) % 360;
        const sat = clamp01(baseSat * 0.4 + edge * (0.45 + sePrism * 0.5));
        const lum = clamp01(baseLum * 0.65 + sweep * 0.22 + edge * 0.35 + (hash2(x, y, 46) - 0.5) * seNoise * 0.22);
        const [er, eg, eb] = hslToRgb((hue + 360) % 360, sat, lum);
        newR = Math.round(r * (1 - seIntensity) + er * seIntensity);
        newG = Math.round(g * (1 - seIntensity) + eg * seIntensity);
        newB = Math.round(b * (1 - seIntensity) + eb * seIntensity);
      } else if (colorType === 'petrochrome') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const [hue, sat, lum] = rgbToHsl(r, g, b);
        const flowScale = 18 + pcFlow * 52;
        const swirl = Math.sin((nx * 1.3 + ny * 0.4) * flowScale + pcHeat * 4.6) + Math.cos((ny * 1.5 - nx * 0.25) * (flowScale * 0.85));
        const marble = Math.sin((nx + swirl * 0.08) * (24 + pcMarble * 46) + Math.cos(ny * 21));
        const visc = 0.35 + pcViscosity * 1.25;
        const hueShift = marble * (58 + pcHeat * 120) * visc;
        const satTarget = clamp01(sat * (0.7 + pcSaturation * 0.95) + Math.abs(marble) * 0.18);
        const lumTarget = clamp01(lum * (0.74 + pcLumaLock * 0.48) + marble * 0.09);
        const [pr, pg, pb] = hslToRgb((hue + hueShift + 360) % 360, satTarget, lumTarget);
        newR = Math.round(r * (1 - pcIntensity) + pr * pcIntensity);
        newG = Math.round(g * (1 - pcIntensity) + pg * pcIntensity);
        newB = Math.round(b * (1 - pcIntensity) + pb * pcIntensity);
      } else if (colorType === 'diffraction') {
        const angleRad = dfAngle * Math.PI / 180;
        const axis = (x * Math.cos(angleRad) + y * Math.sin(angleRad)) / Math.max(w, h);
        const bands = Math.sin(axis * (22 + dfBands * 110) + (x + y) * 0.002 * (1 + dfInterference * 10));
        const [hue, sat, lum] = rgbToHsl(r, g, b);
        const hueShift = bands * (46 + dfDispersion * 210);
        const sparkle = (hash2(Math.floor(x * (1 + dfSparkle * 2)), Math.floor(y * (1 + dfSparkle * 2)), 47) - 0.5) * dfSparkle * 0.24;
        const satTarget = clamp01(sat * (0.74 + dfDispersion * 0.66) + Math.abs(bands) * 0.14);
        const lumTarget = clamp01(lum * (0.84 + (1 - dfSoftness) * 0.2) + sparkle + bands * 0.05);
        const [dr, dg, db] = hslToRgb((hue + hueShift + 360) % 360, satTarget, lumTarget);
        newR = Math.round(r * (1 - dfIntensity) + dr * dfIntensity);
        newG = Math.round(g * (1 - dfIntensity) + dg * dfIntensity);
        newB = Math.round(b * (1 - dfIntensity) + db * dfIntensity);
      } else if (colorType === 'xenonBleed') {
        const lum = sampleLuma(x, y);
        const hot = clamp01((lum - xbThreshold) / Math.max(0.05, 1 - xbThreshold));
        const glowRadius = 1 + xbGlow * 9;
        const avgHot = (
          sampleLuma(x - glowRadius, y) +
          sampleLuma(x + glowRadius, y) +
          sampleLuma(x, y - glowRadius) +
          sampleLuma(x, y + glowRadius)
        ) * 0.25;
        const chroma = xbAberration * (1 + hot * 8);
        const xr = sampleChannel(x - chroma, y, 0);
        const xg = sampleChannel(x, y, 1);
        const xb = sampleChannel(x + chroma, y, 2);
        const pulse = 0.82 + 0.18 * Math.sin((x + y) * 0.012 * (1 + xbPulse * 4));
        const bloom = hot * (0.35 + xbBloom * 0.9) + avgHot * xbGlow * 0.6;
        const neonR = xr * (1 + bloom * 0.45);
        const neonG = xg * (1 + bloom * 0.22);
        const neonB = xb * (1 + bloom * (0.6 + xbBlueShift * 0.8));
        newR = Math.round(r * (1 - xbIntensity) + Math.max(0, Math.min(255, neonR * pulse)) * xbIntensity);
        newG = Math.round(g * (1 - xbIntensity) + Math.max(0, Math.min(255, neonG * pulse)) * xbIntensity);
        newB = Math.round(b * (1 - xbIntensity) + Math.max(0, Math.min(255, neonB * pulse)) * xbIntensity);
      } else if (colorType === 'enamelMelt') {
        const ny = y / Math.max(1, h - 1);
        const drip = Math.max(0, ny - 0.14) * (0.35 + emDrip * 1.3);
        const heatWave = Math.sin((x * 0.012 + y * 0.008) * (8 + emHeat * 24)) + Math.cos((x * 0.006 - y * 0.01) * (9 + emHeat * 20));
        const flowX = heatWave * emWarp * 10;
        const flowY = drip * (10 + emHeat * 26);
        const sr = sampleChannel(x + flowX, y - flowY, 0);
        const sg = sampleChannel(x + flowX, y - flowY, 1);
        const sb = sampleChannel(x + flowX, y - flowY, 2);
        const [eh, es, el] = rgbToHsl(sr, sg, sb);
        const sat = clamp01(es * (0.8 + emSaturation * 0.85));
        const lum = clamp01(el * (0.82 + emSheen * 0.3) - drip * emShadow * 0.18);
        const [mr, mg, mb] = hslToRgb(eh, sat, lum);
        newR = Math.round(r * (1 - emIntensity) + mr * emIntensity);
        newG = Math.round(g * (1 - emIntensity) + mg * emIntensity);
        newB = Math.round(b * (1 - emIntensity) + mb * emIntensity);
      } else if (colorType === 'topoWire') {
        const l = sampleLuma(x, y);
        const lx = sampleLuma(x + 1, y);
        const ly = sampleLuma(x, y + 1);
        const slope = Math.abs(l - lx) + Math.abs(l - ly);
        const contourScale = 4 + twContours * 48;
        const contour = fract(l * contourScale + (hash2(x, y, 48) - 0.5) * twNoise * 1.2);
        const width = 0.04 + (1 - twSpacing) * 0.12;
        const line = contour < width ? 1 : contour > 1 - width ? 1 : 0;
        const emboss = (sampleLuma(x + twEmboss * 3, y) - sampleLuma(x - twEmboss * 3, y)) * 0.5;
        const wireHue = (twHueDrift * 280 + slope * twSlope * 360 + l * 80) % 360;
        const [wr, wg, wb] = hslToRgb((wireHue + 360) % 360, clamp01(0.42 + slope * 1.6), clamp01(0.25 + line * 0.52 + emboss * 0.35));
        newR = Math.round(r * (1 - twIntensity) + wr * twIntensity);
        newG = Math.round(g * (1 - twIntensity) + wg * twIntensity);
        newB = Math.round(b * (1 - twIntensity) + wb * twIntensity);
      } else if (colorType === 'quantumTiles') {
        const cellSize = 8 + qtCell * 60;
        const phase = qtPhase * Math.PI * 2;
        const warp = Math.sin(y * 0.02 + phase) * qtWarp * cellSize * 0.7;
        const tx = Math.floor((x + warp) / cellSize);
        const ty = Math.floor((y - warp * 0.7) / cellSize);
        const seedX = hash2(tx, ty, 49);
        const seedY = hash2(tx, ty, 50);
        const offX = (seedX - 0.5) * qtScatter * cellSize * 1.8;
        const offY = (seedY - 0.5) * qtScatter * cellSize * 1.8;
        const split = qtSplit * 7;
        const bits = Math.max(2, Math.min(8, Math.floor(qtBits)));
        const levels = Math.pow(2, bits);
        const step = 255 / (levels - 1);
        const quantize = (v: number) => Math.floor(v / step + 0.5) * step;
        const qr = quantize(sampleChannel(x + offX + split, y + offY, 0));
        const qg = quantize(sampleChannel(x + offX, y + offY, 1));
        const qb = quantize(sampleChannel(x + offX - split, y + offY, 2));
        newR = Math.round(r * (1 - qtIntensity) + qr * qtIntensity);
        newG = Math.round(g * (1 - qtIntensity) + qg * qtIntensity);
        newB = Math.round(b * (1 - qtIntensity) + qb * qtIntensity);
      } else if (colorType === 'velvetNoir') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const [hue, sat, lum] = rgbToHsl(r, g, b);
        const radius = Math.sqrt(nx * nx + ny * ny);
        const vig = Math.pow(Math.max(0, 1 - radius * (1.2 + vnVignette * 1.2)), 1.2 + vnVignette * 2.5);
        const depth = Math.pow(lum, 0.8 + vnDepth * 1.8);
        const grain = (hash2(x, y, 51) - 0.5) * vnGrain * 0.24;
        const satTarget = clamp01(sat * (0.35 + vnSoft * 0.4) + 0.12);
        const lumTarget = clamp01(depth * (0.55 + vig * 0.45) + vnLift * 0.22 + grain);
        const [nr, ng, nb] = hslToRgb((vnTintHue + hue * 0.12 + 360) % 360, satTarget, lumTarget);
        newR = Math.round(r * (1 - vnIntensity) + nr * vnIntensity);
        newG = Math.round(g * (1 - vnIntensity) + ng * vnIntensity);
        newB = Math.round(b * (1 - vnIntensity) + nb * vnIntensity);
      } else if (colorType === 'risoheat') {
        const baseLum = clamp01(sampleLuma(x, y));
        const noise = (hash2(x, y, 61) - 0.5) * (0.06 + xScale * 0.16);
        let outR = 246 + noise * 64;
        let outG = 241 + noise * 52;
        let outB = 232 + noise * 40;
        const dot = 5 + xScale * 16;
        const phase = xPhase * Math.PI * 2;
        const pattern = (angle: number, bias: number) => {
          const c = Math.cos(angle);
          const s = Math.sin(angle);
          const rx = (x * c - y * s) / dot;
          const ry = (x * s + y * c) / dot;
          return 0.5 + 0.5 * Math.sin(rx * Math.PI * 2 + Math.cos(ry * Math.PI * 1.6 + bias));
        };
        const inv = 1 - baseLum;
        const cInk = clamp01(inv * (0.62 + 0.38 * pattern(phase + 0.3, 0.4)));
        const mInk = clamp01((0.42 + r / 255 * 0.34) * (0.45 + 0.55 * pattern(phase + 1.6, 1.7)));
        const yInk = clamp01((0.35 + g / 255 * 0.42) * (0.48 + 0.52 * pattern(phase + 2.55, 2.4)));
        const [cR, cG, cB] = hslToRgb((194 + xPhase * 18) % 360, 0.84, 0.46);
        const [mR, mG, mB] = hslToRgb((338 - xPhase * 24 + 360) % 360, 0.8, 0.5);
        const [yR, yG, yB] = hslToRgb((58 + xScale * 10) % 360, 0.86, 0.56);
        const lay = (ir: number, ig: number, ib: number, cov: number, gain: number) => {
          const ink = clamp01(cov * gain);
          outR = outR * (1 - ink) + ir * ink;
          outG = outG * (1 - ink) + ig * ink;
          outB = outB * (1 - ink) + ib * ink;
        };
        lay(cR, cG, cB, cInk, 0.55 + xIntensity * 0.5);
        lay(mR, mG, mB, mInk, 0.52 + xIntensity * 0.45);
        lay(yR, yG, yB, yInk, 0.48 + xIntensity * 0.42);
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'anodic') {
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const edge = clamp01(Math.sqrt(gx * gx + gy * gy) * (2.1 + xScale * 3.8));
        const angle = Math.atan2(gy, gx);
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const field = Math.sin((nx * 1.8 + ny * 0.75) * (10 + xScale * 26) + xPhase * Math.PI * 2)
          + Math.cos((ny * 1.4 - nx * 0.65) * (8 + xScale * 18) - xPhase * Math.PI * 2 * 0.65);
        const metal = clamp01(lum * 0.6 + edge * 0.7 + field * 0.14 + 0.14);
        const hue = (200 + angle * 57.3 * 0.7 + field * 62 + xPhase * 130 + 360) % 360;
        const sat = clamp01(0.24 + edge * 0.56 + xScale * 0.24);
        const lig = clamp01(0.08 + Math.pow(metal, 0.9) * 0.8);
        const [ar, ag, ab] = hslToRgb(hue, sat, lig);
        newR = Math.round(r * (1 - xIntensity) + ar * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + ag * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + ab * xIntensity);
      } else if (colorType === 'cyanotype') {
        const lum = sampleLuma(x, y);
        const edge = Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1));
        const grain = (hash2(x, y, 62) - 0.5) * (0.03 + xScale * 0.12);
        const blueHue = 214 + xPhase * 16 + Math.sin((x - y) * 0.01) * 7;
        const [br, bg, bb] = hslToRgb((blueHue + 360) % 360, clamp01(0.64 + edge * 0.2), clamp01(0.08 + lum * 0.34 + grain));
        const bleach = clamp01(Math.pow(lum, 1.65) * (0.55 + xScale * 0.25) + edge * 0.72);
        const paperR = 238;
        const paperG = 235;
        const paperB = 218;
        const cr = br * (1 - bleach) + paperR * bleach;
        const cg = bg * (1 - bleach) + paperG * bleach;
        const cb = bb * (1 - bleach) + paperB * bleach;
        newR = Math.round(r * (1 - xIntensity) + cr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + cg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + cb * xIntensity);
      } else if (colorType === 'infrared') {
        const lum = sampleLuma(x, y);
        const veg = clamp01((g / 255) * 1.1 - (b / 255) * 0.38 + lum * 0.24);
        const heat = clamp01((r / 255) * 0.65 + lum * 0.45 + (xPhase - 0.5) * 0.08);
        const edge = Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1));
        const drift = Math.sin((x + y) * (0.008 + xScale * 0.02) + xPhase * Math.PI * 2) * 18;
        const hue = (332 - veg * 165 - heat * 78 + drift + 360) % 360;
        const sat = clamp01(0.62 + veg * 0.28 + xScale * 0.18);
        const lig = clamp01(0.08 + heat * 0.6 + veg * 0.2 + edge * 0.12);
        const [ir, ig, ib] = hslToRgb(hue, sat, lig);
        newR = Math.round(r * (1 - xIntensity) + ir * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + ig * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + ib * xIntensity);
      } else if (colorType === 'velvia') {
        const [hue, sat, lum] = rgbToHsl(r, g, b);
        const zone = clamp01(Math.pow(lum, 0.88 - xScale * 0.2));
        const hueWave = Math.sin((hue / 180) * Math.PI * 3 + xPhase * Math.PI * 2) * (9 + xScale * 20);
        const split = (zone - 0.5) * (18 + xScale * 30);
        const targetHue = (hue + hueWave - split * 0.35 + 360) % 360;
        const targetSat = clamp01(Math.pow(sat, 0.72) * (1.35 + xScale * 0.75) + 0.08);
        const targetLum = clamp01(Math.pow(lum, 0.9) * (1.02 + xScale * 0.1) + (zone - 0.5) * 0.1);
        const [vr, vg, vb] = hslToRgb(targetHue, targetSat, targetLum);
        newR = Math.round(r * (1 - xIntensity) + vr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + vg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + vb * xIntensity);
      } else if (colorType === 'monolith') {
        const lum = clamp01(sampleLuma(x, y) + (hash2(x, y, 63) - 0.5) * 0.06);
        const levels = 3 + Math.round(xScale * 6);
        const stepped = Math.round(lum * levels) / Math.max(1, levels);
        const edge = clamp01((Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1))) * 2.5);
        const hueBase = 246 + xPhase * 82;
        const [sR, sG, sB] = hslToRgb(hueBase % 360, 0.24, 0.08);
        const [mR, mG, mB] = hslToRgb((hueBase + 36) % 360, 0.32, 0.3);
        const [hR, hG, hB] = hslToRgb((34 + xPhase * 30) % 360, 0.74, 0.72);
        const midMix = clamp01(stepped * 1.2);
        let mr = sR * (1 - midMix) + mR * midMix;
        let mg = sG * (1 - midMix) + mG * midMix;
        let mb = sB * (1 - midMix) + mB * midMix;
        const hiMix = clamp01((stepped - 0.42) * 1.9 + edge * 0.8);
        mr = mr * (1 - hiMix) + hR * hiMix;
        mg = mg * (1 - hiMix) + hG * hiMix;
        mb = mb * (1 - hiMix) + hB * hiMix;
        newR = Math.round(r * (1 - xIntensity) + mr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + mg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + mb * xIntensity);
      } else if (colorType === 'spectrine') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radius = Math.sqrt(nx * nx + ny * ny);
        const waveA = Math.sin((nx * 2.4 + ny * 1.15) * (11 + xScale * 34) + xPhase * Math.PI * 2);
        const waveB = Math.cos((ny * 2.2 - nx * 1.35) * (9 + xScale * 26) - xPhase * Math.PI * 2 * 0.7);
        const prism = clamp01((waveA + waveB) * 0.32 + 0.5);
        const edge = clamp01((Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1))) * 2.2);
        const hue = (prism * 286 + radius * 236 + xPhase * 146 + 360) % 360;
        const sat = clamp01(0.56 + prism * 0.34 + edge * 0.18);
        const lig = clamp01(0.12 + sampleLuma(x, y) * 0.42 + prism * 0.24 + edge * 0.18);
        const [sr, sg, sb] = hslToRgb(hue, sat, lig);
        newR = Math.round(r * (1 - xIntensity) + sr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + sg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + sb * xIntensity);
      } else if (colorType === 'acidwash') {
        const lum = sampleLuma(x, y);
        const grain = (hash2(x, y, 64) - 0.5) * 0.14;
        const wash = Math.sin((x * 0.018 + y * 0.013) * (5 + xScale * 20) + xPhase * 8)
          + Math.cos((x - y) * 0.015 * (6 + xScale * 16));
        const split = clamp01(wash * 0.32 + lum * 0.58 + 0.2 + grain);
        const [aR, aG, aB] = hslToRgb(96, 0.86, 0.58);
        const [bR, bG, bB] = hslToRgb(334, 0.82, 0.56);
        const [dR, dG, dB] = hslToRgb(274, 0.44, 0.16);
        let wr = aR * split + bR * (1 - split);
        let wg = aG * split + bG * (1 - split);
        let wb = aB * split + bB * (1 - split);
        const deep = clamp01((1 - lum) * (0.55 + xScale * 0.35));
        wr = wr * (1 - deep) + dR * deep;
        wg = wg * (1 - deep) + dG * deep;
        wb = wb * (1 - deep) + dB * deep;
        newR = Math.round(r * (1 - xIntensity) + wr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + wg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + wb * xIntensity);
      } else if (colorType === 'vapor') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radius = Math.sqrt(nx * nx + ny * ny);
        const horizon = clamp01(0.52 - ny * 0.92 + Math.sin(nx * 8 + xPhase * 6) * 0.08);
        const aberr = (2 + xScale * 10) * (0.35 + radius);
        const rr = sampleChannel(x - aberr, y, 0);
        const gg = sampleChannel(x, y, 1);
        const bb = sampleChannel(x + aberr, y, 2);
        const [srcHue] = rgbToHsl(rr, gg, bb);
        const hue = (296 + horizon * 72 + srcHue * 0.12 + xPhase * 28 + 360) % 360;
        const sat = clamp01(0.32 + horizon * 0.34 + xScale * 0.18);
        const lig = clamp01(0.2 + horizon * 0.46 + (1 - radius) * 0.14);
        const [vr, vg, vb] = hslToRgb(hue, sat, lig);
        const mist = clamp01(0.22 + Math.pow(1 - radius, 1.6) * 0.35);
        newR = Math.round(r * (1 - xIntensity) + (vr * (1 - mist) + rr * mist) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (vg * (1 - mist) + gg * mist) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (vb * (1 - mist) + bb * mist) * xIntensity);
      } else if (colorType === 'ember') {
        const lum = sampleLuma(x, y);
        const edge = Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1));
        const cell = 3 + xScale * 7;
        const spark = hash2(Math.floor(x / cell), Math.floor(y / cell), 65);
        const glow = clamp01(Math.pow(edge, 0.62) * (0.66 + xScale * 0.52) + Math.pow(lum, 1.32) * 0.24 + (spark > 0.972 ? 0.34 : 0));
        const hue = (16 + glow * 40 + (xPhase - 0.5) * 20 + 360) % 360;
        const sat = clamp01(0.62 + glow * 0.34);
        const lig = clamp01(0.04 + glow * 0.72 + lum * 0.18);
        const [er, eg, eb] = hslToRgb(hue, sat, lig);
        newR = Math.round(r * (1 - xIntensity) + er * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + eg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + eb * xIntensity);
      } else if (colorType === 'prismata') {
        const cell = 6 + xScale * 28;
        const tx = Math.floor(x / cell);
        const ty = Math.floor(y / cell);
        const jx = hash2(tx, ty, 66);
        const jy = hash2(tx, ty, 67);
        const sx = tx * cell + jx * cell;
        const sy = ty * cell + jy * cell;
        const sr = sampleChannel(sx, sy, 0);
        const sg = sampleChannel(sx, sy, 1);
        const sb = sampleChannel(sx, sy, 2);
        const [hue, sat, lum] = rgbToHsl(sr, sg, sb);
        const hueQ = Math.round((hue + xPhase * 120) / 14) * 14;
        const lumSteps = 4 + Math.round(xScale * 8);
        const lumQ = Math.round(lum * lumSteps) / Math.max(1, lumSteps);
        const facetEdge = clamp01((Math.abs(sampleLuma(x + 1, y) - sampleLuma(x - 1, y)) + Math.abs(sampleLuma(x, y + 1) - sampleLuma(x, y - 1))) * 2.4);
        const [pr, pg, pb] = hslToRgb((hueQ + 360) % 360, clamp01(sat * 0.7 + 0.26), clamp01(lumQ * 0.94 + 0.05 + facetEdge * 0.08));
        newR = Math.round(r * (1 - xIntensity) + pr * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + pg * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + pb * xIntensity);
      } else if (colorType === 'silkscreen') {
        const reg = 1.6 + xScale * 4.4;
        const ox = (xPhase - 0.5) * reg * 7;
        const oy = Math.sin(xPhase * Math.PI * 2) * reg * 5;
        const c = 1 - sampleChannel(x + ox, y - oy, 0) / 255;
        const m = 1 - sampleChannel(x - ox * 0.7, y + oy * 0.6, 1) / 255;
        const yk = 1 - sampleChannel(x + ox * 0.45, y + oy * 0.35, 2) / 255;
        const k = clamp01((1 - sampleLuma(x, y)) * (0.52 + xScale * 0.52));
        const dither = (hash2(Math.floor(x / 2), Math.floor(y / 2), 68) - 0.5) * 0.12;
        const cInk = clamp01((c - 0.42 + dither) * (2.3 + xScale * 2.1));
        const mInk = clamp01((m - 0.4 - dither * 0.6) * (2.2 + xScale * 2));
        const yInk = clamp01((yk - 0.38 + dither * 0.35) * (2.1 + xScale * 1.9));
        const kInk = clamp01((k - 0.35) * (2 + xScale * 1.8));
        let outR = 245;
        let outG = 240;
        let outB = 230;
        const [cR, cG, cB] = hslToRgb(194, 0.88, 0.44);
        const [mR, mG, mB] = hslToRgb(332, 0.83, 0.47);
        const [yR, yG, yB] = hslToRgb(54, 0.9, 0.58);
        const [kR, kG, kB] = hslToRgb(248, 0.18, 0.12);
        const pass = (ir: number, ig: number, ib: number, ink: number, gain: number) => {
          const amount = clamp01(ink * gain);
          outR = outR * (1 - amount) + ir * amount;
          outG = outG * (1 - amount) + ig * amount;
          outB = outB * (1 - amount) + ib * amount;
        };
        pass(cR, cG, cB, cInk, 0.64);
        pass(mR, mG, mB, mInk, 0.62);
        pass(yR, yG, yB, yInk, 0.58);
        pass(kR, kG, kB, kInk, 0.66);
        newR = Math.round(r * (1 - xIntensity) + outR * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + outG * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + outB * xIntensity);
      } else if (colorType === 'duotone') {
        const lum = sampleLuma(x, y);
        const pivot = clamp01(0.2 + xSplit * 0.62);
        const softness = 0.04 + (1 - xDetail) * 0.24;
        const curved = Math.pow(clamp01((lum - 0.5) * (0.8 + xScale * 1.8) + 0.5), 1.2 - xContrast * 0.52);
        const tone = smoothstep(pivot - softness, pivot + softness, curved);
        const shadowLift = 0.42 + xWarp * 0.36 + curved * 0.24;
        const highlightLift = 0.58 + xGlow * 0.34 + curved * 0.3;
        let sr = clamp01(duotoneShadowR * shadowLift);
        let sg = clamp01(duotoneShadowG * shadowLift);
        let sb = clamp01(duotoneShadowB * shadowLift);
        let hr = clamp01(duotoneHighlightR * highlightLift);
        let hg = clamp01(duotoneHighlightG * highlightLift);
        let hb = clamp01(duotoneHighlightB * highlightLift);
        if (Math.abs(xHue) > 0.01) {
          const [shHue, shSat, shLum] = rgbToHsl(sr * 255, sg * 255, sb * 255);
          const [hiHue, hiSat, hiLum] = rgbToHsl(hr * 255, hg * 255, hb * 255);
          const [adjSr, adjSg, adjSb] = hslToRgb(shHue + xHue, shSat, shLum);
          const [adjHr, adjHg, adjHb] = hslToRgb(hiHue + xHue, hiSat, hiLum);
          sr = clamp01(adjSr / 255);
          sg = clamp01(adjSg / 255);
          sb = clamp01(adjSb / 255);
          hr = clamp01(adjHr / 255);
          hg = clamp01(adjHg / 255);
          hb = clamp01(adjHb / 255);
        }
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.5)), Math.floor(y * (1 + xGrain * 3.5)), 611) - 0.5) * (2 + xGrain * 18);
        const duoR = (sr * (1 - tone) + hr * tone) * 255 + grain;
        const duoG = (sg * (1 - tone) + hg * tone) * 255 + grain * 0.85;
        const duoB = (sb * (1 - tone) + hb * tone) * 255 + grain * 1.1;
        const keepBase = clamp01(xBlend * 0.58);
        newR = Math.round(r * (1 - xIntensity) + (duoR * (1 - keepBase) + r * keepBase) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (duoG * (1 - keepBase) + g * keepBase) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (duoB * (1 - keepBase) + b * keepBase) * xIntensity);
      } else if (colorType === 'splitToning') {
        const lum = sampleLuma(x, y);
        const pivot = clamp01(0.24 + xSplit * 0.52);
        const softness = 0.03 + xScale * 0.28;
        const shadowW = 1 - smoothstep(pivot - softness, pivot + softness, lum);
        const highlightW = smoothstep(pivot - softness, pivot + softness, lum);
        const midW = clamp01(1 - shadowW - highlightW);
        const shadowHue = (214 + xHue + (xWarp - 0.5) * 180 + xPhase * 34 + 360) % 360;
        const highlightHue = (42 + xHue + (xGlow - 0.5) * 180 - xPhase * 28 + 360) % 360;
        const midHue = (shadowHue + 88) % 360;
        const [sr, sg, sb] = hslToRgb(shadowHue, clamp01(0.2 + xWarp * 0.55), clamp01(Math.pow(lum, 1.15) * (0.56 + xContrast * 0.36)));
        const [mr, mg, mb] = hslToRgb(midHue, clamp01(0.08 + xDetail * 0.34), clamp01(lum * (0.88 + xContrast * 0.12)));
        const [hr, hg, hb] = hslToRgb(highlightHue, clamp01(0.22 + xGlow * 0.55), clamp01(lum * (0.92 + xContrast * 0.18) + highlightW * 0.08));
        const grain = (hash2(Math.floor(x * (1 + xGrain * 4.2)), Math.floor(y * (1 + xGrain * 4.2)), 612) - 0.5) * (1.5 + xGrain * 14);
        const outR = sr * shadowW + mr * midW + hr * highlightW + grain;
        const outG = sg * shadowW + mg * midW + hg * highlightW + grain * 0.9;
        const outB = sb * shadowW + mb * midW + hb * highlightW + grain * 1.05;
        const keepBase = clamp01(xBlend * 0.62);
        newR = Math.round(r * (1 - xIntensity) + (outR * (1 - keepBase) + r * keepBase) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (outG * (1 - keepBase) + g * keepBase) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (outB * (1 - keepBase) + b * keepBase) * xIntensity);
      } else if (colorType === 'filmLut') {
        const lum = sampleLuma(x, y);
        const rn = clamp01(r / 255);
        const gn = clamp01(g / 255);
        const bn = clamp01(b / 255);
        let outRn = rn;
        let outGn = gn;
        let outBn = bn;
        if (customFilmLut) {
          let inR = rn;
          let inG = gn;
          let inB = bn;
          if (filmLutInputTransform === 'linear') {
            inR = srgbToLinearUnit(rn);
            inG = srgbToLinearUnit(gn);
            inB = srgbToLinearUnit(bn);
          } else if (filmLutInputTransform === 'log') {
            inR = linearToLogLikeUnit(srgbToLinearUnit(rn));
            inG = linearToLogLikeUnit(srgbToLinearUnit(gn));
            inB = linearToLogLikeUnit(srgbToLinearUnit(bn));
          }
          const sampled = sampleCubeLut(customFilmLut, inR, inG, inB);
          if (filmLutInputTransform === 'linear') {
            outRn = linearToSrgbUnit(sampled[0]);
            outGn = linearToSrgbUnit(sampled[1]);
            outBn = linearToSrgbUnit(sampled[2]);
          } else if (filmLutInputTransform === 'log') {
            outRn = linearToSrgbUnit(logLikeToLinearUnit(sampled[0]));
            outGn = linearToSrgbUnit(logLikeToLinearUnit(sampled[1]));
            outBn = linearToSrgbUnit(logLikeToLinearUnit(sampled[2]));
          } else {
            outRn = sampled[0];
            outGn = sampled[1];
            outBn = sampled[2];
          }
          outRn = clamp01(outRn);
          outGn = clamp01(outGn);
          outBn = clamp01(outBn);
        } else {
          [outRn, outGn, outBn] = applyBuiltInFilmPreset(activeFilmLutPresetId as Exclude<FilmLutPresetId, 'custom'>, rn, gn, bn, lum);
        }
        const keepBase = customFilmLut ? clamp01(xBlend * 0.9) : clamp01(xBlend * 0.66);
        const lutR = outRn * 255;
        const lutG = outGn * 255;
        const lutB = outBn * 255;
        newR = Math.round(r * (1 - xIntensity) + (lutR * (1 - keepBase) + r * keepBase) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (lutG * (1 - keepBase) + g * keepBase) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (lutB * (1 - keepBase) + b * keepBase) * xIntensity);
      } else if (colorType === 'bleachBypass') {
        const edgePos = clamp01(xSplit);
        const perimeter = edgePos * 4;
        let originX = 0;
        let originY = 0;
        if (perimeter < 1) {
          originX = perimeter * w;
          originY = 0;
        } else if (perimeter < 2) {
          originX = w;
          originY = (perimeter - 1) * h;
        } else if (perimeter < 3) {
          originX = (3 - perimeter) * w;
          originY = h;
        } else {
          originX = 0;
          originY = (4 - perimeter) * h;
        }
        const inwardAngle = Math.atan2(h * 0.5 - originY, w * 0.5 - originX) + (xPhase - 0.5) * 1.5;
        const dirX = Math.cos(inwardAngle);
        const dirY = Math.sin(inwardAngle);
        const perpX = -dirY;
        const perpY = dirX;
        const px = x - originX;
        const py = y - originY;
        const along = px * dirX + py * dirY;
        const across = px * perpX + py * perpY;
        const reach = Math.min(w, h) * (0.34 + xGlow * 1.05);
        const width = Math.min(w, h) * (0.12 + xScale * 0.52);
        const falloff = 0.7 + xDetail * 2.8;
        const gateIn = smoothstep(-reach * 0.08, reach * 0.16, along);
        const gateOut = 1 - smoothstep(reach * (0.7 + xDetail * 0.22), reach * (1.1 + xDetail * 0.34), along);
        const primary = Math.exp(-Math.pow(Math.abs(across) / Math.max(1, width), 1.3 + falloff)) * gateIn * gateOut;
        const secondaryAlong = along - reach * (0.12 + xWarp * 0.26);
        const secondaryAcross = across - width * (0.18 + xWarp * 0.35);
        const secondary = Math.exp(-Math.pow(Math.abs(secondaryAcross) / Math.max(1, width * 0.85), 1.45 + falloff * 0.8))
          * Math.exp(-Math.pow(Math.max(0, secondaryAlong) / Math.max(1, reach * 0.52), 1.18))
          * gateOut;
        const hotCore = Math.exp(-Math.pow(Math.abs(across) / Math.max(1, width * 0.42), 1.7)) * gateIn * gateOut;
        const leakMix = clamp01(primary * (0.58 + xContrast * 0.48) + secondary * (0.22 + xWarp * 0.44));
        const hotMix = clamp01(hotCore * (0.2 + xContrast * 0.62));
        const tintHue = (20 + xHue + xWarp * 46 + 720) % 360;
        const fringeHue = (tintHue + 22 + xGlow * 28) % 360;
        const [lr, lg, lb] = hslToRgb(tintHue, clamp01(0.5 + xContrast * 0.34), clamp01(0.48 + xGlow * 0.18));
        const [fr, fg, fb] = hslToRgb(fringeHue, clamp01(0.42 + xScale * 0.26), clamp01(0.62 + xContrast * 0.12));
        const leakR = clamp01((lr / 255) * leakMix + (fr / 255) * secondary * 0.55 + hotMix * 0.98);
        const leakG = clamp01((lg / 255) * leakMix + (fg / 255) * secondary * 0.44 + hotMix * 0.62);
        const leakB = clamp01((lb / 255) * leakMix + (fb / 255) * secondary * 0.32 + hotMix * 0.18);
        const baseR = r / 255;
        const baseG = g / 255;
        const baseB = b / 255;
        const screenR = 1 - (1 - baseR) * (1 - leakR);
        const screenG = 1 - (1 - baseG) * (1 - leakG);
        const screenB = 1 - (1 - baseB) * (1 - leakB);
        const keepBase = clamp01(xBlend * 0.5);
        newR = Math.round((baseR * (1 - xIntensity) + (screenR * (1 - keepBase) + baseR * keepBase) * xIntensity) * 255);
        newG = Math.round((baseG * (1 - xIntensity) + (screenG * (1 - keepBase) + baseG * keepBase) * xIntensity) * 255);
        newB = Math.round((baseB * (1 - xIntensity) + (screenB * (1 - keepBase) + baseB * keepBase) * xIntensity) * 255);
      } else if (colorType === 'crossProcess') {
        const rn = r / 255;
        const gn = g / 255;
        const bn = b / 255;
        const cellSize = 5 + xScale * 22;
        const baseRotationDeg = (xPhase - 0.5) * 16;
        const softness = 0.014 + xDetail * 0.06;
        const toneSteps = Math.max(4, Math.round(xPosterize));
        const shapeMix = clamp01(xWarp) * 0.24;
        const misregister = xSplit * cellSize * 0.14;
        const paperNoise = (hash2(x, y, 52) - 0.5) * (0.012 + xDetail * 0.022);
        const dotGain = 0.92 + xContrast * 0.12;
        const quantizeCoverage = (value: number) =>
          Math.round(clamp01(value) * (toneSteps - 1)) / Math.max(1, toneSteps - 1);
        const plateCoverage = (value: number) => quantizeCoverage(Math.pow(clamp01(value), 0.9 - xContrast * 0.12));
        const screenDot = (
          coverage: number,
          angleDeg: number,
          ox: number,
          oy: number,
          ellipse: number,
          seed: number,
        ) => {
          const angle = ((angleDeg + baseRotationDeg) * Math.PI) / 180;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const sx = x + ox;
          const sy = y + oy;
          const rx = (sx * cosA - sy * sinA) / cellSize;
          const ry = (sx * sinA + sy * cosA) / cellSize;
          const fx = fract(rx) - 0.5;
          const fy = fract(ry) - 0.5;
          const stretchX = 1 + shapeMix * ellipse;
          const stretchY = 1 - shapeMix * ellipse * 0.62;
          const dx = fx * stretchX;
          const dy = fy * stretchY;
          const circle = Math.min(1.4, Math.sqrt(dx * dx + dy * dy) / 0.70710678118);
          const diamond = Math.min(1.4, (Math.abs(dx) + Math.abs(dy)) / 0.5);
          const distance = circle * (1 - shapeMix * 0.82) + diamond * (shapeMix * 0.82);
          const grain = (hash2(Math.floor(rx * 2), Math.floor(ry * 2), seed) - 0.5) * (0.018 + xDetail * 0.03);
          const radius = clamp01(Math.sqrt(plateCoverage(coverage)) * dotGain + grain);
          return 1 - smoothstep(Math.max(0, radius - softness), radius + softness, distance);
        };
        const c0 = 1 - rn;
        const m0 = 1 - gn;
        const y0 = 1 - bn;
        const kBase = Math.min(c0, Math.min(m0, y0));
        const blackGeneration = 0.56 + xContrast * 0.26;
        const k = clamp01(kBase * blackGeneration + Math.max(0, kBase - 0.48) * 0.22);
        const ucr = 0.78;
        const c = clamp01(c0 - k * ucr);
        const m = clamp01(m0 - k * ucr);
        const yInk = clamp01(y0 - k * ucr);
        const hueShift = xHue;
        const [cR, cG, cB] = hslToRgb((196 + hueShift + 360) % 360, 0.76, 0.48);
        const [mR, mG, mB] = hslToRgb((319 + hueShift + 360) % 360, 0.72, 0.48);
        const [yR, yG, yB] = hslToRgb((55 + hueShift + 360) % 360, 0.78, 0.56);
        const cyanAbsorb = [1 - cR / 255, 1 - cG / 255, 1 - cB / 255] as const;
        const magentaAbsorb = [1 - mR / 255, 1 - mG / 255, 1 - mB / 255] as const;
        const yellowAbsorb = [1 - yR / 255, 1 - yG / 255, 1 - yB / 255] as const;
        const blackAbsorb = [0.88, 0.88, 0.86] as const;
        const cDot = screenDot(c, 15, -misregister, misregister * 0.28, -0.55, 53);
        const mDot = screenDot(m, 75, misregister * 0.74, -misregister * 0.24, 0.58, 54);
        const yDot = screenDot(yInk, 0, misregister * 0.28, misregister * 0.42, 0.22, 55);
        const kDot = screenDot(k, 45, 0, 0, 0, 56);
        let outR = clamp01(0.974 + paperNoise * 0.9 - xBlend * 0.03);
        let outG = clamp01(0.965 + paperNoise * 0.7 - xBlend * 0.024);
        let outB = clamp01(0.944 + paperNoise * 0.52 - xBlend * 0.012);
        const applyPlate = (mask: number, absorb: readonly [number, number, number], density: number) => {
          const ink = clamp01(mask * density);
          outR *= 1 - ink * absorb[0];
          outG *= 1 - ink * absorb[1];
          outB *= 1 - ink * absorb[2];
        };
        applyPlate(cDot, cyanAbsorb, 0.86 + c * 0.12);
        applyPlate(mDot, magentaAbsorb, 0.84 + m * 0.12);
        applyPlate(yDot, yellowAbsorb, 0.78 + yInk * 0.1);
        applyPlate(kDot, blackAbsorb, 0.68 + k * 0.26);
        const keepBase = clamp01(xBlend * 0.42);
        newR = Math.round((rn * (1 - xIntensity) + (clamp01(outR) * (1 - keepBase) + rn * keepBase) * xIntensity) * 255);
        newG = Math.round((gn * (1 - xIntensity) + (clamp01(outG) * (1 - keepBase) + gn * keepBase) * xIntensity) * 255);
        newB = Math.round((bn * (1 - xIntensity) + (clamp01(outB) * (1 - keepBase) + bn * keepBase) * xIntensity) * 255);
      } else if (colorType === 'laplace') {
        const l0 = sampleLuma(x, y);
        const lL = sampleLuma(x - 1, y);
        const lR = sampleLuma(x + 1, y);
        const lU = sampleLuma(x, y - 1);
        const lD = sampleLuma(x, y + 1);
        const lap = lL + lR + lU + lD - l0 * 4;
        const gx = (lR - lL) * 0.5;
        const gy = (lD - lU) * 0.5;
        const grad = Math.hypot(gx, gy);
        const theta = Math.atan2(gy, gx);
        const phase = xPhase * Math.PI * 2;
        const anis = Math.sin(theta * (1 + xWarp * 3.2) + phase + l0 * (4 + xScale * 8));
        const edgeMask = smoothstep(0.02 + xThreshold * 0.2, 0.28 + xThreshold * 0.4, grad + Math.abs(lap) * (0.35 + xDetail * 0.8));
        const lapNorm = clamp01(0.5 + lap * (2.2 + xDetail * 4.6));
        const hue = (xHue + 210 + lapNorm * 180 + anis * 72 + 720) % 360;
        const sat = clamp01(0.18 + grad * (1 + xSplit * 1.2) + Math.abs(lap) * (0.5 + xDetail * 0.8));
        const lig = clamp01(l0 * (0.72 + xContrast * 0.32) + edgeMask * (0.18 + xGlow * 0.26) + (lapNorm - 0.5) * 0.22);
        const [lr, lg, lb] = hslToRgb(hue, sat, lig);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 4)), Math.floor(y * (1 + xGrain * 4)), 701) - 0.5) * (3 + xGrain * 16);
        const keepBase = clamp01(xBlend * 0.6);
        newR = Math.round(r * (1 - xIntensity) + ((lr + grain) * (1 - keepBase) + r * keepBase) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + ((lg + grain * 0.88) * (1 - keepBase) + g * keepBase) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + ((lb + grain * 1.1) * (1 - keepBase) + b * keepBase) * xIntensity);
      } else if (colorType === 'moire') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const phase = xPhase * Math.PI * 2;
        const angleA = phase * 0.25 + xWarp * Math.PI * 0.5;
        const angleB = angleA + Math.PI * (0.18 + xWarp * 0.28);
        const cosA = Math.cos(angleA), sinA = Math.sin(angleA);
        const cosB = Math.cos(angleB), sinB = Math.sin(angleB);
        const freqA = 8 + xScale * 48;
        const freqB = 7 + xDetail * 54;
        const ax = (nx * cosA + ny * sinA) * freqA;
        const ay = (-nx * sinA + ny * cosA) * freqB;
        const bx = (nx * cosB + ny * sinB) * (freqA * (0.92 + xSplit * 0.6));
        const by = (-nx * sinB + ny * cosB) * (freqB * (1.08 + xSplit * 0.6));
        const patternA = Math.sin(ax * Math.PI * 2 + phase) * Math.cos(ay * Math.PI * 2 - phase * 0.5);
        const patternB = Math.cos(bx * Math.PI * 2 - phase * 0.8) * Math.sin(by * Math.PI * 2 + phase * 0.4);
        const interference = 0.5 + 0.5 * (patternA * 0.58 + patternB * 0.42);
        const bands = smoothstep(0.16, 0.9, Math.abs(patternA - patternB) * (0.75 + xContrast * 1.2));
        const steps = Math.max(2, Math.round(xPosterize));
        const quantized = Math.round(interference * (steps - 1)) / Math.max(1, steps - 1);
        const disp = (patternA + patternB) * (0.8 + xWarp * 11) * (0.25 + bands * 0.75);
        const split = xSplit * (1 + bands * 8);
        const sr = sampleChannel(x + disp + split, y - disp * 0.45, 0);
        const sg = sampleChannel(x + disp * 0.7, y + disp * 0.22, 1);
        const sb = sampleChannel(x + disp - split, y + disp * 0.45, 2);
        const [hh, hs, hl] = rgbToHsl(sr, sg, sb);
        const hue = (hh + xHue + quantized * 220 + bands * 36 + 360) % 360;
        const sat = clamp01(hs * (0.72 + xContrast * 0.52) + bands * 0.32);
        const lig = clamp01(hl * (0.76 + xContrast * 0.36) + quantized * (0.18 + xGlow * 0.2));
        const [mr, mg, mb] = hslToRgb(hue, sat, lig);
        const glow = Math.pow(bands, 1.2) * (6 + xGlow * 36);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.4)), Math.floor(y * (1 + xGrain * 3.4)), 702) - 0.5) * (2 + xGrain * 12);
        const keepBase = clamp01(xBlend * 0.5);
        const outR = mr * (1 - keepBase) + r * keepBase + glow + grain;
        const outG = mg * (1 - keepBase) + g * keepBase + glow * 0.82 + grain * 0.9;
        const outB = mb * (1 - keepBase) + b * keepBase + glow * 1.08 + grain * 1.1;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'reaction') {
        const l0 = sampleLuma(x, y);
        const lL = sampleLuma(x - 1, y);
        const lR = sampleLuma(x + 1, y);
        const lU = sampleLuma(x, y - 1);
        const lD = sampleLuma(x, y + 1);
        const lUL = sampleLuma(x - 1, y - 1);
        const lUR = sampleLuma(x + 1, y - 1);
        const lDL = sampleLuma(x - 1, y + 1);
        const lDR = sampleLuma(x + 1, y + 1);
        const avgCross = (lL + lR + lU + lD) * 0.25;
        const avgDiag = (lUL + lUR + lDL + lDR) * 0.25;
        const lap = (avgCross * 0.72 + avgDiag * 0.28) - l0;
        const phase = xPhase * Math.PI * 2;
        const cell = 5 + xScale * 42;
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        let u = clamp01(l0 + (hash2(gx, gy, 711) - 0.5) * 0.12);
        let v = clamp01((1 - l0) * (0.42 + xSplit * 0.4) + (hash2(gx + 13, gy - 9, 712) - 0.5) * 0.15);
        const feed = 0.01 + xWarp * 0.08;
        const kill = 0.02 + xDetail * 0.085;
        const diffU = 0.16 + xScale * 0.28;
        const diffV = 0.08 + xScale * 0.22;
        const uvv = u * v * v;
        u = clamp01(u + diffU * lap - uvv + feed * (1 - u));
        v = clamp01(v + diffV * lap + uvv - (feed + kill) * v);
        const activator = clamp01(v * 1.3 + (0.5 + 0.5 * Math.sin((x + y) * (0.006 + xScale * 0.014) + phase)) * 0.22);
        const edge = clamp01(Math.abs(lap) * (4 + xContrast * 6));
        const hue = (xHue + 148 + (u - v) * 240 + activator * 120 + phase * 28 + 720) % 360;
        const sat = clamp01(0.24 + activator * (0.58 + xSplit * 0.28) + edge * 0.22);
        const lig = clamp01(0.06 + u * (0.52 + xContrast * 0.32) + activator * (0.22 + xGlow * 0.26));
        const [rr, rg, rb] = hslToRgb(hue, sat, lig);
        const bleed = edge * (5 + xGlow * 28);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.9)), Math.floor(y * (1 + xGrain * 3.9)), 703) - 0.5) * (2 + xGrain * 14);
        const keepBase = clamp01(xBlend * 0.54);
        const outR = rr * (1 - keepBase) + r * keepBase + bleed + grain;
        const outG = rg * (1 - keepBase) + g * keepBase + bleed * 0.82 + grain * 0.88;
        const outB = rb * (1 - keepBase) + b * keepBase + bleed * 0.68 + grain * 1.05;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'harmonic') {
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const radial = Math.sqrt(nx * nx + ny * ny);
        const theta = Math.atan2(ny, nx);
        const phase = xPhase * Math.PI * 2;
        const h1 = Math.sin(radial * (8 + xScale * 34) - phase);
        const h2 = Math.cos(theta * (3 + xWarp * 12) + phase * 1.2);
        const h3 = Math.sin((nx - ny) * (10 + xDetail * 24) + phase * 0.7);
        const harmonic = h1 * 0.42 + h2 * 0.36 + h3 * 0.22;
        const envelope = clamp01(0.5 + harmonic * 0.5);
        const overtone = Math.sin(theta * (5 + xDetail * 18) - radial * (12 + xScale * 22) + phase * 0.9);
        const band = clamp01(0.5 + overtone * 0.5);
        const disp = harmonic * (0.8 + xWarp * 8) * (0.3 + envelope);
        const split = xSplit * (1 + band * 8);
        const sr = sampleChannel(x + disp + split, y - disp * 0.35, 0);
        const sg = sampleChannel(x + disp * 0.7, y + disp * 0.18, 1);
        const sb = sampleChannel(x + disp - split, y + disp * 0.35, 2);
        const [hh, hs, hl] = rgbToHsl(sr, sg, sb);
        const hue = (hh + xHue + envelope * 200 + band * 70 + 360) % 360;
        const sat = clamp01(hs * (0.68 + xContrast * 0.58) + envelope * 0.34);
        const lig = clamp01(hl * (0.74 + xContrast * 0.34) + band * (0.2 + xGlow * 0.24));
        const [hr, hg, hb] = hslToRgb(hue, sat, lig);
        const resonance = Math.pow(envelope, 1.4) * (4 + xGlow * 32);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.6)), Math.floor(y * (1 + xGrain * 3.6)), 704) - 0.5) * (2 + xGrain * 10);
        const keepBase = clamp01(xBlend * 0.52);
        const outR = hr * (1 - keepBase) + r * keepBase + resonance + grain;
        const outG = hg * (1 - keepBase) + g * keepBase + resonance * 0.8 + grain * 0.9;
        const outB = hb * (1 - keepBase) + b * keepBase + resonance * 1.1 + grain * 1.08;
        newR = Math.round(r * (1 - xIntensity) + Math.max(0, Math.min(255, outR)) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + Math.max(0, Math.min(255, outG)) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + Math.max(0, Math.min(255, outB)) * xIntensity);
      } else if (colorType === 'isophote') {
        const lum = sampleLuma(x, y);
        const gx = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const gradMag = Math.hypot(gx, gy);
        const grad = Math.max(1e-4, gradMag);
        const theta = Math.atan2(gy, gx);
        const tx = -gy / grad;
        const ty = gx / grad;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const phase = xPhase * Math.PI * 2;
        const tangentCoord = (nx * tx + ny * ty) * (14 + xScale * 48);
        const normalCoord = (nx * (gx / grad) + ny * (gy / grad)) * (5 + xWarp * 14);
        const contourWave = Math.sin(tangentCoord + lum * (4 + xDetail * 14) + phase);
        const crossWave = Math.cos(normalCoord - phase * 0.68 + theta * 0.28);
        const plateWave = clamp01(0.5 + contourWave * 0.18 + crossWave * 0.12 + lum * (0.1 + xContrast * 0.12));
        const levels = Math.max(3, Math.round(3 + xDetail * 4));
        const plateStep = Math.round(plateWave * (levels - 1)) / Math.max(1, levels - 1);
        const ridge = clamp01(
          (1 - Math.abs(Math.sin(tangentCoord * (1.2 + xDetail * 1.4) + normalCoord * 0.35 + phase * 0.72)))
          * (0.08 + xDetail * 0.24)
          + gradMag * (0.12 + xContrast * 0.38)
        );
        const varnish = clamp01((0.5 + 0.5 * crossWave) * (0.2 + xGlow * 0.18) + ridge * 0.24);
        const stockHue = (42 + xHue * 0.08 + 720) % 360;
        const shadowHue = (220 + xHue * 0.36 + theta * 16 + 720) % 360;
        const spotHue = (18 + xHue * 0.24 + contourWave * 18 + 720) % 360;
        const [stockR, stockG, stockB] = hslToRgb(
          stockHue,
          clamp01(0.08 + xSplit * 0.08),
          clamp01(0.78 - xContrast * 0.06 + plateStep * 0.04)
        );
        const [shadowR, shadowG, shadowB] = hslToRgb(
          shadowHue,
          clamp01(0.16 + xSplit * 0.14 + ridge * 0.08),
          clamp01(0.12 + lum * 0.18 + (1 - plateStep) * 0.08)
        );
        const [spotR, spotG, spotB] = hslToRgb(
          spotHue,
          clamp01(0.24 + xSplit * 0.18 + varnish * 0.08),
          clamp01(0.32 + plateStep * (0.2 + xGlow * 0.12))
        );
        const shadowWeight = clamp01((1 - plateStep) * (0.42 + xContrast * 0.24) + ridge * 0.12);
        const spotWeight = clamp01(plateStep * (0.34 + xGlow * 0.18) + varnish * 0.12);
        let outR = stockR * (1 - shadowWeight) + shadowR * shadowWeight;
        let outG = stockG * (1 - shadowWeight) + shadowG * shadowWeight;
        let outB = stockB * (1 - shadowWeight) + shadowB * shadowWeight;
        outR = outR * (1 - spotWeight * 0.58) + spotR * spotWeight * 0.58;
        outG = outG * (1 - spotWeight * 0.58) + spotG * spotWeight * 0.58;
        outB = outB * (1 - spotWeight * 0.58) + spotB * spotWeight * 0.58;
        const emboss = Math.pow(varnish, 1.12) * (4 + xGlow * 20);
        const printGrain = (hash2(Math.floor(x * (1 + xGrain * 4.2)), Math.floor(y * (1 + xGrain * 4.2)), 618) - 0.5) * (1 + xGrain * 6);
        const preserve = clamp01(xBlend * 0.46);
        outR = (outR + emboss + printGrain) * (1 - preserve) + r * preserve;
        outG = (outG + emboss * 0.76 + printGrain * 0.88) * (1 - preserve) + g * preserve;
        outB = (outB + emboss * 0.38 + printGrain * 0.8) * (1 - preserve) + b * preserve;
        newR = Math.round(r * (1 - xIntensity) + (clamp01(outR / 255) * 255) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (clamp01(outG / 255) * 255) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (clamp01(outB / 255) * 255) * xIntensity);
      } else if (colorType === 'eigenmap') {
        const lum = sampleLuma(x, y);
        const gx0 = sampleLuma(x + 1, y) - sampleLuma(x - 1, y);
        const gy0 = sampleLuma(x, y + 1) - sampleLuma(x, y - 1);
        const gx1 = sampleLuma(x + 2, y) - sampleLuma(x - 2, y);
        const gy1 = sampleLuma(x, y + 2) - sampleLuma(x, y - 2);
        const gx = gx0 * 0.62 + gx1 * 0.38;
        const gy = gy0 * 0.62 + gy1 * 0.38;
        const gxx = gx * gx;
        const gyy = gy * gy;
        const gxy = gx * gy;
        const trace = gxx + gyy;
        const delta = Math.sqrt(Math.max(0, trace * trace * 0.25 - (gxx * gyy - gxy * gxy)));
        const lambda1 = trace * 0.5 + delta;
        const lambda2 = trace * 0.5 - delta;
        const coherence = (lambda1 - lambda2) / Math.max(1e-4, lambda1 + lambda2);
        const theta = 0.5 * Math.atan2(2 * gxy, gxx - gyy);
        const axisX = Math.cos(theta);
        const axisY = Math.sin(theta);
        const crossX = -axisY;
        const crossY = axisX;
        const nx = x / Math.max(1, w - 1) - 0.5;
        const ny = y / Math.max(1, h - 1) - 0.5;
        const phase = xPhase * Math.PI * 2;
        const lamella = Math.sin((nx * axisX + ny * axisY) * (14 + xScale * 46) + phase + coherence * (1.2 + xWarp * 2.2));
        const crossBand = Math.cos((nx * crossX + ny * crossY) * (5 + xWarp * 14) - phase * 0.72);
        const rib = Math.sin((nx * axisX + ny * axisY) * (24 + xScale * 72) + crossBand * 1.4 + phase * 0.4);
        const anis = clamp01(coherence * (0.84 + xDetail * 1.5));
        const foilMask = smoothstep(0.06 + xThreshold * 0.4, 1, anis * 0.74 + (1 - Math.abs(lamella)) * (0.18 + xDetail * 0.18));
        const groove = clamp01((1 - Math.abs(rib)) * (0.1 + xDetail * 0.26) + foilMask * 0.18);
        const field = clamp01(0.38 + foilMask * 0.42 + (0.5 + 0.5 * crossBand) * 0.16 + lum * 0.04);
        const baseHue = (222 + xHue * 0.12 + 720) % 360;
        const coolHue = (210 + xHue * 0.34 + theta * 12 + 720) % 360;
        const warmHue = (34 + xHue * 0.18 + lamella * 16 + 720) % 360;
        const [baseR, baseG, baseB] = hslToRgb(
          baseHue,
          clamp01(0.04 + xSplit * 0.06),
          clamp01(0.16 + lum * 0.22)
        );
        const [coolR, coolG, coolB] = hslToRgb(
          coolHue,
          clamp01(0.12 + xSplit * 0.14 + foilMask * 0.06),
          clamp01(0.22 + field * 0.24)
        );
        const [warmR, warmG, warmB] = hslToRgb(
          warmHue,
          clamp01(0.16 + xSplit * 0.16 + groove * 0.08),
          clamp01(0.34 + groove * (0.18 + xGlow * 0.12))
        );
        let outR = baseR * (1 - foilMask) + coolR * foilMask;
        let outG = baseG * (1 - foilMask) + coolG * foilMask;
        let outB = baseB * (1 - foilMask) + coolB * foilMask;
        const warmMix = clamp01(groove * (0.44 + xGlow * 0.16) + field * 0.08);
        outR = outR * (1 - warmMix * 0.58) + warmR * warmMix * 0.58;
        outG = outG * (1 - warmMix * 0.58) + warmG * warmMix * 0.58;
        outB = outB * (1 - warmMix * 0.58) + warmB * warmMix * 0.58;
        const clearcoat = Math.pow(clamp01(foilMask * 0.56 + groove * 0.44), 1.16) * (5 + xGlow * 28);
        const grain = (hash2(Math.floor(x * (1 + xGrain * 3.2)), Math.floor(y * (1 + xGrain * 3.2)), 616) - 0.5) * (1 + xGrain * 5);
        const preserve = clamp01(xBlend * 0.52);
        outR = (outR + clearcoat + grain) * (1 - preserve) + r * preserve;
        outG = (outG + clearcoat * 0.74 + grain * 0.88) * (1 - preserve) + g * preserve;
        outB = (outB + clearcoat * 0.42 + grain * 0.84) * (1 - preserve) + b * preserve;
        newR = Math.round(r * (1 - xIntensity) + (clamp01(outR / 255) * 255) * xIntensity);
        newG = Math.round(g * (1 - xIntensity) + (clamp01(outG / 255) * 255) * xIntensity);
        newB = Math.round(b * (1 - xIntensity) + (clamp01(outB / 255) * 255) * xIntensity);
      }
      
      output[i] = Math.max(0, Math.min(255, newR));
      output[i + 1] = Math.max(0, Math.min(255, newG));
      output[i + 2] = Math.max(0, Math.min(255, newB));
      output[i + 3] = a;
    }
  }, [
    colorType,
    kalSegments, kalRotation, kalOffset, kalMirrorType, kalReflections,
    kalDistortion, kalColorShift, kalScale, kalCenterX, kalCenterY,
    glIntensity, glRGBShift, glNoise, glScanLines, glBlockSize, glSpeed,
    prAngle, prSpread, prIntensity, prChromatic, prBlur, prOffset,
    fbLeakX, fbLeakY, fbBurnHue, fbBurnAmount, fbFade, fbVignette,
    auScale, auFlow, auHue1, auHue2, auSoftness, auIntensity,
    guScale, guMix, guFrequency, guAmplitude, guAngle, guWidth, guContrast, guColorHue, guColorSaturation, guColorBrightness,
    crtStyle, crtDistortion, crtBrightness, crtScanline, crtVignette, crtMix, crtFlicker,
    skEdgeWidth, skHatching, skNoise, skContrast, skIntensity,
    psThreshold, psIntensity, psDirection, psSortBy, psAxis, psMinRun, psSkip,
    voCells, voIntensity, voBlend, voJitter, voEdgeSoft, voColorMode,
    lcIntensity, lcFlow, lcScale, lcTurbulence, lcAngle, lcViscosity, lcChromatic, lcSwirl,
    fmAngle, fmStrength, fmTurbulence, fmViscosity, fmScale, fmIntensity,
    hgScanDensity, hgChromatic, hgNoise, hgThreshold, hgTilt, hgIntensity,
    pxAngle, pxLength, pxThreshold, pxFalloff, pxSoftness, pxIntensity,
    cwAmount, cwRPhase, cwGPhase, cwBPhase, cwCenter, cwIntensity,
    dgBlockSize, dgBits, dgShift, dgNoise, dgScanline, dgIntensity,
    hvCenterX, hvCenterY, hvHueSpread, hvFalloff, hvTwist, hvIntensity,
    rfFocusX, rfFocusY, rfRadius, rfChromatic, rfSoftness, rfIntensity,
    rsDotSize, rsAngleA, rsAngleB, rsAngleC, rsInkAHue, rsInkBHue, rsInkCHue, rsMisregister, rsContrast, rsPaperGrain, rsLayersMode, rsIntensity,
    seDensity, seTwist, sePrism, seEdge, seNoise, seHueShift, seIntensity,
    pcFlow, pcMarble, pcViscosity, pcHeat, pcSaturation, pcLumaLock, pcIntensity,
    dfBands, dfDispersion, dfAngle, dfInterference, dfSoftness, dfSparkle, dfIntensity,
    xbThreshold, xbGlow, xbAberration, xbPulse, xbBlueShift, xbBloom, xbIntensity,
    emDrip, emHeat, emWarp, emSaturation, emShadow, emSheen, emIntensity,
    twContours, twSlope, twHueDrift, twEmboss, twNoise, twSpacing, twIntensity,
    qtCell, qtPhase, qtScatter, qtSplit, qtBits, qtWarp, qtIntensity,
    vnDepth, vnGrain, vnTintHue, vnVignette, vnLift, vnSoft, vnIntensity,
    xIntensity, xPhase, xScale, xDetail, xWarp, xContrast, xSplit, xGrain, xHue, xGlow, xThreshold, xPosterize, xBlend,
    duotoneShadowColor, duotoneHighlightColor, filmLutPreset, filmLutUpload, filmLutInputTransform
  ]);

  const processImage = useCallback(async (
    forExport = false,
    previewPass: 'auto' | 'refined' = 'auto',
    previewRequestId?: number,
  ) => {
    if (!uploadedImage || !originalImageRef.current) return;
    if (!forExport && previewPass === 'refined' && previewRequestId !== undefined && previewRequestId !== previewRequestIdRef.current) {
      return;
    }
    if (processingRef.current) {
      if (!forExport && previewPass === 'refined') return;
      queuedProcessRef.current = queuedProcessRef.current == null ? forExport : (queuedProcessRef.current || forExport);
      return;
    }
    
    processingRef.current = true;
    setIsProcessing(true);
    let shouldShowTaskStatus = forExport;
    
    try {
    const img = originalImageRef.current;
    const canvas = forExport ? canvasRef.current : previewCanvasRef.current;
    if (!canvas) return;
    if (!forExport && previewPass === 'auto' && previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    const activePreviewRequestId = !forExport && previewPass === 'auto'
      ? ++previewRequestIdRef.current
      : (previewRequestId ?? previewRequestIdRef.current);
    
    const activeType = resolveColorType(colorType);
    const profile = renderProfileRef.current;
    const activeSeed = seedLock ? (effectSeed >>> 0) : ((Date.now() >>> 0) ^ 0x9e3779b9);
    const effectTime = seedLock ? activeSeed * 0.001 : Date.now() * 0.001;
    const hasComposite =
      blendMode !== 'normal'
      || effectOpacity < 0.999
      || maskMode !== 'none'
      || invertMask
      || vignetteStrength > 0.0001
      || grainStrength > 0.0001;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const preferCpuReadback = forExport
      || hasComposite
      || !profile.supportsCanvasFilter
      || !COLOR_GPU_PREVIEW_ELIGIBLE.has(activeType);
    const ctx = canvas.getContext('2d', preferCpuReadback ? { willReadFrequently: true } : undefined);
    if (!ctx) return;
    
    const dpr = getInteractiveCanvasDpr(2);
    const containerMax = imageContainerRef.current
      ? Math.max(imageContainerRef.current.clientWidth, imageContainerRef.current.clientHeight)
      : 900;
    const adaptive = getAdaptivePreviewSize({
      sourceWidth: img.width,
      sourceHeight: img.height,
      containerMax,
      dpr,
      profile,
      minEdge: 840,
      edgeBoost: 1.08,
    });
    const wantsProgressivePreview = !forExport
      && previewPass === 'auto'
      && HEAVY_COLOR_PREVIEW_TYPES.has(activeType)
      && adaptive.width * adaptive.height > 780_000;
    const coarsePreview = wantsProgressivePreview
      ? getProgressivePreviewSize({
          baseWidth: adaptive.width,
          baseHeight: adaptive.height,
          profile,
          minEdge: 480,
          strength: activeType === 'filmLut' || activeType === 'bleachBypass' ? 0.72 : 0.66,
        })
      : null;
    shouldShowTaskStatus = forExport || wantsProgressivePreview || previewPass === 'refined';
    if (shouldShowTaskStatus) {
      updateTaskStatus({
        mode: forExport ? 'export' : 'preview',
        label: forExport ? 'Preparing export' : previewPass === 'refined' ? 'Refining preview' : 'Updating preview',
        detail: forExport ? 'Sizing full-resolution frame' : 'Sizing adaptive preview',
        progress: forExport ? 8 : 12,
      });
    }
    let w: number;
    let h: number;
    if (forExport) {
      w = img.width;
      h = img.height;
    } else {
      const fullPreviewSize = { width: adaptive.width, height: adaptive.height };
      if (!canvasSizeRef.current || canvasSizeRef.current.width !== fullPreviewSize.width || canvasSizeRef.current.height !== fullPreviewSize.height) {
        canvasSizeRef.current = fullPreviewSize;
      }
      if (wantsProgressivePreview && coarsePreview) {
        w = coarsePreview.width;
        h = coarsePreview.height;
      } else {
        w = canvasSizeRef.current.width;
        h = canvasSizeRef.current.height;
      }
    }
    canvas.width = w;
    canvas.height = h;
    const framedSource = document.createElement('canvas');
    framedSource.width = w;
    framedSource.height = h;
    const framedCtx = framedSource.getContext('2d');
    let sourceImage: CanvasImageSource = img;
    if (framedCtx) {
      drawFrameCropToCanvas(framedCtx, img, w, h, { x: frameCropX, y: frameCropY, width: frameCropWidth, height: frameCropHeight });
      sourceImage = framedSource;
      if (!forExport && compareMode) {
        const committedBasePreview = await commitCanvasPreview(framedSource, 'base', activePreviewRequestId);
        if (!committedBasePreview) {
          return;
        }
      }
    } else if (!forExport) {
      clearBasePreview();
    }
    if (shouldShowTaskStatus) {
      updateTaskStatus({
        mode: forExport ? 'export' : 'preview',
        label: forExport ? 'Preparing export' : previewPass === 'refined' ? 'Refining preview' : 'Updating preview',
        detail: 'Framing crop and source image',
        progress: forExport ? 28 : 36,
      });
    }
    
    const canUseGpuPreview = !forExport
      && !hasComposite
      && COLOR_GPU_PREVIEW_ELIGIBLE.has(activeType)
      && profile.supportsCanvasFilter
      && now >= gpuRetryAfterRef.current;

    if (canUseGpuPreview && tryGpuPreview(ctx, sourceImage, w, h, activeType, effectTime)) {
      setPreviewBackend((prev) => (prev === 'gpu' ? prev : 'gpu'));
      gpuFailureCountRef.current = 0;
      if (activePreviewRequestId !== previewRequestIdRef.current) {
        return;
      }
      const committedPreview = await commitCanvasPreview(canvas, 'processed', activePreviewRequestId);
      if (!committedPreview) return;
      return;
    }
    if (canUseGpuPreview) {
      gpuFailureCountRef.current += 1;
      const cooldown = profile.gpuRetryBaseMs * Math.pow(1.45, gpuFailureCountRef.current - 1);
      gpuRetryAfterRef.current = now + Math.min(18000, cooldown);
    }
    if (!forExport) setPreviewBackend((prev) => (prev === 'cpu' ? prev : 'cpu'));

    ctx.drawImage(sourceImage, 0, 0, w, h);
    if (shouldShowTaskStatus) {
      updateTaskStatus({
        mode: forExport ? 'export' : 'preview',
        label: forExport ? 'Rendering effect' : previewPass === 'refined' ? 'Refining preview' : 'Rendering preview',
        detail: `${colorTypes.find((entry) => entry.id === activeType)?.label ?? activeType} color`,
        progress: forExport ? 56 : 58,
      });
    }
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const output = new Uint8ClampedArray(data);
    try {
      applyColorEffect(data, output, w, h, activeType, activeSeed, effectTime);
    } catch (effectError) {
      if (import.meta.env.DEV) console.warn(`Color effect "${activeType}" failed:`, effectError);
      output.set(data);
    }

    const finalOutput = new Uint8ClampedArray(output.length);
    compositeEffectImageData(
      data,
      output,
      finalOutput,
      w,
      h,
      {
        blendMode,
        opacity: effectOpacity,
        maskMode,
        maskCenterX,
        maskCenterY,
        maskRadius,
        maskFeather,
        maskAngle,
        invertMask,
        vignetteStrength,
        grainStrength,
      },
    );
    if (shouldShowTaskStatus) {
      updateTaskStatus({
        mode: forExport ? 'export' : 'preview',
        label: forExport ? 'Finishing export' : previewPass === 'refined' ? 'Refining preview' : 'Finishing preview',
        detail: hasComposite ? 'Applying blend, mask, and post finish' : 'Encoding image preview',
        progress: forExport ? 84 : 86,
      });
    }
    imageData.data.set(finalOutput);
    ctx.putImageData(imageData, 0, 0);
    if (!forExport && activePreviewRequestId !== previewRequestIdRef.current) {
      return;
    }

    if (forExport) {
      if (shouldShowTaskStatus) {
        updateTaskStatus({
          mode: 'export',
          label: 'Encoding export',
          detail: 'Preparing downloadable file',
          progress: 92,
        });
      }
    } else {
      const committedPreview = await commitCanvasPreview(canvas, 'processed', activePreviewRequestId);
      if (!committedPreview) return;
      if (shouldShowTaskStatus) {
        updateTaskStatus({
          mode: 'preview',
          label: previewPass === 'refined' ? 'Preview ready' : 'Preview updated',
          detail: wantsProgressivePreview && previewPass === 'auto' ? 'High-quality refinement is queued next' : 'Image preview is up to date',
          progress: wantsProgressivePreview && previewPass === 'auto' ? 92 : 100,
        }, wantsProgressivePreview && previewPass === 'auto' ? 0 : 520);
      }
      if (!forExport && wantsProgressivePreview && activePreviewRequestId === previewRequestIdRef.current && typeof window !== 'undefined') {
        previewRefineTimerRef.current = window.setTimeout(() => {
          if (activePreviewRequestId !== previewRequestIdRef.current) return;
          processImage(false, 'refined', activePreviewRequestId);
        }, profile.tier === 'low' ? 160 : 100);
      }
    }
    
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Color processing error:', err);
      updateTaskStatus(null);
      toast('Processing error', {
        description: 'Try another image or effect',
        icon: <ImageOff className="w-[18px] h-[18px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))' }} />,
      });
      if (uploadedImage) {
        clearManagedObjectUrl(processedImageUrlRef);
        setProcessedImage(uploadedImage);
      }
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
      if (queuedProcessRef.current != null) {
        const queuedExport = queuedProcessRef.current;
        queuedProcessRef.current = null;
        requestAnimationFrame(() => {
          processImage(queuedExport);
        });
      }
    }
  }, [
    uploadedImage,
    colorType,
    applyColorEffect,
    tryGpuPreview,
    blendMode,
    effectOpacity,
    maskMode,
    maskCenterX,
    maskCenterY,
    maskRadius,
    maskFeather,
    maskAngle,
    invertMask,
    vignetteStrength,
    grainStrength,
    seedLock,
    effectSeed,
    compareMode,
    clearBasePreview,
    commitCanvasPreview,
    updateTaskStatus,
  ]);

  useEffect(() => {
    if (!uploadedImage || !originalImageRef.current) return;
    const timeout = setTimeout(() => processImage(false), 120);
    return () => clearTimeout(timeout);
  }, [processImage, uploadedImage, colorType, kalSegments, kalRotation, kalOffset, kalMirrorType, kalReflections, kalDistortion, kalColorShift, kalScale, kalCenterX, kalCenterY, glIntensity, glRGBShift, glNoise, glScanLines, glBlockSize, glSpeed, prAngle, prSpread, prIntensity, prChromatic, prBlur, prOffset, fbLeakX, fbLeakY, fbBurnHue, fbBurnAmount, fbFade, fbVignette, auScale, auFlow, auHue1, auHue2, auSoftness, auIntensity, guScale, guMix, guFrequency, guAmplitude, guAngle, guWidth, guContrast, crtStyle, crtDistortion, crtBrightness, crtScanline, crtVignette, crtMix, crtFlicker, skEdgeWidth, skHatching, skNoise, skContrast, skIntensity, psThreshold, psIntensity, psDirection, psSortBy, psAxis, psMinRun, psSkip, voCells, voIntensity, voBlend, voJitter, voEdgeSoft, voColorMode, lcIntensity, lcFlow, lcScale, lcTurbulence, lcAngle, lcViscosity, lcChromatic, lcSwirl, fmAngle, fmStrength, fmTurbulence, fmViscosity, fmScale, fmIntensity, hgScanDensity, hgChromatic, hgNoise, hgThreshold, hgTilt, hgIntensity, pxAngle, pxLength, pxThreshold, pxFalloff, pxSoftness, pxIntensity, cwAmount, cwRPhase, cwGPhase, cwBPhase, cwCenter, cwIntensity, dgBlockSize, dgBits, dgShift, dgNoise, dgScanline, dgIntensity, hvCenterX, hvCenterY, hvHueSpread, hvFalloff, hvTwist, hvIntensity, rfFocusX, rfFocusY, rfRadius, rfChromatic, rfSoftness, rfIntensity, rsDotSize, rsAngleA, rsAngleB, rsAngleC, rsInkAHue, rsInkBHue, rsInkCHue, rsMisregister, rsContrast, rsPaperGrain, rsLayersMode, rsIntensity, seDensity, seTwist, sePrism, seEdge, seNoise, seHueShift, seIntensity, pcFlow, pcMarble, pcViscosity, pcHeat, pcSaturation, pcLumaLock, pcIntensity, dfBands, dfDispersion, dfAngle, dfInterference, dfSoftness, dfSparkle, dfIntensity, xbThreshold, xbGlow, xbAberration, xbPulse, xbBlueShift, xbBloom, xbIntensity, emDrip, emHeat, emWarp, emSaturation, emShadow, emSheen, emIntensity, twContours, twSlope, twHueDrift, twEmboss, twNoise, twSpacing, twIntensity, qtCell, qtPhase, qtScatter, qtSplit, qtBits, qtWarp, qtIntensity, vnDepth, vnGrain, vnTintHue, vnVignette, vnLift, vnSoft, vnIntensity, xIntensity, xPhase, xScale, xDetail, xWarp, xContrast, xSplit, xGrain, xHue, xGlow, xThreshold, xPosterize, xBlend, blendMode, effectOpacity, maskMode, maskCenterX, maskCenterY, maskRadius, maskFeather, maskAngle, invertMask, vignetteStrength, grainStrength, seedLock, effectSeed, frameCropX, frameCropY, frameCropWidth, frameCropHeight]);

  // Apply initial effect from command palette and notify parent
  useEffect(() => {
    if (initialColorType == null) return;
    if (lastAppliedInitialColorTypeRef.current === initialColorType) return;
    lastAppliedInitialColorTypeRef.current = initialColorType;
    setColorType(resolveColorType(initialColorType));
    onInitialEffectApplied?.();
  }, [initialColorType, onInitialEffectApplied]);

  function buildColorPresetData() {
    return ({
      colorType, kalSegments, kalRotation, kalOffset, kalMirrorType, kalReflections, kalDistortion, kalColorShift, kalScale, kalCenterX, kalCenterY,
      glIntensity, glRGBShift, glNoise, glScanLines, glBlockSize, glSpeed,
      prAngle, prSpread, prIntensity, prChromatic, prBlur, prOffset,
      fbLeakX, fbLeakY, fbBurnHue, fbBurnAmount, fbFade, fbVignette,
      auScale, auFlow, auHue1, auHue2, auSoftness, auIntensity,
      guScale, guMix, guFrequency, guAmplitude, guAngle, guWidth, guContrast,
      crtStyle, crtDistortion, crtBrightness, crtScanline, crtVignette, crtMix, crtFlicker,
      skEdgeWidth, skHatching, skNoise, skContrast, skIntensity,
      psThreshold, psIntensity, psDirection, psSortBy, psAxis, psMinRun, psSkip,
      voCells, voIntensity, voBlend, voJitter, voEdgeSoft, voColorMode,
      lcIntensity, lcFlow, lcScale, lcTurbulence, lcAngle, lcViscosity, lcChromatic, lcSwirl,
      fmAngle, fmStrength, fmTurbulence, fmViscosity, fmScale, fmIntensity,
      hgScanDensity, hgChromatic, hgNoise, hgThreshold, hgTilt, hgIntensity,
      pxAngle, pxLength, pxThreshold, pxFalloff, pxSoftness, pxIntensity,
      cwAmount, cwRPhase, cwGPhase, cwBPhase, cwCenter, cwIntensity,
      dgBlockSize, dgBits, dgShift, dgNoise, dgScanline, dgIntensity,
      hvCenterX, hvCenterY, hvHueSpread, hvFalloff, hvTwist, hvIntensity,
      rfFocusX, rfFocusY, rfRadius, rfChromatic, rfSoftness, rfIntensity,
      rsDotSize, rsAngleA, rsAngleB, rsAngleC, rsInkAHue, rsInkBHue, rsInkCHue, rsMisregister, rsContrast, rsPaperGrain, rsLayersMode, rsIntensity,
      seDensity, seTwist, sePrism, seEdge, seNoise, seHueShift, seIntensity,
      pcFlow, pcMarble, pcViscosity, pcHeat, pcSaturation, pcLumaLock, pcIntensity,
      dfBands, dfDispersion, dfAngle, dfInterference, dfSoftness, dfSparkle, dfIntensity,
      xbThreshold, xbGlow, xbAberration, xbPulse, xbBlueShift, xbBloom, xbIntensity,
      emDrip, emHeat, emWarp, emSaturation, emShadow, emSheen, emIntensity,
      twContours, twSlope, twHueDrift, twEmboss, twNoise, twSpacing, twIntensity,
      qtCell, qtPhase, qtScatter, qtSplit, qtBits, qtWarp, qtIntensity,
      vnDepth, vnGrain, vnTintHue, vnVignette, vnLift, vnSoft, vnIntensity,
      xIntensity, xPhase, xScale, xDetail, xWarp, xContrast, xSplit, xGrain, xHue, xGlow, xThreshold, xPosterize, xBlend,
      duotoneShadowColor, duotoneHighlightColor,
      filmLutPreset,
      filmLutInputTransform,
      blendMode, effectOpacity, maskMode, maskCenterX, maskCenterY, maskRadius, maskFeather, maskAngle, invertMask,
      vignetteStrength, grainStrength,
      seedLock, effectSeed,
      frameCrop: { x: frameCropX, y: frameCropY, width: frameCropWidth, height: frameCropHeight },
      frameCropX, frameCropY, frameCropWidth, frameCropHeight
    });
  }

  const sessionSnapshot = buildColorPresetData();
  const sessionSnapshotSignature = JSON.stringify(sessionSnapshot);
  sessionSnapshotRef.current = sessionSnapshot;

  // Save preset
  const savePreset = () => {
    if (!presetName.trim()) return;
    const presetData = buildColorPresetData();
    const newPreset = { id: Date.now().toString(), name: presetName.trim(), data: presetData };
    const updated = [...presets, newPreset];
    setPresets(updated);
    setPresetName('');
    setShowPresetInput(false);
  };

  const downloadCurrentPreset = () => {
    const payload = {
      v: 1 as const,
      tool: 'color' as const,
      name: presetName.trim() || `${colorType} preset`,
      data: buildColorPresetData(),
    };
    downloadPresetPayload(payload);
    toast.success('Preset downloaded', {
      description: 'Saved as JSON file.',
    });
  };

  const shareCurrentPresetLink = async () => {
    const payload = {
      v: 1 as const,
      tool: 'color' as const,
      name: presetName.trim() || `${colorType} preset`,
      data: buildColorPresetData(),
    };
    const url = buildSharedPresetUrl(payload);
    try {
      if (!navigator.clipboard?.writeText) {
        toast('Share unavailable', { description: 'Clipboard API is not supported in this browser.' });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success('Preset link copied', {
        description: 'Open this URL to restore the same effect and settings.',
      });
    } catch {
      toast('Share failed', { description: 'Could not copy the preset link.' });
    }
  };

  // Load preset
  function loadPreset(preset: { id: string; name: string; data: Record<string, unknown> }) {
    const d = preset.data;
    if (d.colorType) setColorType(resolveColorType(d.colorType as ColorType));
    if (d.kalSegments !== undefined) setKalSegments(d.kalSegments);
    if (d.kalRotation !== undefined) setKalRotation(d.kalRotation);
    if (d.kalOffset !== undefined) setKalOffset(d.kalOffset);
    if (d.kalMirrorType !== undefined) setKalMirrorType(d.kalMirrorType);
    if (d.kalReflections !== undefined) setKalReflections(d.kalReflections);
    if (d.kalDistortion !== undefined) setKalDistortion(d.kalDistortion);
    if (d.kalColorShift !== undefined) setKalColorShift(d.kalColorShift);
    if (d.kalScale !== undefined) setKalScale(d.kalScale);
    if (d.kalCenterX !== undefined) setKalCenterX(d.kalCenterX);
    if (d.kalCenterY !== undefined) setKalCenterY(d.kalCenterY);
    if (d.glIntensity !== undefined) setGlIntensity(d.glIntensity);
    if (d.glRGBShift !== undefined) setGlRGBShift(d.glRGBShift);
    if (d.glNoise !== undefined) setGlNoise(d.glNoise);
    if (d.glScanLines !== undefined) setGlScanLines(d.glScanLines);
    if (d.glBlockSize !== undefined) setGlBlockSize(d.glBlockSize);
    if (d.glSpeed !== undefined) setGlSpeed(d.glSpeed);
    if (d.prAngle !== undefined) setPrAngle(d.prAngle);
    if (d.prSpread !== undefined) setPrSpread(d.prSpread);
    if (d.prIntensity !== undefined) setPrIntensity(d.prIntensity);
    if (d.prChromatic !== undefined) setPrChromatic(d.prChromatic);
    if (d.prBlur !== undefined) setPrBlur(d.prBlur);
    if (d.prOffset !== undefined) setPrOffset(d.prOffset);
    if (d.fbLeakX !== undefined) setFbLeakX(d.fbLeakX);
    if (d.fbLeakY !== undefined) setFbLeakY(d.fbLeakY);
    if (d.fbBurnHue !== undefined) setFbBurnHue(d.fbBurnHue);
    if (d.fbBurnAmount !== undefined) setFbBurnAmount(d.fbBurnAmount);
    if (d.fbFade !== undefined) setFbFade(d.fbFade);
    if (d.fbVignette !== undefined) setFbVignette(d.fbVignette);
    if (d.auScale !== undefined) setAuScale(d.auScale);
    if (d.auFlow !== undefined) setAuFlow(d.auFlow);
    if (d.auHue1 !== undefined) setAuHue1(d.auHue1);
    if (d.auHue2 !== undefined) setAuHue2(d.auHue2);
    if (d.auSoftness !== undefined) setAuSoftness(d.auSoftness);
    if (d.auIntensity !== undefined) setAuIntensity(d.auIntensity);
    if (d.guScale !== undefined) setGuScale(d.guScale);
    if (d.guMix !== undefined) setGuMix(d.guMix);
    if (d.guFrequency !== undefined) setGuFrequency(d.guFrequency);
    if (d.guAmplitude !== undefined) setGuAmplitude(d.guAmplitude);
    if (d.guAngle !== undefined) setGuAngle(d.guAngle);
    if (d.guWidth !== undefined) setGuWidth(d.guWidth);
    if (d.guContrast !== undefined) setGuContrast(d.guContrast);
    if (d.crtStyle !== undefined) setCrtStyle(d.crtStyle);
    if (d.crtDistortion !== undefined) setCrtDistortion(d.crtDistortion);
    if (d.crtBrightness !== undefined) setCrtBrightness(d.crtBrightness);
    if (d.crtScanline !== undefined) setCrtScanline(d.crtScanline);
    if (d.crtVignette !== undefined) setCrtVignette(d.crtVignette);
    if (d.crtMix !== undefined) setCrtMix(d.crtMix);
    if (d.crtFlicker !== undefined) setCrtFlicker(d.crtFlicker);
    if (d.skEdgeWidth !== undefined) setSkEdgeWidth(d.skEdgeWidth);
    if (d.skHatching !== undefined) setSkHatching(d.skHatching);
    if (d.skNoise !== undefined) setSkNoise(d.skNoise);
    if (d.skContrast !== undefined) setSkContrast(d.skContrast);
    if (d.skIntensity !== undefined) setSkIntensity(d.skIntensity);
    if (d.psThreshold !== undefined) setPsThreshold(d.psThreshold);
    if (d.psIntensity !== undefined) setPsIntensity(d.psIntensity);
    if (d.psDirection !== undefined) setPsDirection(d.psDirection);
    if (d.psSortBy !== undefined) setPsSortBy(d.psSortBy);
    if (d.psAxis !== undefined) setPsAxis(d.psAxis);
    if (d.psMinRun !== undefined) setPsMinRun(d.psMinRun);
    if (d.psSkip !== undefined) setPsSkip(d.psSkip);
    if (d.voCells !== undefined) setVoCells(d.voCells);
    if (d.voIntensity !== undefined) setVoIntensity(d.voIntensity);
    if (d.voBlend !== undefined) setVoBlend(d.voBlend);
    if (d.voJitter !== undefined) setVoJitter(d.voJitter);
    if (d.voEdgeSoft !== undefined) setVoEdgeSoft(d.voEdgeSoft);
    if (d.voColorMode !== undefined) setVoColorMode(d.voColorMode);
    if (d.lcIntensity !== undefined) setLcIntensity(d.lcIntensity);
    if (d.lcFlow !== undefined) setLcFlow(d.lcFlow);
    if (d.lcScale !== undefined) setLcScale(d.lcScale);
    if (d.lcTurbulence !== undefined) setLcTurbulence(d.lcTurbulence);
    if (d.lcAngle !== undefined) setLcAngle(d.lcAngle);
    if (d.lcViscosity !== undefined) setLcViscosity(d.lcViscosity);
    if (d.lcChromatic !== undefined) setLcChromatic(d.lcChromatic);
    if (d.lcSwirl !== undefined) setLcSwirl(d.lcSwirl);
    if (d.fmAngle !== undefined) setFmAngle(d.fmAngle);
    if (d.fmStrength !== undefined) setFmStrength(d.fmStrength);
    if (d.fmTurbulence !== undefined) setFmTurbulence(d.fmTurbulence);
    if (d.fmViscosity !== undefined) setFmViscosity(d.fmViscosity);
    if (d.fmScale !== undefined) setFmScale(d.fmScale);
    if (d.fmIntensity !== undefined) setFmIntensity(d.fmIntensity);
    if (d.hgScanDensity !== undefined) setHgScanDensity(d.hgScanDensity);
    if (d.hgChromatic !== undefined) setHgChromatic(d.hgChromatic);
    if (d.hgNoise !== undefined) setHgNoise(d.hgNoise);
    if (d.hgThreshold !== undefined) setHgThreshold(d.hgThreshold);
    if (d.hgTilt !== undefined) setHgTilt(d.hgTilt);
    if (d.hgIntensity !== undefined) setHgIntensity(d.hgIntensity);
    if (d.pxAngle !== undefined) setPxAngle(d.pxAngle);
    if (d.pxLength !== undefined) setPxLength(d.pxLength);
    if (d.pxThreshold !== undefined) setPxThreshold(d.pxThreshold);
    if (d.pxFalloff !== undefined) setPxFalloff(d.pxFalloff);
    if (d.pxSoftness !== undefined) setPxSoftness(d.pxSoftness);
    if (d.pxIntensity !== undefined) setPxIntensity(d.pxIntensity);
    if (d.cwAmount !== undefined) setCwAmount(d.cwAmount);
    if (d.cwRPhase !== undefined) setCwRPhase(d.cwRPhase);
    if (d.cwGPhase !== undefined) setCwGPhase(d.cwGPhase);
    if (d.cwBPhase !== undefined) setCwBPhase(d.cwBPhase);
    if (d.cwCenter !== undefined) setCwCenter(d.cwCenter);
    if (d.cwIntensity !== undefined) setCwIntensity(d.cwIntensity);
    if (d.dgBlockSize !== undefined) setDgBlockSize(d.dgBlockSize);
    if (d.dgBits !== undefined) setDgBits(d.dgBits);
    if (d.dgShift !== undefined) setDgShift(d.dgShift);
    if (d.dgNoise !== undefined) setDgNoise(d.dgNoise);
    if (d.dgScanline !== undefined) setDgScanline(d.dgScanline);
    if (d.dgIntensity !== undefined) setDgIntensity(d.dgIntensity);
    if (d.hvCenterX !== undefined) setHvCenterX(d.hvCenterX);
    if (d.hvCenterY !== undefined) setHvCenterY(d.hvCenterY);
    if (d.hvHueSpread !== undefined) setHvHueSpread(d.hvHueSpread);
    if (d.hvFalloff !== undefined) setHvFalloff(d.hvFalloff);
    if (d.hvTwist !== undefined) setHvTwist(d.hvTwist);
    if (d.hvIntensity !== undefined) setHvIntensity(d.hvIntensity);
    if (d.rfFocusX !== undefined) setRfFocusX(d.rfFocusX);
    if (d.rfFocusY !== undefined) setRfFocusY(d.rfFocusY);
    if (d.rfRadius !== undefined) setRfRadius(d.rfRadius);
    if (d.rfChromatic !== undefined) setRfChromatic(d.rfChromatic);
    if (d.rfSoftness !== undefined) setRfSoftness(d.rfSoftness);
    if (d.rfIntensity !== undefined) setRfIntensity(d.rfIntensity);
    if (d.rsDotSize !== undefined) setRsDotSize(d.rsDotSize);
    if (d.rsAngleA !== undefined) setRsAngleA(d.rsAngleA);
    if (d.rsAngleB !== undefined) setRsAngleB(d.rsAngleB);
    if (d.rsAngleC !== undefined) setRsAngleC(d.rsAngleC);
    if (d.rsInkAHue !== undefined) setRsInkAHue(d.rsInkAHue);
    if (d.rsInkBHue !== undefined) setRsInkBHue(d.rsInkBHue);
    if (d.rsInkCHue !== undefined) setRsInkCHue(d.rsInkCHue);
    if (d.rsMisregister !== undefined) setRsMisregister(d.rsMisregister);
    if (d.rsContrast !== undefined) setRsContrast(d.rsContrast);
    if (d.rsPaperGrain !== undefined) setRsPaperGrain(d.rsPaperGrain);
    if (d.rsLayersMode !== undefined) setRsLayersMode(d.rsLayersMode);
    if (d.rsIntensity !== undefined) setRsIntensity(d.rsIntensity);
    if (d.seDensity !== undefined) setSeDensity(d.seDensity);
    if (d.seTwist !== undefined) setSeTwist(d.seTwist);
    if (d.sePrism !== undefined) setSePrism(d.sePrism);
    if (d.seEdge !== undefined) setSeEdge(d.seEdge);
    if (d.seNoise !== undefined) setSeNoise(d.seNoise);
    if (d.seHueShift !== undefined) setSeHueShift(d.seHueShift);
    if (d.seIntensity !== undefined) setSeIntensity(d.seIntensity);
    if (d.pcFlow !== undefined) setPcFlow(d.pcFlow);
    if (d.pcMarble !== undefined) setPcMarble(d.pcMarble);
    if (d.pcViscosity !== undefined) setPcViscosity(d.pcViscosity);
    if (d.pcHeat !== undefined) setPcHeat(d.pcHeat);
    if (d.pcSaturation !== undefined) setPcSaturation(d.pcSaturation);
    if (d.pcLumaLock !== undefined) setPcLumaLock(d.pcLumaLock);
    if (d.pcIntensity !== undefined) setPcIntensity(d.pcIntensity);
    if (d.dfBands !== undefined) setDfBands(d.dfBands);
    if (d.dfDispersion !== undefined) setDfDispersion(d.dfDispersion);
    if (d.dfAngle !== undefined) setDfAngle(d.dfAngle);
    if (d.dfInterference !== undefined) setDfInterference(d.dfInterference);
    if (d.dfSoftness !== undefined) setDfSoftness(d.dfSoftness);
    if (d.dfSparkle !== undefined) setDfSparkle(d.dfSparkle);
    if (d.dfIntensity !== undefined) setDfIntensity(d.dfIntensity);
    if (d.xbThreshold !== undefined) setXbThreshold(d.xbThreshold);
    if (d.xbGlow !== undefined) setXbGlow(d.xbGlow);
    if (d.xbAberration !== undefined) setXbAberration(d.xbAberration);
    if (d.xbPulse !== undefined) setXbPulse(d.xbPulse);
    if (d.xbBlueShift !== undefined) setXbBlueShift(d.xbBlueShift);
    if (d.xbBloom !== undefined) setXbBloom(d.xbBloom);
    if (d.xbIntensity !== undefined) setXbIntensity(d.xbIntensity);
    if (d.emDrip !== undefined) setEmDrip(d.emDrip);
    if (d.emHeat !== undefined) setEmHeat(d.emHeat);
    if (d.emWarp !== undefined) setEmWarp(d.emWarp);
    if (d.emSaturation !== undefined) setEmSaturation(d.emSaturation);
    if (d.emShadow !== undefined) setEmShadow(d.emShadow);
    if (d.emSheen !== undefined) setEmSheen(d.emSheen);
    if (d.emIntensity !== undefined) setEmIntensity(d.emIntensity);
    if (d.twContours !== undefined) setTwContours(d.twContours);
    if (d.twSlope !== undefined) setTwSlope(d.twSlope);
    if (d.twHueDrift !== undefined) setTwHueDrift(d.twHueDrift);
    if (d.twEmboss !== undefined) setTwEmboss(d.twEmboss);
    if (d.twNoise !== undefined) setTwNoise(d.twNoise);
    if (d.twSpacing !== undefined) setTwSpacing(d.twSpacing);
    if (d.twIntensity !== undefined) setTwIntensity(d.twIntensity);
    if (d.qtCell !== undefined) setQtCell(d.qtCell);
    if (d.qtPhase !== undefined) setQtPhase(d.qtPhase);
    if (d.qtScatter !== undefined) setQtScatter(d.qtScatter);
    if (d.qtSplit !== undefined) setQtSplit(d.qtSplit);
    if (d.qtBits !== undefined) setQtBits(d.qtBits);
    if (d.qtWarp !== undefined) setQtWarp(d.qtWarp);
    if (d.qtIntensity !== undefined) setQtIntensity(d.qtIntensity);
    if (d.vnDepth !== undefined) setVnDepth(d.vnDepth);
    if (d.vnGrain !== undefined) setVnGrain(d.vnGrain);
    if (d.vnTintHue !== undefined) setVnTintHue(d.vnTintHue);
    if (d.vnVignette !== undefined) setVnVignette(d.vnVignette);
    if (d.vnLift !== undefined) setVnLift(d.vnLift);
    if (d.vnSoft !== undefined) setVnSoft(d.vnSoft);
    if (d.vnIntensity !== undefined) setVnIntensity(d.vnIntensity);
    if (d.xIntensity !== undefined) setXIntensity(d.xIntensity);
    if (d.xPhase !== undefined) setXPhase(d.xPhase);
    if (d.xScale !== undefined) setXScale(d.xScale);
    if (d.xDetail !== undefined) setXDetail(d.xDetail);
    if (d.xWarp !== undefined) setXWarp(d.xWarp);
    if (d.xContrast !== undefined) setXContrast(d.xContrast);
    if (d.xSplit !== undefined) setXSplit(d.xSplit);
    if (d.xGrain !== undefined) setXGrain(d.xGrain);
    if (d.xHue !== undefined) setXHue(d.xHue);
    if (d.xGlow !== undefined) setXGlow(d.xGlow);
    if (d.xThreshold !== undefined) setXThreshold(d.xThreshold);
    if (d.xPosterize !== undefined) setXPosterize(d.xPosterize);
    if (d.xBlend !== undefined) setXBlend(d.xBlend);
    if (d.duotoneShadowColor !== undefined) setDuotoneShadowColor(normalizeHexColor(String(d.duotoneShadowColor), DUOTONE_DEFAULT_SHADOW));
    if (d.duotoneHighlightColor !== undefined) setDuotoneHighlightColor(normalizeHexColor(String(d.duotoneHighlightColor), DUOTONE_DEFAULT_HIGHLIGHT));
    if (d.filmLutPreset !== undefined) {
      const preset = String(d.filmLutPreset) as FilmLutPresetId;
      if (
        preset === 'kodak2383'
        || preset === 'fuji400h'
        || preset === 'portra400'
        || preset === 'kodachrome64'
        || preset === 'bleachedPrint'
        || preset === 'risoPrint'
        || preset === 'sepia'
        || preset === 'custom'
      ) {
        setFilmLutPreset(preset);
      }
    }
    if (d.filmLutInputTransform !== undefined) {
      const inputTransform = String(d.filmLutInputTransform) as FilmLutInputTransform;
      if (inputTransform === 'srgb' || inputTransform === 'linear' || inputTransform === 'log') {
        setFilmLutInputTransform(inputTransform);
      }
    }
    if (d.blendMode !== undefined) setBlendMode(d.blendMode as EffectBlendMode);
    if (d.effectOpacity !== undefined) setEffectOpacity(d.effectOpacity);
    if (d.maskMode !== undefined) setMaskMode(d.maskMode as EffectMaskMode);
    if (d.maskCenterX !== undefined) setMaskCenterX(d.maskCenterX);
    if (d.maskCenterY !== undefined) setMaskCenterY(d.maskCenterY);
    if (d.maskRadius !== undefined) setMaskRadius(d.maskRadius);
    if (d.maskFeather !== undefined) setMaskFeather(d.maskFeather);
    if (d.maskAngle !== undefined) setMaskAngle(d.maskAngle);
    if (d.invertMask !== undefined) setInvertMask(d.invertMask);
    if (d.vignetteStrength !== undefined) setVignetteStrength(d.vignetteStrength);
    if (d.grainStrength !== undefined) setGrainStrength(d.grainStrength);
    if (d.seedLock !== undefined) setSeedLock(d.seedLock);
    if (d.effectSeed !== undefined) setEffectSeed(clampSeedToFourDigits(d.effectSeed));
    const safeFrameCrop = normalizeFrameCropSettings(
      ((d.frameCrop as Partial<FrameCropSettings> | undefined) ?? {
        x: d.frameCropX as number | undefined,
        y: d.frameCropY as number | undefined,
        width: d.frameCropWidth as number | undefined,
        height: d.frameCropHeight as number | undefined,
        zoom: d.frameZoom as number | undefined,
        centerX: d.frameCenterX as number | undefined,
        centerY: d.frameCenterY as number | undefined,
      }) as Partial<FrameCropSettings> & { zoom?: number; centerX?: number; centerY?: number },
    );
    setFrameCropX(safeFrameCrop.x);
    setFrameCropY(safeFrameCrop.y);
    setFrameCropWidth(safeFrameCrop.width);
    setFrameCropHeight(safeFrameCrop.height);
  }

  const handleFilmLutFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = parseCubeLut(content, file.name);
      setFilmLutUpload(parsed);
      setFilmLutPreset('custom');
      setFilmLutInputTransform(
        parsed.domainMin.some((value) => value < -0.001) || parsed.domainMax.some((value) => value > 1.001)
          ? 'linear'
          : 'srgb',
      );
      setColorType('filmLut');
      setXIntensity(1);
      setXBlend(0.08);
      toast.success('LUT loaded', {
        description: `${file.name} (${parsed.size}^3) is now active.`,
      });
    } catch (error) {
      const description = error instanceof Error ? error.message : 'Unable to read this LUT file.';
      toast('LUT import failed', { description });
    } finally {
      event.target.value = '';
    }
  };

  const {
    canUndo,
    canRedo,
    undo,
    redo,
    reset: resetHistory,
  } = useRasterHistory<Record<string, unknown>>({
    snapshot: buildColorPresetData(),
    applySnapshot: (snapshot) => loadPreset({
      id: 'history',
      name: 'History',
      data: snapshot,
    }),
    enabled: Boolean(uploadedImage),
  });

  useEffect(() => {
    if (!uploadedImage) return;
    resetHistory();
  }, [uploadedImage, resetHistory]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const modifier = event.metaKey || event.ctrlKey;
      if (!modifier) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        if (event.shiftKey) {
          if (!canRedo) return;
          event.preventDefault();
          redo();
          return;
        }
        if (!canUndo) return;
        event.preventDefault();
        undo();
        return;
      }
      if (key === 'y' && event.ctrlKey) {
        if (!canRedo) return;
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canRedo, canUndo, redo, undo]);

  useEffect(() => {
    if (!initialSharedPresetData) {
      appliedSharedPresetSignatureRef.current = null;
      return;
    }
    const signature = JSON.stringify(initialSharedPresetData);
    if (appliedSharedPresetSignatureRef.current === signature) return;
    appliedSharedPresetSignatureRef.current = signature;
    loadPreset({
      id: 'shared-preset',
      name: 'Shared preset',
      data: initialSharedPresetData,
    });
    requestAnimationFrame(() => resetHistory());
    onInitialSharedPresetApplied?.();
    toast.success('Shared preset loaded', {
      description: 'Effect and controls restored from link.',
    });
  }, [initialSharedPresetData, onInitialSharedPresetApplied, resetHistory]);

  useEffect(() => {
    if (!initialSessionRestoreData) {
      appliedSessionRestoreSignatureRef.current = null;
      return;
    }
    const signature = JSON.stringify(initialSessionRestoreData);
    if (appliedSessionRestoreSignatureRef.current === signature) return;
    appliedSessionRestoreSignatureRef.current = signature;
    lastReportedSessionSnapshotRef.current = signature;
    loadPreset({
      id: 'session-restore',
      name: 'Recovered session',
      data: initialSessionRestoreData,
    });
    requestAnimationFrame(() => resetHistory());
    onInitialSessionRestoreApplied?.();
    toast.success('Session restored', {
      description: 'Recovered your last color setup.',
    });
  }, [initialSessionRestoreData, onInitialSessionRestoreApplied, resetHistory]);

  useEffect(() => {
    if (!onSessionSnapshotChange) return;
    if (lastReportedSessionSnapshotRef.current === sessionSnapshotSignature) return;
    const delay = lastReportedSessionSnapshotRef.current == null ? 0 : 160;
    const timeout = window.setTimeout(() => {
      if (lastReportedSessionSnapshotRef.current === sessionSnapshotSignature) return;
      lastReportedSessionSnapshotRef.current = sessionSnapshotSignature;
      onSessionSnapshotChange(sessionSnapshotRef.current ?? sessionSnapshot);
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [onSessionSnapshotChange, sessionSnapshot, sessionSnapshotSignature]);

  // Delete preset
  const deletePreset = (id: string) => {
    const updated = presets.filter(p => p.id !== id);
    setPresets(updated);
  };

  const applyImageSource = useCallback((src: string, showToastOnError = true, managedUploadUrl?: string | null) => {
    if (!src) return;
    previewRequestIdRef.current += 1;
    if (previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => {
      if (managedUploadUrl) {
        revokeObjectUrl(managedUploadUrl);
      }
      if (showToastOnError) {
        toast('Could not load image', {
          description: 'The file may be corrupted',
          icon: <ImageOff className="w-[18px] h-[18px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))' }} />,
        });
      }
    };
    img.onload = () => {
      originalImageRef.current = img;
      if (managedUploadUrl) {
        replaceManagedObjectUrl(uploadedImageUrlRef, managedUploadUrl);
      } else {
        clearManagedObjectUrl(uploadedImageUrlRef);
      }
      clearManagedObjectUrl(processedImageUrlRef);
      clearBasePreview();
      setUploadedImage(src);
      setZoom(1);
      setPanX(0);
      setPanY(0);
      canvasSizeRef.current = null;
      const maxSize = 900;
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const displayWidth = Math.floor(img.width * scale);
      const displayHeight = Math.floor(img.height * scale);
      setImageDisplaySize({ width: displayWidth, height: displayHeight });
      setProcessedImage(src);
    };
    img.src = src;
  }, [clearBasePreview]);

  useEffect(() => {
    if (uploadedImage || demoImageLoadedRef.current) return;
    demoImageLoadedRef.current = true;
    applyImageSource(rasterDemoImage, false);
  }, [uploadedImage, applyImageSource]);

  const handleImageUpload = (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setRejectShake((s) => s + 1);
      toast('Choose an image', {
        description: 'Supported formats: JPG, PNG, WebP, GIF',
        icon: <ImageOff className="w-[18px] h-[18px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))' }} />,
      });
      return;
    }
    const src = URL.createObjectURL(file);
    applyImageSource(src, true, src);
  };

  const loadExampleImage = useCallback((src: string) => {
    demoImageLoadedRef.current = true;
    applyImageSource(src, false);
  }, [applyImageSource]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageUpload(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleImageUpload(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!processedImage || frameControlsOpen) return;
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(prev => Math.max(0.1, Math.min(5, prev * delta)));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!processedImage || frameControlsOpen || e.button !== 0) return;
    if (e.button === 0) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - panX, y: e.clientY - panY });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && !frameControlsOpen) {
      setPanX(e.clientX - dragStart.x);
      setPanY(e.clientY - dragStart.y);
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const updateCompareSplit = useCallback((clientX: number) => {
    const rect = compareFrameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const next = (clientX - rect.left) / rect.width;
    setCompareSplit(Math.max(0, Math.min(1, next)));
  }, []);

  const startCompareDrag = (e: React.MouseEvent | React.TouchEvent) => {
    if (frameControlsOpen) return;
    if (!('touches' in e)) {
      e.preventDefault();
    }
    e.stopPropagation();
    setCompareMode(true);
    setIsCompareDragging(true);
    if ('touches' in e) {
      const touch = e.touches[0];
      if (touch) updateCompareSplit(touch.clientX);
      return;
    }
    updateCompareSplit(e.clientX);
  };

  useEffect(() => {
    if (!isCompareDragging) return;

    const onMove = (e: MouseEvent) => updateCompareSplit(e.clientX);
    const onTouchMove = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      updateCompareSplit(e.touches[0].clientX);
      if (e.cancelable) e.preventDefault();
    };
    const onStop = () => setIsCompareDragging(false);

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onStop);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onStop);
    document.addEventListener('touchcancel', onStop);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onStop);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onStop);
      document.removeEventListener('touchcancel', onStop);
    };
  }, [isCompareDragging, updateCompareSplit]);

  const exportImage = async () => {
    if (!processedImage) return;
    updateTaskStatus({
      mode: 'export',
      label: 'Preparing export',
      detail: 'Rendering full-resolution color pass',
      progress: 4,
    });
    await processImage(true);
    if (!canvasRef.current) return;
    
    const mimeType = exportFormat === 'jpg' ? 'image/jpeg' : exportFormat === 'png' ? 'image/png' : 'image/webp';
    const quality = exportFormat === 'jpg' || exportFormat === 'webp' ? 0.92 : undefined;
    updateTaskStatus({
      mode: 'export',
      label: 'Encoding export',
      detail: `Writing ${exportFormat.toUpperCase()} file`,
      progress: 96,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvasRef.current?.toBlob(resolve, mimeType, quality));
    if (!blob) {
      updateTaskStatus(null);
      toast('Export failed', {
        description: 'Could not encode image file.',
      });
      return;
    }
    const dataUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${colorType}-color-${Date.now()}.${exportFormat}`;
    link.click();
    updateTaskStatus({
      mode: 'export',
      label: 'Export ready',
      detail: 'Full-resolution file downloaded',
      progress: 100,
    }, 800);
    window.setTimeout(() => URL.revokeObjectURL(dataUrl), 1000);
  };

  const applyAdvancedDefaults = (defaults: Partial<Record<AdvancedParamKey, number>>) => {
    if (defaults.xIntensity !== undefined) setXIntensity(defaults.xIntensity);
    if (defaults.xPhase !== undefined) setXPhase(defaults.xPhase);
    if (defaults.xScale !== undefined) setXScale(defaults.xScale);
    if (defaults.xDetail !== undefined) setXDetail(defaults.xDetail);
    if (defaults.xWarp !== undefined) setXWarp(defaults.xWarp);
    if (defaults.xContrast !== undefined) setXContrast(defaults.xContrast);
    if (defaults.xSplit !== undefined) setXSplit(defaults.xSplit);
    if (defaults.xGrain !== undefined) setXGrain(defaults.xGrain);
    if (defaults.xHue !== undefined) setXHue(defaults.xHue);
    if (defaults.xGlow !== undefined) setXGlow(defaults.xGlow);
    if (defaults.xThreshold !== undefined) setXThreshold(defaults.xThreshold);
    if (defaults.xPosterize !== undefined) setXPosterize(defaults.xPosterize);
    if (defaults.xBlend !== undefined) setXBlend(defaults.xBlend);
  };

  // Handle color type change with blur effect
  const handleColorTypeChange = (newType: ColorType) => {
    const resolvedType = resolveColorType(newType);
    setIsChanging(true);
    if (resolvedType === 'bleachBypass') {
      applyAdvancedDefaults({
        xIntensity: 0.84,
        xSplit: 0.18,
        xPhase: 0.22,
        xScale: 0.62,
        xGlow: 0.74,
        xHue: 18,
        xContrast: 0.7,
        xDetail: 0.58,
        xWarp: 0.34,
        xBlend: 0.14,
      });
    } else if (resolvedType === 'crossProcess') {
      applyAdvancedDefaults({
        xIntensity: 0.9,
        xScale: 0.28,
        xPhase: 0.08,
        xSplit: 0.12,
        xWarp: 0.08,
        xContrast: 0.72,
        xDetail: 0.22,
        xPosterize: 12,
        xHue: 0,
        xBlend: 0.08,
      });
    } else if (resolvedType === 'nebula') {
      applyAdvancedDefaults({
        xIntensity: 0.88,
        xScale: 0.74,
        xPhase: 0.32,
        xWarp: 0.62,
        xDetail: 0.78,
        xContrast: 0.68,
        xSplit: 0.18,
        xGrain: 0.14,
        xHue: -28,
        xGlow: 0.6,
        xThreshold: 0.44,
        xBlend: 0.34,
      });
    } else if (resolvedType === 'oxide') {
      applyAdvancedDefaults({
        xIntensity: 0.74,
        xScale: 0.54,
        xPhase: 0.2,
        xWarp: 0.36,
        xDetail: 0.58,
        xContrast: 0.8,
        xSplit: 0.14,
        xGrain: 0.12,
        xHue: -10,
        xGlow: 0.34,
        xThreshold: 0.48,
        xBlend: 0.72,
      });
    } else if (resolvedType === 'opal') {
      applyAdvancedDefaults({
        xIntensity: 0.9,
        xScale: 0.68,
        xPhase: 0.4,
        xWarp: 0.28,
        xDetail: 0.82,
        xContrast: 0.56,
        xSplit: 0.56,
        xGrain: 0.1,
        xHue: 24,
        xGlow: 0.78,
        xThreshold: 0.38,
        xBlend: 0.26,
      });
    } else if (resolvedType === 'mercury') {
      applyAdvancedDefaults({
        xIntensity: 0.84,
        xScale: 0.42,
        xPhase: 0.18,
        xWarp: 0.66,
        xDetail: 0.58,
        xContrast: 0.86,
        xSplit: 0.06,
        xGrain: 0.04,
        xHue: -14,
        xGlow: 0.42,
        xThreshold: 0.58,
        xBlend: 0.74,
      });
    } else if (resolvedType === 'cinema') {
      applyAdvancedDefaults({
        xIntensity: 0.88,
        xScale: 0.42,
        xPhase: 0.12,
        xWarp: 0.28,
        xDetail: 0.68,
        xContrast: 0.82,
        xSplit: 0.24,
        xGrain: 0.16,
        xHue: 8,
        xGlow: 0.22,
        xThreshold: 0.46,
        xBlend: 0.22,
      });
    } else if (resolvedType === 'lumen') {
      applyAdvancedDefaults({
        xIntensity: 0.82,
        xScale: 0.48,
        xPhase: 0.24,
        xWarp: 0.4,
        xDetail: 0.56,
        xContrast: 0.78,
        xSplit: 0.22,
        xGrain: 0.18,
        xHue: -18,
        xGlow: 0.72,
        xThreshold: 0.56,
        xBlend: 0.4,
      });
    } else if (resolvedType === 'toxic') {
      applyAdvancedDefaults({
        xIntensity: 0.8,
        xScale: 0.52,
        xPhase: 0.18,
        xWarp: 0.38,
        xDetail: 0.72,
        xContrast: 0.76,
        xSplit: 0.16,
        xGrain: 0.16,
        xHue: 6,
        xGlow: 0.34,
        xThreshold: 0.52,
        xBlend: 0.42,
      });
    } else if (resolvedType === 'saffron') {
      applyAdvancedDefaults({
        xIntensity: 0.86,
        xScale: 0.58,
        xPhase: 0.16,
        xWarp: 0.34,
        xDetail: 0.74,
        xContrast: 0.66,
        xSplit: 0.32,
        xGrain: 0.14,
        xHue: 22,
        xGlow: 0.44,
        xThreshold: 0.34,
        xBlend: 0.22,
      });
    } else if (resolvedType === 'haze') {
      applyAdvancedDefaults({
        xIntensity: 0.78,
        xScale: 0.72,
        xPhase: 0.18,
        xWarp: 0.28,
        xDetail: 0.48,
        xContrast: 0.42,
        xSplit: 0.16,
        xGrain: 0.08,
        xHue: -10,
        xGlow: 0.56,
        xThreshold: 0.42,
        xBlend: 0.48,
      });
    } else if (resolvedType === 'quantum') {
      applyAdvancedDefaults({
        xIntensity: 0.76,
        xScale: 0.48,
        xPhase: 0.16,
        xWarp: 0.22,
        xDetail: 0.52,
        xContrast: 0.74,
        xSplit: 0.14,
        xGrain: 0.14,
        xHue: 12,
        xGlow: 0.38,
        xThreshold: 0.5,
        xPosterize: 6,
        xBlend: 0.52,
      });
    } else if (resolvedType === 'ultravox') {
      applyAdvancedDefaults({
        xIntensity: 0.8,
        xScale: 0.42,
        xPhase: 0.24,
        xWarp: 0.24,
        xDetail: 0.56,
        xContrast: 0.7,
        xSplit: 0.34,
        xGrain: 0.12,
        xHue: -12,
        xGlow: 0.42,
        xThreshold: 0.44,
        xBlend: 0.34,
      });
    } else if (resolvedType === 'isophote') {
      applyAdvancedDefaults({
        xIntensity: 0.86,
        xScale: 0.52,
        xDetail: 0.72,
        xPhase: 0.22,
        xWarp: 0.32,
        xContrast: 0.66,
        xSplit: 0.24,
        xHue: 8,
        xGlow: 0.26,
        xGrain: 0.12,
        xBlend: 0.28,
      });
    } else if (resolvedType === 'eigenmap') {
      applyAdvancedDefaults({
        xIntensity: 0.84,
        xScale: 0.42,
        xDetail: 0.7,
        xPhase: 0.18,
        xWarp: 0.28,
        xContrast: 0.68,
        xSplit: 0.18,
        xHue: -4,
        xGlow: 0.3,
        xThreshold: 0.42,
        xGrain: 0.08,
        xBlend: 0.44,
      });
    }
    setColorType(resolvedType);
    setTimeout(() => setIsChanging(false), 300);
  };

  const isAdvancedColorType = ADVANCED_COLOR_IDS.includes(colorType as AdvancedColorType);
  const activeAdvancedControls = isAdvancedColorType
    ? colorType === 'filmLut' && customFilmLut
      ? ADVANCED_CONTROL_PRESETS.filmLut.filter((control) => CUSTOM_FILM_LUT_CONTROL_KEYS.has(control.key))
      : ADVANCED_CONTROL_PRESETS[colorType as AdvancedColorType]
    : [];

  const renderAdvancedSlider = (control: AdvancedControlConfig, index: number) => {
    const min = control.min ?? 0;
    const max = control.max ?? 1;
    const step = control.step ?? 0.01;
    const key = `${control.key}-${index}`;
    const label = toLowercaseSliderLabel(control.label);
    switch (control.key) {
      case 'xIntensity':
        return <CustomSlider key={key} label={label} value={xIntensity} onValueChange={setXIntensity} min={min} max={max} step={step} />;
      case 'xPhase':
        return <CustomSlider key={key} label={label} value={xPhase} onValueChange={setXPhase} min={min} max={max} step={step} />;
      case 'xScale':
        return <CustomSlider key={key} label={label} value={xScale} onValueChange={setXScale} min={min} max={max} step={step} />;
      case 'xDetail':
        return <CustomSlider key={key} label={label} value={xDetail} onValueChange={setXDetail} min={min} max={max} step={step} />;
      case 'xWarp':
        return <CustomSlider key={key} label={label} value={xWarp} onValueChange={setXWarp} min={min} max={max} step={step} />;
      case 'xContrast':
        return <CustomSlider key={key} label={label} value={xContrast} onValueChange={setXContrast} min={min} max={max} step={step} />;
      case 'xSplit':
        return <CustomSlider key={key} label={label} value={xSplit} onValueChange={setXSplit} min={min} max={max} step={step} />;
      case 'xGrain':
        return <CustomSlider key={key} label={label} value={xGrain} onValueChange={setXGrain} min={min} max={max} step={step} />;
      case 'xHue':
        return <CustomSlider key={key} label={label} value={xHue} onValueChange={setXHue} min={min} max={max} step={step} />;
      case 'xGlow':
        return <CustomSlider key={key} label={label} value={xGlow} onValueChange={setXGlow} min={min} max={max} step={step} />;
      case 'xThreshold':
        return <CustomSlider key={key} label={label} value={xThreshold} onValueChange={setXThreshold} min={min} max={max} step={step} />;
      case 'xPosterize':
        return <CustomSlider key={key} label={label} value={xPosterize} onValueChange={setXPosterize} min={min} max={max} step={step} />;
      case 'xBlend':
        return <CustomSlider key={key} label={label} value={xBlend} onValueChange={setXBlend} min={min} max={max} step={step} />;
      default:
        return null;
    }
  };

  const colorTypes: ReadonlyArray<{ id: ColorType; label: string }> = COLOR_EFFECTS;
  const colorTypeKeyboardNav = useEffectGridKeyboardNavigation<ColorType>({
    items: colorTypes,
    activeId: colorType,
    onApply: handleColorTypeChange,
    columns: 3,
  });
  const blendModeOptions = EFFECT_BLEND_MODE_OPTIONS;
  const activeBlendIndex = Math.max(0, blendModeOptions.findIndex(({ id }) => id === blendMode));
  const activeBlendLabel = blendModeOptions[activeBlendIndex]?.label ?? 'Normal';
  const isSeedSupported = COLOR_COMPOSITE_SEED_ENABLED_TYPES.has(colorType);
  const showPostControls =
    vignetteStrength > 0.0001
    || grainStrength > 0.0001
    || !COLOR_POST_HIDDEN_TYPES.has(colorType);
  const stepBlendMode = (direction: -1 | 1) => {
    const total = blendModeOptions.length;
    const next = (activeBlendIndex + direction + total) % total;
    setBlendMode(blendModeOptions[next].id);
  };
  const resetFrameCrop = () => {
    setFrameCropX(DEFAULT_FRAME_CROP_SETTINGS.x);
    setFrameCropY(DEFAULT_FRAME_CROP_SETTINGS.y);
    setFrameCropWidth(DEFAULT_FRAME_CROP_SETTINGS.width);
    setFrameCropHeight(DEFAULT_FRAME_CROP_SETTINGS.height);
  };
  const commitFrameCrop = useCallback((next: FrameCropSettings) => {
    setFrameCropX(next.x);
    setFrameCropY(next.y);
    setFrameCropWidth(next.width);
    setFrameCropHeight(next.height);
  }, []);
  const showRawFrameEditor = frameControlsOpen && Boolean(uploadedImage);
  const colorCanvasOverlay = processedImage && imageDisplaySize && !frameControlsOpen ? (() => {
    if (colorType === 'refraction') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={rfFocusX}
          centerY={rfFocusY}
          radius={rfRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={1}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag refraction focus"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setRfFocusX(nextX);
            setRfFocusY(nextY);
            setRfRadius(radius);
          }}
        />
      );
    }

    if (maskMode === 'radial') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={maskCenterX}
          centerY={maskCenterY}
          radius={maskRadius}
          radiusMetric="min"
          minRadius={0.05}
          maxRadius={1.25}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag radial mask"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setMaskCenterX(nextX);
            setMaskCenterY(nextY);
            setMaskRadius(radius);
          }}
        />
      );
    }

    if (maskMode === 'linear') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="band"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={maskCenterX}
          centerY={maskCenterY}
          radius={maskRadius}
          angle={maskAngle}
          radiusMetric="pixelMax"
          minRadius={0.05}
          maxRadius={1.25}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag linear mask"
          onChange={({ centerX: nextX, centerY: nextY, radius, angle }) => {
            setMaskCenterX(nextX);
            setMaskCenterY(nextY);
            setMaskRadius(radius);
            setMaskAngle(angle);
          }}
        />
      );
    }

    return null;
  })() : null;
  const copyPreviewToClipboard = async () => {
    if (!previewCanvasRef.current || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      toast('Copy unavailable', { description: 'Clipboard image API is not supported in this browser.' });
      return;
    }
    const blob = await new Promise<Blob | null>((resolve) => previewCanvasRef.current?.toBlob(resolve, 'image/png'));
    if (!blob) {
      toast('Copy failed', { description: 'Unable to prepare a PNG snapshot.' });
      return;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast.success('Copied image', {
      description: 'PNG frame is in clipboard. Paste with Cmd/Ctrl + V.',
      className: 'copy-toast',
      duration: 2800,
    });
  };

  return (
    <div 
      className="absolute inset-0 rounded-squircle-xl overflow-hidden backdrop-blur-[20px]" 
      style={{ 
        backgroundColor: 'var(--color-panel-bg)', 
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        border: '1px solid var(--surface-border-soft)'
      }}
    >
      <canvas ref={canvasRef} className="hidden" />
      <canvas ref={previewCanvasRef} className="hidden" />
      
      <div
        ref={imageContainerRef}
        className="absolute inset-0 flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing"
        role={!processedImage ? 'button' : undefined}
        tabIndex={processedImage ? -1 : 0}
        aria-label={processedImage ? undefined : 'Upload image for color tool'}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onClick={() => !processedImage && fileInputRef.current?.click()}
        onKeyDown={(event) => {
          if (processedImage) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        style={{
          cursor: processedImage ? undefined : 'pointer'
        }}
      >
        <input 
          ref={fileInputRef} 
          type="file" 
          accept="image/*" 
          onChange={handleFileInputChange} 
          className="hidden" 
        />
        {processedImage ? (
          <div 
            ref={compareFrameRef}
            className="relative"
            onMouseEnter={() => setIsCanvasOverlayHovered(true)}
            onMouseLeave={() => setIsCanvasOverlayHovered(false)}
            style={{
              transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isDragging ? 'none' : 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
            }}
          >
            {showRawFrameEditor && uploadedImage ? (
              <img
                src={uploadedImage}
                alt="Crop source"
                className="max-w-[calc(100vw-400px)] max-h-[calc(100dvh-40px)] object-contain select-none pointer-events-none"
                draggable={false}
                style={{
                  width: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                  height: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto',
                  maxWidth: '100%',
                  maxHeight: '100%',
                  display: 'block',
                  objectFit: 'contain',
                  minWidth: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                  minHeight: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto'
                }}
              />
            ) : compareMode && (basePreviewImage ?? uploadedImage) ? (
              <>
                <img
                  src={basePreviewImage ?? uploadedImage ?? undefined}
                  alt="Original"
                  className="max-w-[calc(100vw-400px)] max-h-[calc(100dvh-40px)] object-contain select-none pointer-events-none"
                  draggable={false}
                  style={{
                    width: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                    height: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto',
                    maxWidth: '100%',
                    maxHeight: '100%',
                    display: 'block',
                    objectFit: 'contain',
                    minWidth: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                    minHeight: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto'
                  }}
                />
                <img
                  src={processedImage}
                  alt="Processed"
                  className="absolute inset-0 max-w-[calc(100vw-400px)] max-h-[calc(100dvh-40px)] object-contain select-none pointer-events-none"
                  draggable={false}
                  style={{
                    width: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                    height: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto',
                    maxWidth: '100%',
                    maxHeight: '100%',
                    display: 'block',
                    objectFit: 'contain',
                    minWidth: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                    minHeight: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto',
                    clipPath: `inset(0 0 0 ${Math.max(0, Math.min(1, compareSplit)) * 100}%)`,
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 pointer-events-auto"
                  onMouseDown={startCompareDrag}
                  onTouchStart={startCompareDrag}
                  style={{
                    left: `${Math.max(0, Math.min(1, compareSplit)) * 100}%`,
                    transform: 'translateX(-50%)',
                    width: '24px',
                    cursor: 'ew-resize'
                  }}
                >
                  <div
                    className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2"
                    style={{
                      width: '2px',
                      backgroundColor: 'var(--surface-border-strong)',
                      boxShadow: '0 0 0 1px oklch(0 0 0 / 0.2)'
                    }}
                  />
                  <div
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-squircle-sm"
                    style={{
                      width: '18px',
                      height: '22px',
                      backgroundColor: 'var(--panel-shell-strong-bg)',
                      border: '1px solid var(--surface-border-strong)',
                      color: 'var(--color-text-strong)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontFamily: FONT,
                      fontFeatureSettings: FONT_FEATURES
                    }}
                  >
                    ↔
                  </div>
                </div>
              </>
            ) : (
              <img
                src={processedImage}
                alt="Preview"
                className="max-w-[calc(100vw-400px)] max-h-[calc(100dvh-40px)] object-contain select-none pointer-events-none"
                draggable={false}
                style={{
                  width: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                  height: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto',
                  maxWidth: '100%',
                  maxHeight: '100%',
                  display: 'block',
                  objectFit: 'contain',
                  minWidth: imageDisplaySize ? `${imageDisplaySize.width}px` : 'auto',
                  minHeight: imageDisplaySize ? `${imageDisplaySize.height}px` : 'auto'
                }}
              />
            )}
            {imageDisplaySize && (processedImage || uploadedImage) && (
              <CanvasGuideOverlay
                open
                frameWidth={imageDisplaySize.width}
                frameHeight={imageDisplaySize.height}
                accentColor={COLORS.accent}
                mode="image"
              />
            )}
            {colorCanvasOverlay}
            <FrameCropOverlay
              open={frameControlsOpen && Boolean(uploadedImage)}
              crop={{ x: frameCropX, y: frameCropY, width: frameCropWidth, height: frameCropHeight }}
              onCommit={commitFrameCrop}
              accentColor={COLORS.accent}
              fontFamily={FONT}
              fontFeatureSettings={FONT_FEATURES}
            />
          </div>
        ) : (
          <motion.div 
            className="flex flex-col items-center justify-center cursor-pointer px-[28px] py-[20px]"
            style={{ color: COLORS.textMuted, gap: '4px' }}
            onMouseEnter={() => setIsUploadHovered(true)}
            onMouseLeave={() => setIsUploadHovered(false)}
            animate={rejectShake > 0 ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            <motion.div
              animate={{ 
                scale: (isUploadHovered || isDragOver) ? 1.12 : 1,
                y: (isUploadHovered || isDragOver) ? -3 : 0,
                opacity: (isUploadHovered || isDragOver) ? 0.9 : 0.55,
                transition: { type: 'spring', stiffness: 400, damping: 25 }
              }}
            >
              <Upload className="w-[56px] h-[56px]" />
            </motion.div>
            <motion.p 
              style={{ fontFamily: FONT, fontSize: '20px', fontFeatureSettings: FONT_FEATURES, lineHeight: 1.2, margin: 0 }}
              animate={{ opacity: (isUploadHovered || isDragOver) ? 0.95 : 0.7 }}
              transition={{ duration: 0.2 }}
            >
              Upload an image
            </motion.p>
            <motion.p 
              style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, lineHeight: 1.2, margin: 0 }}
              animate={{ opacity: (isUploadHovered || isDragOver) ? 0.8 : 0.5 }}
              transition={{ duration: 0.2 }}
            >
              Click or drag & drop
            </motion.p>
          </motion.div>
        )}
        <RasterTaskStatus status={taskStatus} />
        
        {/* Zoom / Compare / Frame controls */}
        {processedImage && (
          <div className="absolute bottom-[20px] left-[20px] z-30">
            <div className="relative flex flex-col items-center">
              <div className="flex flex-col items-center gap-[8px]">
                <CanvasGuideControls
                  accentColor={COLORS.accent}
                  fontFamily={FONT}
                  fontFeatureSettings={FONT_FEATURES}
                  mode="image"
                />
                <button
                  onClick={() => {
                    setFrameControlsOpen((v) => {
                      const next = !v;
                      if (next) {
                        setCompareMode(false);
                        setZoom(1);
                        setPanX(0);
                        setPanY(0);
                      }
                      return next;
                    });
                  }}
                  className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                  style={{
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    backgroundColor: COLORS.bg,
                    border: frameControlsOpen ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-soft)',
                    color: frameControlsOpen ? COLORS.accent : COLORS.text,
                  }}
                  title="Frame / Crop controls"
                  aria-label="Toggle frame and crop controls"
                  aria-pressed={frameControlsOpen}
                >
                  <Crop className="w-[18px] h-[18px]" />
                </button>
                <button
                  onClick={() => {
                    if (frameControlsOpen) return;
                    setCompareMode(prev => !prev);
                  }}
                  className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                  style={{
                    backgroundColor: COLORS.bg,
                    border: compareMode && !frameControlsOpen ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-soft)',
                    color: frameControlsOpen ? COLORS.textMuted : (compareMode ? COLORS.accent : COLORS.text),
                    opacity: frameControlsOpen ? 0.7 : 1,
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
                  }}
                  title="FX before/after wipe"
                  aria-label="Toggle effect before and after wipe"
                  aria-pressed={compareMode}
                >
                  <Columns2 className="w-[18px] h-[18px]" />
                </button>
              </div>
              <div className="h-[10px]" />
              <div className="flex flex-col items-center gap-[8px]">
              <button
                onClick={() => setZoom(prev => Math.min(5, prev * 1.2))}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                title="Zoom in"
              >
                <ZoomIn className="w-[20px] h-[20px]" />
              </button>
              <button
                onClick={() => setZoom(prev => Math.max(0.1, prev * 0.8))}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                title="Zoom out"
              >
                <ZoomOut className="w-[20px] h-[20px]" />
              </button>
              <button
                onClick={() => { setZoom(1); setPanX(0); setPanY(0); }}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                title="Reset zoom"
              >
                <RotateCcw className="w-[20px] h-[20px]" />
              </button>
              </div>
              <div style={{ fontFamily: FONT, color: COLORS.text, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, textAlign: 'center', paddingTop: '4px', width: '40px' }}>
                {Math.round(zoom * 100)}%
              </div>
              {frameControlsOpen && (
                <div
                  className="absolute left-[52px] bottom-0 w-[248px] rounded-squircle-lg p-[10px] space-y-[8px]"
                  style={{
                    backgroundColor: 'var(--panel-shell-bg)',
                    border: '1px solid var(--surface-border-strong)',
                    backdropFilter: 'blur(16px)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                      Frame / Crop
                    </span>
                  </div>
                  <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '12px', fontFeatureSettings: FONT_FEATURES, lineHeight: '15px', margin: 0 }}>
                    Drag the crop frame handles directly on canvas.
                  </p>
                  <div className="flex items-center gap-[6px]">
                    <button
                      type="button"
                      onClick={resetFrameCrop}
                      className="flex-1 px-[8px] py-[6px] rounded-squircle-sm"
                      style={{
                        backgroundColor: 'var(--panel-hover-strong-bg)',
                        border: '1px solid var(--surface-border-strong)',
                        color: COLORS.text,
                        fontFamily: FONT,
                        fontFeatureSettings: FONT_FEATURES,
                        fontSize: '12px',
                      }}
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setFrameControlsOpen(false)}
                      className="flex-1 px-[8px] py-[6px] rounded-squircle-sm"
                      style={{
                        backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.2)',
                        border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.34)',
                        color: COLORS.accent,
                        fontFamily: FONT,
                        fontFeatureSettings: FONT_FEATURES,
                        fontSize: '12px',
                      }}
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      <motion.div 
        initial={{ x: panelOpen ? 0 : 380 }}
        animate={{ x: panelOpen ? 0 : 380 }}
        transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="side"
        className="absolute right-[14px] top-[14px] w-[350px] rounded-squircle-xl shadow-xl overflow-hidden z-10 flex flex-col backdrop-blur-[20px]"
        style={{ 
          backgroundColor: 'var(--surface-elevated-bg)', 
          backdropFilter: 'blur(26px) saturate(165%)',
          WebkitBackdropFilter: 'blur(26px) saturate(165%)',
          border: '1px solid var(--surface-border-strong)',
          boxShadow: 'var(--shadow-elevated)',
          bottom: uploadedImage ? '70px' : '14px',
        }}>
        <div className="px-[24px] pt-[22px] pb-[42px] space-y-[12px] overflow-y-auto flex-1">
          {/* Header with tool switcher */}
          <div className="pb-[14px] space-y-[8px]" style={{ borderBottom: `1px solid ${COLORS.border}` }}>
            <div className="flex items-center justify-between gap-[8px]">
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
                {canUndo ? (
                  <Tooltip delayDuration={180}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Undo last change"
                        onClick={undo}
                        className="p-[7px] rounded-squircle-sm transition-all"
                        style={{
                          backgroundColor: 'var(--panel-hover-strong-bg)',
                          color: COLORS.text,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        <RotateCcw className="w-[15px] h-[15px]" aria-hidden />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" sideOffset={8}>
                      Undo • Cmd/Ctrl+Z
                    </TooltipContent>
                  </Tooltip>
                ) : null}
                {canRedo ? (
                  <Tooltip delayDuration={180}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Redo last change"
                        onClick={redo}
                        className="p-[7px] rounded-squircle-sm transition-all"
                        style={{
                          backgroundColor: 'var(--panel-hover-strong-bg)',
                          color: COLORS.text,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        <RotateCcw className="w-[15px] h-[15px]" style={{ transform: 'scaleX(-1)' }} aria-hidden />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" sideOffset={8}>
                      Redo • Shift+Cmd/Ctrl+Z
                    </TooltipContent>
                  </Tooltip>
                ) : null}
                <button
                  type="button"
                  aria-label="Copy current frame to clipboard"
                  title="Copy PNG to clipboard"
                  onClick={() => { copyPreviewToClipboard().catch(() => undefined); }}
                  className="p-[7px] rounded-squircle-sm transition-all"
                  style={{
                    backgroundColor: 'var(--panel-hover-strong-bg)',
                    color: processedImage ? COLORS.text : COLORS.textMuted,
                    opacity: processedImage ? 1 : 0.6,
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                  }}
                  disabled={!processedImage}
                >
                  <Copy className="w-[15px] h-[15px]" aria-hidden />
                </button>
                <button type="button" aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"} title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-hover-strong-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  )}
                </button>
                {onClose && <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-hover-strong-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  <X className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>}
              </div>
            </div>
            {/* Tool switcher tabs */}
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {(['blur', 'warp', 'color'] as const).map((tool) => (
                <button
                  key={tool}
                  onClick={() => {
                    if (tool === 'color') return;
                    onSwitchTool?.(tool);
                  }}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'color' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'transparent',
                    border: tool === 'color' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid transparent',
                    color: tool === 'color' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600,
                    fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'color' ? 'default' : 'pointer'
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>

          {/* Upload */}
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileInputChange} className="hidden" />
          <button onClick={() => fileInputRef.current?.click()}
            className="w-full px-[14px] py-[10px] rounded-squircle-md transition-all flex items-center justify-center gap-[8px]"
            style={{ 
              transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
              backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', 
              border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
              color: COLORS.accent, 
              fontFamily: FONT, 
              fontSize: '16px', 
              fontFeatureSettings: FONT_FEATURES 
            }}>
            <Upload className="w-[14px] h-[14px]" />
            {uploadedImage ? 'Change Image' : 'Upload Image'}
          </button>
          {/* Type Selection — effect name morphs on switch, lightly emphasized */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Type
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' }}>
                  <span
                    title={getColorEffectDescription(colorType)}
                    style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}
                  >
                    {colorTypes.find((c) => c.id === colorType)?.label ?? colorType}
                  </span>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[8px] pt-[8px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {colorTypes.map((t, index) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                    <button
                      type="button"
                      ref={(element) => colorTypeKeyboardNav.setButtonRef(index, element)}
                      onClick={() => handleColorTypeChange(t.id)}
                      onFocus={() => colorTypeKeyboardNav.onButtonFocus(index)}
                      onKeyDown={(event) => colorTypeKeyboardNav.onButtonKeyDown(event, index)}
                      data-effect-option="true"
                      aria-label={getColorEffectDescription(t.id) ? `${t.label}: ${getColorEffectDescription(t.id)}` : t.label}
                      aria-pressed={colorType === t.id}
                        className="px-[8px] py-[8px] rounded-squircle-sm transition-all text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        style={{
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                          backgroundColor: colorType === t.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                          border: colorType === t.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          opacity: 0.95,
                          color: colorType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT,
                          fontSize: '13px',
                          fontFeatureSettings: FONT_FEATURES
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard
                        id={`color-${t.id}`}
                        label={t.label}
                        description={getColorEffectDescription(t.id) ?? 'Color effect'}
                        imageSrc={uploadedImage}
                      />
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Settings */}
          <Collapsible defaultOpen={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div
                key={colorType}
                layout
                initial={{ opacity: 0.72, scale: 0.995 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  duration: 0.46,
                  ease: [0.22, 1, 0.36, 1],
                  layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] }
                }}
                style={{ transformOrigin: '50% 0%' }}
                className="space-y-[12px]"
              >
              <div className="rounded-squircle-lg px-[16px] py-[14px] space-y-[12px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                <Collapsible defaultOpen>
                  <CollapsibleTrigger className="w-full flex items-center justify-between py-[4px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Blend & Mix</Label>
                    <ChevronDown className="w-[12px] h-[12px]" style={{ color: COLORS.textMuted }} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-[12px] pt-[6px] px-[2px]">
                    <div className="rounded-squircle-sm overflow-hidden flex items-center" style={{ border: '1px solid var(--surface-border-strong)', backgroundColor: 'var(--panel-hover-strong-bg)' }}>
                      <button
                        type="button"
                        aria-label="Previous blend mode"
                        onClick={() => stepBlendMode(-1)}
                        className="p-[6px] flex items-center justify-center rounded-l-[inherit] transition-colors hover:bg-white/10"
                        style={{ color: COLORS.textMuted }}
                      >
                        <ChevronLeft className="w-[14px] h-[14px]" />
                      </button>
                      <span
                        className="flex-1 px-[8px] py-[6px] text-center truncate"
                        style={{
                          color: COLORS.text,
                          fontFamily: FONT,
                          fontFeatureSettings: FONT_FEATURES,
                          fontSize: '14px',
                        }}
                      >
                        {activeBlendLabel}
                      </span>
                      <button
                        type="button"
                        aria-label="Next blend mode"
                        onClick={() => stepBlendMode(1)}
                        className="p-[6px] flex items-center justify-center rounded-r-[inherit] transition-colors hover:bg-white/10"
                        style={{ color: COLORS.textMuted }}
                      >
                        <ChevronRight className="w-[14px] h-[14px]" />
                      </button>
                    </div>
                    <CustomSlider label="mix" value={effectOpacity} onValueChange={setEffectOpacity} min={0} max={1} step={0.01} />
                  </CollapsibleContent>
                </Collapsible>

                <Collapsible>
                  <CollapsibleTrigger className="w-full flex items-center justify-between py-[4px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Mask / Falloff</Label>
                    <ChevronDown className="w-[12px] h-[12px]" style={{ color: COLORS.textMuted }} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-[8px] pt-[4px]">
                    <div className="grid grid-cols-3 gap-[4px]">
                      {([
                        ['none', 'No Mask'],
                        ['radial', 'Radial'],
                        ['linear', 'Linear'],
                      ] as [EffectMaskMode, string][]).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => setMaskMode(id)}
                          className="px-[8px] py-[7px] rounded-squircle-sm transition-all"
                          style={{
                            backgroundColor: maskMode === id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' : 'var(--panel-hover-strong-bg)',
                            border: maskMode === id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-strong)',
                            color: maskMode === id ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES,
                            fontSize: '13px',
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {maskMode !== 'none' && (
                      <>
                        <CustomSlider label="maskX" value={maskCenterX} onValueChange={setMaskCenterX} min={0} max={1} step={0.01} />
                        <CustomSlider label="maskY" value={maskCenterY} onValueChange={setMaskCenterY} min={0} max={1} step={0.01} />
                        <CustomSlider label="radius" value={maskRadius} onValueChange={setMaskRadius} min={0.05} max={1.25} step={0.01} />
                        <CustomSlider label="feather" value={maskFeather} onValueChange={setMaskFeather} min={0} max={1} step={0.01} />
                        {maskMode === 'linear' && (
                          <CustomSlider label="angle" value={maskAngle} onValueChange={setMaskAngle} min={0} max={360} step={1} />
                        )}
                        <button
                          onClick={() => setInvertMask((v) => !v)}
                          className="w-full px-[8px] py-[7px] rounded-squircle-sm transition-all"
                          style={{
                            backgroundColor: invertMask ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' : 'var(--panel-hover-strong-bg)',
                            border: invertMask ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-strong)',
                            color: invertMask ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES,
                            fontSize: '13px',
                          }}
                        >
                          {invertMask ? 'mask inverted' : 'invert mask'}
                        </button>
                      </>
                    )}
                  </CollapsibleContent>
                </Collapsible>

                {showPostControls && (
                  <Collapsible>
                    <CollapsibleTrigger className="w-full flex items-center justify-between py-[4px]">
                      <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Post</Label>
                      <ChevronDown className="w-[12px] h-[12px]" style={{ color: COLORS.textMuted }} />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-[8px] pt-[4px]">
                      <CustomSlider label="vignette" value={vignetteStrength} onValueChange={setVignetteStrength} min={0} max={1} step={0.01} />
                      <CustomSlider label="grain" value={grainStrength} onValueChange={setGrainStrength} min={0} max={1} step={0.01} />
                    </CollapsibleContent>
                  </Collapsible>
                )}

                {isSeedSupported && (
                  <Collapsible>
                    <CollapsibleTrigger className="w-full flex items-center justify-between py-[4px]">
                      <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Seed</Label>
                      <ChevronDown className="w-[12px] h-[12px]" style={{ color: COLORS.textMuted }} />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-[8px] pt-[4px]">
                      <div className="grid grid-cols-2 gap-[4px]">
                        <button
                          onClick={() => {
                            setSeedLock((prev) => !prev);
                          }}
                          className="px-[8px] py-[7px] rounded-squircle-sm transition-all"
                          style={{
                            backgroundColor: seedLock ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' : 'var(--panel-hover-strong-bg)',
                            border: seedLock ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-strong)',
                            color: seedLock ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES,
                            fontSize: '13px',
                          }}
                        >
                          {seedLock ? 'locked' : 'unlocked'}
                        </button>
                        <button
                          onClick={() => {
                            setEffectSeed(clampSeedToFourDigits(1000 + Math.floor(Math.random() * 9000)));
                          }}
                          className="px-[8px] py-[7px] rounded-squircle-sm transition-all"
                          style={{
                            backgroundColor: 'var(--panel-hover-strong-bg)',
                            border: '1px solid var(--surface-border-strong)',
                            color: COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES,
                            fontSize: '13px',
                          }}
                        >
                          randomize
                        </button>
                      </div>
                      <CustomSlider label="value" value={effectSeed} onValueChange={(v) => setEffectSeed(clampSeedToFourDigits(v))} min={1000} max={9999} step={1} />
                    </CollapsibleContent>
                  </Collapsible>
                )}
              </div>

              {colorType === 'kaleidoscope' && (
                <>
                  <CustomSlider label="Facets" value={kalSegments} onValueChange={setKalSegments} min={2} max={24} step={1} />
                  <CustomSlider label="Rotation" value={kalRotation} onValueChange={setKalRotation} min={-180} max={180} step={1} />
                  <CustomSlider label="Offset" value={kalOffset} onValueChange={setKalOffset} min={-180} max={180} step={1} />
                  <CustomSlider label="Layers" value={kalReflections} onValueChange={setKalReflections} min={1} max={12} step={1} />
                  <CustomSlider label="Fold Warp" value={kalDistortion} onValueChange={setKalDistortion} min={0} max={2} step={0.01} />
                  <CustomSlider label="Hue Drift" value={kalColorShift} onValueChange={setKalColorShift} min={-180} max={180} step={1} />
                  <CustomSlider label="Scale" value={kalScale} onValueChange={setKalScale} min={0.05} max={2.8} step={0.01} />
                  <CustomSlider label="Center X" value={kalCenterX} onValueChange={setKalCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="Center Y" value={kalCenterY} onValueChange={setKalCenterY} min={0} max={1} step={0.01} />
                  <div className="grid grid-cols-5 gap-[4px]">
                    {['Linear', 'Radial', 'Orbit', 'Wave', 'Fractal', 'Split', 'Prism', 'Tunnel', 'Shard', 'Bloom'].map((label, i) => (
                      <button
                        key={i}
                        onClick={() => setKalMirrorType(i)}
                        className="px-[8px] py-[8px] rounded-squircle-sm transition-all text-center"
                        style={{
                          backgroundColor: kalMirrorType === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                          border: kalMirrorType === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          color: kalMirrorType === i ? COLORS.accent : COLORS.text,
                          fontFamily: FONT,
                          fontSize: '13px',
                          fontFeatureSettings: FONT_FEATURES
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {colorType === 'glitch' && (
                <>
                  <CustomSlider label="Intensity" value={glIntensity} onValueChange={setGlIntensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="RGB Shift" value={glRGBShift} onValueChange={setGlRGBShift} min={0} max={20} step={1} />
                  <CustomSlider label="Noise" value={glNoise} onValueChange={setGlNoise} min={0} max={1} step={0.01} />
                  <CustomSlider label="Scan Lines" value={glScanLines} onValueChange={setGlScanLines} min={0} max={1} step={0.01} />
                  <CustomSlider label="Block Size" value={glBlockSize} onValueChange={setGlBlockSize} min={5} max={50} step={1} />
                  <CustomSlider label="Speed" value={glSpeed} onValueChange={setGlSpeed} min={0} max={3} step={0.01} />
                </>
              )}
              {colorType === 'prism' && (
                <>
                  <CustomSlider label="Angle" value={prAngle} onValueChange={setPrAngle} min={0} max={360} step={1} />
                  <CustomSlider label="Spread" value={prSpread} onValueChange={setPrSpread} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={prIntensity} onValueChange={setPrIntensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Chromatic" value={prChromatic} onValueChange={setPrChromatic} min={0} max={1} step={0.01} />
                  <CustomSlider label="Blur" value={prBlur} onValueChange={setPrBlur} min={0} max={1} step={0.01} />
                  <CustomSlider label="Offset" value={prOffset} onValueChange={setPrOffset} min={-50} max={50} step={1} />
                </>
              )}
              {colorType === 'filmBurn' && (
                <>
                  <CustomSlider label="Center X" value={fbLeakX} onValueChange={setFbLeakX} min={0} max={1} step={0.01} />
                  <CustomSlider label="Center Y" value={fbLeakY} onValueChange={setFbLeakY} min={0} max={1} step={0.01} />
                  <CustomSlider label="Hue orbit" value={fbBurnHue} onValueChange={setFbBurnHue} min={0} max={360} step={5} />
                  <CustomSlider label="Distort" value={fbBurnAmount} onValueChange={setFbBurnAmount} min={0} max={1} step={0.01} />
                  <CustomSlider label="Smear" value={fbFade} onValueChange={setFbFade} min={0} max={1} step={0.01} />
                  <CustomSlider label="Edge rolloff" value={fbVignette} onValueChange={setFbVignette} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'aurora' && (
                <>
                  <CustomSlider label="Band scale" value={auScale} onValueChange={setAuScale} min={0.1} max={0.9} step={0.01} />
                  <CustomSlider label="Drift" value={auFlow} onValueChange={setAuFlow} min={0} max={1} step={0.01} />
                  <CustomSlider label="Hue 1" value={auHue1} onValueChange={setAuHue1} min={0} max={360} step={5} />
                  <CustomSlider label="Hue 2" value={auHue2} onValueChange={setAuHue2} min={0} max={360} step={5} />
                  <CustomSlider label="Interlace" value={auSoftness} onValueChange={setAuSoftness} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={auIntensity} onValueChange={setAuIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'guilloche' && (
                <>
                  <CustomSlider label="Scale" value={guScale} onValueChange={setGuScale} min={0} max={100} step={1} />
                  <CustomSlider label="Frequency" value={guFrequency} onValueChange={setGuFrequency} min={0} max={100} step={1} />
                  <CustomSlider label="Amplitude" value={guAmplitude} onValueChange={setGuAmplitude} min={0} max={100} step={1} />
                  <CustomSlider label="Width" value={guWidth} onValueChange={setGuWidth} min={0} max={100} step={1} />
                  <CustomSlider label="Contrast" value={guContrast} onValueChange={setGuContrast} min={0} max={100} step={1} />
                  <CustomSlider label="Angle" value={guAngle} onValueChange={setGuAngle} min={0} max={360} step={1} />
                  <div className="space-y-[12px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.text, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                      Pattern Color
                    </Label>
                    <div 
                      className="w-full h-[24px] rounded-squircle-md border border-white/20"
                      style={{ 
                        backgroundColor: `hsl(${guColorHue}, ${guColorSaturation}%, ${guColorBrightness}%)`,
                        opacity: 0.7
                      }}
                    />
                  <div className="space-y-[8px]">
                      <CustomSlider label="Hue" value={guColorHue} onValueChange={setGuColorHue} min={0} max={360} step={1} />
                      <CustomSlider label="Saturation" value={guColorSaturation} onValueChange={setGuColorSaturation} min={0} max={100} step={1} />
                      <CustomSlider label="Brightness" value={guColorBrightness} onValueChange={setGuColorBrightness} min={0} max={100} step={1} />
                  </div>
                  </div>
                  <CustomSlider label="Mix" value={guMix} onValueChange={setGuMix} min={0} max={100} step={1} />
                </>
              )}
              {colorType === 'crt' && (
                <>
                  <div className="grid grid-cols-5 gap-[4px]">
                    {['CRT-1', 'CRT-2', 'CRT-3', 'CRT-4', 'CRT-5'].map((label, i) => (
                      <button
                        key={i}
                        onClick={() => setCrtStyle(i)}
                        className="px-[8px] py-[8px] rounded-squircle-sm transition-all text-center"
                        style={{
                          backgroundColor: crtStyle === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                          border: crtStyle === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          color: crtStyle === i ? COLORS.accent : COLORS.text,
                          fontFamily: FONT,
                          fontSize: '13px',
                          fontFeatureSettings: FONT_FEATURES
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <CustomSlider label="Distortion" value={crtDistortion} onValueChange={setCrtDistortion} min={0} max={100} step={1} />
                  <CustomSlider label="Brightness" value={crtBrightness} onValueChange={setCrtBrightness} min={0} max={100} step={1} />
                  <CustomSlider label="Scanline" value={crtScanline} onValueChange={setCrtScanline} min={0} max={100} step={1} />
                  <CustomSlider label="Vignette" value={crtVignette} onValueChange={setCrtVignette} min={0} max={100} step={1} />
                  <CustomSlider label="Flicker" value={crtFlicker} onValueChange={setCrtFlicker} min={0} max={100} step={1} />
                  <CustomSlider label="Mix" value={crtMix} onValueChange={setCrtMix} min={0} max={100} step={1} />
                </>
              )}
              {colorType === 'sketch' && (
                <>
                  <CustomSlider label="Edge Width" value={skEdgeWidth} onValueChange={setSkEdgeWidth} min={0} max={100} step={1} />
                  <CustomSlider label="Hatching" value={skHatching} onValueChange={setSkHatching} min={0} max={100} step={1} />
                  <CustomSlider label="Noise" value={skNoise} onValueChange={setSkNoise} min={0} max={100} step={1} />
                  <CustomSlider label="Contrast" value={skContrast} onValueChange={setSkContrast} min={0} max={100} step={1} />
                  <CustomSlider label="Intensity" value={skIntensity} onValueChange={setSkIntensity} min={0} max={100} step={1} />
                </>
              )}
              {colorType === 'pixelSort' && (
                <>
                  <CustomSlider label="Threshold" value={psThreshold} onValueChange={setPsThreshold} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={psIntensity} onValueChange={setPsIntensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Min run" value={psMinRun} onValueChange={setPsMinRun} min={2} max={20} step={1} />
                  <CustomSlider label="Skip" value={psSkip} onValueChange={setPsSkip} min={1} max={8} step={1} />
                  <div className="flex flex-wrap gap-[6px]">
                    <span style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted }}>Sort by:</span>
                    {['Luminance', 'Hue', 'Saturation'].map((l, i) => (
                      <button key={i} onClick={() => setPsSortBy(i)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                        style={{ backgroundColor: psSortBy === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: psSortBy === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: psSortBy === i ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-[6px]">
                    <span style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted }}>Axis:</span>
                    {['Rows', 'Columns'].map((l, i) => (
                      <button key={i} onClick={() => setPsAxis(i)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                        style={{ backgroundColor: psAxis === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: psAxis === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: psAxis === i ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-[6px]">
                    <span style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted }}>Direction:</span>
                    {['Ascending', 'Descending'].map((l, i) => (
                      <button key={i} onClick={() => setPsDirection(i)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                        style={{ backgroundColor: psDirection === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: psDirection === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: psDirection === i ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                        {l}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {colorType === 'voronoi' && (
                <>
                  <CustomSlider label="Cells" value={voCells} onValueChange={setVoCells} min={20} max={200} step={5} />
                  <CustomSlider label="Intensity" value={voIntensity} onValueChange={setVoIntensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Blend" value={voBlend} onValueChange={setVoBlend} min={0} max={1} step={0.05} />
                  <CustomSlider label="Jitter" value={voJitter} onValueChange={setVoJitter} min={0} max={1} step={0.05} />
                  <CustomSlider label="Edge soft" value={voEdgeSoft} onValueChange={setVoEdgeSoft} min={0} max={0.8} step={0.05} />
                  <div className="flex flex-wrap gap-[6px]">
                    <span style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted }}>Color mode:</span>
                    {['Nearest', 'Blend', 'Gradient'].map((l, i) => (
                      <button key={i} onClick={() => setVoColorMode(i)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                        style={{ backgroundColor: voColorMode === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: voColorMode === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: voColorMode === i ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                        {l}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {colorType === 'liquidChroma' && (
                <>
                  <CustomSlider label="Intensity" value={lcIntensity} onValueChange={setLcIntensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Flow" value={lcFlow} onValueChange={setLcFlow} min={0} max={1} step={0.01} />
                  <CustomSlider label="Swirl" value={lcSwirl} onValueChange={setLcSwirl} min={0} max={1} step={0.01} />
                  <CustomSlider label="Scale" value={lcScale} onValueChange={setLcScale} min={0} max={1} step={0.01} />
                  <CustomSlider label="Turbulence" value={lcTurbulence} onValueChange={setLcTurbulence} min={0} max={1} step={0.01} />
                  <CustomSlider label="Angle" value={lcAngle} onValueChange={setLcAngle} min={0} max={360} step={5} />
                  <CustomSlider label="Viscosity" value={lcViscosity} onValueChange={setLcViscosity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Chromatic" value={lcChromatic} onValueChange={setLcChromatic} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'fluidMorph' && (
                <>
                  <CustomSlider label="Angle" value={fmAngle} onValueChange={setFmAngle} min={0} max={360} step={5} />
                  <CustomSlider label="Strength" value={fmStrength} onValueChange={setFmStrength} min={0} max={1} step={0.01} />
                  <CustomSlider label="Turbulence" value={fmTurbulence} onValueChange={setFmTurbulence} min={0} max={1} step={0.01} />
                  <CustomSlider label="Viscosity" value={fmViscosity} onValueChange={setFmViscosity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Scale" value={fmScale} onValueChange={setFmScale} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={fmIntensity} onValueChange={setFmIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'hologram' && (
                <>
                  <CustomSlider label="Scan density" value={hgScanDensity} onValueChange={setHgScanDensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Chromatic" value={hgChromatic} onValueChange={setHgChromatic} min={0} max={1} step={0.01} />
                  <CustomSlider label="Noise" value={hgNoise} onValueChange={setHgNoise} min={0} max={0.8} step={0.01} />
                  <CustomSlider label="Threshold" value={hgThreshold} onValueChange={setHgThreshold} min={0} max={1} step={0.01} />
                  <CustomSlider label="Tilt" value={hgTilt} onValueChange={setHgTilt} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={hgIntensity} onValueChange={setHgIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'pixelStretch' && (
                <>
                  <CustomSlider label="Angle" value={pxAngle} onValueChange={setPxAngle} min={0} max={360} step={5} />
                  <CustomSlider label="Length" value={pxLength} onValueChange={setPxLength} min={0} max={1} step={0.01} />
                  <CustomSlider label="Threshold" value={pxThreshold} onValueChange={setPxThreshold} min={0} max={1} step={0.01} />
                  <CustomSlider label="Falloff" value={pxFalloff} onValueChange={setPxFalloff} min={0} max={1} step={0.01} />
                  <CustomSlider label="Softness" value={pxSoftness} onValueChange={setPxSoftness} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={pxIntensity} onValueChange={setPxIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'chromaticWarp' && (
                <>
                  <CustomSlider label="Amount" value={cwAmount} onValueChange={setCwAmount} min={0} max={1} step={0.01} />
                  <CustomSlider label="R phase" value={cwRPhase} onValueChange={setCwRPhase} min={0} max={1} step={0.01} />
                  <CustomSlider label="G phase" value={cwGPhase} onValueChange={setCwGPhase} min={0} max={1} step={0.01} />
                  <CustomSlider label="B phase" value={cwBPhase} onValueChange={setCwBPhase} min={0} max={1} step={0.01} />
                  <CustomSlider label="Center" value={cwCenter} onValueChange={setCwCenter} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={cwIntensity} onValueChange={setCwIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'dataGlitch' && (
                <>
                  <CustomSlider label="Block size" value={dgBlockSize} onValueChange={setDgBlockSize} min={4} max={48} step={2} />
                  <CustomSlider label="Bits" value={dgBits} onValueChange={setDgBits} min={2} max={8} step={1} />
                  <CustomSlider label="Shift" value={dgShift} onValueChange={setDgShift} min={0} max={1} step={0.01} />
                  <CustomSlider label="Noise" value={dgNoise} onValueChange={setDgNoise} min={0} max={0.8} step={0.01} />
                  <CustomSlider label="Scanline" value={dgScanline} onValueChange={setDgScanline} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={dgIntensity} onValueChange={setDgIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'hueVortex' && (
                <>
                  <CustomSlider label="Center X" value={hvCenterX} onValueChange={setHvCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="Center Y" value={hvCenterY} onValueChange={setHvCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="Hue spread" value={hvHueSpread} onValueChange={setHvHueSpread} min={0} max={1} step={0.01} />
                  <CustomSlider label="Falloff" value={hvFalloff} onValueChange={setHvFalloff} min={0} max={1} step={0.01} />
                  <CustomSlider label="Twist" value={hvTwist} onValueChange={setHvTwist} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={hvIntensity} onValueChange={setHvIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'refraction' && (
                <>
                  <CustomSlider label="Focus X" value={rfFocusX} onValueChange={setRfFocusX} min={0} max={1} step={0.01} />
                  <CustomSlider label="Focus Y" value={rfFocusY} onValueChange={setRfFocusY} min={0} max={1} step={0.01} />
                  <CustomSlider label="Radius" value={rfRadius} onValueChange={setRfRadius} min={0.1} max={1} step={0.01} />
                  <CustomSlider label="Chromatic" value={rfChromatic} onValueChange={setRfChromatic} min={0} max={1} step={0.01} />
                  <CustomSlider label="Softness" value={rfSoftness} onValueChange={setRfSoftness} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={rfIntensity} onValueChange={setRfIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'risoMatrix' && (
                <>
                  <div className="flex flex-wrap gap-[6px]">
                    <span style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted }}>Layers:</span>
                    {['2 Inks', '3 Inks'].map((label, i) => (
                      <button key={label} onClick={() => setRsLayersMode(i)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                        style={{ backgroundColor: rsLayersMode === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: rsLayersMode === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: rsLayersMode === i ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <CustomSlider label="Dot size" value={rsDotSize} onValueChange={setRsDotSize} min={2} max={18} step={1} />
                  <CustomSlider label="Contrast" value={rsContrast} onValueChange={setRsContrast} min={0.6} max={2} step={0.01} />
                  <CustomSlider label="Misregister" value={rsMisregister} onValueChange={setRsMisregister} min={0} max={1} step={0.01} />
                  <CustomSlider label="Paper grain" value={rsPaperGrain} onValueChange={setRsPaperGrain} min={0} max={1} step={0.01} />
                  <CustomSlider label="Ink A hue" value={rsInkAHue} onValueChange={setRsInkAHue} min={0} max={360} step={1} />
                  <CustomSlider label="Ink B hue" value={rsInkBHue} onValueChange={setRsInkBHue} min={0} max={360} step={1} />
                  {rsLayersMode === 1 && <CustomSlider label="Ink C hue" value={rsInkCHue} onValueChange={setRsInkCHue} min={0} max={360} step={1} />}
                  <CustomSlider label="Angle A" value={rsAngleA} onValueChange={setRsAngleA} min={0} max={180} step={1} />
                  <CustomSlider label="Angle B" value={rsAngleB} onValueChange={setRsAngleB} min={0} max={180} step={1} />
                  {rsLayersMode === 1 && <CustomSlider label="Angle C" value={rsAngleC} onValueChange={setRsAngleC} min={0} max={180} step={1} />}
                  <CustomSlider label="Intensity" value={rsIntensity} onValueChange={setRsIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'spectralEtch' && (
                <>
                  <CustomSlider label="Density" value={seDensity} onValueChange={setSeDensity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Twist" value={seTwist} onValueChange={setSeTwist} min={0} max={1} step={0.01} />
                  <CustomSlider label="Prism" value={sePrism} onValueChange={setSePrism} min={0} max={1} step={0.01} />
                  <CustomSlider label="Edge boost" value={seEdge} onValueChange={setSeEdge} min={0} max={1} step={0.01} />
                  <CustomSlider label="Noise" value={seNoise} onValueChange={setSeNoise} min={0} max={1} step={0.01} />
                  <CustomSlider label="Hue shift" value={seHueShift} onValueChange={setSeHueShift} min={-180} max={180} step={1} />
                  <CustomSlider label="Intensity" value={seIntensity} onValueChange={setSeIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'petrochrome' && (
                <>
                  <CustomSlider label="Flow" value={pcFlow} onValueChange={setPcFlow} min={0} max={1} step={0.01} />
                  <CustomSlider label="Marble" value={pcMarble} onValueChange={setPcMarble} min={0} max={1} step={0.01} />
                  <CustomSlider label="Viscosity" value={pcViscosity} onValueChange={setPcViscosity} min={0} max={1} step={0.01} />
                  <CustomSlider label="Heat shift" value={pcHeat} onValueChange={setPcHeat} min={0} max={1} step={0.01} />
                  <CustomSlider label="Saturation" value={pcSaturation} onValueChange={setPcSaturation} min={0} max={1} step={0.01} />
                  <CustomSlider label="Luma lock" value={pcLumaLock} onValueChange={setPcLumaLock} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={pcIntensity} onValueChange={setPcIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'diffraction' && (
                <>
                  <CustomSlider label="Bands" value={dfBands} onValueChange={setDfBands} min={0} max={1} step={0.01} />
                  <CustomSlider label="Dispersion" value={dfDispersion} onValueChange={setDfDispersion} min={0} max={1} step={0.01} />
                  <CustomSlider label="Angle" value={dfAngle} onValueChange={setDfAngle} min={0} max={360} step={1} />
                  <CustomSlider label="Interference" value={dfInterference} onValueChange={setDfInterference} min={0} max={1} step={0.01} />
                  <CustomSlider label="Softness" value={dfSoftness} onValueChange={setDfSoftness} min={0} max={1} step={0.01} />
                  <CustomSlider label="Sparkle" value={dfSparkle} onValueChange={setDfSparkle} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={dfIntensity} onValueChange={setDfIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'xenonBleed' && (
                <>
                  <CustomSlider label="Threshold" value={xbThreshold} onValueChange={setXbThreshold} min={0} max={1} step={0.01} />
                  <CustomSlider label="Glow" value={xbGlow} onValueChange={setXbGlow} min={0} max={1} step={0.01} />
                  <CustomSlider label="Aberration" value={xbAberration} onValueChange={setXbAberration} min={0} max={1} step={0.01} />
                  <CustomSlider label="Pulse" value={xbPulse} onValueChange={setXbPulse} min={0} max={1} step={0.01} />
                  <CustomSlider label="Blue shift" value={xbBlueShift} onValueChange={setXbBlueShift} min={0} max={1} step={0.01} />
                  <CustomSlider label="Bloom" value={xbBloom} onValueChange={setXbBloom} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={xbIntensity} onValueChange={setXbIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'enamelMelt' && (
                <>
                  <CustomSlider label="Drip" value={emDrip} onValueChange={setEmDrip} min={0} max={1} step={0.01} />
                  <CustomSlider label="Heat" value={emHeat} onValueChange={setEmHeat} min={0} max={1} step={0.01} />
                  <CustomSlider label="Warp" value={emWarp} onValueChange={setEmWarp} min={0} max={1} step={0.01} />
                  <CustomSlider label="Saturation" value={emSaturation} onValueChange={setEmSaturation} min={0} max={1} step={0.01} />
                  <CustomSlider label="Shadow" value={emShadow} onValueChange={setEmShadow} min={0} max={1} step={0.01} />
                  <CustomSlider label="Sheen" value={emSheen} onValueChange={setEmSheen} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={emIntensity} onValueChange={setEmIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'topoWire' && (
                <>
                  <CustomSlider label="Contours" value={twContours} onValueChange={setTwContours} min={0} max={1} step={0.01} />
                  <CustomSlider label="Slope" value={twSlope} onValueChange={setTwSlope} min={0} max={1} step={0.01} />
                  <CustomSlider label="Hue drift" value={twHueDrift} onValueChange={setTwHueDrift} min={0} max={1} step={0.01} />
                  <CustomSlider label="Emboss" value={twEmboss} onValueChange={setTwEmboss} min={0} max={1} step={0.01} />
                  <CustomSlider label="Noise" value={twNoise} onValueChange={setTwNoise} min={0} max={1} step={0.01} />
                  <CustomSlider label="Spacing" value={twSpacing} onValueChange={setTwSpacing} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={twIntensity} onValueChange={setTwIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'quantumTiles' && (
                <>
                  <CustomSlider label="Cell size" value={qtCell} onValueChange={setQtCell} min={0} max={1} step={0.01} />
                  <CustomSlider label="Phase" value={qtPhase} onValueChange={setQtPhase} min={0} max={1} step={0.01} />
                  <CustomSlider label="Scatter" value={qtScatter} onValueChange={setQtScatter} min={0} max={1} step={0.01} />
                  <CustomSlider label="Channel split" value={qtSplit} onValueChange={setQtSplit} min={0} max={1} step={0.01} />
                  <CustomSlider label="Poster bits" value={qtBits} onValueChange={setQtBits} min={2} max={8} step={1} />
                  <CustomSlider label="Warp" value={qtWarp} onValueChange={setQtWarp} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={qtIntensity} onValueChange={setQtIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'velvetNoir' && (
                <>
                  <CustomSlider label="Depth" value={vnDepth} onValueChange={setVnDepth} min={0} max={1} step={0.01} />
                  <CustomSlider label="Grain" value={vnGrain} onValueChange={setVnGrain} min={0} max={1} step={0.01} />
                  <CustomSlider label="Tint hue" value={vnTintHue} onValueChange={setVnTintHue} min={0} max={360} step={1} />
                  <CustomSlider label="Vignette" value={vnVignette} onValueChange={setVnVignette} min={0} max={1} step={0.01} />
                  <CustomSlider label="Lift" value={vnLift} onValueChange={setVnLift} min={0} max={1} step={0.01} />
                  <CustomSlider label="Softness" value={vnSoft} onValueChange={setVnSoft} min={0} max={1} step={0.01} />
                  <CustomSlider label="Intensity" value={vnIntensity} onValueChange={setVnIntensity} min={0} max={1} step={0.01} />
                </>
              )}
              {colorType === 'duotone' && (
                <div className="rounded-squircle-md p-[10px] space-y-[8px]" style={{ border: '1px solid var(--surface-border-strong)', backgroundColor: 'var(--panel-subtle-bg)' }}>
                  <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                    Duotone Colors
                  </Label>
                  <div className="grid grid-cols-2 gap-[8px]">
                    <label className="flex items-center gap-[6px]">
                      <input
                        type="color"
                        value={duotoneShadowColor}
                        onChange={(event) => setDuotoneShadowColor(normalizeHexColor(event.target.value, DUOTONE_DEFAULT_SHADOW))}
                        className="h-[30px] w-[30px] rounded-squircle-sm border border-white/20 bg-transparent p-0"
                        aria-label="Duotone shadow color"
                      />
                      <Input
                        type="text"
                        value={duotoneShadowColor.toUpperCase()}
                        onChange={(event) => setDuotoneShadowColor(normalizeHexColor(event.target.value, duotoneShadowColor))}
                        className="h-[30px] text-[12px] bg-white/10 border-white/20 text-white px-[8px]"
                        style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
                        aria-label="Duotone shadow hex color"
                      />
                    </label>
                    <label className="flex items-center gap-[6px]">
                      <input
                        type="color"
                        value={duotoneHighlightColor}
                        onChange={(event) => setDuotoneHighlightColor(normalizeHexColor(event.target.value, DUOTONE_DEFAULT_HIGHLIGHT))}
                        className="h-[30px] w-[30px] rounded-squircle-sm border border-white/20 bg-transparent p-0"
                        aria-label="Duotone highlight color"
                      />
                      <Input
                        type="text"
                        value={duotoneHighlightColor.toUpperCase()}
                        onChange={(event) => setDuotoneHighlightColor(normalizeHexColor(event.target.value, duotoneHighlightColor))}
                        className="h-[30px] text-[12px] bg-white/10 border-white/20 text-white px-[8px]"
                        style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
                        aria-label="Duotone highlight hex color"
                      />
                    </label>
                  </div>
                </div>
              )}
              {colorType === 'filmLut' && (
                <div className="rounded-squircle-md p-[10px] space-y-[8px]" style={{ border: '1px solid var(--surface-border-strong)', backgroundColor: 'var(--panel-subtle-bg)' }}>
                  <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                    LUT Presets
                  </Label>
                  <div className="grid grid-cols-3 gap-[6px]">
                    {FILM_LUT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.description}
                        onClick={() => setFilmLutPreset(preset.id)}
                        className="px-[8px] py-[8px] rounded-squircle-sm transition-all text-center"
                        style={{
                          backgroundColor: filmLutPreset === preset.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                          border: filmLutPreset === preset.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          color: filmLutPreset === preset.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT,
                          fontSize: '12px',
                          lineHeight: '14px',
                        fontFeatureSettings: FONT_FEATURES,
                      }}
                    >
                      {preset.label}
                    </button>
                    ))}
                  </div>
                  <input
                    ref={filmLutInputRef}
                    type="file"
                    accept=".cube,text/plain"
                    className="hidden"
                    onChange={handleFilmLutFileChange}
                  />
                  <div className="flex items-center gap-[6px]">
                    <button
                      type="button"
                      onClick={() => filmLutInputRef.current?.click()}
                      className="flex-1 px-[8px] py-[7px] rounded-squircle-sm transition-all"
                      style={{
                        backgroundColor: 'var(--panel-hover-strong-bg)',
                        border: '1px solid var(--surface-border-strong)',
                        color: COLORS.text,
                        fontFamily: FONT,
                        fontSize: '12px',
                        fontFeatureSettings: FONT_FEATURES,
                      }}
                    >
                      Upload .cube LUT
                    </button>
                    {filmLutUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilmLutUpload(null);
                          if (filmLutPreset === 'custom') setFilmLutPreset('kodak2383');
                        }}
                        className="px-[8px] py-[7px] rounded-squircle-sm transition-all"
                        style={{
                          backgroundColor: 'var(--panel-hover-strong-bg)',
                          border: '1px solid var(--surface-border-strong)',
                          color: COLORS.textMuted,
                          fontFamily: FONT,
                          fontSize: '12px',
                          fontFeatureSettings: FONT_FEATURES,
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {filmLutUpload && (
                    <button
                      type="button"
                      onClick={() => setFilmLutPreset('custom')}
                      className="w-full text-left px-[8px] py-[6px] rounded-squircle-sm transition-all"
                      style={{
                        backgroundColor: filmLutPreset === 'custom' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'var(--panel-soft-bg)',
                        border: filmLutPreset === 'custom' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid var(--surface-border-strong)',
                        color: filmLutPreset === 'custom' ? COLORS.accent : COLORS.textMuted,
                        fontFamily: FONT,
                        fontSize: '12px',
                        fontFeatureSettings: FONT_FEATURES,
                      }}
                    >
                      Custom: {filmLutUpload.name} ({filmLutUpload.size}^3)
                    </button>
                  )}
                  {filmLutUpload && (
                    <div className="space-y-[6px]">
                      <Label style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
                        Input Transform
                      </Label>
                      <div className="grid grid-cols-3 gap-[6px]">
                        {([
                          { id: 'srgb', label: 'sRGB' },
                          { id: 'linear', label: 'Linear' },
                          { id: 'log', label: 'Log-like' },
                        ] as const).map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setFilmLutInputTransform(option.id)}
                            className="px-[8px] py-[7px] rounded-squircle-sm transition-all text-center"
                            style={{
                              backgroundColor: filmLutInputTransform === option.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'var(--panel-soft-bg)',
                              border: filmLutInputTransform === option.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid var(--surface-border-strong)',
                              color: filmLutInputTransform === option.id ? COLORS.accent : COLORS.textMuted,
                              fontFamily: FONT,
                              fontSize: '12px',
                              fontFeatureSettings: FONT_FEATURES,
                            }}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {isAdvancedColorType && (
                <>
                  {activeAdvancedControls.map((control, index) => renderAdvancedSlider(control, index))}
                </>
              )}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          {/* Presets */}
          <div className="rounded-squircle-xl p-[14px]" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.07)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between py-[4px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Presets</span>
                  <span className="px-[6px] py-[1px] rounded-squircle-sm" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)', color: COLORS.accent, fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                    {presets.length}
                  </span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] pt-[8px]">
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <Input 
                      type="text" 
                      value={presetName} 
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Preset name..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') savePreset();
                        if (e.key === 'Escape') {
                          setShowPresetInput(false);
                          setPresetName('');
                        }
                      }}
                      autoFocus
                      className="flex-1 h-[32px] text-[13px] bg-white/10 border-white/20 text-white px-[8px] "
                      style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
                    />
                    <button onClick={savePreset}
                      className="px-[8px] py-[6px] rounded-squircle-sm transition-all "
                      style={{ 
                        transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.2)', 
                        border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)',
                        color: COLORS.accent,
                        fontFamily: FONT,
                        fontSize: '13px',
                        fontFeatureSettings: FONT_FEATURES
                      }}>
                      Save
                    </button>
                    <button onClick={() => {
                      setShowPresetInput(false);
                      setPresetName('');
                    }}
                      className="px-[8px] py-[6px] rounded-squircle-sm transition-all "
                      style={{ 
                        transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        backgroundColor: 'var(--panel-hover-strong-bg)', 
                        border: '1px solid var(--surface-border-strong)',
                        color: COLORS.text,
                        fontFamily: FONT,
                        fontSize: '13px',
                        fontFeatureSettings: FONT_FEATURES
                      }}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setShowPresetInput(true)}
                    className="w-full px-[8px] py-[7px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px] "
                    style={{ 
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                      backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', 
                      border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)',
                      color: COLORS.accent,
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES
                    }}>
                    <Save className="w-[12px] h-[12px]" />
                    Save Current as Preset
                  </button>
                )}

                <div className="grid grid-cols-2 gap-[4px]">
                  <button
                    type="button"
                    onClick={shareCurrentPresetLink}
                    className="px-[8px] py-[7px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
                    style={{
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                      backgroundColor: 'var(--panel-hover-strong-bg)',
                      border: '1px solid var(--surface-border-strong)',
                      color: COLORS.text,
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES
                    }}
                  >
                    <Copy className="w-[11px] h-[11px]" />
                    Share Link
                  </button>
                  <button
                    type="button"
                    onClick={downloadCurrentPreset}
                    className="px-[8px] py-[7px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
                    style={{
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                      backgroundColor: 'var(--panel-hover-strong-bg)',
                      border: '1px solid var(--surface-border-strong)',
                      color: COLORS.text,
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES
                    }}
                  >
                    <Download className="w-[11px] h-[11px]" />
                    Download
                  </button>
                </div>
                
                {presets.length > 0 ? (
                  <div className="space-y-[6px] max-h-[180px] overflow-y-auto pr-[4px]">
                    {presets.map(preset => (
                      <div key={preset.id} className="flex items-center gap-[4px]">
                        <button onClick={() => loadPreset(preset)}
                          className="flex-1 px-[8px] py-[7px] rounded-squircle-md transition-all text-left "
                          style={{ 
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                            backgroundColor: 'var(--panel-hover-strong-bg)', 
                            border: '1px solid var(--surface-border-strong)',
                            color: COLORS.text,
                            fontFamily: FONT,
                            fontSize: '13px',
                            fontFeatureSettings: FONT_FEATURES
                          }}>
                          <FolderOpen className="w-[10px] h-[10px] inline mr-[6px]" />
                          {preset.name}
                        </button>
                        <button type="button" aria-label={`Delete preset ${preset.name}`} onClick={() => deletePreset(preset.id)}
                          className="px-[6px] py-[7px] rounded-squircle-md transition-all "
                          style={{ 
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                            backgroundColor: 'var(--panel-hover-strong-bg)', 
                            border: '1px solid var(--surface-border-strong)',
                            color: COLORS.textMuted
                          }}>
                          <Trash2 className="w-[10px] h-[10px]" aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-[8px] py-[7px] rounded-squircle-md"
                    style={{ 
                      backgroundColor: 'var(--panel-soft-bg)',
                      border: '1px dashed var(--surface-border-soft)',
                      color: COLORS.textMuted,
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES
                    }}>
                    No presets yet. Save your current settings here.
                  </div>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>

        </div>
      </motion.div>

      {!panelOpen && (
        <motion.button
          type="button"
          aria-label="Show settings panel"
          title="Show settings panel"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg transition-all z-20"
          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: COLORS.bg }}
        >
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}

      {uploadedImage && (
        <motion.div
          initial={{ opacity: 0, y: 10, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            duration: 0.44,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute left-1/2 bottom-[14px] -translate-x-1/2 rounded-squircle-lg z-20 backdrop-blur-[20px]"
          style={{
            padding: '10px 12px',
            backgroundColor: 'var(--surface-elevated-bg)',
            backdropFilter: 'blur(26px) saturate(165%)',
            WebkitBackdropFilter: 'blur(26px) saturate(165%)',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: 'var(--shadow-floating)',
          }}
        >
          <RasterExamplesTray activeSrc={uploadedImage} onSelect={loadExampleImage} />
        </motion.div>
      )}

      {/* Export Panel - Always visible, below settings panel */}
          {uploadedImage && (
        <motion.div 
          initial={{ x: panelOpen ? 0 : 380, opacity: 0, y: 10, scale: 0.95 }}
          animate={{ x: panelOpen ? 0 : 380, opacity: 1, y: 0, scale: 1 }}
          transition={{ 
            duration: 0.5,
            ease: [0.34, 1.2, 0.64, 1],
            opacity: { duration: 0.4, ease: [0.34, 1.2, 0.64, 1] },
            scale: { duration: 0.5, ease: [0.34, 1.2, 0.64, 1] },
            y: { duration: 0.5, ease: [0.34, 1.2, 0.64, 1] }
          }}
          data-tool-panel="bottom"
        className="absolute right-[14px] bottom-[14px] w-[350px] rounded-squircle-lg shadow-xl overflow-hidden z-20 backdrop-blur-[20px]"
              style={{ 
            backgroundColor: 'var(--surface-elevated-bg)', 
            backdropFilter: 'blur(26px) saturate(165%)',
            WebkitBackdropFilter: 'blur(26px) saturate(165%)',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: 'var(--shadow-floating)'
          }}
        >
          <div className="p-[10px] flex items-center gap-[6px]">
            {/* Export Button - Left */}
            {originalImageRef.current && imageDisplaySize ? (
              <Tooltip delayDuration={180}>
                <TooltipTrigger asChild>
                  <button
                    onClick={exportImage}
                    className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
                    style={{ 
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                      backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', 
                      border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
                      color: COLORS.accent,
                      fontFamily: FONT,
                      fontSize: '16px',
                      fontFeatureSettings: FONT_FEATURES,
                      cursor: 'pointer',
                      height: '28px'
                    }}
                  >
                    <Download className="w-[14px] h-[14px]" />
                    {taskStatus?.mode === 'export' ? `Export ${Math.max(1, Math.round(taskStatus.progress))}%` : 'Export'}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={8} className="max-w-none">
                  <RasterResolutionNotice
                    sourceWidth={originalImageRef.current.width}
                    sourceHeight={originalImageRef.current.height}
                    fitWidth={imageDisplaySize.width}
                    fitHeight={imageDisplaySize.height}
                    variant="tooltip"
                  />
                </TooltipContent>
              </Tooltip>
            ) : (
              <button
                onClick={exportImage}
                className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
                style={{ 
                  transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                  backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', 
                  border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
                  color: COLORS.accent,
                  fontFamily: FONT,
                  fontSize: '16px',
                  fontFeatureSettings: FONT_FEATURES,
                  cursor: 'pointer',
                  height: '28px'
                }}
              >
                <Download className="w-[14px] h-[14px]" />
                {taskStatus?.mode === 'export' ? `Export ${Math.max(1, Math.round(taskStatus.progress))}%` : 'Export'}
              </button>
            )}
            {/* Format Selector - Right */}
            <div className="flex gap-[2px]">
              {(['jpg', 'png', 'webp'] as const).map((format) => (
                <button
                  key={format}
                  onClick={() => setExportFormat(format)}
                  className="px-[12px] py-[6px] rounded-squircle-md transition-all uppercase flex items-center justify-center"
                  style={{
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    backgroundColor: exportFormat === format ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                    border: exportFormat === format ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                    color: exportFormat === format ? COLORS.accent : COLORS.text,
                    fontFamily: FONT,
                    fontSize: '16px',
                    fontFeatureSettings: FONT_FEATURES,
                    cursor: 'pointer',
                    height: '28px'
                  }}
                >
                  {format}
                </button>
              ))}
            </div>
        </div>
      </motion.div>
      )}
    </div>
  );
}
