import { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { Input } from './ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { X, Download, PanelRightClose, PanelRightOpen, Expand, ChevronDown, ChevronLeft, ChevronRight, Play, Pause, Save, FolderOpen, Trash2, Maximize2, Smartphone, RectangleVertical, Monitor, Copy } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { SiteColorPicker } from './ui/site-color-picker';
import { CalligraphAnimatedBounds } from './CalligraphAnimatedBounds';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { useStoredPresets } from '../lib/preset-storage';
import { getNovaEffectEntrySource, NOVA_EFFECT_ENTRY_SOURCE_COUNT } from '../shaders/nova/effectEntries';
import novaVertexShaderSource from '../shaders/nova/nova.vertex.glsl?raw';
import novaFragmentShaderSource from '../shaders/nova/nova.fragment.glsl?raw';
import { useTimedExportProgress } from '../lib/use-timed-export-progress';
import { getThemeDefaultStageBg, normalizeThemeColorLiteral } from '../lib/ui-theme';
import { getInteractiveCanvasDpr } from '../lib/render-profile';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface NovaToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'flow' | 'nova' | 'thread' | 'form') => void;
  onTogglePreviewOnly?: () => void;
}

type NovaType =
  | 'neonflow'
  | 'plasma'
  | 'gradient'
  | 'chladni'
  | 'caustic'
  | 'reactor'
  | 'inversion'
  | 'ramp'
  | 'haloring'
  | 'xorfield'
  | 'sunveil'
  | 'polaris'
  | 'flarecore'
  | 'interference'
  | 'facet'
  | 'ripple'
  | 'trifold'
  | 'petalgrid'
  | 'cellmarch'
  | 'polarloom'
  | 'skylume'
  | 'spectra'
  | 'boxray'
  | 'vertex'
  | 'helix'
  | 'orbital'
  | 'monopolar'
  | 'fragments'
  | 'arcloop'
  | 'pulsebleed'
  | 'swirlstack'
  | 'waveblend'
  | 'bleedfield'
  | 'gyroid'
  | 'fluxion'
  | 'relief'
  | 'lattice'
  | 'wavefield'
  | 'diamondscope'
  | 'strata'
  | 'harmonic'
  | 'intersect';
type CanvasFormat = 'full' | '9:16' | '4:5' | '16:9';
type WebmQualityPreset = 'draft' | 'balanced' | 'master';
type NovaRenderBackend = 'webgl' | 'error';
const FORMAT_RATIOS: Record<Exclude<CanvasFormat, 'full'>, number> = { '9:16': 9 / 16, '4:5': 4 / 5, '16:9': 16 / 9 };
const FORMAT_ICONS: { id: CanvasFormat; label: string; icon: LucideIcon }[] = [
  { id: 'full', label: 'Full', icon: Maximize2 },
  { id: '9:16', label: '9×16', icon: Smartphone },
  { id: '4:5', label: '4×5', icon: RectangleVertical },
  { id: '16:9', label: '16×9', icon: Monitor },
];
const WEBM_QUALITY_OPTIONS: Array<{ id: WebmQualityPreset; label: string; bitrateMult: number }> = [
  { id: 'draft', label: 'Draft', bitrateMult: 0.75 },
  { id: 'balanced', label: 'Balanced', bitrateMult: 1 },
  { id: 'master', label: 'Master', bitrateMult: 1.25 },
];

const TAU = Math.PI * 2;
const MAX_PREVIEW_DPR = 2;
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function fract(v: number): number {
  return v - Math.floor(v);
}

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fract(x);
  const fy = fract(y);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function fbm2(x: number, y: number, octaves = 4, lacunarity = 2, gain = 0.5): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let totalAmplitude = 0;

  for (let i = 0; i < octaves; i++) {
    value += amplitude * noise2(x * frequency, y * frequency);
    totalAmplitude += amplitude;
    frequency *= lacunarity;
    amplitude *= gain;
  }

  return totalAmplitude > 0 ? value / totalAmplitude : 0;
}

function curlNoise2(x: number, y: number, t: number): [number, number] {
  const e = 0.003;
  const fx1 = fbm2(x + e + t * 0.07, y - t * 0.05, 3, 2.1, 0.52);
  const fx0 = fbm2(x - e + t * 0.07, y - t * 0.05, 3, 2.1, 0.52);
  const fy1 = fbm2(x + t * 0.07, y + e - t * 0.05, 3, 2.1, 0.52);
  const fy0 = fbm2(x + t * 0.07, y - e - t * 0.05, 3, 2.1, 0.52);
  const dFdx = (fx1 - fx0) / (2 * e);
  const dFdy = (fy1 - fy0) / (2 * e);
  return [dFdy, -dFdx];
}

