import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'motion/react';
import { Calligraph } from 'calligraph';
import { Input } from './ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { X, Download, PanelRightClose, PanelRightOpen, Expand, ChevronDown, ChevronLeft, ChevronRight, Play, Pause, Save, FolderOpen, Trash2, Upload, Maximize2, Smartphone, RectangleVertical, Monitor, Copy } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { SiteColorPicker } from './ui/site-color-picker';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { CanvasControlOverlay } from './ui/CanvasControlOverlay';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { useStoredPresets } from '../lib/preset-storage';
import { getThemeDefaultStageBg, normalizeThemeColorLiteral } from '../lib/ui-theme';
import { getInteractiveCanvasDpr } from '../lib/render-profile';
import { budgetCount, budgetDetail, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface KineticToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'kinetic' | 'field' | 'glyph') => void;
  onTogglePreviewOnly?: () => void;
}

type KineticType = 'wave' | 'spiral' | 'cylinder' | 'cascade' | 'helix' | 'gravity' | 'flag' | 'pendulum' | 'elastic' | 'parallax' | 'shatter' | 'mirage' | 'lattice' | 'slitscan' | 'comet' | 'weave' | 'choir' | 'switchback' | 'gyro' | 'semaphore' | 'rorschach';
type RorschachMode = 'right' | 'left' | 'crown' | 'hourglass' | 'petal' | 'wings' | 'totem' | 'rift';
type CanvasFormat = 'full' | '9:16' | '4:5' | '16:9';
const FORMAT_RATIOS: Record<Exclude<CanvasFormat, 'full'>, number> = { '9:16': 9/16, '4:5': 4/5, '16:9': 16/9 };
const FORMAT_ICONS: { id: CanvasFormat; label: string; icon: LucideIcon }[] = [
  { id: 'full', label: 'Full', icon: Maximize2 },
  { id: '9:16', label: '9×16', icon: Smartphone },
  { id: '4:5', label: '4×5', icon: RectangleVertical },
  { id: '16:9', label: '16×9', icon: Monitor },
];

const COLORS = {
  accent: 'var(--color-accent)',
};
const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();
const PREVIEW_MAX_DPR = 1.35;
const TARGET_PREVIEW_FPS = 48;
const FRAME_INTERVAL_MS = 1000 / TARGET_PREVIEW_FPS;
const MAX_RENDER_CHARS = 520;

type EasingPreset = 'linear' | 'easeInOut' | 'bounce' | 'elastic' | 'anticipate' | 'quart';
type TextUnit = 'glyph' | 'word' | 'chunk';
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
const TEXT_UNIT_OPTIONS: { id: TextUnit; label: string }[] = [
  { id: 'glyph', label: 'Glyph' },
  { id: 'word', label: 'Word' },
  { id: 'chunk', label: 'Chunk' },
];
const DEFAULT_TOOL_TEXT = 'tulkit';
const DEFAULT_CANVAS_FONT_FAMILY = "'AcrylicOrtho-Regular'";
const DEFAULT_CANVAS_FONT = `${DEFAULT_CANVAS_FONT_FAMILY}, system-ui, -apple-system, sans-serif`;

function getRenderableText(value: string): string {
  const normalized = value.replace(/\r/g, '');
  return normalized.trim() ? normalized : DEFAULT_TOOL_TEXT;
}

function getTextUnits(value: string, mode: TextUnit): string[] {
  const source = getRenderableText(value);
  switch (mode) {
    case 'word': {
      const words = source
        .replace(/\n+/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, MAX_RENDER_CHARS);
      return words.flatMap((word, index) => (index < words.length - 1 ? [word, ' '] : [word]));
    }
    case 'chunk': {
      const words = source
        .replace(/\n+/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const chunks: string[] = [];
      for (let wordIndex = 0; wordIndex < words.length; wordIndex++) {
        const word = words[wordIndex];
        const chunkSize = word.length >= 7 ? 3 : 2;
        for (let i = 0; i < word.length; i += chunkSize) {
          chunks.push(word.slice(i, i + chunkSize));
          if (chunks.length >= MAX_RENDER_CHARS) break;
        }
        if (wordIndex < words.length - 1 && chunks.length < MAX_RENDER_CHARS) chunks.push(' ');
        if (chunks.length >= MAX_RENDER_CHARS) break;
      }
      return chunks.slice(0, MAX_RENDER_CHARS);
    }
    case 'glyph':
    default:
      return Array.from(source.replace(/\n/g, ' ')).slice(0, MAX_RENDER_CHARS);
  }
}

function getUnitAdvance(unit: string, fontSize: number, spacing: number): number {
  const compact = unit.trim();
  if (!compact) return fontSize * 0.72 + spacing * 1.4;
  return fontSize * (0.44 + Math.min(4.2, compact.length * 0.34)) + spacing;
}

function getLinearUnitLayout(units: string[], fontSize: number, spacing: number) {
  let cursor = 0;
  const centers: number[] = [];
  for (const unit of units) {
    const advance = getUnitAdvance(unit, fontSize, spacing);
    centers.push(cursor + advance * 0.5);
    cursor += advance;
  }
  return { centers, totalWidth: cursor };
}

function colorWithAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function fract(v: number): number {
  return v - Math.floor(v);
}

function hash01(seed: number): number {
  return fract(Math.sin(seed * 127.1 + 311.7) * 43758.5453123);
}

function getPreviewDpr(): number {
  return getInteractiveCanvasDpr(PREVIEW_MAX_DPR);
}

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
          border: '1px solid var(--surface-border-soft)',
          transition: 'background-color 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)'
        }}
        onMouseDown={(e) => { setIsDragging(true); updateValue(e); }}
      >
        <div
          className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{
            width: `max(${minPillWidth}px, ${percentage}%)`,
            top: '2px', bottom: '2px', boxSizing: 'border-box',
            backgroundColor: 'var(--accent-surface-strong-bg)',
            border: '1px solid var(--accent-surface-strong-border)',
            transition: 'width 0.55s cubic-bezier(0.34, 1.2, 0.64, 1)'
          }}
        >
          <span style={{ fontFamily: FONT, color: 'var(--color-accent)', fontSize: '15px', fontFeatureSettings: FONT_FEATURES, fontWeight: 500, whiteSpace: 'nowrap' }}>
            {label}
          </span>
          <div className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
            style={{
              backgroundColor: isDragging ? 'var(--color-accent)' : 'var(--color-text-faint)',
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
            color: 'var(--color-text-strong)',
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
            border: '1px solid var(--surface-border-soft)',
            borderRadius: '10px',
            transition: 'all 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)',
            textAlign: 'center',
            lineHeight: '34px',
            padding: '0',
            fontVariantNumeric: 'tabular-nums',
            color: 'transparent',
            caretColor: 'var(--color-text-strong)',
          }}
          className="w-full h-full text-[13px] text-center px-0 py-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>
    </div>
  );
}

const kineticTypes: { id: KineticType; label: string }[] = [
  { id: 'wave', label: 'Wave' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'cascade', label: 'Cascade' },
  { id: 'helix', label: 'Helix' },
  { id: 'gravity', label: 'Gravity' },
  { id: 'flag', label: 'Flag' },
  { id: 'pendulum', label: 'Pendulum' },
  { id: 'elastic', label: 'Elastic' },
  { id: 'parallax', label: 'Parallax' },
  { id: 'shatter', label: 'Shatter' },
  { id: 'mirage', label: 'Mirage' },
  { id: 'lattice', label: 'Lattice' },
  { id: 'slitscan', label: 'Slitscan' },
  { id: 'comet', label: 'Comet' },
  { id: 'weave', label: 'Weave' },
  { id: 'choir', label: 'Choir' },
  { id: 'switchback', label: 'Switchback' },
  { id: 'gyro', label: 'Gyro' },
  { id: 'semaphore', label: 'Semaphore' },
  { id: 'rorschach', label: 'Rorschach' },
];

const KINETIC_EFFECT_DESCRIPTIONS: Partial<Record<KineticType, string>> = {
  wave: 'Sinusoidal text baseline deformation',
  spiral: 'Spiral-wrapped kinetic text flow',
  cylinder: 'Cylindrical wrap with depth illusion',
  cascade: 'Layered downward text cascade',
  helix: 'Double-helix style motion path',
  gravity: 'Attractor-based kinetic drift',
  flag: 'Cloth-like horizontal flutter',
  pendulum: 'Arc swing around a fixed pivot',
  elastic: 'Spring-loaded stretch and settle',
  parallax: 'Depth-layered horizontal offset',
  shatter: 'Segmented fracture-like movement',
  slitscan: 'Temporal slit-scan stripe motion',
  gyro: 'Gyroscopic rotational trajectories',
  semaphore: 'Signal-like stepped oscillation',
  rorschach: 'Mirrored bilateral ink-like forms',
};

const getKineticEffectDescription = (id: KineticType) => KINETIC_EFFECT_DESCRIPTIONS[id];

const RORSCHACH_MODES: { id: RorschachMode; label: string }[] = [
  { id: 'right', label: 'Inkblot' },
  { id: 'left', label: 'Split' },
  { id: 'crown', label: 'Crown' },
  { id: 'hourglass', label: 'Hourglass' },
  { id: 'petal', label: 'Petal' },
  { id: 'wings', label: 'Wings' },
  { id: 'totem', label: 'Totem' },
  { id: 'rift', label: 'Rift' },
];

type RorschachVariantProfile = {
  split: boolean;
  splitGap: number;
  topLobe: number;
  midLobe: number;
  lowLobe: number;
  topWidth: number;
  midWidth: number;
  lowWidth: number;
  waist: number;
  flare: number;
  ripple: number;
  bandBoost: number;
  widthMul: number;
  spray: number;
};

const RORSCHACH_PROFILE: Record<RorschachMode, RorschachVariantProfile> = {
  right: {
    split: false, splitGap: 0, topLobe: 0.22, midLobe: 0.5, lowLobe: 0.8,
    topWidth: 0.12, midWidth: 0.2, lowWidth: 0.13, waist: 0.16, flare: 0.08,
    ripple: 0.55, bandBoost: 0.35, widthMul: 1.0, spray: 0.42
  },
  left: {
    split: true, splitGap: 0.19, topLobe: 0.24, midLobe: 0.5, lowLobe: 0.76,
    topWidth: 0.16, midWidth: 0.2, lowWidth: 0.16, waist: 0.1, flare: 0.24,
    ripple: 0.6, bandBoost: 0.42, widthMul: 1.08, spray: 0.5
  },
  crown: {
    split: false, splitGap: 0, topLobe: 0.17, midLobe: 0.43, lowLobe: 0.73,
    topWidth: 0.09, midWidth: 0.17, lowWidth: 0.18, waist: 0.14, flare: 0.3,
    ripple: 0.52, bandBoost: 0.3, widthMul: 0.96, spray: 0.34
  },
  hourglass: {
    split: false, splitGap: 0, topLobe: 0.26, midLobe: 0.5, lowLobe: 0.74,
    topWidth: 0.13, midWidth: 0.26, lowWidth: 0.13, waist: 0.38, flare: 0.02,
    ripple: 0.46, bandBoost: 0.24, widthMul: 0.92, spray: 0.28
  },
  petal: {
    split: false, splitGap: 0, topLobe: 0.2, midLobe: 0.51, lowLobe: 0.82,
    topWidth: 0.14, midWidth: 0.22, lowWidth: 0.14, waist: 0.08, flare: 0.16,
    ripple: 0.9, bandBoost: 0.46, widthMul: 1.14, spray: 0.46
  },
  wings: {
    split: false, splitGap: 0, topLobe: 0.2, midLobe: 0.5, lowLobe: 0.78,
    topWidth: 0.13, midWidth: 0.17, lowWidth: 0.14, waist: 0.12, flare: 0.36,
    ripple: 0.62, bandBoost: 0.52, widthMul: 1.2, spray: 0.56
  },
  totem: {
    split: false, splitGap: 0, topLobe: 0.18, midLobe: 0.5, lowLobe: 0.84,
    topWidth: 0.1, midWidth: 0.14, lowWidth: 0.1, waist: 0.06, flare: 0.05,
    ripple: 0.4, bandBoost: 0.22, widthMul: 0.76, spray: 0.22
  },
  rift: {
    split: false, splitGap: 0, topLobe: 0.24, midLobe: 0.54, lowLobe: 0.82,
    topWidth: 0.13, midWidth: 0.19, lowWidth: 0.12, waist: 0.18, flare: 0.21,
    ripple: 0.7, bandBoost: 0.36, widthMul: 1.05, spray: 0.52
  },
};

const RORSCHACH_MODE_SIGNATURES: Record<
  RorschachMode,
  Partial<{
    speed: number;
    amplitude: number;
    frequency: number;
    spacing: number;
    copies: number;
    rotation: number;
    lineWeight: number;
    opacity: number;
    rorschachSymmetry: number;
    rorschachFray: number;
    rorschachLayers: number;
    rorschachPetals: number;
  }>
> = {
  right: {
    speed: 0.92,
    amplitude: 124,
    frequency: 0.042,
    spacing: 8,
    copies: 3,
    rotation: -4,
    lineWeight: 560,
    opacity: 0.9,
    rorschachSymmetry: 0.98,
    rorschachFray: 0.12,
    rorschachLayers: 3,
    rorschachPetals: 4,
  },
  left: {
    speed: 1.02,
    amplitude: 148,
    frequency: 0.055,
    spacing: 18,
    copies: 4,
    rotation: 0,
    lineWeight: 600,
    opacity: 0.94,
    rorschachSymmetry: 0.88,
    rorschachFray: 0.32,
    rorschachLayers: 4,
    rorschachPetals: 5,
  },
  crown: {
    speed: 0.86,
    amplitude: 136,
    frequency: 0.032,
    spacing: 10,
    copies: 5,
    rotation: 0,
    lineWeight: 620,
    opacity: 0.88,
    rorschachSymmetry: 0.97,
    rorschachFray: 0.16,
    rorschachLayers: 4,
    rorschachPetals: 8,
  },
  hourglass: {
    speed: 0.78,
    amplitude: 112,
    frequency: 0.026,
    spacing: 6,
    copies: 3,
    rotation: 2,
    lineWeight: 560,
    opacity: 0.82,
    rorschachSymmetry: 0.99,
    rorschachFray: 0.08,
    rorschachLayers: 2,
    rorschachPetals: 3,
  },
  petal: {
    speed: 1.08,
    amplitude: 154,
    frequency: 0.068,
    spacing: 12,
    copies: 5,
    rotation: 6,
    lineWeight: 580,
    opacity: 0.9,
    rorschachSymmetry: 0.95,
    rorschachFray: 0.24,
    rorschachLayers: 5,
    rorschachPetals: 9,
  },
  wings: {
    speed: 1.16,
    amplitude: 172,
    frequency: 0.048,
    spacing: 20,
    copies: 4,
    rotation: 0,
    lineWeight: 520,
    opacity: 0.88,
    rorschachSymmetry: 0.9,
    rorschachFray: 0.28,
    rorschachLayers: 4,
    rorschachPetals: 6,
  },
  totem: {
    speed: 0.72,
    amplitude: 96,
    frequency: 0.022,
    spacing: 5,
    copies: 2,
    rotation: 0,
    lineWeight: 640,
    opacity: 0.84,
    rorschachSymmetry: 1,
    rorschachFray: 0.06,
    rorschachLayers: 3,
    rorschachPetals: 2,
  },
  rift: {
    speed: 1.22,
    amplitude: 164,
    frequency: 0.074,
    spacing: 24,
    copies: 6,
    rotation: -8,
    lineWeight: 540,
    opacity: 0.92,
    rorschachSymmetry: 0.84,
    rorschachFray: 0.4,
    rorschachLayers: 5,
    rorschachPetals: 7,
  },
};

const makeKineticSignature = (name: string, state: Record<string, unknown>) => ({
  name,
  text: DEFAULT_TOOL_TEXT,
  textUnit: 'glyph' as TextUnit,
  stageCenterX: 0.5,
  stageCenterY: 0.5,
  fontSize: 48,
  speed: 1,
  amplitude: 60,
  frequency: 0.04,
  spacing: 8,
  rotation: 0,
  copies: 3,
  lineWeight: 600,
  opacity: 0.95,
  ...state,
});

const KINETIC_SIGNATURES: Record<KineticType, Record<string, unknown>> = {
  wave: makeKineticSignature('Wave Sweep', { textUnit: 'glyph', fontSize: 54, speed: 1.05, amplitude: 78, frequency: 0.055, spacing: 18, copies: 2, waveDecay: 0.15, wavePhase: 0.25, waveChaos: 0.42, waveWarp: 0.6 }),
  spiral: makeKineticSignature('Spiral Lift', { textUnit: 'glyph', fontSize: 48, speed: 0.92, amplitude: 82, frequency: 0.03, spacing: 14, copies: 3, stageCenterX: 0.52, stageCenterY: 0.48, spiralTightness: 9, spiralGrowth: 5, spiralArms: 2, spiralDrift: 0.55, spiralDepth: 0.58 }),
  cylinder: makeKineticSignature('Ribbon Drum', { textUnit: 'glyph', fontSize: 44, speed: 0.82, spacing: 10, lineWeight: 560, cylinderRadius: 220, cylinderPerspective: 720, cylinderTilt: -12, cylinderRibbon: 0.58, cylinderYaw: 0.36 }),
  cascade: makeKineticSignature('Cascade Drop', { textUnit: 'glyph', fontSize: 48, speed: 1.1, spacing: 8, copies: 2, cascadeGravity: 0.74, cascadeStagger: 0.2, cascadeBounce: 0.28 }),
  helix: makeKineticSignature('Twin Coil', { textUnit: 'glyph', fontSize: 40, speed: 0.95, spacing: 16, copies: 3, helixRadius: 0.68, helixPitch: 0.92, helixTwist: 1.35, helixPerspective: 0.62 }),
  gravity: makeKineticSignature('Well Drift', { textUnit: 'glyph', fontSize: 46, speed: 0.7, spacing: 14, copies: 2, stageCenterY: 0.46, gravityWells: 4, gravityStrength: 1.6, gravityDecay: 120 }),
  flag: makeKineticSignature('Signal Cloth', { textUnit: 'glyph', fontSize: 44, speed: 0.92, amplitude: 48, spacing: 10, copies: 2, flagWaveX: 0.09, flagWaveY: 0.05, flagRows: 7, flagSkew: 0.28 }),
  pendulum: makeKineticSignature('Pendulum Choir', { textUnit: 'glyph', fontSize: 40, speed: 0.8, spacing: 14, stageCenterY: 0.18, pendulumLength: 220, pendulumSwing: 1.46, pendulumGravity: 1.3, pendulumDamping: 0.015, pendulumChainVisible: 0.55, pendulumPhaseSpread: 0.42 }),
  elastic: makeKineticSignature('Spring Burst', { textUnit: 'glyph', fontSize: 48, speed: 1.25, amplitude: 74, spacing: 10, copies: 2, elasticTension: 0.84, elasticDamping: 0.12, elasticStretchX: 1.9, elasticStretchY: 1.1, elasticWaveMode: 0.72, elasticBounce: 0.88 }),
  parallax: makeKineticSignature('Depth Stack', { textUnit: 'glyph', fontSize: 44, speed: 0.9, spacing: 14, copies: 3, parallaxLayers: 6, parallaxSpread: 1.0, parallaxAmount: 160, parallaxVariety: 0.72, parallaxDepthStrength: 0.84, parallaxYDepth: 0.5, parallaxNearScale: 1.18, parallaxFarScale: 0.38, parallaxOpacityDepth: 0.62 }),
  shatter: makeKineticSignature('Shatter Flash', { textUnit: 'glyph', fontSize: 44, speed: 1.1, amplitude: 84, spacing: 12, copies: 3, shatterForce: 0.76, shatterSpin: 1.14, shatterGravity: 0.38, shatterDelay: 0.26, shatterBounce: 0.16, shatterFade: 0.32, shatterScatter: 0.7, shatterReturn: 0.18 }),
  mirage: makeKineticSignature('Heat Drift', { textUnit: 'glyph', fontSize: 46, speed: 0.88, amplitude: 44, frequency: 0.035, spacing: 18, rotation: -4, copies: 4 }),
  lattice: makeKineticSignature('Signal Grid', { textUnit: 'glyph', fontSize: 34, speed: 1.08, amplitude: 70, frequency: 0.08, spacing: 12, copies: 6 }),
  slitscan: makeKineticSignature('Slit Stream', { textUnit: 'glyph', fontSize: 40, speed: 1.24, amplitude: 66, frequency: 0.062, spacing: 4, copies: 8 }),
  comet: makeKineticSignature('Comet Trail', { textUnit: 'glyph', fontSize: 46, speed: 1.18, amplitude: 96, frequency: 0.04, spacing: 6, rotation: -8, copies: 5, stageCenterX: 0.46, stageCenterY: 0.5 }),
  weave: makeKineticSignature('Interlace', { textUnit: 'glyph', fontSize: 38, speed: 0.94, amplitude: 58, frequency: 0.05, spacing: 10, rotation: 6, copies: 4 }),
  choir: makeKineticSignature('Choir Stack', { textUnit: 'glyph', fontSize: 42, speed: 0.76, amplitude: 36, frequency: 0.03, spacing: 18, copies: 6 }),
  switchback: makeKineticSignature('Switchback', { textUnit: 'glyph', fontSize: 40, speed: 1.06, amplitude: 72, frequency: 0.09, spacing: 12, rotation: 10, copies: 4 }),
  gyro: makeKineticSignature('Gyro Ring', { textUnit: 'glyph', fontSize: 36, speed: 1.2, amplitude: 150, frequency: 0.08, spacing: 8, rotation: 18, copies: 6, stageCenterY: 0.48 }),
  semaphore: makeKineticSignature('Semaphore Board', { textUnit: 'glyph', fontSize: 40, speed: 1.0, amplitude: 88, frequency: 0.075, spacing: 18, rotation: 24, copies: 4 }),
  rorschach: makeKineticSignature('Inkblot Mirror', { textUnit: 'glyph', fontSize: 44, speed: 0.92, amplitude: 124, frequency: 0.042, spacing: 8, copies: 3, lineWeight: 560, opacity: 0.9, rorschachMode: 'right', rorschachSymmetry: 0.98, rorschachFray: 0.12, rorschachLayers: 3, rorschachPetals: 4 }),
};

