import { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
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
import { useTimedExportProgress } from '../lib/use-timed-export-progress';
import { getThemeDefaultStageBg, normalizeThemeColorLiteral } from '../lib/ui-theme';
import { getInteractiveCanvasDpr } from '../lib/render-profile';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface ThreadToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'flow' | 'nova' | 'thread' | 'form') => void;
  onTogglePreviewOnly?: () => void;
}

type ThreadType =
  | 'loom'
  | 'spiral'
  | 'stitch'
  | 'knot'
  | 'mesh'
  | 'circuit'
  | 'topo'
  | 'chain'
  | 'nest'
  | 'tether'
  | 'cradle'
  | 'spindle'
  | 'tensile'
  | 'veil'
  | 'sling'
  | 'tracer'
  | 'chaplet'
  | 'pylon'
  | 'burst'
  | 'kaleid'
  | 'starburst'
  | 'sunburst'
  | 'orbit'
  | 'prism'
  | 'ripple'
  | 'aurora'
  | 'vortex'
  | 'stack'
  | 'moire'
  | 'harmonograph';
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
  accent: 'var(--color-accent)',
  text: 'var(--color-text-strong)',
  textMuted: 'var(--color-text-muted)',
  border: 'var(--surface-border-strong)',
};
const FONT = "var(--font-ui)";
const FONT_FEATURES = "var(--font-features)";
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();