function hexToHue(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return Math.round(h * 360);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function paletteCos(
  t: number,
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
): [number, number, number] {
  return [
    a[0] + b[0] * Math.cos(TAU * (c[0] * t + d[0])),
    a[1] + b[1] * Math.cos(TAU * (c[1] * t + d[1])),
    a[2] + b[2] * Math.cos(TAU * (c[2] * t + d[2])),
  ];
}

function band(x: number, center: number, width: number): number {
  const a = smoothstep(center - width, center, x);
  const b = smoothstep(center, center + width, x);
  return a - b;
}

function sdfXor(a: number, b: number): number {
  return Math.max(Math.min(a, b), -Math.max(a, b));
}

function getPreviewDpr(): number {
  return getInteractiveCanvasDpr(MAX_PREVIEW_DPR);
}

function hexToRgb01(hex: string): [number, number, number] {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return [0, 0, 0];
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

function novaEffectIndex(type: NovaType): number {
  switch (type) {
    case 'neonflow': return 0;
    case 'plasma': return 1;
    case 'gradient': return 2;
    case 'chladni': return 3;
    case 'caustic': return 4;
    case 'reactor': return 5;
    case 'inversion': return 6;
    case 'ramp': return 7;
    case 'haloring': return 8;
    case 'xorfield': return 9;
    case 'sunveil': return 10;
    case 'polaris': return 11;
    case 'flarecore': return 12;
    case 'interference': return 13;
    case 'facet': return 14;
    case 'ripple': return 15;
    case 'trifold': return 16;
    case 'petalgrid': return 17;
    case 'cellmarch': return 18;
    case 'polarloom': return 19;
    case 'skylume': return 20;
    case 'spectra': return 21;
    case 'boxray': return 22;
    case 'vertex': return 23;
    case 'helix': return 24;
    case 'orbital': return 25;
    case 'monopolar': return 26;
    case 'fragments': return 27;
    case 'arcloop': return 28;
    case 'pulsebleed': return 29;
    case 'swirlstack': return 30;
    case 'waveblend': return 31;
    case 'bleedfield': return 32;
    case 'gyroid': return 33;
    case 'fluxion': return 34;
    case 'relief': return 35;
    case 'lattice': return 36;
    case 'wavefield': return 37;
    case 'diamondscope': return 38;
    case 'strata': return 39;
    case 'harmonic': return 40;
    case 'intersect': return 41;
    default: return 0;
  }
}

interface NovaWebGLState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vertexBuffer: WebGLBuffer;
  uniforms: Record<string, WebGLUniformLocation | null>;
  posLoc: number;
  effectType: NovaType;
}



const COLORS = {
  bg: 'var(--panel-shell-strong-bg)',
  accent: 'var(--color-accent)',
  text: 'var(--color-text-strong)',
  textMuted: 'var(--color-text-muted)',
  border: 'var(--surface-border-strong)',
};
const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";

const novaTypes: { id: NovaType; label: string }[] = [
  { id: 'neonflow', label: 'Neonflow' },
  { id: 'plasma', label: 'Plasma' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'chladni', label: 'Chladni' },
  { id: 'caustic', label: 'Caustic' },
  { id: 'reactor', label: 'Reactor' },
  { id: 'inversion', label: 'Inversion' },
  { id: 'ramp', label: 'Ramps' },
  { id: 'haloring', label: 'Haloring' },
  { id: 'xorfield', label: 'Xorfield' },
  { id: 'sunveil', label: 'Sunveil' },
  { id: 'polaris', label: 'Polaris' },
  { id: 'flarecore', label: 'Flarecore' },
  { id: 'interference', label: 'Interference' },
  { id: 'facet', label: 'Facet' },
  { id: 'ripple', label: 'Ripple' },
  { id: 'trifold', label: 'Trifold' },
  { id: 'petalgrid', label: 'Petalgrid' },
  { id: 'cellmarch', label: 'Cellmarch' },
  { id: 'polarloom', label: 'Polarloom' },
  { id: 'skylume', label: 'Skylume' },
  { id: 'spectra', label: 'Spectra' },
  { id: 'boxray', label: 'Boxray' },
  { id: 'vertex', label: 'Vertex' },
  { id: 'helix', label: 'Helix' },
  { id: 'orbital', label: 'Orbital' },
  { id: 'monopolar', label: 'Monopolar' },
  { id: 'fragments', label: 'Fragments' },
  { id: 'arcloop', label: 'Arcloop' },
  { id: 'pulsebleed', label: 'Pulsebleed' },
  { id: 'swirlstack', label: 'Swirlstack' },
  { id: 'waveblend', label: 'Waveblend' },
  { id: 'bleedfield', label: 'Bleedfield' },
  { id: 'gyroid', label: 'Gyroid' },
  { id: 'fluxion', label: 'Fluxion' },
  { id: 'relief', label: 'Relief' },
  { id: 'lattice', label: 'Lattice' },
  { id: 'wavefield', label: 'Wavefield' },
  { id: 'diamondscope', label: 'Diamondscope' },
  { id: 'strata', label: 'Strata' },
  { id: 'harmonic', label: 'Harmonic' },
  { id: 'intersect', label: 'Intersect' },
];

const HIDDEN_NOVA_TYPES = new Set<NovaType>([
  'haloring',
  'sunveil',
  'polaris',
  'facet',
  'cellmarch',
  'boxray',
  'vertex',
  'orbital',
  'monopolar',
  'bleedfield',
  'fluxion',
  'relief',
  'lattice',
  'fragments',
  'trifold',
]);

const visibleNovaTypes = novaTypes.filter(({ id }) => !HIDDEN_NOVA_TYPES.has(id));

const NOVA_EFFECT_DESCRIPTIONS: Partial<Record<NovaType, string>> = {
  neonflow: 'Curved neon ribbons with layered glow',
  plasma: 'Banded plasma field with animated bias',
  gradient: 'Soft gradient ramp with procedural motion',
  chladni: 'Nodal interference inspired by Chladni patterns',
  caustic: 'Refractive caustic light mesh',
  reactor: 'Core energy bloom with orbital turbulence',
  inversion: 'Folded signed-field inversion textures',
  haloring: 'Concentric halo sweep and ring modulation',
  xorfield: 'XOR-like contour interference map',
  sunveil: 'Atmospheric sky veil with aurora tones',
  interference: 'Interference bands with grain response',
  spectra: 'Angular spectral bands and spin',
  fragments: 'Raymarched fractured turbulence field',
  arcloop: 'Arc sweep loops with anti-aliased rings',
  pulsebleed: 'Layered pulsing bleed structures',
  swirlstack: 'Stacked translucent swirl layers',
  waveblend: 'Wavefield blend of multiple oscillators',
  bleedfield: 'Volumetric bleed cloud accumulation',
  gyroid: 'Gyroid signed distance field shading',
  fluxion: 'Flowing fbm flux with rim-lit response',
  relief: 'Relief-like embossed noise field',
  lattice: 'Warped lattice pattern with jitter',
  wavefield: 'Woven noise wavefield with phase drift',
  diamondscope: 'Kaleido diamond lattice with spectral bands',
  strata: 'Layered vertical stripe deformation field',
  harmonic: 'Psychedelic harmonic seascape blend',
  intersect: 'Moving chromatic intersections with soft blend',
};

const getNovaEffectDescription = (id: NovaType) => NOVA_EFFECT_DESCRIPTIONS[id];

export type EasingPreset = 'linear' | 'easeInOut' | 'bounce' | 'elastic' | 'anticipate' | 'quart';
export function applyEasing(phase: number, preset: EasingPreset): number {
  const t = Math.max(0, Math.min(1, phase));
  switch (preset) {
    case 'linear':
      return t;
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'bounce': {
      const s = 1.70158;
      const t2 = t * 2;
      return t2 < 1
        ? 0.5 * t2 * t2 * ((s + 1) * t2 - s)
        : 0.5 * ((t2 - 2) * (t2 - 2) * ((s + 1) * (t2 - 2) + s) + 2);
    }
    case 'elastic': {
      if (t === 0) return 0;
      if (t === 1) return 1;
      const period = 0.25;
      const amp = 1;
      const s = (period / (2 * Math.PI)) * Math.asin(1 / Math.max(amp, 0.001));
      return amp * Math.pow(2, -10 * t) * Math.sin(((t - s) * (2 * Math.PI)) / period) + 1;
    }
    case 'anticipate': {
      const s = 1.70158;
      return t * t * ((s + 1) * t - s);
    }
    case 'quart':
      return 1 - (1 - t) * (1 - t) * (1 - t) * (1 - t);
    default:
      return t;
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

function CustomSlider({
  value,
  onValueChange,
  min,
  max,
  step = 0.01,
  label,
}: {
  value: number;
  onValueChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const sliderRef = useRef<HTMLDivElement>(null);
  const percentage = ((value - min) / (max - min)) * 100;

  const updateValue = useCallback(
    (clientX: number) => {
      if (!sliderRef.current) return;
      const rect = sliderRef.current.getBoundingClientRect();
      const pct = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
      const raw = min + (pct / 100) * (max - min);
      const snapped = Math.round(raw / step) * step;
      onValueChange(clamp(snapped, min, max));
    },
    [min, max, step, onValueChange],
  );

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => updateValue(e.clientX);
    const onUp = () => setIsDragging(false);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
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
          transition: 'background-color 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)',
        }}
        onMouseDown={(e) => {
          setIsDragging(true);
          updateValue(e.clientX);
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
            transition: 'width 0.55s cubic-bezier(0.34, 1.2, 0.64, 1)',
          }}
        >
          <span
            style={{
              fontFamily: FONT,
              color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)',
              fontSize: '15px',
              fontFeatureSettings: FONT_FEATURES,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            {label}
          </span>
          <div
            className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
            style={{
              backgroundColor: isDragging
                ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 1)'
                : 'var(--color-text-faint)',
              opacity: isDragging ? 1 : 0.22,
              transition: 'opacity 0.2s ease-out, background-color 0.2s ease-out',
            }}
          />
        </div>
      </div>
    </div>
  );
}

type NovaEffectSlider = {
  id: string;
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
};

type PixelShader = (u: number, v: number, aspect: number, t: number) => [number, number, number, number];

const NOVA_GL_UNIFORMS = [
  'u_resolution', 'u_time', 'u_effect', 'u_speed', 'u_primary', 'u_bg', 'u_hueShift', 'u_radius', 'u_thickness',
  'u_density', 'u_detail', 'u_layers', 'u_contrast', 'u_opacity', 'u_grain', 'u_quality', 'u_flowWarp', 'u_flowGlow', 'u_flowSteps',
  'u_flowSpread', 'u_plasmaFreq', 'u_plasmaPulse', 'u_plasmaSwirl', 'u_plasmaBias', 'u_gradBalance', 'u_gradWarp',
  'u_gradRotation', 'u_gradGrain', 'u_chladniModeA', 'u_chladniModeB', 'u_chladniMix', 'u_chladniSharp', 'u_causticScale',
  'u_causticWarp', 'u_causticChroma', 'u_causticBright', 'u_reactorZoom', 'u_reactorWarp', 'u_reactorEnergy',
  'u_reactorExposure', 'u_inversionFold', 'u_inversionSteps', 'u_inversionTurb', 'u_inversionFlare', 'u_rampCount',
  'u_rampAdvection', 'u_rampSharp', 'u_rampRazor', 'u_haloSamples', 'u_haloRadius', 'u_haloRows', 'u_haloPhase',
  'u_xorPulse', 'u_xorFold', 'u_xorOrbit', 'u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun', 'u_polarFlow',
  'u_polarCore', 'u_polarTwist',
  'u_rippleFreq', 'u_rippleFalloff', 'u_rippleChroma', 'u_ripplePhase',
  'u_trifoldIter', 'u_trifoldDrift', 'u_trifoldFold', 'u_trifoldThreshold',
  'u_petalScale', 'u_petalShape', 'u_petalDrift', 'u_petalGlow',
  'u_cellmarchIter', 'u_cellmarchZoom', 'u_cellmarchFlow', 'u_cellmarchTint',
  'u_spectraBands', 'u_spectraShift', 'u_spectraSpin', 'u_spectraGlow',
  'u_boxrayTiles', 'u_boxrayBevel', 'u_boxrayShine', 'u_boxraySpin',
  'u_vertexAmount', 'u_vertexSize', 'u_vertexJitter', 'u_vertexIntensity',
  'u_helixSpiral', 'u_helixWidth', 'u_helixMotion', 'u_helixGlow',
  'u_orbitalBands', 'u_orbitalWarp', 'u_orbitalBlend', 'u_orbitalGlow',
  'u_monopolarNoise', 'u_monopolarEdge', 'u_monopolarGlow', 'u_monopolarMix',
] as const;

const NOVA_EFFECT_COUNT = 42;
const NOVA_EFFECT_QUALITY_CAP: Record<NovaType, number> = {
  neonflow: 0.98,
  plasma: 0.96,
  gradient: 1,
  chladni: 1,
  caustic: 0.94,
  reactor: 0.9,
  inversion: 0.9,
  ramp: 1,
  haloring: 0.9,
  xorfield: 0.82,
  sunveil: 0.82,
  polaris: 0.82,
  flarecore: 0.82,
  interference: 0.88,
  facet: 0.78,
  ripple: 1,
  trifold: 0.9,
  petalgrid: 0.96,
  cellmarch: 0.8,
  polarloom: 0.96,
  skylume: 0.88,
  spectra: 0.94,
  boxray: 0.96,
  vertex: 0.9,
  helix: 0.82,
  orbital: 0.82,
  monopolar: 0.92,
  fragments: 0.8,
  arcloop: 0.96,
  pulsebleed: 0.88,
  swirlstack: 0.82,
  waveblend: 0.96,
  bleedfield: 0.72,
  gyroid: 0.88,
  fluxion: 0.84,
  relief: 0.9,
  lattice: 0.96,
  wavefield: 0.94,
  diamondscope: 0.9,
  strata: 0.98,
  harmonic: 0.9,
  intersect: 0.92,
};

const NOVA_EFFECT_SCALE_FLOOR: Record<NovaType, number> = {
  neonflow: 0.78,
  plasma: 0.78,
  gradient: 0.84,
  chladni: 0.86,
  caustic: 0.8,
  reactor: 0.66,
  inversion: 0.72,
  ramp: 0.84,
  haloring: 0.72,
  xorfield: 0.62,
  sunveil: 0.62,
  polaris: 0.62,
  flarecore: 0.62,
  interference: 0.72,
  facet: 0.58,
  ripple: 0.9,
  trifold: 0.7,
  petalgrid: 0.82,
  cellmarch: 0.6,
  polarloom: 0.8,
  skylume: 0.74,
  spectra: 0.82,
  boxray: 0.84,
  vertex: 0.72,
  helix: 0.62,
  orbital: 0.62,
  monopolar: 0.74,
  fragments: 0.58,
  arcloop: 0.82,
  pulsebleed: 0.7,
  swirlstack: 0.62,
  waveblend: 0.82,
  bleedfield: 0.54,
  gyroid: 0.74,
  fluxion: 0.7,
  relief: 0.78,
  lattice: 0.9,
  wavefield: 0.82,
  diamondscope: 0.74,
  strata: 0.9,
  harmonic: 0.78,
  intersect: 0.82,
};

function getNovaEffectQualityCap(type: NovaType): number {
  return NOVA_EFFECT_QUALITY_CAP[type] ?? 1;
}

function getNovaEffectScaleFloor(type: NovaType): number {
  return NOVA_EFFECT_SCALE_FLOOR[type] ?? 0.72;
}

const logNovaDev = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.warn(...args);
};

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(shader);
    logNovaDev('Nova shader compile failed:', msg);
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createNovaWebGLState(width: number, height: number, effectType: NovaType): NovaWebGLState | null {
  const offscreen = document.createElement('canvas');
  offscreen.width = Math.max(1, width);
  offscreen.height = Math.max(1, height);
  const gl = offscreen.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

  const hasDerivatives = Boolean(gl.getExtension('OES_standard_derivatives'));
  const effectEntrySource = getNovaEffectEntrySource(effectType);
  if (!effectEntrySource) {
    logNovaDev(
      `Missing Nova effect shader entry for "${effectType}". Found ${NOVA_EFFECT_ENTRY_SOURCE_COUNT} effect entries.`,
    );
    return null;
  }

  const derivativePrelude = hasDerivatives
    ? '#extension GL_OES_standard_derivatives : enable\n#define NOVA_HAS_DERIVATIVES 1\n'
    : '#define NOVA_HAS_DERIVATIVES 0\n';
  const fragmentSource = `${derivativePrelude}${effectEntrySource}\n${novaFragmentShaderSource}`;
  const vs = compileShader(gl, gl.VERTEX_SHADER, novaVertexShaderSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    logNovaDev('Nova shader link failed:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  const vertexBuffer = gl.createBuffer();
  if (!vertexBuffer) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const posLoc = gl.getAttribLocation(program, 'a_pos');
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  NOVA_GL_UNIFORMS.forEach((name) => {
    uniforms[name] = gl.getUniformLocation(program, name);
  });

  gl.useProgram(program);
  gl.viewport(0, 0, offscreen.width, offscreen.height);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);

  return { canvas: offscreen, gl, program, vertexBuffer, uniforms, posLoc, effectType };
}

function destroyNovaWebGLState(state: NovaWebGLState | null) {
  if (!state) return;
  const { gl, program, vertexBuffer } = state;
  gl.deleteBuffer(vertexBuffer);
  gl.deleteProgram(program);
}

export function NovaTool({ onClose, onSwitchTool, onTogglePreviewOnly }: NovaToolProps) {
  const [novaType, setNovaType] = useState<NovaType>('neonflow');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);
  const isAnimationVisible = useAnimationVisibility(containerRef);
  const timeRef = useRef<number>(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'webm'>('png');
  const [webmQualityPreset, setWebmQualityPreset] = useState<WebmQualityPreset>('balanced');
  const [webmBitrateMbps, setWebmBitrateMbps] = useState(8);
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');
  const [exportingVideo, setExportingVideo] = useState(false);
  const exportProgress = useTimedExportProgress(5000);

  const [speed, setSpeed] = useState(0.8);
  const [radius, setRadius] = useState(0.42);
  const [thickness, setThickness] = useState(1.8);
  const [density, setDensity] = useState(24);
  const [detail, setDetail] = useState(3);
  const [layers, setLayers] = useState(4);
  const [contrast, setContrast] = useState(1.05);
  const [primaryColor, setPrimaryColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const bgColorRef = useRef(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const [hueShift, setHueShift] = useState(35);
  const [opacity, setOpacity] = useState(0.9);
  const [grain, setGrain] = useState(0.04);

  const [flowWarp, setFlowWarp] = useState(0.9);
  const [flowGlow, setFlowGlow] = useState(0.65);
  const [flowSteps, setFlowSteps] = useState(1.1);
  const [flowSpread, setFlowSpread] = useState(0.85);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const syncThemeBg = () => {
      const previousDefault = themeDefaultBgRef.current;
      const nextDefault = getThemeDefaultStageBg();
      themeDefaultBgRef.current = nextDefault;
      setBgColor((current) => {
        if (normalizeThemeColorLiteral(current) === normalizeThemeColorLiteral(previousDefault)) {
          bgColorRef.current = nextDefault;
          return nextDefault;
        }
        return current;
      });
    };
    const observer = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => mutation.attributeName === 'data-ui-theme')) syncThemeBg();
    });
    syncThemeBg();
    observer.observe(root, { attributes: true, attributeFilter: ['data-ui-theme'] });
    return () => observer.disconnect();
  }, []);

  const [plasmaFreq, setPlasmaFreq] = useState(1.2);
  const [plasmaPulse, setPlasmaPulse] = useState(1);
  const [plasmaSwirl, setPlasmaSwirl] = useState(0.55);
  const [plasmaBias, setPlasmaBias] = useState(0.15);

  const [gradBalance, setGradBalance] = useState(0.15);
  const [gradWarp, setGradWarp] = useState(1);
  const [gradRotation, setGradRotation] = useState(0.75);
  const [gradGrain, setGradGrain] = useState(0);

  const [chladniModeA, setChladniModeA] = useState(6);
  const [chladniModeB, setChladniModeB] = useState(4);
  const [chladniMix, setChladniMix] = useState(0.55);
  const [chladniSharp, setChladniSharp] = useState(0.65);

  const [causticScale, setCausticScale] = useState(2.4);
  const [causticWarp, setCausticWarp] = useState(0.8);
  const [causticChroma, setCausticChroma] = useState(0.45);
  const [causticBright, setCausticBright] = useState(0.95);

  const [reactorZoom, setReactorZoom] = useState(1);
  const [reactorWarp, setReactorWarp] = useState(0.6);
  const [reactorEnergy, setReactorEnergy] = useState(1.1);
  const [reactorExposure, setReactorExposure] = useState(1.2);

  const [inversionFold, setInversionFold] = useState(1.1);
  const [inversionSteps, setInversionSteps] = useState(1);
  const [inversionTurb, setInversionTurb] = useState(0.8);
  const [inversionFlare, setInversionFlare] = useState(0.9);

  const [rampCount, setRampCount] = useState(4);
  const [rampAdvection, setRampAdvection] = useState(0.9);
  const [rampSharp, setRampSharp] = useState(0.65);
  const [rampRazor, setRampRazor] = useState(0.75);

  const [haloSamples, setHaloSamples] = useState(0.6);
  const [haloRadius, setHaloRadius] = useState(0.55);
  const [haloRows, setHaloRows] = useState(0.5);
  const [haloPhase, setHaloPhase] = useState(0.7);

  const [xorPulse, setXorPulse] = useState(0.85);
  const [xorFold, setXorFold] = useState(0.65);
  const [xorOrbit, setXorOrbit] = useState(0.72);

  const [sunveilAurora, setSunveilAurora] = useState(0.9);
  const [sunveilStars, setSunveilStars] = useState(0.75);
  const [sunveilSun, setSunveilSun] = useState(0.95);

  const [polarFlow, setPolarFlow] = useState(0.72);
  const [polarCore, setPolarCore] = useState(0.88);
  const [polarTwist, setPolarTwist] = useState(0.62);

  const [rippleFreq, setRippleFreq] = useState(1);
  const [rippleFalloff, setRippleFalloff] = useState(1);
  const [rippleChroma, setRippleChroma] = useState(0.6);
  const [ripplePhase, setRipplePhase] = useState(1);

  const [trifoldIter, setTrifoldIter] = useState(1);
  const [trifoldDrift, setTrifoldDrift] = useState(1);
  const [trifoldFold, setTrifoldFold] = useState(1);
  const [trifoldThreshold, setTrifoldThreshold] = useState(1);

  const [petalScale, setPetalScale] = useState(1);
  const [petalShape, setPetalShape] = useState(1);
  const [petalDrift, setPetalDrift] = useState(1);
  const [petalGlow, setPetalGlow] = useState(1);

  const [cellmarchIter, setCellmarchIter] = useState(1);
  const [cellmarchZoom, setCellmarchZoom] = useState(1);
  const [cellmarchFlow, setCellmarchFlow] = useState(1);
  const [cellmarchTint, setCellmarchTint] = useState(0.5);

  const [spectraBands, setSpectraBands] = useState(1);
  const [spectraShift, setSpectraShift] = useState(1);
  const [spectraSpin, setSpectraSpin] = useState(1);
  const [spectraGlow, setSpectraGlow] = useState(1);

  const [boxrayTiles, setBoxrayTiles] = useState(1);
  const [boxrayBevel, setBoxrayBevel] = useState(1);
  const [boxrayShine, setBoxrayShine] = useState(1);
  const [boxraySpin, setBoxraySpin] = useState(1);

  const [vertexAmount, setVertexAmount] = useState(1);
  const [vertexSize, setVertexSize] = useState(1);
  const [vertexJitter, setVertexJitter] = useState(1);
  const [vertexIntensity, setVertexIntensity] = useState(1);

  const [helixSpiral, setHelixSpiral] = useState(1);
  const [helixWidth, setHelixWidth] = useState(1);
  const [helixMotion, setHelixMotion] = useState(1);
  const [helixGlow, setHelixGlow] = useState(1);

  const [orbitalBands, setOrbitalBands] = useState(1);
  const [orbitalWarp, setOrbitalWarp] = useState(1);
  const [orbitalBlend, setOrbitalBlend] = useState(0.5);
  const [orbitalGlow, setOrbitalGlow] = useState(1);

  const [monopolarNoise, setMonopolarNoise] = useState(1);
  const [monopolarEdge, setMonopolarEdge] = useState(1);
  const [monopolarGlow, setMonopolarGlow] = useState(1);
  const [monopolarMix, setMonopolarMix] = useState(0.5);

  const [fragmentsScale, setFragmentsScale] = useState(0.9);
  const [fragmentsGlow, setFragmentsGlow] = useState(0.65);
  const [fragmentsDensity, setFragmentsDensity] = useState(24);
  const [fragmentsFolds, setFragmentsFolds] = useState(4);
  const [fragmentsDetail, setFragmentsDetail] = useState(3);

  const [arcloopCount, setArcloopCount] = useState(1);
  const [arcloopPhase, setArcloopPhase] = useState(1);
  const [arcloopChroma, setArcloopChroma] = useState(0.6);
  const [arcloopDensity, setArcloopDensity] = useState(24);
  const [arcloopDetail, setArcloopDetail] = useState(3);

  const [pulsebleedPulse, setPulsebleedPulse] = useState(0.9);
  const [pulsebleedField, setPulsebleedField] = useState(0.75);
  const [pulsebleedGlow, setPulsebleedGlow] = useState(0.95);
  const [pulsebleedSpread, setPulsebleedSpread] = useState(0.9);
  const [pulsebleedCount, setPulsebleedCount] = useState(4);

  const [swirlstackWarp, setSwirlstackWarp] = useState(0.9);
  const [swirlstackGlow, setSwirlstackGlow] = useState(0.65);
  const [swirlstackDensity, setSwirlstackDensity] = useState(24);
  const [swirlstackLayers, setSwirlstackLayers] = useState(4);
  const [swirlstackDetail, setSwirlstackDetail] = useState(3);

  const [waveblendFreq, setWaveblendFreq] = useState(1.2);
  const [waveblendPulse, setWaveblendPulse] = useState(1);
  const [waveblendSwirl, setWaveblendSwirl] = useState(0.55);
  const [waveblendBias, setWaveblendBias] = useState(0.15);
  const [waveblendDensity, setWaveblendDensity] = useState(24);

  const [bleedfieldBands, setBleedfieldBands] = useState(1);
  const [bleedfieldWarp, setBleedfieldWarp] = useState(1);
  const [bleedfieldBlend, setBleedfieldBlend] = useState(0.5);
  const [bleedfieldGlow, setBleedfieldGlow] = useState(1);
  const [bleedfieldDetail, setBleedfieldDetail] = useState(3);

  const [gyroidScale, setGyroidScale] = useState(0.9);
  const [gyroidPhase, setGyroidPhase] = useState(0.65);
  const [gyroidFrequency, setGyroidFrequency] = useState(24);
  const [gyroidTint, setGyroidTint] = useState(35);

  const [fluxionScale, setFluxionScale] = useState(1.2);
  const [fluxionOffset, setFluxionOffset] = useState(0.15);
  const [fluxionRange, setFluxionRange] = useState(3);
  const [fluxionRim, setFluxionRim] = useState(1.8);

  const [reliefScale, setReliefScale] = useState(4);
  const [reliefRadius, setReliefRadius] = useState(0.42);
  const [reliefTint, setReliefTint] = useState(35);

  const [latticeScale, setLatticeScale] = useState(0.42);
  const [latticeDensity, setLatticeDensity] = useState(24);
  const [latticeTint, setLatticeTint] = useState(35);

  const [flarecorePulse, setFlarecorePulse] = useState(0.85);
  const [flarecoreFold, setFlarecoreFold] = useState(0.65);
  const [flarecoreOrbit, setFlarecoreOrbit] = useState(0.72);
  const [flarecoreLayers, setFlarecoreLayers] = useState(4);

  const [interferencePhase, setInterferencePhase] = useState(0.9);
  const [interferenceGrain, setInterferenceGrain] = useState(0.75);
  const [interferenceCenter, setInterferenceCenter] = useState(0.95);

  const [facetFlow, setFacetFlow] = useState(0.72);
  const [facetCore, setFacetCore] = useState(0.88);
  const [facetTwist, setFacetTwist] = useState(0.62);

  const [polarloomFlow, setPolarloomFlow] = useState(0.72);
  const [polarloomCore, setPolarloomCore] = useState(0.88);
  const [polarloomTwist, setPolarloomTwist] = useState(0.62);

  const [skylumeAurora, setSkylumeAurora] = useState(0.9);
  const [skylumeStars, setSkylumeStars] = useState(0.75);
  const [skylumeSun, setSkylumeSun] = useState(0.95);

  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presets, setPresets] = useStoredPresets<Record<string, unknown>>('novaPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);
  const perfPenaltyRef = useRef(0);
  const renderScaleRef = useRef(1);
  const isPlayingRef = useRef(isPlaying);
  const webglStateRef = useRef<NovaWebGLState | null>(null);
  const webglRetryAfterRef = useRef(0);
  const webglFailureCountRef = useRef(0);
  const renderBackendRef = useRef<NovaRenderBackend>('webgl');
  const [renderBackend, setRenderBackend] = useState<NovaRenderBackend>('webgl');
  const [webglError, setWebglError] = useState('');
  const runtimeWarnRef = useRef<Record<string, number>>({});
  const shaderAuditRef = useRef<{ key: string; done: boolean }>({ key: '', done: false });
  const uniformAuditWarnedRef = useRef<Record<string, true>>({});

  const passCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const passImageRef = useRef<ImageData | null>(null);

  useEffect(() => {
    bgColorRef.current = bgColor;
  }, [bgColor]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (HIDDEN_NOVA_TYPES.has(novaType)) {
      setNovaType('neonflow');
    }
  }, [novaType]);

  useEffect(() => {
    return () => {
      destroyNovaWebGLState(webglStateRef.current);
      webglStateRef.current = null;
    };
  }, []);

  useEffect(() => {
    // When switching pattern, allow immediate WebGL re-attempt.
    webglRetryAfterRef.current = 0;
    webglFailureCountRef.current = 0;
    setWebglError('');
  }, [novaType]);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = {
      name: presetName.trim(),
      type: novaType,
      easingPreset,
      speed,
      radius,
      thickness,
      density,
      detail,
      layers,
      contrast,
      primaryColor,
      bgColor,
      hueShift,
      opacity,
      grain,
      flowWarp,
      flowGlow,
      flowSteps,
      flowSpread,
      plasmaFreq,
      plasmaPulse,
      plasmaSwirl,
      plasmaBias,
      gradBalance,
      gradWarp,
      gradRotation,
      gradGrain,
      chladniModeA,
      chladniModeB,
      chladniMix,
      chladniSharp,
      causticScale,
      causticWarp,
      causticChroma,
      causticBright,
      reactorZoom,
      reactorWarp,
      reactorEnergy,
      reactorExposure,
      inversionFold,
      inversionSteps,
      inversionTurb,
      inversionFlare,
      rampCount,
      rampAdvection,
      rampSharp,
      rampRazor,
      haloSamples,
      haloRadius,
      haloRows,
      haloPhase,
      xorPulse,
      xorFold,
      xorOrbit,
      sunveilAurora,
      sunveilStars,
      sunveilSun,
      polarFlow,
      polarCore,
      polarTwist,
      rippleFreq,
      rippleFalloff,
      rippleChroma,
      ripplePhase,
      trifoldIter,
      trifoldDrift,
      trifoldFold,
      trifoldThreshold,
      petalScale,
      petalShape,
      petalDrift,
      petalGlow,
      cellmarchIter,
      cellmarchZoom,
      cellmarchFlow,
      cellmarchTint,
      spectraBands,
      spectraShift,
      spectraSpin,
      spectraGlow,
      boxrayTiles,
      boxrayBevel,
      boxrayShine,
      boxraySpin,
      vertexAmount,
      vertexSize,
      vertexJitter,
      vertexIntensity,
      helixSpiral,
      helixWidth,
      helixMotion,
      helixGlow,
      orbitalBands,
      orbitalWarp,
      orbitalBlend,
      orbitalGlow,
      monopolarNoise,
      monopolarEdge,
      monopolarGlow,
      monopolarMix,
      fragmentsScale,
      fragmentsGlow,
      fragmentsDensity,
      fragmentsFolds,
      fragmentsDetail,
      arcloopCount,
      arcloopPhase,
      arcloopChroma,
      arcloopDensity,
      arcloopDetail,
      pulsebleedPulse,
      pulsebleedField,
      pulsebleedGlow,
      pulsebleedSpread,
      pulsebleedCount,
      swirlstackWarp,
      swirlstackGlow,
      swirlstackDensity,
      swirlstackLayers,
      swirlstackDetail,
      waveblendFreq,
      waveblendPulse,
      waveblendSwirl,
      waveblendBias,
      waveblendDensity,
      bleedfieldBands,
      bleedfieldWarp,
      bleedfieldBlend,
      bleedfieldGlow,
      bleedfieldDetail,
      gyroidScale,
      gyroidPhase,
      gyroidFrequency,
      gyroidTint,
      fluxionScale,
      fluxionOffset,
      fluxionRange,
      fluxionRim,
      reliefScale,
      reliefRadius,
      reliefTint,
      latticeScale,
      latticeDensity,
      latticeTint,
      flarecorePulse,
      flarecoreFold,
      flarecoreOrbit,
      flarecoreLayers,
      interferencePhase,
      interferenceGrain,
      interferenceCenter,
      facetFlow,
      facetCore,
      facetTwist,
      polarloomFlow,
      polarloomCore,
      polarloomTwist,
      skylumeAurora,
      skylumeStars,
      skylumeSun,
    };
    setPresets([...presets, p]);
    setPresetName('');
    setShowPresetInput(false);
  };

  const loadPreset = (p: Record<string, unknown>) => {
    if (p.type) setNovaType(p.type);
    if (p.easingPreset) setEasingPreset(p.easingPreset);
    if (p.speed !== undefined) setSpeed(p.speed);
    if (p.radius !== undefined) setRadius(p.radius);
    if (p.thickness !== undefined) setThickness(p.thickness);
    if (p.density !== undefined) setDensity(p.density);
    if (p.detail !== undefined) setDetail(p.detail);
    if (p.layers !== undefined) setLayers(p.layers);
    if (p.contrast !== undefined) setContrast(p.contrast);
    if (p.primaryColor !== undefined) setPrimaryColor(p.primaryColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.hueShift !== undefined) setHueShift(p.hueShift);
    if (p.opacity !== undefined) setOpacity(p.opacity);
    if (p.grain !== undefined) setGrain(p.grain);

    if (p.flowWarp !== undefined) setFlowWarp(p.flowWarp);
    if (p.flowGlow !== undefined) setFlowGlow(p.flowGlow);
    if (p.flowSteps !== undefined) setFlowSteps(p.flowSteps);
    if (p.flowSpread !== undefined) setFlowSpread(p.flowSpread);

    if (p.plasmaFreq !== undefined) setPlasmaFreq(p.plasmaFreq);
    if (p.plasmaPulse !== undefined) setPlasmaPulse(p.plasmaPulse);
    if (p.plasmaSwirl !== undefined) setPlasmaSwirl(p.plasmaSwirl);
    if (p.plasmaBias !== undefined) setPlasmaBias(p.plasmaBias);

    if (p.gradBalance !== undefined) setGradBalance(p.gradBalance);
    if (p.gradWarp !== undefined) setGradWarp(p.gradWarp);
    if (p.gradRotation !== undefined) setGradRotation(p.gradRotation);
    if (p.gradGrain !== undefined) setGradGrain(p.gradGrain);

    if (p.chladniModeA !== undefined) setChladniModeA(p.chladniModeA);
    if (p.chladniModeB !== undefined) setChladniModeB(p.chladniModeB);
    if (p.chladniMix !== undefined) setChladniMix(p.chladniMix);
    if (p.chladniSharp !== undefined) setChladniSharp(p.chladniSharp);

    if (p.causticScale !== undefined) setCausticScale(p.causticScale);
    if (p.causticWarp !== undefined) setCausticWarp(p.causticWarp);
    if (p.causticChroma !== undefined) setCausticChroma(p.causticChroma);
    if (p.causticBright !== undefined) setCausticBright(p.causticBright);

    if (p.reactorZoom !== undefined) setReactorZoom(p.reactorZoom);
    if (p.reactorWarp !== undefined) setReactorWarp(p.reactorWarp);
    if (p.reactorEnergy !== undefined) setReactorEnergy(p.reactorEnergy);
    if (p.reactorExposure !== undefined) setReactorExposure(p.reactorExposure);

    if (p.inversionFold !== undefined) setInversionFold(p.inversionFold);
    if (p.inversionSteps !== undefined) setInversionSteps(p.inversionSteps);
    if (p.inversionTurb !== undefined) setInversionTurb(p.inversionTurb);
    if (p.inversionFlare !== undefined) setInversionFlare(p.inversionFlare);

    if (p.rampCount !== undefined) setRampCount(p.rampCount);
    if (p.rampAdvection !== undefined) setRampAdvection(p.rampAdvection);
    if (p.rampSharp !== undefined) setRampSharp(p.rampSharp);
    if (p.rampRazor !== undefined) setRampRazor(p.rampRazor);

    if (p.haloSamples !== undefined) setHaloSamples(p.haloSamples);
    if (p.haloRadius !== undefined) setHaloRadius(p.haloRadius);
    if (p.haloRows !== undefined) setHaloRows(p.haloRows);
    if (p.haloPhase !== undefined) setHaloPhase(p.haloPhase);

    if (p.xorPulse !== undefined) setXorPulse(p.xorPulse);
    if (p.xorFold !== undefined) setXorFold(p.xorFold);
    if (p.xorOrbit !== undefined) setXorOrbit(p.xorOrbit);

    if (p.sunveilAurora !== undefined) setSunveilAurora(p.sunveilAurora);
    if (p.sunveilStars !== undefined) setSunveilStars(p.sunveilStars);
    if (p.sunveilSun !== undefined) setSunveilSun(p.sunveilSun);

    if (p.polarFlow !== undefined) setPolarFlow(p.polarFlow);
    if (p.polarCore !== undefined) setPolarCore(p.polarCore);
    if (p.polarTwist !== undefined) setPolarTwist(p.polarTwist);

    if (p.rippleFreq !== undefined) setRippleFreq(p.rippleFreq);
    if (p.rippleFalloff !== undefined) setRippleFalloff(p.rippleFalloff);
    if (p.rippleChroma !== undefined) setRippleChroma(p.rippleChroma);
    if (p.ripplePhase !== undefined) setRipplePhase(p.ripplePhase);

    if (p.trifoldIter !== undefined) setTrifoldIter(p.trifoldIter);
    if (p.trifoldDrift !== undefined) setTrifoldDrift(p.trifoldDrift);
    if (p.trifoldFold !== undefined) setTrifoldFold(p.trifoldFold);
    if (p.trifoldThreshold !== undefined) setTrifoldThreshold(p.trifoldThreshold);

    if (p.petalScale !== undefined) setPetalScale(p.petalScale);
    if (p.petalShape !== undefined) setPetalShape(p.petalShape);
    if (p.petalDrift !== undefined) setPetalDrift(p.petalDrift);
    if (p.petalGlow !== undefined) setPetalGlow(p.petalGlow);

    if (p.cellmarchIter !== undefined) setCellmarchIter(p.cellmarchIter);
    if (p.cellmarchZoom !== undefined) setCellmarchZoom(p.cellmarchZoom);
    if (p.cellmarchFlow !== undefined) setCellmarchFlow(p.cellmarchFlow);
    if (p.cellmarchTint !== undefined) setCellmarchTint(p.cellmarchTint);

    if (p.spectraBands !== undefined) setSpectraBands(p.spectraBands);
    if (p.spectraShift !== undefined) setSpectraShift(p.spectraShift);
    if (p.spectraSpin !== undefined) setSpectraSpin(p.spectraSpin);
    if (p.spectraGlow !== undefined) setSpectraGlow(p.spectraGlow);

    if (p.boxrayTiles !== undefined) setBoxrayTiles(p.boxrayTiles);
    if (p.boxrayBevel !== undefined) setBoxrayBevel(p.boxrayBevel);
    if (p.boxrayShine !== undefined) setBoxrayShine(p.boxrayShine);
    if (p.boxraySpin !== undefined) setBoxraySpin(p.boxraySpin);

    if (p.vertexAmount !== undefined) setVertexAmount(p.vertexAmount);
    if (p.vertexSize !== undefined) setVertexSize(p.vertexSize);
    if (p.vertexJitter !== undefined) setVertexJitter(p.vertexJitter);
    if (p.vertexIntensity !== undefined) setVertexIntensity(p.vertexIntensity);

    if (p.helixSpiral !== undefined) setHelixSpiral(p.helixSpiral);
    if (p.helixWidth !== undefined) setHelixWidth(p.helixWidth);
    if (p.helixMotion !== undefined) setHelixMotion(p.helixMotion);
    if (p.helixGlow !== undefined) setHelixGlow(p.helixGlow);

    if (p.orbitalBands !== undefined) setOrbitalBands(p.orbitalBands);
    if (p.orbitalWarp !== undefined) setOrbitalWarp(p.orbitalWarp);
    if (p.orbitalBlend !== undefined) setOrbitalBlend(p.orbitalBlend);
    if (p.orbitalGlow !== undefined) setOrbitalGlow(p.orbitalGlow);

    if (p.monopolarNoise !== undefined) setMonopolarNoise(p.monopolarNoise);
    if (p.monopolarEdge !== undefined) setMonopolarEdge(p.monopolarEdge);
    if (p.monopolarGlow !== undefined) setMonopolarGlow(p.monopolarGlow);
    if (p.monopolarMix !== undefined) setMonopolarMix(p.monopolarMix);

    if (p.fragmentsScale !== undefined) setFragmentsScale(p.fragmentsScale);
    if (p.fragmentsGlow !== undefined) setFragmentsGlow(p.fragmentsGlow);
    if (p.fragmentsDensity !== undefined) setFragmentsDensity(p.fragmentsDensity);
    if (p.fragmentsFolds !== undefined) setFragmentsFolds(p.fragmentsFolds);
    if (p.fragmentsDetail !== undefined) setFragmentsDetail(p.fragmentsDetail);

    if (p.arcloopCount !== undefined) setArcloopCount(p.arcloopCount);
    if (p.arcloopPhase !== undefined) setArcloopPhase(p.arcloopPhase);
    if (p.arcloopChroma !== undefined) setArcloopChroma(p.arcloopChroma);
    if (p.arcloopDensity !== undefined) setArcloopDensity(p.arcloopDensity);
    if (p.arcloopDetail !== undefined) setArcloopDetail(p.arcloopDetail);

    if (p.pulsebleedPulse !== undefined) setPulsebleedPulse(p.pulsebleedPulse);
    if (p.pulsebleedField !== undefined) setPulsebleedField(p.pulsebleedField);
    if (p.pulsebleedGlow !== undefined) setPulsebleedGlow(p.pulsebleedGlow);
    if (p.pulsebleedSpread !== undefined) setPulsebleedSpread(p.pulsebleedSpread);
    if (p.pulsebleedCount !== undefined) setPulsebleedCount(p.pulsebleedCount);

    if (p.swirlstackWarp !== undefined) setSwirlstackWarp(p.swirlstackWarp);
    if (p.swirlstackGlow !== undefined) setSwirlstackGlow(p.swirlstackGlow);
    if (p.swirlstackDensity !== undefined) setSwirlstackDensity(p.swirlstackDensity);
    if (p.swirlstackLayers !== undefined) setSwirlstackLayers(p.swirlstackLayers);
    if (p.swirlstackDetail !== undefined) setSwirlstackDetail(p.swirlstackDetail);

    if (p.waveblendFreq !== undefined) setWaveblendFreq(p.waveblendFreq);
    if (p.waveblendPulse !== undefined) setWaveblendPulse(p.waveblendPulse);
    if (p.waveblendSwirl !== undefined) setWaveblendSwirl(p.waveblendSwirl);
    if (p.waveblendBias !== undefined) setWaveblendBias(p.waveblendBias);
    if (p.waveblendDensity !== undefined) setWaveblendDensity(p.waveblendDensity);

    if (p.bleedfieldBands !== undefined) setBleedfieldBands(p.bleedfieldBands);
    if (p.bleedfieldWarp !== undefined) setBleedfieldWarp(p.bleedfieldWarp);
    if (p.bleedfieldBlend !== undefined) setBleedfieldBlend(p.bleedfieldBlend);
    if (p.bleedfieldGlow !== undefined) setBleedfieldGlow(p.bleedfieldGlow);
    if (p.bleedfieldDetail !== undefined) setBleedfieldDetail(p.bleedfieldDetail);

    if (p.gyroidScale !== undefined) setGyroidScale(p.gyroidScale);
    if (p.gyroidPhase !== undefined) setGyroidPhase(p.gyroidPhase);
    if (p.gyroidFrequency !== undefined) setGyroidFrequency(p.gyroidFrequency);
    if (p.gyroidTint !== undefined) setGyroidTint(p.gyroidTint);

    if (p.fluxionScale !== undefined) setFluxionScale(p.fluxionScale);
    if (p.fluxionOffset !== undefined) setFluxionOffset(p.fluxionOffset);
    if (p.fluxionRange !== undefined) setFluxionRange(p.fluxionRange);
    if (p.fluxionRim !== undefined) setFluxionRim(p.fluxionRim);

    if (p.reliefScale !== undefined) setReliefScale(p.reliefScale);
    if (p.reliefRadius !== undefined) setReliefRadius(p.reliefRadius);
    if (p.reliefTint !== undefined) setReliefTint(p.reliefTint);

    if (p.latticeScale !== undefined) setLatticeScale(p.latticeScale);
    if (p.latticeDensity !== undefined) setLatticeDensity(p.latticeDensity);
    if (p.latticeTint !== undefined) setLatticeTint(p.latticeTint);

    if (p.flarecorePulse !== undefined) setFlarecorePulse(p.flarecorePulse);
    if (p.flarecoreFold !== undefined) setFlarecoreFold(p.flarecoreFold);
    if (p.flarecoreOrbit !== undefined) setFlarecoreOrbit(p.flarecoreOrbit);
    if (p.flarecoreLayers !== undefined) setFlarecoreLayers(p.flarecoreLayers);

    if (p.interferencePhase !== undefined) setInterferencePhase(p.interferencePhase);
    if (p.interferenceGrain !== undefined) setInterferenceGrain(p.interferenceGrain);
    if (p.interferenceCenter !== undefined) setInterferenceCenter(p.interferenceCenter);

    if (p.facetFlow !== undefined) setFacetFlow(p.facetFlow);
    if (p.facetCore !== undefined) setFacetCore(p.facetCore);
    if (p.facetTwist !== undefined) setFacetTwist(p.facetTwist);

    if (p.polarloomFlow !== undefined) setPolarloomFlow(p.polarloomFlow);
    if (p.polarloomCore !== undefined) setPolarloomCore(p.polarloomCore);
    if (p.polarloomTwist !== undefined) setPolarloomTwist(p.polarloomTwist);

    if (p.skylumeAurora !== undefined) setSkylumeAurora(p.skylumeAurora);
    if (p.skylumeStars !== undefined) setSkylumeStars(p.skylumeStars);
    if (p.skylumeSun !== undefined) setSkylumeSun(p.skylumeSun);
  };

  const deletePreset = (idx: number) => {
    setPresets(presets.filter((_: Record<string, unknown>, i: number) => i !== idx));
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = getPreviewDpr();
      let w = rect.width;
      let h = rect.height;
      if (canvasFormat !== 'full') {
        const aspect = FORMAT_RATIOS[canvasFormat];
        if (rect.width / rect.height > aspect) {
          h = rect.height;
          w = h * aspect;
        } else {
          w = rect.width;
          h = w / aspect;
        }
      }
      w = Math.max(10, w);
      h = Math.max(10, h);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const glState = webglStateRef.current;
      if (glState) {
        glState.canvas.width = Math.max(1, Math.round(w * dpr));
        glState.canvas.height = Math.max(1, Math.round(h * dpr));
        glState.gl.viewport(0, 0, glState.canvas.width, glState.canvas.height);
      }
      setCanvasDims({ w: Math.round(w * dpr), h: Math.round(h * dpr) });
    };

    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [canvasFormat]);

  const updateRenderBackend = useCallback((next: NovaRenderBackend) => {
    if (renderBackendRef.current !== next) {
      renderBackendRef.current = next;
      setRenderBackend(next);
    }
  }, []);

  const warnRuntime = useCallback((key: string, ...args: unknown[]) => {
    if (!import.meta.env.DEV) return;
    const now = performance.now();
    const last = runtimeWarnRef.current[key] ?? 0;
    if (now - last < 1200) return;
    runtimeWarnRef.current[key] = now;
    console.warn(...args);
  }, []);

  const effectUniformAuditMap: Record<NovaType, readonly string[]> = {
    neonflow: ['u_flowWarp', 'u_flowGlow', 'u_flowSteps', 'u_flowSpread'],
    plasma: ['u_plasmaFreq', 'u_plasmaPulse', 'u_plasmaSwirl', 'u_plasmaBias'],
    gradient: ['u_gradBalance', 'u_gradWarp', 'u_gradRotation', 'u_gradGrain'],
    chladni: ['u_chladniModeA', 'u_chladniModeB', 'u_chladniMix', 'u_chladniSharp'],
    caustic: ['u_causticScale', 'u_causticWarp', 'u_causticChroma', 'u_causticBright'],
    reactor: ['u_reactorZoom', 'u_reactorWarp', 'u_reactorEnergy', 'u_reactorExposure'],
    inversion: ['u_inversionFold', 'u_inversionSteps', 'u_inversionTurb', 'u_inversionFlare'],
    ramp: ['u_rampCount', 'u_rampAdvection', 'u_rampSharp', 'u_rampRazor'],
    haloring: ['u_haloSamples', 'u_haloRadius', 'u_haloRows', 'u_haloPhase'],
    xorfield: ['u_xorPulse', 'u_xorFold', 'u_xorOrbit'],
    sunveil: ['u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun'],
    polaris: ['u_polarFlow', 'u_polarCore', 'u_polarTwist'],
    flarecore: ['u_xorPulse', 'u_xorFold', 'u_xorOrbit'],
    interference: ['u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun'],
    facet: ['u_polarFlow', 'u_polarCore', 'u_polarTwist'],
    ripple: ['u_rippleFreq', 'u_rippleFalloff', 'u_rippleChroma', 'u_ripplePhase'],
    trifold: ['u_trifoldIter', 'u_trifoldDrift', 'u_trifoldFold', 'u_trifoldThreshold'],
    petalgrid: ['u_petalScale', 'u_petalShape', 'u_petalDrift', 'u_petalGlow'],
    cellmarch: ['u_cellmarchIter', 'u_cellmarchZoom', 'u_cellmarchFlow', 'u_cellmarchTint'],
    polarloom: ['u_polarFlow', 'u_polarCore', 'u_polarTwist'],
    skylume: ['u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun'],
    spectra: ['u_spectraBands', 'u_spectraShift', 'u_spectraSpin', 'u_spectraGlow'],
    boxray: ['u_boxrayTiles', 'u_boxrayBevel', 'u_boxrayShine', 'u_boxraySpin'],
    vertex: ['u_vertexAmount', 'u_vertexSize', 'u_vertexJitter', 'u_vertexIntensity'],
    helix: ['u_helixSpiral', 'u_helixWidth', 'u_helixMotion', 'u_helixGlow'],
    orbital: ['u_orbitalBands', 'u_orbitalWarp', 'u_orbitalBlend', 'u_orbitalGlow'],
    monopolar: ['u_monopolarNoise', 'u_monopolarEdge', 'u_monopolarGlow', 'u_monopolarMix'],
    fragments: ['u_flowWarp', 'u_flowGlow', 'u_density', 'u_layers', 'u_detail'],
    arcloop: ['u_rippleFreq', 'u_rippleFalloff', 'u_rippleChroma', 'u_ripplePhase'],
    pulsebleed: ['u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun', 'u_layers', 'u_flowWarp'],
    swirlstack: ['u_flowWarp', 'u_flowGlow', 'u_density', 'u_layers', 'u_detail'],
    waveblend: ['u_plasmaFreq', 'u_plasmaPulse', 'u_plasmaSwirl', 'u_plasmaBias', 'u_density'],
    bleedfield: ['u_orbitalBands', 'u_orbitalWarp', 'u_orbitalBlend', 'u_orbitalGlow', 'u_detail'],
    gyroid: ['u_flowWarp', 'u_flowGlow', 'u_density', 'u_hueShift'],
    fluxion: ['u_plasmaFreq', 'u_plasmaBias', 'u_detail', 'u_thickness'],
    relief: ['u_rampCount', 'u_radius', 'u_hueShift'],
    lattice: ['u_density', 'u_radius', 'u_hueShift'],
    wavefield: ['u_flowWarp', 'u_flowSpread', 'u_plasmaPulse', 'u_plasmaBias', 'u_density'],
    diamondscope: ['u_layers', 'u_detail', 'u_polarTwist', 'u_polarCore'],
    strata: ['u_spectraBands', 'u_spectraShift', 'u_spectraSpin', 'u_spectraGlow'],
    harmonic: ['u_sunveilAurora', 'u_sunveilStars', 'u_sunveilSun', 'u_flowWarp'],
    intersect: ['u_orbitalBands', 'u_orbitalWarp', 'u_orbitalBlend', 'u_orbitalGlow'],
  };

  const auditActiveEffectUniforms = useCallback(
    (effect: NovaType, uniforms: Record<string, WebGLUniformLocation | null>) => {
      if (!import.meta.env.DEV) return;
      const required = effectUniformAuditMap[effect] ?? [];
      required.forEach((name) => {
        if (uniforms[name] !== null) return;
        const key = `${effect}:${name}`;
        if (uniformAuditWarnedRef.current[key]) return;
        uniformAuditWarnedRef.current[key] = true;
        warnRuntime('nova-dead-control', `Nova control may be inactive for ${effect}: missing uniform ${name}`);
      });
    },
    [warnRuntime],
  );

  const runWebGLEffectAudit = useCallback(
    (state: NovaWebGLState, effectIndex: number) => {
      if (shaderAuditRef.current.done) return true;

      const { gl, uniforms } = state;
      // Drain stale errors before the audit pass.
      while (gl.getError() !== gl.NO_ERROR) {
        // no-op
      }

      const effectLoc = uniforms.u_effect;
      if (!effectLoc) {
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const glErr = gl.getError();
        if (glErr !== gl.NO_ERROR) {
          warnRuntime('nova-shader-audit', `Nova forced-effect shader audit failed, GL error: ${glErr}`);
          setWebglError('WebGL runtime error in selected effect.');
          updateRenderBackend('error');
          shaderAuditRef.current = { key: '', done: false };
          return false;
        }
        shaderAuditRef.current = { key: `forced:${state.effectType}`, done: true };
        return true;
      }

      for (let i = 0; i < NOVA_EFFECT_COUNT; i++) {
        gl.uniform1f(effectLoc, i);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const glErr = gl.getError();
        if (glErr !== gl.NO_ERROR) {
          warnRuntime('nova-shader-audit', `Nova shader audit failed on effect ${i}, GL error: ${glErr}`);
          setWebglError(`WebGL runtime error on effect ${i}.`);
          updateRenderBackend('error');
          shaderAuditRef.current = { key: '', done: false };
          return false;
        }
      }

      // Restore the active effect after audit.
      gl.uniform1f(effectLoc, effectIndex);
      shaderAuditRef.current = { key: 'ok', done: true };
      return true;
    },
    [updateRenderBackend, warnRuntime],
  );

  const ensureWebGLState = useCallback((pixelW: number, pixelH: number) => {
    const now = performance.now();
    if (now < webglRetryAfterRef.current) return null;
    let state = webglStateRef.current;
    if (state && state.effectType !== novaType) {
      destroyNovaWebGLState(state);
      webglStateRef.current = null;
      state = null;
      shaderAuditRef.current = { key: '', done: false };
    }
    if (!state) {
      state = createNovaWebGLState(pixelW, pixelH, novaType);
      if (!state) {
        const failures = webglFailureCountRef.current + 1;
        webglFailureCountRef.current = failures;
        const backoff = Math.min(1500 * Math.pow(1.8, failures - 1), 20000);
        webglRetryAfterRef.current = now + backoff;
        setWebglError('WebGL shader compile/link failed. Adjust effect settings and retry.');
        updateRenderBackend('error');
        return null;
      }
      webglStateRef.current = state;
      webglFailureCountRef.current = 0;
      shaderAuditRef.current = { key: `effect:${novaType}`, done: false };
    } else if (state.canvas.width !== pixelW || state.canvas.height !== pixelH) {
      state.canvas.width = pixelW;
      state.canvas.height = pixelH;
      state.gl.viewport(0, 0, pixelW, pixelH);
    }
    return state;
  }, [novaType, updateRenderBackend]);

  const renderWebGLFrame = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number, dpr: number, renderScale: number): boolean => {
      const pixelW = Math.max(1, Math.round(cw * dpr * renderScale));
      const pixelH = Math.max(1, Math.round(ch * dpr * renderScale));
      const state = ensureWebGLState(pixelW, pixelH);
      if (!state) return false;

      try {
        const { gl, program, uniforms, posLoc, vertexBuffer } = state;
        const primary = hexToRgb01(primaryColor);
        const bg = hexToRgb01(bgColorRef.current);
        const effectIndex = novaEffectIndex(novaType);
        const effectCap = getNovaEffectQualityCap(novaType);
        const quality = clamp(
          1 - perfPenaltyRef.current * 0.22 - Math.max(0, dpr - 1) * 0.08,
          0.45,
          1,
        ) * effectCap;
        const uniformSlots = {
          hueShift: novaType === 'gyroid'
            ? gyroidTint
            : novaType === 'relief'
              ? reliefTint
              : novaType === 'lattice'
                ? latticeTint
                : hueShift,
          radius: novaType === 'relief'
            ? reliefRadius
            : novaType === 'lattice'
              ? latticeScale
              : radius,
          thickness: novaType === 'fluxion' ? fluxionRim : thickness,
          density: novaType === 'fragments'
            ? fragmentsDensity
            : novaType === 'arcloop'
              ? arcloopDensity
              : novaType === 'swirlstack'
                ? swirlstackDensity
                : novaType === 'waveblend'
                  ? waveblendDensity
                  : novaType === 'lattice'
                    ? latticeDensity
                    : novaType === 'gyroid'
                      ? gyroidFrequency
                      : density,
          detail: novaType === 'fragments'
            ? fragmentsDetail
            : novaType === 'arcloop'
              ? arcloopDetail
              : novaType === 'swirlstack'
                ? swirlstackDetail
                : novaType === 'bleedfield'
                  ? bleedfieldDetail
                  : novaType === 'fluxion'
                    ? fluxionRange
                    : detail,
          layers: novaType === 'fragments'
            ? fragmentsFolds
            : novaType === 'flarecore'
              ? flarecoreLayers
              : novaType === 'pulsebleed'
                ? pulsebleedCount
                : novaType === 'swirlstack'
                  ? swirlstackLayers
                  : layers,
          xorPulse: novaType === 'flarecore' ? flarecorePulse : xorPulse,
          xorFold: novaType === 'flarecore' ? flarecoreFold : xorFold,
          xorOrbit: novaType === 'flarecore' ? flarecoreOrbit : xorOrbit,
          flowWarp: novaType === 'fragments'
            ? fragmentsScale
            : novaType === 'pulsebleed'
              ? pulsebleedSpread
              : novaType === 'swirlstack'
                ? swirlstackWarp
                : novaType === 'gyroid'
                  ? gyroidScale
                  : flowWarp,
          flowGlow: novaType === 'fragments'
            ? fragmentsGlow
            : novaType === 'swirlstack'
              ? swirlstackGlow
              : novaType === 'gyroid'
                ? gyroidPhase
                : flowGlow,
          plasmaFreq: novaType === 'waveblend'
            ? waveblendFreq
            : novaType === 'fluxion'
              ? fluxionScale
              : plasmaFreq,
          plasmaPulse: novaType === 'waveblend' ? waveblendPulse : plasmaPulse,
          plasmaSwirl: novaType === 'waveblend' ? waveblendSwirl : plasmaSwirl,
          plasmaBias: novaType === 'waveblend'
            ? waveblendBias
            : novaType === 'fluxion'
              ? fluxionOffset
              : plasmaBias,
          rampCount: novaType === 'relief' ? reliefScale : rampCount,
          sunveilAurora: novaType === 'pulsebleed'
            ? pulsebleedPulse
            : novaType === 'interference'
              ? interferencePhase
              : novaType === 'skylume'
                ? skylumeAurora
                : sunveilAurora,
          sunveilStars: novaType === 'pulsebleed'
            ? pulsebleedField
            : novaType === 'interference'
              ? interferenceGrain
              : novaType === 'skylume'
                ? skylumeStars
                : sunveilStars,
          sunveilSun: novaType === 'pulsebleed'
            ? pulsebleedGlow
            : novaType === 'interference'
              ? interferenceCenter
              : novaType === 'skylume'
                ? skylumeSun
                : sunveilSun,
          polarFlow: novaType === 'facet'
            ? facetFlow
            : novaType === 'polarloom'
              ? polarloomFlow
              : polarFlow,
          polarCore: novaType === 'facet'
            ? facetCore
            : novaType === 'polarloom'
              ? polarloomCore
              : polarCore,
          polarTwist: novaType === 'facet'
            ? facetTwist
            : novaType === 'polarloom'
              ? polarloomTwist
              : polarTwist,
          rippleFreq: novaType === 'arcloop' ? arcloopCount : rippleFreq,
          ripplePhase: novaType === 'arcloop' ? arcloopPhase : ripplePhase,
          rippleChroma: novaType === 'arcloop' ? arcloopChroma : rippleChroma,
          orbitalBands: novaType === 'bleedfield' ? bleedfieldBands : orbitalBands,
          orbitalWarp: novaType === 'bleedfield' ? bleedfieldWarp : orbitalWarp,
          orbitalBlend: novaType === 'bleedfield' ? bleedfieldBlend : orbitalBlend,
          orbitalGlow: novaType === 'bleedfield' ? bleedfieldGlow : orbitalGlow,
        };
        const set1f = (name: string, v: number) => {
          const loc = uniforms[name];
          if (loc) gl.uniform1f(loc, Number.isFinite(v) ? v : 0);
        };
        const set2f = (name: string, x: number, y: number) => {
          const loc = uniforms[name];
          if (loc) gl.uniform2f(loc, x, y);
        };
        const set3f = (name: string, x: number, y: number, z: number) => {
          const loc = uniforms[name];
          if (loc) gl.uniform3f(loc, x, y, z);
        };

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        if (posLoc >= 0) {
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        }
        gl.viewport(0, 0, pixelW, pixelH);

        set2f('u_resolution', pixelW, pixelH);
        set1f('u_time', t);
        set1f('u_effect', effectIndex);
        set1f('u_speed', speed);
        set3f('u_primary', primary[0], primary[1], primary[2]);
        set3f('u_bg', bg[0], bg[1], bg[2]);
        set1f('u_hueShift', uniformSlots.hueShift);
        set1f('u_radius', uniformSlots.radius);
        set1f('u_thickness', uniformSlots.thickness);
        set1f('u_density', uniformSlots.density);
        set1f('u_detail', uniformSlots.detail);
        set1f('u_layers', uniformSlots.layers);
        set1f('u_contrast', contrast);
        set1f('u_opacity', opacity);
        set1f('u_grain', grain);
        set1f('u_quality', quality);

        set1f('u_flowWarp', uniformSlots.flowWarp);
        set1f('u_flowGlow', uniformSlots.flowGlow);
        set1f('u_flowSteps', flowSteps);
        set1f('u_flowSpread', flowSpread);
        set1f('u_plasmaFreq', uniformSlots.plasmaFreq);
        set1f('u_plasmaPulse', uniformSlots.plasmaPulse);
        set1f('u_plasmaSwirl', uniformSlots.plasmaSwirl);
        set1f('u_plasmaBias', uniformSlots.plasmaBias);
        set1f('u_gradBalance', gradBalance);
        set1f('u_gradWarp', gradWarp);
        set1f('u_gradRotation', gradRotation);
        set1f('u_gradGrain', gradGrain);
        set1f('u_chladniModeA', chladniModeA);
        set1f('u_chladniModeB', chladniModeB);
        set1f('u_chladniMix', chladniMix);
        set1f('u_chladniSharp', chladniSharp);
        set1f('u_causticScale', causticScale);
        set1f('u_causticWarp', causticWarp);
        set1f('u_causticChroma', causticChroma);
        set1f('u_causticBright', causticBright);
        set1f('u_reactorZoom', reactorZoom);
        set1f('u_reactorWarp', reactorWarp);
        set1f('u_reactorEnergy', reactorEnergy);
        set1f('u_reactorExposure', reactorExposure);
        set1f('u_inversionFold', inversionFold);
        set1f('u_inversionSteps', inversionSteps);
        set1f('u_inversionTurb', inversionTurb);
        set1f('u_inversionFlare', inversionFlare);
        set1f('u_rampCount', uniformSlots.rampCount);
        set1f('u_rampAdvection', rampAdvection);
        set1f('u_rampSharp', rampSharp);
        set1f('u_rampRazor', rampRazor);
        set1f('u_haloSamples', haloSamples);
        set1f('u_haloRadius', haloRadius);
        set1f('u_haloRows', haloRows);
        set1f('u_haloPhase', haloPhase);
        set1f('u_xorPulse', uniformSlots.xorPulse);
        set1f('u_xorFold', uniformSlots.xorFold);
        set1f('u_xorOrbit', uniformSlots.xorOrbit);
        set1f('u_sunveilAurora', uniformSlots.sunveilAurora);
        set1f('u_sunveilStars', uniformSlots.sunveilStars);
        set1f('u_sunveilSun', uniformSlots.sunveilSun);
        set1f('u_polarFlow', uniformSlots.polarFlow);
        set1f('u_polarCore', uniformSlots.polarCore);
        set1f('u_polarTwist', uniformSlots.polarTwist);
        set1f('u_rippleFreq', uniformSlots.rippleFreq);
        set1f('u_rippleFalloff', rippleFalloff);
        set1f('u_rippleChroma', uniformSlots.rippleChroma);
        set1f('u_ripplePhase', uniformSlots.ripplePhase);
        set1f('u_trifoldIter', trifoldIter);
        set1f('u_trifoldDrift', trifoldDrift);
        set1f('u_trifoldFold', trifoldFold);
        set1f('u_trifoldThreshold', trifoldThreshold);
        set1f('u_petalScale', petalScale);
        set1f('u_petalShape', petalShape);
        set1f('u_petalDrift', petalDrift);
        set1f('u_petalGlow', petalGlow);
        set1f('u_cellmarchIter', cellmarchIter);
        set1f('u_cellmarchZoom', cellmarchZoom);
        set1f('u_cellmarchFlow', cellmarchFlow);
        set1f('u_cellmarchTint', cellmarchTint);
        set1f('u_spectraBands', spectraBands);
        set1f('u_spectraShift', spectraShift);
        set1f('u_spectraSpin', spectraSpin);
        set1f('u_spectraGlow', spectraGlow);
        set1f('u_boxrayTiles', boxrayTiles);
        set1f('u_boxrayBevel', boxrayBevel);
        set1f('u_boxrayShine', boxrayShine);
        set1f('u_boxraySpin', boxraySpin);
        set1f('u_vertexAmount', vertexAmount);
        set1f('u_vertexSize', vertexSize);
        set1f('u_vertexJitter', vertexJitter);
        set1f('u_vertexIntensity', vertexIntensity);
        set1f('u_helixSpiral', helixSpiral);
        set1f('u_helixWidth', helixWidth);
        set1f('u_helixMotion', helixMotion);
        set1f('u_helixGlow', helixGlow);
        set1f('u_orbitalBands', uniformSlots.orbitalBands);
        set1f('u_orbitalWarp', uniformSlots.orbitalWarp);
        set1f('u_orbitalBlend', uniformSlots.orbitalBlend);
        set1f('u_orbitalGlow', uniformSlots.orbitalGlow);
        set1f('u_monopolarNoise', monopolarNoise);
        set1f('u_monopolarEdge', monopolarEdge);
        set1f('u_monopolarGlow', monopolarGlow);
        set1f('u_monopolarMix', monopolarMix);

        auditActiveEffectUniforms(novaType, uniforms);
        if (!runWebGLEffectAudit(state, effectIndex)) {
          const failures = webglFailureCountRef.current + 1;
          webglFailureCountRef.current = failures;
          destroyNovaWebGLState(webglStateRef.current);
          webglStateRef.current = null;
          webglRetryAfterRef.current = performance.now() + Math.min(1200 * Math.pow(1.7, failures - 1), 12000);
          return false;
        }

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.drawImage(state.canvas, 0, 0, cw, ch);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        webglFailureCountRef.current = 0;
        setWebglError('');
        updateRenderBackend('webgl');
        return true;
      } catch (err) {
        warnRuntime('nova-webgl-failure', 'Nova WebGL render failed:', err);
        const failures = webglFailureCountRef.current + 1;
        webglFailureCountRef.current = failures;
        destroyNovaWebGLState(webglStateRef.current);
        webglStateRef.current = null;
        webglRetryAfterRef.current = performance.now() + Math.min(1500 * Math.pow(1.8, failures - 1), 20000);
        setWebglError('WebGL render failed. Retry by switching effect or lowering quality.');
        updateRenderBackend('error');
        return false;
      }
    },
    [
      ensureWebGLState,
      novaType,
      speed,
      primaryColor,
      hueShift,
      gyroidTint,
      reliefTint,
      latticeTint,
      radius,
      reliefRadius,
      latticeScale,
      thickness,
      fluxionRim,
      density,
      fragmentsDensity,
      arcloopDensity,
      swirlstackDensity,
      waveblendDensity,
      latticeDensity,
      gyroidFrequency,
      detail,
      fragmentsDetail,
      arcloopDetail,
      swirlstackDetail,
      bleedfieldDetail,
      fluxionRange,
      layers,
      fragmentsFolds,
      flarecoreLayers,
      pulsebleedCount,
      swirlstackLayers,
      contrast,
      opacity,
      grain,
      updateRenderBackend,
      auditActiveEffectUniforms,
      runWebGLEffectAudit,
      flowWarp,
      fragmentsScale,
      pulsebleedSpread,
      swirlstackWarp,
      gyroidScale,
      flowGlow,
      fragmentsGlow,
      swirlstackGlow,
      gyroidPhase,
      flowSteps,
      flowSpread,
      plasmaFreq,
      waveblendFreq,
      fluxionScale,
      plasmaPulse,
      waveblendPulse,
      plasmaSwirl,
      waveblendSwirl,
      plasmaBias,
      waveblendBias,
      fluxionOffset,
      gradBalance,
      gradWarp,
      gradRotation,
      gradGrain,
      chladniModeA,
      chladniModeB,
      chladniMix,
      chladniSharp,
      causticScale,
      causticWarp,
      causticChroma,
      causticBright,
      reactorZoom,
      reactorWarp,
      reactorEnergy,
      reactorExposure,
      inversionFold,
      inversionSteps,
      inversionTurb,
      inversionFlare,
      rampCount,
      reliefScale,
      rampAdvection,
      rampSharp,
      rampRazor,
      haloSamples,
      haloRadius,
      haloRows,
      haloPhase,
      xorPulse,
      flarecorePulse,
      xorFold,
      flarecoreFold,
      xorOrbit,
      flarecoreOrbit,
      sunveilAurora,
      pulsebleedPulse,
      interferencePhase,
      skylumeAurora,
      sunveilStars,
      pulsebleedField,
      interferenceGrain,
      skylumeStars,
      sunveilSun,
      pulsebleedGlow,
      interferenceCenter,
      skylumeSun,
      polarFlow,
      facetFlow,
      polarloomFlow,
      polarCore,
      facetCore,
      polarloomCore,
      polarTwist,
      facetTwist,
      polarloomTwist,
      warnRuntime,
      rippleFreq,
      arcloopCount,
      rippleFalloff,
      rippleChroma,
      arcloopChroma,
      ripplePhase,
      arcloopPhase,
      trifoldIter,
      trifoldDrift,
      trifoldFold,
      trifoldThreshold,
      petalScale,
      petalShape,
      petalDrift,
      petalGlow,
      cellmarchIter,
      cellmarchZoom,
      cellmarchFlow,
      cellmarchTint,
      spectraBands,
      spectraShift,
      spectraSpin,
      spectraGlow,
      boxrayTiles,
      boxrayBevel,
      boxrayShine,
      boxraySpin,
      vertexAmount,
      vertexSize,
      vertexJitter,
      vertexIntensity,
      helixSpiral,
      helixWidth,
      helixMotion,
      helixGlow,
      orbitalBands,
      bleedfieldBands,
      orbitalWarp,
      bleedfieldWarp,
      orbitalBlend,
      bleedfieldBlend,
      orbitalGlow,
      bleedfieldGlow,
      monopolarNoise,
      monopolarEdge,
      monopolarGlow,
      monopolarMix,
    ],
  );

  const runPixelPass = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number, qualityPenalty: number, shader: PixelShader) => {
      const detailNorm = clamp(detail, 1, 5);
      const qualityBoost = (detailNorm - 1) / 4;
      const perfPenalty = perfPenaltyRef.current;
      const motionPenalty = isPlayingRef.current ? perfPenalty : perfPenalty * 0.45;
      const pausedQualityBonus = isPlayingRef.current ? 0 : 0.16;
      const fallbackPressure = clamp(webglFailureCountRef.current * 0.22, 0, 0.66);
      const renderScale = clamp(renderScaleRef.current + pausedQualityBonus - fallbackPressure * 0.22, 0.54, 1.32);
      const renderW = Math.max(112, Math.floor(cw * renderScale));
      const renderH = Math.max(112, Math.floor(ch * renderScale));
      const targetPixels = (170000 + qualityBoost * 420000) * (1 - fallbackPressure * 0.55);
      const scale = Math.sqrt((renderW * renderH) / targetPixels);
      const step = clamp(Math.round(scale + qualityPenalty * 0.58 + motionPenalty * 1.08), 1, 10);
      let w = Math.max(96, Math.floor(renderW / step));
      let h = Math.max(96, Math.floor(renderH / step));
      const maxPassPixelsBase = 460000 * (0.75 + qualityBoost * 0.6);
      const penaltyDivider = 1 + qualityPenalty * 0.36 + motionPenalty * 0.74;
      const maxPassPixels = Math.round(clamp(maxPassPixelsBase / penaltyDivider, 120000, 620000));
      const currentPassPixels = w * h;
      if (currentPassPixels > maxPassPixels) {
        const downScale = Math.sqrt(currentPassPixels / maxPassPixels);
        w = Math.max(88, Math.floor(w / downScale));
        h = Math.max(88, Math.floor(h / downScale));
      }

      if (!passCanvasRef.current) passCanvasRef.current = document.createElement('canvas');
      const off = passCanvasRef.current;
      if (off.width !== w || off.height !== h) {
        off.width = w;
        off.height = h;
        passImageRef.current = null;
      }

      const octx = off.getContext('2d', { alpha: true, willReadFrequently: false });
      if (!octx) return;

      if (!passImageRef.current || passImageRef.current.width !== w || passImageRef.current.height !== h) {
        passImageRef.current = octx.createImageData(w, h);
      }

      const image = passImageRef.current;
      const data = image.data;
      const invW = 1 / w;
      const invH = 1 / h;
      const aspect = w / h;
      let ptr = 0;

      for (let y = 0; y < h; y++) {
        const v = (y + 0.5) * invH;
        for (let x = 0; x < w; x++) {
          const u = (x + 0.5) * invW;
          let [r, g, b, a] = shader(u, v, aspect, t);

          r = clamp01((r - 0.5) * contrast + 0.5);
          g = clamp01((g - 0.5) * contrast + 0.5);
          b = clamp01((b - 0.5) * contrast + 0.5);
          if (grain > 0) {
            const grainStrength = clamp(grain, 0, 0.2);
            const flickerX = Math.floor(t * 24);
            const flickerY = Math.floor(t * 19);
            const n1 = hash2(x + flickerX, y + flickerY) - 0.5;
            const n2 = hash2(x * 1.37 + flickerY + 17, y * 1.91 + flickerX + 7) - 0.5;
            const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
            const mid = 1 - Math.abs(luma * 2 - 1);
            const amount = Math.pow(grainStrength / 0.2, 1.2) * (0.035 + mid * 0.055);
            r = clamp01(r + n1 * amount);
            g = clamp01(g + (n1 + (n2 - n1) * 0.35) * amount);
            b = clamp01(b + n2 * amount);
          }
          a = clamp01(a);

          data[ptr++] = Math.round(r * 255);
          data[ptr++] = Math.round(g * 255);
          data[ptr++] = Math.round(b * 255);
          data[ptr++] = Math.round(a * 255);
        }
      }

      octx.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = step <= 2 ? 'high' : step <= 5 ? 'medium' : 'low';
      ctx.drawImage(off, 0, 0, cw, ch);
    },
    [detail, grain, contrast],
  );

  const renderNeonflow = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const perf = perfPenaltyRef.current;
      const baseHueNorm = (baseHue + hueShift * 0.3) / 360;
      const [baseTr, baseTg, baseTb] = hslToRgb((baseHue + hueShift * 0.55 + 360) % 360, 0.86, 0.58);
      const budget = getEffectBudget({ pixelCount: cw * ch });
      const totalLayers = budgetCount(
        Math.max(4, Math.min(10, Math.round(4 + detail * 1.1 + flowSteps * 2 + layers * 0.3 + density * 0.045 - perf * 2.6))),
        budget,
        4,
        10,
      );

      runPixelPass(ctx, cw, ch, t, 2.6, (u, v, aspect, time) => {
        const minDim = Math.max(280, Math.min(cw, ch));
        const uv2x = u - 0.5;
        const uv2y = (v - 0.5) / aspect;
        const slowTime = time * speed * (0.06 + 0.11 * flowSteps); // Slower than before by design.

        const rep = 1.05 + flowSpread * 1.15 + layers * 0.02;
        const radial = Math.hypot(uv2x, uv2y);
        const a3 = (Math.log2(1.08 + radial * (1.4 + radius * 2.2)) + slowTime * 0.55) * (rep / Math.PI);
        const theta = Math.atan2(uv2y, uv2x) * (rep / Math.PI);
        const warpNoise = (noise2(u * 7.6 + slowTime * 0.3, v * 6.2 - slowTime * 0.25) - 0.5) * 0.24 * flowWarp;

        const pu = fract(theta + warpNoise);
        const pv = fract(a3 - warpNoise * 0.72);

        let colR = 0;
        let colG = 0;
        let colB = 0;
        let glow = 0;

        for (let layer = 1; layer <= totalLayers; layer++) {
          const size = (10 + totalLayers - layer) * (0.26 + radius * 0.52 + density * 0.004);
          let luvx = pu * size;
          let luvy = pv * size;
          let idX = Math.floor(luvx);
          let idY = Math.floor(luvy);
          const denom = Math.max(0.25, Math.abs(1 - idX * 0.45));
          idX /= denom;
          idY /= denom;

          luvx = fract(luvx) - 0.5;
          luvy = fract(luvy) - 0.5;

          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const ridX = idX - ox;
              const ridY = idY - oy;
              const rFactor1 = Math.max(0.03, hash2(ridX + 542 * layer, ridY + 127 * layer));
              const rFactor2 = hash2(ridX + 559 * layer, ridY + 223 * layer);

              const tt = 10 + (layer * 5) / rFactor1 + 100 * rFactor2;
              const driftX = Math.sin(slowTime * 0.2 + tt + rFactor1);
              const driftY = Math.sin(slowTime * 0.2 + tt * 0.9 + rFactor2);
              const ruvx = luvx + ox + driftX;
              const ruvy = luvy + oy + driftY;

              const l = Math.hypot(ruvx, ruvy);
              const ld = Math.hypot(ruvx - 0.075, ruvy - 0.075);
              const sf = (size * (layer * 2) * (0.75 + flowSpread * 0.65)) / minDim;
              let d = smoothstep(sf, -sf, l - (0.125 + hash2(ridX + 700, ridY + 700) * 0.25));

              const keep = hash2(ridX * 75.4 + 100, ridY * 75.4 + 100) <= 0.5 + layer / totalLayers;
              if (!keep) d = 0;
              if (d <= 0) continue;

              const colFactor = hash2(ridX + 500, ridY + 500) + slowTime * 0.03 + baseHueNorm;
              const hr = clamp01(Math.abs(fract(colFactor + 1.0) * 6 - 3) - 1);
              const hg = clamp01(Math.abs(fract(colFactor + 2 / 3) * 6 - 3) - 1);
              const hb = clamp01(Math.abs(fract(colFactor + 1 / 3) * 6 - 3) - 1);

              const bubbleGain = d * (0.72 + smoothstep(0.1, 0.5, ld));
              const depthWeight = 0.22 + (1 - layer / totalLayers) * (0.18 + flowGlow * 0.22);
              colR += hr * bubbleGain * depthWeight;
              colG += hg * bubbleGain * depthWeight;
              colB += hb * bubbleGain * depthWeight;
              glow += bubbleGain * depthWeight;
            }
          }
        }

        const gain = 0.72 + flowGlow * 0.95 + thickness * 0.08;
        let rr = 1 - Math.exp(-colR * gain);
        let gg = 1 - Math.exp(-colG * gain);
        let bb = 1 - Math.exp(-colB * gain);

        const tintMix = 0.14 + flowWarp * 0.2;
        rr = rr * (1 - tintMix) + (baseTr / 255) * tintMix * rr;
        gg = gg * (1 - tintMix) + (baseTg / 255) * tintMix * gg;
        bb = bb * (1 - tintMix) + (baseTb / 255) * tintMix * bb;

        const bloom = clamp01(glow / (totalLayers * 3.2)) * (0.15 + flowGlow * 0.35);
        rr += bloom * 0.15;
        gg += bloom * 0.11;
        bb += bloom * 0.19;

        const gamma = 0.9 + (1.2 - thickness * 0.08);
        rr = Math.pow(clamp01(rr), gamma);
        gg = Math.pow(clamp01(gg), gamma);
        bb = Math.pow(clamp01(bb), gamma);

        return [rr, gg, bb, opacity];
      });
    },
    [
      runPixelPass,
      primaryColor,
      radius,
      speed,
      flowWarp,
      flowGlow,
      flowSteps,
      flowSpread,
      thickness,
      density,
      detail,
      layers,
      hueShift,
      opacity,
    ],
  );

  const renderPlasma = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.2, (u, v, aspect, time) => {
        let x = (u * 2 - 1) * radius * 2.7;
        let y = ((v * 2 - 1) / aspect) * radius * 2.7;

        x += Math.sin(time * speed * 0.7 + y * plasmaSwirl * 4.0) * 0.2 * plasmaSwirl;
        y += Math.cos(time * speed * 0.6 - x * plasmaSwirl * 3.3) * 0.2 * plasmaSwirl;

        const cx = x + 0.5 * Math.sin(time * speed * 0.2 * plasmaPulse);
        const cy = y + 0.5 * Math.cos(time * speed * 0.34 * plasmaPulse);

        let wave = Math.sin(Math.sqrt(100 * (cx * cx + cy * cy)));
        wave += Math.sin(x * 10 * plasmaFreq + time * speed);
        wave += Math.cos(y * 4 * plasmaFreq + time * speed * 0.95);
        wave += plasmaBias;

        const rr = Math.sin(wave * Math.PI) * 0.5 + 0.5;
        const gg = Math.cos(wave * Math.PI) * 0.5 + 0.5;
        const bb = Math.sin(wave * Math.PI + 0.5 * Math.PI * wave) * 0.5 + 0.5;

        const tintHue = (baseHue + hueShift * wave * 1.5 + 180) % 360;
        const [tr, tg, tb] = hslToRgb(tintHue, 0.8, 0.56);

        return [
          rr * 0.5 + (tr / 255) * 0.5,
          gg * 0.5 + (tg / 255) * 0.5,
          bb * 0.5 + (tb / 255) * 0.5,
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, radius, speed, plasmaSwirl, plasmaPulse, plasmaFreq, plasmaBias, hueShift, opacity],
  );

  const renderGradient = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const [pr, pg, pb] = hexToRgb01(primaryColor);
      const [midHr, midHg, midHb] = hslToRgb((baseHue + hueShift * 0.72 + 16 + 360) % 360, 0.78, 0.58);
      const [hiHr, hiHg, hiHb] = hslToRgb((baseHue + hueShift * 0.72 - 28 + 360) % 360, 0.82, 0.76);
      const midR = midHr / 255;
      const midG = midHg / 255;
      const midB = midHb / 255;
      const hiR = hiHr / 255;
      const hiG = hiHg / 255;
      const hiB = hiHb / 255;
      const colDark: [number, number, number] = [
        0.02 * (1 - 0.72) + (pr * 0.22) * 0.72,
        0.03 * (1 - 0.72) + (pg * 0.24) * 0.72,
        0.045 * (1 - 0.72) + (pb * 0.30) * 0.72,
      ];
      const colMid: [number, number, number] = [
        pr * (1 - 0.26) + midR * 0.26,
        pg * (1 - 0.26) + midG * 0.26,
        pb * (1 - 0.26) + midB * 0.26,
      ];
      let colHi: [number, number, number] = [
        0.94 * (1 - 0.42) + hiR * 0.42,
        0.96 * (1 - 0.42) + hiG * 0.42,
        1.0 * (1 - 0.42) + hiB * 0.42,
      ];
      colHi = [
        colHi[0] * (1 - 0.18) + pr * 0.18,
        colHi[1] * (1 - 0.18) + pg * 0.18,
        colHi[2] * (1 - 0.18) + pb * 0.18,
      ];

      runPixelPass(ctx, cw, ch, t, 1.2, (u, v, aspect, time) => {
        const uvx = u - 0.5;
        const uvy = v - 0.5;

        let x = uvx;
        let y = uvy;
        const n = noise2(time * 0.1, uvx * uvy * 8);
        const deg = (n - 0.5) * TAU * gradRotation + Math.PI;

        y *= 1 / aspect;
        const rx = x * Math.cos(deg) - y * Math.sin(deg);
        const ry = x * Math.sin(deg) + y * Math.cos(deg);
        x = rx;
        y = ry * aspect;

        const freq = 5;
        const amp = 30 / Math.max(0.1, gradWarp);
        x += Math.sin(y * freq + time * speed * 2) / amp;
        y += Math.sin(x * (freq * 1.5) + time * speed * 2) / (amp * 0.5);

        const b = gradBalance;
        const sx = x * Math.cos(-0.087) - y * Math.sin(-0.087);
        const mix1 = smoothstep(-0.3 - b, 0.2 - b, sx);
        const mix2 = smoothstep(0.5 - b, -0.3 - b, y);

        const layer1: [number, number, number] = [
          colDark[0] * (1 - mix1) + colMid[0] * mix1,
          colDark[1] * (1 - mix1) + colMid[1] * mix1,
          colDark[2] * (1 - mix1) + colMid[2] * mix1,
        ];
        const layer2: [number, number, number] = [
          colMid[0] * (1 - mix1) + colHi[0] * mix1,
          colMid[1] * (1 - mix1) + colHi[1] * mix1,
          colMid[2] * (1 - mix1) + colHi[2] * mix1,
        ];

        const col: [number, number, number] = [
          layer1[0] * (1 - mix2) + layer2[0] * mix2,
          layer1[1] * (1 - mix2) + layer2[1] * mix2,
          layer1[2] * (1 - mix2) + layer2[2] * mix2,
        ];

        const g = (hash2(u * 1200 + time * 12, v * 900 + time * 17) - 0.5) * gradGrain;
        return [col[0] + g, col[1] + g, col[2] + g, opacity];
      });
    },
    [runPixelPass, primaryColor, hueShift, speed, gradRotation, gradWarp, gradBalance, gradGrain, opacity],
  );

  const renderChladni = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.6, (u, v, _aspect, time) => {
        const x = (u - 0.5) * 1.8;
        const y = (v - 0.5) * 1.8;
        const L = 0.7;
        const tt = time * speed * 0.25;

        const n1 = chladniModeA + 3 * Math.sin(tt);
        const m1 = chladniModeB + 3 * Math.cos(tt);
        const n2 = chladniModeA * 0.85 + 2.5 * Math.cos(2 * tt);
        const m2 = chladniModeB * 0.85 + 2.5 * Math.sin(2 * tt);

        const implicit = (px: number, py: number) => {
          const val1 =
            Math.cos((n1 * Math.PI * px) / L) * Math.cos((m1 * Math.PI * py) / L) -
            Math.cos((m1 * Math.PI * px) / L) * Math.cos((n1 * Math.PI * py) / L);
          const val2 =
            Math.cos((n2 * Math.PI * px) / L) * Math.cos((m2 * Math.PI * py) / L) -
            Math.cos((m2 * Math.PI * px) / L) * Math.cos((n2 * Math.PI * py) / L);
          return val1 * (1 - chladniMix) + val2 * chladniMix;
        };

        const val = implicit(x, y);
        const e = 0.002;
        const gx = (implicit(x + e, y) - implicit(x - e, y)) / (2 * e);
        const gy = (implicit(x, y + e) - implicit(x, y - e)) / (2 * e);
        const grad = Math.sqrt(gx * gx + gy * gy) + 1e-4;

        const sharpVal = smoothstep(
          0,
          0.04 + (1 - chladniSharp) * 0.06,
          Math.abs(val) / grad,
        );

        const hue = (baseHue + hueShift * (sharpVal * 2 - 1) + 360) % 360;
        const [tr, tg, tb] = hslToRgb(hue, 0.78, 0.58);
        const shade = 0.5 + 0.5 * Math.cos(time * 0.8 + TAU * sharpVal);

        return [
          (tr / 255) * (0.45 + 0.55 * shade),
          (tg / 255) * (0.45 + 0.55 * (1 - shade * 0.5)),
          (tb / 255) * (0.35 + 0.65 * sharpVal),
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, chladniModeA, chladniModeB, chladniMix, chladniSharp, hueShift, opacity],
  );

  const renderCaustic = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.4, (u, v, _aspect, time) => {
        const ta = time * speed * 0.5 + 23;

        const dispX =
          (Math.sin(v * 3 * TAU + ta * 1.1) + Math.sin(u * 2.1 * TAU + ta * 0.9)) *
          0.008 *
          causticWarp;
        const dispY =
          (Math.cos(u * 3 * TAU + ta * 0.8) + Math.cos(v * 1.8 * TAU + ta * 1.3)) *
          0.008 *
          causticWarp;

        const uu = u + dispX;
        const vv = v + dispY;

        const causticAt = (sx: number, sy: number, scale: number, phase: number) => {
          const pX = ((sx * scale * TAU) % TAU) - 250;
          const pY = ((sy * scale * TAU) % TAU) - 250;
          let ix = pX;
          let iy = pY;
          let c = 1;

          for (let n = 0; n < 4; n++) {
            const f = n + 1;
            const tt = phase * (1 - 3.5 / f);
            ix = pX + Math.cos(tt - ix) + Math.sin(tt + iy);
            iy = pY + Math.sin(tt - iy) + Math.cos(tt + ix);
            c += 1 / Math.hypot(pX / ((Math.sin(ix + tt) / 0.005) || 1e-4), pY / ((Math.cos(iy + tt) / 0.005) || 1e-4));
          }

          c /= 4;
          c = 1.17 - Math.pow(Math.max(c, 0), 1.4);
          return Math.pow(Math.abs(c), 8);
        };

        const c1 = causticAt(uu, vv, causticScale, ta);
        const c2 = causticAt(uu, vv, causticScale * 0.58, ta + 7);
        const c = c1 + c2 * 0.4;

        const baseNoise = fbm2(uu * 8 + time * 0.05, vv * 8 - time * 0.04, 4, 2.2, 0.52);
        const [pr, pg, pb] = hslToRgb(baseHue, 0.7, 0.45);
        const poolR = (pr / 255) * (0.35 + 0.2 * baseNoise);
        const poolG = (pg / 255) * (0.45 + 0.3 * baseNoise);
        const poolB = (pb / 255) * (0.62 + 0.35 * baseNoise);

        const [hr, hg, hb] = hslToRgb((baseHue + hueShift * 1.2 + 40) % 360, 0.75, 0.72);

        return [
          poolR + (hr / 255) * c * causticBright,
          poolG + (hg / 255) * c * causticBright,
          poolB + (hb / 255) * c * causticBright * (1 + causticChroma * 0.35),
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, causticWarp, causticScale, causticBright, causticChroma, hueShift, opacity],
  );

  const renderReactor = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const perf = perfPenaltyRef.current;
      runPixelPass(ctx, cw, ch, t, 1.8, (u, v, aspect, time) => {
        let x = (u * 2 - 1) * reactorZoom;
        let y = ((v * 2 - 1) / aspect) * reactorZoom;

        const r = Math.hypot(x, y);
        const a = Math.atan2(y, x);
        const rw = Math.sin(r * 6 - time * speed * 0.8) * reactorWarp;
        const aw = Math.sin(a * 8 + time * speed * 0.4) * reactorWarp;

        x = (r + rw) * Math.cos(a + aw);
        y = (r + rw) * Math.sin(a + aw);

        let pr = 0;
        let pg = 0;
        let pb = 0;
        let amp = 1;

        const layerCount = Math.max(2, Math.min(5, Math.round(2 + layers * 0.5 + detail * 0.2 - perf * 1.25)));

        for (let i = 0; i < layerCount; i++) {
          const fi = i + 1;
          const ra = 0.4 + fi * 0.3 + Math.sin(time * speed * 0.3 + fi);
          const rx = x * Math.cos(ra) - y * Math.sin(ra);
          const ry = x * Math.sin(ra) + y * Math.cos(ra);
          x = rx + Math.sin(ry * 3 + time * speed) * 0.2;
          y = ry + Math.cos(rx * 3 - time * speed) * 0.2;

          let fx = x;
          let fy = y;
          let accum = 0;
          let prev = 0;
          let weight = 0;
          const strength = 0.6 + 0.4 * Math.sin(time * speed * 0.37);

          for (let j = 0; j < 5; j++) {
            const mag = fx * fx + fy * fy + 1e-5;
            fx = Math.abs(fx) / mag - 0.45;
            fy = Math.abs(fy) / mag - 0.45;

            const w = Math.exp(-j * 0.35);
            const diff = Math.abs(mag - prev);
            const pulse = Math.exp(-strength * diff * diff);
            accum += pulse * w;
            weight += w;
            prev = mag;

            const rr = 0.3 + j * 0.2 + time * speed * 0.1;
            const nx = fx * Math.cos(rr) - fy * Math.sin(rr);
            const ny = fx * Math.sin(rr) + fy * Math.cos(rr);
            fx = nx;
            fy = ny;
          }

          const f = accum / Math.max(1e-4, weight);
          const energy = Math.pow(Math.abs(f), 1.5 + Math.sin(fi + time * speed * 0.2));
          const col = paletteCos(
            f + fi * 0.17 + time * speed * 0.12,
            [0.5, 0.5, 0.5],
            [0.5, 0.5, 0.5],
            [1, 1, 1],
            [0.1, 0.3, 0.6],
          );

          pr += col[0] * energy * amp;
          pg += col[1] * energy * amp;
          pb += col[2] * energy * amp;

          x *= 1.7;
          y *= 1.7;
          amp *= 0.65;
        }

        pr = Math.pow(Math.max(pr, 0), 0.75) * reactorEnergy;
        pg = Math.pow(Math.max(pg, 0), 0.75) * reactorEnergy;
        pb = Math.pow(Math.max(pb, 0), 0.75) * reactorEnergy;

        const ex = reactorExposure;
        return [1 - Math.exp(-pr * ex), 1 - Math.exp(-pg * ex), 1 - Math.exp(-pb * ex), opacity];
      });
    },
    [runPixelPass, speed, reactorZoom, reactorWarp, layers, reactorEnergy, reactorExposure, opacity],
  );

  const renderInversion = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const sliderValue = clamp01((inversionSteps - 0.2) / 1.8);
      const rainbowMode = clamp01((inversionFlare - 0.55) / 1.45);
      const sliderHeight = 0.08;

      runPixelPass(ctx, cw, ch, t, 1.55, (u, v, aspect, time) => {
        const minDim = Math.max(240, Math.min(cw, ch));
        const px = u * cw;
        const py = v * ch;
        const speedMultiplier = sliderValue * 6.0;
        const animatedTime = time * speed * (0.25 + speedMultiplier * 0.35);

        const wobbleX = Math.sin(v * 11 + animatedTime * 0.37) * inversionTurb * 32;
        const wobbleY = Math.cos(u * 9 - animatedTime * 0.31) * inversionTurb * 26;

        const center1x = cw * 0.5 + ((-0.9 + Math.cos(animatedTime * 0.62)) * 100 + wobbleX) * inversionFold;
        const center1y = ch * 0.5 + (Math.sin(animatedTime) * 75 + wobbleY) * inversionFold;
        const dist1 = Math.hypot(px - center1x, py - center1y);

        const center2x = cw * 0.5 + ((0.9 + Math.sin(animatedTime * 0.9)) * 100 - wobbleX * 0.6) * inversionFold;
        const center2y = ch * 0.5 + (Math.cos(animatedTime) * 100 - wobbleY * 0.6) * inversionFold;
        const dist2 = Math.hypot(px - center2x, py - center2y);

        const freq = (0.38 + inversionFold * 0.34) / (minDim * 0.01);
        const pattern1 = Math.sin(dist1 * freq + animatedTime * (1.25 + inversionTurb * 0.9));
        const pattern2 = Math.sin(dist2 * freq + animatedTime * (1.75 + inversionTurb * 0.7) + 0.1);
        const moire = pattern1 * pattern2;
        const val = moire * 0.5 + 0.5;

        const gray = val;
        const rainbowT = val + animatedTime * 0.2 + hueShift * 0.004;
        const rainR = 0.5 + 0.5 * Math.sin(TAU * rainbowT + 0.0);
        const rainG = 0.5 + 0.5 * Math.sin(TAU * rainbowT + 2.094);
        const rainB = 0.5 + 0.5 * Math.sin(TAU * rainbowT + 4.188);

        let rr = gray * (1 - rainbowMode) + rainR * rainbowMode;
        let gg = gray * (1 - rainbowMode) + rainG * rainbowMode;
        let bb = gray * (1 - rainbowMode) + rainB * rainbowMode;

        if (v > 1 - sliderHeight) {
          rr = 0.15;
          gg = 0.15;
          bb = 0.15;

          const topBorder = v < 1 - sliderHeight + 0.0025;
          if (topBorder) {
            rr = 0.4;
            gg = 0.4;
            bb = 0.4;
          }

          const trackY = 1 - sliderHeight * 0.5;
          const trackThickness = 0.0065;
          if (Math.abs(v - trackY) < trackThickness) {
            const trackR = 0.3 * (1 - u) + 0.5 * u;
            const trackG = 0.3;
            const trackB = 0.5 * (1 - u) + 0.3 * u;
            rr = trackR;
            gg = trackG;
            bb = trackB;

            if (u < sliderValue) {
              rr = rr * 0.7 + 0.6 * 0.3;
              gg = gg * 0.7 + 0.6 * 0.3;
              bb = bb * 0.7 + 0.8 * 0.3;
            }
          }

          const handleX = sliderValue;
          const handleDist = Math.hypot((u - handleX) * 1.95, (v - trackY) * 10);
          if (handleDist < 0.13) {
            if (handleDist > 0.09) {
              const glow = 1 - (handleDist - 0.09) / 0.04;
              rr = rr * (1 - glow * 0.5) + glow * 0.5;
              gg = gg * (1 - glow * 0.5) + glow * 0.5;
              bb = bb * (1 - glow * 0.5) + glow * 0.5;
            } else {
              rr = 1;
              gg = 1;
              bb = 1;
              if (handleDist < 0.065) {
                rr = 0.9;
                gg = 0.9;
                bb = 1;
              }
            }
          }
        }

        const flare = 0.88 + inversionFlare * 0.24;
        rr = clamp01(rr * flare);
        gg = clamp01(gg * flare);
        bb = clamp01(bb * flare);
        return [rr, gg, bb, opacity];
      });
    },
    [runPixelPass, hueShift, inversionSteps, inversionTurb, inversionFold, speed, inversionFlare, opacity],
  );

  const renderRamp = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.5, (u, v, aspect, time) => {
        let x = (u * 2 - 1) * 1.2;
        let y = ((v * 2 - 1) / aspect) * 1.2;

        const [cvx1, cvy1] = curlNoise2(x * 12, y * 12, time * speed * 2.1);
        x += (cvx1 / 12) * 0.14 * rampAdvection;
        y += (cvy1 / 12) * 0.14 * rampAdvection;

        const [cvx2, cvy2] = curlNoise2(x * 2.2, y * 2.2, time * speed * 1.1 + 3.7);
        x += (cvx2 / 2.2) * 0.3 * rampAdvection;
        y += (cvy2 / 2.2) * 0.3 * rampAdvection;

        const [vx, vy] = curlNoise2(x * 2, y * 2, time * speed);
        const dens = fbm2(x * 1.4 + 0.15 * time * speed, y * 1.4 + 0.15 * time * speed, 5, 2.0, 0.5);
        const flow = clamp(Math.hypot(vx, vy) * 0.55, 0, 1);

        let xx = smoothstep(0.05, 0.98, dens * 0.75 + flow * 0.25);

        const w = 0.015 / Math.max(0.2, rampSharp);

        const c0: [number, number, number] = [0.03, 0.02, 0.05];
        const c1: [number, number, number] = [0.12, 0.06, 0.22];
        const c2: [number, number, number] = [0.1, 0.35, 0.55];
        const c3: [number, number, number] = [0.85, 0.35, 0.18];
        const c4: [number, number, number] = [0.98, 0.9, 0.6];

        const b1 = smoothstep(0.2 - w, 0.2 + w, xx);
        const b2 = smoothstep(0.45 - w, 0.45 + w, xx);
        const b3 = smoothstep(0.7 - w, 0.7 + w, xx);
        const b4 = smoothstep(0.88 - w, 0.88 + w, xx);

        let cr = c0[0] * (1 - b1) + c1[0] * b1;
        let cg = c0[1] * (1 - b1) + c1[1] * b1;
        let cb = c0[2] * (1 - b1) + c1[2] * b1;

        cr = cr * (1 - b2) + c2[0] * b2;
        cg = cg * (1 - b2) + c2[1] * b2;
        cb = cb * (1 - b2) + c2[2] * b2;

        cr = cr * (1 - b3) + c3[0] * b3;
        cg = cg * (1 - b3) + c3[1] * b3;
        cb = cb * (1 - b3) + c3[2] * b3;

        cr = cr * (1 - b4) + c4[0] * b4;
        cg = cg * (1 - b4) + c4[1] * b4;
        cb = cb * (1 - b4) + c4[2] * b4;

        cr += 0.55 * band(xx, 0.33, 0.006 * (1.2 - rampRazor * 0.7));
        cg += 0.35 * band(xx, 0.61, 0.006 * (1.2 - rampRazor * 0.7));
        cb += 0.45 * band(xx, 0.8, 0.005 * (1.2 - rampRazor * 0.7));

        const [tr, tg, tb] = hslToRgb((baseHue + hueShift * (xx - 0.5) * 2 + 360) % 360, 0.75, 0.56);
        const tintMix = 0.25 + 0.1 * (rampCount - 1) / 6;

        return [
          cr * (1 - tintMix) + (tr / 255) * tintMix,
          cg * (1 - tintMix) + (tg / 255) * tintMix,
          cb * (1 - tintMix) + (tb / 255) * tintMix,
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, rampAdvection, rampSharp, rampRazor, rampCount, hueShift, opacity],
  );

  const renderHaloring = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const perf = perfPenaltyRef.current;
      const budget = getEffectBudget({ pixelCount: cw * ch });
      const samples = budgetCount(Math.max(6, Math.round(7 + haloSamples * 16 + detail * 1.05 - perf * 10)), budget, 5, 26);
      runPixelPass(ctx, cw, ch, t, 2.3, (u, v, aspect, time) => {
        const rad = (50 / Math.max(240, cw)) * (0.45 + haloRadius * 1.35);
        const rows = 5 + haloRows * 12;

        const sampleBase = (sx: number, sy: number): [number, number, number] => {
          const gx = sx * rows;
          const gy = sy * rows;
          const cellX = fract(gx) - 0.5;
          const cellY = fract(gy) - 0.5;
          const idX = Math.floor(gx);
          const idY = Math.floor(gy);
          const cellDist = Math.hypot(idX, idY);
          const phase = cellDist - time * speed * 3 - haloPhase * 4;
          const wave = Math.sin(phase);
          let d = Math.hypot(cellX, cellY);
          d = smoothstep(-1, 1, -(d - (0.75 + 0.25 * wave)));

          const pal = paletteCos(
            wave * 0.12 + 0.2,
            [0.5, 0.5, 0.5],
            [0.5, 0.5, 0.5],
            [1, 1, 1],
            [0.1, 0.2, 0.3],
          );

          return [pal[0] * d, pal[1] * d, pal[2] * d];
        };

        const ux = u * 2 - 1;
        const vy = (v * 2 - 1) / aspect;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;

        for (let i = 0; i < samples; i++) {
          const angle = TAU * (i / samples);
          const rr = rad * (0.5 + 0.5 * Math.sin(i * 1.5 + time * speed));
          const sx = ux + Math.cos(angle) * rr;
          const sy = vy + Math.sin(angle) * rr;

          const su = sx * 0.5 + 0.5;
          const sv = sy * 0.5 + 0.5;

          const [br, bg, bb] = sampleBase(su, sv);
          sumR += br;
          sumG += bg;
          sumB += bb;
        }

        const avgR = sumR / samples;
        const avgG = sumG / samples;
        const avgB = sumB / samples;

        const [tr, tg, tb] = hslToRgb((baseHue + hueShift * 0.8) % 360, 0.82, 0.6);

        return [
          avgR * 0.55 + (tr / 255) * 0.45,
          avgG * 0.55 + (tg / 255) * 0.45,
          avgB * 0.55 + (tb / 255) * 0.45,
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, haloSamples, haloRadius, haloRows, haloPhase, hueShift, opacity],
  );

  const renderXorfield = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const tint = hslToRgb((baseHue + hueShift * 0.9) % 360, 0.84, 0.6);
      const tintMix = 0.16 + xorPulse * 0.18;
      const perf = perfPenaltyRef.current;
      runPixelPass(ctx, cw, ch, t, 2.35, (u, v, aspect, time) => {
        const uvx = u * 2 - 1;
        const uvy = (v * 2 - 1) / aspect;
        const tt = time * speed * (0.22 + xorPulse * 0.35);
        const baseRot = tt * (0.55 + xorOrbit * 1.2);
        const c = Math.cos(baseRot);
        const s = Math.sin(baseRot);

        let px = uvx * c - uvy * s;
        let py = uvx * s + uvy * c;
        let glow = 0;
        let acc = 0;
        const iter = Math.max(8, Math.round(11 + detail * 1.2 + xorPulse * 4 - perf * 4.4));
        const foldGain = 0.55 + xorFold * 1.05;

        for (let i = 0; i < iter; i++) {
          const fi = i + 1;
          const k = 1.0 + fi * (0.42 + xorOrbit * 0.16);
          const n1 = noise2(px * 2.4 + tt * 0.5 + fi * 0.11, py * 2.2 - tt * 0.45);
          const n2 = noise2(px * 3.3 - tt * 0.38, py * 3.1 + tt * 0.27 + fi * 0.09);

          px += (Math.sin(py * k + tt * 0.95 + n1 * 2.2) * 0.13 + (n1 - 0.5) * 0.16) * foldGain;
          py += (Math.cos(px * (k * 0.9) - tt * 0.8 + n2 * 2.5) * 0.13 + (n2 - 0.5) * 0.16) * foldGain;

          const circle = Math.hypot(px, py) - (0.28 + 0.018 * fi + 0.03 * Math.sin(tt + fi * 0.75));
          const box = Math.max(Math.abs(px) - (0.2 + 0.014 * fi), Math.abs(py) - (0.17 + 0.012 * fi));
          const xord = sdfXor(circle, box);

          const edge = Math.exp(-Math.abs(xord) * (7 + xorPulse * 9));
          glow += edge * (0.82 / (1 + fi * 0.22));
          acc += xord * 0.2;

          const ra = 0.58 + fi * 0.07 + tt * 0.12;
          const rc = Math.cos(ra);
          const rs = Math.sin(ra);
          const rx = px * rc - py * rs;
          const ry = px * rs + py * rc;
          px = rx * (0.95 + xorOrbit * 0.08);
          py = ry * (0.95 + xorOrbit * 0.08);
        }

        const energy = glow / Math.max(1, iter);
        const huePhase = (baseHue / 360) + hueShift * 0.002 + acc * 0.11;
        let fr = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.0)) * energy * (1.2 + xorPulse * 0.7);
        let fg = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.33)) * energy * (1.1 + xorPulse * 0.6);
        let fb = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.66)) * energy * (1.3 + xorPulse * 0.8);

        fr = Math.tanh(Math.max(0, fr * fr * 2.2));
        fg = Math.tanh(Math.max(0, fg * fg * 2.2));
        fb = Math.tanh(Math.max(0, fb * fb * 2.2));

        fr = fr * (1 - tintMix) + (tint[0] / 255) * tintMix * fr;
        fg = fg * (1 - tintMix) + (tint[1] / 255) * tintMix * fg;
        fb = fb * (1 - tintMix) + (tint[2] / 255) * tintMix * fb;

        return [fr, fg, fb, opacity];
      });
    },
    [runPixelPass, primaryColor, hueShift, xorPulse, detail, xorFold, xorOrbit, speed, opacity],
  );

  const renderSunveil = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.85, (u, v, aspect, time) => {
        const nx = u * 2 - 1;
        const ny = (v * 2 - 1) / aspect;

        const gradientT = clamp01(v);
        let r = 0.606 * (1 - gradientT) + 0.007 * gradientT;
        let g = 0.126 * (1 - gradientT) + 0.011 * gradientT;
        let b = 0.095 * (1 - gradientT) + 0.035 * gradientT;

        const starSeed = hash2(Math.floor(u * cw * 0.42), Math.floor(v * ch * 0.42));
        const starMask = smoothstep(0.985 - sunveilStars * 0.08, 1, starSeed) * (0.15 + sunveilStars * 1.15);
        r += starMask * 0.7;
        g += starMask * 0.75;
        b += starMask * 0.9;

        const tt = time * speed * (0.12 + 0.08 * sunveilAurora);
        const warp = noise2(nx * (2.2 + sunveilAurora) + tt, ny * 2.4 - tt * 0.6) - 0.5;
        const waveA = Math.sin(nx * (2.8 + sunveilAurora * 1.2) + tt * 1.8 + warp * 3.1);
        const waveB = Math.sin(nx * (4.2 + sunveilAurora * 1.8) - tt * 1.2 + warp * 2.3);
        const waveC = Math.sin(nx * (5.8 + sunveilAurora * 2.1) + tt * 0.8 - warp * 2.7);

        const bandA = Math.exp(-Math.pow(ny + 0.12 + waveA * (0.15 + sunveilAurora * 0.14), 2) / (0.025 + sunveilAurora * 0.06));
        const bandB = Math.exp(-Math.pow(ny + 0.18 + waveB * (0.11 + sunveilAurora * 0.1), 2) / (0.03 + sunveilAurora * 0.06));
        const bandC = Math.exp(-Math.pow(ny + 0.24 + waveC * (0.09 + sunveilAurora * 0.08), 2) / (0.035 + sunveilAurora * 0.07));
        const aurora = (bandA * 0.55 + bandB * 0.35 + bandC * 0.25) * (0.3 + sunveilAurora * 0.85);

        r += aurora * (0.24 + 0.1 * Math.sin(tt * 0.8 + nx * 2.2));
        g += aurora * (0.56 + 0.18 * Math.sin(tt * 1.0 + nx * 1.6));
        b += aurora * (0.78 + 0.22 * Math.sin(tt * 1.2 + nx * 1.2));

        const sunX = 0.5;
        const sunY = 0.25;
        const ds = Math.hypot(u - sunX, v - sunY);
        const core = smoothstep(0.04, 0.0, ds);
        const glow1 = smoothstep(0.25, 0.05, ds);
        const glow2 = smoothstep(0.5, 0.15, ds);
        const flicker = 1 + Math.sin(time * 3) * 0.1;
        const sunBoost = sunveilSun * flicker;
        r += 1.0 * core * 1.5 * sunBoost + 1.0 * glow1 * 0.6 * sunBoost + 1.0 * glow2 * 0.25 * sunBoost;
        g += 0.8 * core * 1.5 * sunBoost + 0.5 * glow1 * 0.6 * sunBoost + 0.5 * glow2 * 0.25 * sunBoost;
        b += 0.2 * core * 1.5 * sunBoost + 0.1 * glow1 * 0.6 * sunBoost + 0.1 * glow2 * 0.25 * sunBoost;

        const horizon = 0.64 + 0.08 * fbm2(u * 3.2 + time * 0.02, 2.1, 3, 2.0, 0.5);
        if (v > horizon) {
          const groundFade = smoothstep(horizon, horizon + 0.18, v);
          r *= 1 - groundFade * 0.92;
          g *= 1 - groundFade * 0.93;
          b *= 1 - groundFade * 0.95;
        }

        r = Math.pow(clamp01(r), 1 / 2.2);
        g = Math.pow(clamp01(g), 1 / 2.2);
        b = Math.pow(clamp01(b), 1 / 2.2);
        return [r, g, b, opacity];
      });
    },
    [runPixelPass, sunveilStars, sunveilAurora, speed, sunveilSun, opacity],
  );

  const renderPolaris = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const accent = hslToRgb((baseHue + hueShift * 0.7) % 360, 0.8, 0.58);
      const mixAmt = 0.18 + 0.24 * polarFlow;
      runPixelPass(ctx, cw, ch, t, 1.7, (u, v, aspect, time) => {
        const x = (u - 0.5) * 2;
        const y = ((v - 0.5) / aspect) * 2;
        const rad = Math.hypot(x, y);
        const ang = Math.atan2(y, x);
        const tt = time * speed * (0.3 + polarTwist * 0.45);

        const flow = noise2(
          (ang / Math.PI) * (2.2 + polarFlow * 1.6) + tt * 0.4,
          rad * (4 + polarFlow * 3.2) - tt * 0.7,
        ) - 0.5;
        const spokes = 0.5 + 0.5 * Math.sin(ang * (8 + polarFlow * 18) + flow * 5.2 - tt * (2.2 + polarTwist * 2.3));
        const rings = 0.5 + 0.5 * Math.sin(rad * (24 + polarFlow * 26) - tt * (2.8 + polarTwist * 1.7) + flow * 6.0);
        const swirl = 0.5 + 0.5 * Math.sin((ang + rad * (3 + polarTwist * 4)) * (4.5 + polarFlow * 3.2) - tt * 1.8);
        const core = Math.exp(-rad * (3.2 + polarCore * 7.2));

        let intensity =
          (spokes * (0.4 + polarFlow * 0.5) + rings * (0.22 + polarTwist * 0.35) + swirl * 0.3 + core * (0.9 + polarCore * 1.4)) *
          smoothstep(1.05, 0.0, rad);
        intensity = Math.pow(Math.max(0, intensity), 1.05 + polarCore * 0.65);

        const huePhase = baseHue / 360 + hueShift * 0.0018 + flow * 0.16;
        let r = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.01) + intensity * 2.8);
        let g = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.34) + intensity * 2.2);
        let b = 0.5 + 0.5 * Math.sin(TAU * (huePhase + 0.67) + intensity * 3.1);

        r = Math.tanh(r * intensity * 1.55);
        g = Math.tanh(g * intensity * 1.45);
        b = Math.tanh(b * intensity * 1.7);
        const mask = smoothstep(1.02, 0.02, rad);

        r = r * (1 - mixAmt) + (accent[0] / 255) * mixAmt * mask;
        g = g * (1 - mixAmt) + (accent[1] / 255) * mixAmt * mask;
        b = b * (1 - mixAmt) + (accent[2] / 255) * mixAmt * mask;

        return [clamp01(r), clamp01(g), clamp01(b), opacity];
      });
    },
    [runPixelPass, speed, polarFlow, polarTwist, polarCore, hueShift, primaryColor, opacity],
  );

  const renderFlarecore = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 2.1, (u, v, aspect, time) => {
        const uvx = u * 2 - 1;
        const uvy = (v * 2 - 1) / aspect;
        const tt = time * speed * (0.85 + flarecorePulse * 0.85);
        let z = 0;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        const outer = Math.max(18, Math.min(32, Math.round(20 + detail * 2.6 + flarecoreLayers * 1.6)));
        const inner = Math.max(4, Math.min(8, Math.round(4 + flarecoreFold * 4 + thickness * 0.7)));
        const ring = 4.2 + density * 0.06;
        const lens = Math.tanh((Math.hypot(uvx, uvy) * 2.0));

        for (let i = 0; i < outer; i++) {
          let px = uvx * z * ch;
          let py = uvy * z * ch;
          let pz = -z * ch - tt;
          for (let j = 1; j <= inner; j++) {
            const q = (Math.round(pz * 30) / (6 + flarecoreFold * 2)) * j + tt * 0.25;
            px += Math.sin(q + 0) / j;
            py += Math.sin(q + 1) / j;
            pz += Math.sin(q + 4) / j;
          }
          const lxy = Math.hypot(px, py);
          const dotTerm =
            Math.cos(px) * Math.sin(py) +
            Math.cos(py) * Math.sin(pz) +
            Math.cos(pz) * Math.sin(px);
          const f = 0.001 + Math.abs(lxy - ring + dotTerm) / (8.5 + flarecorePulse * 2.5);
          z += f;
          const cr = 1 + Math.sin((i + z + tt) * 0.3 + 6);
          const cg = 1 + Math.sin((i + z + tt) * 0.3 + 1);
          const cb = 1 + Math.sin((i + z + tt) * 0.3 + 2);
          rr += (cr / f) * lens;
          gg += (cg / f) * lens;
          bb += (cb / f) * lens;
        }

        rr = Math.tanh(rr / (950 + density * 12));
        gg = Math.tanh(gg / (950 + density * 12));
        bb = Math.tanh(bb / (950 + density * 12));
        const [tr, tg, tb] = hslToRgb((baseHue + hueShift * 0.8) % 360, 0.82, 0.58);
        rr *= tr / 255;
        gg *= tg / 255;
        bb *= tb / 255;
        return [clamp01(rr), clamp01(gg), clamp01(bb), opacity];
      });
    },
    [runPixelPass, primaryColor, speed, flarecorePulse, detail, flarecoreLayers, flarecoreFold, thickness, density, hueShift, opacity],
  );

  const renderInterference = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 2.0, (u, v, aspect, time) => {
        const px = (u * 2 - 1) * (0.65 + radius * 2.2);
        const py = ((v * 2 - 1) / aspect) * (0.65 + radius * 2.2);
        const tt = time * speed;
        const angle = 0.01 * (0.8 + interferencePhase * 0.7);
        const w = Math.sin(tt * 0.25) * Math.hypot(px, py) * Math.PI * 0.5 * (0.8 + interferenceCenter * 0.8);
        const c = Math.cos(angle * w);
        const s = Math.sin(angle * w);
        let tx = px * (0.99 - interferenceGrain * 0.04);
        let ty = py * (0.99 - interferenceGrain * 0.04);
        const rx = tx * c + ty * s;
        const ry = -tx * s + ty * c;
        tx = rx + 0.0025 * (0.6 + interferencePhase * 0.9);
        ty = ry + 0.0025 * (0.6 + interferencePhase * 0.9);

        const n = fbm2(tx * 3.2 + tt * 0.07, ty * 3.2 - tt * 0.05, 4, 2.0, 0.5);
        const m = 0.5 + 0.5 * Math.sin((tx + ty) * 4 + tt * 0.15);
        let rr = (0.1 + (primaryColor ? 0.2 : 0)) * (0.3 + 0.4 * m + 0.3 * n);
        let gg = (0.14 + (primaryColor ? 0.2 : 0)) * (0.3 + 0.4 * m + 0.3 * n);
        let bb = (0.2 + (primaryColor ? 0.2 : 0)) * (0.3 + 0.4 * m + 0.3 * n);

        let vx = px / (0.3 + 0.18 * interferenceCenter);
        let vy = py / (0.3 + 0.18 * interferenceCenter);
        const loops = Math.max(6, Math.min(10, Math.round(6 + detail + interferencePhase * 2.5)));
        const scale = 34 - interferenceGrain * 8;
        let r00 = 1;
        let r01 = 0;
        let r10 = 0;
        let r11 = 1;

        for (let i = 1; i <= loops; i++) {
          const cc = Math.cos(i);
          const ss = Math.sin(i);
          const nr00 = r00 * cc + r01 * -ss;
          const nr01 = r00 * ss + r01 * cc;
          const nr10 = r10 * cc + r11 * -ss;
          const nr11 = r10 * ss + r11 * cc;
          r00 = nr00; r01 = nr01; r10 = nr10; r11 = nr11;
          const yx = r00 * vy + r01 * vx;
          const yy = r10 * vy + r11 * vx;
          vx += Math.sin(yx * i + tt) / i;
          vy += Math.sin(yy * i + tt) / i;
          const add = Math.pow(2, 0.5 - Math.hypot(px, py)) / (0.075 + Math.hypot(vx, vy));
          rr += ((Math.cos(tt + 0) + 1) / scale) * add;
          gg += ((Math.cos(tt + 0.9) + 1) / scale) * add;
          bb += ((Math.cos(tt + 1.5) + 1) / scale) * add;
        }

        rr = 1 - Math.exp(-Math.sqrt(Math.max(rr * rr * rr, 0)));
        gg = 1 - Math.exp(-Math.sqrt(Math.max(gg * gg * gg, 0)));
        bb = 1 - Math.exp(-Math.sqrt(Math.max(bb * bb * bb, 0)));
        const [tr, tg, tb] = hslToRgb((baseHue + hueShift * 0.6) % 360, 0.8, 0.58);
        rr = rr * 0.78 + (tr / 255) * 0.22 * rr;
        gg = gg * 0.78 + (tg / 255) * 0.22 * gg;
        bb = bb * 0.78 + (tb / 255) * 0.22 * bb;
        return [clamp01(rr), clamp01(gg), clamp01(bb), opacity];
      });
    },
    [runPixelPass, primaryColor, radius, speed, interferencePhase, interferenceCenter, interferenceGrain, detail, hueShift, opacity],
  );

  const renderFacet = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 2.4, (u, v, aspect, time) => {
        const x = (u - 0.5) * 2.0;
        const y = ((v - 0.5) / aspect) * 2.0;
        const zoom = 2.35 + (2.0 - radius * 2.0) * 1.35 + facetCore * 0.9;
        const qx = x * zoom;
        const qy = y * zoom;
        const ang = Math.atan2(qy, qx) + time * speed * 0.14 * (0.8 + facetFlow * 0.55);
        const rad = Math.hypot(qx, qy);
        const facets = Math.abs(Math.cos(ang * (6 + facetTwist * 10))) * Math.exp(-rad * (0.9 - facetFlow * 0.2));
        const caustic = Math.pow(Math.max(0, Math.sin(rad * (10 + facetCore * 8) - time * speed * 0.7)), 3);
        const edge = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(ang * (12 + facetTwist * 16)))), 6);
        const energy = (facets * 0.85 + caustic * 0.6 + edge * 0.8) * smoothstep(1.65, 0.02, Math.hypot(x, y));
        const [r1, g1, b1] = hslToRgb((baseHue + 8) % 360, 0.9, 0.56);
        const [r2, g2, b2] = hslToRgb((baseHue + 205) % 360, 0.88, 0.6);
        const mixT = 0.5 + 0.5 * Math.sin(ang * 1.8 + rad * 2.1);
        const tr = (r1 / 255) * (1 - mixT) + (r2 / 255) * mixT;
        const tg = (g1 / 255) * (1 - mixT) + (g2 / 255) * mixT;
        const tb = (b1 / 255) * (1 - mixT) + (b2 / 255) * mixT;
        return [clamp01(tr * energy), clamp01(tg * energy), clamp01(tb * energy), opacity];
      });
    },
    [runPixelPass, primaryColor, radius, speed, facetFlow, facetCore, facetTwist, opacity],
  );

  const renderRipple = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.2, (_u, _v, _aspect, time) => {
        const uvx = (_u - 0.5) * (cw / Math.max(ch, 1));
        const uvy = _v - 0.5;
        const d = Math.hypot(uvx, uvy);
        const freq = (8 + density * 0.08) * (0.5 + rippleFreq * 1.9);
        const phaseSpeed = time * speed * (1.2 + speed * 0.8) * (0.45 + ripplePhase * 1.35);
        const wave = Math.sin(freq * d - phaseSpeed);
        const vv = 0.5 + 0.5 * wave;
        const fade = smoothstep(1.0, 0.2, d * (0.7 + radius * 1.15) * (0.45 + rippleFalloff * 1.4));
        let r = 0.5 + 0.5 * Math.sin(time * speed + d * (6 + detail * 0.4));
        let g = 0.5 + 0.5 * Math.sin(time * speed + d * (6 + detail * 0.4) + 2);
        let b = 0.5 + 0.5 * Math.sin(time * speed + d * (6 + detail * 0.4) + 4);
        const gain = vv * fade * (0.72 + layers * 0.05);
        r *= gain;
        g *= gain;
        b *= gain;
        const tintMix = 0.1 + rippleChroma * 0.75;
        r = r * (1 - tintMix) + (parseInt(primaryColor.slice(1, 3), 16) / 255) * tintMix * r;
        g = g * (1 - tintMix) + (parseInt(primaryColor.slice(3, 5), 16) / 255) * tintMix * g;
        b = b * (1 - tintMix) + (parseInt(primaryColor.slice(5, 7), 16) / 255) * tintMix * b;
        return [clamp01(r), clamp01(g), clamp01(b), opacity];
      });
    },
    [runPixelPass, density, speed, radius, detail, layers, primaryColor, opacity, rippleFreq, rippleFalloff, rippleChroma, ripplePhase],
  );

  const renderTrifold = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.8, (u, v, _aspect, time) => {
        const seed = Math.sin(v + time * speed) * 0.5 + 0.5;
        let ar = Math.pow(seed, 2.0);
        let ag = Math.pow(seed, 1.5);
        let ab = Math.pow(seed, 1.8);
        const drift = (2 + (8 - 2) * fract(time / 8)) * (0.45 + trifoldDrift * 1.8);
        const iter = Math.max(4, Math.min(8, Math.round((5 + detail + layers * 0.4) * (0.5 + trifoldIter * 1.05))));
        const ipx = 1 / Math.max(1, cw);
        const ipy = 1 / Math.max(1, ch);

        for (let i = 0; i < iter; i++) {
          const j = i % 4;
          let ox = (Math.floor(j / 2) * 2 - 1);
          let oy = ((j % 2) * 2 - 1);
          const sx = ar * ag * drift - 1;
          const sy = ag * ab * drift - 1;
          ox *= Math.pow(2, sx);
          oy *= Math.pow(2, sy);
          const su = u + ox * ipx;
          const sv = v + oy * ipy;
          const n = Math.sin(sv + time * speed) * 0.5 + 0.5;
          let nr = ar + Math.pow(n, 2.0) * 0.1;
          let ng = ag + Math.pow(n, 1.5) * 0.1;
          let nb = ab + Math.pow(n, 1.8) * 0.1;
          const fold = 0.45 + trifoldFold * 0.95;
          nr = Math.abs(((nr + fold) % (2 * fold)) - fold);
          ng = Math.abs(((ng + fold) % (2 * fold)) - fold);
          nb = Math.abs(((nb + fold) % (2 * fold)) - fold);
          ar = nr;
          ag = ng;
          ab = nb;
        }

        const gate = clamp(0.72 + trifoldThreshold * 0.22, 0.6, 0.96);
        ar = Math.sqrt(smoothstep(gate, 1.0, clamp01(ar)));
        ag = Math.sqrt(smoothstep(gate, 1.0, clamp01(ag)));
        ab = Math.sqrt(smoothstep(gate, 1.0, clamp01(ab)));
        return [ar, ag, ab, opacity];
      });
    },
    [runPixelPass, speed, detail, layers, opacity, trifoldIter, trifoldDrift, trifoldFold, trifoldThreshold],
  );

  const renderPetalgrid = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.25, (u, v, aspect, time) => {
        let x = (u * 2 - 1) / aspect;
        let y = v * 2 - 1;
        x *= (10 + density * 0.16) * (0.5 + petalScale * 1.35);
        y *= (10 + density * 0.16) * (0.5 + petalScale * 1.35);
        x += Math.sin(y * (1.5 + petalDrift * 1.2) + time * speed) * (0.05 + petalDrift * 0.14);
        y += Math.cos(x * (1.2 + petalDrift * 1.1) - time * speed * 0.8) * (0.05 + petalDrift * 0.14);
        const idX = Math.floor(x);
        const idY = Math.floor(y);
        x = fract(x);
        y = fract(y);
        const basePetal = Math.sqrt(Math.max(1e-5, 10 * x * y * (1 - x) * (1 - y)));
        const ringPetal = Math.exp(-Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.24) * (11 + detail * 1.8));
        const d = basePetal * (1 - clamp01(petalShape - 0.25)) + ringPetal * clamp01(petalShape - 0.25);
        const dotId = idX * idX + idY * idY;
        const r = (1 + Math.sin(3 + dotId * 2 + time * speed * 4)) * d;
        const g = (1 + Math.sin(2 + dotId * 2 + time * speed * 4)) * d;
        const b = (1 + Math.sin(1 + dotId * 2 + time * speed * 4)) * d;
        const glow = 0.45 + petalGlow * 1.25;
        return [clamp01(Math.tanh(r * glow)), clamp01(Math.tanh(g * glow)), clamp01(Math.tanh(b * glow)), opacity];
      });
    },
    [runPixelPass, density, speed, opacity, detail, petalScale, petalShape, petalDrift, petalGlow],
  );

  const renderCellmarch = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 2.25, (u, v, aspect, time) => {
        const vx = ((u * 2 - 1) / aspect) * (0.55 + cellmarchZoom * 1.65);
        const vy = (v * 2 - 1) * (0.55 + cellmarchZoom * 1.65);
        let z = 0;
        let rr = 0;
        let gg = 0;
        const iter = Math.max(90, Math.min(200, Math.round((95 + detail * 22 + layers * 8) * (0.5 + cellmarchIter * 1.25))));
        for (let i = 0; i < iter; i++) {
          let px = (vx * z) / 20;
          let py = (vy * z) / 20;
          const pz = (z / 20) + time * speed * (8 + speed * 2) * (0.5 + cellmarchFlow * 1.4);
          const c0 = Math.cos(pz / 8 + 0);
          const c1 = Math.cos(pz / 8 + 11);
          const c2 = Math.cos(pz / 8 + 33);
          const c3 = Math.cos(pz / 8 + 0);
          const tx = px * c0 + py * c2 + Math.sin(pz + time + time + 0);
          const ty = px * c1 + py * c3 + Math.sin(pz + time + time + 2);
          px = Math.ceil(tx);
          py = Math.ceil(ty);
          py += z / 80;
          const d = Math.abs(4 - Math.hypot(px, py)) + 0.2;
          z += d;
          rr += Math.abs(Math.cos(pz + 9)) / d;
          gg += Math.abs(Math.cos(pz + 0)) / d;
        }
        rr = Math.tanh(rr / (200 - density * 1.2));
        gg = Math.tanh(gg / (200 - density * 1.2));
        const pb = parseInt(primaryColor.slice(5, 7), 16) / 255;
        const tint = clamp01(cellmarchTint);
        return [clamp01(rr * (1 - tint) + rr * pb * tint), clamp01(gg * (1 - tint) + gg * pb * tint), clamp01(pb * gg * tint), opacity];
      });
    },
    [runPixelPass, detail, layers, speed, density, opacity, primaryColor, cellmarchIter, cellmarchZoom, cellmarchFlow, cellmarchTint],
  );

  const renderPolarloom = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.9, (u, v, aspect, time) => {
        const x = (u - 0.5) * 2;
        const y = ((v - 0.5) / aspect) * 2;
        const a = (Math.atan2(y, x) + Math.PI) / TAU;
        const r = Math.hypot(x, y);
        const n = noise2(a * (2.2 + polarloomFlow * 2.1) - time * speed, r * (2.4 + polarloomFlow * 2.0) - time * speed);
        const uv2x = a * 2;
        const uv2y = (r * 0.2) * (0.5 + polarloomCore * 0.7 + n * 0.4) - time * speed * 0.4;
        let d = fbm2(uv2x * 2, uv2y * 2, 3, 2, 0.5);
        d = smoothstep(-0.5, 2, d);
        d = Math.pow(0.1 / Math.max(d, 1e-4), 2);
        const shift = polarloomTwist * 0.85;
        const cr = 0.5 + 0.5 * Math.sin(3 + smoothstep(0, 1, d) * 10 + time * speed + shift);
        const cg = 0.5 + 0.5 * Math.sin(2 + smoothstep(0, 1, d) * 10 + time * speed + shift * 0.5);
        const cb = 0.5 + 0.5 * Math.sin(1 + smoothstep(0, 1, d) * 10 + time * speed + shift * 1.3);
        return [Math.tanh(cr * d), Math.tanh(cg * d), Math.tanh(cb * d), opacity];
      });
    },
    [runPixelPass, speed, opacity, polarloomFlow, polarloomCore, polarloomTwist],
  );

  const renderSkylume = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 2.0, (u, v, _aspect, time) => {
        let r = 0.606 * (1 - v) + 0.007 * v;
        let g = 0.126 * (1 - v) + 0.011 * v;
        let b = 0.095 * (1 - v) + 0.035 * v;
        const nx = u * 2 - 1;
        const ny = v * 2 - 1;
        const tt = time * speed;
        const waveA = Math.sin(nx * (2.8 + skylumeAurora * 1.2) + tt * 1.8);
        const waveB = Math.sin(nx * (4.2 + skylumeAurora * 1.8) - tt * 1.2);
        const bandA = Math.exp(-Math.pow(ny + 0.12 + waveA * (0.15 + skylumeAurora * 0.14), 2) / (0.025 + skylumeAurora * 0.06));
        const bandB = Math.exp(-Math.pow(ny + 0.18 + waveB * (0.11 + skylumeAurora * 0.1), 2) / (0.03 + skylumeAurora * 0.06));
        const aurora = (bandA * 0.55 + bandB * 0.35) * (0.3 + skylumeAurora * 0.85);
        const sunGate = 1 - clamp(aurora * 0.85, 0, 0.62);
        r += aurora * 0.24;
        g += aurora * 0.56;
        b += aurora * 0.78;
        const stars = smoothstep(0.988 - skylumeStars * 0.04, 1.0, noise2(u * 420 + tt * 3, v * 420 - tt * 2));
        r += stars * 0.25;
        g += stars * 0.25;
        b += stars * 0.3;
        const ds = Math.hypot(u - 0.5, v - 0.25);
        const core = smoothstep(0.04, 0.0, ds);
        const glow1 = smoothstep(0.25, 0.05, ds);
        const glow2 = smoothstep(0.5, 0.15, ds);
        r += (1.0 * core * 1.5 + 1.0 * glow1 * 0.6 + 1.0 * glow2 * 0.25) * skylumeSun * sunGate;
        g += (0.8 * core * 1.5 + 0.5 * glow1 * 0.6 + 0.5 * glow2 * 0.25) * skylumeSun * sunGate;
        b += (0.2 * core * 1.5 + 0.1 * glow1 * 0.6 + 0.1 * glow2 * 0.25) * skylumeSun * sunGate;
        const depth = smoothstep(-0.55, 0.42, ny);
        r += (1 - depth) * 0.03;
        g += (1 - depth) * 0.04;
        b += (1 - depth) * 0.07;
        r = smoothstep(0, 1, Math.pow(clamp01(r), 1 / 2.2));
        g = smoothstep(0, 1, Math.pow(clamp01(g), 1 / 2.2));
        b = smoothstep(0, 1, Math.pow(clamp01(b), 1 / 2.2));
        return [r, g, b, opacity];
      });
    },
    [runPixelPass, speed, skylumeAurora, skylumeStars, skylumeSun, opacity],
  );

  const renderSpectra = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.35, (u, v, aspect, time) => {
        let x = (u * 2 - 1) * (0.9 + radius * 1.2) * (0.45 + spectraBands * 1.65);
        let y = ((v * 2 - 1) / aspect) * (0.9 + radius * 1.2) * (0.45 + spectraBands * 1.65);
        let rr = 0;
        let gg = 0;
        let bb = 0;
        let sgn = 1;
        const it = Math.max(4, Math.min(8, Math.round((4 + layers * 0.7 + detail * 0.35) * (0.55 + spectraBands * 1.05))));
        for (let i = 0; i < it; i++) {
          const d = Math.min(Math.abs(Math.abs(x) - 1), Math.abs(Math.abs(y) - 1));
          const a = Math.atan2(y, x) + Math.PI;
          rr += (0.5 + 0.5 * Math.cos(a + Math.sin(i) * time * speed + i * 2 + 0)) / (20 * d + 1);
          gg += (0.5 + 0.5 * Math.cos(a + Math.sin(i) * time * speed + i * 2 + 4)) / (20 * d + 1);
          bb += (0.5 + 0.5 * Math.cos(a + Math.sin(i) * time * speed + i * 2 + 2)) / (20 * d + 1);
          x += (0.2 + Math.cos(time + 3 * i * i + spectraShift)) * (0.8 + flowWarp * 0.6);
          const ang = i + 0.2 * (sgn * time + 0.4 * Math.sin(time)) * (0.35 + spectraSpin * 1.8);
          const nx = x * Math.cos(ang) - y * Math.sin(ang);
          const ny = x * Math.sin(ang) + y * Math.cos(ang);
          x = nx;
          y = ny;
          sgn *= -1;
        }
        const gain = 0.4 + spectraGlow * 1.25;
        return [clamp01(rr * gain), clamp01(gg * gain), clamp01(bb * gain), opacity];
      });
    },
    [runPixelPass, radius, layers, detail, speed, flowWarp, opacity, spectraBands, spectraShift, spectraSpin, spectraGlow],
  );

  const renderBoxray = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.25, (u, v, aspect, time) => {
        const x = (u - 0.5) * 2;
        const y = ((v - 0.5) / aspect) * 2;
        const spin = time * speed * 0.45 * (0.3 + boxraySpin * 1.9);
        const rx = Math.cos(spin);
        const ry = Math.sin(spin);
        const tile = 0.5 + boxrayTiles * 1.6;
        const sx = Math.abs((x * rx - y * ry) * tile);
        const sy = Math.abs((x * ry + y * rx) * tile);
        const face = smoothstep(0.85, 0.15, Math.max(sx, sy));
        const edge = smoothstep(0.22 * (0.35 + boxrayBevel * 1.35), 0.01, Math.abs(Math.max(sx, sy) - 0.5));
        const [tr, tg, tb] = hslToRgb((baseHue + hueShift * 0.8) % 360, 0.8, 0.6);
        const spec = Math.pow(clamp01(1 - Math.hypot(x, y)), 2 + detail) * (0.4 + boxrayShine * 1.6);
        return [
          clamp01((tr / 255) * (face * 0.65 + edge * 0.8 + spec * 0.35)),
          clamp01((tg / 255) * (face * 0.65 + edge * 0.8 + spec * 0.35)),
          clamp01((tb / 255) * (face * 0.65 + edge * 0.8 + spec * 0.35)),
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, detail, hueShift, opacity, boxrayTiles, boxrayBevel, boxrayShine, boxraySpin],
  );

  const renderVertex = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.7, (u, v, _aspect, time) => {
        const amount = 0.55 + vertexAmount * 1.4;
        const gx = Math.floor((u * (24 + density * 0.4)) * amount);
        const gy = Math.floor((v * (18 + density * 0.3)) * amount);
        const jitter = 0.35 + vertexJitter * 1.8;
        const xoff = Math.sin(time * speed + gy * 0.2) * 0.1 * jitter;
        const yoff = Math.sin(time * speed * 1.1 + gx * 0.3) * 0.2 * jitter;
        const uu = fract(u * (16 + layers * 2) * amount + xoff) - 0.5;
        const vv = fract(v * (12 + layers * 1.5) * amount + yoff) - 0.5;
        const point = smoothstep(0.28 * (0.35 + vertexSize * 1.8), 0.04, Math.max(Math.abs(uu), Math.abs(vv)));
        const hue = u * 0.1 + Math.sin(time * 1.3 + v * 20.0) * 0.05 + hueShift * 0.0015;
        const rr = 0.5 + 0.5 * Math.sin(TAU * hue + 0.0);
        const gg = 0.5 + 0.5 * Math.sin(TAU * hue + 2.094);
        const bb = 0.5 + 0.5 * Math.sin(TAU * hue + 4.188);
        const gain = 0.45 + vertexIntensity * 1.35;
        return [rr * point * gain, gg * point * gain, bb * point * gain, opacity];
      });
    },
    [runPixelPass, density, speed, layers, hueShift, opacity, vertexAmount, vertexSize, vertexJitter, vertexIntensity],
  );

  const renderHelix = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 2.2, (u, v, aspect, time) => {
        const x = (u * 2 - 1);
        const y = ((v * 2 - 1) / aspect);
        const ang = Math.atan2(y, x) + time * speed * 0.2 * (0.45 + helixMotion * 1.5);
        const rad = Math.hypot(x, y);
        const helix = Math.abs(rad - (0.55 + 0.16 * Math.sin((5 + helixSpiral * 4) * ang + time * speed * 1.4) + 0.12 * Math.sin((9 + helixSpiral * 5) * ang - time * speed * 0.8)));
        const width = 0.6 + helixWidth * 0.9;
        const wave = 0.35 + 0.35 * Math.sin(y * 1.6 - time * speed * 1.5) + 0.15 * Math.cos(rad * 6.0 + time * speed * 0.7);
        let dens = Math.exp(-(4.8 + width * 2.6) * helix) * Math.exp(-0.9 * Math.abs(y - wave));
        dens *= clamp01(0.6 + 0.6 * (Math.sin(x * 7.5 + Math.sin(y * 4.0 + time * speed)) * Math.sin(y * 6.0 - time * speed * 1.2)));
        const hue = 4 + ang * 0.5 + rad * 0.3 + time * speed * 0.2 + hueShift * 0.002;
        const rr = (0.55 + 0.45 * Math.cos(0 + hue)) * dens;
        const gg = (0.55 + 0.45 * Math.cos(2.1 + hue)) * dens;
        const bb = (0.55 + 0.45 * Math.cos(4.2 + hue)) * dens;
        const gain = 0.45 + helixGlow * 1.35;
        return [clamp01(rr * gain), clamp01(gg * gain), clamp01(bb * gain), opacity];
      });
    },
    [runPixelPass, speed, hueShift, opacity, helixSpiral, helixWidth, helixMotion, helixGlow],
  );

  const renderOrbital = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 2.3, (u, v, aspect, time) => {
        const x = (u * 2 - 1) / aspect;
        const y = v * 2 - 1;
        const rad = Math.hypot(x, y);
        const rings = Math.sin(rad * (32 + density * 0.3) * (0.45 + orbitalBands * 1.35) - time * speed * (1.1 + flowSteps * 0.6) * (0.5 + orbitalWarp * 1.2));
        const plasma = Math.sin(x * 8 + time * speed * (0.5 + orbitalWarp * 1.2)) * Math.cos(y * 7 - time * speed * 1.2 * (0.5 + orbitalWarp * 1.2));
        const val = clamp01((rings * 0.6 + plasma * 0.4) * 0.5 + 0.5);
        let rr = Math.tanh(val * 0.2 + 0.1);
        let gg = Math.tanh(val * 1.2);
        let bb = Math.tanh(val * 0.65 + 0.25);
        const tint = clamp01(orbitalBlend);
        const pr = parseInt(primaryColor.slice(1, 3), 16) / 255;
        const pg = parseInt(primaryColor.slice(3, 5), 16) / 255;
        const pb = parseInt(primaryColor.slice(5, 7), 16) / 255;
        rr = rr * (1 - tint) + rr * pr * tint;
        gg = gg * (1 - tint) + gg * pg * tint;
        bb = bb * (1 - tint) + bb * pb * tint;
        const gain = 0.45 + orbitalGlow * 1.35;
        return [rr * gain, gg * gain, bb * gain, opacity];
      });
    },
    [runPixelPass, density, speed, flowSteps, opacity, primaryColor, orbitalBands, orbitalWarp, orbitalBlend, orbitalGlow],
  );

  const renderMonopolar = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.9, (u, v, aspect, time) => {
        const x = (u * 2 - 1);
        const y = ((v * 2 - 1) / aspect);
        const a = Math.atan2(y, Math.abs(x));
        const l = Math.hypot(x, y);
        const n = fbm2(a * 2 * (0.45 + monopolarNoise * 1.5) - time * speed * 0.1, l * 2 * (0.45 + monopolarNoise * 1.5) - time * speed * 0.1, 6, 2, 0.5);
        const ax = Math.abs(x);
        const ay = Math.abs(y);
        let d = Math.hypot(ax + noise2(ax * (2.4 + monopolarNoise * 3.2) - time * speed * 0.5, ay * (1.2 + monopolarNoise * 2.2) - time * speed * 0.5), ay) - 0.3;
        d += n * smoothstep(0, 0.3, l) * 1.5;
        d = smoothstep(0, (0.15 + (1 - thickness) * 0.06) * (0.35 + monopolarEdge * 1.6), d);
        const mono = d;
        const glowD = Math.pow(0.1 / Math.max(d, 1e-4), 2);
        const cr = Math.sin(3 + glowD * 0.1 + time * speed) + 1.1;
        const cg = Math.sin(2 + glowD * 0.1 + time * speed) + 1.1;
        const cb = Math.sin(1 + glowD * 0.1 + time * speed) + 1.1;
        const gr = 1 - Math.exp(-cr * glowD * (0.45 + monopolarGlow * 1.5));
        const gg = 1 - Math.exp(-cg * glowD * (0.45 + monopolarGlow * 1.5));
        const gb = 1 - Math.exp(-cb * glowD * (0.45 + monopolarGlow * 1.5));
        const blend = clamp01(monopolarMix);
        return [
          clamp01(mono * (1 - blend) + gr * blend),
          clamp01(mono * (1 - blend) + gg * blend),
          clamp01(mono * (1 - blend) + gb * blend),
          opacity,
        ];
      });
    },
    [runPixelPass, speed, thickness, opacity, monopolarNoise, monopolarEdge, monopolarGlow, monopolarMix],
  );

  const renderGyroid = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.75, (u, v, aspect, time) => {
        const px = u * 2 - 1;
        const py = (v * 2 - 1) / aspect;
        const rdNorm = 1 / Math.max(1e-4, Math.hypot(px, py, 1));
        const rx = px * rdNorm;
        const ry = py * rdNorm;
        const rz = 1 * rdNorm;
        const gyScale = 0.8 + gyroidScale * 9.2;
        const tt = time * (0.5 + speed * 0.9);
        const spMul = 1.05 + radius * 0.95;
        const sx = rx * spMul;
        const sy = ry * spMul;
        const sz = rz * spMul;
        const gyroidAt = (x: number, y: number, z: number) => {
          const qx = x * gyScale;
          const qy = y * gyScale;
          const qz = z * gyScale;
          return (
            Math.sin(qx) * Math.cos(qz + tt) +
            Math.sin(qy) * Math.cos(qx + tt) +
            Math.sin(qz + tt) * Math.cos(qy + tt)
          ) / Math.max(gyScale, 1e-3);
        };
        const gy = gyroidAt(sx, sy, sz);
        const n = noise2(rx * 2 + tt * 0.35, ry * 2 - tt * 0.27);
        const gx = gyroidAt(sx + 0.02, sy, sz) - gy;
        const gyy = gyroidAt(sx, sy + 0.02, sz) - gy;
        const gz = gyroidAt(sx, sy, sz + 0.02) - gy;
        const invGN = 1 / Math.max(1e-4, Math.hypot(gx, gyy, gz));
        const nx = gx * invGN;
        const ny = gyy * invGN;
        const nz = gz * invGN;
        const fres = Math.max((-nx) * rx + (-ny) * ry + (-nz) * rz, 0);
        const glo = Math.pow(Math.max(1 - fres, 0), 1.2);
        const phase = gyroidPhase * 3.2 + gyroidTint * 0.003;
        const palT = Math.hypot(sx, sy, sz) * (0.7 + gyroidFrequency * 0.015);
        const colR = 0.5 + 0.5 * Math.cos(TAU * (0.5 * palT + phase));
        const colG = 0.5 + 0.5 * Math.cos(TAU * (0.0 * palT + phase));
        const colB = 0.5 + 0.5 * Math.cos(TAU * (1.0 * palT + phase));
        return [
          clamp01(Math.pow(clamp01(colR + gy * n * 0.1 + glo * 0.3), 2)),
          clamp01(Math.pow(clamp01(colG + gy * n * 0.1 + glo * 0.3), 2)),
          clamp01(Math.pow(clamp01(colB + gy * n * 0.1 + glo * 0.3), 2)),
          opacity,
        ];
      });
    },
    [runPixelPass, speed, radius, gyroidFrequency, gyroidScale, gyroidPhase, gyroidTint, opacity],
  );

  const renderFluxion = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const pr = parseInt(primaryColor.slice(1, 3), 16) / 255;
      const pg = parseInt(primaryColor.slice(3, 5), 16) / 255;
      const pb = parseInt(primaryColor.slice(5, 7), 16) / 255;
      runPixelPass(ctx, cw, ch, t, 2.1, (u, v, aspect, time) => {
        const px = u * 2 - 1;
        const py = (v * 2 - 1) / aspect;
        const rdNorm = 1 / Math.max(1e-4, Math.hypot(px, py, 1));
        const rx = px * rdNorm;
        const ry = py * rdNorm;
        const rz = 1 * rdNorm;
        const scale = 0.08 + fluxionScale * 0.9;
        const offset = clamp((fluxionOffset + 1) * 0.03, 0, 0.06);
        let qx = (0.6 * (rx - 5) - 7 * (time * 0.004)) * scale + 0.5;
        let qy = (0.6 * (ry + 2) - 7 * (time * 0.004)) * scale;
        let qz = (0.6 * rz - 7 * (time * 0.004)) * scale - time * 0.08 * (0.4 + speed * 0.9);
        const fbmVec = (x: number, y: number, z: number, off: number): [number, number, number] => (
          [
            noise2(x, y),
            noise2(y + off, z + off * 0.3),
            noise2(z + off * 4.9, x + off * 1.7),
          ]
        );
        for (let i = 0; i < 4; i++) {
          [qx, qy, qz] = fbmVec(qx, qy, qz, offset + i * 0.004);
        }
        const expo = 4 + fluxionRange * 1.8;
        let rr = Math.pow(clamp01(Math.sin(qx) * 0.4 + 0.79), expo);
        let gg = Math.pow(clamp01(Math.sin(qy) * 0.4 + 0.79), expo);
        let bb = Math.pow(clamp01(Math.sin(qz) * 0.4 + 0.79), expo);
        const rim = Math.pow(1 - Math.max(rz, 0), 2) * (0.2 + fluxionRim * 0.6);
        rr = clamp01(rr + rim);
        gg = clamp01(gg + rim);
        bb = clamp01(bb + rim);
        return [
          rr * (1 - 0.22) + rr * pr * 0.22,
          gg * (1 - 0.22) + gg * pg * 0.22,
          bb * (1 - 0.22) + bb * pb * 0.22,
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, fluxionRange, fluxionRim, fluxionScale, fluxionOffset, opacity],
  );

  const renderRelief = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const pr = parseInt(primaryColor.slice(1, 3), 16) / 255;
      const pg = parseInt(primaryColor.slice(3, 5), 16) / 255;
      const pb = parseInt(primaryColor.slice(5, 7), 16) / 255;
      runPixelPass(ctx, cw, ch, t, 1.45, (u, v, aspect, time) => {
        const px = u * 2 - 1;
        const py = (v * 2 - 1) / aspect;
        const rdNorm = 1 / Math.max(1e-4, Math.hypot(px, py, 1));
        const rx = px * rdNorm;
        const ry = py * rdNorm;
        const rz = 1 * rdNorm;
        const scale = 0.4 + reliefScale * 1.4;
        const warpX = fbm2(rx * 0.9 + time * 0.08, ry * 0.9 - time * 0.06, 3, 2, 0.5) - 0.5;
        const warpY = fbm2(ry * 0.85 - time * 0.07, rx * 0.85 + time * 0.05, 3, 2, 0.5) - 0.5;
        const wAmt = 0.12 + reliefRadius * 0.18;
        const uvx = rx + warpX * wAmt;
        const uvy = ry + warpY * wAmt;
        const n1 = noise2(uvx * scale, uvy * scale + time * speed * 0.4);
        const n2 = fbm2((uvx + rz * 0.4) * scale, (uvy - rz * 0.3) * scale + time * speed * 0.1, 4, 2, 0.5);
        const n = clamp(n1 * 0.55 + n2 * 0.75 - 0.18, 0, 1);
        let rr = n * 0.5 + 0.5 + rx * 0.2;
        let gg = n * 0.5 + 0.5 + ry * 0.2;
        let bb = n * 0.5 + 0.5 + rz * 0.2 + 1.0;
        const tintMix = clamp(0.18 + reliefTint * 0.0015, 0, 0.55);
        rr = rr * (1 - tintMix) + rr * pr * tintMix;
        gg = gg * (1 - tintMix) + gg * pg * tintMix;
        bb = bb * (1 - tintMix) + bb * pb * tintMix;
        const mask = smoothstep(1.08, 0.35, Math.hypot(px, py) * (0.8 + reliefRadius * 0.6));
        return [clamp01(rr * mask), clamp01(gg * mask), clamp01(bb * mask), opacity];
      });
    },
    [runPixelPass, primaryColor, speed, reliefRadius, reliefTint, reliefScale, opacity],
  );

  const renderLattice = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const pr = parseInt(primaryColor.slice(1, 3), 16) / 255;
      const pg = parseInt(primaryColor.slice(3, 5), 16) / 255;
      const pb = parseInt(primaryColor.slice(5, 7), 16) / 255;
      runPixelPass(ctx, cw, ch, t, 1.0, (u, v, aspect, time) => {
        const px = u * 2 - 1;
        const py = (v * 2 - 1) / aspect;
        let sx = px * (0.8 + latticeScale * 1.2);
        let sy = py * (0.8 + latticeScale * 1.2);
        const warpX = fbm2(sx * 0.85 + time * 0.09, sy * 0.85 - time * 0.08, 3, 2, 0.5) - 0.5;
        const warpY = fbm2(sy * 0.8 - time * 0.07, sx * 0.8 + time * 0.06, 3, 2, 0.5) - 0.5;
        const wAmt = 0.15 + latticeScale * 0.2;
        sx += warpX * wAmt;
        sy += warpY * wAmt;
        const size = 18 + latticeDensity * 1.4;
        const speedMul = 0.133 * (0.45 + speed);
        let x = fract(sx * size) * 2;
        let y = fract(sy * size) * 2;
        const jitter = (noise2(Math.floor(sx * size) * 0.35 + time * 0.04, Math.floor(sy * size) * 0.35 - time * 0.03) - 0.5) * 0.28;
        x += jitter;
        y -= jitter * 0.6;
        y = y * 1.5 + 0.5;
        x = x * 1.5 - 1;
        const base = Math.cos(x) * Math.sin(y) - 0.4;
        const nn = Math.abs(1 - noise2(sx * 1.2 + time * speedMul, sy * 1.2 - time * speedMul * 0.6) + 0.6);
        let patt = 1 - (1 - base) / Math.max(nn, 1e-3);
        patt = smoothstep(0.6, 0.61, patt);
        let rr = patt - 0.4;
        let gg = patt + 0.5;
        let bb = patt - 0.3;
        const tintMix = clamp(0.2 + latticeTint * 0.001, 0, 0.45);
        rr = rr * (1 - tintMix) + rr * pr * tintMix;
        gg = gg * (1 - tintMix) + gg * pg * tintMix;
        bb = bb * (1 - tintMix) + bb * pb * tintMix;
        const boxMask = smoothstep(1.12, 0.95, Math.max(Math.abs(px), Math.abs(py)));
        return [clamp01(rr * boxMask), clamp01(gg * boxMask), clamp01(bb * boxMask), opacity];
      });
    },
    [runPixelPass, primaryColor, speed, latticeScale, latticeDensity, latticeTint, opacity],
  );

  const renderFragments = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 2.2, (u, v, aspect, time) => {
        const px = (u * 2 - 1) / aspect;
        const py = v * 2 - 1;
        let z = 0;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        const iter = Math.max(12, Math.min(30, Math.round((16 + fragmentsDetail * 4 + fragmentsFolds * 2) * 0.78)));
        for (let i = 0; i < iter; i++) {
          const fi = i + 1;
          let qx = px * (1.0 + fragmentsScale * 1.2) * z;
          let qy = py * (1.0 + fragmentsScale * 1.2) * z;
          let qz = z - time * speed * (0.5 + fragmentsScale * 0.9);
          const foldIter = Math.max(3, Math.min(6, Math.round(3 + fragmentsFolds * 0.6 + fragmentsDetail * 0.2)));
          for (let k = 1; k <= foldIter; k++) {
            const dk = 3 + fragmentsScale * 1.6;
            qx += Math.sin((Math.round(qz * 30) / dk) * k + time * 0.25) / k;
            qy += Math.sin((Math.round(qx * 18) / dk) * k + time * 0.21 + 1.3) / k;
            qz += Math.sin((Math.round(qy * 20) / dk) * k + time * 0.19 + 2.4) / k;
          }
          const d = 0.003 + Math.abs(Math.hypot(qx, qy) - (1.4 + radius * 2.2) + Math.sin(qx + qy + qz)) / (6 + fragmentsDensity * 0.06 + fragmentsScale * 2);
          z += d;
          const pulse = 0.5 + 0.5 * Math.sin(fi * 0.3 + z + time + 6);
          const hue = (baseHue + 18 + fi * 4 + fragmentsDetail * 3 + hueShift * 0.2) % 360;
          const [tr, tg, tb] = hslToRgb(hue, 0.86, 0.62);
          const amp = pulse / Math.max(d, 1e-4);
          rr += (tr / 255) * amp;
          gg += (tg / 255) * amp;
          bb += (tb / 255) * amp;
        }
        const gain = 0.65 + fragmentsGlow * 1.15;
        let fr = Math.tanh(rr / 980 * gain);
        let fg = Math.tanh(gg / 980 * gain);
        let fb = Math.tanh(bb / 980 * gain);
        const r = Math.hypot(px, py);
        const centerDamp = smoothstep(0.12, 0.55, r);
        fr *= 0.62 + 0.38 * centerDamp;
        fg *= 0.62 + 0.38 * centerDamp;
        fb *= 0.62 + 0.38 * centerDamp;
        const edgeFill = smoothstep(0.22, 1.35, r);
        const haze = (0.8 + 0.2 * fbm2(px * 2.4 + time * 0.08, py * 2.4 - time * 0.08, 3, 2, 0.5)) * (0.035 + 0.05 * fragmentsGlow);
        const [tr, tg, tb] = hslToRgb((baseHue + 18 + hueShift * 0.2) % 360, 0.78, 0.62);
        fr = clamp01((fr + (tr / 255) * edgeFill * haze));
        fg = clamp01((fg + (tg / 255) * edgeFill * haze));
        fb = clamp01((fb + (tb / 255) * edgeFill * haze));
        return [fr, fg, fb, opacity];
      });
    },
    [runPixelPass, primaryColor, speed, radius, hueShift, opacity, fragmentsScale, fragmentsGlow, fragmentsDensity, fragmentsFolds, fragmentsDetail],
  );

  const renderArcloop = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.25, (u, v, _aspect, time) => {
        const x = clamp(u, 0.0001, 0.9999);
        const acx = Math.acos(1 - 2 * x) / Math.PI;
        const angle = Math.PI + (TAU - Math.PI) * x;
        const cx = 0.5 + 0.5 * Math.cos(angle);
        const cy = 0.5 + 0.5 * Math.sin(angle);
        const tt = 4 * time * speed * (0.45 + arcloopPhase * 0.9);
        const sweep = fract(acx * (6 + arcloopCount * 14) + tt);
        const pixel = 1.25 / Math.min(cw, ch);
        const bandDist = Math.abs(fract(sweep * 2) - 0.5);
        const bandW = 0.12 + pixel * (6 + arcloopCount * 2.5);
        const bands = 1 - smoothstep(0, bandW, bandDist);
        const radial = Math.hypot(u - cx, v - cy);
        const ringTarget = 0.08 + radius * 0.22;
        const ringW = Math.max(0.0018, pixel * (10 + arcloopDetail * 3.5));
        const ring = Math.exp(-Math.abs(radial - ringTarget) / ringW);
        const weave = 0.5 + 0.5 * Math.sin((v * (12 + arcloopDensity * 0.35) + tt * (1.1 + arcloopPhase * 1.2)) * (0.5 + layers * 0.08));
        const sweep2 = fract((1 - acx) * (4 + arcloopCount * 12) - tt * 0.7 + arcloopPhase);
        const bandDist2 = Math.abs(fract(sweep2 * 2) - 0.5);
        const bands2 = 1 - smoothstep(0, bandW * 1.08, bandDist2);
        const mono = clamp((bands * 0.65 + ring * 0.8) * (0.5 + weave * 0.7) + bands2 * 0.4, 0, 1);
        const hue = (baseHue + mono * 90 + hueShift * 0.7) % 360;
        const [tr, tg, tb] = hslToRgb(hue, 0.82, 0.62);
        const blend = 0.52 + arcloopChroma * 0.35;
        return [
          clamp01(mono * (1 - blend) + (tr / 255) * blend),
          clamp01(mono * (1 - blend) + (tg / 255) * blend),
          clamp01(mono * (1 - blend) + (tb / 255) * blend),
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, radius, hueShift, opacity, arcloopCount, arcloopPhase, arcloopChroma, arcloopDensity, arcloopDetail, layers],
  );

  const renderPulsebleed = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.8, (u, v, _aspect, time) => {
        let rr = 0;
        let gg = 0;
        let bb = 0;
        const count = Math.max(4, Math.min(8, Math.round(4 + pulsebleedCount * 0.8 + detail * 0.3)));
        for (let i = 1; i <= 8; i++) {
          if (i > count) break;
          const fi = i;
          const tt = time * fi * (0.28 + speed * 0.55);
          const cx = Math.abs(fract(tt * (0.5 + density * 0.04)) * 2 - 1);
          const cy = 0.5 + 0.5 * Math.sin(tt * (0.8 + pulsebleedSpread * 0.5) + fi);
          const dist = Math.hypot(u - cx, v - cy);
          const r1 = 0.08 + radius * 0.22;
          const r2 = r1 * (1.4 + pulsebleedGlow * 0.75);
          const in1 = smoothstep(r1, 0.0, dist);
          const in2 = smoothstep(r2, 0.0, dist) * 0.6;
          const pulse1 = 0.5 + 0.5 * Math.sin(time * (0.72 + pulsebleedPulse * 0.68) + fi * 0.7);
          const pulse2 = 0.5 + 0.5 * Math.sin(time * (0.96 + pulsebleedField * 0.74) + fi * 1.1 + 1.3);
          const hueA = (baseHue + fi * 20 + pulse1 * 18 + hueShift * 0.35) % 360;
          const hueB = (baseHue - fi * 12 + pulse2 * 22 + hueShift * 0.35) % 360;
          const [rA, gA, bA] = hslToRgb(hueA, 0.9, 0.62);
          const [rB, gB, bB] = hslToRgb(hueB, 0.9, 0.62);
          rr += ((rA / 255) * Math.pow(in1 * pulse1, 0.75) + (rB / 255) * Math.pow(in2 * pulse2, 0.75));
          gg += ((gA / 255) * Math.pow(in1 * pulse1, 0.75) + (gB / 255) * Math.pow(in2 * pulse2, 0.75));
          bb += ((bA / 255) * Math.pow(in1 * pulse1, 0.75) + (bB / 255) * Math.pow(in2 * pulse2, 0.75));
        }
        const gain = 1.1 + pulsebleedPulse * 0.8;
        return [Math.tanh(rr * gain), Math.tanh(gg * gain), Math.tanh(bb * gain), opacity];
      });
    },
    [runPixelPass, primaryColor, speed, radius, density, hueShift, opacity, detail, pulsebleedPulse, pulsebleedField, pulsebleedGlow, pulsebleedSpread, pulsebleedCount],
  );

  const renderIntersect = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      const [bgR, bgG, bgB] = hexToRgb01(normalizeThemeColorLiteral(bgColor));
      runPixelPass(ctx, cw, ch, t, 1.45, (u, v, aspect, time) => {
        const px = (u * 2 - 1) / aspect;
        const py = v * 2 - 1;
        const orbCount = Math.max(2, Math.min(6, Math.floor(2 + orbitalBands * 2.4)));
        const baseRadius = 0.16 + orbitalGlow * 0.06;
        const travel = 0.18 + orbitalWarp * 0.22;
        const motion = time * speed * (0.2 + orbitalWarp * 0.18);
        const edge = 0.012 + (2.4 - clamp(orbitalGlow, 0.2, 2.2)) * 0.004;

        let addR = 0;
        let addG = 0;
        let addB = 0;
        let coverage = 0;

        for (let i = 0; i < orbCount; i++) {
          const seed = i * 13.1;
          const rx = hash2(seed, 1.7);
          const ry = hash2(seed, 4.2);
          const cx = Math.sin(motion * (0.82 + rx * 0.7) + seed) * travel;
          const cy = Math.cos(motion * (0.73 + ry * 0.8) + seed * 1.3) * (travel * 0.7);
          const radiusNow = baseRadius * (0.82 + rx * 0.55 + 0.18 * Math.sin(time * 0.32 + seed));
          const dist = Math.hypot(px - cx, py - cy);
          const chroma = (0.55 + orbitalBlend * 0.9) * 0.018;
          const rMask = 1 - smoothstep(radiusNow - edge, radiusNow + edge, dist - chroma);
          const gMask = 1 - smoothstep(radiusNow - edge, radiusNow + edge, dist);
          const bMask = 1 - smoothstep(radiusNow - edge, radiusNow + edge, dist + chroma);
          const mask = 1 - smoothstep(radiusNow - edge, radiusNow + edge, dist);
          const hue = (baseHue + i * 61) % 360;
          const [tr, tg, tb] = hslToRgb(hue, 0.86, 0.62);
          addR += (tr / 255) * rMask;
          addG += (tg / 255) * gMask;
          addB += (tb / 255) * bMask;
          coverage += mask;
        }

        const sumR = clamp01(addR);
        const sumG = clamp01(addG);
        const sumB = clamp01(addB);
        const screenR = 1 - (1 - bgR) * (1 - sumR);
        const screenG = 1 - (1 - bgG) * (1 - sumG);
        const screenB = 1 - (1 - bgB) * (1 - sumB);
        const multR = bgR * (0.55 + sumR * 1.25);
        const multG = bgG * (0.55 + sumG * 1.25);
        const multB = bgB * (0.55 + sumB * 1.25);
        const overlap = clamp01((coverage - 1) * 0.7) * clamp01(orbitalBlend);
        const grainDrift = time * speed * 0.16;
        const grain = (noise2(px * 120 + grainDrift, py * 120 - grainDrift * 0.83) - 0.5) * 0.025;

        return [
          clamp01(screenR * (1 - overlap) + multR * overlap + grain),
          clamp01(screenG * (1 - overlap) + multG * overlap + grain),
          clamp01(screenB * (1 - overlap) + multB * overlap + grain),
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, bgColor, speed, opacity, orbitalBands, orbitalWarp, orbitalBlend, orbitalGlow],
  );

  const renderSwirlstack = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      runPixelPass(ctx, cw, ch, t, 1.9, (u, v, aspect, time) => {
        const px = (u * 2 - 1) / aspect;
        const py = v * 2 - 1;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        const layerTarget = Math.max(16, Math.min(36, Math.round(18 + swirlstackLayers * 5 + swirlstackDetail * 1.5)));
        for (let i = 0; i < layerTarget; i++) {
          const z = i * (0.08 + thickness * 0.03);
          let qx = px * (0.85 + radius * 1.35);
          let qy = py * (0.85 + radius * 1.35);
          qy += Math.sin(qx * (1.8 + swirlstackWarp * 1.2) + time * speed * (0.7 + speed * 0.9) + z) * 0.22;
          qx += Math.cos(qy * (1.5 + swirlstackWarp * 1.0) - time * speed * (0.6 + speed * 0.8) - z) * 0.14;
          qx += Math.sin(time + qy * (3.2 + swirlstackDetail * 0.4) + z) * 0.06;
          qy += Math.cos(time + qx * (3.0 + swirlstackDetail * 0.35) + z) * 0.06;
          const shell = Math.exp(-Math.abs(Math.hypot(qx, qy) - (0.58 + 0.22 * Math.sin(z * 1.8 + time * 0.4))) * (8 + swirlstackDensity * 0.25));
          const wave = 0.5 + 0.5 * Math.cos((qx + qy) * (10 + swirlstackDensity * 0.1) + z * 3 + time);
          const a = shell * (0.2 + wave * 0.8) * (0.04 + swirlstackGlow * 0.06);
          rr += (0.5 + 0.5 * Math.cos(z * 1.7 + time * 0.35 + 0.0)) * a;
          gg += (0.5 + 0.5 * Math.cos(z * 1.7 + time * 0.35 + 2.0)) * a;
          bb += (0.5 + 0.5 * Math.cos(z * 1.7 + time * 0.35 + 4.0)) * a;
        }
        const gain = 2 + swirlstackGlow * 2;
        return [Math.tanh(rr * gain), Math.tanh(gg * gain), Math.tanh(bb * gain), opacity];
      });
    },
    [runPixelPass, speed, radius, thickness, opacity, swirlstackWarp, swirlstackGlow, swirlstackDensity, swirlstackLayers, swirlstackDetail],
  );

  const renderWaveblend = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const [pr, pg, pb] = hexToRgb01(primaryColor);
      runPixelPass(ctx, cw, ch, t, 1.3, (u, v, aspect, time) => {
        const x = ((u * 2 - 1) / aspect) * (1.2 + radius * 1.4);
        const y = (v * 2 - 1) * (1.2 + radius * 1.4);
        const tt = time * speed * 0.5 * (0.55 + speed * 1.1);
        const pattern1 = Math.sin(x * (2 + waveblendFreq * 3) + tt * (1 + waveblendPulse * 0.9));
        const pattern2 = Math.sin(y * (0.5 + waveblendFreq * 2) + tt * (0.7 + waveblendPulse * 0.6));
        const pattern3 = Math.sin(Math.hypot(x, y) * (18 + waveblendDensity * 0.3) + tt * (1.2 + waveblendSwirl * 1.2));
        const combined = pattern1 + pattern2 + pattern3 + waveblendBias;
        const energy = 0.5 + 0.5 * Math.sin(1.3 * combined + 5 * tt);
        const turbulence = 0.5 + 0.5 * Math.sin((pattern1 - pattern2) * 1.8 + pattern3 * 0.7);
        const blend = clamp01(energy * (0.72 + turbulence * 0.28));
        const mr = 0.0 * 0.78;
        const mg = 0.4 * 0.78;
        const mb = 0.5 * 0.78;
        const sr = (0.92 * 0.48 + pr * 0.52);
        const sg = (1.06 * 0.48 + pg * 0.52);
        const sb = (0.92 * 0.48 + pb * 0.52);
        let rr = mr * (1 - blend) + sr * blend;
        let gg = mg * (1 - blend) + sg * blend;
        let bb = mb * (1 - blend) + sb * blend;
        const pulseDrive = Math.abs(waveblendBias) * 0.45 + waveblendPulse * 0.3;
        rr *= 0.88 + 0.26 * energy;
        gg *= 0.88 + 0.26 * energy;
        bb *= 0.88 + 0.26 * energy;
        rr = 1 - Math.exp(-rr * (1.12 + pulseDrive));
        gg = 1 - Math.exp(-gg * (1.12 + pulseDrive));
        bb = 1 - Math.exp(-bb * (1.12 + pulseDrive));
        const gamma = 0.92 + (1 - thickness) * 0.2;
        return [Math.pow(clamp01(rr), gamma), Math.pow(clamp01(gg), gamma), Math.pow(clamp01(bb), gamma), opacity];
      });
    },
    [runPixelPass, primaryColor, speed, radius, thickness, opacity, waveblendFreq, waveblendPulse, waveblendSwirl, waveblendBias, waveblendDensity],
  );

  const renderBleedfield = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      const baseHue = hexToHue(primaryColor);
      runPixelPass(ctx, cw, ch, t, 2.3, (u, v, aspect, time) => {
        const px = (u * 2 - 1) / aspect;
        const py = v * 2 - 1;
        let trans = 1;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        const stepTarget = Math.max(8, Math.min(18, Math.round((10 + bleedfieldDetail * 2 + layers * 1.5) * 0.75)));
        const bleedTarget = Math.max(3, Math.min(8, Math.round(3 + layers * 0.9 + bleedfieldBands * 1.6)));
        for (let si = 0; si < stepTarget; si++) {
          const z = si * 0.42;
          let densityAcc = 0;
          let cr = 0;
          let cg = 0;
          let cb = 0;
          let wsum = 0;
          for (let bi = 0; bi < bleedTarget; bi++) {
            const seed = bi * 17.13;
            const cx = Math.sin(seed * 1.1) * (1.8 + bleedfieldWarp * 1.2);
            const cy = Math.sin(seed * 1.3 + time * 0.6) * (0.8 + bleedfieldWarp * 0.7);
            const cz = Math.cos(seed * 1.2) * (1.6 + bleedfieldWarp * 1.1) + time * 0.22;
            const lpX = px * 1.3 - cx;
            const lpY = py * 1.3 - cy;
            const lpZ = z - cz;
            const size = 0.45 + 0.25 * Math.sin(time * (0.6 + speed * 0.6) + seed) + bleedfieldBands * 0.32;
            const n = (noise2(lpX * 2.2 + seed, lpY * 2.2 - lpZ * 1.7 + time * 0.3) - 0.5) * (0.45 + bleedfieldWarp * 0.45);
            const d = Math.hypot(lpX, lpY, lpZ) - size + n;
            const den = smoothstep(0.35, -0.55, d);
            const hue = (baseHue + bi * 30 + n * 36 + hueShift * 0.25) % 360;
            const [tr, tg, tb] = hslToRgb(hue, 0.82, 0.62);
            densityAcc += den;
            cr += (tr / 255) * den;
            cg += (tg / 255) * den;
            cb += (tb / 255) * den;
            wsum += den;
          }
          const densityStep = clamp01(densityAcc * 0.32);
          const tintR = wsum > 1e-4 ? cr / wsum : 1;
          const tintG = wsum > 1e-4 ? cg / wsum : 1;
          const tintB = wsum > 1e-4 ? cb / wsum : 1;
          const depthFade = Math.exp(-si * (0.08 + bleedfieldBands * 0.02));
          const lit = (0.55 + bleedfieldGlow * 0.95) * densityStep * (0.78 + 0.47 * depthFade);
          rr += tintR * lit * trans * 0.45;
          gg += tintG * lit * trans * 0.45;
          bb += tintB * lit * trans * 0.45;
          trans *= 1 - densityStep * 0.4;
          if (trans < 0.01) break;
        }
        rr = Math.tanh(rr * (1.2 + bleedfieldGlow * 1.2));
        gg = Math.tanh(gg * (1.2 + bleedfieldGlow * 1.2));
        bb = Math.tanh(bb * (1.2 + bleedfieldGlow * 1.2));
        const luma = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
        rr = (luma * (1 - (1.03 + bleedfieldBands * 0.07)) + rr * (1.03 + bleedfieldBands * 0.07));
        gg = (luma * (1 - (1.03 + bleedfieldBands * 0.07)) + gg * (1.03 + bleedfieldBands * 0.07));
        bb = (luma * (1 - (1.03 + bleedfieldBands * 0.07)) + bb * (1.03 + bleedfieldBands * 0.07));
        rr = Math.pow(clamp01(rr), 0.88);
        gg = Math.pow(clamp01(gg), 0.88);
        bb = Math.pow(clamp01(bb), 0.88);
        const mixAmount = clamp01(bleedfieldBlend * 0.6);
        const [pr, pg, pb] = hexToRgb01(primaryColor);
        return [
          rr * (1 - mixAmount) + rr * pr * mixAmount,
          gg * (1 - mixAmount) + gg * pg * mixAmount,
          bb * (1 - mixAmount) + bb * pb * mixAmount,
          opacity,
        ];
      });
    },
    [runPixelPass, primaryColor, speed, hueShift, opacity, layers, bleedfieldBands, bleedfieldWarp, bleedfieldBlend, bleedfieldGlow, bleedfieldDetail],
  );

  const renderFrame = useCallback(
    (ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
      switch (novaType) {
        case 'neonflow':
          renderNeonflow(ctx, cw, ch, t);
          break;
        case 'plasma':
          renderPlasma(ctx, cw, ch, t);
          break;
        case 'gradient':
          renderGradient(ctx, cw, ch, t);
          break;
        case 'chladni':
          renderChladni(ctx, cw, ch, t);
          break;
        case 'caustic':
          renderCaustic(ctx, cw, ch, t);
          break;
        case 'reactor':
          renderReactor(ctx, cw, ch, t);
          break;
        case 'inversion':
          renderInversion(ctx, cw, ch, t);
          break;
        case 'ramp':
          renderRamp(ctx, cw, ch, t);
          break;
        case 'haloring':
          renderHaloring(ctx, cw, ch, t);
          break;
        case 'xorfield':
          renderXorfield(ctx, cw, ch, t);
          break;
        case 'sunveil':
          renderSunveil(ctx, cw, ch, t);
          break;
        case 'polaris':
          renderPolaris(ctx, cw, ch, t);
          break;
        case 'flarecore':
          renderFlarecore(ctx, cw, ch, t);
          break;
        case 'interference':
          renderInterference(ctx, cw, ch, t);
          break;
        case 'facet':
          renderFacet(ctx, cw, ch, t);
          break;
        case 'ripple':
          renderRipple(ctx, cw, ch, t);
          break;
        case 'trifold':
          renderTrifold(ctx, cw, ch, t);
          break;
        case 'petalgrid':
          renderPetalgrid(ctx, cw, ch, t);
          break;
        case 'cellmarch':
          renderCellmarch(ctx, cw, ch, t);
          break;
        case 'polarloom':
          renderPolarloom(ctx, cw, ch, t);
          break;
        case 'skylume':
          renderSkylume(ctx, cw, ch, t);
          break;
        case 'spectra':
          renderSpectra(ctx, cw, ch, t);
          break;
        case 'boxray':
          renderBoxray(ctx, cw, ch, t);
          break;
        case 'vertex':
          renderVertex(ctx, cw, ch, t);
          break;
        case 'helix':
          renderHelix(ctx, cw, ch, t);
          break;
        case 'orbital':
          renderOrbital(ctx, cw, ch, t);
          break;
        case 'monopolar':
          renderMonopolar(ctx, cw, ch, t);
          break;
        case 'fragments':
          renderFragments(ctx, cw, ch, t);
          break;
        case 'arcloop':
          renderArcloop(ctx, cw, ch, t);
          break;
        case 'pulsebleed':
          renderPulsebleed(ctx, cw, ch, t);
          break;
        case 'swirlstack':
          renderSwirlstack(ctx, cw, ch, t);
          break;
        case 'waveblend':
          renderWaveblend(ctx, cw, ch, t);
          break;
        case 'bleedfield':
          renderBleedfield(ctx, cw, ch, t);
          break;
        case 'gyroid':
          renderGyroid(ctx, cw, ch, t);
          break;
        case 'fluxion':
          renderFluxion(ctx, cw, ch, t);
          break;
        case 'relief':
          renderRelief(ctx, cw, ch, t);
          break;
        case 'lattice':
          renderLattice(ctx, cw, ch, t);
          break;
        case 'wavefield':
          renderWaveblend(ctx, cw, ch, t);
          break;
        case 'diamondscope':
          renderFacet(ctx, cw, ch, t);
          break;
        case 'strata':
          renderSpectra(ctx, cw, ch, t);
          break;
        case 'harmonic':
          renderSunveil(ctx, cw, ch, t);
          break;
        case 'intersect':
          renderIntersect(ctx, cw, ch, t);
          break;
      }
    },
    [
      novaType,
      renderNeonflow,
      renderPlasma,
      renderGradient,
      renderChladni,
      renderCaustic,
      renderReactor,
      renderInversion,
      renderRamp,
      renderHaloring,
      renderXorfield,
      renderSunveil,
      renderPolaris,
      renderFlarecore,
      renderInterference,
      renderFacet,
      renderRipple,
      renderTrifold,
      renderPetalgrid,
      renderCellmarch,
      renderPolarloom,
      renderSkylume,
      renderSpectra,
      renderRelief,
      renderBoxray,
      renderVertex,
      renderHelix,
      renderOrbital,
      renderMonopolar,
      renderFragments,
      renderArcloop,
      renderPulsebleed,
      renderSwirlstack,
      renderWaveblend,
      renderBleedfield,
      renderGyroid,
      renderFluxion,
      renderLattice,
      renderWaveblend,
      renderFacet,
      renderSpectra,
      renderSunveil,
      renderIntersect,
    ],
  );

  const TARGET_FRAME_MS = 22; // 45fps target in preview; upscale quality when paused/exporting.
  useEffect(() => {
    if (!isAnimationVisible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTs = 0;
    let lastDrawTs = 0;
    let avgRenderMs = 18;
    const animate = (ts: number) => {
      const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;

      if (isPlaying) timeRef.current += dt;

      const elapsedSinceDraw = ts - lastDrawTs;
      const backendPenalty = renderBackendRef.current === 'error' ? 10 : 0;
      const drawInterval = isPlaying ? TARGET_FRAME_MS + perfPenaltyRef.current * 14 + backendPenalty : 220;
      const shouldDraw = elapsedSinceDraw >= drawInterval || lastDrawTs === 0;

      if (shouldDraw) {
        lastDrawTs = ts;
        const tRaw = timeRef.current;
        const phase = (tRaw * speed) % 1;
        const easedPhase = applyEasing(phase, easingPreset);
        const easedT = (Math.floor(tRaw * speed) + easedPhase) / Math.max(speed, 0.0001);
        const t = easingPreset === 'linear' ? tRaw : easedT;

        const dpr = getPreviewDpr();
        const cw = canvas.width / dpr;
        const ch = canvas.height / dpr;
        const dprBoost = 1 + (dpr - 1) * 0.55;
        const motionFactor = isPlaying ? 1 - perfPenaltyRef.current * 0.36 : 1 - perfPenaltyRef.current * 0.14;
        const minScale = getNovaEffectScaleFloor(novaType);
        const maxScale = isPlaying ? 1.2 : 1.42;
        renderScaleRef.current = clamp(dprBoost * motionFactor, minScale, maxScale);

        const renderStart = performance.now();
        const usedGpu = renderWebGLFrame(ctx, cw, ch, t, dpr, renderScaleRef.current);
        if (!usedGpu) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = bgColorRef.current;
          ctx.fillRect(0, 0, cw, ch);
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.font = `${Math.max(12, Math.round(cw * 0.015))}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(webglError || 'WebGL unavailable for this effect.', cw / 2, ch / 2);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          perfPenaltyRef.current = clamp(perfPenaltyRef.current + 0.04, 0, 2.8);
        }

        const renderMs = performance.now() - renderStart;
        avgRenderMs = avgRenderMs * 0.86 + renderMs * 0.14;
        if (usedGpu) avgRenderMs = Math.min(avgRenderMs, 14);
        const overload = Math.max(0, (avgRenderMs - 18) / 8.5);
        const underload = Math.max(0, (18 - avgRenderMs) / 20);
        const recovery = isPlaying ? 0.012 : 0.045;
        perfPenaltyRef.current = clamp(
          perfPenaltyRef.current * 0.9 + overload * 0.24 - underload * 0.06 - recovery,
          0,
          2.8,
        );
      } else {
        perfPenaltyRef.current = clamp(perfPenaltyRef.current - 0.02, 0, 2.8);
      }

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isAnimationVisible, isPlaying, speed, easingPreset, novaType, renderWebGLFrame, webglError]);

  const exportCanvas = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (exportFormat === 'webm') {
      setExportingVideo(true);
      try {
        const stream = canvas.captureStream(30);
        const qualityMult = WEBM_QUALITY_OPTIONS.find((option) => option.id === webmQualityPreset)?.bitrateMult ?? 1;
        const targetBitrate = Math.round(clamp(webmBitrateMbps, 2, 40) * 1_000_000 * qualityMult);
        const recorder = new MediaRecorder(stream, {
          mimeType: 'video/webm;codecs=vp9',
          videoBitsPerSecond: targetBitrate,
        });
        const chunks: Blob[] = [];

        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `nova-${novaType}.webm`;
          a.click();
          URL.revokeObjectURL(url);
          exportProgress.finish();
          setExportingVideo(false);
        };

        exportProgress.start();
        recorder.start(100);
        await new Promise((r) => setTimeout(r, 5000));
        recorder.stop();
      } catch (err) {
        warnRuntime('nova-export', 'Video export failed:', err);
        exportProgress.cancel();
        setExportingVideo(false);
      }
      return;
    }

    const mime = exportFormat === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-${novaType}.${exportFormat}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copyFrameToClipboard = useCallback(async () => {
    const canvas = canvasRef.current;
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

  const zoomUiValue = clamp(1.6 - radius, 0.1, 1.6);
  const setZoomUiValue = (next: number) => {
    setRadius(clamp(1.6 - next, 0, 1.5));
  };
  const canvasGap = 14;
  const canvasLeftGap = 0;
  const panelWidth = 350;
  const canvasRightInset = panelOpen ? canvasGap + panelWidth + canvasGap : canvasGap;

  const effectSliders: NovaEffectSlider[] = (() => {
    const semanticUnitPattern = /(scale|detail|glow)/i;
    const s = (
      id: string,
      label: string,
      value: number,
      onValueChange: (next: number) => void,
      min: number,
      max: number,
      step = 0.02,
    ): NovaEffectSlider => {
      const useUnitScale = semanticUnitPattern.test(id) || semanticUnitPattern.test(label);
      if (!useUnitScale) {
        return { id, label, value, onValueChange, min, max, step };
      }
      const range = Math.max(1e-6, max - min);
      return {
        id,
        label,
        value: clamp01((value - min) / range),
        onValueChange: (next) => onValueChange(clamp(min + clamp01(next) * range, min, max)),
        min: 0,
        max: 1,
        step: 0.01,
      };
    };

    switch (novaType) {
      case 'neonflow':
        return [
          s('flowWarp', 'domain warp', flowWarp, setFlowWarp, 0.2, 2.0, 0.05),
          s('flowGlow', 'glow gain', flowGlow, setFlowGlow, 0, 1.5, 0.05),
          s('flowSteps', 'line steps', flowSteps, setFlowSteps, 0.4, 2, 0.05),
          s('flowSpread', 'spread', flowSpread, setFlowSpread, 0.2, 1.8, 0.05),
          s('density', 'line density', density, setDensity, 8, 42, 1),
          s('layers', 'vortex layers', layers, setLayers, 1, 7, 1),
        ];
      case 'plasma':
        return [
          s('plasmaFreq', 'frequency', plasmaFreq, setPlasmaFreq, 0.4, 2.5, 0.05),
          s('plasmaPulse', 'pulse', plasmaPulse, setPlasmaPulse, 0.2, 2, 0.05),
          s('plasmaSwirl', 'swirl', plasmaSwirl, setPlasmaSwirl, 0, 1.5, 0.05),
          s('plasmaBias', 'bias', plasmaBias, setPlasmaBias, -1, 1, 0.02),
        ];
      case 'gradient':
        return [
          s('gradBalance', 'balance', gradBalance, setGradBalance, -0.6, 0.6, 0.02),
          s('gradWarp', 'warp', gradWarp, setGradWarp, 0.1, 2.2, 0.05),
          s('gradRotation', 'rotation', gradRotation, setGradRotation, 0, 1.5, 0.05),
          s('gradGrain', 'film grain', gradGrain, setGradGrain, 0, 0.25, 0.01),
        ];
      case 'chladni':
        return [
          s('chladniModeA', 'mode A', chladniModeA, setChladniModeA, 2, 12, 0.2),
          s('chladniModeB', 'mode B', chladniModeB, setChladniModeB, 2, 12, 0.2),
          s('chladniMix', 'mode mix', chladniMix, setChladniMix, 0, 1, 0.02),
          s('chladniSharp', 'edge sharp', chladniSharp, setChladniSharp, 0.05, 1, 0.02),
        ];
      case 'caustic':
        return [
          s('causticScale', 'scale', causticScale, setCausticScale, 0.8, 4, 0.05),
          s('causticWarp', 'water warp', causticWarp, setCausticWarp, 0.1, 2, 0.05),
          s('causticChroma', 'chroma', causticChroma, setCausticChroma, 0, 1.2, 0.02),
          s('causticBright', 'brightness', causticBright, setCausticBright, 0.2, 2, 0.05),
        ];
      case 'reactor':
        return [
          s('reactorZoom', 'zoom', reactorZoom, setReactorZoom, 0.4, 2, 0.05),
          s('reactorWarp', 'domain warp', reactorWarp, setReactorWarp, 0.1, 1.4, 0.05),
          s('reactorEnergy', 'energy', reactorEnergy, setReactorEnergy, 0.4, 2.5, 0.05),
          s('reactorExposure', 'exposure', reactorExposure, setReactorExposure, 0.4, 2.5, 0.05),
        ];
      case 'inversion':
        return [
          s('inversionFold', 'fold', inversionFold, setInversionFold, 0.4, 2.2, 0.05),
          s('inversionSteps', 'frequency', inversionSteps, setInversionSteps, 0.2, 2, 0.05),
          s('inversionTurb', 'turbulence', inversionTurb, setInversionTurb, 0.1, 2, 0.05),
          s('inversionFlare', 'color flare', inversionFlare, setInversionFlare, 0.2, 2, 0.05),
        ];
      case 'ramp':
        return [
          s('rampCount', 'band sets', rampCount, setRampCount, 1, 7, 1),
          s('rampAdvection', 'advection', rampAdvection, setRampAdvection, 0, 1.5, 0.05),
          s('rampSharp', 'band sharp', rampSharp, setRampSharp, 0.1, 1.2, 0.02),
          s('rampRazor', 'razor', rampRazor, setRampRazor, 0, 1.5, 0.02),
        ];
      case 'haloring':
        return [
          s('haloSamples', 'samples', haloSamples, setHaloSamples, 0.1, 1, 0.02),
          s('haloRadius', 'radius', haloRadius, setHaloRadius, 0.1, 1.2, 0.02),
          s('haloRows', 'rows', haloRows, setHaloRows, 0.1, 1, 0.02),
          s('haloPhase', 'phase', haloPhase, setHaloPhase, 0, 1.4, 0.02),
        ];
      case 'xorfield':
        return [
          s('xorPulse', 'pulse', xorPulse, setXorPulse, 0.2, 1.6, 0.02),
          s('xorFold', 'fold', xorFold, setXorFold, 0.1, 1.4, 0.02),
          s('xorOrbit', 'orbit', xorOrbit, setXorOrbit, 0.1, 1.5, 0.02),
          s('density', 'field density', density, setDensity, 8, 42, 1),
        ];
      case 'sunveil':
        return [
          s('sunveilAurora', 'aurora', sunveilAurora, setSunveilAurora, 0.1, 1.4, 0.02),
          s('sunveilStars', 'stars', sunveilStars, setSunveilStars, 0, 1.2, 0.02),
          s('sunveilSun', 'sun gain', sunveilSun, setSunveilSun, 0.2, 1.5, 0.02),
        ];
      case 'polaris':
        return [
          s('polarFlow', 'flow', polarFlow, setPolarFlow, 0.1, 1.3, 0.02),
          s('polarCore', 'core', polarCore, setPolarCore, 0.2, 1.4, 0.02),
          s('polarTwist', 'twist', polarTwist, setPolarTwist, 0.1, 1.4, 0.02),
        ];
      case 'flarecore':
        return [
          s('flarecorePulse', 'pulse', flarecorePulse, setFlarecorePulse, 0.2, 1.6, 0.02),
          s('flarecoreFold', 'fold', flarecoreFold, setFlarecoreFold, 0.1, 1.4, 0.02),
          s('flarecoreOrbit', 'orbit', flarecoreOrbit, setFlarecoreOrbit, 0.1, 1.5, 0.02),
          s('flarecoreLayers', 'flare layers', flarecoreLayers, setFlarecoreLayers, 1, 7, 1),
        ];
      case 'interference':
        return [
          s('interferencePhase', 'phase warp', interferencePhase, setInterferencePhase, 0.1, 1.4, 0.02),
          s('interferenceGrain', 'grain', interferenceGrain, setInterferenceGrain, 0, 1.2, 0.02),
          s('interferenceCenter', 'center gain', interferenceCenter, setInterferenceCenter, 0.2, 1.5, 0.02),
        ];
      case 'facet':
        return [
          s('facetFlow', 'flow', facetFlow, setFacetFlow, 0.1, 1.3, 0.02),
          s('facetCore', 'core', facetCore, setFacetCore, 0.2, 1.4, 0.02),
          s('facetTwist', 'twist', facetTwist, setFacetTwist, 0.1, 1.4, 0.02),
        ];
      case 'ripple':
        return [
          s('rippleFreq', 'ripple freq', rippleFreq, setRippleFreq, 0.2, 2.2, 0.02),
          s('rippleFalloff', 'falloff', rippleFalloff, setRippleFalloff, 0.2, 2.2, 0.02),
          s('rippleChroma', 'chroma mix', rippleChroma, setRippleChroma, 0, 1.2, 0.02),
          s('ripplePhase', 'phase speed', ripplePhase, setRipplePhase, 0.2, 2.2, 0.02),
        ];
      case 'trifold':
        return [
          s('trifoldIter', 'iterations', trifoldIter, setTrifoldIter, 0.2, 2.2, 0.02),
          s('trifoldDrift', 'drift', trifoldDrift, setTrifoldDrift, 0.2, 2.2, 0.02),
          s('trifoldFold', 'fold', trifoldFold, setTrifoldFold, 0.2, 2.2, 0.02),
          s('trifoldThreshold', 'threshold', trifoldThreshold, setTrifoldThreshold, 0.2, 1.2, 0.02),
        ];
      case 'petalgrid':
        return [
          s('petalScale', 'petal scale', petalScale, setPetalScale, 0.2, 2.2, 0.02),
          s('petalShape', 'shape blend', petalShape, setPetalShape, 0.2, 1.8, 0.02),
          s('petalDrift', 'drift', petalDrift, setPetalDrift, 0, 1.8, 0.02),
          s('petalGlow', 'glow', petalGlow, setPetalGlow, 0.2, 2.2, 0.02),
        ];
      case 'cellmarch':
        return [
          s('cellmarchIter', 'step count', cellmarchIter, setCellmarchIter, 0.2, 2.2, 0.02),
          s('cellmarchZoom', 'zoom', cellmarchZoom, setCellmarchZoom, 0.2, 2.2, 0.02),
          s('cellmarchFlow', 'flow speed', cellmarchFlow, setCellmarchFlow, 0.2, 2.2, 0.02),
          s('cellmarchTint', 'tint mix', cellmarchTint, setCellmarchTint, 0, 1, 0.02),
        ];
      case 'polarloom':
        return [
          s('polarloomFlow', 'flow', polarloomFlow, setPolarloomFlow, 0.1, 1.3, 0.02),
          s('polarloomCore', 'core', polarloomCore, setPolarloomCore, 0.2, 1.4, 0.02),
          s('polarloomTwist', 'twist', polarloomTwist, setPolarloomTwist, 0.1, 1.4, 0.02),
        ];
      case 'skylume':
        return [
          s('skylumeAurora', 'aurora', skylumeAurora, setSkylumeAurora, 0.1, 1.4, 0.02),
          s('skylumeStars', 'stars', skylumeStars, setSkylumeStars, 0, 1.2, 0.02),
          s('skylumeSun', 'sun gain', skylumeSun, setSkylumeSun, 0.2, 1.5, 0.02),
        ];
      case 'spectra':
        return [
          s('spectraBands', 'band scale', spectraBands, setSpectraBands, 0.2, 2.2, 0.02),
          s('spectraShift', 'phase shift', spectraShift, setSpectraShift, 0, 1.8, 0.02),
          s('spectraSpin', 'spin', spectraSpin, setSpectraSpin, 0.2, 2.2, 0.02),
          s('spectraGlow', 'glow', spectraGlow, setSpectraGlow, 0.2, 2.2, 0.02),
        ];
      case 'boxray':
        return [
          s('boxrayTiles', 'tile scale', boxrayTiles, setBoxrayTiles, 0.2, 2.2, 0.02),
          s('boxrayBevel', 'bevel', boxrayBevel, setBoxrayBevel, 0.2, 2.2, 0.02),
          s('boxrayShine', 'shine', boxrayShine, setBoxrayShine, 0.2, 2.2, 0.02),
          s('boxraySpin', 'spin', boxraySpin, setBoxraySpin, 0.2, 2.2, 0.02),
        ];
      case 'vertex':
        return [
          s('vertexAmount', 'vertex count', vertexAmount, setVertexAmount, 0.2, 2.2, 0.02),
          s('vertexSize', 'point size', vertexSize, setVertexSize, 0.2, 2.2, 0.02),
          s('vertexJitter', 'jitter', vertexJitter, setVertexJitter, 0, 2.2, 0.02),
          s('vertexIntensity', 'intensity', vertexIntensity, setVertexIntensity, 0.2, 2.2, 0.02),
        ];
      case 'helix':
        return [
          s('helixSpiral', 'spiral density', helixSpiral, setHelixSpiral, 0.2, 2.2, 0.02),
          s('helixWidth', 'width', helixWidth, setHelixWidth, 0.2, 2.2, 0.02),
          s('helixMotion', 'motion', helixMotion, setHelixMotion, 0.2, 2.2, 0.02),
          s('helixGlow', 'glow', helixGlow, setHelixGlow, 0.2, 2.2, 0.02),
        ];
      case 'orbital':
        return [
          s('orbitalBands', 'ring density', orbitalBands, setOrbitalBands, 0.2, 2.2, 0.02),
          s('orbitalWarp', 'warp', orbitalWarp, setOrbitalWarp, 0.2, 2.2, 0.02),
          s('orbitalBlend', 'accent mix', orbitalBlend, setOrbitalBlend, 0, 1, 0.02),
          s('orbitalGlow', 'exposure', orbitalGlow, setOrbitalGlow, 0.2, 2.2, 0.02),
        ];
      case 'monopolar':
        return [
          s('monopolarNoise', 'noise scale', monopolarNoise, setMonopolarNoise, 0.2, 2.2, 0.02),
          s('monopolarEdge', 'edge width', monopolarEdge, setMonopolarEdge, 0.2, 2.2, 0.02),
          s('monopolarGlow', 'glow gain', monopolarGlow, setMonopolarGlow, 0.2, 2.2, 0.02),
          s('monopolarMix', 'blend', monopolarMix, setMonopolarMix, 0, 1, 0.02),
        ];
      case 'fragments':
        return [
          s('fragmentsScale', 'fragment scale', fragmentsScale, setFragmentsScale, 0.2, 2, 0.05),
          s('fragmentsDensity', 'fragment density', fragmentsDensity, setFragmentsDensity, 8, 42, 1),
          s('fragmentsFolds', 'fold count', fragmentsFolds, setFragmentsFolds, 1, 7, 1),
          s('fragmentsDetail', 'micro detail', fragmentsDetail, setFragmentsDetail, 1, 5, 1),
          s('fragmentsGlow', 'light gain', fragmentsGlow, setFragmentsGlow, 0, 1.5, 0.05),
        ];
      case 'arcloop':
        return [
          s('arcloopCount', 'arc count', arcloopCount, setArcloopCount, 0.2, 2.2, 0.02),
          s('arcloopPhase', 'sweep speed', arcloopPhase, setArcloopPhase, 0.2, 2.2, 0.02),
          s('arcloopChroma', 'chroma mix', arcloopChroma, setArcloopChroma, 0, 1.2, 0.02),
          s('arcloopDensity', 'weave density', arcloopDensity, setArcloopDensity, 8, 42, 1),
          s('arcloopDetail', 'ring sharpness', arcloopDetail, setArcloopDetail, 1, 5, 1),
        ];
      case 'pulsebleed':
        return [
          s('pulsebleedPulse', 'pulse speed', pulsebleedPulse, setPulsebleedPulse, 0.1, 1.4, 0.02),
          s('pulsebleedField', 'field grain', pulsebleedField, setPulsebleedField, 0, 1.2, 0.02),
          s('pulsebleedGlow', 'pulse gain', pulsebleedGlow, setPulsebleedGlow, 0.2, 1.5, 0.02),
          s('pulsebleedSpread', 'spread', pulsebleedSpread, setPulsebleedSpread, 0.1, 1.5, 0.02),
          s('pulsebleedCount', 'bleed count', pulsebleedCount, setPulsebleedCount, 1, 7, 1),
        ];
      case 'swirlstack':
        return [
          s('swirlstackWarp', 'swirl warp', swirlstackWarp, setSwirlstackWarp, 0.2, 2, 0.05),
          s('swirlstackGlow', 'swirl glow', swirlstackGlow, setSwirlstackGlow, 0, 1.5, 0.05),
          s('swirlstackDensity', 'line density', swirlstackDensity, setSwirlstackDensity, 8, 42, 1),
          s('swirlstackLayers', 'stack layers', swirlstackLayers, setSwirlstackLayers, 1, 7, 1),
          s('swirlstackDetail', 'micro turbulence', swirlstackDetail, setSwirlstackDetail, 1, 5, 1),
        ];
      case 'waveblend':
        return [
          s('waveblendFreq', 'wave frequency', waveblendFreq, setWaveblendFreq, 0.4, 2.5, 0.05),
          s('waveblendPulse', 'wave pulse', waveblendPulse, setWaveblendPulse, 0.2, 2, 0.05),
          s('waveblendSwirl', 'wave swirl', waveblendSwirl, setWaveblendSwirl, 0, 1.5, 0.05),
          s('waveblendBias', 'wave bias', waveblendBias, setWaveblendBias, -1, 1, 0.02),
          s('waveblendDensity', 'wave detail', waveblendDensity, setWaveblendDensity, 8, 42, 1),
        ];
      case 'bleedfield':
        return [
          s('bleedfieldBands', 'bleed density', bleedfieldBands, setBleedfieldBands, 0.2, 2.2, 0.02),
          s('bleedfieldWarp', 'bleed warp', bleedfieldWarp, setBleedfieldWarp, 0.2, 2.2, 0.02),
          s('bleedfieldBlend', 'color blend', bleedfieldBlend, setBleedfieldBlend, 0, 1, 0.02),
          s('bleedfieldGlow', 'light gain', bleedfieldGlow, setBleedfieldGlow, 0.2, 2.2, 0.02),
          s('bleedfieldDetail', 'step detail', bleedfieldDetail, setBleedfieldDetail, 1, 5, 1),
        ];
      case 'gyroid':
        return [
          s('gyroidScale', 'gyroid scale', gyroidScale, setGyroidScale, 0.1, 1.2, 0.02),
          s('gyroidPhase', 'palette phase', gyroidPhase, setGyroidPhase, 0, 1.5, 0.02),
          s('gyroidFrequency', 'frequency', gyroidFrequency, setGyroidFrequency, 8, 42, 1),
          s('gyroidTint', 'tint shift', gyroidTint, setGyroidTint, 0, 140, 2),
        ];
      case 'fluxion':
        return [
          s('fluxionScale', 'field scale', fluxionScale, setFluxionScale, 0.2, 1.4, 0.02),
          s('fluxionOffset', 'field offset', fluxionOffset, setFluxionOffset, -1, 1, 0.02),
          s('fluxionRange', 'tone range', fluxionRange, setFluxionRange, 1, 5, 1),
          s('fluxionRim', 'rim gain', fluxionRim, setFluxionRim, 0.4, 5, 0.1),
        ];
      case 'relief':
        return [
          s('reliefScale', 'noise scale', reliefScale, setReliefScale, 1, 7, 1),
          s('reliefRadius', 'mask radius', reliefRadius, setReliefRadius, 0.1, 1.5, 0.01),
          s('reliefTint', 'tint shift', reliefTint, setReliefTint, 0, 140, 2),
        ];
      case 'lattice':
        return [
          s('latticeDensity', 'grid size', latticeDensity, setLatticeDensity, 8, 42, 1),
          s('latticeScale', 'pattern scale', latticeScale, setLatticeScale, 0.1, 1.5, 0.01),
          s('latticeTint', 'tint shift', latticeTint, setLatticeTint, 0, 140, 2),
        ];
      case 'wavefield':
        return [
          s('flowWarp', 'wave width', flowWarp, setFlowWarp, 0.2, 2.0, 0.05),
          s('flowSpread', 'phase spread', flowSpread, setFlowSpread, 0.2, 1.8, 0.05),
          s('plasmaPulse', 'drift speed', plasmaPulse, setPlasmaPulse, 0.2, 2, 0.05),
          s('plasmaBias', 'threshold', plasmaBias, setPlasmaBias, -1, 1, 0.02),
          s('density', 'row density', density, setDensity, 8, 42, 1),
        ];
      case 'diamondscope':
        return [
          s('layers', 'segments', layers, setLayers, 1, 7, 1),
          s('detail', 'diamond scale', detail, setDetail, 1, 5, 1),
          s('polarTwist', 'rotation', polarTwist, setPolarTwist, 0.1, 1.4, 0.02),
          s('polarCore', 'palette shift', polarCore, setPolarCore, 0.2, 1.4, 0.02),
          s('flowGlow', 'center glow', flowGlow, setFlowGlow, 0, 1.5, 0.05),
        ];
      case 'strata':
        return [
          s('spectraBands', 'stripe density', spectraBands, setSpectraBands, 0.2, 2.2, 0.02),
          s('spectraShift', 'phase shift', spectraShift, setSpectraShift, 0, 1.8, 0.02),
          s('spectraSpin', 'shear', spectraSpin, setSpectraSpin, 0.2, 2.2, 0.02),
          s('spectraGlow', 'contrast', spectraGlow, setSpectraGlow, 0.2, 2.2, 0.02),
        ];
      case 'harmonic':
        return [
          s('sunveilAurora', 'psychedelia', sunveilAurora, setSunveilAurora, 0.1, 1.4, 0.02),
          s('sunveilStars', 'wave detail', sunveilStars, setSunveilStars, 0, 1.2, 0.02),
          s('sunveilSun', 'sun gain', sunveilSun, setSunveilSun, 0.2, 1.5, 0.02),
          s('flowWarp', 'water warp', flowWarp, setFlowWarp, 0.2, 2.0, 0.05),
        ];
      case 'intersect':
        return [
          s('orbitalBands', 'orb count', orbitalBands, setOrbitalBands, 0.2, 2.2, 0.02),
          s('orbitalWarp', 'orbit drift', orbitalWarp, setOrbitalWarp, 0.2, 2.2, 0.02),
          s('orbitalBlend', 'intersection mix', orbitalBlend, setOrbitalBlend, 0, 1, 0.02),
          s('orbitalGlow', 'edge softness', orbitalGlow, setOrbitalGlow, 0.2, 2.2, 0.02),
        ];
      default:
        return [];
    }
  })();
  const globalSliders: NovaEffectSlider[] = [
    { id: 'speed', label: 'speed', value: speed, onValueChange: setSpeed, min: 0.05, max: 2.5, step: 0.05 },
    { id: 'zoomIn', label: 'zoom in', value: zoomUiValue, onValueChange: setZoomUiValue, min: 0.1, max: 1.6, step: 0.01 },
    { id: 'contrast', label: 'contrast', value: contrast, onValueChange: setContrast, min: 0.7, max: 1.5, step: 0.01 },
    { id: 'opacity', label: 'opacity', value: opacity, onValueChange: setOpacity, min: 0.2, max: 1, step: 0.02 },
    { id: 'grain', label: 'grain', value: grain, onValueChange: setGrain, min: 0, max: 0.2, step: 0.005 },
  ];

  return (
    <div className="w-full h-full relative" style={{ backgroundColor: bgColor }}>
      <div
        ref={containerRef}
        className="absolute flex items-center justify-center overflow-hidden"
        style={{
          left: canvasLeftGap,
          right: canvasRightInset,
          top: canvasGap,
          bottom: canvasGap,
          transition: 'right 0.4s cubic-bezier(0.34, 1.2, 0.64, 1)',
          borderRadius: '26px',
        }}
      >
        <canvas ref={canvasRef} style={{ borderRadius: canvasFormat !== 'full' ? '8px' : '26px' }} />
        <CanvasGuideOverlay
          open={canvasDims.w > 0 && canvasDims.h > 0}
          frameWidth={canvasDims.w / getPreviewDpr()}
          frameHeight={canvasDims.h / getPreviewDpr()}
          accentColor={COLORS.accent}
          mode="type"
        />
      </div>

      <motion.div
        initial={{ x: panelOpen ? 0 : 380 }}
        animate={{ x: panelOpen ? 0 : 380 }}
        transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="side"
        className="absolute right-[14px] top-[14px] w-[350px] rounded-squircle-xl shadow-xl overflow-hidden z-10 flex flex-col backdrop-blur-[20px]"
        style={{
          backgroundColor: 'var(--surface-elevated-bg)',
          backdropFilter: 'var(--surface-elevated-filter)',
          WebkitBackdropFilter: 'var(--surface-elevated-filter)',
          border: '1px solid var(--surface-border-strong)',
          bottom: '70px',
          borderRadius: '28px',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        <div className="px-[24px] pt-[22px] pb-[42px] space-y-[12px] overflow-y-auto flex-1 min-h-0">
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
                    backgroundColor: isPlaying
                      ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.2)'
                      : 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.12)',
                    border: isPlaying
                      ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)'
                      : '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.26)',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-[15px] h-[15px]" style={{ color: COLORS.accent }} aria-hidden />
                  ) : (
                    <Play className="w-[15px] h-[15px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.92)' }} aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Copy current frame"
                  onClick={copyFrameToClipboard}
                  title="Copy frame"
                  className="p-[7px] rounded-squircle-sm"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                >
                  <Copy className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"}
                  title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"}
                  onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }}
                  className="p-[7px] rounded-squircle-sm"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                >
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  )}
                </button>
                {onClose && (
                  <button
                    type="button"
                    aria-label="Close panel"
                    onClick={onClose}
                    className="p-[7px] rounded-squircle-sm"
                    style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                  >
                    <X className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  </button>
                )}
              </div>
            </div>
            {renderBackend === 'error' && webglError && (
              <p
                style={{
                  fontFamily: FONT,
                  fontSize: '12px',
                  fontFeatureSettings: FONT_FEATURES,
                  color: 'oklch(0.78 0.12 31 / 0.9)',
                  marginBottom: '10px',
                }}
              >
                {webglError}
              </p>
            )}
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {(['flow', 'nova', 'thread', 'form'] as const).map((tool) => (
                <button
                  key={tool}
                  onClick={() => onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor:
                      tool === 'nova'
                        ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)'
                        : 'transparent',
                    border:
                      tool === 'nova'
                        ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)'
                        : '1px solid transparent',
                    color: tool === 'nova' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600,
                    fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'nova' ? 'default' : 'pointer',
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>

          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Pattern
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' }}>
                  <CalligraphAnimatedBounds
                    as="span"
                    wrapperAs="span"
                    animation="snappy"
                    title={getNovaEffectDescription(novaType)}
                    style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}
                  >
                    {visibleNovaTypes.find((n) => n.id === novaType)?.label ?? novaTypes.find((n) => n.id === novaType)?.label ?? novaType}
                  </CalligraphAnimatedBounds>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {visibleNovaTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setNovaType(t.id)}
                        data-effect-option="true"
                        aria-label={getNovaEffectDescription(t.id) ? `${t.label}: ${getNovaEffectDescription(t.id)}` : t.label}
                        aria-pressed={novaType === t.id}
                        className="px-[8px] py-[6px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor:
                            novaType === t.id
                              ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)'
                              : 'var(--panel-soft-bg)',
                          border:
                            novaType === t.id
                              ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)'
                              : '1px solid var(--surface-border-soft)',
                          color: novaType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT,
                          fontSize: '14px',
                          fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`nova-${t.id}`} label={t.label} description={getNovaEffectDescription(t.id) ?? 'Nova effect'} showPreview={false} />
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Canvas
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                {canvasDims.w}×{canvasDims.h}px
              </p>
              <div className="grid grid-cols-4 gap-[4px]">
                {FORMAT_ICONS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setCanvasFormat(id)}
                    className="flex flex-col items-center gap-[4px] py-[8px] rounded-squircle-md transition-all"
                    style={{
                      backgroundColor:
                        canvasFormat === id
                          ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)'
                          : 'var(--panel-soft-bg)',
                      border:
                        canvasFormat === id
                          ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)'
                          : '1px solid var(--surface-border-soft)',
                      color: canvasFormat === id ? COLORS.accent : COLORS.text,
                      fontFamily: FONT,
                      fontSize: '14px',
                      fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    }}
                  >
                    <Icon className="w-[16px] h-[16px]" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>
              Color
            </span>
            <div className="min-w-0">
              <SiteColorPicker label="Color" value={primaryColor} onChange={setPrimaryColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>
              Background
            </span>
            <div className="min-w-0">
              <SiteColorPicker label="Background" value={bgColor} onChange={setBgColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>
              Easing
            </span>
            <div className="flex items-center min-w-0 rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              <button
                type="button"
                aria-label="Previous easing"
                onClick={() => {
                  const i = EASING_LABELS.findIndex((e) => e.id === easingPreset);
                  setEasingPreset(EASING_LABELS[(i - 1 + EASING_LABELS.length) % EASING_LABELS.length].id);
                }}
                className="p-[6px] flex items-center justify-center rounded-l-[inherit] transition-colors hover:bg-white/10"
                style={{ color: COLORS.textMuted }}
              >
                <ChevronLeft className="w-[14px] h-[14px]" />
              </button>
              <span className="flex-1 px-[8px] py-[6px] text-center truncate" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.text }}>
                {EASING_LABELS.find((e) => e.id === easingPreset)?.label ?? easingPreset}
              </span>
              <button
                type="button"
                aria-label="Next easing"
                onClick={() => {
                  const i = EASING_LABELS.findIndex((e) => e.id === easingPreset);
                  setEasingPreset(EASING_LABELS[(i + 1) % EASING_LABELS.length].id);
                }}
                className="p-[6px] flex items-center justify-center rounded-r-[inherit] transition-colors hover:bg-white/10"
                style={{ color: COLORS.textMuted }}
              >
                <ChevronRight className="w-[14px] h-[14px]" />
              </button>
            </div>
          </div>

          <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Settings
              </span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div key={novaType} layout initial={{ opacity: 0.72, scale: 0.995 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }} style={{ transformOrigin: '50% 0%' }} className="space-y-[12px]">
                {globalSliders.map((slider) => (
                  <CustomSlider
                    key={`global-${slider.id}`}
                    label={slider.label}
                    value={slider.value}
                    onValueChange={slider.onValueChange}
                    min={slider.min}
                    max={slider.max}
                    step={slider.step}
                  />
                ))}
                {effectSliders.map((slider) => (
                  <CustomSlider
                    key={`${novaType}-${slider.id}`}
                    label={slider.label}
                    value={slider.value}
                    onValueChange={slider.onValueChange}
                    min={slider.min}
                    max={slider.max}
                    step={slider.step}
                  />
                ))}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.07)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between px-[24px] py-[10px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    Presets
                  </span>
                  <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                    {presets.length}
                  </span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] px-[24px] pb-[16px]">
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="name..."
                      aria-label="Preset name"
                      className="flex-1 px-[8px] py-[5px] rounded-squircle-sm outline-none text-[13px]"
                      style={{ backgroundColor: 'var(--panel-hover-strong-bg)', border: '1px solid var(--surface-border-strong)', color: COLORS.text, fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}
                    />
                    <button type="button" aria-label="Save preset" onClick={savePreset} className="px-[10px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                      <Save className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                    <button type="button" aria-label="Cancel" onClick={() => setShowPresetInput(false)} className="px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px' }}>
                      <X className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowPresetInput(true)}
                    className="w-full px-[10px] py-[6px] rounded-squircle-sm transition-all flex items-center justify-center gap-[6px]"
                    style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.15)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}
                  >
                    <Save className="w-[12px] h-[12px]" /> Save current
                  </button>
                )}

                {presets.length > 0 ? (
                  <div className="space-y-[6px]">
                    {presets.map((p: Record<string, unknown>, i: number) => (
                      <div key={i} className="flex items-center gap-[6px] px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                        <span className="flex-1 truncate" style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.text, fontFeatureSettings: FONT_FEATURES }}>
                          {p.name}
                        </span>
                        <span className="px-[4px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.15)', color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.7)', fontFamily: FONT, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
                          {p.type}
                        </span>
                        <button type="button" aria-label={`Load preset ${p.name}`} onClick={() => loadPreset(p)} style={{ color: COLORS.accent }}>
                          <FolderOpen className="w-[12px] h-[12px]" aria-hidden />
                        </button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(i)} style={{ color: 'var(--color-text-faint)' }}>
                          <Trash2 className="w-[12px] h-[12px]" aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-[8px] py-[7px] rounded-squircle-md" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px dashed var(--surface-border-soft)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                    No presets yet. Save your current settings here.
                  </div>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ x: panelOpen ? 0 : 380, opacity: 0, y: 10, scale: 0.95 }}
        animate={{ x: panelOpen ? 0 : 380, opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="bottom"
        className="absolute right-[14px] bottom-[14px] w-[350px] rounded-squircle-lg shadow-xl overflow-hidden z-20 backdrop-blur-[20px]"
        style={{
          backgroundColor: 'var(--panel-shell-strong-bg)',
          backdropFilter: 'var(--surface-elevated-filter)',
          WebkitBackdropFilter: 'var(--surface-elevated-filter)',
          border: '1px solid var(--surface-border-strong)',
          boxShadow: 'var(--shadow-floating)',
        }}
      >
        <div className="p-[10px] space-y-[8px]">
          <div className="flex items-center gap-[6px]">
            <button
              onClick={() => exportCanvas()}
              disabled={exportingVideo}
              className="flex-1 px-[12px] py-[6px] rounded-squircle-md flex items-center justify-center gap-[6px]"
              style={{
                backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)',
                border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
                color: COLORS.accent,
                fontFamily: FONT,
                fontSize: '16px',
                fontFeatureSettings: FONT_FEATURES,
                cursor: exportingVideo ? 'wait' : 'pointer',
                height: '28px',
                opacity: exportingVideo ? 0.7 : 1,
              }}
            >
              <Download className="w-[14px] h-[14px]" /> {exportingVideo ? `Recording ${Math.max(1, exportProgress.progress)}%` : 'Export'}
            </button>

            <div className="flex gap-[2px]">
              {(['png', 'jpg', 'webm'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setExportFormat(f)}
                  className="px-[12px] py-[6px] rounded-squircle-md uppercase flex items-center justify-center"
                  style={{
                    backgroundColor:
                      exportFormat === f
                        ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)'
                        : 'var(--panel-soft-bg)',
                    border:
                      exportFormat === f
                        ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)'
                        : '1px solid var(--surface-border-soft)',
                    color: exportFormat === f ? COLORS.accent : COLORS.text,
                    fontFamily: FONT,
                    fontSize: '16px',
                    fontFeatureSettings: FONT_FEATURES,
                    cursor: 'pointer',
                    height: '28px',
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {exportFormat === 'webm' && (
            <div className="grid grid-cols-[1fr_auto] gap-[6px] items-center">
              <div className="flex gap-[2px]">
                {WEBM_QUALITY_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setWebmQualityPreset(option.id)}
                    className="flex-1 px-[8px] py-[5px] rounded-squircle-sm"
                    style={{
                      backgroundColor: webmQualityPreset === option.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.22)' : 'var(--panel-soft-bg)',
                      border: webmQualityPreset === option.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.34)' : '1px solid var(--surface-border-soft)',
                      color: webmQualityPreset === option.id ? COLORS.accent : COLORS.text,
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES,
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-[4px]" style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
                Mbps
                <Input
                  type="number"
                  value={Number(webmBitrateMbps.toFixed(1))}
                  min={2}
                  max={40}
                  step={0.5}
                  onChange={(e) => setWebmBitrateMbps(clamp(parseFloat(e.target.value) || 8, 2, 40))}
                  className="w-[62px] h-[26px] px-[6px] py-0 text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: COLORS.text, fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}
                />
              </label>
            </div>
          )}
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
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg z-20"
          style={{ backgroundColor: COLORS.bg }}
        >
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