type KineticFxProfile = {
  glow: number;
  chroma: number;
  grain: number;
  scan: number;
  vignette: number;
  hueA: number;
  hueB: number;
  pulse: number;
  drift: number;
};

const KINETIC_FX: Record<KineticType, KineticFxProfile> = {
  wave: { glow: 0.52, chroma: 0.34, grain: 0.2, scan: 0.08, vignette: 0.22, hueA: 172, hueB: 206, pulse: 0.5, drift: 1.2 },
  spiral: { glow: 0.66, chroma: 0.44, grain: 0.28, scan: 0.05, vignette: 0.3, hueA: 242, hueB: 296, pulse: 0.62, drift: 1.8 },
  cylinder: { glow: 0.4, chroma: 0.24, grain: 0.12, scan: 0.2, vignette: 0.36, hueA: 198, hueB: 36, pulse: 0.3, drift: 0.7 },
  cascade: { glow: 0.52, chroma: 0.28, grain: 0.18, scan: 0.1, vignette: 0.24, hueA: 156, hueB: 28, pulse: 0.44, drift: 1.1 },
  helix: { glow: 0.7, chroma: 0.5, grain: 0.24, scan: 0.06, vignette: 0.34, hueA: 268, hueB: 195, pulse: 0.58, drift: 1.7 },
  gravity: { glow: 0.56, chroma: 0.35, grain: 0.25, scan: 0.04, vignette: 0.38, hueA: 212, hueB: 322, pulse: 0.48, drift: 1.5 },
  flag: { glow: 0.48, chroma: 0.22, grain: 0.14, scan: 0.16, vignette: 0.2, hueA: 188, hueB: 64, pulse: 0.36, drift: 0.9 },
  pendulum: { glow: 0.42, chroma: 0.2, grain: 0.12, scan: 0.12, vignette: 0.28, hueA: 168, hueB: 24, pulse: 0.3, drift: 0.8 },
  elastic: { glow: 0.64, chroma: 0.46, grain: 0.2, scan: 0.08, vignette: 0.22, hueA: 286, hueB: 172, pulse: 0.66, drift: 1.4 },
  parallax: { glow: 0.6, chroma: 0.42, grain: 0.18, scan: 0.1, vignette: 0.3, hueA: 214, hueB: 288, pulse: 0.56, drift: 1.9 },
  shatter: { glow: 0.62, chroma: 0.52, grain: 0.32, scan: 0.18, vignette: 0.42, hueA: 346, hueB: 218, pulse: 0.74, drift: 2.4 },
  mirage: { glow: 0.56, chroma: 0.46, grain: 0.18, scan: 0.06, vignette: 0.2, hueA: 38, hueB: 198, pulse: 0.52, drift: 1.9 },
  lattice: { glow: 0.5, chroma: 0.28, grain: 0.22, scan: 0.16, vignette: 0.32, hueA: 214, hueB: 154, pulse: 0.44, drift: 1.3 },
  slitscan: { glow: 0.48, chroma: 0.38, grain: 0.22, scan: 0.2, vignette: 0.26, hueA: 182, hueB: 338, pulse: 0.52, drift: 1.7 },
  comet: { glow: 0.78, chroma: 0.52, grain: 0.16, scan: 0.06, vignette: 0.34, hueA: 36, hueB: 212, pulse: 0.74, drift: 2.8 },
  weave: { glow: 0.58, chroma: 0.36, grain: 0.24, scan: 0.18, vignette: 0.28, hueA: 154, hueB: 266, pulse: 0.5, drift: 1.6 },
  choir: { glow: 0.74, chroma: 0.42, grain: 0.2, scan: 0.08, vignette: 0.24, hueA: 286, hueB: 188, pulse: 0.68, drift: 1.9 },
  switchback: { glow: 0.58, chroma: 0.34, grain: 0.24, scan: 0.2, vignette: 0.3, hueA: 168, hueB: 28, pulse: 0.52, drift: 1.7 },
  gyro: { glow: 0.7, chroma: 0.52, grain: 0.16, scan: 0.1, vignette: 0.34, hueA: 234, hueB: 24, pulse: 0.72, drift: 2.4 },
  semaphore: { glow: 0.52, chroma: 0.38, grain: 0.14, scan: 0.22, vignette: 0.28, hueA: 192, hueB: 28, pulse: 0.46, drift: 1.6 },
  rorschach: { glow: 0.16, chroma: 0.08, grain: 0.08, scan: 0.02, vignette: 0.26, hueA: 338, hueB: 208, pulse: 0.42, drift: 1.1 },
};

