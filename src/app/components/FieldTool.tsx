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
import { budgetCount, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface FieldToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'kinetic' | 'field' | 'glyph') => void;
  onTogglePreviewOnly?: () => void;
}

type FieldType = 'scatter' | 'hive' | 'ink' | 'slat' | 'ribbon' | 'matrix' | 'tunnel' | 'swarm' | 'gravity' | 'rain' | 'dna' | 'constellation' | 'mesh' | 'orbitals' | 'runes' | 'strata' | 'isobar' | 'moire' | 'dunes' | 'lanterns' | 'delta' | 'reef' | 'sonar' | 'frost' | 'quilt' | 'canopy' | 'magnetar';
type TextUnit = 'glyph' | 'word' | 'chunk';
type CanvasFormat = 'full' | '9:16' | '4:5' | '16:9';
const FORMAT_RATIOS: Record<Exclude<CanvasFormat, 'full'>, number> = { '9:16': 9/16, '4:5': 4/5, '16:9': 16/9 };
const FORMAT_ICONS: { id: CanvasFormat; label: string; icon: LucideIcon }[] = [
  { id: 'full', label: 'Full', icon: Maximize2 },
  { id: '9:16', label: '9×16', icon: Smartphone },
  { id: '4:5', label: '4×5', icon: RectangleVertical },
  { id: '16:9', label: '16×9', icon: Monitor },
];

const COLORS = {
  bg: 'var(--panel-shell-strong-bg)',
  bgMain: 'var(--surface-elevated-bg)',
  accent: 'var(--color-accent)',
  text: 'var(--color-text-strong)',
  textMuted: 'var(--color-text-muted)',
  border: 'var(--surface-border-strong)',
};

const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();
const PREVIEW_MAX_DPR = 1.35;
const TARGET_PREVIEW_FPS = 48;
const FRAME_INTERVAL_MS = 1000 / TARGET_PREVIEW_FPS;
const MAX_RENDER_UNITS = 520;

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
const TEXT_UNIT_OPTIONS: { id: TextUnit; label: string }[] = [
  { id: 'glyph', label: 'Glyph' },
  { id: 'word', label: 'Word' },
  { id: 'chunk', label: 'Chunk' },
];
const DEFAULT_TOOL_TEXT = 'tulkit';
const DEFAULT_CANVAS_FONT = "'AcrylicOrtho-Regular', system-ui, -apple-system, sans-serif";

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
        .slice(0, MAX_RENDER_UNITS);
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
          if (chunks.length >= MAX_RENDER_UNITS) break;
        }
        if (wordIndex < words.length - 1 && chunks.length < MAX_RENDER_UNITS) chunks.push(' ');
        if (chunks.length >= MAX_RENDER_UNITS) break;
      }
      return chunks.slice(0, MAX_RENDER_UNITS);
    }
    case 'glyph':
    default:
      return Array.from(source.replace(/\n/g, ' ')).slice(0, MAX_RENDER_UNITS);
  }
}

function getUnitAdvance(unit: string, fontSize: number): number {
  const compact = unit.trim();
  if (!compact) return fontSize * 0.8;
  return fontSize * (0.48 + Math.min(3.8, compact.length * 0.32));
}