function hexToHue(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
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
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgbTuple(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

const threadTypes: { id: ThreadType; label: string }[] = [
  { id: 'knot', label: 'Knot' },
  { id: 'loom', label: 'Loom' },
  { id: 'stitch', label: 'Stitch' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'circuit', label: 'Circuit' },
  { id: 'topo', label: 'Topo' },
  { id: 'chain', label: 'Chain' },
  { id: 'nest', label: 'Nest' },
  { id: 'tether', label: 'Tether' },
  { id: 'cradle', label: 'Cradle' },
  { id: 'spindle', label: 'Spindle' },
  { id: 'tensile', label: 'Tensile' },
  { id: 'veil', label: 'Veil' },
  { id: 'sling', label: 'Sling' },
  { id: 'tracer', label: 'Tracer' },
  { id: 'chaplet', label: 'Chaplet' },
  { id: 'pylon', label: 'Pylon' },
  { id: 'burst', label: 'Burst' },
  { id: 'kaleid', label: 'Kaleid' },
  { id: 'starburst', label: 'Starburst' },
  { id: 'sunburst', label: 'Sunburst' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'prism', label: 'Prism' },
  { id: 'ripple', label: 'Ripple' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'vortex', label: 'Vortex' },
  { id: 'stack', label: 'Stack' },
  { id: 'moire', label: 'Moire' },
  { id: 'harmonograph', label: 'Harmono' },
];
const THREAD_EFFECT_DESCRIPTIONS: Partial<Record<ThreadType, string>> = {
  loom: 'Woven warp and weft thread field',
  stitch: 'Cross-stitch style line weaving',
  knot: 'Parametric knot trajectories',
  mesh: 'Node-link tension mesh',
  spiral: 'Radial spiral thread bands',
  circuit: 'Circuit-board trace topology',
  topo: 'Topographic contour strokes',
  chain: 'Interlocked chain loops',
  nest: 'Nested ring structures',
  tether: 'Taut tether lines between floating anchors',
  cradle: 'Cat’s-cradle webs between drifting anchor hands',
  spindle: 'Torsion-wound spindle bundles with a pinched waist',
  tensile: 'Saddle cable field pinned between corner anchors',
  veil: 'Gathered translucent veil with traveling folds',
  sling: 'Weighted sling spans with nested catenary bands',
  tracer: 'Routed tracer paths with moving packets and detours',
  chaplet: 'Looped chaplet garlands strung along a drifting path',
  pylon: 'Stayed pylon spans with fanned cable rigs',
  burst: 'Radial burst line clusters',
  kaleid: 'Kaleidoscopic thread symmetry',
  starburst: 'Starburst spoke layering',
  sunburst: 'Solar radial fan strokes',
  orbit: 'Orbital loop trajectories',
  prism: 'Prismatic split thread shading',
  ripple: 'Interference ripple contours',
  aurora: 'Layered aurora ribbons',
  vortex: 'Vortex-twisted thread flow',
  stack: 'Stacked line strata',
  moire: 'Moire interference lattices',
  harmonograph: 'Lissajous harmonograph traces',
};
const getThreadEffectDescription = (id: ThreadType) => THREAD_EFFECT_DESCRIPTIONS[id];
const threadTypeSet = new Set<ThreadType>(threadTypes.map((item) => item.id));
function isThreadType(value: unknown): value is ThreadType {
  return typeof value === 'string' && threadTypeSet.has(value as ThreadType);
}

type ThreadEffectDefaults = Partial<{
  threads: number;
  speed: number;
  curvature: number;
  lineWidth: number;
  hueRange: number;
  opacity: number;
  tension: number;
  density: number;
  scale: number;
  complexity: number;
  twist: number;
}>;

const THREAD_EFFECT_DEFAULTS: Partial<Record<ThreadType, ThreadEffectDefaults>> = {
  tether: { threads: 16, speed: 0.32, curvature: 0.36, lineWidth: 1.05, hueRange: 36, opacity: 0.74, tension: 0.76, density: 10, scale: 0.86, complexity: 5 },
  cradle: { threads: 18, speed: 0.24, curvature: 0.52, lineWidth: 1.02, hueRange: 34, opacity: 0.72, tension: 0.68, density: 10, scale: 0.88, complexity: 5 },
  spindle: { threads: 16, speed: 0.38, curvature: 0.44, lineWidth: 1.16, hueRange: 30, opacity: 0.76, tension: 0.72, density: 12, scale: 0.84, complexity: 4 },
  tensile: { threads: 20, speed: 0.18, curvature: 0.58, lineWidth: 0.94, hueRange: 26, opacity: 0.64, tension: 0.82, density: 8, scale: 0.9, complexity: 6 },
  veil: { threads: 26, speed: 0.2, curvature: 0.62, lineWidth: 0.9, hueRange: 22, opacity: 0.58, tension: 0.34, density: 16, scale: 0.9, complexity: 4 },
  sling: { threads: 14, speed: 0.26, curvature: 0.46, lineWidth: 1.08, hueRange: 24, opacity: 0.68, tension: 0.54, density: 8, scale: 0.88, complexity: 5 },
  tracer: { threads: 16, speed: 0.52, curvature: 0.2, lineWidth: 0.98, hueRange: 42, opacity: 0.76, tension: 0.74, density: 10, scale: 0.88, complexity: 5 },
  chaplet: { threads: 18, speed: 0.24, curvature: 0.56, lineWidth: 0.98, hueRange: 46, opacity: 0.7, tension: 0.58, density: 8, scale: 0.86, complexity: 5 },
  pylon: { threads: 14, speed: 0.16, curvature: 0.32, lineWidth: 1.04, hueRange: 24, opacity: 0.66, tension: 0.86, density: 8, scale: 0.9, complexity: 4 },
};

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

const KNOT_ANGULAR_MULT: Record<string, number> = { sharp: 2, triangle: 3, quad: 4, penta: 5, hex: 6 };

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
      <div ref={sliderRef} className="relative flex-1 h-[34px] cursor-pointer rounded-squircle-xl overflow-hidden"
        style={{ backgroundColor: 'var(--panel-hover-strong-bg)', border: `1px solid ${COLORS.border}`, transition: 'background-color 0.35s cubic-bezier(0.34, 1.2, 0.64, 1)' }}
        onMouseDown={(e) => { setIsDragging(true); updateValue(e); }}>
        <div className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{ width: `max(${minPillWidth}px, ${percentage}%)`, top: '2px', bottom: '2px', boxSizing: 'border-box', backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', transition: 'width 0.55s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
          <span style={{ fontFamily: FONT, color: 'var(--color-accent)', fontSize: '15px', fontFeatureSettings: FONT_FEATURES, fontWeight: 500, whiteSpace: 'nowrap' }}>{label}</span>
          <div className="absolute right-[7px] top-[7px] bottom-[7px] w-[2px] rounded-full"
            style={{ backgroundColor: isDragging ? 'var(--color-accent)' : 'var(--color-text-faint)', opacity: isDragging ? 1 : 0.22, transition: 'opacity 0.2s ease-out, background-color 0.2s ease-out' }} />
        </div>
      </div>
    </div>
  );
}

export function ThreadTool({ onClose, onSwitchTool, onTogglePreviewOnly }: ThreadToolProps) {
  const [threadType, setThreadType] = useState<ThreadType>('knot');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);
  const isAnimationVisible = useAnimationVisibility(containerRef);
  const timeRef = useRef<number>(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'mp4'>('png');
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');
  const [exportingVideo, setExportingVideo] = useState(false);
  const exportProgress = useTimedExportProgress(5000);

  // Settings
  const [threads, setThreads] = useState(24);
  const [speed, setSpeed] = useState(0.5);
  const [curvature, setCurvature] = useState(0.6);
  const [lineWidth, setLineWidth] = useState(1.2);
  const [primaryColor, setPrimaryColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const bgColorRef = useRef(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const [hueRange, setHueRange] = useState(50);
  const [opacity, setOpacity] = useState(0.7);
  const [tension, setTension] = useState(0.4);
  const [density, setDensity] = useState(8);
  const [scale, setScale] = useState(0.88);
  const [complexity, setComplexity] = useState(3);
  const [twist, setTwist] = useState(0.3);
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

  // Loom specific
  const [loomWeftRatio, setLoomWeftRatio] = useState(0.8);
  const [loomWaveAmp, setLoomWaveAmp] = useState(0.05);

  // Stitch specific
  const [stitchCrossGap, setStitchCrossGap] = useState(2);
  const [stitchZigDepth, setStitchZigDepth] = useState(0.3);

  // Knot specific
  const [knotPhase, setKnotPhase] = useState(0);
  const [knotPhaseY, setKnotPhaseY] = useState(0);
  const [knotWobble, setKnotWobble] = useState(0.03);
  const [knotWobbleFreq, setKnotWobbleFreq] = useState(5);
  const [knotA, setKnotA] = useState(3);
  const [knotB, setKnotB] = useState(4);
  const [knotLayers, setKnotLayers] = useState(6);
  const [knotLayerSpread, setKnotLayerSpread] = useState(0.08);
  const [knotLineGrowth, setKnotLineGrowth] = useState(0.2);
  const [knotSteps, setKnotSteps] = useState(20);
  const [knotHarmonic, setKnotHarmonic] = useState(0);
  const [knotHarmonicRatio, setKnotHarmonicRatio] = useState(2);
  const [knotPinch, setKnotPinch] = useState(0);
  const [knotPinchLobes, setKnotPinchLobes] = useState(4);
  const [knotRadialMod, setKnotRadialMod] = useState(0);
  const [knotRadialFreq, setKnotRadialFreq] = useState(3);
  const [knotAsymX, setKnotAsymX] = useState(0);
  const [knotAsymY, setKnotAsymY] = useState(0);
  const [knotClose, setKnotClose] = useState(1);
  const [knotSpin, setKnotSpin] = useState(0.3);
  const [knotShowPart, setKnotShowPart] = useState(-1);
  const [knotLineShape, setKnotLineShape] = useState<'smooth' | 'sharp' | 'triangle' | 'quad' | 'penta' | 'hex'>('smooth');
  const [knotShapeAmount, setKnotShapeAmount] = useState(0.12);
  const [knotDrawMode, setKnotDrawMode] = useState<'stroke' | 'fill' | 'mixed' | 'kaleido'>('stroke');
  const [knotMixBlend, setKnotMixBlend] = useState(0.72);
  const [knotKaleidoFolds, setKnotKaleidoFolds] = useState(6);
  const [knotKaleidoSpin, setKnotKaleidoSpin] = useState(0.08);

  // Mesh specific — organic cellular network with nodes
  const [meshSize, setMeshSize] = useState(8);
  const [meshJitter, setMeshJitter] = useState(0.25);
  const [meshSkew, setMeshSkew] = useState(0.2);
  const [meshPulse, setMeshPulse] = useState(0.4);
  const [meshConnect, setMeshConnect] = useState(0.6);
  const [meshNodeSize, setMeshNodeSize] = useState(0.3);

  // Spiral specific
  const [spiralArms, setSpiralArms] = useState(5);
  const [spiralTight, setSpiralTight] = useState(0.8);
  const [spiralGrow, setSpiralGrow] = useState(0.5);
  const [spiralFade, setSpiralFade] = useState(0.6);
  const [spiralRotate, setSpiralRotate] = useState(0.4);
  const [spiralWidth, setSpiralWidth] = useState(0.5);

  // Circuit specific — circuit board traces with components
  const [circuitDense, setCircuitDense] = useState(6);
  const [circuitCorner, setCircuitCorner] = useState(0.5);
  const [circuitGlow, setCircuitGlow] = useState(0.4);
  const [circuitNode, setCircuitNode] = useState(0.5);
  const [circuitPulse, setCircuitPulse] = useState(0.3);
  const [circuitThick, setCircuitThick] = useState(0.5);
  const [circuitSignal, setCircuitSignal] = useState(0.5);
  const [circuitComponent, setCircuitComponent] = useState(0.4);

  // Topo specific — ripple contours
  const [rippleSources, setRippleSources] = useState(3);
  const [rippleFreq, setRippleFreq] = useState(8);
  const [rippleDecay, setRippleDecay] = useState(0.5);
  const [rippleSpeed2, setRippleSpeed2] = useState(0.5);
  const [rippleThick, setRippleThick] = useState(0.5);
  const [rippleInterference, setRippleInterference] = useState(0.5);

  // Chain specific
  const [chainLinks2, setChainLinks2] = useState(8);
  const [chainSize2, setChainSize2] = useState(0.5);
  const [chainSway2, setChainSway2] = useState(0.3);
  const [chainWeight2, setChainWeight2] = useState(0.5);
  const [chainDepth, setChainDepth] = useState(0.5);
  const [chainGlow, setChainGlow] = useState(0.4);

  // Nest (concentric nested polygons)
  const [nestCopies, setNestCopies] = useState(40);
  const [nestSides, setNestSides] = useState(6);
  const [nestShrink, setNestShrink] = useState(0.7);
  const [nestRotOff, setNestRotOff] = useState(1.0);
  const [nestBreathe, setNestBreathe] = useState(0.4);
  const [nestPhase, setNestPhase] = useState(0.5);
  const [nestSpread, setNestSpread] = useState(0.15);
  const [nestGlow, setNestGlow] = useState(0.3);
  const [nestDepth, setNestDepth] = useState(0.2);

  // Presets
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presetsRaw, setPresets] = useStoredPresets<Record<string, unknown>>('threadPresets');
  const presets = Array.isArray(presetsRaw) ? presetsRaw : [];
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  useEffect(() => { bgColorRef.current = bgColor; }, [bgColor]);

  const applyThreadEffectDefaults = useCallback((type: ThreadType) => {
    setThreadType(type);
    const defaults = THREAD_EFFECT_DEFAULTS[type];
    if (!defaults) return;
    if (defaults.threads !== undefined) setThreads(defaults.threads);
    if (defaults.speed !== undefined) setSpeed(defaults.speed);
    if (defaults.curvature !== undefined) setCurvature(defaults.curvature);
    if (defaults.lineWidth !== undefined) setLineWidth(defaults.lineWidth);
    if (defaults.hueRange !== undefined) setHueRange(defaults.hueRange);
    if (defaults.opacity !== undefined) setOpacity(defaults.opacity);
    if (defaults.tension !== undefined) setTension(defaults.tension);
    if (defaults.density !== undefined) setDensity(defaults.density);
    if (defaults.scale !== undefined) setScale(defaults.scale);
    if (defaults.complexity !== undefined) setComplexity(defaults.complexity);
    if (defaults.twist !== undefined) setTwist(defaults.twist);
  }, []);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = { name: presetName.trim(), type: threadType, easingPreset, threads, speed, curvature, lineWidth, primaryColor, bgColor, hueRange, opacity, tension, density, scale, complexity, twist, loomWeftRatio, loomWaveAmp, stitchCrossGap, stitchZigDepth, knotPhase, knotPhaseY, knotWobble, knotWobbleFreq, knotA, knotB, knotLayers, knotLayerSpread, knotLineGrowth, knotSteps, knotHarmonic, knotHarmonicRatio, knotPinch, knotPinchLobes, knotRadialMod, knotRadialFreq, knotAsymX, knotAsymY, knotClose, knotSpin, knotShowPart, knotLineShape, knotShapeAmount, knotDrawMode, knotMixBlend, knotKaleidoFolds, knotKaleidoSpin, meshSize, meshJitter, meshSkew, meshPulse, meshConnect, meshNodeSize, spiralArms, spiralTight, spiralGrow, spiralFade, spiralRotate, spiralWidth, circuitDense, circuitCorner, circuitGlow, circuitNode, circuitPulse, circuitThick, circuitSignal, circuitComponent, rippleSources, rippleFreq, rippleDecay, rippleSpeed2, rippleThick, rippleInterference, chainLinks2, chainSize2, chainSway2, chainWeight2, chainDepth, chainGlow, nestCopies, nestSides, nestShrink, nestRotOff, nestBreathe, nestPhase, nestSpread, nestGlow, nestDepth };
    const np = [...presets, p];
    setPresets(np);
    setPresetName(''); setShowPresetInput(false);
  };
  const loadPreset = (p: Record<string, unknown>) => {
    if (!p || typeof p !== 'object') return;
    if (isThreadType(p.type)) setThreadType(p.type);
    if (p.easingPreset) setEasingPreset(p.easingPreset);
    if (p.threads !== undefined) setThreads(p.threads);
    if (p.speed !== undefined) setSpeed(p.speed);
    if (p.curvature !== undefined) setCurvature(p.curvature);
    if (p.lineWidth !== undefined) setLineWidth(p.lineWidth);
    if (p.primaryColor !== undefined) setPrimaryColor(p.primaryColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.hueRange !== undefined) setHueRange(p.hueRange);
    if (p.opacity !== undefined) setOpacity(p.opacity);
    if (p.tension !== undefined) setTension(p.tension);
    if (p.density !== undefined) setDensity(p.density);
    if (p.scale !== undefined) setScale(p.scale);
    if (p.complexity !== undefined) setComplexity(p.complexity);
    if (p.twist !== undefined) setTwist(p.twist);
    if (p.loomWeftRatio !== undefined) setLoomWeftRatio(p.loomWeftRatio);
    if (p.loomWaveAmp !== undefined) setLoomWaveAmp(p.loomWaveAmp);
    if (p.stitchCrossGap !== undefined) setStitchCrossGap(p.stitchCrossGap);
    if (p.stitchZigDepth !== undefined) setStitchZigDepth(p.stitchZigDepth);
    if (p.knotPhase !== undefined) setKnotPhase(p.knotPhase);
    if (p.knotPhaseY !== undefined) setKnotPhaseY(p.knotPhaseY);
    if (p.knotWobble !== undefined) setKnotWobble(p.knotWobble);
    if (p.knotWobbleFreq !== undefined) setKnotWobbleFreq(p.knotWobbleFreq);
    if (p.knotA !== undefined) setKnotA(p.knotA);
    if (p.knotB !== undefined) setKnotB(p.knotB);
    if (p.knotLayers !== undefined) setKnotLayers(p.knotLayers);
    if (p.knotLayerSpread !== undefined) setKnotLayerSpread(p.knotLayerSpread);
    if (p.knotLineGrowth !== undefined) setKnotLineGrowth(p.knotLineGrowth);
    if (p.knotSteps !== undefined) setKnotSteps(p.knotSteps);
    if (p.knotHarmonic !== undefined) setKnotHarmonic(p.knotHarmonic);
    if (p.knotHarmonicRatio !== undefined) setKnotHarmonicRatio(p.knotHarmonicRatio);
    if (p.knotPinch !== undefined) setKnotPinch(p.knotPinch);
    if (p.knotPinchLobes !== undefined) setKnotPinchLobes(p.knotPinchLobes);
    if (p.knotRadialMod !== undefined) setKnotRadialMod(p.knotRadialMod);
    if (p.knotRadialFreq !== undefined) setKnotRadialFreq(p.knotRadialFreq);
    if (p.knotAsymX !== undefined) setKnotAsymX(p.knotAsymX);
    if (p.knotAsymY !== undefined) setKnotAsymY(p.knotAsymY);
    if (p.knotClose !== undefined) setKnotClose(p.knotClose);
    if (p.knotSpin !== undefined) setKnotSpin(p.knotSpin);
    if (p.knotShowPart !== undefined) setKnotShowPart(p.knotShowPart);
    if (p.knotLineShape !== undefined) {
      const v = p.knotLineShape === 'square' ? 'quad' : p.knotLineShape;
      if (['smooth', 'sharp', 'triangle', 'quad', 'penta', 'hex'].includes(v)) setKnotLineShape(v as 'smooth' | 'sharp' | 'triangle' | 'quad' | 'penta' | 'hex');
    }
    if (p.knotShapeAmount !== undefined) setKnotShapeAmount(p.knotShapeAmount);
    if (p.knotDrawMode !== undefined) {
      const m = p.knotDrawMode === 'nest' ? 'kaleido' : p.knotDrawMode;
      if (['stroke', 'fill', 'mixed', 'kaleido'].includes(m)) setKnotDrawMode(m);
    }
    if (p.knotMixBlend !== undefined) setKnotMixBlend(p.knotMixBlend);
    if (p.knotKaleidoFolds !== undefined) setKnotKaleidoFolds(p.knotKaleidoFolds);
    if (p.knotKaleidoSpin !== undefined) setKnotKaleidoSpin(p.knotKaleidoSpin);
    if (p.meshSize !== undefined) setMeshSize(p.meshSize);
    if (p.meshJitter !== undefined) setMeshJitter(p.meshJitter);
    if (p.meshSkew !== undefined) setMeshSkew(p.meshSkew);
    if (p.meshPulse !== undefined) setMeshPulse(p.meshPulse);
    if (p.meshConnect !== undefined) setMeshConnect(p.meshConnect);
    if (p.meshNodeSize !== undefined) setMeshNodeSize(p.meshNodeSize);
    if (p.spiralArms !== undefined) setSpiralArms(p.spiralArms);
    if (p.spiralTight !== undefined) setSpiralTight(p.spiralTight);
    if (p.spiralGrow !== undefined) setSpiralGrow(p.spiralGrow);
    if (p.spiralFade !== undefined) setSpiralFade(p.spiralFade);
    if (p.spiralRotate !== undefined) setSpiralRotate(p.spiralRotate);
    if (p.spiralWidth !== undefined) setSpiralWidth(p.spiralWidth);
    if (p.circuitDense !== undefined) setCircuitDense(p.circuitDense);
    if (p.circuitCorner !== undefined) setCircuitCorner(p.circuitCorner);
    if (p.circuitGlow !== undefined) setCircuitGlow(p.circuitGlow);
    if (p.circuitNode !== undefined) setCircuitNode(p.circuitNode);
    if (p.circuitPulse !== undefined) setCircuitPulse(p.circuitPulse);
    if (p.circuitThick !== undefined) setCircuitThick(p.circuitThick);
    if (p.circuitSignal !== undefined) setCircuitSignal(p.circuitSignal);
    if (p.circuitComponent !== undefined) setCircuitComponent(p.circuitComponent);
    if (p.rippleSources !== undefined) setRippleSources(p.rippleSources);
    if (p.rippleFreq !== undefined) setRippleFreq(p.rippleFreq);
    if (p.rippleDecay !== undefined) setRippleDecay(p.rippleDecay);
    if (p.rippleSpeed2 !== undefined) setRippleSpeed2(p.rippleSpeed2);
    if (p.rippleThick !== undefined) setRippleThick(p.rippleThick);
    if (p.rippleInterference !== undefined) setRippleInterference(p.rippleInterference);
    if (p.chainLinks2 !== undefined) setChainLinks2(p.chainLinks2);
    if (p.chainSize2 !== undefined) setChainSize2(p.chainSize2);
    if (p.chainSway2 !== undefined) setChainSway2(p.chainSway2);
    if (p.chainWeight2 !== undefined) setChainWeight2(p.chainWeight2);
    if (p.chainDepth !== undefined) setChainDepth(p.chainDepth);
    if (p.chainGlow !== undefined) setChainGlow(p.chainGlow);
    if (p.nestCopies !== undefined) setNestCopies(p.nestCopies);
    if (p.nestSides !== undefined) setNestSides(p.nestSides);
    if (p.nestShrink !== undefined) setNestShrink(p.nestShrink);
    if (p.nestRotOff !== undefined) setNestRotOff(p.nestRotOff);
    if (p.nestBreathe !== undefined) setNestBreathe(p.nestBreathe);
    if (p.nestPhase !== undefined) setNestPhase(p.nestPhase);
    if (p.nestSpread !== undefined) setNestSpread(p.nestSpread);
    if (p.nestGlow !== undefined) setNestGlow(p.nestGlow);
    if (p.nestDepth !== undefined) setNestDepth(p.nestDepth);
  };
  const deletePreset = (idx: number) => {
    const np = presets.filter((_, i) => i !== idx);
    setPresets(np);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = getInteractiveCanvasDpr();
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
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [canvasFormat]);

  const getThreadViewport = useCallback((cw: number, ch: number) => {
    const w = cw * scale;
    const h = ch * scale;
    return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
  }, [scale]);

  const clipThreadViewport = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number) => {
    const { x, y, w, h } = getThreadViewport(cw, ch);
    const bleed = Math.max(10, Math.min(w, h) * 0.04);
    ctx.beginPath();
    ctx.rect(x - bleed, y - bleed, w + bleed * 2, h + bleed * 2);
    ctx.clip();
  }, [getThreadViewport]);

  const renderThreadFinish = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number) => {
    const { x, y, w, h } = getThreadViewport(cw, ch);
    const [bgR, bgG, bgB] = hexToRgbTuple(bgColorRef.current);
    const [pr, pg, pb] = hexToRgbTuple(primaryColor);
    const feather = Math.max(20, Math.min(w, h) * 0.07);
    const edgeAlpha = 0.085;

    const centerGlow = ctx.createRadialGradient(x + w * 0.5, y + h * 0.48, 0, x + w * 0.5, y + h * 0.48, Math.max(w, h) * 0.52);
    centerGlow.addColorStop(0, `rgba(${pr},${pg},${pb},0.032)`);
    centerGlow.addColorStop(0.45, `rgba(${pr},${pg},${pb},0.012)`);
    centerGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(x, y, w, h);

    const topFade = ctx.createLinearGradient(0, y, 0, y + feather);
    topFade.addColorStop(0, `rgba(${bgR},${bgG},${bgB},${edgeAlpha})`);
    topFade.addColorStop(1, `rgba(${bgR},${bgG},${bgB},0)`);
    ctx.fillStyle = topFade;
    ctx.fillRect(x - 2, y - 2, w + 4, feather + 2);

    const bottomFade = ctx.createLinearGradient(0, y + h - feather, 0, y + h);
    bottomFade.addColorStop(0, `rgba(${bgR},${bgG},${bgB},0)`);
    bottomFade.addColorStop(1, `rgba(${bgR},${bgG},${bgB},${edgeAlpha})`);
    ctx.fillStyle = bottomFade;
    ctx.fillRect(x - 2, y + h - feather, w + 4, feather + 2);

    const leftFade = ctx.createLinearGradient(x, 0, x + feather, 0);
    leftFade.addColorStop(0, `rgba(${bgR},${bgG},${bgB},${edgeAlpha * 0.95})`);
    leftFade.addColorStop(1, `rgba(${bgR},${bgG},${bgB},0)`);
    ctx.fillStyle = leftFade;
    ctx.fillRect(x - 2, y - 2, feather + 2, h + 4);

    const rightFade = ctx.createLinearGradient(x + w - feather, 0, x + w, 0);
    rightFade.addColorStop(0, `rgba(${bgR},${bgG},${bgB},0)`);
    rightFade.addColorStop(1, `rgba(${bgR},${bgG},${bgB},${edgeAlpha * 0.95})`);
    ctx.fillStyle = rightFade;
    ctx.fillRect(x + w - feather, y - 2, feather + 2, h + 4);
  }, [getThreadViewport, primaryColor]);

  // Loom: warp and weft threads with sinusoidal displacement
  const renderLoom = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const margin = cw * (1 - scale) / 2;
    const w = cw * scale;
    const h = ch * scale;
    const sx = margin;
    const sy = (ch - h) / 2;

    // Warp (vertical) threads
    for (let i = 0; i < threads; i++) {
      const frac = i / (threads - 1);
      const hue = (hexToHue(primaryColor) + frac * hueRange) % 360;
      const [r, g, b] = hslToRgb(hue, 0.7, 0.55);
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.92})`;
      ctx.lineWidth = lineWidth;
      const x = sx + frac * w;
      const steps = 60;
      for (let s = 0; s <= steps; s++) {
        const yFrac = s / steps;
        const y = sy + yFrac * h;
        const wave = Math.sin(yFrac * Math.PI * density + t * speed + i * tension) * w * curvature * 0.05;
        const xx = x + wave;
        if (s === 0) ctx.moveTo(xx, y);
        else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }

    // Weft (horizontal) threads
    const weftCount = Math.floor(threads * loomWeftRatio);
    for (let i = 0; i < weftCount; i++) {
      const frac = i / (weftCount - 1);
      const hue = (hexToHue(primaryColor) + 60 + frac * hueRange) % 360;
      const [r, g, b] = hslToRgb(hue, 0.65, 0.5);
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.74})`;
      ctx.lineWidth = lineWidth * 0.8;
      const y = sy + frac * h;
      const steps = 60;
      for (let s = 0; s <= steps; s++) {
        const xFrac = s / steps;
        const x = sx + xFrac * w;
        const wave = Math.sin(xFrac * Math.PI * density + t * speed * 0.7 + i * tension * 1.3) * h * loomWaveAmp;
        if (s === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
  }, [threads, speed, curvature, lineWidth, primaryColor, hueRange, opacity, tension, density, scale, loomWeftRatio, loomWaveAmp]);

  // Stitch: zigzag patterns with cross-stitching
  const renderStitch = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const margin = cw * (1 - scale) / 2;
    const w = cw * scale;
    const h = ch * scale;
    const sx = margin;
    const sy = (ch - h) / 2;

    const rows = Math.floor(density * 1.5);
    const cols = threads;

    for (let row = 0; row < rows; row++) {
      const yFrac = row / (rows - 1);
      const y = sy + yFrac * h;
      const hue = (hexToHue(primaryColor) + yFrac * hueRange) % 360;
      const [r, g, b] = hslToRgb(hue, 0.7, 0.55);

      ctx.beginPath();
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity})`;
      ctx.lineWidth = lineWidth;

      for (let col = 0; col <= cols; col++) {
        const xFrac = col / cols;
        const x = sx + xFrac * w;
        const yOff = Math.sin(xFrac * Math.PI * complexity + t * speed + row * tension) * h / rows * curvature;
        const zigDir = col % 2 === 0 ? 1 : -1;
        const yy = y + yOff + zigDir * h / rows * stitchZigDepth * curvature;
        if (col === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();

      // Cross-stitches
      if (row < rows - 1) {
        const nextY = sy + ((row + 1) / (rows - 1)) * h;
        for (let col = 0; col < cols; col += Math.max(1, Math.round(stitchCrossGap))) {
          const xFrac = col / cols;
          const x = sx + xFrac * w;
          const xFrac2 = (col + 1) / cols;
          const x2 = sx + xFrac2 * w;
          const wave1 = Math.sin(xFrac * Math.PI * complexity + t * speed + row * tension) * h / rows * curvature;
          const wave2 = Math.sin(xFrac2 * Math.PI * complexity + t * speed + (row + 1) * tension) * h / rows * curvature;

          const hue2 = (hexToHue(primaryColor) + 40 + xFrac * hueRange) % 360;
          const [r2, g2, b2] = hslToRgb(hue2, 0.6, 0.5);
          ctx.beginPath();
          ctx.strokeStyle = `rgba(${r2},${g2},${b2},${opacity * 0.5})`;
          ctx.lineWidth = lineWidth * 0.5;
          ctx.moveTo(x, y + wave1);
          ctx.lineTo(x2, nextY + wave2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x2, y + wave2);
          ctx.lineTo(x, nextY + wave1);
          ctx.stroke();
        }
      }
    }
  }, [threads, speed, curvature, lineWidth, primaryColor, hueRange, opacity, tension, density, scale, complexity, stitchCrossGap, stitchZigDepth]);

  // Knot: stroke | fill | mixed | kaleido
  const renderKnot = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * scale * 0.48;
    const maxFromThreads = Math.max(1, Math.min(12, Math.round(threads / 4)));
    const layers = Math.max(1, Math.min(Math.round(knotLayers), maxFromThreads));
    const drawOnlyPart = knotShowPart >= 0 && knotShowPart < layers;
    const a = Math.max(0.5, knotA);
    const b = Math.max(0.5, knotB);
    const period = Math.PI * 2;

    const useFill = knotDrawMode === 'fill' || knotDrawMode === 'mixed' || knotDrawMode === 'kaleido';
    const isMixed = knotDrawMode === 'mixed';
    const isKaleido = knotDrawMode === 'kaleido';
    const na = Math.round(a);
    const nb = Math.round(b);
    const mult = KNOT_ANGULAR_MULT[knotLineShape];
    const stepCount = mult === undefined
      ? Math.max(48, Math.round(threads * knotSteps))
      : Math.max(6, Math.round(mult * (na + nb) * (0.5 + knotShapeAmount * 2)));

    const nFolds = isKaleido ? Math.max(4, Math.min(16, Math.round(knotKaleidoFolds))) : 1;

    for (let layer = 0; layer < layers; layer++) {
      if (drawOnlyPart && layer !== knotShowPart) continue;
      const baseHue = (hexToHue(primaryColor) + (layer / Math.max(1, layers - 1)) * hueRange) % 360;
      const layerScale = 0.4 + layer * knotLayerSpread;
      const deltaX = t * speed * knotSpin + layer * twist * Math.PI + knotPhase;
      const deltaY = Math.PI * tension + knotPhaseY + layer * twist * 0.7;

      const points: { x: number; y: number }[] = [];
      for (let i = 0; i <= stepCount; i++) {
        const frac = (i / stepCount) * period;
        let sx = Math.sin(a * frac + deltaX);
        let sy = Math.sin(b * frac + deltaY);
        sx = sx + knotAsymX * Math.sin(frac * 1.7 + t * 0.5);
        sy = sy + knotAsymY * Math.cos(frac * 1.3 + t * 0.4);
        if (knotHarmonic > 0) {
          sx = sx + knotHarmonic * Math.sin(knotHarmonicRatio * a * frac + deltaX * 0.5);
          sy = sy + knotHarmonic * Math.sin(knotHarmonicRatio * b * frac + deltaY * 0.5);
        }
        let rx = maxR * layerScale * sx;
        let ry = maxR * layerScale * sy;
        if (knotRadialMod > 0) {
          const rMod = 1 + knotRadialMod * Math.sin(knotRadialFreq * frac + t * speed * 0.5);
          rx *= rMod;
          ry *= rMod;
        }
        if (knotPinch > 0) {
          const angle = Math.atan2(ry, rx);
          const pinch = 1 - knotPinch * (0.5 + 0.5 * Math.sin(knotPinchLobes * angle + frac));
          rx *= pinch;
          ry *= pinch;
        }
        const wobble = Math.sin(frac * knotWobbleFreq + t * speed * 2) * maxR * knotWobble;
        points.push({ x: rx + wobble, y: ry + wobble });
      }

      if (isKaleido && !drawOnlyPart) {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = lineWidth * 0.5;
        for (let f = 0; f < nFolds; f++) {
          const angle = (f / nFolds) * Math.PI * 2 + t * knotKaleidoSpin;
          const hueF = (baseHue + f * (hueRange / Math.max(1, nFolds)) + layer * 8) % 360;
          const [rr, gg, bb] = hslToRgb(hueF, 0.7, 0.55);
          const op = 0.5 + knotMixBlend * 0.4;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.beginPath();
          for (let i = 0; i < points.length; i++) {
            if (i === 0) ctx.moveTo(points[i].x, points[i].y);
            else ctx.lineTo(points[i].x, points[i].y);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(${rr},${gg},${bb},${op})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${rr},${gg},${bb},${0.9})`;
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      const layerOpacity = useFill
        ? (isMixed ? 0.35 + knotMixBlend * 0.55 : opacity * (1 - layer * 0.05))
        : opacity * (1 - layer * 0.06);
      const [rr, gg, bb] = hslToRgb(baseHue, 0.65, 0.58);
      const fillColor = `rgba(${rr},${gg},${bb},${layerOpacity})`;
      const strokeColor = `rgba(${rr},${gg},${bb},${useFill ? Math.min(0.9, layerOpacity + 0.2) : layerOpacity})`;

      if (knotLineShape === 'smooth') {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
      } else {
        ctx.lineJoin = 'miter';
        ctx.lineCap = 'butt';
      }
      ctx.lineWidth = useFill ? (isMixed ? lineWidth * 0.45 : lineWidth * 0.6) : lineWidth * (1 + layer * knotLineGrowth);

      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (i === 0) ctx.moveTo(cx + p.x, cy + p.y);
        else ctx.lineTo(cx + p.x, cy + p.y);
      }
      if (knotClose) ctx.closePath();

      if (useFill) {
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.stroke();
      } else {
        ctx.strokeStyle = strokeColor;
        ctx.stroke();
      }
    }
  }, [threads, speed, lineWidth, primaryColor, hueRange, opacity, tension, scale, twist, knotPhase, knotPhaseY, knotWobble, knotWobbleFreq, knotA, knotB, knotLayers, knotLayerSpread, knotLineGrowth, knotSteps, knotHarmonic, knotHarmonicRatio, knotPinch, knotPinchLobes, knotRadialMod, knotRadialFreq, knotAsymX, knotAsymY, knotClose, knotSpin, knotShowPart, knotLineShape, knotShapeAmount, knotDrawMode, knotMixBlend, knotKaleidoFolds, knotKaleidoSpin]);

  const renderSpiral = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const cx = cw / 2, cy = ch / 2;
    const maxR = Math.min(cw, ch) * scale * 0.45;
    
    for (let arm = 0; arm < spiralArms; arm++) {
      const baseAngle = (arm / spiralArms) * Math.PI * 2 + t * speed * spiralRotate;
      const hue = (hexToHue(primaryColor) + (arm / spiralArms) * hueRange) % 360;
      
      // Each arm is a thick spiraling thread
      for (let layer = 0; layer < 3; layer++) {
        const layerOff = (layer - 1) * lineWidth * spiralWidth * 2;
        const [r, g, b] = hslToRgb(hue, 0.7 + layer * 0.05, 0.45 + layer * 0.08);
        const steps = 200;
        let prevX = 0;
        let prevY = 0;
        for (let s = 0; s <= steps; s++) {
          const sFrac = s / steps;
          const angle = baseAngle + sFrac * Math.PI * 2 * spiralTight * 6;
          const easedFrac = Math.pow(sFrac, 0.9 + (1 - spiralFade) * 0.22);
          const r2 = easedFrac * maxR * (0.3 + spiralGrow * 0.7);
          const x = cx + Math.cos(angle) * (r2 + layerOff);
          const y = cy + Math.sin(angle) * (r2 + layerOff);
          if (s > 0) {
            const fade = 1 - Math.pow(sFrac, 0.78) * spiralFade * 0.72;
            const widthTaper = 0.9 + (1 - sFrac) * 0.45 * spiralFade;
            if (spiralFade > 0.04 && layer === 1) {
              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(x, y);
              ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.1 * fade})`;
              ctx.lineWidth = lineWidth * (1 + spiralWidth) * 2.1 * widthTaper;
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.moveTo(prevX, prevY);
            ctx.lineTo(x, y);
            ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (layer === 1 ? 1 : 0.5) * fade})`;
            ctx.lineWidth = lineWidth * (1 + spiralWidth) * (layer === 1 ? 1 : 0.5) * widthTaper;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
          prevX = x;
          prevY = y;
        }
      }
    }
  }, [speed, lineWidth, primaryColor, hueRange, opacity, scale, spiralArms, spiralTight, spiralGrow, spiralFade, spiralRotate, spiralWidth]);

  const renderMesh = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const margin = cw * (1 - scale) / 2;
    const w = cw * scale;
    const h = ch * scale;
    const sx = margin;
    const sy = (ch - h) / 2;
    const cols = budgetCount(meshSize, budget, 3, meshSize, 'floor');
    const rows = budgetCount(Math.max(2, Math.floor(meshSize * (h / w))), budget, 2, Math.max(2, Math.floor(meshSize * (h / w))), 'floor');
    const cellW = w / cols;
    const cellH = h / rows;

    // Generate animated node positions
    const nodes: { x: number; y: number; hue: number }[] = [];
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const idx = row * (cols + 1) + col;
        const rowF = rows <= 0 ? 0 : row / rows;
        const colF = cols <= 0 ? 0 : col / cols;
        const jx = Math.sin(col * meshSkew * 3 + t * speed + row * 0.7) * cellW * meshJitter;
        const jy = Math.cos(row * meshSkew * 3 + t * speed * 0.8 + col * 0.9) * cellH * meshJitter;
        const pulse = 1 + Math.sin(t * speed * meshPulse * 2 + idx * 0.5) * meshPulse * 0.3;
        const centerBias = 1 - Math.abs(colF - 0.5) * 2;
        const arch = Math.sin(rowF * Math.PI) * h * 0.08 * (0.5 + centerBias * 0.5);
        const pinch = -(colF - 0.5) * centerBias * w * 0.12;
        nodes.push({
          x: sx + col * cellW + jx * pulse + pinch,
          y: sy + row * cellH + jy * pulse + arch,
          hue: (hexToHue(primaryColor) + ((col + row) / (cols + rows)) * hueRange) % 360,
        });
      }
    }

    const indexAt = (row: number, col: number) => row * (cols + 1) + col;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const p = nodes[indexAt(row, col)];
        const colF = cols <= 0 ? 0 : col / cols;
        const spineBoost = 1 - Math.abs(colF - 0.5) * 2;
        const connectAlpha = clamp(meshConnect, 0.2, 1.5);
        if (col < cols) {
          const n = nodes[indexAt(row, col + 1)];
          const hue = (p.hue + n.hue) / 2;
          const [r, g, b] = hslToRgb(hue, 0.6, 0.5);
          const midX = (p.x + n.x) * 0.5;
          const midY = (p.y + n.y) * 0.5 + Math.sin(t * speed + row * 0.35 + col * 0.2) * 10 * curvature;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo(midX, midY, n.x, n.y);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.1 + spineBoost * 0.22) * connectAlpha})`;
          ctx.lineWidth = lineWidth * (0.62 + spineBoost * 0.45 + connectAlpha * 0.18);
          ctx.stroke();
        }
        if (row < rows) {
          const n = nodes[indexAt(row + 1, col)];
          const hue = (p.hue + n.hue) / 2;
          const [r, g, b] = hslToRgb(hue, 0.6, 0.52);
          const midX = (p.x + n.x) * 0.5 + Math.sin(t * speed * 0.8 + col * 0.4) * 6 * curvature;
          const midY = (p.y + n.y) * 0.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo(midX, midY, n.x, n.y);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.09 + spineBoost * 0.18) * connectAlpha})`;
          ctx.lineWidth = lineWidth * (0.52 + spineBoost * 0.36 + connectAlpha * 0.16);
          ctx.stroke();
        }
        if (row < rows && col < cols && (row + col) % 2 === 0 && meshConnect > 0.35) {
          const d = nodes[indexAt(row + 1, col + 1)];
          const hue = (p.hue + d.hue) / 2;
          const [r, g, b] = hslToRgb(hue, 0.58, 0.48);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(d.x, d.y);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.08 * connectAlpha})`;
          ctx.lineWidth = lineWidth * (0.38 + connectAlpha * 0.2);
          ctx.stroke();
        }
        if (meshConnect > 0.95 && col + 2 <= cols && row < rows) {
          const d2 = nodes[indexAt(row + 1, col + 2)];
          const hue = (p.hue + d2.hue) / 2;
          const [r, g, b] = hslToRgb(hue, 0.52, 0.5);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo((p.x + d2.x) * 0.5, (p.y + d2.y) * 0.5 - cellH * 0.18, d2.x, d2.y);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.05 * (meshConnect - 0.7) * 1.4})`;
          ctx.lineWidth = lineWidth * 0.38;
          ctx.stroke();
        }
      }
    }

    // Draw glowing nodes
    for (const node of nodes) {
      const pulse = 1 + Math.sin(t * speed * 2 + node.x * 0.01 + node.y * 0.01) * 0.3;
      const nodeR = lineWidth * (1 + meshNodeSize * 4) * pulse;
      const [r, g, b] = hslToRgb(node.hue, 0.8, 0.6);
      const grad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, nodeR);
      grad.addColorStop(0, `rgba(${r},${g},${b},${opacity})`);
      grad.addColorStop(0.5, `rgba(${r},${g},${b},${opacity * 0.4})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.beginPath();
      ctx.arc(node.x, node.y, nodeR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }, [speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, meshSize, meshJitter, meshSkew, meshPulse, meshConnect, meshNodeSize]);

  // Circuit: traces with component symbols and signal flow
  const renderCircuit = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const sx = cw * (1 - scale) / 2;
    const w = cw * scale;
    const sy = ch * (1 - scale) / 2;
    const h = ch * scale;
    const cols = Math.max(3, circuitDense);
    const rows = Math.max(3, Math.round(cols * (h / w)));
    const cellW = w / cols;
    const cellH = h / rows;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = sx + (col + 0.5) * cellW;
        const y = sy + (row + 0.5) * cellH;
        const hue = (hexToHue(primaryColor) + ((row + col) / (rows + cols)) * hueRange) % 360;
        const [r, g, b] = hslToRgb(hue, 0.7, 0.5);
        const pulse = 0.5 + Math.sin(t * speed * (1 + circuitPulse) + row * 0.7 + col * 0.5) * 0.5;

        // Horizontal trace with better routing
        if (col < cols - 1) {
          const nx = sx + (col + 1.5) * cellW;
          const cornerAmt = circuitCorner;
          ctx.beginPath();
          ctx.moveTo(x, y);
          if (cornerAmt > 0.3 && (row + col) % 3 === 0) {
            const midX = (x + nx) / 2;
            const stepY = cellH * 0.3 * (row % 2 === 0 ? 1 : -1);
            ctx.lineTo(midX, y);
            ctx.lineTo(midX, y + stepY);
            ctx.lineTo(midX + cellW * 0.15, y + stepY);
            ctx.lineTo(midX + cellW * 0.15, y);
            ctx.lineTo(nx, y);
          } else if (cornerAmt > 0.15 && (row + col) % 2 === 1) {
            const detour = cellH * 0.15 * cornerAmt * (row % 2 === 0 ? 1 : -1);
            ctx.lineTo(x + cellW * 0.3, y);
            ctx.lineTo(x + cellW * 0.4, y + detour);
            ctx.lineTo(x + cellW * 0.6, y + detour);
            ctx.lineTo(x + cellW * 0.7, y);
            ctx.lineTo(nx, y);
          } else {
            ctx.lineTo(nx, y);
          }
          // Glow
          if (circuitGlow > 0.1) {
            ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * circuitGlow * pulse * 0.2})`;
            ctx.lineWidth = lineWidth * circuitThick * 4;
            ctx.stroke();
          }
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.3 + pulse * 0.5)})`;
          ctx.lineWidth = lineWidth * circuitThick;
          ctx.stroke();

          // Signal flow dots along horizontal traces
          if (circuitSignal > 0.1) {
            const signalPos = ((t * speed * circuitSignal * 2 + row * 0.3 + col * 0.5) % 1 + 1) % 1;
            const sigX = x + (nx - x) * signalPos;
            const sigR = lineWidth * 1.8 * circuitSignal;
            const grad = ctx.createRadialGradient(sigX, y, 0, sigX, y, sigR * 3);
            grad.addColorStop(0, `rgba(${r},${g},${b},${opacity * 0.95})`);
            grad.addColorStop(0.4, `rgba(${r},${g},${b},${opacity * 0.4})`);
            grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
            ctx.beginPath();
            ctx.arc(sigX, y, sigR * 3, 0, Math.PI * 2);
            ctx.fillStyle = grad;
            ctx.fill();
          }
        }

        // Vertical trace
        if (row < rows - 1 && (row + col) % 2 === 0) {
          const ny = sy + (row + 1.5) * cellH;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, ny);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.4 * pulse})`;
          ctx.lineWidth = lineWidth * circuitThick * 0.8;
          ctx.stroke();

          // Signal on vertical
          if (circuitSignal > 0.1 && (row + col) % 4 === 0) {
            const sp = ((t * speed * circuitSignal * 1.5 + col * 0.7) % 1 + 1) % 1;
            const sigY2 = y + (ny - y) * sp;
            ctx.beginPath();
            ctx.arc(x, sigY2, lineWidth * 1.2 * circuitSignal, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${r},${g},${b},${opacity * 0.85})`;
            ctx.fill();
          }
        }

        // Component symbols
        if (circuitComponent > 0.1) {
          const compPulse = Math.sin(t * speed * 0.5 + row * col) * 0.5 + 0.5;

          // Capacitor (two parallel lines)
          if ((row + col) % 5 === 1 && col < cols - 1) {
            const capX = x + cellW * 0.5;
            const capS = cellW * 0.08 * circuitComponent;
            const [cr2, cg2, cb2] = hslToRgb((hue + 60) % 360, 0.8, 0.6);
            ctx.beginPath();
            ctx.moveTo(capX - capS, y - capS * 1.5);
            ctx.lineTo(capX - capS, y + capS * 1.5);
            ctx.moveTo(capX + capS, y - capS * 1.5);
            ctx.lineTo(capX + capS, y + capS * 1.5);
            ctx.strokeStyle = `rgba(${cr2},${cg2},${cb2},${opacity * 0.7 * compPulse})`;
            ctx.lineWidth = lineWidth * circuitThick * 0.8;
            ctx.stroke();
          }

          // Resistor (zigzag)
          if ((row + col) % 5 === 3 && col < cols - 1) {
            const resX = x + cellW * 0.3;
            const resW = cellW * 0.4;
            const resH = cellH * 0.06 * circuitComponent;
            const [rr2, rg2, rb2] = hslToRgb((hue + 120) % 360, 0.75, 0.55);
            ctx.beginPath();
            ctx.moveTo(resX, y);
            const zigs = 4;
            for (let z = 0; z < zigs; z++) {
              const zFrac = (z + 0.5) / zigs;
              const dir = z % 2 === 0 ? 1 : -1;
              ctx.lineTo(resX + zFrac * resW, y + dir * resH);
            }
            ctx.lineTo(resX + resW, y);
            ctx.strokeStyle = `rgba(${rr2},${rg2},${rb2},${opacity * 0.6 * compPulse})`;
            ctx.lineWidth = lineWidth * circuitThick * 0.6;
            ctx.stroke();
          }

          // Diode triangle
          if ((row + col) % 7 === 0 && row < rows - 1) {
            const dSize = cellW * 0.06 * circuitComponent;
            const [dr, dg, db] = hslToRgb((hue + 180) % 360, 0.7, 0.58);
            ctx.beginPath();
            ctx.moveTo(x - dSize, y + cellH * 0.3 - dSize);
            ctx.lineTo(x + dSize, y + cellH * 0.3);
            ctx.lineTo(x - dSize, y + cellH * 0.3 + dSize);
            ctx.closePath();
            ctx.strokeStyle = `rgba(${dr},${dg},${db},${opacity * 0.5 * compPulse})`;
            ctx.lineWidth = lineWidth * circuitThick * 0.5;
            ctx.stroke();
          }
        }

        // Nodes
        if (circuitNode > 0.1 && (row + col) % 2 === 0) {
          ctx.beginPath();
          ctx.arc(x, y, lineWidth * circuitNode * 2 * (0.8 + pulse * 0.2), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r},${g},${b},${opacity * (0.5 + pulse * 0.3)})`;
          ctx.fill();
        }
      }
    }
  }, [speed, lineWidth, primaryColor, hueRange, opacity, scale, circuitDense, circuitCorner, circuitGlow, circuitNode, circuitPulse, circuitThick, circuitSignal, circuitComponent]);

  const renderRipple = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const lines = Math.max(8, rippleFreq * 2);
    const stepX = 10;
    for (let i = 0; i < lines; i++) {
      const yf = i / (lines - 1);
      const yBase = yf * ch;
      const hue = (hexToHue(primaryColor) + yf * hueRange + 20) % 360;
      const [r, g, b] = hslToRgb(hue, 0.66, 0.56);
      ctx.beginPath();
      for (let x = 0; x <= cw; x += stepX) {
        let y = yBase;
        for (let s = 0; s < rippleSources; s++) {
          const sx2 = cw * (0.2 + (s / Math.max(1, rippleSources - 1)) * 0.6);
          const sy2 = ch * (0.25 + Math.sin(t * speed * 0.3 + s) * 0.2);
          const d = Math.hypot(x - sx2, yBase - sy2);
          y += Math.sin(d * 0.04 * rippleFreq - t * speed * (0.8 + rippleSpeed2)) * (8 + 24 * rippleInterference) * Math.exp(-d * 0.0025 * (0.6 + rippleDecay));
        }
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.25 + rippleThick * 0.55)})`;
      ctx.lineWidth = Math.max(0.8, lineWidth * (0.55 + rippleThick * 0.9));
      ctx.stroke();
    }
  }, [speed, lineWidth, primaryColor, hueRange, opacity, rippleSources, rippleFreq, rippleDecay, rippleSpeed2, rippleThick, rippleInterference]);

  // Chain: interlocking 3D chain links with multiple columns
  const renderChain2 = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const columns = Math.max(1, Math.floor(threads / 6));
    const sy = ch * (1 - scale) / 2;
    const h = ch * scale;
    const areaW = cw * scale;
    const areaX = cw * (1 - scale) / 2;
    const linkCount = Math.max(3, chainLinks2);
    const linkH = h / linkCount;
    const baseRx = areaW * 0.08 * chainSize2;

    for (let col = 0; col < columns; col++) {
      const colX = areaX + (col + 1) * areaW / (columns + 1);
      const colPhase = col * 1.7;

      // Two passes: back links first, then front links for interlocking
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < linkCount; i++) {
          const isBack = i % 2 === 0;
          if ((pass === 0) !== isBack) continue;

          const frac = i / Math.max(1, linkCount - 1);
          const y = sy + i * linkH + linkH / 2;
          const hue = (hexToHue(primaryColor) + frac * hueRange + col * 40) % 360;
          const [r, g, b] = hslToRgb(hue, 0.72, 0.55);
          const sway = Math.sin(t * speed + i * 0.8 + colPhase) * cw * 0.028 * chainSway2;
          const isVertical = i % 2 === 0;

          ctx.save();
          ctx.translate(colX + sway, y);
          if (!isVertical) ctx.rotate(Math.PI * 0.06);

          const rx = isVertical ? baseRx : baseRx * 0.82;
          const ry = isVertical ? linkH * 0.31 : linkH * 0.4;
          const strokeAlpha = opacity * (isBack ? 0.52 : 0.86);
          const strokeWidth = lineWidth * (0.9 + chainWeight2 * 0.65);

          if (chainDepth > 0.05) {
            const off = chainDepth * 1.8;
            ctx.beginPath();
            ctx.ellipse(off, off, rx, ry, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(0,0,0,${opacity * chainDepth * (isBack ? 0.17 : 0.11)})`;
            ctx.lineWidth = strokeWidth * 1.05;
            ctx.stroke();
          }

          if (chainGlow > 0.05 && !isBack) {
            ctx.beginPath();
            ctx.ellipse(0, 0, rx + 2.4, ry + 2.4, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * chainGlow * 0.08})`;
            ctx.lineWidth = strokeWidth * 1.9;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${r},${g},${b},${strokeAlpha})`;
          ctx.lineWidth = strokeWidth;
          ctx.lineCap = 'round';
          ctx.stroke();

          if (!isBack && chainDepth > 0.08) {
            const [hr2, hg2, hb2] = hslToRgb(hue, 0.5, 0.78);
            ctx.beginPath();
            ctx.ellipse(-rx * 0.07, -ry * 0.06, rx * 0.82, ry * 0.82, -0.24, -Math.PI * 0.52, -0.12);
            ctx.strokeStyle = `rgba(${hr2},${hg2},${hb2},${opacity * chainDepth * 0.22})`;
            ctx.lineWidth = Math.max(0.5, strokeWidth * 0.36);
            ctx.stroke();
          }

          ctx.restore();
        }
      }
    }
  }, [threads, speed, lineWidth, primaryColor, hueRange, opacity, scale, chainLinks2, chainSize2, chainSway2, chainWeight2, chainDepth, chainGlow]);