export function KineticTool({ onClose, onSwitchTool, onTogglePreviewOnly }: KineticToolProps) {
  const [kineticType, setKineticType] = useState<KineticType>('wave');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);
  const isAnimationVisible = useAnimationVisibility(containerRef);
  const timeRef = useRef<number>(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [isCanvasOverlayHovered, setIsCanvasOverlayHovered] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'webp'>('png');
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });

  // Common settings
  const [text, setText] = useState(DEFAULT_TOOL_TEXT);
  const [textUnit, setTextUnit] = useState<TextUnit>('glyph');
  const [stageCenterX, setStageCenterX] = useState(0.5);
  const [stageCenterY, setStageCenterY] = useState(0.5);
  const [fontSize, setFontSize] = useState(52);
  const [speed, setSpeed] = useState(1.0);
  const [amplitude, setAmplitude] = useState(60);
  const [frequency, setFrequency] = useState(0.04);
  const [spacing, setSpacing] = useState(6);
  const [rotation, setRotation] = useState(0);
  const [copies, setCopies] = useState(3);
  const [lineWeight, setLineWeight] = useState(400);
  const [opacity, setOpacity] = useState(0.95);
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');

  // Wave specific
  const [waveDecay, setWaveDecay] = useState(0);
  const [wavePhase, setWavePhase] = useState(0);
  const [waveChaos, setWaveChaos] = useState(0.35);
  const [waveWarp, setWaveWarp] = useState(0.4);

  // Spiral specific
  const [spiralTightness, setSpiralTightness] = useState(8);
  const [spiralGrowth, setSpiralGrowth] = useState(4);
  const [spiralArms, setSpiralArms] = useState(1);
  const [spiralDrift, setSpiralDrift] = useState(0.3);
  const [spiralDepth, setSpiralDepth] = useState(0.45);

  // Cylinder specific
  const [cylinderRadius, setCylinderRadius] = useState(180);
  const [cylinderPerspective, setCylinderPerspective] = useState(600);
  const [cylinderTilt, setCylinderTilt] = useState(0);
  const [cylinderRibbon, setCylinderRibbon] = useState(0.4);
  const [cylinderYaw, setCylinderYaw] = useState(0.25);

  // Cascade specific
  const [cascadeGravity, setCascadeGravity] = useState(0.6);
  const [cascadeStagger, setCascadeStagger] = useState(0.15);
  const [cascadeBounce, setCascadeBounce] = useState(0.35);

  // Helix specific
  const [helixRadius, setHelixRadius] = useState(0.5);
  const [helixPitch, setHelixPitch] = useState(0.7);
  const [helixTwist, setHelixTwist] = useState(1.0);
  const [helixPerspective, setHelixPerspective] = useState(0.4);

  // Gravity specific
  const [gravityWells, setGravityWells] = useState(3);
  const [gravityStrength, setGravityStrength] = useState(1.2);
  const [gravityDecay, setGravityDecay] = useState(100);

  // Flag specific
  const [flagWaveX, setFlagWaveX] = useState(0.06);
  const [flagWaveY, setFlagWaveY] = useState(0.04);
  const [flagRows, setFlagRows] = useState(6);
  const [flagSkew, setFlagSkew] = useState(0);

  // Pendulum specific
  const [pendulumLength, setPendulumLength] = useState(180);
  const [pendulumDamping, setPendulumDamping] = useState(0.02);
  const [pendulumGravity, setPendulumGravity] = useState(1.2);
  const [pendulumSwing, setPendulumSwing] = useState(1.2);
  const [pendulumChainVisible, setPendulumChainVisible] = useState(0.4);
  const [pendulumPhaseSpread, setPendulumPhaseSpread] = useState(0.3);

  // Elastic specific
  const [elasticTension, setElasticTension] = useState(0.6);
  const [elasticDamping, setElasticDamping] = useState(0.15);
  const [elasticStretchX, setElasticStretchX] = useState(1.5);
  const [elasticStretchY, setElasticStretchY] = useState(0.8);
  const [elasticWaveMode, setElasticWaveMode] = useState(0.5);
  const [elasticBounce, setElasticBounce] = useState(0.7);

  // Orbit specific
  const [orbitCount, setOrbitCount] = useState(3);
  const [orbitEccentricity, setOrbitEccentricity] = useState(0.3);
  const [orbitSpeed, setOrbitSpeed] = useState(1.0);
  const [orbitTrail, setOrbitTrail] = useState(0.5);
  const [orbitTilt, setOrbitTilt] = useState(25);
  const [orbitGap, setOrbitGap] = useState(60);

  // Parallax specific
  const [parallaxLayers, setParallaxLayers] = useState(5);
  const [parallaxSpread, setParallaxSpread] = useState(0.8);
  const [parallaxAmount, setParallaxAmount] = useState(120);
  const [parallaxVariety, setParallaxVariety] = useState(0.5);
  const [parallaxDepthStrength, setParallaxDepthStrength] = useState(0.7);
  const [parallaxYDepth, setParallaxYDepth] = useState(0.4);
  const [parallaxNearScale, setParallaxNearScale] = useState(1.1);
  const [parallaxFarScale, setParallaxFarScale] = useState(0.45);
  const [parallaxOpacityDepth, setParallaxOpacityDepth] = useState(0.5);

  // Bounce specific
  const [bounceHeight, setBounceHeight] = useState(0.6);
  const [bounceStagger, setBounceStagger] = useState(0.3);
  const [bounceSquash, setBounceSquash] = useState(0.4);
  const [bounceSpeed, setBounceSpeed] = useState(0.8);
  const [bounceDamp, setBounceDamp] = useState(0.5);
  const [bounceArc, setBounceArc] = useState(0.3);
  const [bounceEcho, setBounceEcho] = useState(0.45);
  const [bounceGravity, setBounceGravity] = useState(0.55);

  // Shatter specific
  const [shatterForce, setShatterForce] = useState(0.55);
  const [shatterSpin, setShatterSpin] = useState(0.8);
  const [shatterGravity, setShatterGravity] = useState(0.3);
  const [shatterDelay, setShatterDelay] = useState(0.5);
  const [shatterBounce, setShatterBounce] = useState(0.3);
  const [shatterFade, setShatterFade] = useState(0.2);
  const [shatterScatter, setShatterScatter] = useState(0.4);
  const [shatterReturn, setShatterReturn] = useState(0.35);

  // Rorschach specific
  const [rorschachMode, setRorschachMode] = useState<RorschachMode>('right');
  const [rorschachSymmetry, setRorschachSymmetry] = useState(0.96);
  const [rorschachFray, setRorschachFray] = useState(0.2);
  const [rorschachLayers, setRorschachLayers] = useState(4);
  const [rorschachPetals, setRorschachPetals] = useState(7);

  // Color & Font
  const [textColor, setTextColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const [fontName, setFontName] = useState(DEFAULT_CANVAS_FONT);
  const [customFontLabel, setCustomFontLabel] = useState('');
  const fontFileRef = useRef<HTMLInputElement>(null);
  const textColorRef = useRef('#7AE9BB');
  const bgColorRef = useRef(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const fontNameRef = useRef(DEFAULT_CANVAS_FONT);
  const [fontLoadVersion, setFontLoadVersion] = useState(0);
  const postFxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const postFxCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const noiseTexRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => { textColorRef.current = textColor; }, [textColor]);
  useEffect(() => { bgColorRef.current = bgColor; }, [bgColor]);
  useEffect(() => { fontNameRef.current = fontName; }, [fontName]);
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let cancelled = false;

    const ensureCanvasFont = async () => {
      try {
        await document.fonts.load(`400 32px ${fontName || DEFAULT_CANVAS_FONT_FAMILY}`);
        await document.fonts.ready;
      } catch (error) {
        if (import.meta.env.DEV) console.warn('Canvas font readiness check failed:', error);
      }

      if (!cancelled) {
        setFontLoadVersion((version) => version + 1);
      }
    };

    void ensureCanvasFont();

    return () => {
      cancelled = true;
    };
  }, [fontName]);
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

  const handleFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const fontFace = new FontFace('TulkitCustom', buffer);
      await fontFace.load();
      document.fonts.add(fontFace);
      setFontName("'TulkitCustom'");
      setCustomFontLabel(file.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Font load error:', err);
    }
  };

  // Presets
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presets, setPresets] = useStoredPresets<Record<string, unknown>>('kineticPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = {
      name: presetName.trim(), type: kineticType, text, textUnit, stageCenterX, stageCenterY, fontSize, speed, amplitude, frequency, spacing, rotation, copies, lineWeight, opacity,
      // Wave
      waveDecay, wavePhase, waveChaos, waveWarp,
      // Spiral
      spiralTightness, spiralGrowth, spiralArms, spiralDrift, spiralDepth,
      // Cylinder
      cylinderRadius, cylinderPerspective, cylinderTilt, cylinderRibbon, cylinderYaw,
      // Cascade
      cascadeGravity, cascadeStagger, cascadeBounce,
      // Helix
      helixRadius, helixPitch, helixTwist, helixPerspective,
      // Gravity
      gravityWells, gravityStrength, gravityDecay,
      // Flag
      flagWaveX, flagWaveY, flagRows, flagSkew,
      // Pendulum
      pendulumLength, pendulumSwing, pendulumGravity, pendulumDamping, pendulumPhaseSpread, pendulumChainVisible,
      // Elastic
      elasticTension, elasticDamping, elasticStretchX, elasticStretchY, elasticWaveMode, elasticBounce,
      // Orbit
      orbitCount, orbitEccentricity, orbitSpeed, orbitTrail, orbitTilt, orbitGap,
      // Parallax
      parallaxLayers, parallaxSpread, parallaxAmount, parallaxVariety, parallaxDepthStrength, parallaxYDepth, parallaxNearScale, parallaxFarScale, parallaxOpacityDepth,
      // Bounce
      bounceHeight, bounceStagger, bounceSquash, bounceSpeed, bounceDamp, bounceArc, bounceEcho, bounceGravity,
      // Shatter
      shatterForce, shatterSpin, shatterGravity, shatterDelay, shatterBounce, shatterFade, shatterScatter, shatterReturn,
      // Rorschach
      rorschachMode, rorschachSymmetry, rorschachFray, rorschachLayers, rorschachPetals,
      // Color & Font
      textColor, bgColor, easingPreset, fontName,
    };
    const newPresets = [...presets, p];
    setPresets(newPresets);
    setPresetName(''); setShowPresetInput(false);
  };

  const loadPreset = (p: Record<string, unknown>) => {
    const presetType: KineticType = kineticTypes.some((t) => t.id === p.type) ? p.type : 'wave';
    setKineticType(presetType); setText(typeof p.text === 'string' ? p.text : DEFAULT_TOOL_TEXT); setFontSize(p.fontSize); setSpeed(p.speed); setAmplitude(p.amplitude); setFrequency(p.frequency); setSpacing(p.spacing); setRotation(p.rotation); setCopies(p.copies); setLineWeight(p.lineWeight); setOpacity(p.opacity);
    const presetTextUnit = p.textUnit === 'line' ? 'chunk' : p.textUnit;
    if (typeof presetTextUnit === 'string' && TEXT_UNIT_OPTIONS.some((option) => option.id === presetTextUnit)) setTextUnit(presetTextUnit as TextUnit);
    if (typeof p.stageCenterX === 'number') setStageCenterX(p.stageCenterX);
    if (typeof p.stageCenterY === 'number') setStageCenterY(p.stageCenterY);
    // Wave
    if (p.waveDecay !== undefined) setWaveDecay(p.waveDecay);
    if (p.wavePhase !== undefined) setWavePhase(p.wavePhase);
    if (p.waveChaos !== undefined) setWaveChaos(p.waveChaos);
    if (p.waveWarp !== undefined) setWaveWarp(p.waveWarp);
    // Spiral
    if (p.spiralTightness !== undefined) setSpiralTightness(p.spiralTightness);
    if (p.spiralGrowth !== undefined) setSpiralGrowth(p.spiralGrowth);
    if (p.spiralArms !== undefined) setSpiralArms(p.spiralArms);
    if (p.spiralDrift !== undefined) setSpiralDrift(p.spiralDrift);
    if (p.spiralDepth !== undefined) setSpiralDepth(p.spiralDepth);
    // Cylinder
    if (p.cylinderRadius !== undefined) setCylinderRadius(p.cylinderRadius);
    if (p.cylinderPerspective !== undefined) setCylinderPerspective(p.cylinderPerspective);
    if (p.cylinderTilt !== undefined) setCylinderTilt(p.cylinderTilt);
    if (p.cylinderRibbon !== undefined) setCylinderRibbon(p.cylinderRibbon);
    if (p.cylinderYaw !== undefined) setCylinderYaw(p.cylinderYaw);
    // Cascade
    if (p.cascadeGravity !== undefined) setCascadeGravity(p.cascadeGravity);
    if (p.cascadeStagger !== undefined) setCascadeStagger(p.cascadeStagger);
    if (p.cascadeBounce !== undefined) setCascadeBounce(p.cascadeBounce);
    // Helix
    if (p.helixRadius !== undefined) setHelixRadius(p.helixRadius);
    if (p.helixPitch !== undefined) setHelixPitch(p.helixPitch);
    if (p.helixTwist !== undefined) setHelixTwist(p.helixTwist);
    if (p.helixPerspective !== undefined) setHelixPerspective(p.helixPerspective);
    // Gravity
    if (p.gravityWells !== undefined) setGravityWells(p.gravityWells);
    if (p.gravityStrength !== undefined) setGravityStrength(p.gravityStrength);
    if (p.gravityDecay !== undefined) setGravityDecay(p.gravityDecay);
    // Flag
    if (p.flagWaveX !== undefined) setFlagWaveX(p.flagWaveX);
    if (p.flagWaveY !== undefined) setFlagWaveY(p.flagWaveY);
    if (p.flagRows !== undefined) setFlagRows(p.flagRows);
    if (p.flagSkew !== undefined) setFlagSkew(p.flagSkew);
    // Pendulum
    if (p.pendulumLength !== undefined) setPendulumLength(p.pendulumLength);
    if (p.pendulumSwing !== undefined) setPendulumSwing(p.pendulumSwing);
    if (p.pendulumGravity !== undefined) setPendulumGravity(p.pendulumGravity);
    if (p.pendulumDamping !== undefined) setPendulumDamping(p.pendulumDamping);
    if (p.pendulumPhaseSpread !== undefined) setPendulumPhaseSpread(p.pendulumPhaseSpread);
    if (p.pendulumChainVisible !== undefined) setPendulumChainVisible(p.pendulumChainVisible);
    // Elastic
    if (p.elasticTension !== undefined) setElasticTension(p.elasticTension);
    if (p.elasticDamping !== undefined) setElasticDamping(p.elasticDamping);
    if (p.elasticStretchX !== undefined) setElasticStretchX(p.elasticStretchX);
    if (p.elasticStretchY !== undefined) setElasticStretchY(p.elasticStretchY);
    if (p.elasticWaveMode !== undefined) setElasticWaveMode(p.elasticWaveMode);
    if (p.elasticBounce !== undefined) setElasticBounce(p.elasticBounce);
    // Orbit
    if (p.orbitCount !== undefined) setOrbitCount(p.orbitCount);
    if (p.orbitEccentricity !== undefined) setOrbitEccentricity(p.orbitEccentricity);
    if (p.orbitSpeed !== undefined) setOrbitSpeed(p.orbitSpeed);
    if (p.orbitTrail !== undefined) setOrbitTrail(p.orbitTrail);
    if (p.orbitTilt !== undefined) setOrbitTilt(p.orbitTilt);
    if (p.orbitGap !== undefined) setOrbitGap(p.orbitGap);
    // Parallax
    if (p.parallaxLayers !== undefined) setParallaxLayers(p.parallaxLayers);
    if (p.parallaxSpread !== undefined) setParallaxSpread(p.parallaxSpread);
    if (p.parallaxAmount !== undefined) setParallaxAmount(p.parallaxAmount);
    if (p.parallaxVariety !== undefined) setParallaxVariety(p.parallaxVariety);
    if (p.parallaxDepthStrength !== undefined) setParallaxDepthStrength(p.parallaxDepthStrength);
    if (p.parallaxYDepth !== undefined) setParallaxYDepth(p.parallaxYDepth);
    if (p.parallaxNearScale !== undefined) setParallaxNearScale(p.parallaxNearScale);
    if (p.parallaxFarScale !== undefined) setParallaxFarScale(p.parallaxFarScale);
    if (p.parallaxOpacityDepth !== undefined) setParallaxOpacityDepth(p.parallaxOpacityDepth);
    // Bounce
    if (p.bounceHeight !== undefined) setBounceHeight(p.bounceHeight);
    if (p.bounceStagger !== undefined) setBounceStagger(p.bounceStagger);
    if (p.bounceSquash !== undefined) setBounceSquash(p.bounceSquash);
    if (p.bounceSpeed !== undefined) setBounceSpeed(p.bounceSpeed);
    if (p.bounceDamp !== undefined) setBounceDamp(p.bounceDamp);
    if (p.bounceArc !== undefined) setBounceArc(p.bounceArc);
    if (p.bounceEcho !== undefined) setBounceEcho(p.bounceEcho);
    if (p.bounceGravity !== undefined) setBounceGravity(p.bounceGravity);
    // Shatter
    if (p.shatterForce !== undefined) setShatterForce(p.shatterForce);
    if (p.shatterSpin !== undefined) setShatterSpin(p.shatterSpin);
    if (p.shatterGravity !== undefined) setShatterGravity(p.shatterGravity);
    if (p.shatterDelay !== undefined) setShatterDelay(p.shatterDelay);
    if (p.shatterBounce !== undefined) setShatterBounce(p.shatterBounce);
    if (p.shatterFade !== undefined) setShatterFade(p.shatterFade);
    if (p.shatterScatter !== undefined) setShatterScatter(p.shatterScatter);
    if (p.shatterReturn !== undefined) setShatterReturn(p.shatterReturn);
    // Rorschach
    if (p.rorschachMode !== undefined && RORSCHACH_MODES.some((m) => m.id === p.rorschachMode)) setRorschachMode(p.rorschachMode);
    if (p.rorschachSymmetry !== undefined) setRorschachSymmetry(p.rorschachSymmetry);
    if (p.rorschachFray !== undefined) setRorschachFray(p.rorschachFray);
    if (p.rorschachLayers !== undefined) setRorschachLayers(p.rorschachLayers);
    if (p.rorschachPetals !== undefined) setRorschachPetals(p.rorschachPetals);
    // Color & Font
    if (p.textColor !== undefined) setTextColor(p.textColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.easingPreset !== undefined) setEasingPreset(p.easingPreset);
    if (p.fontName !== undefined) setFontName(p.fontName);
  };

  const applyRorschachModeSignature = useCallback((mode: RorschachMode) => {
    const recipe = RORSCHACH_MODE_SIGNATURES[mode];
    loadPreset({
      type: 'rorschach',
      text,
      textUnit,
      stageCenterX,
      stageCenterY,
      fontSize,
      speed,
      amplitude,
      frequency,
      spacing,
      rotation,
      copies,
      lineWeight,
      opacity,
      textColor,
      bgColor,
      rorschachMode: mode,
      rorschachSymmetry,
      rorschachFray,
      rorschachLayers,
      rorschachPetals,
      ...recipe,
    });
  }, [
    amplitude,
    bgColor,
    copies,
    fontSize,
    frequency,
    lineWeight,
    loadPreset,
    opacity,
    rotation,
    rorschachFray,
    rorschachLayers,
    rorschachPetals,
    rorschachSymmetry,
    spacing,
    speed,
    stageCenterX,
    stageCenterY,
    text,
    textUnit,
  ]);

  const applyKineticSignature = useCallback((nextType: KineticType) => {
    const recipe = KINETIC_SIGNATURES[nextType];
    loadPreset({
      ...recipe,
      type: nextType,
      text,
      textColor,
      bgColor,
      fontName,
    });
  }, [bgColor, fontName, loadPreset, text, textColor]);

  const deletePreset = (idx: number) => {
    const newPresets = presets.filter((_, i) => i !== idx);
    setPresets(newPresets);
  };

  // Canvas setup & resize
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const resize = (rect: Pick<DOMRectReadOnly, 'width' | 'height'> = container.getBoundingClientRect()) => {
      const dpr = getPreviewDpr();
      let w = rect.width, h = rect.height;
      if (canvasFormat !== 'full') {
        const aspect = FORMAT_RATIOS[canvasFormat];
        if (rect.width / rect.height > aspect) { h = rect.height; w = h * aspect; }
        else { w = rect.width; h = w / aspect; }
      }
      w = Math.max(10, w);
      h = Math.max(10, h);
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      setCanvasDims({ w: Math.round(w * dpr), h: Math.round(h * dpr) });
    };
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(([entry]) => resize(entry.contentRect));
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [canvasFormat]);

  const displayText = useMemo(() => getRenderableText(text).replace(/\s+/g, ' ').trim(), [text]);
  const baseRenderUnits = useMemo(() => getTextUnits(text, textUnit), [text, textUnit]);

  // Build and cache the rendered sequence once per text/copies change.
  const renderChars = useMemo(() => {
    const chars: string[] = [];
    for (let c = 0; c < copies; c++) {
      for (const ch of baseRenderUnits) {
        chars.push(ch);
        if (chars.length >= MAX_RENDER_CHARS) break;
      }
      if (chars.length >= MAX_RENDER_CHARS) break;
    }
    return chars.slice(0, MAX_RENDER_CHARS);
  }, [baseRenderUnits, copies]);

  const getChars = useCallback(() => renderChars, [renderChars]);

  const rorschachTokenPool = useMemo(() => {
    const normalizeToken = (v: string) => v.trim().replace(/\s+/g, ' ').slice(0, 12);
    const source = (displayText || renderChars.join(' ') || DEFAULT_TOOL_TEXT).replace(/\s+/g, ' ').trim();
    const words = source.split(' ').filter(Boolean);
    const raw: string[] = [];
    if (words.length > 1) {
      words.forEach((w) => raw.push(normalizeToken(w)));
      for (let i = 0; i < words.length - 1; i++) raw.push(normalizeToken(`${words[i]} ${words[i + 1]}`));
      for (let i = 0; i < words.length - 2; i++) raw.push(normalizeToken(`${words[i]} ${words[i + 1]} ${words[i + 2]}`));
      raw.push(normalizeToken(words.join(' ')));
    } else if (words.length === 1) {
      const w0 = words[0];
      raw.push(normalizeToken(w0));
      if (w0.length > 4) {
        const cut = Math.max(3, Math.min(8, Math.round(w0.length * 0.66)));
        raw.push(normalizeToken(w0.slice(0, cut)));
        raw.push(normalizeToken(w0.slice(Math.max(0, w0.length - cut))));
      }
    }
    if (raw.length === 0) raw.push(DEFAULT_TOOL_TEXT);
    return Array.from(new Set(raw.filter(Boolean)));
  }, [displayText, renderChars]);

  const getRorschachToken = useCallback((index: number) => {
    const pool = rorschachTokenPool;
    if (!pool.length) return DEFAULT_TOOL_TEXT;
    const i = (index % pool.length + pool.length) % pool.length;
    return pool[i];
  }, [rorschachTokenPool]);

  // Scale factor so effects adapt to canvas size
  const getScale = useCallback((cw: number, ch: number) => Math.min(cw, ch) / 700, []);

  const ensureNoiseTexture = useCallback(() => {
    if (noiseTexRef.current) return noiseTexRef.current;
    const n = document.createElement('canvas');
    n.width = 128;
    n.height = 128;
    const nctx = n.getContext('2d');
    if (!nctx) return n;
    const img = nctx.createImageData(n.width, n.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const h = hash01((i / 4) * 0.913 + 12.37);
      const v = 86 + Math.floor(h * 168);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
    noiseTexRef.current = n;
    return n;
  }, []);

  const applyKineticPostFx = useCallback((ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, t: number) => {
    const profile = KINETIC_FX[kineticType];
    if (!profile) return;

    let fxCanvas = postFxCanvasRef.current;
    let fxCtx = postFxCtxRef.current;
    if (!fxCanvas || !fxCtx || fxCanvas.width !== canvas.width || fxCanvas.height !== canvas.height) {
      fxCanvas = document.createElement('canvas');
      fxCanvas.width = canvas.width;
      fxCanvas.height = canvas.height;
      fxCtx = fxCanvas.getContext('2d', { alpha: true, desynchronized: true });
      postFxCanvasRef.current = fxCanvas;
      postFxCtxRef.current = fxCtx;
      if (!fxCtx) return;
    }

    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    fxCtx.drawImage(canvas, 0, 0);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(fxCanvas, 0, 0);

    const drift = Math.sin(t * (0.45 + profile.pulse * 0.22)) * profile.drift;

    if (profile.glow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 2; i++) {
        const blur = (1.2 + profile.glow * 4.8) * (i + 1);
        const shift = drift * (i === 0 ? 0.8 : -0.6);
        ctx.filter = `blur(${blur}px) saturate(${1.1 + profile.glow * 0.85})`;
        ctx.globalAlpha = 0.045 + profile.glow * (0.085 + i * 0.06);
        ctx.drawImage(fxCanvas, shift, i * 0.5);
      }
      ctx.restore();
    }

    if (profile.chroma > 0.01) {
      const split = 0.6 + profile.chroma * 2.8 + Math.abs(drift) * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = `saturate(${1.06 + profile.chroma * 0.22}) contrast(${1.04 + profile.chroma * 0.16})`;
      ctx.globalAlpha = 0.04 + profile.chroma * 0.07;
      ctx.drawImage(fxCanvas, split, -split * 0.3);
      ctx.globalAlpha = 0.04 + profile.chroma * 0.07;
      ctx.drawImage(fxCanvas, -split, split * 0.35);
      ctx.restore();
    }

    // Keep Kinetic background neutral like Field: depth shading follows selected bg.
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, colorWithAlpha(bgColorRef.current, 0.1 + profile.vignette * 0.05));
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.015)');
    grad.addColorStop(1, `rgba(0, 0, 0, ${0.08 + profile.vignette * 0.1})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (profile.scan > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.035 + profile.scan * 0.08;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      const step = Math.max(2, Math.round(5 - profile.scan * 2.2));
      const phaseY = Math.floor((t * 65 * (0.7 + profile.scan * 0.8)) % step);
      for (let y = phaseY; y < canvas.height; y += step) {
        ctx.fillRect(0, y, canvas.width, 1);
      }
      ctx.restore();
    }

    if (profile.grain > 0.01) {
      const noise = ensureNoiseTexture();
      const nw = noise.width;
      const nh = noise.height;
      const sx = Math.floor((t * 26 + profile.hueB * 0.4) % nw);
      const sy = Math.floor((t * 18 + profile.hueA * 0.27) % nh);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.018 + profile.grain * 0.055;
      for (let y = -nh + sy; y < canvas.height; y += nh) {
        for (let x = -nw + sx; x < canvas.width; x += nw) {
          ctx.drawImage(noise, x, y);
        }
      }
      ctx.restore();
    }

    if (profile.vignette > 0.01) {
      ctx.save();
      const rg = ctx.createRadialGradient(
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.1,
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.75
      );
      rg.addColorStop(0, 'rgba(0, 0, 0, 0)');
      rg.addColorStop(0.7, `rgba(0, 0, 0, ${0.04 + profile.vignette * 0.08})`);
      rg.addColorStop(1, `rgba(0, 0, 0, ${0.12 + profile.vignette * 0.2})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [kineticType, ensureNoiseTexture]);

  // Rendering functions
  const renderWave = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const amp = amplitude * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const layout = getLinearUnitLayout(chars, fs, sp);
    const startX = (cw - layout.totalWidth) / 2;

    for (let i = 0; i < chars.length; i++) {
      const x = startX + layout.centers[i];
      const seed = hash01(i * 17.13 + chars.length * 0.31);
      const phase = x * frequency + t * speed * 2 + wavePhase + seed * waveChaos * Math.PI;
      const decay = waveDecay > 0 ? Math.exp(-i * waveDecay * 0.05) : 1;
      const micro = Math.sin(phase * (1.25 + waveWarp * 0.5) + i * 0.23) * amp * 0.22 * waveWarp;
      const y = ch / 2 + Math.sin(phase) * amp * decay + micro;
      const waveSlope = (Math.cos(phase) + Math.cos(phase * 1.17) * waveWarp * 0.45) * amp * frequency * decay;
      const angle = Math.atan2(waveSlope, 1) + (rotation * Math.PI / 180);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = opacity;
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, amplitude, frequency, spacing, rotation, lineWeight, opacity, waveDecay, wavePhase, waveChaos, waveWarp]);

  const renderSpiral = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    for (let arm = 0; arm < spiralArms; arm++) {
      const armOffset = (arm / spiralArms) * Math.PI * 2;
      for (let i = 0; i < chars.length; i++) {
        const drift = Math.sin(t * speed * 0.75 + i * 0.31 + arm * 0.5) * spiralDrift * 25 * sf;
        const angle = i * (spiralTightness * 0.1) + t * speed + armOffset + drift * 0.03;
        const radius = spiralGrowth * 3 * sf * (i + 1) + drift;
        const depth = 1 + Math.sin(angle * 1.4 + i * 0.13) * spiralDepth * 0.35;
        const x = cx + radius * Math.cos(angle) * depth;
        const y = cy + radius * Math.sin(angle);
        const charAngle = angle + Math.PI / 2 + (rotation * Math.PI / 180);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(charAngle);
        ctx.scale(depth, depth);
        ctx.globalAlpha = Math.max(0.1, opacity - i * 0.01 + spiralDepth * 0.1);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spiralTightness, spiralGrowth, spiralArms, spiralDrift, spiralDepth, rotation, lineWeight, opacity, stageCenterX, stageCenterY]);

  const renderCylinder = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const angleStep = (Math.PI * 2) / chars.length;
    const cylR = cylinderRadius * sf;

    // Sort by z for proper depth
    const tiltRad = cylinderTilt * Math.PI / 180;
    const charData = chars.map((ch, i) => {
      const angle = i * angleStep + t * speed;
      const ribbon = Math.sin(angle * 2.1 + t * speed * 1.2) * cylinderRibbon * cylR * 0.18;
      const rawX = cylR * Math.sin(angle) + ribbon;
      const z = cylR * Math.cos(angle);
      const yaw = Math.sin(angle + t * speed * 0.7) * cylinderYaw * 0.6;
      const x = cx + rawX * Math.cos(tiltRad + yaw);
      const y = cy + rawX * Math.sin(tiltRad + yaw);
      const scale = cylinderPerspective / (cylinderPerspective + z);
      return { char: ch, x, y, z, scale, angle };
    }).sort((a, b) => a.z - b.z);

    for (const cd of charData) {
      const alpha = Math.max(0.08, ((cd.z + cylR) / (2 * cylR)) * opacity);
      ctx.save();
      ctx.translate(cd.x, cd.y);
      ctx.scale(cd.scale, cd.scale);
      ctx.rotate(rotation * Math.PI / 180 + Math.sin(cd.angle * 1.7) * cylinderRibbon * 0.15);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(cd.char, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, cylinderRadius, cylinderPerspective, cylinderTilt, cylinderRibbon, cylinderYaw, rotation, lineWeight, opacity, stageCenterX, stageCenterY]);

  const renderCascade = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const layout = getLinearUnitLayout(chars, fs, sp);
    const startX = (cw - layout.totalWidth) / 2;
    const period = 4 + chars.length * cascadeStagger;

    for (let i = 0; i < chars.length; i++) {
      const delay = i * cascadeStagger;
      const localT = ((t * speed + 10) % period) - delay;
      if (localT < 0) continue;

      const g = cascadeGravity * 800 * sf;
      let y = g * localT * localT * 0.5;
      const groundY = ch * 0.7;
      const x = startX + layout.centers[i];

      // Bounce
      if (y > groundY) {
        const bounceT = localT - Math.sqrt(2 * groundY / g);
        const bounceV = Math.sqrt(2 * g * groundY) * cascadeBounce;
        y = groundY - bounceV * bounceT + g * bounceT * bounceT * 0.5;
        if (y > groundY) y = groundY;
      }

      ctx.save();
      ctx.translate(x, y + ch * 0.05);
      ctx.rotate(rotation * Math.PI / 180);
      ctx.globalAlpha = Math.max(0.1, opacity - Math.max(0, localT - 2) * 0.15);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, cascadeGravity, cascadeStagger, cascadeBounce, rotation, lineWeight, opacity]);

  const renderHelix = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const chars = getChars();
    if (!chars.length) return;
    const s = getScale(cw, ch);
    ctx.save();
    ctx.scale(s, s);
    const w = cw / s, h = ch / s;
    const cx = w / 2, cy = h / 2;
    const fontFamily = fontNameRef.current;
    ctx.font = `${lineWeight} ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    const totalAngle = Math.PI * 2 * (2 + helixTwist * 4);
    for (let i = 0; i < chars.length; i++) {
      const frac = i / chars.length;
      const angle = frac * totalAngle + t * speed;
      const y = cy + (frac - 0.5) * h * 0.7 * helixPitch;
      const xOff = Math.cos(angle) * w * 0.25 * helixRadius;
      const z = Math.sin(angle);
      const perspective = 0.6 + (z + 1) * 0.2 * (1 + helixPerspective);
      const x = cx + xOff * perspective;
      const alpha = (0.3 + (z + 1) * 0.35) * opacity;
      const sz = 0.7 + (z + 1) * 0.15 * (1 + helixPerspective * 0.5);
      ctx.globalAlpha = alpha;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sz, sz);
      ctx.rotate(rotation * Math.PI / 180);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, helixRadius, helixPitch, helixTwist, helixPerspective, rotation, lineWeight, opacity]);

  const renderGravity = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    // Create gravity wells that orbit
    const wells: { x: number; y: number }[] = [];
    for (let i = 0; i < gravityWells; i++) {
      const angle = (i / gravityWells) * Math.PI * 2 + t * speed * 0.4;
      const orbitR = Math.min(cw, ch) * 0.22;
      wells.push({
        x: cw * stageCenterX + orbitR * Math.cos(angle + i * 1.2),
        y: ch * stageCenterY + orbitR * Math.sin(angle * 0.7 + i * 0.9)
      });
    }

    // Distribute characters and apply gravity
    const layout = getLinearUnitLayout(chars, fs, sp);
    const startX = (cw - layout.totalWidth) / 2;

    for (let i = 0; i < chars.length; i++) {
      let x = startX + layout.centers[i];
      let y = ch * stageCenterY;

      // Apply gravitational pull from each well
      for (const well of wells) {
        const dx = well.x - x;
        const dy = well.y - y;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        const force = gravityStrength * 800 * sf / (dist * dist + gravityDecay * sf);
        x += dx * force;
        y += dy * force;
      }

      const distFromCenter = Math.sqrt((x - cw * stageCenterX) ** 2 + (y - ch * stageCenterY) ** 2);
      const a = Math.max(0.12, opacity - distFromCenter * 0.001);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation * Math.PI / 180 + Math.sin(t * speed + i * 0.3) * 0.15);
      ctx.globalAlpha = a;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, gravityWells, gravityStrength, gravityDecay, stageCenterX, stageCenterY]);

  const renderFlag = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const baseText = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const amp = amplitude * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const rows = flagRows;
    const charW = fs * 0.6 + sp;
    const rowH = fs * 1.2;
    const cols = Math.max(1, Math.floor((cw * 0.7) / charW));
    const startX = cw * 0.15;
    const startY = (ch - rows * rowH) / 2;

    let charIdx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch0 = baseText[charIdx % baseText.length];
        charIdx++;
        const bx = startX + c * charW;
        const by = startY + r * rowH;
        const dx = Math.sin(c * flagWaveX * 10 + t * speed * 2 + r * 0.5) * amp * 0.5;
        const dy = Math.cos(r * flagWaveY * 10 + t * speed * 1.5 + c * 0.3) * amp * 0.3;

        const skewOff = flagSkew * c * 0.02;
        ctx.save();
        ctx.translate(bx + dx, by + dy + skewOff * fs);
        ctx.rotate(rotation * Math.PI / 180);
        ctx.globalAlpha = opacity;
        ctx.fillText(ch0, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, amplitude, spacing, flagWaveX, flagWaveY, flagRows, flagSkew, rotation, lineWeight, opacity]);

  const renderPendulum = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const anchorY = ch * stageCenterY;
    const layout = getLinearUnitLayout(chars, fs, sp * 0.5);
    const startX = cw * stageCenterX - layout.totalWidth * 0.5;
    const pLen = pendulumLength * sf;

    for (let i = 0; i < chars.length; i++) {
      const anchorX = startX + layout.centers[i];
      const phaseOff = i * pendulumPhaseSpread;
      const dampFactor = Math.exp(-t * pendulumDamping * 0.1);
      const angle = Math.sin(t * speed * pendulumGravity + phaseOff) * pendulumSwing * dampFactor;
      const bobX = anchorX + Math.sin(angle) * pLen;
      const bobY = anchorY + Math.cos(angle) * pLen;

      // Draw chain line
      if (pendulumChainVisible > 0) {
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(bobX, bobY);
        ctx.strokeStyle = colorWithAlpha(textColorRef.current, pendulumChainVisible * 0.4);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Anchor dot
        ctx.beginPath();
        ctx.arc(anchorX, anchorY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, pendulumChainVisible * 0.6);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(bobX, bobY);
      ctx.rotate(angle * 0.5 + rotation * Math.PI / 180);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, pendulumLength, pendulumDamping, pendulumGravity, pendulumSwing, pendulumChainVisible, pendulumPhaseSpread, stageCenterX, stageCenterY]);

  const renderElastic = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const totalW = chars.length * (fs * 0.6 + sp);
    const startX = (cw - totalW) / 2;

    for (let i = 0; i < chars.length; i++) {
      const phase = t * speed * 2 + i * elasticWaveMode;
      const springX = Math.sin(phase) * elasticStretchX * 30 * sf;
      const springY = Math.cos(phase * 0.7 + i * 0.4) * elasticStretchY * 25 * sf;
      
      // Elastic tension - characters bounce back harder to center
      const tensionPull = elasticTension;
      const dampedX = springX * Math.exp(-Math.abs(springX) * elasticDamping * 0.01);
      const dampedY = springY * Math.exp(-Math.abs(springY) * elasticDamping * 0.01);
      
      // Bounce squash/stretch
      const bouncePhase = Math.sin(phase * 1.5);
      const scaleX = 1 + bouncePhase * elasticBounce * 0.3 * tensionPull;
      const scaleY = 1 - bouncePhase * elasticBounce * 0.2 * tensionPull;

      const x = startX + i * (fs * 0.6 + sp) + fs * 0.3 + dampedX;
      const y = ch / 2 + dampedY;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scaleX, scaleY);
      ctx.rotate(rotation * Math.PI / 180 + dampedX * 0.003);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, elasticTension, elasticDamping, elasticStretchX, elasticStretchY, elasticWaveMode, elasticBounce]);

  const renderOrbit = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const fontStr = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw / 2; const cy = ch / 2;
    const charsPerOrbit = Math.max(1, Math.ceil(chars.length / orbitCount));
    const tiltRad = orbitTilt * Math.PI / 180;

    for (let orb = 0; orb < orbitCount; orb++) {
      const baseR = (orb + 1) * orbitGap * sf;
      const orbAngle = (orb / orbitCount) * Math.PI;
      const ecc = orbitEccentricity;

      // Draw orbit path
      if (orbitTrail > 0) {
        ctx.beginPath();
        for (let a = 0; a < Math.PI * 2; a += 0.05) {
          const r = baseR * (1 - ecc * ecc) / (1 + ecc * Math.cos(a));
          const ox = cx + r * Math.cos(a) * Math.cos(orbAngle) - r * Math.sin(a) * Math.sin(orbAngle) * Math.sin(tiltRad);
          const oy = cy + r * Math.sin(a) * Math.cos(tiltRad);
          if (a === 0) ctx.moveTo(ox, oy); else ctx.lineTo(ox, oy);
        }
        ctx.closePath();
        ctx.strokeStyle = colorWithAlpha(textColorRef.current, orbitTrail * 0.15);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (let i = 0; i < charsPerOrbit; i++) {
        const ci = orb * charsPerOrbit + i;
        if (ci >= chars.length) break;
        const angle = (i / charsPerOrbit) * Math.PI * 2 + t * speed * orbitSpeed * (orb % 2 === 0 ? 1 : -0.7);
        const r = baseR * (1 - ecc * ecc) / (1 + ecc * Math.cos(angle));
        const x = cx + r * Math.cos(angle) * Math.cos(orbAngle) - r * Math.sin(angle) * Math.sin(orbAngle) * Math.sin(tiltRad);
        const y = cy + r * Math.sin(angle) * Math.cos(tiltRad);
        const z = r * Math.sin(angle) * Math.sin(tiltRad);
        const depthAlpha = 0.4 + 0.6 * ((z + baseR) / (2 * baseR));

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + rotation * Math.PI / 180);
        ctx.globalAlpha = Math.max(0.1, opacity * depthAlpha);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[ci], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, rotation, lineWeight, opacity, orbitCount, orbitEccentricity, orbitSpeed, orbitTrail, orbitTilt, orbitGap]);

  const renderBounce = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const chars = getChars();
    if (!chars.length) return;
    const s = getScale(cw, ch);
    ctx.save();
    ctx.scale(s, s);
    const w = cw / s, h = ch / s;
    const fontFamily = fontNameRef.current;
    ctx.font = `${lineWeight} ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseY = h * 0.6;
    const groundY = baseY + fontSize * 0.3;
    const totalW = chars.length * fontSize * spacing;
    const startX = (w - totalW) / 2 + fontSize * spacing / 2;
    const trailCount = Math.max(2, Math.floor(3 + bounceEcho * 8));

    for (let i = 0; i < chars.length; i++) {
      const x = startX + i * fontSize * spacing;
      // Per-character height variation using a seeded offset
      const heightVar = 0.7 + 0.6 * Math.abs(Math.sin(i * 2.347 + 0.5));
      const phase = t * speed * (2 + bounceSpeed * 3) + i * bounceStagger * 0.5;
      const bounce = Math.abs(Math.sin(phase));
      const maxHeight = h * (0.08 + bounceGravity * 0.12) * bounceHeight * heightVar;
      const height = maxHeight * bounce;
      const dampFactor = 1 - bounceDamp * (1 - bounce) * (0.2 + bounceGravity * 0.25);
      const arc = Math.sin(phase) * bounceArc * 15;
      const y = baseY - height * dampFactor;

      // Squash & stretch — strong squash at ground, stretch at peak
      const squashX = 1 + (1 - bounce) * bounceSquash * 0.6;
      const squashY = 1 / squashX;

      // Draw shadow on the ground beneath each character
      ctx.save();
      ctx.translate(x + arc * 0.5, groundY);
      const shadowScale = 0.3 + 0.7 * (1 - bounce);
      const shadowAlpha = (0.08 + 0.16 * (1 - bounce)) * opacity * (0.8 + bounceEcho * 0.4);
      ctx.scale(squashX * 1.2 * shadowScale + 0.3, 0.15);
      ctx.globalAlpha = shadowAlpha;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.beginPath();
      ctx.ellipse(0, 0, fontSize * 0.5, fontSize * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Draw trail / afterimage (previous positions with decreasing opacity)
      for (let trail = trailCount; trail >= 1; trail--) {
        const trailT = t - trail * 0.025;
        const trailPhase = trailT * speed * (2 + bounceSpeed * 3) + i * bounceStagger * 0.5;
        const trailBounce = Math.abs(Math.sin(trailPhase));
        const trailHeight = maxHeight * trailBounce;
        const trailDamp = 1 - bounceDamp * (1 - trailBounce) * 0.3;
        const trailArc = Math.sin(trailPhase) * bounceArc * 15;
        const trailY = baseY - trailHeight * trailDamp;
        const trailAlpha = opacity * (0.06 + 0.05 * (trailCount - trail)) * (1 - trail / (trailCount + 1)) * (0.5 + bounceEcho);

        ctx.save();
        ctx.translate(x + trailArc, trailY);
        ctx.rotate(rotation * Math.PI / 180 + trailArc * 0.02);
        ctx.globalAlpha = trailAlpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 0.5);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }

      // Draw main character with squash/stretch
      ctx.save();
      ctx.translate(x + arc, y);
      ctx.rotate(rotation * Math.PI / 180 + arc * 0.02);
      ctx.scale(squashX, squashY);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, bounceHeight, bounceStagger, bounceSquash, bounceSpeed, bounceDamp, bounceArc, bounceEcho, bounceGravity]);

  const renderParallax = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const totalWidth = chars.length * (fs * 0.6 + sp);
    const startX = (cw - totalWidth) / 2;
    const cy = ch / 2;
    const layers = Math.max(2, Math.min(12, Math.round(parallaxLayers)));
    const variety = parallaxVariety;
    const depthStr = parallaxDepthStrength;
    const nearS = parallaxNearScale;
    const farS = parallaxFarScale;
    const scaleRange = nearS - farS;
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const layer = i % layers;
      const layerNorm = layer / (layers - 1 || 1);
      const depth = depthStr * layerNorm + (1 - depthStr) * 0.5;
      const depthSpeed = 1 + depth * parallaxSpread * 2.5;
      const dx = (t * speed * parallaxAmount * depthSpeed * sf * 0.5) % (cw * 1.5) - cw * 0.25;
      const baseX = startX + i * (fs * 0.6 + sp) + fs * 0.3;
      const x = baseX + dx;

      const yDrift = Math.sin(t * speed * 1.2 + i * 0.5) * ch * 0.08 * (1 - depth * parallaxYDepth);
      const offsetY = Math.sin(i * 0.7 + t * speed * 0.8) * variety * ch * 0.12;
      const arcY = (i / (chars.length - 1 || 1) - 0.5) * (i / (chars.length - 1 || 1) - 0.5) * variety * ch * 0.15;
      const scatterY = (hash01(i * 3.1) - 0.5) * variety * ch * 0.2;
      const y = cy + yDrift + offsetY + arcY + scatterY;

      const scale = farS + (1 - depth) * scaleRange + (hash01(i * 1.7) - 0.5) * variety * 0.15;
      const rotExtra = (hash01(i * 2.3) - 0.5) * variety * 0.15 * Math.PI + Math.sin(t * speed + i * 0.4) * variety * 0.08;
      const alpha = 1 - parallaxOpacityDepth * depth;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.rotate(rotation * Math.PI / 180 + rotExtra);
      ctx.globalAlpha = alpha * opacity;
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, parallaxLayers, parallaxSpread, parallaxAmount, parallaxVariety, parallaxDepthStrength, parallaxYDepth, parallaxNearScale, parallaxFarScale, parallaxOpacityDepth]);

  const renderShatter = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    ctx.save(); ctx.scale(dpr, dpr);
    const chars = getChars();
    const fs = fontSize * sf;
    const sp = spacing * sf;
    const totalWidth = chars.length * (fs * 0.6 + sp);
    const startX = (cw - totalWidth) / 2;
    const cycle = (t * speed * 1.5) % (Math.PI * 2);
    const progress = (Math.sin(cycle) + 1) / 2;
    const distMax = Math.min(cw, ch) * 0.42 * shatterForce * sf;
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, opacity);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const baseX = startX + i * (fs * 0.6 + sp) + fs * 0.3;
      const baseY = ch / 2;
      const angle = hash01(i * 137.5 + 7) * Math.PI * 2;
      const dist = progress * distMax * (0.6 + hash01(i * 0.4) * 0.8);
      const returnMix = shatterReturn * (1 - progress);
      const x = baseX + Math.cos(angle) * dist * (1 - returnMix);
      const y = baseY + Math.sin(angle) * dist * (1 - returnMix);
      const rot = progress * Math.PI * 2 * shatterSpin * (hash01(i * 2) > 0.5 ? 1 : -1) + rotation * Math.PI / 180;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, rotation, lineWeight, opacity, shatterForce, shatterSpin, shatterReturn]);

  const renderRibbon = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const track = fs * (0.55 + spacing * 0.06);
    const span = chars.length * track;
    const startX = cw * 0.5 - span * 0.5;
    const amp = amplitude * sf * 0.7;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const x = startX + i * track;
      const phase = t * speed * 1.7 + i * (0.32 + frequency * 1.5);
      const ribbonA = Math.sin(phase) * amp * 0.45;
      const ribbonB = Math.sin(phase * 1.15 + Math.PI * 0.5) * amp * 0.32;
      const y = ch * 0.48 + ribbonA + ribbonB;
      const ang = Math.atan2(Math.cos(phase) * amp * 0.3, track) + rotation * Math.PI / 180;
      const echo = Math.sin(phase * 0.7) * amp * 0.16;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = opacity * 0.36;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], -echo, -echo * 0.5);
      ctx.globalAlpha = opacity * 0.9;
      ctx.fillText(chars[i], 0, 0);
      ctx.globalAlpha = opacity * 0.45;
      ctx.fillText(chars[i], echo * 0.9, echo * 0.3);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, lineWeight, opacity, rotation]);

  const renderQuake = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const step = fs * (0.5 + spacing * 0.045);
    const span = chars.length * step;
    const startX = cw * 0.5 - span * 0.5;
    const quakeAmp = amplitude * sf * 0.25;
    const quakeFreq = 18 + frequency * 260;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const x = startX + i * step;
      const tremor = t * speed * quakeFreq + i * 0.77;
      const jx = (Math.sin(tremor * 1.12) + Math.cos(tremor * 0.57)) * quakeAmp;
      const jy = (Math.cos(tremor * 1.38) + Math.sin(tremor * 0.83)) * quakeAmp * 0.75;
      const rot = Math.sin(tremor * 0.4) * 0.24 + rotation * Math.PI / 180;

      ctx.save();
      ctx.translate(x + jx, ch * 0.52 + jy);
      ctx.rotate(rot);
      ctx.globalAlpha = opacity * 0.35;
      ctx.fillStyle = 'rgba(255, 96, 120, 0.85)';
      ctx.fillText(chars[i], -2.6, 0.5);
      ctx.fillStyle = 'rgba(96, 164, 255, 0.85)';
      ctx.fillText(chars[i], 2.4, -0.4);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, lineWeight, opacity, rotation]);

  const renderMirage = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const step = fs * (0.56 + spacing * 0.05);
    const span = chars.length * step;
    const startX = cw * 0.5 - span * 0.5;
    const heat = amplitude * sf * 0.22;
    const shimmer = 0.8 + frequency * 16;
    const rows = 4;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const baseX = startX + i * step;
      const baseY = ch * 0.5;
      for (let r = 0; r < rows; r++) {
        const rf = r / Math.max(1, rows - 1);
        const phase = t * speed * (1.4 + rf * 0.9) + i * (0.24 + rf * 0.18);
        const wave = Math.sin(phase * shimmer + rf * 3.7) * heat * (1 - rf * 0.32);
        const yShift = (rf - 0.5) * fs * 0.3;
        ctx.save();
        ctx.translate(baseX + wave, baseY + yShift);
        ctx.rotate(Math.sin(phase * 0.5) * 0.06 + rotation * Math.PI / 180);
        ctx.globalAlpha = opacity * (0.2 + (1 - Math.abs(rf - 0.5) * 1.6) * 0.68);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, lineWeight, opacity, rotation]);

  const renderLattice = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const cols = budgetCount(Math.max(4, Math.min(20, Math.round(6 + copies * 0.9))), budget, 4, 20);
    const rows = budgetCount(Math.max(3, Math.min(14, Math.round(3 + copies * 0.6))), budget, 3, 14);
    const spanW = cw * 0.8;
    const spanH = ch * 0.64;
    const cellW = spanW / cols;
    const cellH = spanH / rows;
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const yaw = t * speed * (0.18 + frequency * 1.8);
    const pitch = Math.sin(t * speed * 0.4) * 0.35;
    const depth = amplitude * sf * 2.1;
    const items: { x: number; y: number; z: number; ch: string; ang: number; sc: number }[] = [];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gx = (c - (cols - 1) * 0.5) * cellW;
        const gy = (r - (rows - 1) * 0.5) * cellH;
        const wave = Math.sin((c * 0.45 + r * 0.37) + t * speed * 1.2) * depth;
        const x1 = gx * Math.cos(yaw) - wave * Math.sin(yaw);
        const z1 = gx * Math.sin(yaw) + wave * Math.cos(yaw);
        const y1 = gy * Math.cos(pitch) - z1 * Math.sin(pitch);
        const z2 = gy * Math.sin(pitch) + z1 * Math.cos(pitch);
        const persp = 1 / (1 + Math.max(-260, z2) / 900);
        items.push({
          x: cx + x1 * persp,
          y: cy + y1 * persp,
          z: z2,
          ch: chars[idx % chars.length],
          ang: Math.atan2(y1, x1) * 0.15 + rotation * Math.PI / 180,
          sc: Math.max(0.35, Math.min(2.2, persp))
        });
        idx++;
      }
    }
    items.sort((a, b) => a.z - b.z);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.ang);
      ctx.scale(it.sc, it.sc);
      ctx.globalAlpha = Math.max(0.1, opacity * (0.45 + (it.sc - 0.35) * 0.38));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(it.ch, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderPulsewarp = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const rings = Math.max(2, Math.min(12, copies + 2));
    const maxR = Math.min(cw, ch) * 0.44;
    const pulseR = (Math.sin(t * speed * (0.8 + frequency * 4)) + 1) * 0.5;
    let idx = 0;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rings; r++) {
      const rf = (r + 1) / rings;
      const baseR = maxR * rf;
      const ringPulse = Math.sin(t * speed * (1.5 + rf * 1.4) + r * 0.8);
      const radius = Math.max(8, baseR + ringPulse * amplitude * sf * 0.22);
      const count = Math.max(6, Math.floor(8 + rf * 20 + spacing * 0.18));
      for (let i = 0; i < count; i++) {
        const af = i / count;
        const a = af * Math.PI * 2 + t * speed * (0.2 + rf * 1.6) + r * 0.3;
        const warp = Math.sin(a * (2 + frequency * 20) + t * speed * 2.2) * amplitude * sf * 0.09;
        const x = cx + Math.cos(a) * (radius + warp);
        const y = cy + Math.sin(a) * (radius - warp * 0.5);
        const sz = Math.max(7, fs * (0.45 + rf * 0.7 + pulseR * 0.22));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5 + rotation * Math.PI / 180);
        ctx.globalAlpha = Math.max(0.08, opacity * (0.22 + rf * 0.74));
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[idx % chars.length], 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderGlyphs = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const count = Math.max(36, Math.min(280, chars.length * 8));
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const cloudR = Math.min(cw, ch) * 0.32 + amplitude * sf * 0.6;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const seed = i * 0.173 + chars.length * 0.319;
      const n1 = hash01(seed * 21.13);
      const n2 = hash01(seed * 47.73 + 0.2);
      const ang = n1 * Math.PI * 2 + t * speed * (0.18 + n2 * 0.9);
      const rad = (0.2 + n2 * 0.8) * cloudR;
      const swirl = Math.sin(t * speed * (0.7 + n1 * 1.4) + i * 0.19) * amplitude * sf * 0.18;
      const x = cx + Math.cos(ang) * (rad + swirl);
      const y = cy + Math.sin(ang) * (rad - swirl * 0.7);
      const z = Math.sin(ang * 1.6 + t * speed * 0.9 + i * 0.04);
      const sz = Math.max(6, fs * (0.32 + n1 * 0.9 + (z + 1) * 0.2));
      const a = Math.max(0.08, opacity * (0.16 + n2 * 0.66 + (z + 1) * 0.1));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang * 0.42 + rotation * Math.PI / 180 + z * 0.16);
      ctx.globalAlpha = a;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, amplitude, lineWeight, opacity, rotation]);

  const renderPrism = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const track = fs * (0.52 + spacing * 0.05);
    const span = chars.length * track;
    const startX = cw * 0.5 - span * 0.5;
    const facets = Math.max(3, Math.min(10, copies + 2));
    const radius = amplitude * sf * 0.32 + fs * 0.2;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      const baseX = startX + i * track;
      const phase = t * speed * (1.1 + frequency * 9) + i * 0.31;
      const baseY = ch * 0.5 + Math.sin(phase * 0.65) * amplitude * sf * 0.16;
      for (let f = 0; f < facets; f++) {
        const ff = f / facets;
        const a = ff * Math.PI * 2 + phase;
        const jitter = Math.sin(a * 1.2 + i * 0.19) * amplitude * sf * 0.14;
        const x = baseX + Math.cos(a) * radius + jitter * 0.22;
        const y = baseY + Math.sin(a * 1.35) * radius * 0.58;
        const sc = 0.55 + (1 - ff) * 0.55;
        const alpha = Math.max(0.06, opacity * (0.12 + (1 - ff) * 0.7));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a * 0.22 + rotation * Math.PI / 180);
        ctx.scale(f % 2 === 0 ? sc : -sc, sc);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderTotem = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const tiers = Math.max(3, Math.min(12, copies + 3));
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let tier = 0; tier < tiers; tier++) {
      const tf = tiers <= 1 ? 0 : tier / (tiers - 1);
      const yBase = ch * (0.16 + tf * 0.7);
      const ring = Math.sin(t * speed * (1.2 + tf * 0.8) + tier * 0.75) * amplitude * sf * 0.26;
      const count = Math.max(6, Math.round(chars.length * (0.8 + tf * 0.85)));
      const step = fs * (0.38 + spacing * 0.035 + tf * 0.06);
      const span = count * step;
      const startX = cw * 0.5 - span * 0.5;
      for (let i = 0; i < count; i++) {
        const idx = (i + tier) % chars.length;
        const x = startX + i * step;
        const bend = Math.sin(i * 0.42 + t * speed * 1.5 + tier * 0.64) * ring;
        const z = 0.5 + 0.5 * Math.cos(i * 0.22 + tier * 0.5 + t * speed);
        const sz = Math.max(7, fs * (0.42 + tf * 0.58 + z * 0.22));
        const alpha = Math.max(0.08, opacity * (0.1 + tf * 0.28 + z * 0.52));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x + bend, yBase);
        ctx.rotate((bend / Math.max(1, step)) * 0.45 + rotation * Math.PI / 180);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[idx], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, spacing, amplitude, copies, lineWeight, opacity, rotation]);

  const renderArcade = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const lanes = Math.max(4, Math.min(18, copies + 4));
    const steps = Math.max(16, Math.min(84, 20 + Math.round(amplitude * 0.16)));
    const cx = cw * 0.5;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let idx = 0;
    for (let s = 0; s < steps; s++) {
      const zRaw = (s / steps + t * speed * (0.18 + frequency * 2.8)) % 1;
      const z = zRaw < 0 ? zRaw + 1 : zRaw;
      const depth = 1 - z;
      const y = ch * (0.12 + z * 0.78);
      const laneSpan = cw * (0.08 + z * 0.78);
      const laneStep = laneSpan / Math.max(1, lanes - 1);
      const sz = Math.max(6, fs * (0.24 + z * 1.06));
      const alpha = Math.max(0.06, opacity * (0.08 + depth * 0.82));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      for (let lane = 0; lane < lanes; lane++) {
        const lx = -laneSpan * 0.5 + lane * laneStep;
        const jitter = Math.sin(t * speed * (2.2 + lane * 0.08) + s * 0.3 + lane) * amplitude * sf * 0.08;
        const x = cx + lx + jitter;
        const tilt = (lane - (lanes - 1) * 0.5) * 0.02 + rotation * Math.PI / 180;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[idx % chars.length], 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderNebula = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const arms = Math.max(2, Math.min(8, copies + 1));
    const perArm = Math.max(16, Math.min(96, chars.length * 2 + Math.round(amplitude * 0.12)));
    const maxR = Math.min(cw, ch) * 0.45;
    const turbulence = amplitude * sf * (0.08 + frequency * 1.2);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let arm = 0; arm < arms; arm++) {
      const armOffset = (arm / arms) * Math.PI * 2;
      for (let i = 0; i < perArm; i++) {
        const uf = perArm <= 1 ? 0 : i / (perArm - 1);
        const ang = armOffset + uf * Math.PI * (4.5 + frequency * 18) + t * speed * (0.26 + arm * 0.08);
        const baseR = uf * maxR;
        const turb = hash01((arm + 1) * 173.1 + i * 19.7) - 0.5;
        const warp = Math.sin(uf * 8 + t * speed * 1.6 + arm * 0.9) * amplitude * sf * 0.2;
        const x = cx + Math.cos(ang) * (baseR + warp) + Math.cos(ang * 2.4 + arm) * turb * turbulence;
        const y = cy + Math.sin(ang) * (baseR * 0.62 + warp * 0.6) + Math.sin(ang * 1.9) * turb * turbulence * 0.82;
        const z = 1 - uf;
        const sz = Math.max(6, fs * (0.2 + z * 1.02));
        const alpha = Math.max(0.05, opacity * (0.05 + z * z * 0.84));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang + rotation * Math.PI / 180);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + arm) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderSlitscan = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fullText = chars.join('');
    const fs = fontSize * sf;
    const strips = Math.max(6, Math.min(30, copies * 3 + 6));
    const regionH = ch * 0.7;
    const bandH = regionH / strips;
    const top = ch * 0.15;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let s = 0; s < strips; s++) {
      const sfac = strips <= 1 ? 0 : s / (strips - 1);
      const localT = t - sfac * (0.25 + frequency * 1.4);
      const y = top + s * bandH;
      const shift = Math.sin(localT * speed * (1.8 + frequency * 15) + s * 0.68) * amplitude * sf * 0.8;
      const shear = Math.sin(localT * speed * 0.9 + s * 0.3) * 0.09;
      const alpha = Math.max(0.06, opacity * (0.2 + (1 - Math.abs(sfac - 0.5) * 1.7) * 0.8));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, cw, bandH + 1);
      ctx.clip();
      ctx.translate(cw * 0.5 + shift, y + bandH * 0.5);
      ctx.transform(1, 0, shear, 1, 0, 0);
      ctx.rotate(rotation * Math.PI / 180 + Math.sin(localT + s * 0.1) * 0.02);
      ctx.font = `${lineWeight} ${Math.max(8, fs * (0.88 + sfac * 0.22))}px ${fontNameRef.current}`;
      ctx.globalAlpha = alpha * 0.4;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(fullText, -2, 0);
      ctx.globalAlpha = alpha;
      ctx.fillText(fullText, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderComet = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const sf = getScale(cw, ch);
    const chars = getChars();
    const fullText = displayText;
    if (!chars.length) return;
    const fs = fontSize * sf;
    const cx = cw * stageCenterX;
    const cy = ch * stageCenterY;
    const tailCount = budgetCount(Math.max(16, Math.min(44, 14 + copies * 6 + Math.round(amplitude * 0.05))), budget, 12, 44);
    const getHead = (tt: number) => {
      const a = tt * speed;
      return {
        x: cx + Math.sin(a * (0.9 + frequency * 3.1)) * cw * 0.32 + Math.cos(a * 0.34) * amplitude * sf * 0.22,
        y: cy + Math.cos(a * (1.12 + frequency * 2.1)) * ch * 0.2 + Math.sin(a * 0.52) * amplitude * sf * 0.15,
      };
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < tailCount; i++) {
      const lag = i / Math.max(1, tailCount - 1);
      const tt = t - lag * (1.1 + frequency * 5.2);
      const p = getHead(tt);
      const pNext = getHead(tt + 0.018);
      const wave = Math.sin(i * 0.42 + tt * speed * 1.6);
      const spread = amplitude * sf * (0.06 + lag * 0.18);
      const x = p.x + Math.cos(i * 0.37 + tt) * wave * spread;
      const y = p.y + Math.sin(i * 0.29 + tt * 0.8) * wave * spread * 0.65;
      const z = 1 - lag;
      const sz = Math.max(7, fs * (0.42 + z * 0.62));
      const alpha = Math.max(0.03, opacity * Math.pow(z, 2.1) * 0.58);
      const ang = Math.atan2(pNext.y - p.y, pNext.x - p.x) + rotation * Math.PI / 180;
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(fullText, 0, 0);

      if (i % 3 === 0) {
        const sparkChar = chars[(i * 3) % chars.length];
        ctx.globalAlpha = alpha * 0.7;
        ctx.fillText(sparkChar, -sz * 0.5, sz * 0.2);
      }
      ctx.restore();
    }

    const head = getHead(t);
    const headNext = getHead(t + 0.02);
    const headAngle = Math.atan2(headNext.y - head.y, headNext.x - head.x) + rotation * Math.PI / 180;
    const headScale = 1 + Math.sin(t * speed * 2.2) * 0.04;
    ctx.font = `${lineWeight} ${Math.max(10, fs * 1.02)}px ${fontNameRef.current}`;
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(headAngle);
    ctx.scale(headScale, headScale);
    ctx.shadowColor = colorWithAlpha(textColorRef.current, 1);
    ctx.shadowBlur = Math.max(12, fs * 0.7);
    ctx.globalAlpha = Math.min(1, opacity * 0.95);
    ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
    ctx.fillText(fullText, 0, 0);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = Math.min(1, opacity * 0.5);
    ctx.fillText(fullText, 0, 1.2);
    ctx.restore();

    ctx.restore();
  }, [getChars, getScale, displayText, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation, stageCenterX, stageCenterY]);

  const renderWeave = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const sf = getScale(cw, ch);
    const chars = getChars();
    if (!chars.length) return;
    const fs = fontSize * sf;
    const rows = budgetCount(Math.max(2, Math.min(10, copies + 2)), budget, 2, 10);
    const cols = budgetCount(Math.max(3, Math.min(12, copies + 3)), budget, 3, 12);
    const spanW = cw * 0.82;
    const spanH = ch * 0.66;
    const left = cw * 0.5 - spanW * 0.5;
    const top = ch * 0.5 - spanH * 0.5;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      const rf = rows <= 1 ? 0 : r / (rows - 1);
      const yBase = top + rf * spanH;
      const count = budgetCount(Math.max(8, Math.round(chars.length * (0.9 + rf * 0.5))), budget, 8, Math.max(8, chars.length));
      const step = spanW / Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        const xf = count <= 1 ? 0 : i / (count - 1);
        const x = left + xf * spanW;
        const wobble = Math.sin(i * 0.37 + t * speed * (1.5 + rf * 0.8) + r) * amplitude * sf * 0.12;
        const z = 0.5 + 0.5 * Math.sin(i * 0.2 + r * 0.8 + t * speed);
        const sz = Math.max(6, fs * (0.38 + z * 0.62));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, yBase + wobble);
        ctx.rotate(rotation * Math.PI / 180 + wobble * 0.02);
        ctx.globalAlpha = Math.max(0.05, opacity * (0.12 + z * 0.62));
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + r) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    for (let c = 0; c < cols; c++) {
      const cf = cols <= 1 ? 0 : c / (cols - 1);
      const xBase = left + cf * spanW;
      const count = budgetCount(Math.max(8, Math.round(chars.length * (0.8 + cf * 0.55))), budget, 8, Math.max(8, chars.length));
      const step = spanH / Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        const yf = count <= 1 ? 0 : i / (count - 1);
        const y = top + yf * spanH;
        const wobble = Math.cos(i * 0.32 + t * speed * (1.35 + cf * 0.9) + c * 0.6) * amplitude * sf * 0.1;
        const z = 0.5 + 0.5 * Math.cos(i * 0.24 + c * 0.55 + t * speed * 1.1);
        const sz = Math.max(6, fs * (0.34 + z * 0.56));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(xBase + wobble, y);
        ctx.rotate(Math.PI * 0.5 + rotation * Math.PI / 180 + wobble * 0.02);
        ctx.globalAlpha = Math.max(0.05, opacity * (0.1 + z * 0.56));
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + c) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, amplitude, copies, lineWeight, opacity, rotation]);

  const renderAnamorph = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const full = chars.join('');
    const sf = getScale(cw, ch);
    const strips = Math.max(6, Math.min(28, copies * 3 + 7));
    const stripH = (ch * 0.76) / strips;
    const top = ch * 0.12;
    const fs = Math.max(10, fontSize * sf);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let s = 0; s < strips; s++) {
      const sfac = strips <= 1 ? 0 : s / (strips - 1);
      const delay = sfac * (0.35 + frequency * 3.8);
      const local = t - delay;
      const y = top + s * stripH;
      const warp = Math.sin(local * speed * (1.1 + sfac * 0.7) + s * 0.63) * amplitude * sf * 0.5;
      const perspective = 0.72 + sfac * 0.7;
      const shear = Math.sin(local * speed * 0.9 + s * 0.22) * 0.14;
      const alpha = Math.max(0.08, opacity * (0.18 + (1 - Math.abs(sfac - 0.5) * 1.5) * 0.8));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, cw, stripH + 1);
      ctx.clip();
      ctx.translate(cw * 0.5 + warp, y + stripH * 0.5);
      ctx.transform(perspective, 0, shear, 1, 0, 0);
      ctx.rotate(rotation * Math.PI / 180);
      ctx.font = `${lineWeight} ${fs * (0.74 + sfac * 0.34)}px ${fontNameRef.current}`;
      ctx.globalAlpha = alpha * 0.36;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(full, -3, 0);
      ctx.globalAlpha = alpha;
      ctx.fillText(full, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderChoir = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const rows = budgetCount(Math.max(3, Math.min(12, copies + 3)), budget, 3, 12);
    const fs = fontSize * sf;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      const rf = rows <= 1 ? 0 : r / (rows - 1);
      const y = ch * (0.18 + rf * 0.66);
      const count = budgetCount(Math.max(8, Math.round(chars.length * (0.85 + rf * 0.9))), budget, 8, Math.max(8, chars.length));
      const step = (cw * 0.84) / Math.max(1, count - 1);
      const start = cw * 0.08;
      for (let i = 0; i < count; i++) {
        const x = start + i * step;
        const mod = Math.sin(i * (0.18 + frequency * 2.2) + t * speed * (1.3 + rf * 0.9) + r * 0.5);
        const lift = mod * amplitude * sf * (0.08 + rf * 0.16);
        const vibr = Math.cos(i * 0.27 + t * speed * 2.1 + r * 0.41) * amplitude * sf * 0.03;
        const z = 0.5 + 0.5 * Math.sin(i * 0.2 + t * speed + r);
        const sz = Math.max(7, fs * (0.32 + rf * 0.52 + z * 0.22));
        const alpha = Math.max(0.08, opacity * (0.1 + (1 - rf * 0.45) * 0.66));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x + vibr, y + lift);
        ctx.rotate(rotation * Math.PI / 180 + mod * 0.05);
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + r) % chars.length], -1.5, 0);
        ctx.globalAlpha = alpha;
        ctx.fillText(chars[(i + r) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderSwitchback = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = fontSize * sf;
    const cols = budgetCount(Math.max(4, Math.min(14, copies + 4)), budget, 4, 14);
    const rows = budgetCount(Math.max(4, Math.min(12, copies + 5)), budget, 4, 12);
    const left = cw * 0.08;
    const top = ch * 0.14;
    const spanW = cw * 0.84;
    const spanH = ch * 0.72;
    const colW = spanW / Math.max(1, cols - 1);
    const rowH = spanH / Math.max(1, rows - 1);
    const pts: { x: number; y: number }[] = [];
    for (let r = 0; r < rows; r++) {
      const dir = r % 2 === 0 ? 1 : -1;
      for (let c = 0; c < cols; c++) {
        const ci = dir > 0 ? c : cols - 1 - c;
        const x = left + ci * colW + Math.sin(r * 0.7 + c * 0.3 + t * speed) * amplitude * sf * 0.08;
        const y = top + r * rowH + Math.cos(c * 0.8 + r * 0.35 + t * speed * 1.2) * amplitude * sf * 0.05;
        pts.push({ x, y });
      }
    }
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pn = pts[Math.min(pts.length - 1, i + 1)];
      const ang = Math.atan2(pn.y - p.y, pn.x - p.x) + rotation * Math.PI / 180;
      const depth = 0.5 + 0.5 * Math.sin(i * 0.15 + t * speed * (1 + frequency * 3));
      const sz = Math.max(7, fs * (0.36 + depth * 0.62));
      const alpha = Math.max(0.07, opacity * (0.12 + depth * 0.72));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderGyro = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = fontSize * sf;
    const rings = budgetCount(Math.max(3, Math.min(11, copies + 2)), budget, 3, 11);
    const maxR = Math.min(cw, ch) * 0.42;
    const cx = cw * stageCenterX;
    const cy = ch * stageCenterY;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rings; r++) {
      const rf = (r + 1) / rings;
      const radius = maxR * rf;
      const count = budgetCount(Math.max(8, Math.round(10 + rf * 26 + spacing * 0.18)), budget, 8, 64);
      const spinA = t * speed * (0.4 + rf * 1.1);
      const tilt = Math.sin(t * speed * (0.8 + rf) + r) * (0.2 + frequency * 2);
      for (let i = 0; i < count; i++) {
        const af = i / count;
        const a = af * Math.PI * 2 + spinA + r * 0.4;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a + tilt) * radius * (0.45 + rf * 0.42);
        const z = 0.5 + 0.5 * Math.cos(a + tilt);
        const sz = Math.max(7, fs * (0.28 + z * 0.88));
        const alpha = Math.max(0.05, opacity * (0.1 + z * 0.72));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5 + rotation * Math.PI / 180);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + r) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, spacing, copies, lineWeight, opacity, rotation, stageCenterX, stageCenterY]);

  const renderRift = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const full = chars.join('');
    const sf = getScale(cw, ch);
    const fs = Math.max(10, fontSize * sf);
    const split = Math.sin(t * speed * (0.8 + frequency * 3.2)) * amplitude * sf * 0.7;
    const tear = Math.max(12, Math.abs(split) + spacing * sf * 3);
    const seam = cw * 0.5 + Math.sin(t * speed * 0.6) * amplitude * sf * 0.16;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${lineWeight} ${fs}px ${fontNameRef.current}`;
    const drawHalf = (leftHalf: boolean) => {
      ctx.save();
      ctx.beginPath();
      if (leftHalf) ctx.rect(0, 0, seam, ch); else ctx.rect(seam, 0, cw - seam, ch);
      ctx.clip();
      const dir = leftHalf ? -1 : 1;
      const yJitter = Math.sin(t * speed * (1.3 + dir * 0.12)) * amplitude * sf * 0.08;
      ctx.translate(cw * 0.5 + dir * tear, ch * 0.5 + yJitter);
      ctx.transform(1, 0, dir * 0.08, 1, 0, 0);
      ctx.rotate(rotation * Math.PI / 180 + dir * 0.04);
      ctx.globalAlpha = opacity * 0.9;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(full, 0, 0);
      ctx.restore();
    };
    drawHalf(true);
    drawHalf(false);
    const fractures = Math.max(7, Math.min(30, 8 + copies * 2));
    for (let i = 0; i < fractures; i++) {
      const y = (i / fractures) * ch;
      const jag = Math.sin(i * 0.8 + t * speed * 1.8) * amplitude * sf * 0.2;
      ctx.globalAlpha = opacity * 0.25;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillRect(seam - 1 + jag * 0.1, y, 2, Math.max(1, ch / fractures * 0.4));
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderFirefly = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = fontSize * sf;
    const count = Math.max(26, Math.min(240, chars.length * 8 + copies * 10));
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const seed = i * 0.173 + 0.7;
      const phase = t * speed * (0.6 + hash01(seed * 14.1) * 1.7) + i * 0.33;
      const px = hash01(seed * 9.7) * cw;
      const py = hash01(seed * 13.2) * ch;
      const x = px + Math.sin(phase) * (spacing * sf * 2.8 + amplitude * sf * 0.14) + Math.cos(phase * 0.31) * amplitude * sf * 0.1;
      const y = py + Math.cos(phase * 1.21) * (spacing * sf * 2.1 + amplitude * sf * 0.11);
      const glow = Math.sin(phase * (2.6 + frequency * 14) + i * 0.21) * 0.5 + 0.5;
      const sz = Math.max(6, fs * (0.16 + glow * 0.85));
      const alpha = Math.max(0.05, opacity * (0.08 + glow * 0.9));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.globalAlpha = alpha * 0.24;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.beginPath();
      ctx.arc(x, y, sz * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(phase * 0.2 + rotation * Math.PI / 180);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderCathedral = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = fontSize * sf;
    const aisles = Math.max(3, Math.min(12, copies + 3));
    const levels = Math.max(4, Math.min(16, copies + 6));
    const center = cw * 0.5;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let lvl = 0; lvl < levels; lvl++) {
      const lf = levels <= 1 ? 0 : lvl / (levels - 1);
      const y = ch * (0.18 + lf * 0.7);
      const arch = Math.sin(lf * Math.PI) * (spacing * sf * 3.2 + amplitude * sf * 0.22);
      for (let a = 0; a < aisles; a++) {
        const af = aisles <= 1 ? 0 : a / (aisles - 1);
        const side = af - 0.5;
        const x = center + side * cw * 0.72 + Math.sin(t * speed * (0.7 + lf * 0.9) + a) * amplitude * sf * 0.05;
        const yArc = y - Math.cos(side * Math.PI * 2) * arch * (0.25 + lf * 0.45);
        const depth = 1 - Math.abs(side) * 0.9;
        const sz = Math.max(7, fs * (0.28 + depth * 0.82 + (1 - lf) * 0.25));
        const alpha = Math.max(0.07, opacity * (0.1 + depth * 0.58 + (1 - lf) * 0.22));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, yArc);
        ctx.rotate(rotation * Math.PI / 180 + side * 0.08);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(lvl + a) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderSemaphore = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = Math.max(9, fontSize * sf);
    const cols = Math.max(4, Math.min(16, copies * 2 + 4));
    const rows = Math.max(2, Math.min(9, copies + 2));
    const spanW = cw * 0.88;
    const spanH = ch * 0.66;
    const left = cw * 0.5 - spanW * 0.5;
    const top = ch * 0.5 - spanH * 0.5;
    const cellW = spanW / cols;
    const cellH = spanH / rows;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = r * 31.7 + c * 11.3;
        const x = left + c * cellW + cellW * 0.5;
        const y = top + r * cellH + cellH * 0.5;
        const flipPhase = t * speed * (1.1 + frequency * 14 + hash01(seed) * 1.5) + seed * 0.21;
        const face = Math.cos(flipPhase);
        const panel = Math.max(0.08, Math.abs(face));
        const flipCharShift = face >= 0 ? 0 : 1 + Math.floor(hash01(seed * 3.9) * 3);
        const chx = chars[(r * cols + c + flipCharShift) % chars.length];
        const wobble = Math.sin(flipPhase * 0.52) * amplitude * sf * 0.03;
        const tilt = (Math.sin(flipPhase) * 0.12 + (hash01(seed * 5.3) - 0.5) * 0.07) * (1 + amplitude * 0.0035);
        const sz = Math.max(8, fs * (0.38 + panel * 0.84));
        const alpha = Math.max(0.05, opacity * (0.14 + panel * 0.8));
        ctx.save();
        ctx.translate(x, y + wobble);
        ctx.rotate(rotation * Math.PI / 180 + tilt);
        ctx.globalAlpha = opacity * 0.08;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillRect(-cellW * 0.44, -cellH * 0.39, cellW * 0.88, cellH * 0.78);
        ctx.globalAlpha = opacity * (0.12 + (1 - panel) * 0.25);
        ctx.fillRect(-cellW * 0.44, -1, cellW * 0.88, 2);
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.scale(1, panel);
        ctx.globalAlpha = alpha;
        ctx.fillText(chx, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  const renderRorschach = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const chars = getChars();
    if (!chars.length) return;

    const sf = getScale(cw, ch);
    const fs = Math.max(9, fontSize * sf);
    const cx = cw * stageCenterX;
    const cy = ch * stageCenterY;
    const symmetry = Math.max(0.5, Math.min(1, rorschachSymmetry));
    const fray = Math.max(0, Math.min(1, rorschachFray));
    const layers = Math.max(1, Math.min(6, Math.round(rorschachLayers)));
    const petals = Math.max(2, Math.min(10, Math.round(rorschachPetals)));
    const profile = RORSCHACH_PROFILE[rorschachMode];
    const turn = rotation * Math.PI / 180;
    const area = Math.max(1, cw * ch);
    const detailScale = budgetDetail(
      Math.max(0.42, Math.min(0.9, Math.sqrt(720000 / Math.max(320000, area)))),
      budget,
      0.4,
      0.9,
      1.25,
    );
    const sampleCount = budgetCount(Math.max(34, Math.min(96, Math.round((46 + layers * 8 + petals * 3) * detailScale))), budget, 26, 96);
    const bandCount = budgetCount(Math.max(1, Math.min(5, Math.round((1 + layers * 0.68 + profile.bandBoost * 0.7) * detailScale))), budget, 1, 5);
    const top = ch * 0.1;
    const bottom = ch * 0.9;
    const baseWidth = Math.min(cw, ch) * (0.17 + layers * 0.018) * profile.widthMul;
    const frayAmp = spacing * sf * (0.08 + fray * 0.42);
    const segmentDefs = profile.split
      ? [
          { top, bottom: cy - (bottom - top) * profile.splitGap * 0.5 },
          { top: cy + (bottom - top) * profile.splitGap * 0.5, bottom }
        ]
      : [{ top, bottom }];

    const drawRibbon = (
      points: { x: number; y: number }[],
      side: -1 | 1,
      seedOffset: number,
      bandWeight: number
    ) => {
      const baseStep = Math.max(2, Math.round(5 + spacing * 0.08 + fray * 1.7 + (1 - bandWeight) * 1.5 - copies * 0.2));
      for (let i = 1; i < points.length - 1;) {
        const prev = points[i - 1];
        const curr = points[i];
        const next = points[i + 1];

        let angle = Math.atan2(next.y - prev.y, next.x - prev.x) + turn;
        if (side > 0) angle += Math.PI;
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;

        const token = getRorschachToken(i + seedOffset);
        const tokenLen = Math.max(1, token.length);
        const pulse = 0.5 + 0.5 * Math.sin(t * speed * 1.28 + i * 0.18 + seedOffset * 0.37);
        const compact = Math.max(0.52, 1 - Math.max(0, tokenLen - 6) * 0.03);
        const size = Math.max(8, fs * (0.2 + bandWeight * 0.38 + pulse * 0.16) * compact);
        const alpha = Math.max(0.08, opacity * (0.12 + bandWeight * 0.38 + pulse * 0.22));
        const step = baseStep + Math.round(Math.min(5, tokenLen * 0.14));

        ctx.save();
        ctx.translate(curr.x, curr.y);
        ctx.rotate(angle);
        ctx.font = `${lineWeight} ${size}px ${fontNameRef.current}`;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(token, 0, 0);
        ctx.restore();

        i += step;
      }
    };

    const buildEdges = (segTop: number, segBottom: number, seedShift: number) => {
      const span = Math.max(8, segBottom - segTop);
      const left: { x: number; y: number }[] = [];
      const right: { x: number; y: number }[] = [];
      for (let i = 0; i < sampleCount; i++) {
        const u = sampleCount <= 1 ? 0 : i / (sampleCount - 1);
        const yBase = segTop + u * span;

        const lTop = Math.exp(-Math.pow((u - profile.topLobe) / profile.topWidth, 2)) * 0.68;
        const lMid = Math.exp(-Math.pow((u - profile.midLobe) / profile.midWidth, 2)) * 1.0;
        const lLow = Math.exp(-Math.pow((u - profile.lowLobe) / profile.lowWidth, 2)) * 0.76;
        const envelope = 0.085 + lTop + lMid + lLow;

        const waistMask = Math.exp(-Math.pow((u - 0.5) / 0.17, 2));
        const endMask = Math.exp(-Math.pow((u - 0.1) / 0.12, 2)) + Math.exp(-Math.pow((u - 0.9) / 0.12, 2));
        const rippleA = Math.sin(u * (8 + petals * 1.2 + frequency * 110) + t * speed * (0.9 + fray * 0.75) + seedShift);
        const rippleB = Math.cos(u * (14 + petals * 0.8) - t * speed * (0.7 + frequency * 92) + seedShift * 0.7);
        const rippleMul = 1 + rippleA * (0.05 + profile.ripple * 0.09 + fray * 0.06) + rippleB * (0.03 + profile.ripple * 0.06);

        const width = baseWidth * envelope * (1 - profile.waist * waistMask) * (1 + profile.flare * endMask) * rippleMul;
        const sway = Math.sin(u * (5.2 + petals * 0.24) + t * speed * (0.62 + frequency * 26) + seedShift) * amplitude * sf * 0.05;
        const jitterX = (hash01(i * 17.21 + layers * 9.2 + seedShift * 21.7) - 0.5) * frayAmp * (0.8 + u * 0.5);
        const jitterY = (hash01(i * 31.37 + layers * 7.4 + seedShift * 29.1) - 0.5) * frayAmp * 0.75;
        const y = yBase + jitterY + Math.cos(u * 8.4 + t * speed * (0.76 + fray * 0.43)) * amplitude * sf * 0.028;
        const xL = cx - width + sway + jitterX;
        const mirrorNoise = (hash01(i * 37.73 + petals * 9.1 + seedShift * 13.4) - 0.5) * frayAmp * 0.48;
        const xR = cx + (cx - xL) * symmetry + mirrorNoise;
        left.push({ x: xL, y });
        right.push({ x: xR, y });
      }
      return { left, right };
    };

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const edgeGroups: Array<{ left: { x: number; y: number }[]; right: { x: number; y: number }[]; top: number; bottom: number }> = [];
    for (let s = 0; s < segmentDefs.length; s++) {
      const seg = segmentDefs[s];
      const edges = buildEdges(seg.top, seg.bottom, s * 0.9 + (rorschachMode === 'rift' ? 1.4 : 0));
      edgeGroups.push({ ...edges, top: seg.top, bottom: seg.bottom });

      for (let b = 0; b < bandCount; b++) {
        const bf = bandCount <= 1 ? 0.5 : (b + 1) / (bandCount + 1);
        const ribbonLift = (1 - bf) * frayAmp * (0.82 + fray * 0.58);
        const leftRibbon: { x: number; y: number }[] = [];
        const rightRibbon: { x: number; y: number }[] = [];
        for (let i = 0; i < sampleCount; i++) {
          const edgeL = edges.left[i];
          const edgeR = edges.right[i];
          const phase = i * 0.11 + b * 0.57 + s * 0.6 + t * speed * (0.63 + frequency * 20);
          const warpX = Math.sin(phase) * ribbonLift * 0.34;
          const warpY = Math.cos(phase * 1.24) * ribbonLift * 0.22;
          leftRibbon.push({ x: cx + (edgeL.x - cx) * bf + warpX, y: edgeL.y + warpY });
          rightRibbon.push({ x: cx + (edgeR.x - cx) * bf + warpX, y: edgeR.y + warpY });
        }
        drawRibbon(leftRibbon, -1, 13 + b * 11 + s * 31, bf);
        drawRibbon(rightRibbon, 1, 17 + b * 11 + s * 31, bf);
      }

      drawRibbon(edges.left, -1, 211 + s * 47, 1);
      drawRibbon(edges.right, 1, 233 + s * 47, 1);
      const seamPoints = edges.left.map((p, i) => ({
        x: (p.x + edges.right[i].x) * 0.5 + Math.sin(i * 0.09 + t * speed) * frayAmp * (1 - symmetry) * 0.28,
        y: (p.y + edges.right[i].y) * 0.5
      }));
      drawRibbon(seamPoints, -1, 257 + s * 47, 0.72);
    }

    const sprayCount = Math.max(0, Math.round((2 + petals * 0.6 + layers * 0.45) * fray * profile.spray * detailScale));
    for (let i = 0; i < sprayCount; i++) {
      const seed = i * 23.17 + 7.9;
      const g = edgeGroups[i % edgeGroups.length];
      const u = hash01(seed * 1.1);
      const y = g.top + u * (g.bottom - g.top);
      const edgeIdx = Math.min(sampleCount - 1, Math.max(0, Math.round(u * (sampleCount - 1))));
      const side = hash01(seed * 1.7) > 0.5 ? 1 : -1;
      const anchor = side < 0 ? g.left[edgeIdx].x : g.right[edgeIdx].x;
      const drift = (0.24 + hash01(seed * 2.9) * 0.34) * baseWidth;
      const x = anchor + side * drift;
      const token = getRorschachToken(i + 311);
      const size = Math.max(7, fs * (0.1 + hash01(seed * 3.4) * 0.17));
      const angle = (hash01(seed * 4.1) - 0.5) * 1.5 + turn;
      ctx.save();
      ctx.translate(x, y + (hash01(seed * 5.6) - 0.5) * frayAmp * 2.2);
      ctx.rotate(angle);
      ctx.font = `${lineWeight} ${size}px ${fontNameRef.current}`;
      ctx.globalAlpha = Math.max(0.05, opacity * (0.08 + hash01(seed * 6.2) * 0.14));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(token, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }, [getChars, getRorschachToken, getScale, rorschachMode, fontSize, speed, amplitude, frequency, spacing, copies, lineWeight, opacity, rotation, rorschachSymmetry, rorschachFray, rorschachLayers, rorschachPetals, stageCenterX, stageCenterY]);

  const renderClockwork = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = Math.max(8, fontSize * sf);
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const gearCount = Math.max(4, Math.min(10, copies + 4));
    const maxR = Math.min(cw, ch) * 0.42;
    const gears: { x: number; y: number; r: number; dir: number; speedMul: number; phase: number }[] = [];
    gears.push({ x: cx, y: cy, r: maxR * 0.18, dir: 1, speedMul: 0.7, phase: 0 });
    for (let g = 1; g < gearCount; g++) {
      const gf = (g - 1) / Math.max(1, gearCount - 2);
      const ring = 1 + (g % 2);
      const a = gf * Math.PI * 2 + ring * 0.6;
      const orbitR = maxR * (0.34 + ring * 0.2);
      const gx = cx + Math.cos(a) * orbitR;
      const gy = cy + Math.sin(a) * orbitR * 0.72;
      gears.push({
        x: gx,
        y: gy,
        r: maxR * (0.09 + hash01(g * 2.1) * 0.1),
        dir: g % 2 === 0 ? 1 : -1,
        speedMul: 0.9 + hash01(g * 5.3) * 0.9,
        phase: hash01(g * 8.7) * Math.PI * 2,
      });
    }
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let g = 0; g < gears.length; g++) {
      const gear = gears[g];
      const spin = t * speed * gear.dir * (0.5 + frequency * 7) * gear.speedMul + gear.phase;
      const teeth = Math.max(10, Math.min(44, Math.round(12 + gear.r * 0.18 + spacing * 0.35)));
      for (let i = 0; i < teeth; i++) {
        const af = i / teeth;
        const a = af * Math.PI * 2 + spin;
        const toothR = gear.r + Math.sin(i * 0.8 + spin * 2) * amplitude * sf * 0.02;
        const x = gear.x + Math.cos(a) * toothR;
        const y = gear.y + Math.sin(a) * toothR;
        const depth = 0.5 + 0.5 * Math.cos(a * 2.3 + g);
        const sz = Math.max(7, fs * (0.16 + depth * 0.46 + (gear.r / maxR) * 0.32));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5 + rotation * Math.PI / 180);
        ctx.globalAlpha = Math.max(0.05, opacity * (0.1 + depth * 0.66));
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + g * 2) % chars.length], 0, 0);
        ctx.restore();
      }
      const spokes = Math.max(3, Math.min(10, 3 + Math.round(gear.r / Math.max(22, fs))));
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * Math.PI * 2 + spin * 0.7;
        const len = gear.r * 0.8;
        const count = Math.max(2, Math.min(8, 2 + Math.round(len / Math.max(20, fs * 0.8))));
        for (let i = 0; i < count; i++) {
          const uf = (i + 1) / count;
          const x = gear.x + Math.cos(a) * len * uf;
          const y = gear.y + Math.sin(a) * len * uf;
          const sz = Math.max(6, fs * (0.12 + (1 - uf) * 0.24));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + rotation * Math.PI / 180);
          ctx.globalAlpha = Math.max(0.06, opacity * (0.12 + (1 - uf) * 0.4));
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(s + i + g) % chars.length], 0, 0);
          ctx.restore();
        }
      }
      ctx.save();
      ctx.globalAlpha = opacity * 0.16;
      ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.lineWidth = Math.max(0.8, fs * 0.03);
      ctx.beginPath();
      ctx.arc(gear.x, gear.y, gear.r * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 1; i < gears.length; i++) {
      const g0 = gears[i - 1];
      const g1 = gears[i];
      ctx.save();
      ctx.globalAlpha = opacity * 0.08;
      ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.lineWidth = Math.max(0.7, fs * 0.02);
      ctx.beginPath();
      ctx.moveTo(g0.x, g0.y);
      ctx.lineTo(g1.x, g1.y);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderOrigami = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = Math.max(8, fontSize * sf);
    const pleats = Math.max(10, Math.min(32, 10 + copies * 3));
    const left = cw * 0.08;
    const span = cw * 0.84;
    const midY = ch * 0.56;
    const layers = Math.max(2, Math.min(6, 2 + Math.round(copies * 0.35)));
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let p = 0; p < pleats; p++) {
      const pf = pleats <= 1 ? 0 : p / (pleats - 1);
      const x = left + pf * span;
      const ridge = p % 2 === 0 ? -1 : 1;
      const foldWave = Math.sin(p * (0.5 + frequency * 6) + t * speed * (1.6 + frequency * 12));
      const foldAmt = foldWave * (0.18 + amplitude * 0.0042);
      const crest = midY + ridge * Math.abs(foldWave) * amplitude * sf * 0.14;
      for (let l = 0; l < layers; l++) {
        const lf = layers <= 1 ? 0 : l / (layers - 1);
        const y = crest + (lf - 0.5) * fs * 1.4 + Math.cos(p * 0.3 + l + t * speed) * spacing * sf * 0.3;
        const pane = Math.max(0.08, Math.abs(Math.cos(foldAmt * 2.8 + l * 0.45)));
        const sz = Math.max(6, fs * (0.2 + pane * 0.7 + (1 - lf) * 0.22));
        const alpha = Math.max(0.05, opacity * (0.08 + pane * 0.74));
        const charIdx = (p * 3 + l) % chars.length;
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotation * Math.PI / 180 + ridge * foldAmt * (0.7 + lf * 0.4));
        ctx.scale(0.28 + pane * 0.9, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[charIdx], 0, 0);
        ctx.restore();
      }
    }
    const facets = Math.max(8, Math.min(26, 8 + copies * 2));
    for (let f = 0; f < facets; f++) {
      const ff = facets <= 1 ? 0 : f / (facets - 1);
      const a = ff * Math.PI * 2 + t * speed * (0.35 + frequency * 6);
      const r = Math.min(cw, ch) * (0.12 + hash01(f * 3.1) * 0.25);
      const x = cw * 0.5 + Math.cos(a) * r;
      const y = ch * 0.52 + Math.sin(a * (1.2 + hash01(f * 4.4) * 0.6)) * r * 0.45;
      const fold = 0.5 + 0.5 * Math.sin(t * speed * 1.5 + f * 0.7);
      const sz = Math.max(7, fs * (0.18 + fold * 0.46));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + rotation * Math.PI / 180 + (hash01(f * 6.3) - 0.5) * 0.5);
      ctx.scale(0.45 + fold * 0.7, 1);
      ctx.globalAlpha = Math.max(0.06, opacity * (0.1 + fold * 0.48));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[(f * 2) % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderBarcode = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = Math.max(8, fontSize * sf);
    const bars = Math.max(20, Math.min(84, 18 + copies * 5));
    const top = ch * 0.12;
    const bandH = ch * 0.72;
    const left = cw * 0.06;
    const span = cw * 0.88;
    const sweep = (Math.sin(t * speed * (1.2 + frequency * 9)) * 0.5 + 0.5) * span + left;
    let x = left;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let b = 0; b < bars; b++) {
      const seed = b * 13.7 + 9.1;
      const widthUnit = 1.3 + (hash01(seed) * 3.1 + spacing * sf * 0.028);
      const bw = Math.max(1.2, widthUnit);
      if (x + bw > left + span) break;
      const scan = Math.sin(t * speed * (1.6 + hash01(seed * 1.8) * 1.9) + b * 0.8 + frequency * 45);
      const streak = 0.5 + 0.5 * scan;
      const yShift = scan * amplitude * sf * 0.1;
      const distToSweep = Math.abs((x + bw * 0.5) - sweep);
      const sweepBoost = Math.max(0, 1 - distToSweep / (span * 0.22));
      ctx.globalAlpha = opacity * (0.03 + streak * 0.16 + sweepBoost * 0.24);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillRect(x, top, bw, bandH);
      const rows = Math.max(5, Math.min(18, Math.round(6 + copies * 0.7)));
      const stepY = bandH / rows;
      for (let r = 0; r < rows; r++) {
        const y = top + r * stepY + stepY * 0.5 + yShift;
        if (y < top || y > top + bandH) continue;
        const pulse = 0.5 + 0.5 * Math.sin(r * 0.7 + t * speed * 2.2 + b * 0.4);
        const sz = Math.max(6, fs * (0.1 + (bw / 5) * 0.1 + pulse * 0.16));
        const alpha = Math.max(0.04, opacity * (0.06 + pulse * 0.56 + sweepBoost * 0.2));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x + bw * 0.5, y);
        ctx.rotate(rotation * Math.PI / 180 + (hash01(seed * 3.2) - 0.5) * 0.1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(b + r) % chars.length], 0, 0);
        ctx.restore();
      }
      const gap = hash01(seed * 4.3) < 0.35 ? 1 : 2 + spacing * sf * 0.08;
      x += bw + gap;
    }
    const scanBandW = Math.max(8, span * 0.06 + amplitude * sf * 0.05);
    ctx.save();
    ctx.globalAlpha = opacity * 0.08;
    ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
    ctx.fillRect(sweep - scanBandW * 0.5, top - ch * 0.02, scanBandW, bandH + ch * 0.04);
    ctx.restore();

    const codeY = top + bandH + fs * 0.9;
    const codeCount = Math.max(12, Math.min(72, 24 + copies * 4));
    for (let i = 0; i < codeCount; i++) {
      const xf = codeCount <= 1 ? 0 : i / (codeCount - 1);
      const xx = left + xf * span;
      const flicker = 0.5 + 0.5 * Math.sin(i * 0.9 + t * speed * 3.2);
      const sz = Math.max(6, fs * (0.1 + flicker * 0.16));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(xx, codeY + Math.sin(i * 0.23 + t * speed) * sf * 1.2);
      ctx.globalAlpha = Math.max(0.05, opacity * (0.08 + flicker * 0.32));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[(i * 3 + Math.floor(t * speed * 8)) % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, spacing, copies, lineWeight, opacity, rotation]);

  const renderMetaball = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getChars();
    if (!chars.length) return;
    const sf = getScale(cw, ch);
    const fs = Math.max(8, fontSize * sf);
    const blobCount = Math.max(4, Math.min(10, copies + 4));
    const blobs: { x: number; y: number; r2: number }[] = [];
    const minDim = Math.min(cw, ch);
    for (let b = 0; b < blobCount; b++) {
      const seed = b * 37.1 + 11.3;
      const phase = t * speed * (0.62 + hash01(seed * 0.9) * (0.85 + frequency * 5.2)) + seed * 0.16;
      const bx = cw * (0.2 + hash01(seed * 3.1) * 0.6) + Math.sin(phase) * amplitude * sf * 0.36;
      const by = ch * (0.22 + hash01(seed * 4.2) * 0.56) + Math.cos(phase * 1.26) * amplitude * sf * 0.3;
      const br = minDim * (0.08 + hash01(seed * 5.2) * 0.13) + amplitude * sf * 0.22;
      blobs.push({ x: bx, y: by, r2: br * br });
    }
    const step = Math.max(16, Math.min(30, 28 - copies - amplitude * 0.03));
    const isoA = 1.1 + frequency * 0.8;
    const isoB = 2.15 + frequency * 1.2;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let y = step * 0.5; y < ch; y += step) {
      for (let x = step * 0.5; x < cw; x += step) {
        let field = 0;
        for (let b = 0; b < blobs.length; b++) {
          const dx = x - blobs[b].x;
          const dy = y - blobs[b].y;
          field += blobs[b].r2 / (dx * dx + dy * dy + 90);
        }
        const dA = Math.abs(field - isoA);
        const dB = Math.abs(field - isoB);
        const nearA = Math.max(0, 1 - dA / 0.6);
        const nearB = Math.max(0, 1 - dB / 0.75);
        const ridge = Math.max(nearA, nearB);
        if (ridge <= 0.01) continue;
        const v = Math.max(0, Math.min(1, (field - isoA * 0.4) / (isoB * 1.1)));
        const pulse = 0.5 + 0.5 * Math.sin((x + y) * 0.02 + t * speed * 2.4);
        const sz = Math.max(7, fs * (0.12 + ridge * 0.84 + pulse * 0.24));
        const alpha = Math.max(0.05, opacity * (0.08 + ridge * 0.76));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotation * Math.PI / 180 + (v - 0.5) * 0.9 + nearB * 0.4);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[Math.floor((x * 0.11 + y * 0.09 + v * 100) % chars.length)], 0, 0);
        ctx.restore();
      }
    }
    const droplets = Math.max(8, Math.min(40, 10 + copies * 3));
    for (let i = 0; i < droplets; i++) {
      const host = blobs[i % blobs.length];
      const a = t * speed * (0.9 + frequency * 5) + i * 0.7;
      const orbit = Math.sqrt(host.r2) * (0.22 + hash01(i * 2.4) * 0.48);
      const x = host.x + Math.cos(a + i) * orbit;
      const y = host.y + Math.sin(a * 1.23 + i * 0.5) * orbit * 0.7;
      const blink = 0.5 + 0.5 * Math.sin(i * 0.8 + t * speed * 3);
      const sz = Math.max(6, fs * (0.11 + blink * 0.2));
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + rotation * Math.PI / 180);
      ctx.globalAlpha = Math.max(0.05, opacity * (0.07 + blink * 0.34));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[(i * 5) % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [getChars, getScale, fontSize, speed, frequency, amplitude, copies, lineWeight, opacity, rotation]);

  // Animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx) return;

    const safeSpeed = Math.abs(speed) < 0.001 ? (speed < 0 ? -0.001 : 0.001) : speed;

    const drawFrame = (frameMs: number) => {
      const dpr = getPreviewDpr();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      ctx.restore();

      const tRaw = frameMs;
      const phase = (tRaw * safeSpeed) % 1;
      const easedPhase = applyEasing(phase, easingPreset);
      const easedT = (Math.floor(tRaw * safeSpeed) + easedPhase) / safeSpeed;
      const t = easingPreset === 'linear' ? tRaw : easedT;
      switch (kineticType) {
        case 'wave': renderWave(ctx, canvas.width, canvas.height, t); break;
        case 'spiral': renderSpiral(ctx, canvas.width, canvas.height, t); break;
        case 'cylinder': renderCylinder(ctx, canvas.width, canvas.height, t); break;
        case 'cascade': renderCascade(ctx, canvas.width, canvas.height, t); break;
        case 'helix': renderHelix(ctx, canvas.width, canvas.height, t); break;
        case 'gravity': renderGravity(ctx, canvas.width, canvas.height, t); break;
        case 'flag': renderFlag(ctx, canvas.width, canvas.height, t); break;
        case 'pendulum': renderPendulum(ctx, canvas.width, canvas.height, t); break;
        case 'elastic': renderElastic(ctx, canvas.width, canvas.height, t); break;
        case 'parallax': renderParallax(ctx, canvas.width, canvas.height, t); break;
        case 'shatter': renderShatter(ctx, canvas.width, canvas.height, t); break;
        case 'mirage': renderMirage(ctx, canvas.width, canvas.height, t); break;
        case 'lattice': renderLattice(ctx, canvas.width, canvas.height, t); break;
        case 'slitscan': renderSlitscan(ctx, canvas.width, canvas.height, t); break;
        case 'comet': renderComet(ctx, canvas.width, canvas.height, t); break;
        case 'weave': renderWeave(ctx, canvas.width, canvas.height, t); break;
        case 'choir': renderChoir(ctx, canvas.width, canvas.height, t); break;
        case 'switchback': renderSwitchback(ctx, canvas.width, canvas.height, t); break;
        case 'gyro': renderGyro(ctx, canvas.width, canvas.height, t); break;
        case 'semaphore': renderSemaphore(ctx, canvas.width, canvas.height, t); break;
        case 'rorschach': renderRorschach(ctx, canvas.width, canvas.height, t); break;
      }
      applyKineticPostFx(ctx, canvas, t);
    };

    drawFrame(timeRef.current);

    if (!isAnimationVisible) {
      return () => cancelAnimationFrame(animFrameRef.current);
    }

    let lastFrameTs = 0;
    const animate = (ts: number) => {
      if (!lastFrameTs) lastFrameTs = ts;
      const frameMs = ts - lastFrameTs;
      if (frameMs < FRAME_INTERVAL_MS) {
        animFrameRef.current = requestAnimationFrame(animate);
        return;
      }
      lastFrameTs = ts;
      const dt = Math.min(frameMs, 100) / 1000;
      if (isPlaying) timeRef.current += dt;
      drawFrame(timeRef.current);

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isAnimationVisible, kineticType, isPlaying, speed, easingPreset, fontLoadVersion, renderWave, renderSpiral, renderCylinder, renderCascade, renderHelix, renderGravity, renderFlag, renderPendulum, renderElastic, renderParallax, renderShatter, renderMirage, renderLattice, renderSlitscan, renderComet, renderWeave, renderChoir, renderSwitchback, renderGyro, renderSemaphore, renderRorschach, applyKineticPostFx]);

  const exportCanvas = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mime = exportFormat === 'jpg' ? 'image/jpeg' : exportFormat === 'webp' ? 'image/webp' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `kinetic-${kineticType}.${exportFormat}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copyFrameToClipboard = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !navigator.clipboard || typeof window === 'undefined' || !('ClipboardItem' in window)) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Copy frame failed:', error);
    }
  }, []);
  const canvasGap = 14;
  const canvasLeftGap = 0;
  const panelWidth = 350;
  const canvasRightInset = panelOpen ? canvasGap + panelWidth + canvasGap : canvasGap;
  const previewDpr = Math.max(1, getPreviewDpr());
  const frameWidth = canvasDims.w > 0 ? canvasDims.w / previewDpr : 0;
  const frameHeight = canvasDims.h > 0 ? canvasDims.h / previewDpr : 0;

  const kineticCanvasOverlay = canvasDims.w > 0 && canvasDims.h > 0 ? (() => {
    if (!['spiral', 'cylinder', 'gravity', 'pendulum', 'comet', 'gyro', 'rorschach'].includes(kineticType)) return null;
    const hasRadiusHandle = kineticType === 'cylinder' || kineticType === 'pendulum';
    const overlayRadius = kineticType === 'cylinder'
      ? cylinderRadius / 700
      : kineticType === 'pendulum'
        ? pendulumLength / 700
        : 0.2;
    return (
      <CanvasControlOverlay
        open={isCanvasOverlayHovered}
        variant="radial"
        frameWidth={frameWidth}
        frameHeight={frameHeight}
        centerX={stageCenterX}
        centerY={stageCenterY}
        radius={overlayRadius}
        showRadius={hasRadiusHandle}
        radiusMetric="min"
        minRadius={0.06}
        maxRadius={0.62}
        accentColor="#7AE9BB"
        fontFamily={FONT}
        fontFeatureSettings={FONT_FEATURES}
        guideMode="type"
        label={
          kineticType === 'pendulum'
            ? 'Move pivot and length'
            : kineticType === 'cylinder'
              ? 'Move cylinder core'
            : kineticType === 'gravity'
              ? 'Move gravity core'
              : kineticType === 'gyro'
                ? 'Move rotation core'
                : kineticType === 'comet'
                  ? 'Move orbit core'
                  : kineticType === 'rorschach'
                    ? 'Move symmetry axis'
              : 'Move motion center'
        }
        onChange={({ centerX: nextX, centerY: nextY, radius: nextRadius }) => {
          setStageCenterX(nextX);
          setStageCenterY(nextY);
          if (kineticType === 'cylinder') {
            setCylinderRadius(Math.max(50, Math.min(400, Math.round((nextRadius * 700) / 5) * 5)));
          }
          if (kineticType === 'pendulum') {
            setPendulumLength(Math.max(50, Math.min(400, Math.round((nextRadius * 700) / 5) * 5)));
          }
        }}
      />
    );
  })() : null;

  return (
    <div className="w-full h-full relative" style={{ backgroundColor: bgColor }}>
      {/* Canvas */}
      <div
        ref={containerRef}
        className="absolute flex items-center justify-center overflow-hidden"
        onMouseEnter={() => setIsCanvasOverlayHovered(true)}
        onMouseLeave={() => setIsCanvasOverlayHovered(false)}
        style={{
          left: canvasLeftGap,
          right: canvasRightInset,
          top: canvasGap,
          bottom: canvasGap,
          transition: 'right 0.4s cubic-bezier(0.34, 1.2, 0.64, 1)',
          borderRadius: '26px',
        }}
      >
        <div
          className="relative"
          style={{
            width: frameWidth > 0 ? `${frameWidth}px` : undefined,
            height: frameHeight > 0 ? `${frameHeight}px` : undefined,
          }}
        >
          <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%', borderRadius: canvasFormat !== 'full' ? '8px' : '0' }} />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-squircle-xl"
            style={{
              backgroundColor: 'var(--surface-elevated-bg)',
              backdropFilter: 'blur(20px) saturate(180%)',
              WebkitBackdropFilter: 'blur(20px) saturate(180%)',
              border: '1px solid var(--surface-border-soft)',
              boxShadow: 'inset 0 1px 0 var(--panel-subtle-bg)',
              opacity: 0.34,
            }}
          />
          <CanvasGuideOverlay
            open={canvasDims.w > 0 && canvasDims.h > 0}
            frameWidth={frameWidth}
            frameHeight={frameHeight}
            accentColor={COLORS.accent}
            mode="type"
          />
          {kineticCanvasOverlay}
        </div>
      </div>

      {/* Right Panel */}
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
          borderRadius: '28px',
          bottom: '70px',
          boxShadow: 'var(--shadow-elevated)',
          transition: 'bottom 0.5s cubic-bezier(0.34, 1.2, 0.64, 1)'
        }}>
        <div className="px-[24px] pt-[22px] pb-[42px] space-y-[12px] overflow-y-auto flex-1 min-h-0">
          {/* Header with tool switcher */}
          <div className="pb-[14px]" style={{ borderBottom: '1px solid var(--surface-border-soft)' }}>
            <div className="flex items-center justify-between mb-[10px]">
              <div className="flex items-center gap-[4px]" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '12px', lineHeight: '1', color: 'var(--color-text-muted)' }}>
                <span>built by</span>
                <a
                  href="https://www.are.na/daniel-tulchinsky/channels"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-opacity hover:opacity-80"
                  style={{ color: 'var(--color-accent)' }}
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
                    backgroundColor: isPlaying ? 'var(--accent-strong-bg)' : 'var(--accent-soft-bg)',
                    border: isPlaying ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--accent-soft-border)',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-[15px] h-[15px]" style={{ color: 'var(--color-accent)' }} aria-hidden />
                  ) : (
                    <Play className="w-[15px] h-[15px]" style={{ color: 'var(--color-accent)' }} aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Copy current frame"
                  onClick={copyFrameToClipboard}
                  title="Copy frame"
                  className="p-[7px] rounded-squircle-sm transition-all"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                >
                  <Copy className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
                </button>
                <button type="button" aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"} title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
                  )}
                </button>
                {onClose && <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  <X className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
                </button>}
              </div>
            </div>
            {/* Tool switcher tabs */}
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {(['kinetic', 'glyph', 'field'] as const).map((tool) => (
                <button
                  key={tool}
                  onClick={() => tool !== 'kinetic' && onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'kinetic' ? 'var(--accent-strong-bg)' : 'transparent',
                    border: tool === 'kinetic' ? '1px solid var(--accent-surface-border)' : '1px solid transparent',
                    color: tool === 'kinetic' ? 'var(--color-accent)' : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600, fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'kinetic' ? 'default' : 'pointer'
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>

          {/* Text input */}
          <div>
            <label style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '14px', fontFeatureSettings: FONT_FEATURES, display: 'block', marginBottom: '6px' }}>text</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              className="w-full rounded-squircle-lg px-[12px] py-[8px] outline-none resize-none"
              style={{
                backgroundColor: 'var(--panel-soft-bg)',
                border: '1px solid var(--surface-border-soft)',
                color: 'var(--color-text-strong)',
                fontFamily: FONT,
                fontSize: '16px',
                lineHeight: '1.3',
                fontFeatureSettings: FONT_FEATURES,
                transition: 'border 0.3s ease'
              }}
              onFocus={(e) => (e.target.style.borderColor = 'var(--accent-surface-strong-border)')}
              onBlur={(e) => (e.target.style.borderColor = 'var(--surface-border-soft)')}
            />
            <div className="mt-[8px] flex items-center gap-[8px]">
              <span style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>unit</span>
              <div className="grid flex-1 grid-cols-3 gap-[4px]">
                {TEXT_UNIT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTextUnit(option.id)}
                    className="py-[6px] rounded-squircle-sm transition-all"
                    style={{
                      backgroundColor: textUnit === option.id ? 'var(--accent-strong-bg)' : 'var(--panel-soft-bg)',
                      border: textUnit === option.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                      color: textUnit === option.id ? 'var(--color-accent)' : 'var(--color-text-soft)',
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES,
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <p style={{ marginTop: '6px', fontFamily: FONT, color: 'var(--color-text-faint)', fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
              Chunk mode groups letters into beats. Word mode moves phrases as units.
            </p>
          </div>

          {/* Color & Font — grid as in vector tools */}
          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Color</span>
            <div className="min-w-0">
              <SiteColorPicker label="Color" value={textColor} onChange={setTextColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Background</span>
            <div className="min-w-0">
              <SiteColorPicker label="Background" value={bgColor} onChange={setBgColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Easing</span>
            <div className="flex items-center min-w-0 rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              <button type="button" aria-label="Previous easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i - 1 + EASING_LABELS.length) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-l-[inherit] transition-colors hover:bg-white/10" style={{ color: 'var(--color-text-muted)' }}><ChevronLeft className="w-[14px] h-[14px]" /></button>
              <span className="flex-1 px-[8px] py-[6px] text-center truncate" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-strong)' }}>{EASING_LABELS.find(e => e.id === easingPreset)?.label ?? easingPreset}</span>
              <button type="button" aria-label="Next easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i + 1) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-r-[inherit] transition-colors hover:bg-white/10" style={{ color: 'var(--color-text-muted)' }}><ChevronRight className="w-[14px] h-[14px]" /></button>
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Font</span>
            <div className="flex items-center gap-[6px] min-w-0">
              <button
                onClick={() => fontFileRef.current?.click()}
                className="flex-1 px-[8px] py-[6px] rounded-squircle-sm flex items-center gap-[6px] text-[13px] truncate min-w-0"
                style={{
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-soft)',
                  color: customFontLabel ? 'var(--color-accent)' : 'var(--color-text-strong)',
                  fontFamily: FONT, fontFeatureSettings: FONT_FEATURES,
                  transition: 'all 0.2s ease'
                }}
              >
                <Upload className="w-[11px] h-[11px] flex-shrink-0" />
                <span className="truncate">{customFontLabel || 'upload .ttf/.otf/.woff2'}</span>
              </button>
              {customFontLabel && (
                <button
                  onClick={() => { setFontName(DEFAULT_CANVAS_FONT); setCustomFontLabel(''); }}
                  className="p-[6px] rounded-squircle-sm shrink-0"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: 'var(--color-text-muted)' }}
                  aria-label="Reset font"
                >
                  <X className="w-[12px] h-[12px]" />
                </button>
              )}
            </div>
          </div>
          <input ref={fontFileRef} type="file" accept=".ttf,.otf,.woff,.woff2" onChange={handleFontUpload} className="hidden" />

          {/* Type selector */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Type</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: 'var(--color-text-muted)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {kineticTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => applyKineticSignature(t.id)}
                        data-effect-option="true"
                        aria-label={getKineticEffectDescription(t.id) ? `${t.label}: ${getKineticEffectDescription(t.id)}` : t.label}
                        aria-pressed={kineticType === t.id}
                        className="px-[6px] py-[7px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor: kineticType === t.id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                          border: kineticType === t.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                          color: kineticType === t.id ? 'var(--color-accent)' : 'var(--color-text-strong)',
                          fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`kinetic-${t.id}`} label={t.label} description={getKineticEffectDescription(t.id) ?? 'Kinetic effect'} showPreview={false} />
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Canvas */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Canvas</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: 'var(--color-text-muted)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <p style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{canvasDims.w}×{canvasDims.h}px</p>
              <div className="grid grid-cols-4 gap-[4px]">
                {FORMAT_ICONS.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setCanvasFormat(id)}
                    className="flex flex-col items-center gap-[4px] py-[8px] rounded-squircle-md transition-all"
                    style={{
                      backgroundColor: canvasFormat === id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                      border: canvasFormat === id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                      color: canvasFormat === id ? 'var(--color-accent)' : 'var(--color-text-strong)',
                      fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                      transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    }}>
                    <Icon className="w-[16px] h-[16px]" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Settings */}
          <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div
                key={kineticType}
                layout
                initial={{ opacity: 0.72, scale: 0.995 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }}
                className="space-y-[12px]"
              >
                {/* Common settings */}
                <CustomSlider label="font size" value={fontSize} onValueChange={setFontSize} min={12} max={180} step={1} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={-3} max={3} step={0.1} />
                <CustomSlider label="copies" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                <CustomSlider label="spacing" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                <CustomSlider label="rotation" value={rotation} onValueChange={setRotation} min={-180} max={180} step={1} />
                <CustomSlider label="weight" value={lineWeight} onValueChange={setLineWeight} min={100} max={900} step={100} />
                <CustomSlider label="opacity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />

                {/* Wave specific */}
                {kineticType === 'wave' && (
                  <>
                    <CustomSlider label="amplitude" value={amplitude} onValueChange={setAmplitude} min={0} max={200} step={1} />
                    <CustomSlider label="frequency" value={frequency} onValueChange={setFrequency} min={0.005} max={0.15} step={0.005} />
                    <CustomSlider label="phase" value={wavePhase} onValueChange={setWavePhase} min={-3.14} max={3.14} step={0.1} />
                    <CustomSlider label="decay" value={waveDecay} onValueChange={setWaveDecay} min={0} max={2} step={0.05} />
                    <CustomSlider label="chaos" value={waveChaos} onValueChange={setWaveChaos} min={0} max={1.5} step={0.05} />
                    <CustomSlider label="warp" value={waveWarp} onValueChange={setWaveWarp} min={0} max={1.5} step={0.05} />
                  </>
                )}

                {/* Spiral specific */}
                {kineticType === 'spiral' && (
                  <>
                    <CustomSlider label="tightness" value={spiralTightness} onValueChange={setSpiralTightness} min={1} max={20} step={0.5} />
                    <CustomSlider label="growth" value={spiralGrowth} onValueChange={setSpiralGrowth} min={1} max={15} step={0.5} />
                    <CustomSlider label="arms" value={spiralArms} onValueChange={setSpiralArms} min={1} max={6} step={1} />
                    <CustomSlider label="amplitude" value={amplitude} onValueChange={setAmplitude} min={0} max={200} step={1} />
                    <CustomSlider label="drift" value={spiralDrift} onValueChange={setSpiralDrift} min={0} max={1.2} step={0.05} />
                    <CustomSlider label="depth" value={spiralDepth} onValueChange={setSpiralDepth} min={0} max={1.5} step={0.05} />
                  </>
                )}

                {/* Cylinder specific */}
                {kineticType === 'cylinder' && (
                  <>
                    <CustomSlider label="radius" value={cylinderRadius} onValueChange={setCylinderRadius} min={50} max={400} step={5} />
                    <CustomSlider label="perspective" value={cylinderPerspective} onValueChange={setCylinderPerspective} min={100} max={1500} step={10} />
                    <CustomSlider label="tilt" value={cylinderTilt} onValueChange={setCylinderTilt} min={-90} max={90} step={1} />
                    <CustomSlider label="ribbon" value={cylinderRibbon} onValueChange={setCylinderRibbon} min={0} max={1.5} step={0.05} />
                    <CustomSlider label="yaw" value={cylinderYaw} onValueChange={setCylinderYaw} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Cascade specific */}
                {kineticType === 'cascade' && (
                  <>
                    <CustomSlider label="gravity" value={cascadeGravity} onValueChange={setCascadeGravity} min={0.1} max={2} step={0.05} />
                    <CustomSlider label="stagger" value={cascadeStagger} onValueChange={setCascadeStagger} min={0.02} max={0.5} step={0.01} />
                    <CustomSlider label="bounce" value={cascadeBounce} onValueChange={setCascadeBounce} min={0} max={0.8} step={0.05} />
                    <CustomSlider label="amplitude" value={amplitude} onValueChange={setAmplitude} min={0} max={200} step={1} />
                  </>
                )}

                {/* Helix specific */}
                {kineticType === 'helix' && (
                  <>
                    <CustomSlider label="radius" value={helixRadius} onValueChange={setHelixRadius} min={0.1} max={1} step={0.05} />
                    <CustomSlider label="pitch" value={helixPitch} onValueChange={setHelixPitch} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="twist" value={helixTwist} onValueChange={setHelixTwist} min={0.2} max={3} step={0.1} />
                    <CustomSlider label="3D depth" value={helixPerspective} onValueChange={setHelixPerspective} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Gravity specific */}
                {kineticType === 'gravity' && (
                  <>
                    <CustomSlider label="wells" value={gravityWells} onValueChange={setGravityWells} min={1} max={7} step={1} />
                    <CustomSlider label="strength" value={gravityStrength} onValueChange={setGravityStrength} min={0.1} max={3} step={0.1} />
                    <CustomSlider label="decay" value={gravityDecay} onValueChange={setGravityDecay} min={10} max={300} step={10} />
                    <CustomSlider label="amplitude" value={amplitude} onValueChange={setAmplitude} min={0} max={200} step={1} />
                  </>
                )}

                {/* Flag specific */}
                {kineticType === 'flag' && (
                  <>
                    <CustomSlider label="amplitude" value={amplitude} onValueChange={setAmplitude} min={5} max={150} step={1} />
                    <CustomSlider label="wave X" value={flagWaveX} onValueChange={setFlagWaveX} min={0.01} max={0.2} step={0.005} />
                    <CustomSlider label="wave Y" value={flagWaveY} onValueChange={setFlagWaveY} min={0.01} max={0.2} step={0.005} />
                    <CustomSlider label="rows" value={flagRows} onValueChange={setFlagRows} min={2} max={15} step={1} />
                    <CustomSlider label="skew" value={flagSkew} onValueChange={setFlagSkew} min={-2} max={2} step={0.1} />
                  </>
                )}

                {/* Pendulum specific */}
                {kineticType === 'pendulum' && (
                  <>
                    <CustomSlider label="length" value={pendulumLength} onValueChange={setPendulumLength} min={50} max={400} step={5} />
                    <CustomSlider label="swing" value={pendulumSwing} onValueChange={setPendulumSwing} min={0.1} max={2.5} step={0.05} />
                    <CustomSlider label="gravity" value={pendulumGravity} onValueChange={setPendulumGravity} min={0.2} max={3} step={0.1} />
                    <CustomSlider label="damping" value={pendulumDamping} onValueChange={setPendulumDamping} min={0} max={0.5} step={0.01} />
                    <CustomSlider label="phase spread" value={pendulumPhaseSpread} onValueChange={setPendulumPhaseSpread} min={0} max={1.5} step={0.05} />
                    <CustomSlider label="chain" value={pendulumChainVisible} onValueChange={setPendulumChainVisible} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Elastic specific */}
                {kineticType === 'elastic' && (
                  <>
                    <CustomSlider label="tension" value={elasticTension} onValueChange={setElasticTension} min={0.1} max={2} step={0.05} />
                    <CustomSlider label="damping" value={elasticDamping} onValueChange={setElasticDamping} min={0} max={1} step={0.05} />
                    <CustomSlider label="stretch X" value={elasticStretchX} onValueChange={setElasticStretchX} min={0} max={4} step={0.1} />
                    <CustomSlider label="stretch Y" value={elasticStretchY} onValueChange={setElasticStretchY} min={0} max={4} step={0.1} />
                    <CustomSlider label="wave mode" value={elasticWaveMode} onValueChange={setElasticWaveMode} min={0} max={2} step={0.05} />
                    <CustomSlider label="bounce" value={elasticBounce} onValueChange={setElasticBounce} min={0} max={1.5} step={0.05} />
                  </>
                )}

                {kineticType === 'parallax' && (
                  <>
                    <CustomSlider label="layers" value={parallaxLayers} onValueChange={setParallaxLayers} min={2} max={12} step={1} />
                    <CustomSlider label="spread" value={parallaxSpread} onValueChange={setParallaxSpread} min={0.3} max={2} step={0.05} />
                    <CustomSlider label="amount" value={parallaxAmount} onValueChange={setParallaxAmount} min={40} max={220} step={5} />
                    <CustomSlider label="variety" value={parallaxVariety} onValueChange={setParallaxVariety} min={0} max={1} step={0.05} />
                    <CustomSlider label="depth strength" value={parallaxDepthStrength} onValueChange={setParallaxDepthStrength} min={0} max={1} step={0.05} />
                    <CustomSlider label="Y by depth" value={parallaxYDepth} onValueChange={setParallaxYDepth} min={0} max={1} step={0.05} />
                    <CustomSlider label="near scale" value={parallaxNearScale} onValueChange={setParallaxNearScale} min={0.7} max={1.5} step={0.05} />
                    <CustomSlider label="far scale" value={parallaxFarScale} onValueChange={setParallaxFarScale} min={0.2} max={0.8} step={0.05} />
                    <CustomSlider label="opacity by depth" value={parallaxOpacityDepth} onValueChange={setParallaxOpacityDepth} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Shatter specific */}
                {kineticType === 'shatter' && (
                  <>
                    <CustomSlider label="force" value={shatterForce} onValueChange={setShatterForce} min={0.2} max={1} step={0.05} />
                    <CustomSlider label="spin" value={shatterSpin} onValueChange={setShatterSpin} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="return" value={shatterReturn} onValueChange={setShatterReturn} min={0} max={0.8} step={0.05} />
                  </>
                )}

                {kineticType === 'mirage' && (
                  <>
                    <CustomSlider label="heat" value={amplitude} onValueChange={setAmplitude} min={0} max={220} step={1} />
                    <CustomSlider label="refraction" value={frequency} onValueChange={setFrequency} min={0.005} max={0.2} step={0.005} />
                    <CustomSlider label="tracking" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                  </>
                )}

                {kineticType === 'lattice' && (
                  <>
                    <CustomSlider label="depth" value={amplitude} onValueChange={setAmplitude} min={0} max={240} step={1} />
                    <CustomSlider label="twist" value={frequency} onValueChange={setFrequency} min={0.005} max={0.16} step={0.005} />
                    <CustomSlider label="cells" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                  </>
                )}

                {kineticType === 'slitscan' && (
                  <>
                    <CustomSlider label="scan offset" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="time split" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="tracking" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                  </>
                )}

                {kineticType === 'comet' && (
                  <>
                    <CustomSlider label="tail length" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="orbital drift" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="comets" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                  </>
                )}

                {kineticType === 'weave' && (
                  <>
                    <CustomSlider label="weave depth" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="interlace" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="threads" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                  </>
                )}

                {kineticType === 'choir' && (
                  <>
                    <CustomSlider label="choral lift" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="vibrato" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="voice rows" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                    <CustomSlider label="tracking" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                  </>
                )}

                {kineticType === 'switchback' && (
                  <>
                    <CustomSlider label="zigzag span" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="path jitter" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="corners" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                    <CustomSlider label="segment gap" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                  </>
                )}

                {kineticType === 'gyro' && (
                  <>
                    <CustomSlider label="orb radius" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="precession" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="ring count" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                    <CustomSlider label="axis turn" value={rotation} onValueChange={setRotation} min={-180} max={180} step={1} />
                  </>
                )}

                {kineticType === 'semaphore' && (
                  <>
                    <CustomSlider label="flip force" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="tick rate" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="board size" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                    <CustomSlider label="panel turn" value={rotation} onValueChange={setRotation} min={-180} max={180} step={1} />
                  </>
                )}

                {kineticType === 'rorschach' && (
                  <>
                    <div className="space-y-[6px]">
                      <p style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>style</p>
                      <div className="grid grid-cols-4 gap-[4px]">
                        {RORSCHACH_MODES.map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => applyRorschachModeSignature(mode.id)}
                            className="py-[5px] rounded-squircle-sm"
                            style={{
                              backgroundColor: rorschachMode === mode.id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                              border: rorschachMode === mode.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                              color: rorschachMode === mode.id ? 'var(--color-accent)' : 'var(--color-text-soft)',
                              fontFamily: FONT,
                              fontSize: '13px',
                              fontFeatureSettings: FONT_FEATURES,
                              transition: 'all 0.25s cubic-bezier(0.34, 1.2, 0.64, 1)'
                            }}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <CustomSlider label="ink force" value={amplitude} onValueChange={setAmplitude} min={0} max={260} step={1} />
                    <CustomSlider label="turbulence" value={frequency} onValueChange={setFrequency} min={0.005} max={0.24} step={0.005} />
                    <CustomSlider label="lobes" value={copies} onValueChange={setCopies} min={1} max={15} step={1} />
                    <CustomSlider label="mirror drift" value={spacing} onValueChange={setSpacing} min={0} max={40} step={1} />
                    <CustomSlider label="symmetry" value={rorschachSymmetry} onValueChange={setRorschachSymmetry} min={0.5} max={1} step={0.01} />
                    <CustomSlider label="fray" value={rorschachFray} onValueChange={setRorschachFray} min={0} max={1} step={0.05} />
                    <CustomSlider label="layers" value={rorschachLayers} onValueChange={setRorschachLayers} min={1} max={6} step={1} />
                    <CustomSlider label="petals" value={rorschachPetals} onValueChange={setRorschachPetals} min={2} max={10} step={1} />
                  </>
                )}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          {/* Presets */}
          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'var(--accent-ghost-bg)', border: '1px solid var(--accent-surface-strong-bg)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between px-[24px] py-[10px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Presets</span>
                  <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-strong-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{presets.length}</span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] px-[24px] pb-[16px]">
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="name..." aria-label="Preset name" className="flex-1 px-[8px] py-[5px] rounded-squircle-sm outline-none text-[13px]"
                      style={{ backgroundColor: 'var(--panel-hover-strong-bg)', border: '1px solid var(--surface-border-strong)', color: 'var(--color-text-strong)', fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }} />
                    <button type="button" aria-label="Save preset" onClick={savePreset} className="px-[10px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                      <Save className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                    <button type="button" aria-label="Cancel" onClick={() => setShowPresetInput(false)} className="px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: 'var(--color-text-muted)', fontFamily: FONT, fontSize: '14px' }}>
                      <X className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setShowPresetInput(true)} className="w-full px-[10px] py-[6px] rounded-squircle-sm transition-all flex items-center justify-center gap-[6px]"
                    style={{ backgroundColor: 'var(--accent-surface-bg)', border: '1px solid var(--accent-surface-border)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                    <Save className="w-[12px] h-[12px]" /> Save current
                  </button>
                )}
                {presets.length > 0 ? (
                  <div className="space-y-[6px]">
                    {presets.map((p, i) => (
                      <div key={i} className="flex items-center gap-[6px] px-[8px] py-[5px] rounded-squircle-sm"
                        style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                        <span className="flex-1 truncate" style={{ fontFamily: FONT, fontSize: '14px', color: 'var(--color-text-strong)', fontFeatureSettings: FONT_FEATURES }}>{p.name}</span>
                        <span className="px-[4px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-surface-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>{p.type}</span>
                        <button type="button" aria-label={`Load preset ${p.name}`} onClick={() => loadPreset(p)} style={{ color: 'var(--color-accent)' }}><FolderOpen className="w-[12px] h-[12px]" aria-hidden /></button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(i)} style={{ color: 'var(--color-text-faint)' }}><Trash2 className="w-[12px] h-[12px]" aria-hidden /></button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-[8px] py-[7px] rounded-squircle-md" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px dashed var(--surface-border-soft)', color: 'var(--color-text-muted)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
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
        style={{
          backgroundColor: 'var(--panel-shell-strong-bg)',
          backdropFilter: 'var(--surface-elevated-filter)',
          WebkitBackdropFilter: 'var(--surface-elevated-filter)',
          border: '1px solid var(--surface-border-strong)',
          boxShadow: 'var(--shadow-floating)',
        }}
      >
        <div className="p-[10px] flex items-center gap-[6px]">
          <button onClick={exportCanvas} className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
            style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
            <Download className="w-[14px] h-[14px]" /> Export
          </button>
          <div className="flex gap-[2px]">
            {(['png', 'jpg', 'webp'] as const).map((format) => (
              <button key={format} onClick={() => setExportFormat(format)} className="px-[12px] py-[6px] rounded-squircle-md transition-all uppercase flex items-center justify-center"
                style={{
                  backgroundColor: exportFormat === format ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                  border: exportFormat === format ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                  color: exportFormat === format ? 'var(--color-accent)' : 'var(--color-text-strong)',
                  fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px',
                  transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
                }}>
                {format}
              </button>
            ))}
          </div>
        </div>
      </motion.div>

      {!panelOpen && (
        <motion.button type="button" aria-label="Show settings panel" title="Show settings panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg z-20"
          style={{ backgroundColor: 'var(--panel-shell-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: 'var(--color-text-strong)' }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