function getLinearUnitLayout(units: string[], fontSize: number) {
  let cursor = 0;
  const centers: number[] = [];
  for (const unit of units) {
    const advance = getUnitAdvance(unit, fontSize);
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
          border: `1px solid ${COLORS.border}`,
          transition: 'background-color 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)'
        }}
        onMouseDown={(e) => { setIsDragging(true); updateValue(e); }}
      >
        <div
          className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{
            width: `max(${minPillWidth}px, ${percentage}%)`,
            top: '2px', bottom: '2px', boxSizing: 'border-box',
            backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.22)',
            border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.34)',
            transition: 'width 0.55s cubic-bezier(0.34, 1.2, 0.64, 1)'
          }}
        >
          <span style={{ fontFamily: FONT, color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', fontSize: '15px', fontFeatureSettings: FONT_FEATURES, fontWeight: 500, whiteSpace: 'nowrap' }}>
            {label}
          </span>
          <div className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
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

const fieldTypes: { id: FieldType; label: string }[] = [
  { id: 'scatter', label: 'Scatter' },
  { id: 'hive', label: 'Hive' },
  { id: 'ink', label: 'Ink' },
  { id: 'slat', label: 'Slat' },
  { id: 'ribbon', label: 'Ribbon' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'tunnel', label: 'Tunnel' },
  { id: 'swarm', label: 'Swarm' },
  { id: 'gravity', label: 'Gravity' },
  { id: 'rain', label: 'Rain' },
  { id: 'dna', label: 'DNA' },
  { id: 'constellation', label: 'Stars' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'orbitals', label: 'Orbitals' },
  { id: 'runes', label: 'Runes' },
  { id: 'strata', label: 'Strata' },
  { id: 'isobar', label: 'Isobar' },
  { id: 'moire', label: 'Moire' },
  { id: 'dunes', label: 'Dunes' },
  { id: 'lanterns', label: 'Lanterns' },
  { id: 'delta', label: 'Delta' },
  { id: 'reef', label: 'Reef' },
  { id: 'sonar', label: 'Sonar' },
  { id: 'frost', label: 'Frost' },
  { id: 'quilt', label: 'Quilt' },
  { id: 'canopy', label: 'Canopy' },
  { id: 'magnetar', label: 'Magnetar' },
];

const FIELD_EFFECT_DESCRIPTIONS: Partial<Record<FieldType, string>> = {
  scatter: 'Stochastic glyph scattering with drift',
  hive: 'Hex-cell lattice with pulse breathing',
  ink: 'Fluid ink trails with dispersion',
  matrix: 'Falling code column streams',
  tunnel: 'Perspective tunnel text bands',
  swarm: 'Boid-like flocking character system',
  gravity: 'Multi-well orbital attraction field',
  constellation: 'Star nodes with connective lines',
  orbitals: 'Elliptic orbital ring structures',
  moire: 'Interference moire line overlays',
  sonar: 'Radial ping sweeps and echoes',
  magnetar: 'High-energy magnetosphere field lines',
};

const getFieldEffectDescription = (id: FieldType) => FIELD_EFFECT_DESCRIPTIONS[id];

type FieldFxProfile = {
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

const FIELD_FX: Record<FieldType, FieldFxProfile> = {
  scatter: { glow: 0.62, chroma: 0.38, grain: 0.28, scan: 0.06, vignette: 0.24, hueA: 290, hueB: 184, pulse: 0.6, drift: 1.6 },
  hive: { glow: 0.58, chroma: 0.34, grain: 0.2, scan: 0.1, vignette: 0.28, hueA: 64, hueB: 186, pulse: 0.52, drift: 1.4 },
  ink: { glow: 0.64, chroma: 0.46, grain: 0.26, scan: 0.14, vignette: 0.34, hueA: 22, hueB: 214, pulse: 0.62, drift: 1.8 },
  slat: { glow: 0.48, chroma: 0.26, grain: 0.18, scan: 0.2, vignette: 0.24, hueA: 196, hueB: 28, pulse: 0.38, drift: 1.1 },
  ribbon: { glow: 0.62, chroma: 0.4, grain: 0.2, scan: 0.08, vignette: 0.3, hueA: 174, hueB: 304, pulse: 0.58, drift: 1.9 },
  matrix: { glow: 0.7, chroma: 0.2, grain: 0.32, scan: 0.34, vignette: 0.38, hueA: 132, hueB: 186, pulse: 0.52, drift: 1.4 },
  tunnel: { glow: 0.64, chroma: 0.46, grain: 0.24, scan: 0.12, vignette: 0.42, hueA: 254, hueB: 198, pulse: 0.58, drift: 2.1 },
  swarm: { glow: 0.52, chroma: 0.28, grain: 0.2, scan: 0.08, vignette: 0.22, hueA: 168, hueB: 238, pulse: 0.46, drift: 1.1 },
  gravity: { glow: 0.58, chroma: 0.36, grain: 0.24, scan: 0.06, vignette: 0.4, hueA: 214, hueB: 320, pulse: 0.5, drift: 1.7 },
  rain: { glow: 0.5, chroma: 0.24, grain: 0.26, scan: 0.28, vignette: 0.34, hueA: 196, hueB: 228, pulse: 0.34, drift: 1.3 },
  dna: { glow: 0.6, chroma: 0.4, grain: 0.16, scan: 0.1, vignette: 0.28, hueA: 266, hueB: 164, pulse: 0.56, drift: 1.5 },
  constellation: { glow: 0.74, chroma: 0.5, grain: 0.22, scan: 0.04, vignette: 0.48, hueA: 226, hueB: 286, pulse: 0.76, drift: 2.2 },
  mesh: { glow: 0.56, chroma: 0.3, grain: 0.18, scan: 0.1, vignette: 0.26, hueA: 186, hueB: 236, pulse: 0.46, drift: 1.4 },
  orbitals: { glow: 0.62, chroma: 0.42, grain: 0.18, scan: 0.14, vignette: 0.36, hueA: 214, hueB: 270, pulse: 0.54, drift: 1.9 },
  runes: { glow: 0.58, chroma: 0.34, grain: 0.32, scan: 0.3, vignette: 0.44, hueA: 154, hueB: 212, pulse: 0.4, drift: 1.2 },
  strata: { glow: 0.52, chroma: 0.28, grain: 0.24, scan: 0.12, vignette: 0.34, hueA: 188, hueB: 30, pulse: 0.38, drift: 1.1 },
  isobar: { glow: 0.56, chroma: 0.36, grain: 0.2, scan: 0.12, vignette: 0.3, hueA: 196, hueB: 312, pulse: 0.5, drift: 1.5 },
  moire: { glow: 0.64, chroma: 0.44, grain: 0.22, scan: 0.2, vignette: 0.36, hueA: 246, hueB: 22, pulse: 0.58, drift: 1.9 },
  dunes: { glow: 0.52, chroma: 0.28, grain: 0.26, scan: 0.14, vignette: 0.4, hueA: 42, hueB: 214, pulse: 0.4, drift: 1.2 },
  lanterns: { glow: 0.86, chroma: 0.62, grain: 0.16, scan: 0.08, vignette: 0.38, hueA: 28, hueB: 292, pulse: 0.8, drift: 2.8 },
  delta: { glow: 0.56, chroma: 0.3, grain: 0.24, scan: 0.16, vignette: 0.3, hueA: 186, hueB: 34, pulse: 0.5, drift: 1.6 },
  reef: { glow: 0.74, chroma: 0.48, grain: 0.2, scan: 0.08, vignette: 0.26, hueA: 172, hueB: 292, pulse: 0.7, drift: 2.1 },
  sonar: { glow: 0.62, chroma: 0.44, grain: 0.16, scan: 0.22, vignette: 0.36, hueA: 218, hueB: 28, pulse: 0.58, drift: 2.3 },
  frost: { glow: 0.8, chroma: 0.5, grain: 0.26, scan: 0.1, vignette: 0.32, hueA: 206, hueB: 262, pulse: 0.64, drift: 1.8 },
  quilt: { glow: 0.54, chroma: 0.32, grain: 0.22, scan: 0.12, vignette: 0.28, hueA: 48, hueB: 214, pulse: 0.46, drift: 1.3 },
  canopy: { glow: 0.66, chroma: 0.38, grain: 0.18, scan: 0.06, vignette: 0.3, hueA: 138, hueB: 242, pulse: 0.6, drift: 1.7 },
  magnetar: { glow: 0.88, chroma: 0.64, grain: 0.18, scan: 0.18, vignette: 0.44, hueA: 312, hueB: 186, pulse: 0.84, drift: 3.2 },
};

const makeFieldSignature = (name: string, state: Record<string, unknown>) => ({
  name,
  text: DEFAULT_TOOL_TEXT,
  textUnit: 'glyph' as TextUnit,
  stageCenterX: 0.5,
  stageCenterY: 0.5,
  fontSize: 22,
  speed: 1,
  density: 30,
  spread: 80,
  noiseAmt: 40,
  lineWeight: 400,
  opacity: 0.85,
  ...state,
});

const FIELD_SIGNATURES: Record<FieldType, Record<string, unknown>> = {
  scatter: makeFieldSignature('Scatter Drift', { textUnit: 'glyph', fontSize: 28, density: 44, spread: 116, noiseAmt: 34, scatterCount: 120, scatterDrift: 52, scatterRotSpeed: 0.8, scatterCluster: 0.18 }),
  hive: makeFieldSignature('Honey Lattice', { textUnit: 'glyph', fontSize: 24, density: 26, spread: 70, noiseAmt: 12, hiveCellSize: 54, hivePulse: 0.54, hiveWobble: 0.18 }),
  ink: makeFieldSignature('Ink Bleed', { textUnit: 'glyph', fontSize: 30, speed: 0.8, density: 26, spread: 124, noiseAmt: 62, inkDrift: 1.3, inkDispersion: 0.62, inkFade: 0.28 }),
  slat: makeFieldSignature('Split Panels', { textUnit: 'glyph', fontSize: 24, speed: 1.1, density: 32, spread: 74, noiseAmt: 16, slatCount: 10, slatTilt: 0.74, slatSlide: 0.52, slatGap: 0.1 }),
  ribbon: makeFieldSignature('Ribbon Choir', { textUnit: 'glyph', fontSize: 26, speed: 1.05, density: 42, spread: 96, noiseAmt: 18, ribbonWaves: 4 }),
  matrix: makeFieldSignature('Signal Rain', { textUnit: 'glyph', fontSize: 20, speed: 1.7, density: 36, spread: 64, noiseAmt: 18, matrixSpeed: 3.4, matrixDensity: 28, matrixFade: 0.78, matrixGlow: 0.72, matrixFlicker: 0.48 }),
  tunnel: makeFieldSignature('Deep Tunnel', { textUnit: 'chunk', fontSize: 24, speed: 1.2, density: 32, spread: 88, noiseAmt: 20, tunnelDepth: 12, tunnelZoom: 2.1, tunnelTwist: 0.34, tunnelSway: 20, tunnelPerspective: 1.4 }),
  swarm: makeFieldSignature('Flock Noise', { textUnit: 'glyph', fontSize: 20, speed: 1.15, density: 36, spread: 96, noiseAmt: 26, swarmCount: 84, swarmCohesion: 0.22, swarmSeparation: 32, swarmAlignment: 0.34, swarmMaxSpeed: 3.8, swarmNoise: 0.42 }),
  gravity: makeFieldSignature('Orbit Wells', { textUnit: 'glyph', fontSize: 26, speed: 0.9, density: 40, spread: 90, noiseAmt: 10, gravWells: 3, gravPull: 0.84, gravSpin: 0.68, gravDamp: 0.18, gravTrail: 0.72 }),
  rain: makeFieldSignature('Cold Rain', { textUnit: 'glyph', fontSize: 20, speed: 1.4, density: 28, spread: 54, noiseAmt: 12, rainWind: 0.42, rainDropCount: 96, rainSplash: 0.56, rainSizeVar: 0.42, rainFallSpeed: 4.2, rainStreaks: 0.72 }),
  dna: makeFieldSignature('Twin Helix', { textUnit: 'glyph', fontSize: 22, speed: 1.05, density: 24, spread: 76, noiseAmt: 10, dnaRadius: 124, dnaTwistRate: 0.22, dnaStrandGap: 0.82, dnaBasePairs: 24, dnaVertSpeed: 1.4, dnaBridge: 0.8 }),
  constellation: makeFieldSignature('Night Map', { textUnit: 'glyph', fontSize: 18, speed: 0.85, density: 24, spread: 106, noiseAmt: 10, starCount: 66, starConnectDist: 168, starTwinkle: 0.72, starDrift: 18, starLineOpacity: 0.4, starCluster: 0.44 }),
  mesh: makeFieldSignature('Elastic Grid', { textUnit: 'glyph', fontSize: 20, speed: 0.9, density: 42, spread: 112, noiseAmt: 48 }),
  orbitals: makeFieldSignature('Double Orbit', { textUnit: 'glyph', fontSize: 20, speed: 1.05, density: 38, spread: 128, noiseAmt: 14 }),
  runes: makeFieldSignature('Rune Columns', { textUnit: 'glyph', fontSize: 21, speed: 1.3, density: 44, spread: 118, noiseAmt: 36 }),
  strata: makeFieldSignature('Sediment Bands', { textUnit: 'glyph', fontSize: 24, speed: 0.8, density: 30, spread: 146, noiseAmt: 24 }),
  isobar: makeFieldSignature('Contour Study', { textUnit: 'glyph', fontSize: 18, speed: 0.9, density: 40, spread: 138, noiseAmt: 34 }),
  moire: makeFieldSignature('Interference', { textUnit: 'glyph', fontSize: 18, speed: 0.65, density: 62, spread: 104, noiseAmt: 22 }),
  dunes: makeFieldSignature('Wind Dunes', { textUnit: 'glyph', fontSize: 18, speed: 0.7, density: 38, spread: 152, noiseAmt: 26 }),
  lanterns: makeFieldSignature('Paper Lanterns', { textUnit: 'glyph', fontSize: 24, speed: 0.95, density: 26, spread: 132, noiseAmt: 18 }),
  delta: makeFieldSignature('River Delta', { textUnit: 'glyph', fontSize: 18, speed: 0.8, density: 34, spread: 126, noiseAmt: 28 }),
  reef: makeFieldSignature('Coral Bloom', { textUnit: 'glyph', fontSize: 22, speed: 0.92, density: 42, spread: 132, noiseAmt: 38 }),
  sonar: makeFieldSignature('Echo Sweep', { textUnit: 'glyph', fontSize: 18, speed: 1.25, density: 34, spread: 148, noiseAmt: 28, stageCenterX: 0.48, stageCenterY: 0.44 }),
  frost: makeFieldSignature('Crystal Branches', { textUnit: 'glyph', fontSize: 18, speed: 0.55, density: 24, spread: 86, noiseAmt: 22 }),
  quilt: makeFieldSignature('Patchwork', { textUnit: 'glyph', fontSize: 20, speed: 0.7, density: 28, spread: 92, noiseAmt: 18 }),
  canopy: makeFieldSignature('Leaf Canopy', { textUnit: 'glyph', fontSize: 18, speed: 0.72, density: 34, spread: 136, noiseAmt: 20 }),
  magnetar: makeFieldSignature('Flux Lines', { textUnit: 'glyph', fontSize: 19, speed: 1.15, density: 54, spread: 142, noiseAmt: 24, stageCenterX: 0.5, stageCenterY: 0.48 }),
};

// Simple seeded pseudo-random for reproducibility
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Smooth 2D value noise - use fixed seed, pass time as spatial offset for smooth animation
// Quintic interpolation (6t^5 - 15t^4 + 10t^3) for C2 continuity, less jitter
const NOISE_SEED = 42;
function noise2D(x: number, y: number): number {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const sx = quintic(fx);
  const sy = quintic(fy);
  const h = (i: number, j: number) => {
    const n = Math.sin((i + NOISE_SEED * 0.1) * 127.1 + (j + NOISE_SEED * 0.1) * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const v00 = h(ix, iy); const v10 = h(ix + 1, iy);
  const v01 = h(ix, iy + 1); const v11 = h(ix + 1, iy + 1);
  return v00 * (1 - sx) * (1 - sy) + v10 * sx * (1 - sy) + v01 * (1 - sx) * sy + v11 * sx * sy;
}

export function FieldTool({ onClose, onSwitchTool, onTogglePreviewOnly }: FieldToolProps) {
  const [fieldType, setFieldType] = useState<FieldType>('scatter');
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
  const [fontSize, setFontSize] = useState(22);
  const [speed, setSpeed] = useState(1.0);
  const [density, setDensity] = useState(30);
  const [spread, setSpread] = useState(80);
  const [noiseAmt, setNoiseAmt] = useState(40);
  const [lineWeight, setLineWeight] = useState(400);
  const [opacity, setOpacity] = useState(0.85);

  // Grid specific
  const [gridCols, setGridCols] = useState(16);
  const [gridRows, setGridRows] = useState(12);
  const [gridJitter, setGridJitter] = useState(25);
  const [gridWave, setGridWave] = useState(0);
  const [gridScaleVar, setGridScaleVar] = useState(1);
  const [gridShear, setGridShear] = useState(0.2);
  const [gridFlow, setGridFlow] = useState(0.35);

  // Scatter specific
  const [scatterCount, setScatterCount] = useState(80);
  const [scatterSeed, setScatterSeed] = useState(42);
  const [scatterDrift, setScatterDrift] = useState(30);
  const [scatterRotSpeed, setScatterRotSpeed] = useState(0.5);
  const [scatterCluster, setScatterCluster] = useState(0);

  // Hive specific
  const [hiveCellSize, setHiveCellSize] = useState(45);
  const [hivePulse, setHivePulse] = useState(0.35);
  const [hiveWobble, setHiveWobble] = useState(0.25);

  // Ink specific
  const [inkDrift, setInkDrift] = useState(0.8);
  const [inkDispersion, setInkDispersion] = useState(0.4);
  const [inkFade, setInkFade] = useState(0.2);

  // Slat specific
  const [slatCount, setSlatCount] = useState(12);
  const [slatTilt, setSlatTilt] = useState(0.5);
  const [slatSlide, setSlatSlide] = useState(0.3);
  const [slatGap, setSlatGap] = useState(0.15);

  // Ribbon specific
  const [ribbonWaves, setRibbonWaves] = useState(3);

  // Radial specific
  const [radialRings, setRadialRings] = useState(6);
  const [radialDensity, setRadialDensity] = useState(12);
  const [radialSpiral, setRadialSpiral] = useState(0.2);
  const [radialPulse, setRadialPulse] = useState(0);
  const [radialInner, setRadialInner] = useState(0);

  // Matrix specific
  const [matrixSpeed, setMatrixSpeed] = useState(2);
  const [matrixDensity, setMatrixDensity] = useState(20);
  const [matrixFade, setMatrixFade] = useState(0.85);
  const [matrixGlow, setMatrixGlow] = useState(0.5);
  const [matrixFlicker, setMatrixFlicker] = useState(0.3);

  // Tunnel specific
  const [tunnelDepth, setTunnelDepth] = useState(8);
  const [tunnelZoom, setTunnelZoom] = useState(1.5);
  const [tunnelTwist, setTunnelTwist] = useState(0.1);
  const [tunnelSway, setTunnelSway] = useState(0);
  const [tunnelPerspective, setTunnelPerspective] = useState(1);

  // Swarm specific
  const [swarmCount, setSwarmCount] = useState(60);
  const [swarmCohesion, setSwarmCohesion] = useState(0.3);
  const [swarmSeparation, setSwarmSeparation] = useState(25);
  const [swarmAlignment, setSwarmAlignment] = useState(0.2);
  const [swarmMaxSpeed, setSwarmMaxSpeed] = useState(3);
  const [swarmNoise, setSwarmNoise] = useState(0.2);

  // Gravity specific
  const [gravWells, setGravWells] = useState(2);
  const [gravPull, setGravPull] = useState(0.5);
  const [gravSpin, setGravSpin] = useState(0.4);
  const [gravDamp, setGravDamp] = useState(0.3);
  const [gravTrail, setGravTrail] = useState(0.5);

  // Vortex specific
  const [vortexStrength, setVortexStrength] = useState(1.2);
  const [vortexRadius, setVortexRadius] = useState(250);
  const [vortexRotSpeed, setVortexRotSpeed] = useState(1.5);
  const [vortexLayers, setVortexLayers] = useState(8);
  const [vortexInward, setVortexInward] = useState(0.5);
  const [vortexTurbulence, setVortexTurbulence] = useState(0.3);
  const [vortexCore, setVortexCore] = useState(0.2);
  const [vortexPhase, setVortexPhase] = useState(0.5);

  // Rain specific
  const [rainWind, setRainWind] = useState(0.3);
  const [rainDropCount, setRainDropCount] = useState(60);
  const [rainSplash, setRainSplash] = useState(0.5);
  const [rainSizeVar, setRainSizeVar] = useState(0.6);
  const [rainFallSpeed, setRainFallSpeed] = useState(3);
  const [rainStreaks, setRainStreaks] = useState(0.4);

  // DNA specific
  const [dnaRadius, setDnaRadius] = useState(100);
  const [dnaTwistRate, setDnaTwistRate] = useState(0.15);
  const [dnaStrandGap, setDnaStrandGap] = useState(0.5);
  const [dnaBasePairs, setDnaBasePairs] = useState(20);
  const [dnaVertSpeed, setDnaVertSpeed] = useState(1);
  const [dnaBridge, setDnaBridge] = useState(0.6);

  // Constellation specific
  const [starCount, setStarCount] = useState(50);
  const [starConnectDist, setStarConnectDist] = useState(120);
  const [starTwinkle, setStarTwinkle] = useState(0.5);
  const [starDrift, setStarDrift] = useState(15);
  const [starLineOpacity, setStarLineOpacity] = useState(0.3);
  const [starCluster, setStarCluster] = useState(0.2);

  // Pulse specific
  const [pulseRingCount, setPulseRingCount] = useState(5);
  const [pulseRingSpeed, setPulseRingSpeed] = useState(1.5);
  const [pulseRingGap, setPulseRingGap] = useState(80);
  const [pulseRingWidth, setPulseRingWidth] = useState(12);
  const [pulseFadeRate, setPulseFadeRate] = useState(0.7);
  const [pulseRotation, setPulseRotation] = useState(0.3);
  const [pulseRipple, setPulseRipple] = useState(0.35);
  const [pulseJitter, setPulseJitter] = useState(0.2);

  // Color & Font
  const [textColor, setTextColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');
  const [fontName, setFontName] = useState(DEFAULT_CANVAS_FONT);
  const [customFontLabel, setCustomFontLabel] = useState('');
  const fontFileRef = useRef<HTMLInputElement>(null);
  const textColorRef = useRef('#7AE9BB');
  const bgColorRef = useRef(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const fontNameRef = useRef(DEFAULT_CANVAS_FONT);
  const postFxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const postFxCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const noiseTexRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => { textColorRef.current = textColor; }, [textColor]);
  useEffect(() => { bgColorRef.current = bgColor; }, [bgColor]);
  useEffect(() => { fontNameRef.current = fontName; }, [fontName]);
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
      const fontFace = new FontFace('TulkitCustomField', buffer);
      await fontFace.load();
      document.fonts.add(fontFace);
      setFontName("'TulkitCustomField'");
      setCustomFontLabel(file.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Font load error:', err);
    }
  };

  // Presets
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presets, setPresets] = useStoredPresets<Record<string, unknown>>('fieldPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  // Swarm particles
  const particlesRef = useRef<{ x: number; y: number; vx: number; vy: number; char: string }[]>([]);

  // Matrix columns state
  const matrixColsRef = useRef<{ y: number; speed: number; chars: string[] }[]>([]);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = {
      name: presetName.trim(), type: fieldType, text, textUnit, stageCenterX, stageCenterY, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity,
      // Grid
      gridCols, gridRows, gridJitter, gridWave, gridScaleVar, gridShear, gridFlow,
      // Scatter
      scatterCount, scatterSeed, scatterDrift, scatterRotSpeed, scatterCluster,
      // Hive
      hiveCellSize, hivePulse, hiveWobble,
      // Ink
      inkDrift, inkDispersion, inkFade,
      // Slat
      slatCount, slatTilt, slatSlide, slatGap,
      // Ribbon
      ribbonWaves,
      // Radial
      radialRings, radialDensity, radialSpiral, radialPulse, radialInner,
      // Matrix
      matrixSpeed, matrixDensity, matrixFade, matrixGlow, matrixFlicker,
      // Tunnel
      tunnelDepth, tunnelZoom, tunnelTwist, tunnelSway, tunnelPerspective,
      // Swarm
      swarmCount, swarmCohesion, swarmSeparation, swarmAlignment, swarmMaxSpeed, swarmNoise,
      // Gravity
      gravWells, gravPull, gravSpin, gravDamp, gravTrail,
      // Vortex
      vortexStrength, vortexRadius, vortexRotSpeed, vortexLayers, vortexInward, vortexTurbulence, vortexCore, vortexPhase,
      // Rain
      rainWind, rainDropCount, rainSplash, rainSizeVar, rainFallSpeed, rainStreaks,
      // DNA
      dnaRadius, dnaTwistRate, dnaStrandGap, dnaBasePairs, dnaVertSpeed, dnaBridge,
      // Constellation
      starCount, starConnectDist, starTwinkle, starDrift, starLineOpacity, starCluster,
      // Pulse
      pulseRingCount, pulseRingSpeed, pulseRingGap, pulseRingWidth, pulseFadeRate, pulseRotation, pulseRipple, pulseJitter,
      // Color & Font
      textColor, bgColor, easingPreset, fontName,
    };
    const newPresets = [...presets, p];
    setPresets(newPresets);
    setPresetName(''); setShowPresetInput(false);
  };

  const loadPreset = (p: Record<string, unknown>) => {
    const presetType: FieldType = fieldTypes.some((t) => t.id === p.type) ? p.type : 'scatter';
    setFieldType(presetType); setText(typeof p.text === 'string' ? p.text : DEFAULT_TOOL_TEXT); setFontSize(p.fontSize); setSpeed(p.speed); setDensity(p.density); setSpread(p.spread); setNoiseAmt(p.noiseAmt); setLineWeight(p.lineWeight); setOpacity(p.opacity);
    const presetTextUnit = p.textUnit === 'line' ? 'chunk' : p.textUnit;
    if (typeof presetTextUnit === 'string' && TEXT_UNIT_OPTIONS.some((option) => option.id === presetTextUnit)) setTextUnit(presetTextUnit as TextUnit);
    if (typeof p.stageCenterX === 'number') setStageCenterX(p.stageCenterX);
    if (typeof p.stageCenterY === 'number') setStageCenterY(p.stageCenterY);
    // Grid
    if (p.gridCols !== undefined) setGridCols(p.gridCols);
    if (p.gridRows !== undefined) setGridRows(p.gridRows);
    if (p.gridJitter !== undefined) setGridJitter(p.gridJitter);
    if (p.gridWave !== undefined) setGridWave(p.gridWave);
    if (p.gridScaleVar !== undefined) setGridScaleVar(p.gridScaleVar);
    if (p.gridShear !== undefined) setGridShear(p.gridShear);
    if (p.gridFlow !== undefined) setGridFlow(p.gridFlow);
    // Scatter
    if (p.scatterCount !== undefined) setScatterCount(p.scatterCount);
    if (p.scatterSeed !== undefined) setScatterSeed(p.scatterSeed);
    if (p.scatterDrift !== undefined) setScatterDrift(p.scatterDrift);
    if (p.scatterRotSpeed !== undefined) setScatterRotSpeed(p.scatterRotSpeed);
    if (p.scatterCluster !== undefined) setScatterCluster(p.scatterCluster);
    // Hive
    if (p.hiveCellSize !== undefined) setHiveCellSize(p.hiveCellSize);
    if (p.hivePulse !== undefined) setHivePulse(p.hivePulse);
    if (p.hiveWobble !== undefined) setHiveWobble(p.hiveWobble);
    // Ink
    if (p.inkDrift !== undefined) setInkDrift(p.inkDrift);
    if (p.inkDispersion !== undefined) setInkDispersion(p.inkDispersion);
    if (p.inkFade !== undefined) setInkFade(p.inkFade);
    // Slat
    if (p.slatCount !== undefined) setSlatCount(p.slatCount);
    if (p.slatTilt !== undefined) setSlatTilt(p.slatTilt);
    if (p.slatSlide !== undefined) setSlatSlide(p.slatSlide);
    if (p.slatGap !== undefined) setSlatGap(p.slatGap);
    // Ribbon
    if (p.ribbonWaves !== undefined) setRibbonWaves(p.ribbonWaves);
    // Radial
    if (p.radialRings !== undefined) setRadialRings(p.radialRings);
    if (p.radialDensity !== undefined) setRadialDensity(p.radialDensity);
    if (p.radialSpiral !== undefined) setRadialSpiral(p.radialSpiral);
    if (p.radialPulse !== undefined) setRadialPulse(p.radialPulse);
    if (p.radialInner !== undefined) setRadialInner(p.radialInner);
    // Matrix
    if (p.matrixSpeed !== undefined) setMatrixSpeed(p.matrixSpeed);
    if (p.matrixDensity !== undefined) setMatrixDensity(p.matrixDensity);
    if (p.matrixFade !== undefined) setMatrixFade(p.matrixFade);
    if (p.matrixGlow !== undefined) setMatrixGlow(p.matrixGlow);
    if (p.matrixFlicker !== undefined) setMatrixFlicker(p.matrixFlicker);
    // Tunnel
    if (p.tunnelDepth !== undefined) setTunnelDepth(p.tunnelDepth);
    if (p.tunnelZoom !== undefined) setTunnelZoom(p.tunnelZoom);
    if (p.tunnelTwist !== undefined) setTunnelTwist(p.tunnelTwist);
    if (p.tunnelSway !== undefined) setTunnelSway(p.tunnelSway);
    if (p.tunnelPerspective !== undefined) setTunnelPerspective(p.tunnelPerspective);
    // Swarm
    if (p.swarmCount !== undefined) setSwarmCount(p.swarmCount);
    if (p.swarmCohesion !== undefined) setSwarmCohesion(p.swarmCohesion);
    if (p.swarmSeparation !== undefined) setSwarmSeparation(p.swarmSeparation);
    if (p.swarmAlignment !== undefined) setSwarmAlignment(p.swarmAlignment);
    if (p.swarmMaxSpeed !== undefined) setSwarmMaxSpeed(p.swarmMaxSpeed);
    if (p.swarmNoise !== undefined) setSwarmNoise(p.swarmNoise);
    // Gravity
    if (p.gravWells !== undefined) setGravWells(p.gravWells);
    if (p.gravPull !== undefined) setGravPull(p.gravPull);
    if (p.gravSpin !== undefined) setGravSpin(p.gravSpin);
    if (p.gravDamp !== undefined) setGravDamp(p.gravDamp);
    if (p.gravTrail !== undefined) setGravTrail(p.gravTrail);
    // Vortex
    if (p.vortexStrength !== undefined) setVortexStrength(p.vortexStrength);
    if (p.vortexRadius !== undefined) setVortexRadius(p.vortexRadius);
    if (p.vortexRotSpeed !== undefined) setVortexRotSpeed(p.vortexRotSpeed);
    if (p.vortexLayers !== undefined) setVortexLayers(p.vortexLayers);
    if (p.vortexInward !== undefined) setVortexInward(p.vortexInward);
    if (p.vortexTurbulence !== undefined) setVortexTurbulence(p.vortexTurbulence);
    if (p.vortexCore !== undefined) setVortexCore(p.vortexCore);
    if (p.vortexPhase !== undefined) setVortexPhase(p.vortexPhase);
    // Rain
    if (p.rainWind !== undefined) setRainWind(p.rainWind);
    if (p.rainDropCount !== undefined) setRainDropCount(p.rainDropCount);
    if (p.rainSplash !== undefined) setRainSplash(p.rainSplash);
    if (p.rainSizeVar !== undefined) setRainSizeVar(p.rainSizeVar);
    if (p.rainFallSpeed !== undefined) setRainFallSpeed(p.rainFallSpeed);
    if (p.rainStreaks !== undefined) setRainStreaks(p.rainStreaks);
    // DNA
    if (p.dnaRadius !== undefined) setDnaRadius(p.dnaRadius);
    if (p.dnaTwistRate !== undefined) setDnaTwistRate(p.dnaTwistRate);
    if (p.dnaStrandGap !== undefined) setDnaStrandGap(p.dnaStrandGap);
    if (p.dnaBasePairs !== undefined) setDnaBasePairs(p.dnaBasePairs);
    if (p.dnaVertSpeed !== undefined) setDnaVertSpeed(p.dnaVertSpeed);
    if (p.dnaBridge !== undefined) setDnaBridge(p.dnaBridge);
    // Constellation
    if (p.starCount !== undefined) setStarCount(p.starCount);
    if (p.starConnectDist !== undefined) setStarConnectDist(p.starConnectDist);
    if (p.starTwinkle !== undefined) setStarTwinkle(p.starTwinkle);
    if (p.starDrift !== undefined) setStarDrift(p.starDrift);
    if (p.starLineOpacity !== undefined) setStarLineOpacity(p.starLineOpacity);
    if (p.starCluster !== undefined) setStarCluster(p.starCluster);
    // Pulse
    if (p.pulseRingCount !== undefined) setPulseRingCount(p.pulseRingCount);
    if (p.pulseRingSpeed !== undefined) setPulseRingSpeed(p.pulseRingSpeed);
    if (p.pulseRingGap !== undefined) setPulseRingGap(p.pulseRingGap);
    if (p.pulseRingWidth !== undefined) setPulseRingWidth(p.pulseRingWidth);
    if (p.pulseFadeRate !== undefined) setPulseFadeRate(p.pulseFadeRate);
    if (p.pulseRotation !== undefined) setPulseRotation(p.pulseRotation);
    if (p.pulseRipple !== undefined) setPulseRipple(p.pulseRipple);
    if (p.pulseJitter !== undefined) setPulseJitter(p.pulseJitter);
    // Color & Font
    if (p.textColor !== undefined) setTextColor(p.textColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.easingPreset !== undefined) setEasingPreset(p.easingPreset);
    if (p.fontName !== undefined) setFontName(p.fontName);
  };

  const applyFieldSignature = useCallback((nextType: FieldType) => {
    const recipe = FIELD_SIGNATURES[nextType];
    loadPreset({
      ...recipe,
      type: nextType,
      text,
    });
  }, [loadPreset, text]);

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

  // Initialize swarm particles
  useEffect(() => {
    if (fieldType !== 'swarm') return;
    const rng = seededRandom(42);
    particlesRef.current = Array.from({ length: swarmCount }, () => ({
      x: rng() * 800, y: rng() * 600,
      vx: (rng() - 0.5) * 2, vy: (rng() - 0.5) * 2,
      char: DEFAULT_TOOL_TEXT
    }));
  }, [fieldType, swarmCount]);

  // Initialize matrix columns
  useEffect(() => {
    if (fieldType !== 'matrix') return;
    const cols = matrixDensity;
    const rng = seededRandom(7);
    matrixColsRef.current = Array.from({ length: cols }, () => {
      const len = 8 + Math.floor(rng() * 15);
      return {
        y: rng() * -600,
        speed: 0.5 + rng() * matrixSpeed,
        chars: Array.from({ length: len }, () => DEFAULT_TOOL_TEXT)
      };
    });
  }, [fieldType, matrixDensity, matrixSpeed]);

  const renderUnits = useMemo(() => getTextUnits(text, textUnit), [text, textUnit]);
  const getUnits = useCallback(() => renderUnits, [renderUnits]);

  useEffect(() => {
    if (particlesRef.current.length) {
      particlesRef.current = particlesRef.current.map((particle, idx) => ({
        ...particle,
        char: renderUnits[idx % renderUnits.length] ?? DEFAULT_TOOL_TEXT,
      }));
    }
    if (matrixColsRef.current.length) {
      matrixColsRef.current = matrixColsRef.current.map((col, colIdx) => ({
        ...col,
        chars: col.chars.map((_, charIdx) => renderUnits[(colIdx + charIdx) % renderUnits.length] ?? DEFAULT_TOOL_TEXT),
      }));
    }
  }, [renderUnits]);

  const getChar = useCallback((idx: number) => {
    const units = renderUnits;
    const safeIndex = (idx % units.length + units.length) % units.length;
    return units[safeIndex] ?? DEFAULT_TOOL_TEXT;
  }, [renderUnits]);

  const ensureNoiseTexture = useCallback(() => {
    if (noiseTexRef.current) return noiseTexRef.current;
    const n = document.createElement('canvas');
    n.width = 128;
    n.height = 128;
    const nctx = n.getContext('2d');
    if (!nctx) return n;
    const img = nctx.createImageData(n.width, n.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const seed = i / 4;
      const rnd = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
      const h = rnd - Math.floor(rnd);
      const v = 84 + Math.floor(h * 170);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
    noiseTexRef.current = n;
    return n;
  }, []);

  const applyFieldPostFx = useCallback((ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, t: number) => {
    const profile = FIELD_FX[fieldType];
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

    const drift = Math.sin(t * (0.32 + profile.pulse * 0.25)) * profile.drift;

    if (profile.glow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 2; i++) {
        const blur = (1.4 + profile.glow * 5.2) * (i + 1);
        const shift = drift * (i === 0 ? 0.9 : -0.7);
        ctx.filter = `blur(${blur}px) saturate(${1.12 + profile.glow * 0.9})`;
        ctx.globalAlpha = 0.05 + profile.glow * (0.09 + i * 0.06);
        ctx.drawImage(fxCanvas, shift, i * 0.6);
      }
      ctx.restore();
    }

    if (profile.chroma > 0.01) {
      const split = 0.6 + profile.chroma * 2.6 + Math.abs(drift) * 0.4;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = `saturate(${1.04 + profile.chroma * 0.14}) contrast(${1.03 + profile.chroma * 0.12})`;
      ctx.globalAlpha = 0.03 + profile.chroma * 0.06;
      ctx.drawImage(fxCanvas, split, -split * 0.2);
      ctx.drawImage(fxCanvas, -split, split * 0.24);
      ctx.restore();
    }

    // Keep Field background neutral: depth shading follows selected bg, no forced hue tint.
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
      ctx.globalAlpha = 0.02 + profile.scan * 0.05;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      const step = Math.max(2, Math.round(6 - profile.scan * 3));
      const phaseY = Math.floor((t * 72 * (0.75 + profile.scan * 0.75)) % step);
      for (let y = phaseY; y < canvas.height; y += step) {
        ctx.fillRect(0, y, canvas.width, 1);
      }
      ctx.restore();
    }

    if (profile.grain > 0.01) {
      const noise = ensureNoiseTexture();
      const nw = noise.width;
      const nh = noise.height;
      const sx = Math.floor((t * 24 + profile.hueA * 0.4) % nw);
      const sy = Math.floor((t * 17 + profile.hueB * 0.23) % nh);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.018 + profile.grain * 0.05;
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
        canvas.width * 0.08,
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.78
      );
      rg.addColorStop(0, 'rgba(0, 0, 0, 0)');
      rg.addColorStop(0.7, `rgba(0, 0, 0, ${0.04 + profile.vignette * 0.08})`);
      rg.addColorStop(1, `rgba(0, 0, 0, ${0.12 + profile.vignette * 0.2})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [fieldType, ensureNoiseTexture]);

  // Rendering functions
  const renderGrid = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cellW = (cw * 0.85) / gridCols;
    const cellH = (ch * 0.85) / gridRows;
    let startX = cw * 0.075;
    let startY = ch * 0.075;
    const driftX = Math.sin(t * speed * 0.2) * (cw * 0.06);
    const driftY = Math.cos(t * speed * 0.16) * (ch * 0.05);
    startX += driftX;
    startY += driftY;
    let idx = 0;

    const timeOff = t * speed * 0.04;
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const bx = startX + c * cellW + cellW / 2;
        const by = startY + r * cellH + cellH / 2;
        const n = noise2D(c * 0.25 + timeOff, r * 0.25) * 2 - 1;
        const n2 = noise2D(c * 0.25 + 100 + timeOff * 0.7, r * 0.25 + 50) * 2 - 1;
        const jx = n * gridJitter;
        const jy = n2 * gridJitter;

        const waveOff = gridWave > 0 ? Math.sin(r * 0.4 + t * speed * 0.5) * gridWave * 25 : 0;
        const flowAngle = noise2D(c * 0.22 + t * speed * 0.12, r * 0.22 + 70) * Math.PI * 2;
        const flowMag = gridFlow * 24;
        const flowX = Math.cos(flowAngle) * flowMag;
        const flowY = Math.sin(flowAngle) * flowMag;
        const shearX = (r - gridRows / 2) * gridShear * 0.9;

        const scaleN = 1 + (n * (gridScaleVar - 1));
        const sz = Math.max(6, fontSize * scaleN);
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;

        ctx.save();
        ctx.translate(bx + jx + waveOff + flowX + shearX, by + jy + flowY);
        ctx.rotate(n * noiseAmt * 0.01 + flowAngle * gridFlow * 0.15);
        ctx.globalAlpha = Math.max(0.1, opacity - Math.abs(n) * 0.3);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, gridCols, gridRows, gridJitter, noiseAmt, lineWeight, opacity, gridWave, gridScaleVar, gridShear, gridFlow, getChar]);

  const renderScatter = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    const fontStr = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const rng = seededRandom(scatterSeed);

    // Galaxy-like cluster centers that slowly orbit
    const clusterCenters = [
      { x: cw * 0.3 + Math.sin(t * speed * 0.08) * cw * 0.05, y: ch * 0.35 + Math.cos(t * speed * 0.06) * ch * 0.04 },
      { x: cw * 0.72 + Math.cos(t * speed * 0.07) * cw * 0.04, y: ch * 0.3 + Math.sin(t * speed * 0.09) * ch * 0.05 },
      { x: cw * 0.5 + Math.sin(t * speed * 0.05 + 1) * cw * 0.06, y: ch * 0.7 + Math.cos(t * speed * 0.07 + 2) * ch * 0.04 },
      { x: cw * 0.2 + Math.cos(t * speed * 0.06 + 3) * cw * 0.03, y: ch * 0.65 + Math.sin(t * speed * 0.08 + 1) * ch * 0.03 },
    ];

    // Pre-compute positions for connecting lines
    const positions: { x: number; y: number; a: number }[] = [];

    for (let i = 0; i < scatterCount; i++) {
      let bx = rng() * cw;
      let by = rng() * ch;
      const baseAngle = rng() * Math.PI * 2;
      const baseAlpha = 0.3 + rng() * 0.7;

      // Galaxy-like clustering: pull toward cluster with spiral offset
      if (scatterCluster > 0) {
        const ci = i % clusterCenters.length;
        const cc = clusterCenters[ci];
        // Add spiral arm offset around cluster center
        const spiralAngle = i * 0.618 * Math.PI * 2 + t * speed * 0.15;
        const spiralR = (1 - scatterCluster) * Math.min(cw, ch) * 0.3;
        const targetX = cc.x + Math.cos(spiralAngle) * spiralR * (0.2 + rng() * 0.8);
        const targetY = cc.y + Math.sin(spiralAngle) * spiralR * (0.2 + rng() * 0.8);
        bx = bx + (targetX - bx) * scatterCluster;
        by = by + (targetY - by) * scatterCluster;
      }

      const dx = Math.sin(t * speed + i * 0.7) * scatterDrift;
      const dy = Math.cos(t * speed * 0.8 + i * 1.1) * scatterDrift;
      const finalX = bx + dx;
      const finalY = by + dy;

      // Pulse/breathing size animation per character
      const pulse = 1 + Math.sin(t * speed * 1.5 + i * 1.3) * 0.15;

      // Subtle continuous rotation per character
      const angle = baseAngle + t * speed * scatterRotSpeed + Math.sin(t * speed * 0.6 + i * 0.9) * 0.3;

      positions.push({ x: finalX, y: finalY, a: baseAlpha });

      ctx.save();
      ctx.translate(finalX, finalY);
      ctx.rotate(angle);
      ctx.scale(pulse, pulse);
      ctx.globalAlpha = baseAlpha * opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(getChar(i), 0, 0);
      ctx.restore();
    }

    // Draw connecting lines between nearby characters (constellation-like)
    const connectDist = Math.min(cw, ch) * 0.12;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const dx = positions[i].x - positions[j].x;
        const dy = positions[i].y - positions[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < connectDist) {
          const lineAlpha = (1 - dist / connectDist) * 0.18 * opacity;
          ctx.beginPath();
          ctx.moveTo(positions[i].x, positions[i].y);
          ctx.lineTo(positions[j].x, positions[j].y);
          ctx.strokeStyle = colorWithAlpha(textColorRef.current, lineAlpha);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }, [fontSize, speed, scatterCount, scatterSeed, scatterDrift, scatterRotSpeed, scatterCluster, lineWeight, opacity, getChar]);

  const renderHive = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const r = Math.max(18, Math.min(60, hiveCellSize * 0.5));
    const dx = r * Math.sqrt(3);
    const dy = r * 1.5;
    let idx = 0;
    for (let row = -2; row <= Math.ceil(ch / dy) + 2; row++) {
      for (let col = -2; col <= Math.ceil(cw / dx) + 2; col++) {
        const x = col * dx + (row % 2 === 0 ? 0 : dx / 2);
        const y = row * dy;
        const pulse = 1 + Math.sin(t * speed * 2 + row * 0.7 + col * 0.5) * hivePulse * 0.4;
        const wobble = hiveWobble > 0 ? noise2D(row * 0.3 + t * 0.15, col * 0.3) * hiveWobble * 12 : 0;
        const cx = cw / 2 + (x - cw / 2) * pulse + wobble;
        const cy = ch / 2 + (y - ch / 2) * pulse;
        if (cx < -r || cx > cw + r || cy < -r || cy > ch + r) continue;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.globalAlpha = opacity * (0.5 + 0.5 * (1 + Math.sin(t * speed + idx * 0.3)) * 0.5);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, hiveCellSize, hivePulse, hiveWobble, getChar]);

  const renderInk = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cols = Math.max(6, Math.floor(cw / (fontSize * 1.2)));
    const rows = Math.max(5, Math.floor(ch / (fontSize * 1.4)));
    let idx = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const baseX = (col + 0.5) * (cw / cols);
        const baseY = (row + 0.5) * (ch / rows);
        const driftX = Math.sin(t * speed * inkDrift + col * 0.4) * inkDispersion * 40 + (noise2D(col * 0.1 + t * 0.2, row * 0.1) * 2 - 1) * inkDispersion * 25;
        const driftY = Math.cos(t * speed * inkDrift * 0.7 + row * 0.3) * inkDispersion * 30 + (noise2D(col * 0.1 + 50, row * 0.1 + t * 0.2) * 2 - 1) * inkDispersion * 20;
        const x = baseX + driftX;
        const y = baseY + driftY;
        const fade = 1 - inkFade * (0.5 + 0.5 * Math.sin(t * speed + idx * 0.1));
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = opacity * Math.max(0.15, fade);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, inkDrift, inkDispersion, inkFade, getChar]);

  const renderSlat = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const count = Math.max(4, Math.min(24, Math.round(slatCount)));
    const gap = slatGap * 30;
    const slatW = (cw - gap * (count - 1)) / count;
    const charsPerSlat = Math.max(2, Math.floor((ch / fontSize) * 0.4));
    let idx = 0;
    for (let s = 0; s < count; s++) {
      const tilt = (Math.sin(t * speed + s * 0.4) * 0.5 + 0.5) * slatTilt * Math.PI * 0.4;
      const slide = Math.sin(t * speed * 0.7 + s * 0.6) * slatSlide * 25;
      const baseX = s * (slatW + gap) + slatW / 2 + gap / 2 + slide;
      for (let i = 0; i < charsPerSlat; i++) {
        const ly = (i / (charsPerSlat - 1 || 1)) * ch * 0.7 + ch * 0.15;
        const lx = (ly - ch / 2) * Math.tan(tilt);
        const x = baseX + lx;
        const y = ly;
        if (x < -fontSize || x > cw + fontSize || y < -fontSize || y > ch + fontSize) { idx++; continue; }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.globalAlpha = opacity * (0.5 + 0.5 * (1 - i / charsPerSlat) * 0.5);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, slatCount, slatTilt, slatSlide, slatGap, getChar]);

  const renderRibbon = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const waves = Math.max(1, Math.min(6, Math.round(ribbonWaves)));
    const total = budgetCount(Math.max(30, Math.floor(density * 2)), budget, 20, Math.max(30, Math.floor(density * 2)));
    for (let i = 0; i < total; i++) {
      const frac = i / (total - 1 || 1);
      const lane = (i % waves) / waves;
      const x = cw * 0.1 + frac * cw * 0.8;
      const y = ch * (0.2 + lane * 0.6) + Math.sin(frac * Math.PI * waves * 2 + t * speed) * 25;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = opacity * (0.5 + 0.5 * Math.sin(t * speed + i * 0.2));
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(getChar(i), 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [fontSize, speed, density, lineWeight, opacity, ribbonWaves, getChar]);

  const renderRadial = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    const fontStr = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const maxR = Math.min(cw, ch) * 0.42;
    const minR = maxR * radialInner;
    let idx = 0;

    for (let ring = 1; ring <= radialRings; ring++) {
      const ringFrac = ring / radialRings;
      const baseR = minR + (maxR - minR) * ringFrac;
      // Pulse: rings breathe in and out
      const pulse = radialPulse > 0 ? Math.sin(t * speed * 2 + ring * 1.2) * radialPulse * 20 : 0;
      const r = baseR + pulse;
      const count = Math.max(4, Math.floor(radialDensity * ring * 0.8));
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + t * speed * (ring % 2 === 0 ? 1 : -1) * 0.3 + ring * radialSpiral;
        const x = cx + r * Math.cos(angle);
        const y = cy + r * Math.sin(angle);
        const charAngle = angle + Math.PI / 2;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(charAngle);
        ctx.globalAlpha = Math.max(0.15, opacity * (1 - ring * 0.05));
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, radialRings, radialDensity, radialSpiral, radialPulse, radialInner, lineWeight, opacity, getChar, stageCenterX, stageCenterY]);

  const renderMatrix = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';

    const cols = matrixColsRef.current;
    const colW = cw / cols.length;
    const charH = fontSize * 1.3;
    const textStr = getUnits();

    for (let c = 0; c < cols.length; c++) {
      const col = cols[c];
      if (isPlaying) col.y += col.speed * speed * 3;
      if (col.y > ch + charH * col.chars.length) {
        col.y = -charH * col.chars.length;
      }

      const x = c * colW + colW / 2;
      for (let i = 0; i < col.chars.length; i++) {
        const y = col.y + i * charH;
        if (y < -charH || y > ch + charH) continue;
        const fade = 1 - (i / col.chars.length) * matrixFade;

        let ch2 = col.chars[i];
        if (matrixFlicker > 0) {
          const flickerNoise = noise2D(c * 0.5 + t * 0.3, i * 0.2 + t * 0.5);
          if (flickerNoise > 1 - matrixFlicker * 0.15) {
            ch2 = textStr[Math.floor((flickerNoise * 1000) % textStr.length)];
          }
        }

        const isHead = i === col.chars.length - 1;

        ctx.save();
        ctx.translate(x, y);

        // Glow effect on head character
        if (isHead && matrixGlow > 0) {
          ctx.shadowColor = textColorRef.current;
          ctx.shadowBlur = matrixGlow * 20;
        }

        const sz = isHead ? fontSize * 1.1 : fontSize;
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.globalAlpha = Math.max(0.04, fade * opacity);
        ctx.fillStyle = isHead ? '#ffffff' : colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(ch2, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [fontSize, speed, matrixFade, matrixGlow, matrixFlicker, lineWeight, opacity, isPlaying, getUnits]);

  const renderTunnel = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    let idx = 0;

    for (let d = tunnelDepth; d >= 1; d--) {
      const z = d + (t * speed) % 1;
      const scale = tunnelZoom / z;
      const ringR = scale * 120 * tunnelPerspective;
      const count = Math.max(6, Math.floor(8 + d * 3));
      const twist = t * speed * tunnelTwist + d * 0.3;

      // Sway: the whole ring shifts
      const swayX = tunnelSway > 0 ? Math.sin(t * speed * 0.7 + d * 0.5) * tunnelSway : 0;
      const swayY = tunnelSway > 0 ? Math.cos(t * speed * 0.5 + d * 0.8) * tunnelSway * 0.6 : 0;

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + twist;
        const x = cx + swayX + ringR * Math.cos(angle);
        const y = cy + swayY + ringR * Math.sin(angle);
        if (x < -50 || x > cw + 50 || y < -50 || y > ch + 50) { idx++; continue; }

        const alpha = Math.max(0.05, (1 - d / (tunnelDepth + 1)) * opacity);
        const sz = Math.max(6, fontSize * scale * 0.4);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.PI / 2);
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, tunnelDepth, tunnelZoom, tunnelTwist, tunnelSway, tunnelPerspective, lineWeight, opacity, getChar, stageCenterX, stageCenterY]);

  const renderSwarm = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, _t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    const fontStr = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.font = fontStr;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const particles = particlesRef.current;
    if (!particles.length) { ctx.restore(); return; }

    // Update if playing
    if (isPlaying) {
      const cx = cw / 2; const cy = ch / 2;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        // Cohesion: move toward center
        p.vx += (cx - p.x) * swarmCohesion * 0.0001 * speed;
        p.vy += (cy - p.y) * swarmCohesion * 0.0001 * speed;

        // Separation: avoid nearby particles
        for (let j = 0; j < particles.length; j++) {
          if (i === j) continue;
          const dx = p.x - particles[j].x;
          const dy = p.y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < swarmSeparation && dist > 0) {
            p.vx += (dx / dist) * 0.3 * speed;
            p.vy += (dy / dist) * 0.3 * speed;
          }
        }

        // Alignment: match average velocity
        let avgVx = 0; let avgVy = 0; let neighbors = 0;
        for (let j = 0; j < particles.length; j++) {
          if (i === j) continue;
          const dx = p.x - particles[j].x;
          const dy = p.y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 100) {
            avgVx += particles[j].vx;
            avgVy += particles[j].vy;
            neighbors++;
          }
        }
        if (neighbors > 0) {
          p.vx += (avgVx / neighbors - p.vx) * swarmAlignment * speed;
          p.vy += (avgVy / neighbors - p.vy) * swarmAlignment * speed;
        }

        if (swarmNoise > 0) {
          const to = _t * 0.002;
          const nx = noise2D(p.x * 0.005 + to, p.y * 0.005) * 2 - 1;
          const ny = noise2D(p.x * 0.005 + 100 + to * 0.8, p.y * 0.005 + 50) * 2 - 1;
          p.vx += nx * swarmNoise * speed;
          p.vy += ny * swarmNoise * speed;
        }

        // Speed limit
        const spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (spd > swarmMaxSpeed) { p.vx = (p.vx / spd) * swarmMaxSpeed; p.vy = (p.vy / spd) * swarmMaxSpeed; }

        p.x += p.vx; p.y += p.vy;

        // Wrap edges
        if (p.x < 0) p.x = cw; if (p.x > cw) p.x = 0;
        if (p.y < 0) p.y = ch; if (p.y > ch) p.y = 0;
      }
    }

    // Render
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const angle = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.globalAlpha = opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(p.char, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [fontSize, speed, swarmCohesion, swarmSeparation, swarmAlignment, swarmMaxSpeed, swarmNoise, lineWeight, opacity, isPlaying]);

  const renderGravity = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const wellCount = Math.max(1, gravWells);
    const wells: {x: number; y: number}[] = [];
    for (let wi = 0; wi < wellCount; wi++) {
      const a = (wi / wellCount) * Math.PI * 2 + t * speed * 0.15;
      wells.push({
        x: cw * stageCenterX + Math.cos(a) * cw * 0.15,
        y: ch * stageCenterY + Math.sin(a) * ch * 0.15,
      });
    }
    const count = density;
    for (let i = 0; i < count; i++) {
      const seed = i * 137.508;
      const baseAngle = seed % (Math.PI * 2);
      const baseDist = (0.15 + ((seed * 0.618) % 0.85)) * Math.min(cw, ch) * 0.4;
      let px = cw * stageCenterX + Math.cos(baseAngle + t * speed * 0.1) * baseDist;
      let py = ch * stageCenterY + Math.sin(baseAngle + t * speed * 0.1) * baseDist;
      // Apply gravity from wells
      for (const well of wells) {
        const dx = well.x - px;
        const dy = well.y - py;
        const dist = Math.max(20, Math.sqrt(dx * dx + dy * dy));
        const force = gravPull * 800 / (dist * dist) * Math.min(dist, 60);
        const angle = Math.atan2(dy, dx);
        const orbAngle = angle + Math.PI / 2 * gravSpin;
        px += Math.cos(orbAngle) * force * (1 - gravDamp * 0.5);
        py += Math.sin(orbAngle) * force * (1 - gravDamp * 0.5);
      }
      const trail = gravTrail;
      const alpha = 0.3 + trail * 0.5 + Math.sin(t * speed + i * 0.3) * 0.15;
      ctx.globalAlpha = Math.min(1, alpha) * opacity;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(py - ch * stageCenterY, px - cw * stageCenterX));
      ctx.fillText(getChar(i), 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }, [fontSize, speed, density, lineWeight, opacity, gravWells, gravPull, gravSpin, gravDamp, gravTrail, getChar, stageCenterX, stageCenterY]);

  const renderVortex = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const maxR = vortexRadius;
    let idx = 0;
    const textStr = getUnits();

    for (let layer = 0; layer < vortexLayers; layer++) {
      const layerFrac = layer / vortexLayers;
      const r = maxR * (1 - layerFrac * vortexInward);
      const count = Math.max(6, Math.floor(12 + layer * 4));
      const layerSpeed = (1 + layer * 0.3) * vortexRotSpeed;
      const turbOffset = vortexTurbulence > 0 ? noise2D(layer * 0.3 + t * 0.1, t * 0.05) * vortexTurbulence * 40 : 0;

      for (let i = 0; i < count; i++) {
        const phase = (i / count) * Math.PI * 2 + layer * 0.5;
        const angle = phase + t * speed * layerSpeed * vortexStrength + Math.sin(phase * 2 + t * vortexPhase) * vortexPhase * 0.2;
        const coreClamp = Math.max(maxR * vortexCore * 0.12, r * (0.15 + vortexCore * 0.55));
        const turbR = Math.max(coreClamp, r + turbOffset * (1 - layerFrac));
        const x = cx + turbR * Math.cos(angle);
        const y = cy + turbR * Math.sin(angle);

        const phaseAlpha = 0.75 + 0.25 * Math.sin(angle * 1.6 + t * speed);
        const depthAlpha = Math.max(0.1, (1 - layerFrac * 0.7) * phaseAlpha);
        const sz = Math.max(6, fontSize * (1 - layerFrac * 0.5) * (0.9 + 0.25 * vortexPhase));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.PI / 2);
        ctx.globalAlpha = opacity * depthAlpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(textStr[idx % textStr.length], 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, vortexStrength, vortexRadius, vortexRotSpeed, vortexLayers, vortexInward, vortexTurbulence, vortexCore, vortexPhase, stageCenterX, stageCenterY, getUnits]);

  const rainDropsRef = useRef<{ x: number; y: number; speed: number; size: number; char: string }[]>([]);

  // Initialize rain drops
  useEffect(() => {
    if (fieldType !== 'rain') return;
    const rng = seededRandom(77);
    const textStr = getUnits();
    rainDropsRef.current = Array.from({ length: rainDropCount }, () => ({
      x: rng() * 1200,
      y: rng() * -800,
      speed: 0.5 + rng() * rainFallSpeed,
      size: 1 - rng() * rainSizeVar,
      char: textStr[Math.floor(rng() * textStr.length)]
    }));
  }, [fieldType, rainDropCount, rainFallSpeed, rainSizeVar, getUnits]);

  const renderRain = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const drops = rainDropsRef.current;
    if (!drops.length) { ctx.restore(); return; }

    // Seeded random for deterministic repositioning
    let seed = 12345;
    const srand = () => { seed = (seed * 16807 + 0) % 2147483647; return seed / 2147483647; };

    if (isPlaying) {
      for (const d of drops) {
        d.y += d.speed * speed * 4;
        d.x += rainWind * d.speed * speed * 2;
        if (d.y > ch + 30) {
          d.y = -30 - srand() * 200;
          d.x = srand() * (cw + 200) - 100;
        }
        if (d.x > cw + 100) d.x = -50;
        if (d.x < -100) d.x = cw + 50;
      }
    }

    for (const d of drops) {
      const sz = Math.max(8, fontSize * d.size);
      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;

      // Rain streak behind character
      if (rainStreaks > 0 && d.speed > 1) {
        const streakLen = d.speed * rainStreaks * 15;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - rainWind * streakLen * 0.3, d.y - streakLen);
        ctx.strokeStyle = colorWithAlpha(textColorRef.current, 0.15 * opacity);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(Math.atan2(rainWind * 0.3, 1));
      ctx.globalAlpha = opacity * (0.4 + d.size * 0.6);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(d.char, 0, 0);
      ctx.restore();

      // Splash at bottom
      if (rainSplash > 0 && d.y > ch - 40) {
        const splashAlpha = (1 - (ch - d.y) / 40) * rainSplash * opacity * 0.4;
        ctx.save();
        ctx.translate(d.x, ch - 10);
        ctx.scale(1 + (ch - d.y) / 40 * 0.5, 0.3);
        ctx.globalAlpha = splashAlpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 0.5);
        ctx.fillText(d.char, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, lineWeight, opacity, rainWind, rainSplash, rainStreaks, isPlaying]);

  const renderDNA = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX;
    const textStr = getUnits();
    const vertStep = ch / (dnaBasePairs + 1);
    const gap = Math.PI * dnaStrandGap;

    for (let i = 0; i < dnaBasePairs; i++) {
      const y = vertStep * (i + 1) + Math.sin(t * speed * dnaVertSpeed * 0.3) * 15;
      const angle = i * dnaTwistRate * Math.PI + t * speed * dnaVertSpeed;

      // Two strands
      const x1 = cx + Math.cos(angle) * dnaRadius;
      const x2 = cx + Math.cos(angle + gap) * dnaRadius;
      const z1 = Math.sin(angle);
      const z2 = Math.sin(angle + gap);

      // Bridge line between strands
      if (dnaBridge > 0) {
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.strokeStyle = colorWithAlpha(textColorRef.current, dnaBridge * 0.2 * opacity);
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Strand 1 character
      const sz1 = Math.max(8, fontSize * (0.6 + (z1 + 1) * 0.2));
      ctx.font = `${lineWeight} ${sz1}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x1, y);
      ctx.globalAlpha = opacity * (0.3 + (z1 + 1) * 0.35);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(textStr[i % textStr.length], 0, 0);
      ctx.restore();

      // Strand 2 character
      const sz2 = Math.max(8, fontSize * (0.6 + (z2 + 1) * 0.2));
      ctx.font = `${lineWeight} ${sz2}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x2, y);
      ctx.globalAlpha = opacity * (0.3 + (z2 + 1) * 0.35);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(textStr[(i + 3) % textStr.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, dnaRadius, dnaTwistRate, dnaStrandGap, dnaBasePairs, dnaVertSpeed, dnaBridge, stageCenterX, getUnits]);

  const starPositionsRef = useRef<{ x: number; y: number; char: string; baseAlpha: number }[]>([]);

  useEffect(() => {
    if (fieldType !== 'constellation') return;
    const rng = seededRandom(99);
    const textStr = getUnits();
    const cx = stageCenterX * 1000; const cy = stageCenterY * 800;
    starPositionsRef.current = Array.from({ length: starCount }, () => {
      let x = rng() * 1000;
      let y = rng() * 800;
      if (starCluster > 0) {
        x = x + (cx - x) * starCluster * rng();
        y = y + (cy - y) * starCluster * rng();
      }
      return {
        x, y,
        char: textStr[Math.floor(rng() * textStr.length)],
        baseAlpha: 0.3 + rng() * 0.7
      };
    });
  }, [fieldType, starCount, starCluster, getUnits, stageCenterX, stageCenterY]);

  const renderConstellation = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const stars = starPositionsRef.current;
    if (!stars.length) { ctx.restore(); return; }

    const scaleX = cw / 1000;
    const scaleY = ch / 800;

    // Calculate current positions with drift
    const positions = stars.map((s, i) => ({
      x: s.x * scaleX + Math.sin(t * speed * 0.3 + i * 1.7) * starDrift,
      y: s.y * scaleY + Math.cos(t * speed * 0.25 + i * 2.3) * starDrift,
      char: s.char,
      baseAlpha: s.baseAlpha
    }));

    // Draw connection lines
    if (starLineOpacity > 0) {
      const connDist = starConnectDist * Math.min(scaleX, scaleY);
      for (let i = 0; i < positions.length; i++) {
        for (let j = i + 1; j < positions.length; j++) {
          const dx = positions[i].x - positions[j].x;
          const dy = positions[i].y - positions[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < connDist) {
            const lineAlpha = (1 - dist / connDist) * starLineOpacity * opacity;
            ctx.beginPath();
            ctx.moveTo(positions[i].x, positions[i].y);
            ctx.lineTo(positions[j].x, positions[j].y);
            ctx.strokeStyle = colorWithAlpha(textColorRef.current, lineAlpha);
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
    }

    // Draw stars (characters)
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const twinkle = starTwinkle > 0
        ? 0.5 + 0.5 * Math.sin(t * speed * 3 + i * 2.7 + Math.sin(i * 0.3) * 5)
        : 1;
      const alpha = p.baseAlpha * opacity * (1 - starTwinkle + starTwinkle * twinkle);

      ctx.font = `${lineWeight} ${fontSize}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);

      // Glow for bright stars
      if (alpha > 0.6) {
        ctx.shadowColor = textColorRef.current;
        ctx.shadowBlur = 8 * alpha;
      }
      ctx.fillText(p.char, 0, 0);
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.restore();
  }, [text, fontSize, speed, lineWeight, opacity, starConnectDist, starTwinkle, starDrift, starLineOpacity]);

  const renderPulse = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const textStr = getUnits();
    let idx = 0;

    for (let ring = 0; ring < pulseRingCount; ring++) {
      const phase = (t * speed * pulseRingSpeed + ring * 0.5) % (pulseRingCount * 0.8);
      const r = phase * pulseRingGap;
      const maxR = Math.max(cw, ch) * 0.6;
      if (r > maxR || r < 5) continue;

      const fadeAlpha = Math.max(0, 1 - Math.pow(r / maxR, pulseFadeRate));
      const count = Math.max(6, Math.floor(pulseRingWidth + ring * 3));
      const rotOff = t * speed * pulseRotation * (ring % 2 === 0 ? 1 : -1);

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + rotOff + ring * 0.2;
        const ripple = 1 + Math.sin(angle * 3 + t * speed * 3 + ring) * pulseRipple * 0.25;
        const jr = pulseJitter > 0 ? (noise2D(i * 0.17 + ring * 0.29, t * 0.4) * 2 - 1) * pulseJitter * 18 : 0;
        const rr = r * ripple + jr;
        const x = cx + rr * Math.cos(angle);
        const y = cy + rr * Math.sin(angle);

        if (x < -30 || x > cw + 30 || y < -30 || y > ch + 30) { idx++; continue; }

        const sz = Math.max(6, fontSize * (0.35 + fadeAlpha * 0.65) * ripple);
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.PI / 2);
        ctx.globalAlpha = fadeAlpha * opacity;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);

        if (fadeAlpha > 0.7) {
          ctx.shadowColor = textColorRef.current;
          ctx.shadowBlur = 6 * fadeAlpha;
        }
        ctx.fillText(textStr[idx % textStr.length], 0, 0);
        ctx.shadowBlur = 0;
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [fontSize, speed, lineWeight, opacity, pulseRingCount, pulseRingSpeed, pulseRingGap, pulseRingWidth, pulseFadeRate, pulseRotation, pulseRipple, pulseJitter, stageCenterX, stageCenterY, getUnits]);

  const renderMesh = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cols = budgetCount(Math.max(4, Math.min(34, Math.round(6 + density * 0.35))), budget, 4, 34);
    const rows = budgetCount(Math.max(4, Math.min(24, Math.round(5 + density * 0.22))), budget, 4, 24);
    const margin = Math.min(cw, ch) * 0.09;
    const cellW = (cw - margin * 2) / (cols - 1);
    const cellH = (ch - margin * 2) / (rows - 1);
    const pts: { x: number; y: number; idx: number }[] = [];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const rowF = rows <= 1 ? 0 : r / (rows - 1);
        const colF = cols <= 1 ? 0 : c / (cols - 1);
        const gx = margin + c * cellW;
        const gy = margin + r * cellH;
        const phase = t * speed * 0.9 + c * 0.31 + r * 0.27;
        const nx = (noise2D(c * 0.17 + t * 0.2, r * 0.17) * 2 - 1) * noiseAmt * 0.18;
        const ny = (noise2D(c * 0.17 + 40 + t * 0.22, r * 0.17 + 70) * 2 - 1) * noiseAmt * 0.18;
        const centerBias = 1 - Math.abs(colF - 0.5) * 2;
        const archLift = Math.sin(rowF * Math.PI) * spread * (0.05 + centerBias * 0.08);
        const pinchX = -(colF - 0.5) * centerBias * spread * 0.28;
        const x = gx + Math.sin(phase) * spread * 0.2 + pinchX + nx;
        const y = gy + Math.cos(phase * 1.13) * spread * 0.16 + archLift + ny;
        pts.push({ x, y, idx });
        idx++;
      }
    }
    ctx.lineWidth = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = pts[r * cols + c];
        if (c < cols - 1) {
          const n = pts[r * cols + c + 1];
          ctx.strokeStyle = colorWithAlpha(textColorRef.current, 0.12 * opacity);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(n.x, n.y); ctx.stroke();
        }
        if (r < rows - 1) {
          const n = pts[(r + 1) * cols + c];
          ctx.strokeStyle = colorWithAlpha(textColorRef.current, 0.1 * opacity);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(n.x, n.y); ctx.stroke();
        }
        if (c < cols - 1 && r < rows - 1 && (r + c) % 2 === 0) {
          const d = pts[(r + 1) * cols + c + 1];
          ctx.strokeStyle = colorWithAlpha(textColorRef.current, 0.06 * opacity);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(d.x, d.y); ctx.stroke();
        }
      }
    }
    for (const p of pts) {
      const tw = 0.65 + 0.35 * Math.sin(t * speed * 2.1 + p.idx * 0.09);
      ctx.font = `${lineWeight} ${Math.max(8, fontSize * (0.45 + tw * 0.55))}px ${fontNameRef.current}`;
      ctx.globalAlpha = opacity * (0.35 + tw * 0.6);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(getChar(p.idx), p.x, p.y);
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity, getChar]);

  const renderFlare = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const rays = budgetCount(Math.max(8, Math.min(60, Math.round(8 + density * 0.9))), budget, 8, 60);
    const maxR = Math.min(cw, ch) * 0.48;
    const steps = budgetCount(Math.max(8, Math.min(30, Math.round(8 + spread * 0.08))), budget, 6, 30);
    let idx = 0;
    for (let r = 0; r < rays; r++) {
      const baseA = (r / rays) * Math.PI * 2 + t * speed * 0.45;
      for (let s = 0; s < steps; s++) {
        const sf = (s + 1) / steps;
        const flare = Math.sin(t * speed * 1.7 + r * 0.4 + s * 0.25) * spread * 0.08;
        const rad = sf * maxR + flare;
        const x = cx + Math.cos(baseA + sf * 0.4) * rad;
        const y = cy + Math.sin(baseA + sf * 0.4) * rad;
        const alpha = opacity * Math.max(0.06, (1 - sf) * 0.85);
        const sz = Math.max(7, fontSize * (0.3 + (1 - sf) * 0.95));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(baseA + Math.PI / 2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, lineWeight, opacity, getChar, stageCenterX, stageCenterY]);

  const renderOrbitals = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const cx = cw * stageCenterX; const cy = ch * stageCenterY;
    const orbits = budgetCount(Math.max(2, Math.min(12, Math.round(2 + density * 0.08))), budget, 2, 12);
    const nucleusSpread = Math.min(cw, ch) * (0.08 + spread * 0.00045);
    let idx = 0;
    for (let o = 0; o < orbits; o++) {
      const frac = (o + 1) / orbits;
      const family = o % 2 === 0 ? -1 : 1;
      const localCx = cx + family * nucleusSpread * (0.45 + frac * 0.4);
      const localCy = cy + Math.sin(t * speed * 0.35 + o * 0.9) * Math.min(cw, ch) * 0.035;
      const rx = Math.min(cw, ch) * (0.1 + frac * 0.24);
      const ry = rx * (0.42 + Math.sin(t * speed * 0.4 + o) * 0.16 + spread * 0.0015);
      const count = budgetCount(Math.max(6, Math.min(54, Math.round(8 + frac * density * 0.8))), budget, 6, 54);
      const tilt = Math.sin(t * speed * 0.35 + o * 0.9) * 0.45;
      ctx.save();
      ctx.translate(localCx, localCy);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.strokeStyle = colorWithAlpha(textColorRef.current, 0.06 * opacity);
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      for (let i = 0; i < count; i++) {
        const af = i / count;
        const a = af * Math.PI * 2 + t * speed * (o % 2 === 0 ? 0.8 : -0.55) + o * 0.27;
        const x = localCx + Math.cos(a) * rx * Math.cos(tilt) - Math.sin(a) * ry * Math.sin(tilt);
        const y = localCy + Math.sin(a) * ry;
        const depth = (Math.sin(a + tilt) + 1) * 0.5;
        const sz = Math.max(7, fontSize * (0.28 + depth * 0.95));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI / 2);
        ctx.globalAlpha = opacity * (0.15 + depth * 0.8);
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(getChar(idx), 0, 0);
        ctx.restore();
        idx++;
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, lineWeight, opacity, getChar]);

  const renderEchoes = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = getUnits();
    const fs = fontSize;
    const layout = getLinearUnitLayout(chars, fs * 0.92);
    const startX = cw * 0.5 - layout.totalWidth * 0.5;
    const layers = budgetCount(Math.max(3, Math.min(14, Math.round(3 + density * 0.12))), budget, 3, 14);
    for (let l = layers; l >= 0; l--) {
      const lf = l / Math.max(1, layers);
      const p = (Math.sin(t * speed * 1.4 - l * 0.35) + 1) * 0.5;
      const push = p * spread * 0.9 * (0.18 + lf);
      const she = (noiseAmt * 0.012 + lf * 0.05) * Math.sin(t * speed + l * 0.8);
      const alpha = opacity * (0.08 + (1 - lf) * 0.42);
      for (let i = 0; i < chars.length; i++) {
        const compactLen = Math.max(1, chars[i].trim().length);
        const x = startX + layout.centers[i] + (i - chars.length * 0.5) * she;
        const y = ch * 0.5 + Math.sin(i * 0.34 + t * speed * 1.7 + l * 0.4) * push * 0.15 + (compactLen - 1) * spread * 0.006;
        const sz = Math.max(8, fs * (0.45 + (1 - lf) * 0.55) * Math.max(0.74, 1 - compactLen * 0.035));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(she * 0.2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [fontSize, speed, density, spread, noiseAmt, lineWeight, opacity, getUnits]);

  const renderRunes = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = getUnits();
    const avgTokenLen = chars.reduce((sum, char) => sum + Math.max(1, char.trim().length), 0) / Math.max(1, chars.length);
    const densityScale = 1 / Math.min(2.2, 0.88 + avgTokenLen * 0.18);
    const cols = budgetCount(Math.max(4, Math.min(24, Math.round((6 + density * 0.34) * densityScale))), budget, 4, 24);
    const colW = cw / cols;
    const rowStep = Math.max(14, fontSize * (0.92 + spread * 0.0016) * Math.min(1.9, 1 + avgTokenLen * 0.12));
    const rows = Math.ceil(ch / rowStep) + 3;
    for (let c = 0; c < cols; c++) {
      const phase = t * speed * (0.44 + (c % 5) * 0.06) + c * 0.62;
      const x = c * colW + colW * 0.5 + Math.sin(phase * 1.3) * spread * 0.08;
      const streamSize = Math.max(8, fontSize * (0.44 + (Math.sin(phase * 2.1) * 0.5 + 0.5) * 0.36) * Math.max(0.72, 1 - avgTokenLen * 0.03));
      for (let r = 0; r < rows; r++) {
        const flow = r * 0.22 + phase * 1.6;
        const run = (r * rowStep + phase * rowStep * 2.8) % (ch + rowStep * 2) - rowStep;
        const y = run + Math.sin(flow * 0.75) * spread * 0.014;
        const ci = Math.abs((c * 9 + r * 7 + Math.floor(phase * 10)) % chars.length);
        const glow = 0.5 + 0.5 * Math.sin(flow * 1.1);
        const depth = 1 - Math.min(1, Math.abs(y - ch * 0.5) / (ch * 0.65));
        const a = opacity * (0.12 + glow * 0.44) * (0.35 + depth * 0.65);
        const sz = streamSize * (0.84 + glow * 0.26);
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x + Math.sin(flow * 0.4) * noiseAmt * 0.06, y);
        ctx.rotate(Math.sin(flow * 0.55) * 0.045);
        ctx.globalAlpha = a;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[ci], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [fontSize, speed, density, spread, noiseAmt, lineWeight, opacity, getUnits]);

  const renderStrata = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = getUnits();
    const avgTokenLen = chars.reduce((sum, char) => sum + Math.max(1, char.trim().length), 0) / Math.max(1, chars.length);
    const bands = budgetCount(Math.max(4, Math.min(14, Math.round(4 + density * 0.12))), budget, 4, 14);
    const bandH = ch / bands;
    for (let b = 0; b < bands; b++) {
      const bf = bands <= 1 ? 0 : b / (bands - 1);
      const y = bandH * (b + 0.5);
      const drift = Math.sin(t * speed * (0.28 + bf * 0.54) + b * 0.46) * spread * (0.1 + bf * 0.28);
      const shear = Math.cos(t * speed * 0.48 + b * 0.37) * (noiseAmt * 0.009 + 0.03);
      const count = budgetCount(Math.max(10, Math.min(28, Math.round((14 + density * 0.24) / Math.min(2.1, 0.82 + avgTokenLen * 0.16)))), budget, 10, 28);
      for (let i = 0; i < count; i++) {
        const xf = i / Math.max(1, count - 1);
        const x = xf * cw + drift + (xf - 0.5) * shear * cw;
        const wave = Math.sin(xf * Math.PI * 3.2 + t * speed * 1.24 + b * 0.55) * bandH * 0.18;
        const ridge = Math.cos(xf * Math.PI * 1.6 + t * speed * 0.9 + b * 0.28);
        const terrace = Math.sign(ridge) * Math.pow(Math.abs(ridge), 0.82) * bandH * 0.14;
        const basin = (0.5 - Math.abs(xf - 0.5)) * spread * (0.025 + (1 - bf) * 0.035);
        const alpha = opacity * Math.max(0.08, 0.56 - Math.abs(bf - 0.5) * 0.58 + ridge * 0.08);
        const tokenLen = Math.max(1, chars[(i + b) % chars.length].trim().length);
        const sz = Math.max(8, fontSize * (0.48 + (1 - bf) * 0.4 + Math.abs(wave) / (bandH * 4.6)) * Math.max(0.74, 1 - tokenLen * 0.03));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y + wave + terrace - basin);
        ctx.rotate(shear * 0.22 + ridge * 0.02);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + b) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [fontSize, speed, density, spread, noiseAmt, lineWeight, opacity, getUnits]);

  const renderIsobar = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const bands = budgetCount(Math.max(4, Math.min(14, Math.round(4 + density * 0.14))), budget, 4, 14);
    const points = budgetCount(Math.max(20, Math.min(84, Math.round(24 + density * 0.46))), budget, 14, 84);
    const spanX = cw * 0.9;
    const startX = cw * 0.05;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let b = 0; b < bands; b++) {
      const bf = bands <= 1 ? 0 : b / (bands - 1);
      const baseY = ch * (0.14 + bf * 0.72);
      for (let p = 0; p < points; p++) {
        const xf = points <= 1 ? 0 : p / (points - 1);
        const x = startX + xf * spanX;
        const n = noise2D(xf * (4.2 + bf * 2.4) + t * speed * 0.22, bf * 5.4 + t * speed * 0.08);
        const ridge = Math.sin(xf * Math.PI * (6 + bf * 8) + t * speed * (1.2 + bf) + n * 3.2);
        const y = baseY + (n - 0.5) * spread * 0.5 + ridge * spread * 0.1;
        const n2 = noise2D((xf + 0.01) * (4.2 + bf * 2.4) + t * speed * 0.22, bf * 5.4 + t * speed * 0.08);
        const ridge2 = Math.sin((xf + 0.01) * Math.PI * (6 + bf * 8) + t * speed * (1.2 + bf) + n2 * 3.2);
        const y2 = baseY + (n2 - 0.5) * spread * 0.5 + ridge2 * spread * 0.1;
        const ang = Math.atan2(y2 - y, spanX * 0.01);
        const sz = Math.max(7, fontSize * (0.34 + (1 - bf) * 0.7));
        const alpha = Math.max(0.06, opacity * (0.1 + (1 - bf) * 0.56));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y + Math.sin(p * 0.3 + b * 0.7 + t * speed) * noiseAmt * 0.06);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(p + b) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderPetri = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const cells = budgetCount(Math.max(2, Math.min(18, Math.round(2 + density * 0.16))), budget, 2, 18);
    const rnd = (s: number) => {
      const v = Math.sin(s * 12.9898 + 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let c = 0; c < cells; c++) {
      const seed = c * 17.31 + 4.7;
      const orbit = t * speed * (0.18 + (c % 5) * 0.07);
      const cx = cw * (0.14 + rnd(seed) * 0.72) + Math.sin(orbit + c) * spread * 0.2;
      const cy = ch * (0.2 + rnd(seed * 1.7) * 0.6) + Math.cos(orbit * 1.2 + c * 0.8) * spread * 0.14;
      const rings = 2 + (c % 3);
      for (let r = 0; r < rings; r++) {
        const rf = (r + 1) / (rings + 1);
        const radius = Math.max(14, spread * (0.18 + rf * 0.5) + Math.sin(orbit * 2 + r) * spread * 0.1);
        const count = budgetCount(Math.max(8, Math.round(10 + rf * 18 + density * 0.15)), budget, 8, 40);
        for (let i = 0; i < count; i++) {
          const af = i / count;
          const ang = af * Math.PI * 2 + orbit * (1 + rf * 0.8) + r * 0.6;
          const wobble = (noise2D(c * 0.8 + i * 0.13 + t * 0.3, r * 0.7 + t * 0.22) - 0.5) * noiseAmt * 0.32;
          const x = cx + Math.cos(ang) * (radius + wobble);
          const y = cy + Math.sin(ang) * (radius * 0.78 + wobble * 0.8);
          const sz = Math.max(7, fontSize * (0.3 + rf * 0.75));
          const alpha = Math.max(0.05, opacity * (0.08 + (1 - rf * 0.4) * 0.66));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(ang + Math.PI * 0.5);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(i + c + r) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderMoire = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const cols = budgetCount(Math.max(10, Math.min(52, Math.round(12 + density * 0.48))), budget, 8, 52);
    const rows = budgetCount(Math.max(6, Math.min(28, Math.round(8 + density * 0.24))), budget, 5, 28);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let layer = 0; layer < 2; layer++) {
      const dir = layer === 0 ? 1 : -1;
      const ang = dir * (t * speed * (0.12 + spread * 0.0012)) + layer * 0.32;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const scale = layer === 0 ? 1 : 1.02 + noiseAmt * 0.0025;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const xNorm = ((c / Math.max(1, cols - 1)) - 0.5) * cw * 0.9 * scale;
          const yNorm = ((r / Math.max(1, rows - 1)) - 0.5) * ch * 0.76 * scale;
          const beat = Math.sin((xNorm * 0.012 + yNorm * 0.017) * (1 + layer * 0.14) + t * speed * (1.4 + layer * 0.3));
          if (Math.abs(beat) < 0.48) continue;
          const x = cw * 0.5 + xNorm * cosA - yNorm * sinA;
          const y = ch * 0.5 + xNorm * sinA + yNorm * cosA;
          const sz = Math.max(6, fontSize * (0.22 + (Math.abs(beat) - 0.48) * 1.5));
          const alpha = Math.max(0.04, opacity * (0.06 + (Math.abs(beat) - 0.48) * 1.1) * (layer === 0 ? 1 : 0.78));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(ang + beat * 0.08);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(c + r + layer) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderDunes = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const layers = budgetCount(Math.max(4, Math.min(12, Math.round(5 + density * 0.12))), budget, 3, 12);
    const samples = budgetCount(Math.max(18, Math.min(84, Math.round(24 + density * 0.42))), budget, 14, 84);
    const spanX = cw * 0.92;
    const startX = cw * 0.04;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let l = 0; l < layers; l++) {
      const lf = layers <= 1 ? 0 : l / (layers - 1);
      const horizon = ch * (0.2 + lf * 0.72);
      for (let i = 0; i < samples; i++) {
        const xf = samples <= 1 ? 0 : i / (samples - 1);
        const x = startX + xf * spanX;
        const dune = Math.sin(xf * (8 + lf * 14) + t * speed * (0.6 + lf * 1.1) + l * 0.8) * spread * (0.06 + lf * 0.11);
        const ripple = Math.sin(xf * (38 + noiseAmt * 0.3) + t * speed * 2.2 + l * 1.7) * noiseAmt * 0.02;
        const y = horizon + dune + ripple;
        const n = noise2D(xf * 5.5 + t * speed * 0.1, lf * 4.2);
        const sz = Math.max(7, fontSize * (0.24 + (1 - lf) * 0.82 + (n - 0.5) * 0.1));
        const alpha = Math.max(0.05, opacity * (0.08 + (1 - lf) * 0.68));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(xf * 12 + t * speed + l) * 0.05);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + l) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderHalo = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const rnd = (s: number) => {
      const v = Math.sin(s * 19.17 + 47.23) * 43758.5453;
      return v - Math.floor(v);
    };
    const nuclei = Math.max(1, Math.min(5, Math.round(1 + density * 0.06)));
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let n = 0; n < nuclei; n++) {
      const seed = n * 13.1 + 9.7;
      const nx = cw * (0.22 + rnd(seed) * 0.56) + Math.sin(t * speed * (0.4 + n * 0.16) + n) * spread * 0.16;
      const ny = ch * (0.24 + rnd(seed * 1.3) * 0.52) + Math.cos(t * speed * (0.46 + n * 0.12) + n * 0.7) * spread * 0.14;
      const rings = Math.max(2, Math.min(10, 2 + Math.round(density * 0.1)));
      for (let r = 0; r < rings; r++) {
        const rf = (r + 1) / rings;
        const pulse = Math.sin(t * speed * (1.4 + rf * 1.7) + n * 0.8 + r * 0.4) * 0.5 + 0.5;
        const radius = Math.max(10, spread * (0.14 + rf * 0.5) + pulse * spread * 0.1);
        const count = Math.max(8, Math.round(8 + rf * 22));
        for (let i = 0; i < count; i++) {
          const af = i / count;
          const a = af * Math.PI * 2 + t * speed * (0.2 + rf * 0.7) + r * 0.35;
          const x = nx + Math.cos(a) * radius;
          const y = ny + Math.sin(a) * radius * (0.72 + rf * 0.2);
          const sz = Math.max(7, fontSize * (0.22 + rf * 0.82 + pulse * 0.2));
          const alpha = Math.max(0.04, opacity * (0.06 + (1 - rf * 0.45) * 0.66));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + Math.PI * 0.5);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(i + r + n) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderBraid = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const strands = 3;
    const segments = Math.max(44, Math.min(240, Math.round(52 + density * 1.2)));
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let s = 0; s < segments; s++) {
      const yf = segments <= 1 ? 0 : s / (segments - 1);
      const y = ch * 0.08 + yf * ch * 0.84;
      const waveBase = y * (0.012 + spread * 0.00005) + t * speed * 1.2;
      for (let k = 0; k < strands; k++) {
        const phase = waveBase + k * (Math.PI * 2 / strands);
        const x = cw * 0.5
          + Math.sin(phase) * spread * 0.46
          + Math.sin(y * 0.02 + phase * 0.7) * noiseAmt * 0.2;
        const depth = 0.5 + 0.5 * Math.cos(phase + k * 0.5);
        const sz = Math.max(7, fontSize * (0.28 + depth * 0.86));
        const alpha = Math.max(0.05, opacity * (0.1 + depth * 0.62));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(phase) * 0.14);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(s + k) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderLanterns = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const count = budgetCount(Math.max(16, Math.min(96, Math.round(20 + density * 0.55))), budget, 12, 96);
    const rnd = (s: number) => {
      const v = Math.sin(s * 91.17 + 17.23) * 43758.5453;
      return v - Math.floor(v);
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const seed = i * 0.371 + 2.1;
      const lane = rnd(seed * 2.17);
      const cycle = 5.6 + rnd(seed * 4.8) * 2.4;
      const local = (t * speed * (0.8 + rnd(seed * 3.3) * 0.65) + rnd(seed * 5.1) * cycle) % cycle;
      const rise = local / cycle;
      const sway = Math.sin(local * 1.9 + seed) * 0.12;
      const x = lane * cw
        + Math.sin(local * 1.1 + seed * 0.7) * spread * 0.12
        + (rnd(seed * 7) - 0.5) * noiseAmt * 0.25;
      const y = ch * 1.08 - rise * ch * 1.24 + Math.cos(local * 1.4 + seed) * spread * 0.035;
      const lift = 1 - rise;
      const glow = (Math.sin((1 - rise) * Math.PI) ** 2) * (0.65 + rnd(seed * 1.9) * 0.35);
      const radius = fontSize * (0.28 + lift * 0.66) + spread * 0.025;
      const alpha = Math.max(0.05, opacity * (0.1 + glow * 0.72));
      const sz = Math.max(7, fontSize * (0.32 + glow * 0.8));

      ctx.save();
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha * 0.18;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 0.82, radius * 1.1, sway * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha * 0.34;
      ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.lineWidth = Math.max(0.8, radius * 0.06);
      ctx.beginPath();
      ctx.moveTo(x, y + radius * 0.95);
      ctx.lineTo(x + Math.sin(local + seed) * radius * 0.12, y + radius * 1.65);
      ctx.stroke();
      ctx.restore();

      ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sway);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.fillText(chars[i % chars.length], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderDelta = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const roots = budgetCount(Math.max(2, Math.min(10, Math.round(2 + density * 0.08))), budget, 2, 10);
    const steps = budgetCount(Math.max(20, Math.min(120, Math.round(24 + density * 0.7))), budget, 14, 120);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let r = 0; r < roots; r++) {
      const baseX = cw * (0.12 + (r / Math.max(1, roots - 1)) * 0.76);
      const rootSpread = (r / Math.max(1, roots - 1) - 0.5);
      let x = baseX;
      let y = ch * 0.08;
      let vx = Math.sin(t * speed * 0.7 + r) * 0.6;
      for (let s = 0; s < steps; s++) {
        const sf = s / Math.max(1, steps - 1);
        const flow = noise2D(r * 0.8 + sf * 5 + t * speed * 0.1, sf * 8 + t * speed * 0.2) - 0.5;
        vx += flow * 0.6;
        vx *= 0.94;
        const fan = rootSpread * Math.pow(sf, 1.35) * cw * (0.1 + spread * 0.0015);
        x += vx * (1.1 + spread * 0.007) + fan * 0.04;
        y += ch / steps;
        const branch = Math.sin(sf * (14 + r * 1.2) + r + t * speed * 0.8) * spread * (0.012 + sf * 0.03);
        const bx = x + branch;
        const by = y;
        const sz = Math.max(7, fontSize * (0.24 + (1 - sf) * 0.7));
        const alpha = Math.max(0.05, opacity * (0.08 + (1 - sf) * 0.7));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(Math.max(0, Math.min(cw, bx)), by);
        ctx.rotate(vx * 0.15);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(s + r) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, lineWeight, opacity]);

  const renderReef = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const colonies = budgetCount(Math.max(4, Math.min(24, Math.round(5 + density * 0.18))), budget, 4, 24);
    const rnd = (s: number) => {
      const v = Math.sin(s * 71.13 + 19.47) * 43758.5453;
      return v - Math.floor(v);
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let c = 0; c < colonies; c++) {
      const seed = c * 17.91 + 3.1;
      const cx = cw * (0.1 + rnd(seed) * 0.8);
      const cy = ch * (0.24 + rnd(seed * 1.7) * 0.66);
      const rings = 2 + (c % 4);
      for (let r = 0; r < rings; r++) {
        const rf = (r + 1) / (rings + 1);
        const count = Math.max(8, Math.round(10 + rf * 18));
        const radius = spread * (0.14 + rf * 0.5) + Math.sin(t * speed * (0.7 + rf) + c) * spread * 0.07;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + t * speed * (0.3 + rf * 0.5) + c * 0.2;
          const n = noise2D(c * 0.9 + i * 0.2 + t * speed * 0.14, rf * 4.2) - 0.5;
          const x = cx + Math.cos(a) * (radius + n * noiseAmt * 0.28);
          const y = cy + Math.sin(a) * (radius * 0.74 + n * noiseAmt * 0.2);
          const glow = 0.5 + 0.5 * Math.sin(a * 2.4 + t * speed * 1.6);
          const sz = Math.max(7, fontSize * (0.24 + rf * 0.65 + glow * 0.2));
          const alpha = Math.max(0.04, opacity * (0.06 + glow * 0.66));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + Math.PI * 0.5);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(i + c + r) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderSonar = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const bursts = budgetCount(Math.max(4, Math.min(9, Math.round(4 + density * 0.05))), budget, 3, 9);
    const particles = budgetCount(Math.max(16, Math.min(40, Math.round(18 + density * 0.12))), budget, 10, 40);
    const maxRadius = Math.min(cw, ch) * (0.16 + spread * 0.0014);
    const rnd = (s: number) => {
      const v = Math.sin(s * 63.17 + 29.71) * 43758.5453;
      return v - Math.floor(v);
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let b = 0; b < bursts; b++) {
      const seed = b * 2.13 + 1.7;
      const cycle = 2.4 + rnd(seed * 2.7) * 1.1;
      const phase = ((t * speed * (0.48 + rnd(seed * 3.3) * 0.28) + rnd(seed * 5.1) * cycle) % cycle) / cycle;
      const eased = 1 - Math.pow(1 - phase, 3);
      const fade = Math.pow(Math.sin(Math.PI * phase), 1.65);
      const flash = Math.exp(-Math.pow((phase - 0.16) / 0.1, 2));

      const cx = cw * stageCenterX + (rnd(seed * 1.7) - 0.5) * spread * 0.6 + Math.sin(t * speed * 0.45 + seed) * spread * 0.08;
      const cy = ch * stageCenterY + (rnd(seed * 2.1) - 0.5) * spread * 0.52 + Math.cos(t * speed * 0.36 + seed * 0.7) * spread * 0.06;

      ctx.save();
      ctx.globalAlpha = opacity * (0.05 + flash * 0.36);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(10, spread * 0.04 + flash * 18), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (let p = 0; p < particles; p++) {
        const pf = p / particles;
        const a = pf * Math.PI * 2 + seed;
        const burstJitter = Math.sin((p + 1) * 0.67 + t * speed * 1.8 + seed) * noiseAmt * 0.025;
        const radius = maxRadius * eased * (0.45 + rnd(seed * 7 + p) * 0.62);
        const x = cx + Math.cos(a) * (radius + burstJitter);
        const y = cy + Math.sin(a) * (radius + burstJitter);
        const twinkle = 0.5 + 0.5 * Math.sin(t * speed * 4 + p * 0.8 + seed);
        const alpha = Math.max(0.03, opacity * fade * (0.2 + twinkle * 0.62));
        const sz = Math.max(7, fontSize * (0.2 + (1 - phase) * 0.35 + twinkle * 0.18));

        if (p % 4 === 0) {
          ctx.save();
          ctx.globalAlpha = alpha * 0.4;
          ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.lineWidth = Math.max(0.6, sz * 0.08);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.restore();
        }

        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(p + b) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderFireworks = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const bursts = budgetCount(Math.max(3, Math.min(10, Math.round(3 + density * 0.06))), budget, 3, 10);
    const sparks = budgetCount(Math.max(14, Math.min(42, Math.round(14 + density * 0.22))), budget, 10, 42);
    const maxRadius = Math.min(cw, ch) * (0.14 + spread * 0.0016);
    const rnd = (s: number) => {
      const v = Math.sin(s * 74.17 + 31.9) * 43758.5453;
      return v - Math.floor(v);
    };
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let b = 0; b < bursts; b++) {
      const seed = b * 3.17 + 2.4;
      const cycle = 2.8 + rnd(seed * 2.2) * 1.5;
      const phase = ((t * speed * (0.48 + rnd(seed * 5.1) * 0.34) + rnd(seed * 7.3) * cycle) % cycle) / cycle;
      const launchPhase = Math.min(1, phase / 0.38);
      const explode = Math.max(0, (phase - 0.32) / 0.68);
      const explodeEase = 1 - Math.pow(1 - Math.min(1, explode), 2.6);
      const fade = Math.pow(Math.max(0, 1 - explode), 1.35);

      const tx = cw * (0.12 + rnd(seed * 1.7) * 0.76) + Math.sin(t * speed * 0.4 + seed) * spread * 0.08;
      const ty = ch * (0.14 + rnd(seed * 2.4) * 0.56);
      const launchX = tx + Math.sin(phase * 9 + seed) * spread * 0.035;
      const launchY = ch * 1.06 + (ty - ch * 1.06) * launchPhase;

      if (phase < 0.42) {
        ctx.save();
        ctx.globalAlpha = opacity * (0.1 + launchPhase * 0.28);
        ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.lineWidth = Math.max(0.8, fontSize * 0.045);
        ctx.beginPath();
        ctx.moveTo(launchX, ch * 1.02);
        ctx.lineTo(launchX, launchY + fontSize * 0.6);
        ctx.stroke();
        ctx.restore();
      }

      const flash = Math.exp(-Math.pow((phase - 0.4) / 0.09, 2));
      ctx.save();
      ctx.globalAlpha = opacity * (0.04 + flash * 0.38);
      ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(8, fontSize * 0.2 + flash * 24), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (let s = 0; s < sparks; s++) {
        const sf = s / sparks;
        const a = sf * Math.PI * 2 + seed * 0.7;
        const jitter = Math.sin((s + 1) * 0.73 + t * speed * 2.1 + seed) * noiseAmt * 0.02;
        const radius = maxRadius * explodeEase * (0.34 + rnd(seed * 9.1 + s) * 0.72);
        const gravityDrop = explode * explode * ch * 0.06 * (0.2 + rnd(seed * 4.7 + s) * 0.9);
        const x = tx + Math.cos(a) * (radius + jitter);
        const y = ty + Math.sin(a) * (radius + jitter) - gravityDrop;
        const twinkle = 0.5 + 0.5 * Math.sin(t * speed * 5 + s * 0.9 + seed);
        const alpha = Math.max(0.02, opacity * fade * (0.18 + twinkle * 0.66));
        const sz = Math.max(7, fontSize * (0.18 + (1 - explode) * 0.3 + twinkle * 0.24));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(s + b) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderAurora = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const curtains = budgetCount(Math.max(3, Math.min(9, Math.round(3 + density * 0.08))), budget, 3, 9);
    const cols = budgetCount(Math.max(18, Math.min(66, Math.round(20 + density * 0.32))), budget, 12, 66);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let c = 0; c < curtains; c++) {
      const cf = curtains <= 1 ? 0 : c / (curtains - 1);
      const baseY = ch * (0.16 + cf * 0.54);
      const ampY = spread * (0.12 + cf * 0.2);
      const driftX = Math.sin(t * speed * (0.26 + cf * 0.4) + c * 0.8) * spread * 0.12;
      for (let i = 0; i < cols; i++) {
        const xf = cols <= 1 ? 0 : i / (cols - 1);
        const waveA = Math.sin(xf * Math.PI * (2.6 + cf * 1.8) + t * speed * (0.9 + cf * 1.2) + c * 0.55);
        const waveB = Math.cos(xf * Math.PI * (5.2 + noiseAmt * 0.02) + t * speed * 1.6 + c);
        const x = xf * cw + driftX + waveB * spread * 0.035;
        const y = baseY + waveA * ampY + waveB * ampY * 0.25;
        const depth = 0.5 + 0.5 * Math.sin(xf * Math.PI + t * speed * 0.7 + c * 0.4);
        const alpha = Math.max(0.03, opacity * (0.1 + depth * 0.62) * (0.9 - cf * 0.28));
        const sz = Math.max(7, fontSize * (0.22 + depth * 0.48 + (1 - cf) * 0.22));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(0.9 + depth * 0.2, 1.05 + depth * 0.35);
        ctx.rotate(Math.sin(xf * 6 + t * speed + c) * 0.04);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + c * 3) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderNova = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const rings = budgetCount(Math.max(4, Math.min(14, Math.round(4 + density * 0.12))), budget, 3, 14);
    const segments = budgetCount(Math.max(14, Math.min(52, Math.round(14 + density * 0.32))), budget, 10, 52);
    const cx = cw * 0.5 + Math.sin(t * speed * 0.42) * spread * 0.08;
    const cy = ch * 0.5 + Math.cos(t * speed * 0.37) * spread * 0.06;
    const maxR = Math.min(cw, ch) * (0.14 + spread * 0.0015);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let r = 0; r < rings; r++) {
      const rf = rings <= 1 ? 0 : r / (rings - 1);
      const phase = (t * speed * (0.44 + rf * 0.5) + rf * 0.9) % 1;
      const pulse = 1 - Math.pow(1 - phase, 2.4);
      const radius = maxR * (0.25 + rf * 0.78) * pulse;
      const fade = Math.pow(1 - phase, 1.3);
      for (let i = 0; i < segments; i++) {
        const af = i / segments;
        const a = af * Math.PI * 2 + t * speed * (0.25 + rf * 0.2);
        const shard = Math.sin(i * 0.9 + t * speed * 2.3 + r) * noiseAmt * 0.03;
        const x = cx + Math.cos(a) * (radius + shard);
        const y = cy + Math.sin(a) * (radius + shard);
        const glow = 0.5 + 0.5 * Math.sin(i * 0.7 + t * speed * 3 + r);
        const alpha = Math.max(0.02, opacity * fade * (0.14 + glow * 0.6));
        const sz = Math.max(7, fontSize * (0.2 + (1 - rf) * 0.25 + glow * 0.22));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + r) % chars.length], 0, 0);
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = opacity * fade * 0.18;
      ctx.strokeStyle = colorWithAlpha(textColorRef.current, 1);
      ctx.lineWidth = Math.max(0.8, fontSize * 0.04);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, noiseAmt, lineWeight, opacity]);

  const renderFrost = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const stems = budgetCount(Math.max(4, Math.min(20, Math.round(5 + density * 0.16))), budget, 4, 20);
    const depth = budgetCount(Math.max(3, Math.min(12, Math.round(3 + density * 0.08))), budget, 3, 12);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let s = 0; s < stems; s++) {
      const x0 = cw * (0.08 + (s / Math.max(1, stems - 1)) * 0.84);
      const y0 = ch * 0.88;
      for (let d = 0; d < depth; d++) {
        const df = d / Math.max(1, depth - 1);
        const len = ch * (0.12 + (1 - df) * 0.28);
        const branches = 3 + d;
        for (let b = 0; b < branches; b++) {
          const bf = branches <= 1 ? 0 : b / (branches - 1);
          const angle = -Math.PI * (0.2 + bf * 0.6) + Math.sin(t * speed + s + d) * 0.08;
          const x = x0 + Math.cos(angle) * len * (0.3 + df * 0.7);
          const y = y0 - Math.sin(-angle) * len * (0.2 + df * 0.85);
          const spark = Math.sin((s + b) * 0.6 + t * speed * 2.4) * 0.5 + 0.5;
          const sz = Math.max(7, fontSize * (0.2 + (1 - df) * 0.62 + spark * 0.2));
          const alpha = Math.max(0.05, opacity * (0.08 + spark * 0.68));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x + Math.sin(b + t * speed) * noiseAmt * 0.04, y);
          ctx.rotate(angle + Math.PI * 0.5);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(s + b + d) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, noiseAmt, lineWeight, opacity]);

  const renderQuilt = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const cols = budgetCount(Math.max(4, Math.min(18, Math.round(4 + density * 0.14))), budget, 4, 18);
    const rows = budgetCount(Math.max(4, Math.min(14, Math.round(4 + density * 0.1))), budget, 4, 14);
    const cellW = (cw * 0.88) / cols;
    const cellH = (ch * 0.78) / rows;
    const left = cw * 0.06;
    const top = ch * 0.11;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = left + c * cellW + cellW * 0.5;
        const y = top + r * cellH + cellH * 0.5;
        const wave = Math.sin((c * 0.8 + r * 0.6) + t * speed * (1.1 + noiseAmt * 0.005));
        const rot = wave * 0.18;
        const localCount = 3 + ((c + r) % 3);
        for (let i = 0; i < localCount; i++) {
          const ifac = i / Math.max(1, localCount - 1);
          const px = (ifac - 0.5) * cellW * (0.5 + Math.abs(wave) * 0.35);
          const py = Math.sin(ifac * Math.PI * 2 + wave) * cellH * 0.18;
          const sz = Math.max(7, fontSize * (0.22 + (1 - ifac * 0.5) * 0.55));
          const alpha = Math.max(0.04, opacity * (0.08 + (1 - ifac) * 0.58));
          ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
          ctx.save();
          ctx.translate(x + px, y + py);
          ctx.rotate(rot + i * 0.2);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
          ctx.fillText(chars[(c + r + i) % chars.length], 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, noiseAmt, lineWeight, opacity]);

  const renderCanopy = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const layers = budgetCount(Math.max(3, Math.min(12, Math.round(3 + density * 0.1))), budget, 3, 12);
    const leaves = budgetCount(Math.max(12, Math.min(90, Math.round(14 + density * 0.5))), budget, 10, 90);
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let l = 0; l < layers; l++) {
      const lf = l / Math.max(1, layers - 1);
      const y = ch * (0.1 + lf * 0.62);
      for (let i = 0; i < leaves; i++) {
        const af = i / leaves;
        const arch = Math.sin(af * Math.PI * 2 + t * speed * (0.5 + lf * 0.4) + l) * spread * (0.08 + lf * 0.12);
        const x = cw * (0.06 + af * 0.88) + arch;
        const drop = Math.cos(af * Math.PI * 2 + l * 0.7 + t * speed) * spread * 0.04;
        const yLeaf = y + drop;
        const sz = Math.max(7, fontSize * (0.22 + (1 - lf) * 0.62));
        const alpha = Math.max(0.04, opacity * (0.08 + (1 - lf) * 0.62));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, yLeaf);
        ctx.rotate(Math.sin(i * 0.3 + l + t * speed) * 0.2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(i + l) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, lineWeight, opacity]);

  const renderMagnetar = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const dpr = getPreviewDpr();
    const cw = w / dpr; const ch = h / dpr;
    const chars = getUnits();
    const cx = cw * stageCenterX;
    const cy = ch * stageCenterY;
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const lines = budgetCount(Math.max(10, Math.min(80, Math.round(12 + density * 0.5))), budget, 8, 80);
    const points = budgetCount(Math.max(10, Math.min(60, Math.round(12 + density * 0.35))), budget, 8, 60);
    const maxR = Math.min(cw, ch) * 0.46;
    ctx.save(); ctx.scale(dpr, dpr);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let l = 0; l < lines; l++) {
      const lf = l / lines;
      const baseA = lf * Math.PI * 2 + t * speed * (0.22 + Math.sin(noiseAmt * 0.03) * 0.16);
      for (let p = 0; p < points; p++) {
        const pf = p / Math.max(1, points - 1);
        const r = pf * maxR;
        const twist = Math.sin(pf * Math.PI * 6 + t * speed * (1.5 + lf * 0.8)) * (0.2 + spread * 0.003);
        const a = baseA + twist + (pf - 0.5) * 0.5;
        const jet = Math.cos(baseA * 2) * spread * 0.02;
        const x = cx + Math.cos(a) * (r + jet * r);
        const y = cy + Math.sin(a) * (r * (0.64 + Math.cos(baseA) * 0.2));
        const z = 1 - pf;
        const sz = Math.max(7, fontSize * (0.2 + z * 0.7));
        const alpha = Math.max(0.04, opacity * (0.06 + z * 0.78));
        ctx.font = `${lineWeight} ${sz}px ${fontNameRef.current}`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = colorWithAlpha(textColorRef.current, 1);
        ctx.fillText(chars[(l + p) % chars.length], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }, [text, fontSize, speed, density, spread, lineWeight, opacity]);

  // Animation loop
  useEffect(() => {
    if (!isAnimationVisible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx) return;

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

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dpr = getPreviewDpr();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      ctx.restore();

      const tRaw = timeRef.current;
      const phase = (tRaw * speed) % 1;
      const easedPhase = applyEasing(phase, easingPreset);
      const easedT = (Math.floor(tRaw * speed) + easedPhase) / speed;
      const t = easingPreset === 'linear' ? tRaw : easedT;
      switch (fieldType) {
        case 'scatter': renderScatter(ctx, canvas.width, canvas.height, t); break;
        case 'hive': renderHive(ctx, canvas.width, canvas.height, t); break;
        case 'ink': renderInk(ctx, canvas.width, canvas.height, t); break;
        case 'slat': renderSlat(ctx, canvas.width, canvas.height, t); break;
        case 'ribbon': renderRibbon(ctx, canvas.width, canvas.height, t); break;
        case 'matrix': renderMatrix(ctx, canvas.width, canvas.height, t); break;
        case 'tunnel': renderTunnel(ctx, canvas.width, canvas.height, t); break;
        case 'swarm': renderSwarm(ctx, canvas.width, canvas.height, t); break;
        case 'gravity': renderGravity(ctx, canvas.width, canvas.height, t); break;
        case 'rain': renderRain(ctx, canvas.width, canvas.height, t); break;
        case 'dna': renderDNA(ctx, canvas.width, canvas.height, t); break;
        case 'constellation': renderConstellation(ctx, canvas.width, canvas.height, t); break;
        case 'mesh': renderMesh(ctx, canvas.width, canvas.height, t); break;
        case 'orbitals': renderOrbitals(ctx, canvas.width, canvas.height, t); break;
        case 'runes': renderRunes(ctx, canvas.width, canvas.height, t); break;
        case 'strata': renderStrata(ctx, canvas.width, canvas.height, t); break;
        case 'isobar': renderIsobar(ctx, canvas.width, canvas.height, t); break;
        case 'moire': renderMoire(ctx, canvas.width, canvas.height, t); break;
        case 'dunes': renderDunes(ctx, canvas.width, canvas.height, t); break;
        case 'lanterns': renderLanterns(ctx, canvas.width, canvas.height, t); break;
        case 'delta': renderDelta(ctx, canvas.width, canvas.height, t); break;
        case 'reef': renderReef(ctx, canvas.width, canvas.height, t); break;
        case 'sonar': renderSonar(ctx, canvas.width, canvas.height, t); break;
        case 'frost': renderFrost(ctx, canvas.width, canvas.height, t); break;
        case 'quilt': renderQuilt(ctx, canvas.width, canvas.height, t); break;
        case 'canopy': renderCanopy(ctx, canvas.width, canvas.height, t); break;
        case 'magnetar': renderMagnetar(ctx, canvas.width, canvas.height, t); break;
      }
      applyFieldPostFx(ctx, canvas, t);

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isAnimationVisible, fieldType, isPlaying, speed, easingPreset, renderScatter, renderHive, renderInk, renderSlat, renderRibbon, renderMatrix, renderTunnel, renderSwarm, renderGravity, renderRain, renderDNA, renderConstellation, renderMesh, renderOrbitals, renderRunes, renderStrata, renderIsobar, renderMoire, renderDunes, renderLanterns, renderDelta, renderReef, renderSonar, renderFrost, renderQuilt, renderCanopy, renderMagnetar, applyFieldPostFx]);

  const exportCanvas = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mime = exportFormat === 'jpg' ? 'image/jpeg' : exportFormat === 'webp' ? 'image/webp' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `field-${fieldType}.${exportFormat}`;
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

  const fieldCanvasOverlay = canvasDims.w > 0 && canvasDims.h > 0 ? (() => {
    if (!['tunnel', 'gravity', 'dna', 'sonar', 'orbitals', 'pulse', 'constellation', 'magnetar'].includes(fieldType)) return null;
    const frameMin = Math.max(1, Math.min(frameWidth, frameHeight));
    const showRadius = fieldType === 'dna';
    return (
      <CanvasControlOverlay
        open={isCanvasOverlayHovered}
        variant="radial"
        frameWidth={frameWidth}
        frameHeight={frameHeight}
        centerX={stageCenterX}
        centerY={stageCenterY}
        radius={fieldType === 'dna' ? dnaRadius / frameMin : 0.2}
        showRadius={showRadius}
        radiusMetric="min"
        minRadius={0.05}
        maxRadius={0.56}
        accentColor="oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))"
        fontFamily={FONT}
        fontFeatureSettings={FONT_FEATURES}
        guideMode="type"
        label={
          fieldType === 'dna'
            ? 'Move strand axis'
            : fieldType === 'gravity'
              ? 'Move field core'
              : fieldType === 'pulse'
                ? 'Move pulse origin'
                : fieldType === 'constellation'
                  ? 'Move cluster core'
                  : fieldType === 'magnetar'
                    ? 'Move flux core'
                    : fieldType === 'sonar'
                      ? 'Move scan origin'
              : 'Move field center'
        }
        onChange={({ centerX: nextX, centerY: nextY, radius: nextRadius }) => {
          setStageCenterX(nextX);
          setStageCenterY(nextY);
          if (fieldType === 'dna') {
            setDnaRadius(Math.max(30, Math.min(250, Math.round((nextRadius * frameMin) / 5) * 5)));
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
          {fieldCanvasOverlay}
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
                  className="p-[7px] rounded-squircle-sm transition-all"
                  style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
                >
                  <Copy className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>
                <button type="button" aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"} title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  )}
                </button>
                {onClose && <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm transition-all" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  <X className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>}
              </div>
            </div>
            {/* Tool switcher tabs */}
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {(['kinetic', 'glyph', 'field'] as const).map((tool) => (
                <button
                  key={tool}
                  onClick={() => tool !== 'field' && onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'field' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'transparent',
                    border: tool === 'field' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid transparent',
                    color: tool === 'field' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600, fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'field' ? 'default' : 'pointer'
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>

          {/* Text input */}
          <div>
            <label style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, display: 'block', marginBottom: '6px' }}>text</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              className="w-full rounded-squircle-lg px-[12px] py-[8px] outline-none resize-none"
              style={{
                backgroundColor: 'var(--panel-soft-bg)',
                border: '1px solid var(--surface-border-soft)',
                color: COLORS.text,
                fontFamily: FONT,
                fontSize: '16px',
                lineHeight: '1.3',
                fontFeatureSettings: FONT_FEATURES,
                transition: 'border 0.3s ease'
              }}
              onFocus={(e) => (e.target.style.borderColor = 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)')}
              onBlur={(e) => (e.target.style.borderColor = 'var(--surface-border-soft)')}
            />
            <div className="mt-[8px] flex items-center gap-[8px]">
              <span style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>unit</span>
              <div className="grid flex-1 grid-cols-3 gap-[4px]">
                {TEXT_UNIT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTextUnit(option.id)}
                    className="py-[6px] rounded-squircle-sm transition-all"
                    style={{
                      backgroundColor: textUnit === option.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'var(--panel-soft-bg)',
                      border: textUnit === option.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.36)' : '1px solid var(--surface-border-soft)',
                      color: textUnit === option.id ? COLORS.accent : 'var(--color-text-soft)',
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
              Chunk mode groups letters into beats. Word mode turns phrases into field particles.
            </p>
          </div>

          {/* Color & Font — grid as in Kinetic/vector */}
          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Color</span>
            <div className="min-w-0">
              <SiteColorPicker label="Color" value={textColor} onChange={setTextColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Background</span>
            <div className="min-w-0">
              <SiteColorPicker label="Background" value={bgColor} onChange={setBgColor} hideLabel />
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Easing</span>
            <div className="flex items-center min-w-0 rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
              <button type="button" aria-label="Previous easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i - 1 + EASING_LABELS.length) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-l-[inherit] transition-colors hover:bg-white/10" style={{ color: COLORS.textMuted }}><ChevronLeft className="w-[14px] h-[14px]" /></button>
              <span className="flex-1 px-[8px] py-[6px] text-center truncate" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.text }}>{EASING_LABELS.find(e => e.id === easingPreset)?.label ?? easingPreset}</span>
              <button type="button" aria-label="Next easing" onClick={() => { const i = EASING_LABELS.findIndex(e => e.id === easingPreset); setEasingPreset(EASING_LABELS[(i + 1) % EASING_LABELS.length].id); }} className="p-[6px] flex items-center justify-center rounded-r-[inherit] transition-colors hover:bg-white/10" style={{ color: COLORS.textMuted }}><ChevronRight className="w-[14px] h-[14px]" /></button>
            </div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Font</span>
            <div className="flex items-center gap-[6px] min-w-0">
              <button
                onClick={() => fontFileRef.current?.click()}
                className="flex-1 px-[8px] py-[6px] rounded-squircle-sm flex items-center gap-[6px] text-[13px] truncate min-w-0"
                style={{
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-soft)',
                  color: customFontLabel ? COLORS.accent : COLORS.text,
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
                  style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: COLORS.textMuted }}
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
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Type</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {fieldTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => applyFieldSignature(t.id)}
                        data-effect-option="true"
                        aria-label={getFieldEffectDescription(t.id) ? `${t.label}: ${getFieldEffectDescription(t.id)}` : t.label}
                        aria-pressed={fieldType === t.id}
                        className="px-[6px] py-[7px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor: fieldType === t.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-soft-bg)',
                          border: fieldType === t.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-soft)',
                          color: fieldType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`field-${t.id}`} label={t.label} description={getFieldEffectDescription(t.id) ?? 'Field effect'} showPreview={false} />
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Canvas */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Canvas</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{canvasDims.w}×{canvasDims.h}px</p>
              <div className="grid grid-cols-4 gap-[4px]">
                {FORMAT_ICONS.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setCanvasFormat(id)}
                    className="flex flex-col items-center gap-[4px] py-[8px] rounded-squircle-md transition-all"
                    style={{
                      backgroundColor: canvasFormat === id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-soft-bg)',
                      border: canvasFormat === id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-soft)',
                      color: canvasFormat === id ? COLORS.accent : COLORS.text,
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
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div
                key={fieldType}
                layout
                initial={{ opacity: 0.72, scale: 0.995 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }}
                className="space-y-[12px]"
              >
                {/* Common settings */}
                <CustomSlider label="font size" value={fontSize} onValueChange={setFontSize} min={8} max={120} step={1} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={-3} max={3} step={0.1} />
                <CustomSlider label="weight" value={lineWeight} onValueChange={setLineWeight} min={100} max={900} step={100} />
                <CustomSlider label="opacity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />

                {/* Scatter specific */}
                {fieldType === 'scatter' && (
                  <>
                    <CustomSlider label="count" value={scatterCount} onValueChange={setScatterCount} min={10} max={300} step={1} />
                    <CustomSlider label="seed" value={scatterSeed} onValueChange={setScatterSeed} min={1} max={999} step={1} />
                    <CustomSlider label="drift" value={scatterDrift} onValueChange={setScatterDrift} min={0} max={100} step={1} />
                    <CustomSlider label="rotation" value={scatterRotSpeed} onValueChange={setScatterRotSpeed} min={0} max={2} step={0.05} />
                    <CustomSlider label="cluster" value={scatterCluster} onValueChange={setScatterCluster} min={0} max={1} step={0.05} />
                  </>
                )}

                {fieldType === 'hive' && (
                  <>
                    <CustomSlider label="cell size" value={hiveCellSize} onValueChange={setHiveCellSize} min={24} max={80} step={2} />
                    <CustomSlider label="pulse" value={hivePulse} onValueChange={setHivePulse} min={0} max={0.8} step={0.05} />
                    <CustomSlider label="wobble" value={hiveWobble} onValueChange={setHiveWobble} min={0} max={0.6} step={0.05} />
                  </>
                )}

                {fieldType === 'ink' && (
                  <>
                    <CustomSlider label="drift" value={inkDrift} onValueChange={setInkDrift} min={0.2} max={2} step={0.1} />
                    <CustomSlider label="dispersion" value={inkDispersion} onValueChange={setInkDispersion} min={0} max={1} step={0.05} />
                    <CustomSlider label="fade" value={inkFade} onValueChange={setInkFade} min={0} max={0.6} step={0.05} />
                  </>
                )}

                {fieldType === 'slat' && (
                  <>
                    <CustomSlider label="count" value={slatCount} onValueChange={setSlatCount} min={4} max={24} step={1} />
                    <CustomSlider label="tilt" value={slatTilt} onValueChange={setSlatTilt} min={0} max={1} step={0.05} />
                    <CustomSlider label="slide" value={slatSlide} onValueChange={setSlatSlide} min={0} max={0.8} step={0.05} />
                    <CustomSlider label="gap" value={slatGap} onValueChange={setSlatGap} min={0} max={0.5} step={0.05} />
                  </>
                )}

                {fieldType === 'ribbon' && (
                  <CustomSlider label="waves" value={ribbonWaves} onValueChange={setRibbonWaves} min={1} max={6} step={1} />
                )}

                {/* Matrix specific */}
                {fieldType === 'matrix' && (
                  <>
                    <CustomSlider label="fall speed" value={matrixSpeed} onValueChange={setMatrixSpeed} min={0.5} max={8} step={0.5} />
                    <CustomSlider label="columns" value={matrixDensity} onValueChange={setMatrixDensity} min={5} max={50} step={1} />
                    <CustomSlider label="fade trail" value={matrixFade} onValueChange={setMatrixFade} min={0.1} max={1} step={0.05} />
                    <CustomSlider label="glow" value={matrixGlow} onValueChange={setMatrixGlow} min={0} max={1} step={0.05} />
                    <CustomSlider label="flicker" value={matrixFlicker} onValueChange={setMatrixFlicker} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Tunnel specific */}
                {fieldType === 'tunnel' && (
                  <>
                    <CustomSlider label="depth" value={tunnelDepth} onValueChange={setTunnelDepth} min={3} max={20} step={1} />
                    <CustomSlider label="zoom" value={tunnelZoom} onValueChange={setTunnelZoom} min={0.5} max={4} step={0.1} />
                    <CustomSlider label="twist" value={tunnelTwist} onValueChange={setTunnelTwist} min={0} max={1} step={0.02} />
                    <CustomSlider label="sway" value={tunnelSway} onValueChange={setTunnelSway} min={0} max={50} step={1} />
                    <CustomSlider label="perspective" value={tunnelPerspective} onValueChange={setTunnelPerspective} min={0.2} max={2} step={0.1} />
                  </>
                )}

                {/* Swarm specific */}
                {fieldType === 'swarm' && (
                  <>
                    <CustomSlider label="count" value={swarmCount} onValueChange={setSwarmCount} min={10} max={150} step={1} />
                    <CustomSlider label="cohesion" value={swarmCohesion} onValueChange={setSwarmCohesion} min={0} max={1} step={0.05} />
                    <CustomSlider label="separation" value={swarmSeparation} onValueChange={setSwarmSeparation} min={5} max={80} step={1} />
                    <CustomSlider label="alignment" value={swarmAlignment} onValueChange={setSwarmAlignment} min={0} max={1} step={0.05} />
                    <CustomSlider label="max speed" value={swarmMaxSpeed} onValueChange={setSwarmMaxSpeed} min={1} max={10} step={0.5} />
                    <CustomSlider label="noise" value={swarmNoise} onValueChange={setSwarmNoise} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Gravity specific */}
                {fieldType === 'gravity' && (
                  <>
                    <CustomSlider label="wells" value={gravWells} onValueChange={setGravWells} min={1} max={5} step={1} />
                    <CustomSlider label="pull" value={gravPull} onValueChange={setGravPull} min={0.1} max={1.5} step={0.05} />
                    <CustomSlider label="spin" value={gravSpin} onValueChange={setGravSpin} min={0} max={1} step={0.05} />
                    <CustomSlider label="damping" value={gravDamp} onValueChange={setGravDamp} min={0} max={1} step={0.05} />
                    <CustomSlider label="trail" value={gravTrail} onValueChange={setGravTrail} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Rain specific */}
                {fieldType === 'rain' && (
                  <>
                    <CustomSlider label="drops" value={rainDropCount} onValueChange={setRainDropCount} min={10} max={200} step={5} />
                    <CustomSlider label="fall speed" value={rainFallSpeed} onValueChange={setRainFallSpeed} min={0.5} max={8} step={0.5} />
                    <CustomSlider label="wind" value={rainWind} onValueChange={setRainWind} min={-2} max={2} step={0.1} />
                    <CustomSlider label="splash" value={rainSplash} onValueChange={setRainSplash} min={0} max={1} step={0.05} />
                    <CustomSlider label="size variance" value={rainSizeVar} onValueChange={setRainSizeVar} min={0} max={1} step={0.05} />
                    <CustomSlider label="streaks" value={rainStreaks} onValueChange={setRainStreaks} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* DNA specific */}
                {fieldType === 'dna' && (
                  <>
                    <CustomSlider label="radius" value={dnaRadius} onValueChange={setDnaRadius} min={30} max={250} step={5} />
                    <CustomSlider label="twist rate" value={dnaTwistRate} onValueChange={setDnaTwistRate} min={0.02} max={0.5} step={0.01} />
                    <CustomSlider label="strand gap" value={dnaStrandGap} onValueChange={setDnaStrandGap} min={0.1} max={1.5} step={0.05} />
                    <CustomSlider label="base pairs" value={dnaBasePairs} onValueChange={setDnaBasePairs} min={6} max={40} step={1} />
                    <CustomSlider label="vert speed" value={dnaVertSpeed} onValueChange={setDnaVertSpeed} min={0.1} max={4} step={0.1} />
                    <CustomSlider label="bridge" value={dnaBridge} onValueChange={setDnaBridge} min={0} max={1} step={0.05} />
                  </>
                )}

                {/* Constellation specific */}
                {fieldType === 'constellation' && (
                  <>
                    <CustomSlider label="stars" value={starCount} onValueChange={setStarCount} min={10} max={120} step={5} />
                    <CustomSlider label="connect dist" value={starConnectDist} onValueChange={setStarConnectDist} min={30} max={300} step={10} />
                    <CustomSlider label="twinkle" value={starTwinkle} onValueChange={setStarTwinkle} min={0} max={1} step={0.05} />
                    <CustomSlider label="drift" value={starDrift} onValueChange={setStarDrift} min={0} max={50} step={1} />
                    <CustomSlider label="line opacity" value={starLineOpacity} onValueChange={setStarLineOpacity} min={0} max={1} step={0.05} />
                    <CustomSlider label="cluster" value={starCluster} onValueChange={setStarCluster} min={0} max={0.8} step={0.05} />
                  </>
                )}

                {fieldType === 'mesh' && (
                  <>
                    <CustomSlider label="density" value={density} onValueChange={setDensity} min={12} max={90} step={1} />
                    <CustomSlider label="spread" value={spread} onValueChange={setSpread} min={20} max={180} step={2} />
                    <CustomSlider label="noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'orbitals' && (
                  <>
                    <CustomSlider label="count" value={density} onValueChange={setDensity} min={12} max={90} step={1} />
                    <CustomSlider label="eccentricity" value={spread} onValueChange={setSpread} min={20} max={180} step={2} />
                    <CustomSlider label="drift noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={100} step={1} />
                  </>
                )}

                {fieldType === 'runes' && (
                  <>
                    <CustomSlider label="columns" value={density} onValueChange={setDensity} min={10} max={100} step={1} />
                    <CustomSlider label="stream gap" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="mutation" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'strata' && (
                  <>
                    <CustomSlider label="bands" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="parallax" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="grain warp" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'isobar' && (
                  <>
                    <CustomSlider label="contours" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="elevation" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="terrain noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'moire' && (
                  <>
                    <CustomSlider label="grid density" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="interference" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="phase jitter" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'dunes' && (
                  <>
                    <CustomSlider label="layers" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="wind size" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="sand grain" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'lanterns' && (
                  <>
                    <CustomSlider label="count" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="drift span" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="air turbulence" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                  </>
                )}

                {fieldType === 'delta' && (
                  <>
                    <CustomSlider label="river roots" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="flood width" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="current noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="water weight" value={lineWeight} onValueChange={setLineWeight} min={100} max={900} step={100} />
                  </>
                )}

                {fieldType === 'reef' && (
                  <>
                    <CustomSlider label="colonies" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="reef radius" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="organic noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="reef opacity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />
                  </>
                )}

                {fieldType === 'sonar' && (
                  <>
                    <CustomSlider label="pulse rings" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="scan range" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="echo grain" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="ping opacity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />
                  </>
                )}

                {fieldType === 'frost' && (
                  <>
                    <CustomSlider label="crystal stems" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="ice spread" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="fracture noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="ice weight" value={lineWeight} onValueChange={setLineWeight} min={100} max={900} step={100} />
                  </>
                )}

                {fieldType === 'quilt' && (
                  <>
                    <CustomSlider label="patch count" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="tile size" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="stitch jitter" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="fabric alpha" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />
                  </>
                )}

                {fieldType === 'canopy' && (
                  <>
                    <CustomSlider label="leaf layers" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="branch arc" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="breeze noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="canopy weight" value={lineWeight} onValueChange={setLineWeight} min={100} max={900} step={100} />
                  </>
                )}

                {fieldType === 'magnetar' && (
                  <>
                    <CustomSlider label="field lines" value={density} onValueChange={setDensity} min={10} max={120} step={1} />
                    <CustomSlider label="flux radius" value={spread} onValueChange={setSpread} min={20} max={220} step={2} />
                    <CustomSlider label="plasma noise" value={noiseAmt} onValueChange={setNoiseAmt} min={0} max={140} step={1} />
                    <CustomSlider label="core intensity" value={opacity} onValueChange={setOpacity} min={0.05} max={1} step={0.05} />
                  </>
                )}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          {/* Presets */}
          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.07)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between px-[24px] py-[10px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Presets</span>
                  <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{presets.length}</span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] px-[24px] pb-[16px]">
                <div className="px-[8px] py-[6px] rounded-squircle-md" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                  <div className="flex items-center justify-between gap-[8px]">
                    <div className="min-w-0">
                      <div style={{ fontFamily: FONT, fontSize: '13px', color: COLORS.textMuted, fontFeatureSettings: FONT_FEATURES }}>Library</div>
                      <div className="truncate" style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.text, fontFeatureSettings: FONT_FEATURES }}>
                        {FIELD_SIGNATURES[fieldType].name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyFieldSignature(fieldType)}
                      className="px-[8px] py-[5px] rounded-squircle-sm"
                      style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.32)', color: COLORS.accent, fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}
                    >
                      Load signature
                    </button>
                  </div>
                </div>
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="name..." aria-label="Preset name" className="flex-1 px-[8px] py-[5px] rounded-squircle-sm outline-none text-[13px]"
                      style={{ backgroundColor: 'var(--panel-hover-strong-bg)', border: '1px solid var(--surface-border-strong)', color: COLORS.text, fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }} />
                    <button type="button" aria-label="Save preset" onClick={savePreset} className="px-[10px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                      <Save className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                    <button type="button" aria-label="Cancel" onClick={() => setShowPresetInput(false)} className="px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px' }}>
                      <X className="w-[12px] h-[12px]" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setShowPresetInput(true)} className="w-full px-[10px] py-[6px] rounded-squircle-sm transition-all flex items-center justify-center gap-[6px]"
                    style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.15)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                    <Save className="w-[12px] h-[12px]" /> Save current
                  </button>
                )}
                {presets.length > 0 ? (
                  <div className="space-y-[6px]">
                    {presets.map((p, i) => (
                      <div key={i} className="flex items-center gap-[6px] px-[8px] py-[5px] rounded-squircle-sm"
                        style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                        <span className="flex-1 truncate" style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.text, fontFeatureSettings: FONT_FEATURES }}>{p.name}</span>
                        <span className="px-[4px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.15)', color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.7)', fontFamily: FONT, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>{p.type}</span>
                        <button type="button" aria-label={`Load preset ${p.name}`} onClick={() => loadPreset(p)} style={{ color: COLORS.accent }}><FolderOpen className="w-[12px] h-[12px]" aria-hidden /></button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(i)} style={{ color: 'var(--color-text-faint)' }}><Trash2 className="w-[12px] h-[12px]" aria-hidden /></button>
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
        <div className="p-[10px] space-y-[6px]">
          {!isPlaying && <p style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.textMuted, fontFeatureSettings: FONT_FEATURES }}>Frame frozen — export saves this frame</p>}
        <div className="flex items-center gap-[6px]">
          <button onClick={exportCanvas} className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
            style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)', color: COLORS.accent, fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
            <Download className="w-[14px] h-[14px]" /> Export
          </button>
          <div className="flex gap-[2px]">
            {(['png', 'jpg', 'webp'] as const).map((format) => (
              <button key={format} onClick={() => setExportFormat(format)} className="px-[12px] py-[6px] rounded-squircle-md transition-all uppercase flex items-center justify-center"
                style={{
                  backgroundColor: exportFormat === format ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-soft-bg)',
                  border: exportFormat === format ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-soft)',
                  color: exportFormat === format ? COLORS.accent : COLORS.text,
                  fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px',
                  transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
                }}>
                {format}
              </button>
            ))}
          </div>
        </div>
        </div>
      </motion.div>

      {!panelOpen && (
        <motion.button type="button" aria-label="Show settings panel" title="Show settings panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg z-20"
          style={{ backgroundColor: COLORS.bg, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