const renderNest = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const cx = cw / 2, cy = ch / 2;
    const baseSize = Math.min(cw, ch) * scale * 0.9;
    const hue = hexToHue(primaryColor);
    const n = budgetCount(Math.max(3, Math.round(nestCopies)), budget, 3, Math.max(3, Math.round(nestCopies)));
    const sides = Math.max(3, Math.round(nestSides));
    const TWO_PI = Math.PI * 2;

    // Springy easing helper
    const sp = (v: number, ten = 0.35) => Math.sin(v) + ten * Math.sin(v * 2.618) * Math.exp(-Math.abs(v) * 0.25);

    for (let i = n - 1; i >= 0; i--) {
      const frac = i / Math.max(1, n - 1);

      // Progressive shrink
      const shrinkScale = 1 - frac * nestShrink * 0.8;
      // Breathing animation
      const breath = 1 + nestBreathe * 0.12 * sp(t * speed * nestPhase * 1.5 + frac * 6);
      const r = baseSize * 0.5 * shrinkScale * breath;

      // Rotation offset per level
      const rot = frac * nestRotOff * Math.PI + t * speed * 0.3;

      // Spread: subtle sine-driven XY offset
      const sx = sp(frac * TWO_PI * 2 + t * speed * 0.5, 0.2) * baseSize * nestSpread * 0.12;
      const sy = sp(frac * TWO_PI * 3 + t * speed * 0.4, 0.2) * baseSize * nestSpread * 0.1;

      // Depth perspective
      const perspScale = 1 - nestDepth * frac * 0.3;

      // Color: gradient across copies
      const colorHue = (hue + frac * hueRange + 360) % 360;
      const lightness = 0.44 + (1 - frac) * 0.16 + nestGlow * (1 - frac) * 0.16;
      const alpha = opacity * (0.22 + (1 - frac) * 0.78);
      const [cr, cg, cb] = hslToRgb(colorHue, 0.7, lightness);

      ctx.save();
      ctx.translate(cx + sx, cy + sy);
      ctx.rotate(rot);
      ctx.scale(perspScale, perspScale);

      // Draw polygon with Path2D
      const p = new Path2D();
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TWO_PI;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (s === 0) p.moveTo(px, py); else p.lineTo(px, py);
      }
      p.closePath();

      if (nestDepth > 0.08) {
        ctx.save();
        ctx.translate(baseSize * nestDepth * 0.01, baseSize * nestDepth * 0.012);
        ctx.strokeStyle = `rgba(0,0,0,${opacity * nestDepth * 0.12 * (0.5 + frac * 0.5)})`;
        ctx.lineWidth = lineWidth * (0.48 + (1 - frac) * 0.68);
        ctx.stroke(p);
        ctx.restore();
      }

      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${alpha})`;
      ctx.lineWidth = lineWidth * (0.48 + (1 - frac) * 0.72);
      ctx.stroke(p);

      // Optional fill with very low opacity for depth
      if (nestGlow > 0.1) {
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha * nestGlow * (0.035 + (1 - frac) * 0.04)})`;
        ctx.fill(p, 'evenodd');
      }

      if (nestGlow > 0.12 && i < Math.max(3, Math.round(n * 0.18))) {
        const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.12);
        halo.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha * nestGlow * 0.08})`);
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.12, 0, TWO_PI);
        ctx.fill();
      }

      ctx.restore();
    }
  }, [speed, opacity, primaryColor, hueRange, lineWidth, scale, nestCopies, nestSides, nestShrink, nestRotOff, nestBreathe, nestPhase, nestSpread, nestGlow, nestDepth]);

const renderCradle = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const baseHue = hexToHue(primaryColor);
  const anchors = [
    { x: sx + w * 0.12, y: sy + h * 0.18 + Math.sin(t * speed * 0.42) * h * 0.03 },
    { x: sx + w * 0.34, y: sy + h * 0.08 + Math.cos(t * speed * 0.36 + 0.6) * h * 0.025 },
    { x: sx + w * 0.68, y: sy + h * 0.1 + Math.sin(t * speed * 0.3 + 1.7) * h * 0.024 },
    { x: sx + w * 0.88, y: sy + h * 0.22 + Math.cos(t * speed * 0.34 + 1.2) * h * 0.032 },
    { x: sx + w * 0.78, y: sy + h * 0.82 + Math.sin(t * speed * 0.4 + 0.9) * h * 0.028 },
    { x: sx + w * 0.22, y: sy + h * 0.86 + Math.cos(t * speed * 0.38 + 2.4) * h * 0.024 },
  ];
  const interior = [
    { x: sx + w * 0.38 + Math.sin(t * speed * 0.48) * w * 0.03, y: sy + h * 0.34 + Math.cos(t * speed * 0.42) * h * 0.025 },
    { x: sx + w * 0.6 + Math.cos(t * speed * 0.45 + 0.4) * w * 0.028, y: sy + h * 0.46 + Math.sin(t * speed * 0.38 + 0.7) * h * 0.03 },
    { x: sx + w * 0.46 + Math.sin(t * speed * 0.4 + 1.1) * w * 0.022, y: sy + h * 0.64 + Math.cos(t * speed * 0.36 + 1.4) * h * 0.026 },
  ];
  const nodes = [...anchors, ...interior];
  const links: Array<[number, number, number]> = [
    [0, 6, 1], [6, 1, -1], [1, 7, 1], [7, 2, -1], [2, 7, 1], [7, 3, -1],
    [0, 8, -1], [8, 4, 1], [4, 7, -1], [5, 8, 1], [5, 6, -1], [6, 7, 1],
    [7, 8, -1], [6, 3, 1], [2, 8, -1],
  ];

  for (let i = 0; i < links.length; i++) {
    const [aIdx, bIdx, dir] = links[i];
    const a = nodes[aIdx];
    const b = nodes[bIdx];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bow = dir * h * (0.02 + tension * 0.025) + Math.sin(t * speed * 0.52 + i * 0.6) * h * 0.012 * curvature;
    const midX = (a.x + b.x) * 0.5 + nx * bow;
    const midY = (a.y + b.y) * 0.5 + ny * bow;
    const hue = (baseHue + i * (hueRange / Math.max(1, links.length)) + 8) % 360;
    const [r, g, b2] = hslToRgb(hue, 0.72, 0.58);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(midX, midY, b.x, b.y);
    ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.34})`;
    ctx.lineWidth = lineWidth * (0.72 + (i % 3 === 0 ? 0.22 : 0));
    ctx.stroke();
  }

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const hue = (baseHue + i * 18) % 360;
    const [r, g, b] = hslToRgb(hue, 0.78, 0.6);
    ctx.beginPath();
    ctx.arc(n.x, n.y, Math.max(1.6, lineWidth * (i < anchors.length ? 0.9 : 1.2)), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${r},${g},${b},${opacity * (i < anchors.length ? 0.44 : 0.86)})`;
    ctx.fill();
  }
}, [speed, lineWidth, primaryColor, hueRange, opacity, scale, tension, curvature]);

const renderSpindle = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const spindles = Math.max(1, Math.min(2, 1 + Math.round(complexity * 0.14)));
  const strands = Math.max(4, Math.round(4 + density * 0.08));
  const steps = 150;
  const baseHue = hexToHue(primaryColor);

  for (let sIdx = 0; sIdx < spindles; sIdx++) {
    const axisX = sx + ((sIdx + 1) / (spindles + 1)) * w;
    const topY = sy + h * 0.08;
    const bottomY = sy + h * 0.92;
    const spindleR = Math.min(w / (spindles + 1) * 0.12, h * 0.12) * (0.9 + curvature * 0.2);
    ctx.beginPath();
    ctx.moveTo(axisX, topY);
    ctx.lineTo(axisX, bottomY);
    ctx.strokeStyle = `rgba(255,255,255,${opacity * 0.08})`;
    ctx.lineWidth = Math.max(0.5, lineWidth * 0.42);
    ctx.stroke();

    for (let pass = 0; pass < 2; pass++) {
      for (let strand = 0; strand < strands; strand++) {
        const strandPhase = strand * (Math.PI * 2 / strands) + sIdx * 0.8;
        const hue = (baseHue + sIdx * 22 + strand * (hueRange / Math.max(1, strands)) + 10) % 360;
        const [r, g, b] = hslToRgb(hue, 0.74, 0.58 - strand * 0.01);
        for (let step = 0; step < steps; step++) {
          const f1 = step / steps;
          const f2 = (step + 1) / steps;
          const a1 = f1 * Math.PI * 2 * (2.6 + tension * 1.6) + t * speed * 1.4 + strandPhase;
          const a2 = f2 * Math.PI * 2 * (2.6 + tension * 1.6) + t * speed * 1.4 + strandPhase;
          const front = Math.cos((a1 + a2) * 0.5) > 0;
          if ((pass === 1) !== front) continue;

          const bulge1 = 0.2 + Math.pow(Math.sin(f1 * Math.PI), 0.72) * 0.86;
          const bulge2 = 0.2 + Math.pow(Math.sin(f2 * Math.PI), 0.72) * 0.86;
          const pinch1 = 1 - 0.42 * Math.exp(-Math.pow((f1 - 0.52) / 0.18, 2));
          const pinch2 = 1 - 0.42 * Math.exp(-Math.pow((f2 - 0.52) / 0.18, 2));
          const r1 = spindleR * bulge1 * pinch1;
          const r2 = spindleR * bulge2 * pinch2;
          const x1 = axisX + Math.sin(a1) * r1;
          const x2 = axisX + Math.sin(a2) * r2;
          const y1 = topY + f1 * (bottomY - topY);
          const y2 = topY + f2 * (bottomY - topY);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (front ? 0.88 : 0.18)})`;
          ctx.lineWidth = lineWidth * (front ? 1.16 : 0.62);
          ctx.stroke();
        }
      }
    }
  }
}, [speed, lineWidth, primaryColor, hueRange, opacity, scale, complexity, density, tension, curvature]);

const renderTensile = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const cols = Math.max(4, Math.round(4 + threads * 0.16));
  const rows = Math.max(4, Math.round(4 + complexity * 0.22));
  const baseHue = hexToHue(primaryColor);
  const points: { x: number; y: number; hue: number }[][] = [];

  for (let row = 0; row <= rows; row++) {
    const line: { x: number; y: number; hue: number }[] = [];
    const yf = row / Math.max(1, rows);
    for (let col = 0; col <= cols; col++) {
      const xf = col / Math.max(1, cols);
      const saddle = ((xf - 0.5) * (xf - 0.5) - (yf - 0.5) * (yf - 0.5)) * h * (0.3 + tension * 0.12);
      const wind = Math.sin(t * speed * 0.42 + xf * Math.PI * 2 + yf * Math.PI * 1.4) * h * 0.018 * curvature;
      line.push({
        x: sx + xf * w + Math.sin(yf * Math.PI * 2 + t * speed * 0.22) * w * 0.012 * curvature,
        y: sy + h * 0.16 + yf * h * 0.62 + saddle + wind,
        hue: (baseHue + (xf * 0.65 + yf * 0.35) * hueRange) % 360,
      });
    }
    points.push(line);
  }

  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = points[row][col];
      const b = points[row][col + 1];
      const [r, g, b2] = hslToRgb((a.hue + b.hue) * 0.5, 0.68, 0.56);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + h * 0.01 * curvature, b.x, b.y);
      ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.2})`;
      ctx.lineWidth = Math.max(0.35, lineWidth * 0.4);
      ctx.stroke();
    }
  }

  for (let col = 0; col <= cols; col++) {
    for (let row = 0; row < rows; row++) {
      const a = points[row][col];
      const b = points[row + 1][col];
      const [r, g, b2] = hslToRgb((a.hue + b.hue) * 0.5 + 14, 0.66, 0.54);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) * 0.5 + w * 0.006 * curvature, (a.y + b.y) * 0.5, b.x, b.y);
      ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.18})`;
      ctx.lineWidth = Math.max(0.35, lineWidth * 0.38);
      ctx.stroke();
    }
  }

  const corners = [points[0][0], points[0][cols], points[rows][0], points[rows][cols]];
  for (const c of corners) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(2, lineWidth * 1.1), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${opacity * 0.2})`;
    ctx.fill();
  }
}, [threads, speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, complexity, tension]);

const renderVeil = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const strands = Math.max(20, Math.round(20 + threads * 0.7));
  const rodY = sy + h * 0.1;
  const baseHue = hexToHue(primaryColor);

  ctx.beginPath();
  ctx.moveTo(sx, rodY);
  ctx.lineTo(sx + w, rodY);
  ctx.strokeStyle = `rgba(255,255,255,${opacity * 0.08})`;
  ctx.lineWidth = Math.max(0.5, lineWidth * 0.45);
  ctx.stroke();

  for (let i = 0; i < strands; i++) {
    const frac = strands <= 1 ? 0.5 : i / (strands - 1);
    const pleat = Math.sin(frac * Math.PI * (5 + density * 0.08) + t * speed * 0.22) * w * 0.01 * (0.8 + tension);
    const drift = Math.sin(frac * Math.PI * 2.8 + t * speed * 0.82) * w * 0.05 * curvature;
    const topX = sx + frac * w + pleat;
    const hemY = sy + h * (0.78 + 0.05 * Math.sin(frac * Math.PI * 2 + t * speed * 0.3));
    const bottomX = sx + frac * w + drift;
    const ctrl1X = topX + drift * 0.22;
    const ctrl1Y = sy + h * 0.34;
    const ctrl2X = bottomX - drift * 0.18;
    const ctrl2Y = sy + h * 0.58;
    const hue = (baseHue + frac * hueRange + 8) % 360;
    const [r, g, b] = hslToRgb(hue, 0.66, 0.58);
    ctx.beginPath();
    ctx.moveTo(topX, rodY);
    ctx.bezierCurveTo(ctrl1X, ctrl1Y, ctrl2X, ctrl2Y, bottomX, hemY);
    ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.09 + (1 - Math.abs(frac - 0.5) * 2) * 0.14)})`;
    ctx.lineWidth = Math.max(0.35, lineWidth * 0.34);
    ctx.stroke();
  }

  ctx.beginPath();
  for (let i = 0; i < strands; i++) {
    const frac = strands <= 1 ? 0.5 : i / (strands - 1);
    const bottomX = sx + frac * w + Math.sin(frac * Math.PI * 2.8 + t * speed * 0.82) * w * 0.05 * curvature;
    const hemY = sy + h * (0.78 + 0.05 * Math.sin(frac * Math.PI * 2 + t * speed * 0.3));
    if (i == 0) ctx.moveTo(bottomX, hemY);
    else ctx.lineTo(bottomX, hemY);
  }
  ctx.strokeStyle = `rgba(255,255,255,${opacity * 0.08})`;
  ctx.lineWidth = Math.max(0.4, lineWidth * 0.32);
  ctx.stroke();
}, [threads, speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, density, tension]);

const renderSling = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const layers = Math.max(3, Math.min(5, 2 + Math.round(complexity * 0.18)));
  const baseHue = hexToHue(primaryColor);
  const centerX = sx + w * 0.5 + Math.sin(t * speed * 0.32) * w * 0.03 * curvature;

  for (let layer = 0; layer < layers; layer++) {
    const lf = layers <= 1 ? 0 : layer / (layers - 1);
    const leftX = sx + w * (0.12 + lf * 0.12);
    const rightX = sx + w * (0.88 - lf * 0.12);
    const topY = sy + h * (0.16 + lf * 0.08);
    const sag = h * (0.18 + lf * 0.08) * (0.84 + (1 - tension) * 0.4);
    const lowY = topY + sag;
    const hue = (baseHue + lf * hueRange + layer * 10) % 360;
    const [r, g, b] = hslToRgb(hue, 0.72, 0.57);

    for (let band = 0; band < 3; band++) {
      const off = (band - 1) * lineWidth * 1.5;
      ctx.beginPath();
      ctx.moveTo(leftX, topY + off);
      ctx.quadraticCurveTo(centerX, lowY + off, rightX, topY + off);
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.22 + (1 - lf) * 0.18)})`;
      ctx.lineWidth = Math.max(0.45, lineWidth * (0.38 + (1 - lf) * 0.18));
      ctx.stroke();
    }

    if (layer < layers - 1) {
      const nextLf = (layer + 1) / Math.max(1, layers - 1);
      const nextLowY = sy + h * (0.16 + nextLf * 0.08) + h * (0.18 + nextLf * 0.08) * (0.84 + (1 - tension) * 0.4);
      ctx.beginPath();
      ctx.moveTo(centerX, lowY);
      ctx.lineTo(centerX, (lowY + nextLowY) * 0.5);
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.18})`;
      ctx.lineWidth = Math.max(0.4, lineWidth * 0.34);
      ctx.stroke();
    }
  }

  ctx.beginPath();
  ctx.arc(centerX, sy + h * 0.76, Math.max(5, lineWidth * 3.8), 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${opacity * 0.14})`;
  ctx.fill();
}, [speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, complexity, tension]);

const renderTracer = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const hubs = Math.max(4, Math.min(7, 3 + Math.round(complexity * 0.22)));
  const baseHue = hexToHue(primaryColor);
  const points = Array.from({ length: hubs }, (_, i) => {
    const frac = hubs <= 1 ? 0.5 : i / (hubs - 1);
    return {
      x: sx + w * (0.12 + frac * 0.76),
      y: sy + h * (0.22 + (0.5 + 0.5 * Math.sin(i * 1.6 + t * speed * 0.26)) * 0.46),
      hue: (baseHue + frac * hueRange + i * 8) % 360,
    };
  });

  const pointOnPolyline = (poly: { x: number; y: number }[], progress: number) => {
    const segments: number[] = [];
    let total = 0;
    for (let i = 0; i < poly.length - 1; i++) {
      const len = Math.hypot(poly[i + 1].x - poly[i].x, poly[i + 1].y - poly[i].y);
      segments.push(len);
      total += len;
    }
    let dist = progress * total;
    for (let i = 0; i < segments.length; i++) {
      if (dist <= segments[i]) {
        const segT = segments[i] === 0 ? 0 : dist / segments[i];
        return {
          x: poly[i].x + (poly[i + 1].x - poly[i].x) * segT,
          y: poly[i].y + (poly[i + 1].y - poly[i].y) * segT,
        };
      }
      dist -= segments[i];
    }
    return poly[poly.length - 1];
  };

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const elbowX = a.x + (b.x - a.x) * (0.36 + 0.1 * Math.sin(t * speed * 0.34 + i));
    const midY = (a.y + b.y) * 0.5 + Math.sin(t * speed * 0.42 + i * 0.7) * h * 0.04 * curvature;
    const route = [
      { x: a.x, y: a.y },
      { x: elbowX, y: a.y },
      { x: elbowX, y: midY },
      { x: b.x, y: midY },
      { x: b.x, y: b.y },
    ];
    const [r, g, b2] = hslToRgb((a.hue + b.hue) * 0.5, 0.7, 0.56);
    ctx.beginPath();
    ctx.moveTo(route[0].x, route[0].y);
    for (let j = 1; j < route.length; j++) ctx.lineTo(route[j].x, route[j].y);
    ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.26})`;
    ctx.lineWidth = lineWidth * 0.86;
    ctx.stroke();

    const branchDir = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(route[2].x, route[2].y);
    ctx.lineTo(route[2].x + w * 0.08, route[2].y + branchDir * h * 0.08);
    ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.12})`;
    ctx.lineWidth = Math.max(0.35, lineWidth * 0.42);
    ctx.stroke();

    for (let pulse = 0; pulse < 2; pulse++) {
      const p = pointOnPolyline(route, ((t * speed * 0.58) + i * 0.14 + pulse * 0.34) % 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.3, lineWidth * 0.82), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${r},${g},${b2},${opacity * 0.92})`;
      ctx.fill();
    }
  }

  for (const hub of points) {
    const [r, g, b] = hslToRgb(hub.hue, 0.78, 0.6);
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, Math.max(1.8, lineWidth * 1.08), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${r},${g},${b},${opacity * 0.88})`;
    ctx.fill();
  }
}, [speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, complexity]);

  const renderTether = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const sx = cw * (1 - scale) / 2;
    const sy = ch * (1 - scale) / 2;
    const w = cw * scale;
    const h = ch * scale;
    const anchors = [
      { x: sx + w * 0.08, y: sy + h * 0.12 },
      { x: sx + w * 0.92, y: sy + h * 0.16 },
      { x: sx + w * 0.18, y: sy + h * 0.9 },
      { x: sx + w * 0.82, y: sy + h * 0.88 },
    ];
    const pods = Math.max(4, Math.round(4 + complexity * 0.5));
    const baseHue = hexToHue(primaryColor);

    for (let i = 0; i < pods; i++) {
      const xf = pods <= 1 ? 0.5 : i / (pods - 1);
      const px = sx + w * (0.2 + xf * 0.6) + Math.sin(t * speed * 0.55 + i * 1.1) * w * 0.07 * curvature;
      const py = sy + h * (0.28 + (0.5 + 0.5 * Math.sin(i * 1.4 + t * speed * 0.42)) * 0.38);
      const hue = (baseHue + xf * hueRange + i * 12) % 360;
      const [r, g, b] = hslToRgb(hue, 0.72, 0.58);
      const podR = Math.max(3.5, lineWidth * 2.4 + xf * 3);

      for (let a = 0; a < anchors.length; a++) {
        const anchor = anchors[a];
        const midX = (px + anchor.x) * 0.5 + (a % 2 === 0 ? -1 : 1) * w * 0.04 * (0.5 + tension);
        const midY = (py + anchor.y) * 0.5 - h * 0.05 * curvature;
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.quadraticCurveTo(midX, midY, px, py);
        ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (a < 2 ? 0.18 : 0.28)})`;
        ctx.lineWidth = Math.max(0.45, lineWidth * (a < 2 ? 0.46 : 0.7));
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(px, py, podR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${r},${g},${b},${opacity * 0.18})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, podR * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${r},${g},${b},${opacity * 0.92})`;
      ctx.fill();
    }
  }, [speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, complexity, tension]);

const renderChaplet = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const nodes = Math.max(5, Math.min(8, 4 + Math.round(complexity * 0.16)));
  const baseHue = hexToHue(primaryColor);
  const hubs = Array.from({ length: nodes }, (_, i) => {
    const frac = nodes <= 1 ? 0.5 : i / (nodes - 1);
    return {
      x: sx + w * (0.14 + frac * 0.72),
      y: sy + h * (0.5 + Math.sin(frac * Math.PI * (1.5 + curvature * 0.8) + t * speed * 0.26) * 0.18),
    };
  });

  for (let i = 0; i < hubs.length - 1; i++) {
    const a = hubs[i];
    const b = hubs[i + 1];
    const hue = (baseHue + i * (hueRange / Math.max(1, hubs.length - 1)) + 8) % 360;
    const [r, g, b2] = hslToRgb(hue, 0.68, 0.56);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + h * 0.05 * tension, b.x, b.y);
    ctx.strokeStyle = `rgba(${r},${g},${b2},${opacity * 0.2})`;
    ctx.lineWidth = Math.max(0.45, lineWidth * 0.46);
    ctx.stroke();
  }

  for (let i = 0; i < hubs.length; i++) {
    const hub = hubs[i];
    const hue = (baseHue + i * (hueRange / Math.max(1, hubs.length)) + 12) % 360;
    const [r, g, b] = hslToRgb(hue, 0.74, 0.58);
    const petals = 5 + (i % 3);
    const ringR = Math.min(w, h) * (0.032 + (i % 2) * 0.004);
    for (let petal = 0; petal < petals; petal++) {
      const angle = (petal / petals) * Math.PI * 2 + t * speed * 0.18 * (i % 2 === 0 ? 1 : -1);
      const px = hub.x + Math.cos(angle) * ringR * 0.7;
      const py = hub.y + Math.sin(angle) * ringR * 0.7;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, ringR * 0.64, ringR * 0.26, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.34})`;
      ctx.lineWidth = Math.max(0.35, lineWidth * 0.36);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, Math.max(1.5, lineWidth * 0.92), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${r},${g},${b},${opacity * 0.74})`;
    ctx.fill();
  }
}, [speed, curvature, lineWidth, primaryColor, hueRange, opacity, scale, complexity, tension]);

const renderPylon = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
  const sx = cw * (1 - scale) / 2;
  const sy = ch * (1 - scale) / 2;
  const w = cw * scale;
  const h = ch * scale;
  const pylons = Math.max(2, Math.min(3, 1 + Math.round(complexity * 0.14) + (w > h ? 1 : 0)));
  const deckY = sy + h * 0.74;
  const baseHue = hexToHue(primaryColor);

  ctx.beginPath();
  ctx.moveTo(sx + w * 0.08, deckY);
  ctx.quadraticCurveTo(sx + w * 0.5, deckY + h * 0.02 * (1 - tension), sx + w * 0.92, deckY);
  ctx.strokeStyle = `rgba(255,255,255,${opacity * 0.12})`;
  ctx.lineWidth = Math.max(0.8, lineWidth * 0.62);
  ctx.stroke();

  for (let i = 0; i < pylons; i++) {
    const frac = pylons <= 1 ? 0.5 : i / (pylons - 1);
    const px = sx + w * (0.2 + frac * 0.6);
    const topY = sy + h * (0.18 + Math.sin(t * speed * 0.22 + i) * 0.02);
    const hue = (baseHue + frac * hueRange + 12) % 360;
    const [r, g, b] = hslToRgb(hue, 0.72, 0.56);

    ctx.beginPath();
    ctx.moveTo(px - w * 0.01, deckY);
    ctx.lineTo(px - w * 0.004, topY);
    ctx.lineTo(px + w * 0.004, topY);
    ctx.lineTo(px + w * 0.01, deckY);
    ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * 0.46})`;
    ctx.lineWidth = lineWidth * 0.92;
    ctx.stroke();

    const stays = 5;
    for (let s = 0; s < stays; s++) {
      const sf = stays <= 1 ? 0.5 : s / (stays - 1);
      const leftX = px - w * (0.08 + sf * 0.16);
      const rightX = px + w * (0.08 + sf * 0.16);
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(leftX, deckY);
      ctx.moveTo(px, topY);
      ctx.lineTo(rightX, deckY);
      ctx.strokeStyle = `rgba(${r},${g},${b},${opacity * (0.18 + (1 - sf) * 0.1)})`;
      ctx.lineWidth = Math.max(0.35, lineWidth * 0.34);
      ctx.stroke();
    }
  }
}, [speed, lineWidth, primaryColor, hueRange, opacity, scale, complexity, tension]);

  const getLegacyNovaParams = useCallback(() => {
    const rays = Math.max(4, Math.min(28, Math.round(threads)));
    const radius = clamp(0.14 + scale * 0.38, 0.12, 0.52);
    const stroke = clamp(lineWidth, 0.6, 6);
    const symmetry = Math.max(2, Math.min(16, Math.round(2 + complexity * 2.3)));
    const stackLayers = Math.max(1, Math.min(8, Math.round(1 + complexity * 1.2)));
    const hueShift = Math.max(10, hueRange * 0.85);
    const innerRadius = clamp(0.02 + tension * 0.12, 0, 0.3);
    const waveAmp = clamp(curvature * 0.28, 0, 0.5);
    const waveFreq = clamp(density * 0.9, 1, 12);
    return {
      rays,
      speed,
      radius,
      stroke,
      symmetry,
      stackLayers,
      hueShift,
      primaryColor,
      opacity,
      innerRadius,
      waveAmp,
      waveFreq,
    };
  }, [threads, speed, scale, lineWidth, complexity, hueRange, tension, curvature, density, primaryColor, opacity]);

  const renderNovaBurst = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const burstCurvature = 0.08 + curvature * 0.35;
    const burstTaper = 0.08 + tension * 0.45;
    const burstRayFlare = 0.05 + curvature * 0.22;
    const burstRayStretch = 0.8 + scale * 0.8;

    for (let layer = 0; layer < p.stackLayers; layer++) {
      const layerT = t + layer * 0.5;
      const hue = (hexToHue(p.primaryColor) + layer * p.hueShift) % 360;
      const [r, g, b] = hslToRgb(hue, 0.7, 0.55);
      ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * (1 - layer * 0.15)})`;
      ctx.lineCap = 'round';

      for (let i = 0; i < p.rays; i++) {
        const angle = (i / p.rays) * Math.PI * 2 + layerT * p.speed;
        const rInner = maxR * p.innerRadius + Math.sin(layerT * p.speed * 3 + i) * maxR * 0.05;
        const wave = Math.sin(i * p.waveFreq + layerT * p.speed * 2) * maxR * p.waveAmp;
        const rOuter = maxR * (0.5 + layer * 0.15) * burstRayStretch + wave;

        const taperMult = 1 - burstTaper * 0.5;
        const flareMult = 1 + burstRayFlare * Math.sin(layerT * p.speed + i * 0.5);
        ctx.lineWidth = p.stroke * (1 - layer * 0.2) * taperMult * flareMult;

        ctx.beginPath();
        ctx.moveTo(cx + rInner * Math.cos(angle), cy + rInner * Math.sin(angle));
        const curveFactor = burstCurvature;
        const midAngle = angle + Math.sin(layerT * p.speed + i * 0.7) * curveFactor;
        const midR = (rInner + rOuter) / 2 + Math.sin(layerT * p.speed * 1.5 + i) * maxR * 0.1;
        ctx.quadraticCurveTo(
          cx + midR * Math.cos(midAngle),
          cy + midR * Math.sin(midAngle),
          cx + rOuter * Math.cos(angle + Math.sin(layerT * p.speed + i) * curveFactor * 0.5),
          cy + rOuter * Math.sin(angle + Math.sin(layerT * p.speed + i) * curveFactor * 0.5),
        );
        ctx.stroke();
      }
    }
  }, [getLegacyNovaParams, curvature, tension, scale]);

  const renderNovaKaleid = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const kaleidDetail = 0.8 + complexity * 0.25;
    const kaleidMirrorBlend = tension * 0.6;
    const kaleidSegOffset = twist * 0.5;
    const kaleidDepth = 0.8 + curvature * 1.1;

    for (let layer = 0; layer < p.stackLayers; layer++) {
      const hue = (hexToHue(p.primaryColor) + layer * p.hueShift) % 360;
      const [r, g, b] = hslToRgb(hue, 0.75, 0.5);
      const segCount = Math.max(1, Math.floor(p.symmetry * kaleidDepth));
      for (let seg = 0; seg < segCount; seg++) {
        const baseAngle = (seg / segCount) * Math.PI * 2 + t * p.speed * 0.2 + kaleidSegOffset * seg;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(baseAngle);
        if (seg % 2 === 1) ctx.scale(1 - kaleidMirrorBlend * 0.3, -1);
        ctx.beginPath();
        const points = Math.max(8, Math.floor(p.rays * kaleidDetail));
        for (let i = 0; i <= points; i++) {
          const frac = i / points;
          const r1 = maxR * (p.innerRadius + frac * (0.3 + layer * 0.12));
          const angle = frac * ((Math.PI * 2) / p.symmetry);
          const wave = Math.sin(frac * p.waveFreq * Math.PI + t * p.speed + layer) * maxR * p.waveAmp * frac;
          const x = (r1 + wave) * Math.cos(angle);
          const y = (r1 + wave) * Math.sin(angle);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * (1 - layer * 0.12)})`;
        ctx.lineWidth = p.stroke * (1 - layer * 0.15);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [getLegacyNovaParams, complexity, tension, twist, curvature]);

  const renderNovaStarburst = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const starPoints = Math.max(4, Math.round(4 + density * 0.8));
    const starInner = clamp(0.22 + tension * 0.45, 0.1, 0.8);
    const starSpin = 0.2 + twist * 0.55;
    const starLayers = Math.max(1, Math.min(6, Math.round(1 + complexity)));
    const starDetail = clamp(0.2 + curvature * 0.75, 0, 1);
    const starGlow = clamp(0.2 + curvature * 0.55, 0, 1);

    if (starGlow > 0.05) {
      const glowR = maxR * 1.05;
      const baseHue = hexToHue(p.primaryColor);
      const [gr, gg, gb] = hslToRgb(baseHue, 0.7, 0.5);
      const glowGrad = ctx.createRadialGradient(cx, cy, glowR * 0.7, cx, cy, glowR);
      glowGrad.addColorStop(0, 'rgba(0,0,0,0)');
      glowGrad.addColorStop(0.5, `rgba(${gr},${gg},${gb},${p.opacity * starGlow * 0.15})`);
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
      ctx.fillStyle = glowGrad;
      ctx.fill();
    }

    for (let lay = 0; lay < starLayers; lay++) {
      const lf = lay / Math.max(1, starLayers);
      const layerR = maxR * (0.3 + lf * 0.7);
      const rot = t * p.speed * starSpin * (lay % 2 === 0 ? 1 : -1) + lay * 0.5;
      const hue = (hexToHue(p.primaryColor) + lf * p.hueShift * 3) % 360;
      const [cr, cg, cb] = hslToRgb(hue, 0.8, 0.55);
      ctx.beginPath();
      for (let i = 0; i <= starPoints * 2; i++) {
        const a = (i / (starPoints * 2)) * Math.PI * 2 + rot;
        const r = i % 2 === 0 ? layerR : layerR * starInner;
        const wobble = 1 + Math.sin(t * p.speed * 2 + i * 0.7 + lay) * 0.05;
        const x = cx + Math.cos(a) * r * wobble;
        const y = cy + Math.sin(a) * r * wobble;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      if (starGlow > 0.05) {
        ctx.shadowColor = `rgba(${cr},${cg},${cb},${starGlow * 0.5})`;
        ctx.shadowBlur = p.stroke * 6 * starGlow;
      }
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * 0.2 * (1 - lf * 0.5)})`;
      ctx.lineWidth = p.stroke * 4;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * (0.5 + (1 - lf) * 0.4)})`;
      ctx.lineWidth = p.stroke * (1.8 - lf * 0.6);
      ctx.stroke();
      if (starDetail > 0.1) {
        for (let i = 0; i < starPoints; i++) {
          const a = (i / starPoints) * Math.PI * 2 + rot;
          const outerR = layerR * (1 + Math.sin(t * p.speed + i) * 0.03);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * outerR * 0.5, cy + Math.sin(a) * outerR * 0.5);
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * 0.15})`;
          ctx.lineWidth = p.stroke * 0.5;
          ctx.stroke();
        }
      }
    }
  }, [getLegacyNovaParams, density, tension, twist, complexity, curvature]);

  const renderNovaSunburst = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const sunburstRayLength = 0.72 + scale * 0.45;
    const sunburstFlare = curvature * 0.28;
    const sunburstStagger = tension * 0.5;
    const maxR = Math.min(cw, ch) * p.radius * sunburstRayLength;
    for (let layer = 0; layer < p.stackLayers; layer++) {
      const hue = (hexToHue(p.primaryColor) + layer * p.hueShift) % 360;
      const [r, g, b] = hslToRgb(hue, 0.75, 0.55);
      for (let i = 0; i < p.rays; i++) {
        const stagger = i * sunburstStagger;
        const angle = (i / p.rays) * Math.PI * 2 + t * p.speed + stagger;
        const rInner = maxR * p.innerRadius;
        const flare = Math.sin(t * p.speed * 2 + i) * maxR * sunburstFlare;
        const rOuter = maxR + flare;
        ctx.beginPath();
        ctx.moveTo(cx + rInner * Math.cos(angle), cy + rInner * Math.sin(angle));
        ctx.lineTo(cx + rOuter * Math.cos(angle), cy + rOuter * Math.sin(angle));
        ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * (1 - layer * 0.12)})`;
        ctx.lineWidth = p.stroke * (1 - layer * 0.15);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }, [getLegacyNovaParams, scale, curvature, tension]);

  const renderNovaOrbit = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const orbitCount = Math.max(2, Math.round(1 + complexity * 1.2));
    const orbitEccentricity = clamp(0.2 + tension * 0.5, 0, 0.8);
    const orbitSpeed2 = 0.2 + p.speed * 0.7;
    const orbitSize = clamp(0.2 + curvature * 0.55, 0.1, 1);

    for (let i = 0; i < orbitCount; i++) {
      const of = i / orbitCount;
      const orbitR = maxR * (0.15 + of * 0.85);
      const tiltAngle = (i / orbitCount) * Math.PI + t * p.speed * 0.1;
      const hue = (hexToHue(p.primaryColor) + of * p.hueShift * 3) % 360;
      const [cr, cg, cb] = hslToRgb(hue, 0.78, 0.55);
      ctx.beginPath();
      const segs = 72;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const rx = orbitR;
        const ry = orbitR * (1 - orbitEccentricity);
        const px = Math.cos(a) * rx;
        const py = Math.sin(a) * ry;
        const cosT = Math.cos(tiltAngle);
        const sinT = Math.sin(tiltAngle);
        const x = cx + px * cosT - py * sinT;
        const y = cy + px * sinT + py * cosT;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * 0.15})`;
      ctx.lineWidth = p.stroke * 2.5;
      ctx.stroke();
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * (0.25 + (1 - of) * 0.35)})`;
      ctx.lineWidth = p.stroke * 0.8;
      ctx.stroke();

      const planetAngle = t * p.speed * orbitSpeed2 * (1 + i * 0.3) + i * Math.PI * 0.7;
      const rx = orbitR;
      const ry = orbitR * (1 - orbitEccentricity);
      const ppx = Math.cos(planetAngle) * rx;
      const ppy = Math.sin(planetAngle) * ry;
      const cosT2 = Math.cos(tiltAngle);
      const sinT2 = Math.sin(tiltAngle);
      const planetX = cx + ppx * cosT2 - ppy * sinT2;
      const planetY = cy + ppx * sinT2 + ppy * cosT2;
      const planetR = maxR * orbitSize * 0.08 * (1 + (1 - of) * 0.5);
      const gGrad = ctx.createRadialGradient(planetX, planetY, 0, planetX, planetY, planetR * 3);
      gGrad.addColorStop(0, `rgba(${cr},${cg},${cb},${p.opacity * 0.4})`);
      gGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(planetX, planetY, planetR * 3, 0, Math.PI * 2);
      ctx.fillStyle = gGrad;
      ctx.fill();
      const pGrad = ctx.createRadialGradient(planetX - planetR * 0.3, planetY - planetR * 0.3, 0, planetX, planetY, planetR);
      pGrad.addColorStop(0, `rgba(255,255,255,${p.opacity * 0.9})`);
      pGrad.addColorStop(0.5, `rgba(${cr},${cg},${cb},${p.opacity * 0.8})`);
      pGrad.addColorStop(1, `rgba(${cr},${cg},${cb},${p.opacity * 0.3})`);
      ctx.beginPath();
      ctx.arc(planetX, planetY, planetR, 0, Math.PI * 2);
      ctx.fillStyle = pGrad;
      ctx.fill();
    }
  }, [getLegacyNovaParams, complexity, tension, curvature]);

  const renderNovaPrism = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const prismDispersion = 35 + hueRange * 1.2;
    const prismAngle = curvature * 0.26;
    const prismBands = Math.max(3, Math.round(3 + complexity * 1.2));
    const prismBlur = 0.06 + tension * 0.18;

    for (let band = 0; band < prismBands; band++) {
      const hue = (hexToHue(p.primaryColor) + (band / prismBands) * prismDispersion) % 360;
      const [r, g, b] = hslToRgb(hue, 0.8, 0.55);
      for (let i = 0; i < p.rays; i++) {
        const angle = (i / p.rays) * Math.PI * 2 + t * p.speed + band * prismAngle;
        const bandOffset = (band / prismBands) * maxR * 0.15;
        const rInner = maxR * p.innerRadius + bandOffset;
        const rOuter = maxR * (0.4 + band * 0.1) + bandOffset + Math.sin(t * p.speed + band) * maxR * 0.05;
        ctx.beginPath();
        ctx.moveTo(cx + rInner * Math.cos(angle), cy + rInner * Math.sin(angle));
        ctx.lineTo(cx + rOuter * Math.cos(angle), cy + rOuter * Math.sin(angle));
        ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * (1 - band * 0.08)})`;
        ctx.lineWidth = p.stroke * (1 - prismBlur * band);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }, [getLegacyNovaParams, hueRange, curvature, complexity, tension]);

  const renderNovaRipple = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const ringFreq = Math.max(3, Math.round(3 + density * 1.6));
    const ringDecay = clamp(0.05 + tension * 0.28, 0.02, 0.4);
    const ringPhase = 0.2 + curvature * 1.6;
    const ringAmp = clamp(0.2 + curvature * 0.7, 0.1, 1);

    for (let ring = 0; ring < ringFreq; ring++) {
      const phase = (t * p.speed * 0.5 + ring * ringPhase) % (Math.PI * 2);
      const ringR = maxR * (p.innerRadius + (ring / ringFreq) * 0.8);
      const decay = Math.exp(-ring * ringDecay);
      const wave = Math.sin(phase) * maxR * ringAmp * decay;
      const alpha = p.opacity * decay * (0.5 + 0.5 * Math.sin(phase));
      ctx.beginPath();
      const segments = p.symmetry * 16;
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const rr = ringR + wave * Math.cos(angle * 2);
        const x = cx + rr * Math.cos(angle);
        const y = cy + rr * Math.sin(angle);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const [r, g, b] = hslToRgb((hexToHue(p.primaryColor) + ring * 15) % 360, 0.7, 0.55);
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.lineWidth = p.stroke;
      ctx.stroke();
    }
  }, [getLegacyNovaParams, density, tension, curvature]);

  const renderNovaAurora = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const auroraWaves = Math.max(2, Math.round(2 + complexity * 1.4));
    const auroraDrift = 0.25 + p.speed * 1.2;
    const auroraHeight = clamp(0.15 + scale * 0.45, 0.1, 0.8);
    const auroraShimmer = clamp(0.15 + curvature * 1.1, 0, 2);
    const baseHue = hexToHue(p.primaryColor);

    for (let wave = 0; wave < auroraWaves; wave++) {
      const waveFrac = wave / auroraWaves;
      const yBase = ch * (0.2 + waveFrac * auroraHeight);
      const hue = (baseHue + waveFrac * p.hueShift * 2 + wave * 30) % 360;
      const [r, g, b] = hslToRgb(hue, 0.8, 0.5);

      for (let layer = 0; layer < p.stackLayers; layer++) {
        const layerOff = layer * 0.3;
        ctx.beginPath();
        const steps = 52;
        for (let i = 0; i <= steps; i++) {
          const xFrac = i / steps;
          const x = xFrac * cw;
          const drift = Math.sin(xFrac * Math.PI * 3 + t * p.speed * auroraDrift + wave * 1.5 + layerOff) * ch * 0.08;
          const shimmer = Math.sin(xFrac * Math.PI * 8 + t * p.speed * auroraShimmer * 3 + wave * 2.3) * ch * 0.02;
          const y = yBase + drift + shimmer + Math.cos(t * p.speed * 0.5 + wave * 0.7) * ch * 0.03;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(cw, ch);
        ctx.lineTo(0, ch);
        ctx.closePath();
        const gradient = ctx.createLinearGradient(0, yBase, 0, yBase + ch * 0.4);
        gradient.addColorStop(0, `rgba(${r},${g},${b},${p.opacity * 0.4 / (layer + 1)})`);
        gradient.addColorStop(0.5, `rgba(${r},${g},${b},${p.opacity * 0.15 / (layer + 1)})`);
        gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = gradient;
        ctx.fill();
      }

      ctx.beginPath();
      for (let i = 0; i <= 52; i++) {
        const xFrac = i / 52;
        const x = xFrac * cw;
        const drift = Math.sin(xFrac * Math.PI * 3 + t * p.speed * auroraDrift + wave * 1.5) * ch * 0.08;
        const shimmer = Math.sin(xFrac * Math.PI * 8 + t * p.speed * auroraShimmer * 3 + wave * 2.3) * ch * 0.02;
        const y = yBase + drift + shimmer + Math.cos(t * p.speed * 0.5 + wave * 0.7) * ch * 0.03;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * 0.7})`;
      ctx.lineWidth = p.stroke * 0.8;
      ctx.stroke();
    }
  }, [getLegacyNovaParams, complexity, scale, curvature]);

  const renderNovaVortex = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const arms = Math.max(2, Math.round(2 + complexity * 1.2));
    const vortexPull = clamp(0.2 + tension * 0.6, 0.1, 1);
    const vortexDepth = clamp(0.25 + curvature * 0.5, 0.1, 1);
    const vortexTwist = clamp(0.3 + twist * 1.4, 0.2, 2);

    for (let arm = 0; arm < arms; arm++) {
      const baseAngle = (arm / arms) * Math.PI * 2;
      const hue = (hexToHue(p.primaryColor) + (arm / arms) * p.hueShift * 2) % 360;
      const [cr, cg, cb] = hslToRgb(hue, 0.82, 0.55);
      ctx.beginPath();
      const steps = 120;
      for (let s = 0; s <= steps; s++) {
        const sf = s / steps;
        const r = maxR * (1 - sf) * (1 - vortexPull * sf * 0.5);
        const tw = sf * sf * vortexTwist * Math.PI * 6;
        const depthFade = 1 - sf * vortexDepth;
        const angle = baseAngle + tw + t * p.speed * (0.3 + sf * 0.7);
        const x = cx + Math.cos(angle) * r * depthFade;
        const y = cy + Math.sin(angle) * r * depthFade;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * 0.2})`;
      ctx.lineWidth = p.stroke * 4;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${p.opacity * 0.65})`;
      ctx.lineWidth = p.stroke * 1.5;
      ctx.stroke();
    }
  }, [getLegacyNovaParams, complexity, tension, curvature, twist]);

  const renderNovaStack = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const copies = budgetCount(Math.max(3, p.rays), budget, 3, Math.max(3, p.rays));
    const baseSize = maxR * 0.5;
    const hue0 = hexToHue(p.primaryColor);
    const stackSkew = clamp(curvature * 1.2, 0, 1);
    const stackShrink = clamp(0.008 + (1 - scale) * 0.05, 0, 0.1);
    const stackPhase = clamp(tension * 1.8, 0, 2);
    const stackSpread = clamp(0.25 + curvature * 0.8, 0, 1);
    const stackBounce = clamp(0.2 + twist * 0.8, 0, 1);
    const stackGlow = clamp(0.15 + curvature * 0.6, 0, 1);

    for (let i = copies - 1; i >= 0; i--) {
      const frac = i / Math.max(1, copies - 1);
      const sz = baseSize * (1 - frac * stackShrink * copies * 0.02);
      const twistAngle = frac * Math.PI * 2 * p.symmetry * 0.3 + t * p.speed * 0.5;
      const phaseOff = Math.sin(t * p.speed * 1.5 + frac * stackPhase * 8) * maxR * stackSpread * 0.3;
      const yOff = (frac - 0.5) * maxR * stackSpread * 0.8;
      const skewOff = Math.sin(frac * Math.PI + t * p.speed) * stackSkew * maxR * 0.15;
      const bounce = 1 + stackBounce * 0.08 * Math.sin(t * p.speed * 2.2 + frac * 6);
      ctx.save();
      ctx.translate(cx + phaseOff + skewOff, cy + yOff);
      ctx.rotate(twistAngle);
      ctx.scale(bounce, bounce);
      const hue = (hue0 + i * p.hueShift * 0.5) % 360;
      const [r, g, b] = hslToRgb(hue, 0.8, 0.55 + frac * 0.15);
      ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * (0.3 + 0.7 * (1 - frac))})`;
      ctx.lineWidth = p.stroke;
      if (stackGlow > 0.1) {
        ctx.shadowColor = `rgba(${r},${g},${b},${0.3 * stackGlow})`;
        ctx.shadowBlur = p.stroke * 3 * stackGlow;
      }
      ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }, [getLegacyNovaParams, curvature, scale, tension, twist]);

  const renderNovaMoire = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius;
    const grids = budgetCount(Math.max(2, Math.round(2 + complexity * 1.2)), budget, 2, Math.max(2, Math.round(2 + complexity * 1.2)));
    const sp = Math.max(4, budgetCount(density * 4 + 5, budget, 4, density * 4 + 5));
    const moireAngleOffset = clamp(0.1 + tension * 0.8, 0.05, 1);
    const moireDrift = clamp(0.1 + p.speed * 0.4, 0, 1);
    const moireCurve = clamp(curvature * 0.8, 0, 1);
    const moireRipple = clamp(0.12 + tension * 0.6, 0, 1);
    const moireSoftness = clamp(0.3 + curvature * 0.6, 0, 1);
    const hue0 = hexToHue(p.primaryColor);

    for (let g = 0; g < grids; g++) {
      const baseAngle = (g * Math.PI * moireAngleOffset) / grids + t * p.speed * moireDrift * 0.3;
      const cosA = Math.cos(baseAngle);
      const sinA = Math.sin(baseAngle);
      const lineCount = Math.ceil((maxR * 2.5) / sp);
      const gHue = (hue0 + g * p.hueShift * 2) % 360;
      const [r, gg, b] = hslToRgb(gHue, 0.7, 0.5);
      ctx.strokeStyle = `rgba(${r},${gg},${b},${p.opacity * (0.2 + moireSoftness * 0.25)})`;
      ctx.lineWidth = p.stroke * 0.8;
      ctx.shadowColor = `rgba(${r},${gg},${b},${0.2 * moireSoftness})`;
      ctx.shadowBlur = p.stroke * 2 * moireSoftness;
      ctx.beginPath();
      for (let i = -lineCount; i <= lineCount; i++) {
        const offset = i * sp;
        const bend = Math.sin(i * 0.25 + t * p.speed + g) * maxR * 0.08 * moireCurve;
        const ripple = Math.sin((i / lineCount) * Math.PI * 2 + t * p.speed * 1.5 + g) * maxR * 0.06 * moireRipple;
        const px = cx + cosA * (-maxR * 1.5 + bend) + sinA * (offset + ripple);
        const py = cy + sinA * (-maxR * 1.5 + bend) - cosA * (offset + ripple);
        const qx = cx + cosA * (maxR * 1.5 - bend) + sinA * (offset - ripple);
        const qy = cy + sinA * (maxR * 1.5 - bend) - cosA * (offset - ripple);
        ctx.moveTo(px, py);
        ctx.lineTo(qx, qy);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [getLegacyNovaParams, complexity, density, tension, curvature]);

  const renderNovaHarmonograph = useCallback((ctx: CanvasRenderingContext2D, cw: number, ch: number, t: number) => {
    const budget = getEffectBudget({ pixelCount: cw * ch });
    const p = getLegacyNovaParams();
    const cx = cw / 2;
    const cy = ch / 2;
    const maxR = Math.min(cw, ch) * p.radius * 0.4;
    const hue0 = hexToHue(p.primaryColor);
    const pendulums = Math.max(2, Math.min(5, Math.round(complexity)));
    const harmoRatio = 0.4 + tension * 0.8;
    const harmoDecay = 0.008 + (1 - curvature) * 0.05;
    const harmoPhase = tension * Math.PI * 2;
    const harmoCycles = budgetCount(Math.max(6, Math.round(10 + density * 2.2)), budget, 6, Math.max(6, Math.round(10 + density * 2.2)));
    const harmoTrails = Math.max(1, Math.min(5, Math.round(1 + curvature * 4)));
    const harmoSpread = clamp(0.25 + scale * 0.45, 0, 1);

    const freqs: number[] = [];
    const phases: number[] = [];
    for (let pn = 0; pn < pendulums; pn++) {
      freqs.push(1 + pn * harmoRatio);
      phases.push(harmoPhase * (pn + 1) + t * p.speed * 0.5);
    }

    const totalPoints = budgetCount(1000 + Math.floor(harmoCycles * 100), budget, 560, 1000 + Math.floor(harmoCycles * 100), 'floor');
    ctx.lineCap = 'round';
    for (let trail = 0; trail < harmoTrails; trail++) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < totalPoints; i++) {
        const frac = i / totalPoints;
        const tt = frac * Math.PI * 2 * Math.max(4, harmoCycles);
        const d = Math.exp(-harmoDecay * frac * 10 + trail * 0.3);
        let x = 0;
        let y = 0;
        for (let pn = 0; pn < pendulums; pn++) {
          const isX = pn % 2 === 0;
          const spread = (trail / Math.max(1, harmoTrails - 1) - 0.5) * harmoSpread * maxR * 0.35;
          const val = Math.sin(tt * freqs[pn] + phases[pn] + trail * 0.7) * d * maxR + spread * (isX ? 1 : -1);
          if (isX) x += val;
          else y += val;
        }
        if (pendulums % 2 === 1) {
          const last = pendulums - 1;
          const val = Math.sin(tt * freqs[last] + phases[last]) * d * maxR * 0.3;
          x += val * 0.5;
          y += val * 0.5;
        }
        const px = cx + x;
        const py = cy + y;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      const trailHue = (hue0 + trail * p.hueShift * 3) % 360;
      const [r, g, b] = hslToRgb(trailHue, 0.8, 0.55 + trail * 0.1);
      const trailAlpha = Math.max(0.15, 0.8 - trail * (0.55 / Math.max(1, harmoTrails - 1)));
      ctx.strokeStyle = `rgba(${r},${g},${b},${p.opacity * trailAlpha})`;
      ctx.lineWidth = p.stroke * Math.max(0.6, 1.6 - trail * (0.9 / Math.max(1, harmoTrails - 1)));
      ctx.shadowColor = `rgba(${r},${g},${b},0.3)`;
      ctx.shadowBlur = p.stroke * (2 + harmoSpread * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [getLegacyNovaParams, complexity, tension, curvature, density, scale]);

  // Animation loop
  useEffect(() => {
    if (!isAnimationVisible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx) return;

    let lastTs = 0;
    const animate = (ts: number) => {
      const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      if (isPlaying) timeRef.current += dt;
      const tRaw = timeRef.current;
      const phase = (tRaw * speed) % 1;
      const easedPhase = applyEasing(phase, easingPreset);
      const easedT = (Math.floor(tRaw * speed) + easedPhase) / speed;
      const t = easingPreset === 'linear' ? tRaw : easedT;
      const dpr = getInteractiveCanvasDpr();
      const cw = canvas.width / dpr; const ch = canvas.height / dpr;

      ctx.save(); ctx.scale(dpr, dpr);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, cw, ch);

      let clipped = false;
      try {
        ctx.save();
        clipped = true;
        clipThreadViewport(ctx, cw, ch);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        switch (threadType) {
          case 'loom': renderLoom(ctx, cw, ch, t); break;
          case 'spiral': renderSpiral(ctx, cw, ch, t); break;
          case 'stitch': renderStitch(ctx, cw, ch, t); break;
          case 'knot': renderKnot(ctx, cw, ch, t); break;
          case 'mesh': renderMesh(ctx, cw, ch, t); break;
          case 'circuit': renderCircuit(ctx, cw, ch, t); break;
          case 'topo': renderRipple(ctx, cw, ch, t); break;
          case 'chain': renderChain2(ctx, cw, ch, t); break;
          case 'nest': renderNest(ctx, cw, ch, t); break;
          case 'cradle': renderCradle(ctx, cw, ch, t); break;
          case 'spindle': renderSpindle(ctx, cw, ch, t); break;
          case 'tensile': renderTensile(ctx, cw, ch, t); break;
          case 'veil': renderVeil(ctx, cw, ch, t); break;
          case 'sling': renderSling(ctx, cw, ch, t); break;
          case 'tracer': renderTracer(ctx, cw, ch, t); break;
          case 'tether': renderTether(ctx, cw, ch, t); break;
          case 'chaplet': renderChaplet(ctx, cw, ch, t); break;
          case 'pylon': renderPylon(ctx, cw, ch, t); break;
          case 'burst': renderNovaBurst(ctx, cw, ch, t); break;
          case 'kaleid': renderNovaKaleid(ctx, cw, ch, t); break;
          case 'starburst': renderNovaStarburst(ctx, cw, ch, t); break;
          case 'sunburst': renderNovaSunburst(ctx, cw, ch, t); break;
          case 'orbit': renderNovaOrbit(ctx, cw, ch, t); break;
          case 'prism': renderNovaPrism(ctx, cw, ch, t); break;
          case 'ripple': renderNovaRipple(ctx, cw, ch, t); break;
          case 'aurora': renderNovaAurora(ctx, cw, ch, t); break;
          case 'vortex': renderNovaVortex(ctx, cw, ch, t); break;
          case 'stack': renderNovaStack(ctx, cw, ch, t); break;
          case 'moire': renderNovaMoire(ctx, cw, ch, t); break;
          case 'harmonograph': renderNovaHarmonograph(ctx, cw, ch, t); break;
          default: renderLoom(ctx, cw, ch, t); break;
        }
      } catch (error) {
        if (import.meta.env.DEV) console.warn('Thread render fallback:', error);
        ctx.strokeStyle = 'rgba(122, 233, 187, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cw * 0.2, ch * 0.2);
        ctx.lineTo(cw * 0.8, ch * 0.8);
        ctx.moveTo(cw * 0.8, ch * 0.2);
        ctx.lineTo(cw * 0.2, ch * 0.8);
        ctx.stroke();
      } finally {
        if (clipped) ctx.restore();
        renderThreadFinish(ctx, cw, ch);
      }
      ctx.restore();

      animFrameRef.current = requestAnimationFrame(animate);
    };
    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [
    isAnimationVisible,
    threadType,
    isPlaying,
    speed,
    easingPreset,
    renderLoom,
    renderSpiral,
    renderStitch,
    renderKnot,
    renderMesh,
    renderCircuit,
    renderRipple,
    renderChain2,
    renderNest,
    renderCradle,
    renderSpindle,
    renderTensile,
    renderVeil,
    renderSling,
    renderTracer,
    renderTether,
    renderChaplet,
    renderPylon,
    renderNovaBurst,
    renderNovaKaleid,
    renderNovaStarburst,
    renderNovaSunburst,
    renderNovaOrbit,
    renderNovaPrism,
    renderNovaRipple,
    renderNovaAurora,
    renderNovaVortex,
    renderNovaStack,
    renderNovaMoire,
    renderNovaHarmonograph,
    clipThreadViewport,
    renderThreadFinish,
  ]);

  const exportCanvas = async () => {
    const canvas = canvasRef.current;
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
          const a = document.createElement('a'); a.href = url; a.download = `thread-${threadType}.webm`; a.click();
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
    const dpr = getInteractiveCanvasDpr();
    const cw = canvas.width / dpr;
    const ch = canvas.height / dpr;
    const tRaw = timeRef.current;
    const phase = (tRaw * speed) % 1;
    const easedPhase = applyEasing(phase, easingPreset);
    const easedT = (Math.floor(tRaw * speed) + easedPhase) / speed;
    const t = easingPreset === 'linear' ? tRaw : easedT;

    let targetCanvas: HTMLCanvasElement = canvas;

    if (threadType === 'knot') {
      const exportScale = 2;
      const off = document.createElement('canvas');
      off.width = Math.round(cw * exportScale);
      off.height = Math.round(ch * exportScale);
      const octx = off.getContext('2d', { alpha: true, desynchronized: true });
      if (octx) {
        octx.scale(exportScale, exportScale);
        octx.fillStyle = bgColorRef.current;
        octx.fillRect(0, 0, cw, ch);
        renderKnot(octx, cw, ch, t);
        targetCanvas = off;
      }
    }

    const blob = await new Promise<Blob | null>((resolve) => targetCanvas.toBlob(resolve, mime, 0.98));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `thread-${threadType}.${exportFormat}`;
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

  const canvasGap = 14;
  const canvasLeftGap = 0;
  const panelWidth = 350;
  const canvasRightInset = panelOpen ? canvasGap + panelWidth + canvasGap : canvasGap;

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
        <canvas ref={canvasRef} style={{ borderRadius: canvasFormat !== 'full' ? '8px' : '0' }} />
        <CanvasGuideOverlay
          open={canvasDims.w > 0 && canvasDims.h > 0}
          frameWidth={canvasDims.w / getInteractiveCanvasDpr()}
          frameHeight={canvasDims.h / getInteractiveCanvasDpr()}
          accentColor={COLORS.accent}
          mode="type"
        />
      </div>

      <motion.div
        initial={{ x: panelOpen ? 0 : 380 }} animate={{ x: panelOpen ? 0 : 380 }}
        transition={{ duration: 0.4, ease: [0.34, 1.2, 0.64, 1] }}
        data-tool-panel="side"
        className="absolute right-[14px] top-[14px] w-[350px] rounded-squircle-xl shadow-xl overflow-hidden z-10 flex flex-col backdrop-blur-[20px]"
        style={{ backgroundColor: 'var(--surface-elevated-bg)', backdropFilter: 'var(--surface-elevated-filter)', WebkitBackdropFilter: 'var(--surface-elevated-filter)', border: '1px solid var(--surface-border-strong)', borderRadius: '28px', bottom: '70px', boxShadow: 'var(--shadow-elevated)' }}>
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
                    backgroundColor: isPlaying ? 'var(--accent-strong-bg)' : 'var(--accent-soft-bg)',
                    border: isPlaying ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--accent-soft-border)',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                  }}
                >
                  {isPlaying ? (
                    <Pause className="w-[15px] h-[15px]" style={{ color: COLORS.accent }} aria-hidden />
                  ) : (
                    <Play className="w-[15px] h-[15px]" style={{ color: 'var(--color-accent)' }} aria-hidden />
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
                <button type="button" aria-label={onTogglePreviewOnly ? "Hide panels for preview only mode" : panelOpen ? "Hide settings panel" : "Show settings panel"} title={onTogglePreviewOnly ? "Hide panels (F)" : panelOpen ? "Hide settings panel" : "Show settings panel"} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen(!panelOpen); }} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                  )}
                </button>
                {onClose && <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                  <X className="w-[15px] h-[15px]" style={{ color: COLORS.text }} aria-hidden />
                </button>}
              </div>
            </div>
            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {(['flow', 'nova', 'thread', 'form'] as const).map((tool) => (
                <button key={tool} onClick={() => tool !== 'thread' && onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'thread' ? 'var(--accent-strong-bg)' : 'transparent',
                    border: tool === 'thread' ? '1px solid var(--accent-surface-border)' : '1px solid transparent',
                    color: tool === 'thread' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif", fontWeight: 600, fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'thread' ? 'default' : 'pointer'
                  }}>{tool}</button>
              ))}
            </div>
          </div>

          {/* Pattern */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Pattern
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'var(--accent-ghost-bg)', border: '1px solid var(--accent-strong-bg)' }}>
                  <CalligraphAnimatedBounds as="span" wrapperAs="span" animation="snappy" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    {threadTypes.find((x) => x.id === threadType)?.label ?? threadType}
                  </CalligraphAnimatedBounds>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {threadTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => applyThreadEffectDefaults(t.id)}
                        data-effect-option="true"
                        aria-label={getThreadEffectDescription(t.id) ? `${t.label}: ${getThreadEffectDescription(t.id)}` : t.label}
                        aria-pressed={threadType === t.id}
                        className="px-[4px] py-[6px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor: threadType === t.id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                          border: threadType === t.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                          color: threadType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`thread-${t.id}`} label={t.label} description={getThreadEffectDescription(t.id) ?? 'Thread effect'} showPreview={false} />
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
                      backgroundColor: canvasFormat === id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                      border: canvasFormat === id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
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

          {/* Color + Easing */}
          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: COLORS.textMuted }}>Color</span>
            <div className="min-w-0">
              <SiteColorPicker label="Color" value={primaryColor} onChange={setPrimaryColor} hideLabel />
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
          </div>

          {/* Settings */}
          <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div key={threadType} layout initial={{ opacity: 0.72, scale: 0.995 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }} className="space-y-[12px]">
                {threadType === 'knot' && (
                  <>
                    <div className="space-y-[6px]">
                      <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Draw mode</p>
                      <div className="flex flex-wrap gap-[4px]">
                        {(['stroke', 'fill', 'mixed', 'kaleido'] as const).map((mode) => (
                          <button key={mode} type="button" onClick={() => setKnotDrawMode(mode)}
                            style={{
                              fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                              padding: '4px 8px', borderRadius: '6px',
                              backgroundColor: knotDrawMode === mode ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                              border: knotDrawMode === mode ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                              color: knotDrawMode === mode ? COLORS.accent : COLORS.text,
                              transition: 'all 0.2s ease',
                            }}>{mode}</button>
                        ))}
                      </div>
                    </div>
                    {knotDrawMode === 'mixed' && (
                      <CustomSlider label="blend" value={knotMixBlend} onValueChange={setKnotMixBlend} min={0.4} max={1} step={0.03} />
                    )}
                    {knotDrawMode === 'kaleido' && (
                      <>
                        <CustomSlider label="folds" value={knotKaleidoFolds} onValueChange={setKnotKaleidoFolds} min={4} max={16} step={1} />
                        <CustomSlider label="spin" value={knotKaleidoSpin} onValueChange={setKnotKaleidoSpin} min={0} max={0.4} step={0.01} />
                        <CustomSlider label="blend" value={knotMixBlend} onValueChange={setKnotMixBlend} min={0.4} max={1} step={0.03} />
                      </>
                    )}
                    <div className="space-y-[6px]">
                      <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Line shape</p>
                      <div className="flex flex-wrap gap-[4px]">
                        {(['smooth', 'sharp', 'triangle', 'quad', 'penta', 'hex'] as const).map((shape) => (
                          <button key={shape} type="button" onClick={() => setKnotLineShape(shape)}
                            style={{
                              fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                              padding: '4px 8px', borderRadius: '6px',
                              backgroundColor: knotLineShape === shape ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                              border: knotLineShape === shape ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                              color: knotLineShape === shape ? COLORS.accent : COLORS.text,
                              transition: 'all 0.2s ease',
                            }}>{shape}</button>
                        ))}
                      </div>
                    </div>
                    {knotLineShape !== 'smooth' && (
                      <CustomSlider label="vertices" value={knotShapeAmount} onValueChange={setKnotShapeAmount} min={0.05} max={0.5} step={0.02} />
                    )}
                  </>
                )}
                <CustomSlider label="threads" value={threads} onValueChange={setThreads} min={2} max={48} step={1} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={0.05} max={2} step={0.05} />
                <CustomSlider label="curvature" value={curvature} onValueChange={setCurvature} min={0} max={2} step={0.05} />
                <CustomSlider label="line width" value={lineWidth} onValueChange={setLineWidth} min={0.3} max={4} step={0.1} />
                <CustomSlider label="tension" value={tension} onValueChange={setTension} min={0} max={2} step={0.05} />
                <CustomSlider label="density" value={density} onValueChange={setDensity} min={2} max={16} step={1} />
                <CustomSlider label="scale" value={scale} onValueChange={setScale} min={0.3} max={1} step={0.05} />
                <CustomSlider label="complexity" value={complexity} onValueChange={setComplexity} min={1} max={8} step={0.5} />
                <CustomSlider label="twist" value={twist} onValueChange={setTwist} min={0} max={2} step={0.05} />
                <CustomSlider label="hue range" value={hueRange} onValueChange={setHueRange} min={0} max={180} step={5} />
                <CustomSlider label="opacity" value={opacity} onValueChange={setOpacity} min={0.1} max={1} step={0.05} />

                {threadType === 'loom' && (
                  <>
                    <CustomSlider label="weft ratio" value={loomWeftRatio} onValueChange={setLoomWeftRatio} min={0.3} max={1.2} step={0.05} />
                    <CustomSlider label="weft wave" value={loomWaveAmp} onValueChange={setLoomWaveAmp} min={0} max={0.2} step={0.01} />
                  </>
                )}

                {threadType === 'stitch' && (
                  <>
                    <CustomSlider label="cross gap" value={stitchCrossGap} onValueChange={setStitchCrossGap} min={1} max={6} step={1} />
                    <CustomSlider label="zig depth" value={stitchZigDepth} onValueChange={setStitchZigDepth} min={0} max={0.8} step={0.05} />
                  </>
                )}

                {threadType === 'knot' && (
                  <>
                    <div className="pt-[4px]" style={{ borderTop: `1px solid ${COLORS.border}` }}>
                      <p style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>Lissajous</p>
                      <div className="space-y-[8px]">
                        <CustomSlider label="A (freq X)" value={knotA} onValueChange={setKnotA} min={1} max={12} step={0.5} />
                        <CustomSlider label="B (freq Y)" value={knotB} onValueChange={setKnotB} min={1} max={12} step={0.5} />
                        <CustomSlider label="phase X" value={knotPhase} onValueChange={setKnotPhase} min={0} max={6.28} step={0.1} />
                        <CustomSlider label="phase Y" value={knotPhaseY} onValueChange={setKnotPhaseY} min={0} max={6.28} step={0.1} />
                        <CustomSlider label="spin" value={knotSpin} onValueChange={setKnotSpin} min={0} max={2} step={0.05} />
                      </div>
                    </div>
                    <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Layers</p>
                    <CustomSlider label="max parts" value={knotLayers} onValueChange={setKnotLayers} min={1} max={12} step={1} />
                    <CustomSlider label="layer spread" value={knotLayerSpread} onValueChange={setKnotLayerSpread} min={0.02} max={0.25} step={0.01} />
                    <CustomSlider label="line growth" value={knotLineGrowth} onValueChange={setKnotLineGrowth} min={0} max={0.6} step={0.02} />
                    <CustomSlider label="steps" value={knotSteps} onValueChange={setKnotSteps} min={8} max={60} step={2} />
                    <div className="space-y-[6px]">
                      <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Show part</p>
                      <div className="flex flex-wrap gap-[4px]">
                        <button type="button" onClick={() => setKnotShowPart(-1)}
                          style={{
                            fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                            padding: '4px 8px', borderRadius: '6px',
                            backgroundColor: knotShowPart === -1 ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                            border: knotShowPart === -1 ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                            color: knotShowPart === -1 ? COLORS.accent : COLORS.text,
                            transition: 'all 0.2s ease',
                          }}>All</button>
                        {Array.from({ length: Math.max(1, Math.min(Math.round(knotLayers), Math.min(12, Math.round(threads / 4)))) }, (_, i) => (
                          <button key={i} type="button" onClick={() => setKnotShowPart(i)}
                            style={{
                              fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                              padding: '4px 8px', borderRadius: '6px',
                              backgroundColor: knotShowPart === i ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                              border: knotShowPart === i ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                              color: knotShowPart === i ? COLORS.accent : COLORS.text,
                              transition: 'all 0.2s ease',
                            }}>{i + 1}</button>
                        ))}
                      </div>
                    </div>
                    <p style={{ fontFamily: FONT, color: COLORS.textMuted, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>Shape</p>
                    <CustomSlider label="wobble" value={knotWobble} onValueChange={setKnotWobble} min={0} max={0.2} step={0.005} />
                    <CustomSlider label="wobble freq" value={knotWobbleFreq} onValueChange={setKnotWobbleFreq} min={1} max={15} step={0.5} />
                    <CustomSlider label="harmonic" value={knotHarmonic} onValueChange={setKnotHarmonic} min={0} max={0.5} step={0.02} />
                    <CustomSlider label="harmonic ratio" value={knotHarmonicRatio} onValueChange={setKnotHarmonicRatio} min={1.5} max={4} step={0.25} />
                    <CustomSlider label="pinch" value={knotPinch} onValueChange={setKnotPinch} min={0} max={0.6} step={0.02} />
                    <CustomSlider label="pinch lobes" value={knotPinchLobes} onValueChange={setKnotPinchLobes} min={2} max={12} step={1} />
                    <CustomSlider label="radial mod" value={knotRadialMod} onValueChange={setKnotRadialMod} min={0} max={0.5} step={0.02} />
                    <CustomSlider label="radial freq" value={knotRadialFreq} onValueChange={setKnotRadialFreq} min={1} max={8} step={0.5} />
                    <CustomSlider label="asym X" value={knotAsymX} onValueChange={setKnotAsymX} min={0} max={0.4} step={0.02} />
                    <CustomSlider label="asym Y" value={knotAsymY} onValueChange={setKnotAsymY} min={0} max={0.4} step={0.02} />
                    <div className="flex items-center gap-[8px]">
                      <span style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.textMuted }}>close path</span>
                      <button type="button" onClick={() => setKnotClose(knotClose ? 0 : 1)}
                        style={{
                          padding: '4px 10px', borderRadius: '6px', fontFamily: FONT, fontSize: '14px',
                          backgroundColor: knotClose ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                          border: knotClose ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                          color: knotClose ? COLORS.accent : COLORS.text,
                        }}>{knotClose ? 'on' : 'off'}</button>
                    </div>
                  </>
                )}

                {threadType === 'mesh' && (
                  <>
                    <CustomSlider label="cells" value={meshSize} onValueChange={setMeshSize} min={3} max={16} step={1} />
                    <CustomSlider label="jitter" value={meshJitter} onValueChange={setMeshJitter} min={0} max={0.6} step={0.02} />
                    <CustomSlider label="skew" value={meshSkew} onValueChange={setMeshSkew} min={0} max={0.8} step={0.02} />
                    <CustomSlider label="pulse" value={meshPulse} onValueChange={setMeshPulse} min={0} max={1} step={0.05} />
                    <CustomSlider label="connect" value={meshConnect} onValueChange={setMeshConnect} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="node size" value={meshNodeSize} onValueChange={setMeshNodeSize} min={0} max={1} step={0.05} />
                  </>
                )}

                {threadType === 'spiral' && (
                  <>
                    <CustomSlider label="arms" value={spiralArms} onValueChange={setSpiralArms} min={2} max={10} step={1} />
                    <CustomSlider label="tightness" value={spiralTight} onValueChange={setSpiralTight} min={0.2} max={2} step={0.1} />
                    <CustomSlider label="grow" value={spiralGrow} onValueChange={setSpiralGrow} min={0.1} max={1} step={0.05} />
                    <CustomSlider label="fade" value={spiralFade} onValueChange={setSpiralFade} min={0} max={1} step={0.05} />
                    <CustomSlider label="rotate" value={spiralRotate} onValueChange={setSpiralRotate} min={0} max={1.5} step={0.1} />
                    <CustomSlider label="width" value={spiralWidth} onValueChange={setSpiralWidth} min={0.1} max={1.5} step={0.1} />
                  </>
                )}
                {threadType === 'circuit' && (
                  <>
                    <CustomSlider label="density" value={circuitDense} onValueChange={setCircuitDense} min={3} max={12} step={1} />
                    <CustomSlider label="corners" value={circuitCorner} onValueChange={setCircuitCorner} min={0} max={1} step={0.05} />
                    <CustomSlider label="glow" value={circuitGlow} onValueChange={setCircuitGlow} min={0} max={1} step={0.05} />
                    <CustomSlider label="nodes" value={circuitNode} onValueChange={setCircuitNode} min={0} max={1} step={0.05} />
                    <CustomSlider label="pulse" value={circuitPulse} onValueChange={setCircuitPulse} min={0} max={1} step={0.05} />
                    <CustomSlider label="thickness" value={circuitThick} onValueChange={setCircuitThick} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="signal" value={circuitSignal} onValueChange={setCircuitSignal} min={0} max={1} step={0.05} />
                    <CustomSlider label="components" value={circuitComponent} onValueChange={setCircuitComponent} min={0} max={1} step={0.05} />
                  </>
                )}
                {threadType === 'topo' && (
                  <>
                    <CustomSlider label="sources" value={rippleSources} onValueChange={setRippleSources} min={1} max={6} step={1} />
                    <CustomSlider label="contours" value={rippleFreq} onValueChange={setRippleFreq} min={3} max={16} step={1} />
                    <CustomSlider label="decay" value={rippleDecay} onValueChange={setRippleDecay} min={0.1} max={1} step={0.05} />
                    <CustomSlider label="speed" value={rippleSpeed2} onValueChange={setRippleSpeed2} min={0.1} max={2} step={0.1} />
                    <CustomSlider label="thickness" value={rippleThick} onValueChange={setRippleThick} min={0} max={1} step={0.05} />
                    <CustomSlider label="relief" value={rippleInterference} onValueChange={setRippleInterference} min={0} max={1} step={0.05} />
                  </>
                )}
                {threadType === 'chain' && (
                  <>
                    <CustomSlider label="links" value={chainLinks2} onValueChange={setChainLinks2} min={3} max={16} step={1} />
                    <CustomSlider label="size" value={chainSize2} onValueChange={setChainSize2} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="sway" value={chainSway2} onValueChange={setChainSway2} min={0} max={1} step={0.05} />
                    <CustomSlider label="weight" value={chainWeight2} onValueChange={setChainWeight2} min={0.2} max={1.5} step={0.05} />
                    <CustomSlider label="depth" value={chainDepth} onValueChange={setChainDepth} min={0} max={1} step={0.05} />
                    <CustomSlider label="glow" value={chainGlow} onValueChange={setChainGlow} min={0} max={1} step={0.05} />
                  </>
                )}
                {threadType === 'nest' && (
                  <>
                    <CustomSlider label="copies" value={nestCopies} onValueChange={setNestCopies} min={5} max={80} step={1} />
                    <CustomSlider label="sides" value={nestSides} onValueChange={setNestSides} min={3} max={8} step={1} />
                    <CustomSlider label="shrink" value={nestShrink} onValueChange={setNestShrink} min={0.2} max={1} step={0.05} />
                    <CustomSlider label="rotate off" value={nestRotOff} onValueChange={setNestRotOff} min={0} max={3} step={0.05} />
                    <CustomSlider label="breathe" value={nestBreathe} onValueChange={setNestBreathe} min={0} max={1} step={0.05} />
                    <CustomSlider label="phase" value={nestPhase} onValueChange={setNestPhase} min={0} max={2} step={0.1} />
                    <CustomSlider label="spread" value={nestSpread} onValueChange={setNestSpread} min={0} max={0.5} step={0.05} />
                    <CustomSlider label="glow" value={nestGlow} onValueChange={setNestGlow} min={0} max={1} step={0.05} />
                    <CustomSlider label="depth" value={nestDepth} onValueChange={setNestDepth} min={0} max={1} step={0.05} />
                  </>
                )}
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          {/* Presets */}
          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'var(--accent-ghost-bg)', border: '1px solid var(--accent-soft-border)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
              <CollapsibleTrigger className="w-full flex items-center justify-between px-[24px] py-[10px]">
                <div className="flex items-center gap-[8px]">
                  <span className="text-balance" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>Presets</span>
                  <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-strong-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{presets.length}</span>
                </div>
                <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-[8px] px-[24px] pb-[16px]">
                {showPresetInput ? (
                  <div className="flex gap-[4px]">
                    <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="name..." aria-label="Preset name" className="flex-1 px-[8px] py-[5px] rounded-squircle-sm outline-none text-[13px]"
                      style={{ backgroundColor: 'var(--panel-hover-strong-bg)', border: '1px solid var(--surface-border-strong)', color: COLORS.text, fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }} />
                    <button type="button" aria-label="Save preset" onClick={savePreset} className="px-[10px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                      <Save className="w-[12px] h-[12px]" aria-hidden /></button>
                    <button type="button" aria-label="Cancel" onClick={() => setShowPresetInput(false)} className="px-[8px] py-[5px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px' }}>
                      <X className="w-[12px] h-[12px]" aria-hidden /></button>
                  </div>
                ) : (
                  <button onClick={() => setShowPresetInput(true)} className="w-full px-[10px] py-[6px] rounded-squircle-sm transition-all flex items-center justify-center gap-[6px]"
                    style={{ backgroundColor: 'var(--accent-surface-bg)', border: '1px solid var(--accent-surface-border)', color: COLORS.accent, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }}>
                    <Save className="w-[12px] h-[12px]" /> Save current
                  </button>
                )}
                {presets.length > 0 ? (
                  <div className="space-y-[6px]">
                    {presets.map((p, i) => (
                      <div key={i} className="flex items-center gap-[6px] px-[8px] py-[5px] rounded-squircle-sm"
                        style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--panel-hover-strong-bg)' }}>
                        <span className="flex-1 truncate" style={{ fontFamily: FONT, fontSize: '14px', color: COLORS.text, fontFeatureSettings: FONT_FEATURES }}>{p.name}</span>
                        <span className="px-[4px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-surface-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>{p.type}</span>
                        <button type="button" aria-label={`Load preset ${p.name}`} onClick={() => loadPreset(p)} style={{ color: COLORS.accent }}><FolderOpen className="w-[12px] h-[12px]" aria-hidden /></button>
                        <button type="button" aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(i)} style={{ color: 'var(--color-text-faint)' }}><Trash2 className="w-[12px] h-[12px]" aria-hidden /></button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-[8px] py-[7px] rounded-squircle-md" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px dashed var(--surface-border-strong)', color: COLORS.textMuted, fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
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
          <button onClick={() => exportCanvas()} disabled={exportingVideo} className="flex-1 px-[12px] py-[6px] rounded-squircle-md flex items-center justify-center gap-[6px]"
            style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: COLORS.accent, fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: exportingVideo ? 'wait' : 'pointer', height: '28px', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', opacity: exportingVideo ? 0.7 : 1 }}>
            <Download className="w-[14px] h-[14px]" /> {exportingVideo ? `Recording ${Math.max(1, exportProgress.progress)}%` : 'Export'}
          </button>
          <div className="flex gap-[2px]">
            {(['png', 'jpg', 'mp4'] as const).map((f) => (
              <button key={f} onClick={() => setExportFormat(f)} className="px-[12px] py-[6px] rounded-squircle-md uppercase flex items-center justify-center"
                style={{
                  backgroundColor: exportFormat === f ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                  border: exportFormat === f ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                  color: exportFormat === f ? COLORS.accent : COLORS.text,
                  fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: 'pointer', height: '28px',
                  transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
                }}>{f}</button>
            ))}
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
