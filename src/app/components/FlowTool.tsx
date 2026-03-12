import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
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

interface FlowToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'flow' | 'nova' | 'thread' | 'form') => void;
  onTogglePreviewOnly?: () => void;
}

type FlowType = 'perlin' | 'curl' | 'vortex' | 'magnetic' | 'turbulence' | 'stream' | 'spiral' | 'hex' | 'attractor' | 'radial' | 'plasma' | 'drift';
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
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const flowTypes: { id: FlowType; label: string }[] = [
  { id: 'perlin', label: 'Perlin' },
  { id: 'curl', label: 'Curl' },
  { id: 'vortex', label: 'Vortex' },
  { id: 'magnetic', label: 'Magnetic' },
  { id: 'turbulence', label: 'Turbulence' },
  { id: 'stream', label: 'Stream' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'hex', label: 'Hex' },
  { id: 'attractor', label: 'Attractor' },
  { id: 'radial', label: 'Radial' },
  { id: 'plasma', label: 'Plasma' },
  { id: 'drift', label: 'Drift' },
];
const FLOW_EFFECT_DESCRIPTIONS: Partial<Record<FlowType, string>> = {
  perlin: 'Perlin-noise flow field',
  curl: 'Divergence-free curl noise motion',
  vortex: 'Swirling rotational attractors',
  magnetic: 'Pole-based push and pull vectors',
  turbulence: 'Layered noisy turbulence',
  stream: 'Directional stream with ripple drift',
  spiral: 'Spiral advection around center',
  hex: 'Hex-grid constrained field',
  attractor: 'Chaotic attractor trajectories',
  radial: 'Radial expansion and swirl',
  plasma: 'Wave-plasma vector synthesis',
  drift: 'Soft drift with curl perturbation',
};
const getFlowEffectDescription = (id: FlowType) => FLOW_EFFECT_DESCRIPTIONS[id];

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
function getEasingMotionGain(phase: number, preset: EasingPreset): number {
  if (preset === 'linear') return 1;
  const t = Math.max(0, Math.min(1, phase));
  const eps = 0.002;
  const left = applyEasing(Math.max(0, t - eps), preset);
  const right = applyEasing(Math.min(1, t + eps), preset);
  const slope = (right - left) / (2 * eps);
  return Math.max(0.42, Math.min(2.35, slope));
}
const EASING_LABELS: { id: EasingPreset; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeInOut', label: 'Ease in-out' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'elastic', label: 'Elastic' },
  { id: 'anticipate', label: 'Anticipate' },
  { id: 'quart', label: 'Quart' },
];

// Smooth noise
function noise2D(x: number, y: number): number {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const v00 = h(ix, iy); const v10 = h(ix + 1, iy);
  const v01 = h(ix, iy + 1); const v11 = h(ix + 1, iy + 1);
  return v00 * (1 - sx) * (1 - sy) + v10 * sx * (1 - sy) + v01 * (1 - sx) * sy + v11 * sx * sy;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function mixNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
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
    </div>
  );
}

interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  hue: number;
}

export function FlowTool({ onClose, onSwitchTool, onTogglePreviewOnly }: FlowToolProps) {
  const [flowType, setFlowType] = useState<FlowType>('perlin');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);
  const timeRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const [isPlaying, setIsPlaying] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'mp4'>('png');
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });
  const [easingPreset, setEasingPreset] = useState<EasingPreset>('linear');
  const [exportingVideo, setExportingVideo] = useState(false);
  const exportProgress = useTimedExportProgress(5000);
  const isAnimationVisible = useAnimationVisibility(containerRef);

  // Settings
  const [particleCount, setParticleCount] = useState(800);
  const [speed, setSpeed] = useState(2.0);
  const [noiseScale, setNoiseScale] = useState(0.003);
  const [trailLength, setTrailLength] = useState(0.92);
  const [lineWidth, setLineWidth] = useState(1.5);
  const [primaryColor, setPrimaryColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const bgColorRef = useRef(DEFAULT_STAGE_BG);
  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const [hueRange, setHueRange] = useState(40);
  const [fieldStrength, setFieldStrength] = useState(1.0);
  const [turbulence, setTurbulence] = useState(0.5);
  const [particleAlpha, setParticleAlpha] = useState(0.6);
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

  // Perlin specific
  const [perlinOctaves, setPerlinOctaves] = useState(3);
  const [perlinLacunarity, setPerlinLacunarity] = useState(2.0);
  const [perlinGain, setPerlinGain] = useState(0.5);

  // Curl specific
  const [curlDetail, setCurlDetail] = useState(1.0);
  const [curlRotation, setCurlRotation] = useState(0);

  // Vortex specific
  const [vortexCount, setVortexCount] = useState(3);
  const [vortexStrength, setVortexStrength] = useState(200);
  const [vortexDecay, setVortexDecay] = useState(0.5);
  const [vortexRadius, setVortexRadius] = useState(0.2);

  // Magnetic specific
  const [poleCount, setPoleCount] = useState(4);
  const [poleStrength, setPoleStrength] = useState(150);
  const [poleOrbitSpeed, setPoleOrbitSpeed] = useState(0.08);
  const [poleRepulsion, setPoleRepulsion] = useState(0);

  // Turbulence specific
  const [turbOctaves, setTurbOctaves] = useState(4);
  const [turbDecay, setTurbDecay] = useState(0.5);
  const [turbFreqShift, setTurbFreqShift] = useState(0);

  const previewBudget = useMemo(
    () => getEffectBudget({ pixelCount: Math.max(1, canvasDims.w * canvasDims.h) }),
    [canvasDims.h, canvasDims.w],
  );
  const budgetedParticleCount = useMemo(
    () => budgetCount(particleCount, previewBudget, 140, particleCount),
    [particleCount, previewBudget],
  );
  const budgetedPerlinOctaves = useMemo(
    () => budgetCount(perlinOctaves, previewBudget, 1, perlinOctaves),
    [perlinOctaves, previewBudget],
  );
  const budgetedTurbOctaves = useMemo(
    () => budgetCount(turbOctaves, previewBudget, 1, turbOctaves),
    [turbOctaves, previewBudget],
  );
  const budgetedVortexCount = useMemo(
    () => budgetCount(vortexCount, previewBudget, 1, vortexCount),
    [previewBudget, vortexCount],
  );
  const budgetedPoleCount = useMemo(
    () => budgetCount(poleCount, previewBudget, 1, poleCount),
    [poleCount, previewBudget],
  );

  // Stream specific (directional flow)
  const [streamAngle, setStreamAngle] = useState(0);
  const [streamDrift, setStreamDrift] = useState(0.3);
  const [streamRipple, setStreamRipple] = useState(0.15);

  // Spiral specific
  const [spiralSense, setSpiralSense] = useState(1);
  const [spiralTight, setSpiralTight] = useState(0.5);
  const [spiralDecay, setSpiralDecay] = useState(0.2);

  // Grid specific
  const [hexSize, setHexSize] = useState(80);
  const [hexTwist, setHexTwist] = useState(0.3);
  const [hexBlend, setHexBlend] = useState(0.5);

  // Attractor specific (Lorenz-like)
  const [attractorSigma, setAttractorSigma] = useState(10);
  const [attractorRho, setAttractorRho] = useState(28);
  const [attractorBeta, setAttractorBeta] = useState(2.67);

  // Radial specific
  const [radialStrength, setRadialStrength] = useState(150);
  const [radialSwirl, setRadialSwirl] = useState(0.2);
  const [radialPulse, setRadialPulse] = useState(0.3);

  // Plasma specific
  const [plasmaFreqX, setPlasmaFreqX] = useState(2);
  const [plasmaFreqY, setPlasmaFreqY] = useState(2.5);
  const [plasmaPhase, setPlasmaPhase] = useState(1);
  const [plasmaMix, setPlasmaMix] = useState(1.5);

  // Drift specific
  const [driftWaves, setDriftWaves] = useState(4);
  const [driftSpread, setDriftSpread] = useState(0.6);
  const [driftCurl, setDriftCurl] = useState(0.5);
  const [driftPush, setDriftPush] = useState(0.4);

  // Presets
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [presets, setPresets] = useStoredPresets<Record<string, unknown>>('flowPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  useEffect(() => { bgColorRef.current = bgColor; }, [bgColor]);

  const savePreset = () => {
    if (!presetName.trim()) return;
    const p = { name: presetName.trim(), type: flowType, easingPreset, particleCount, speed, noiseScale, trailLength, lineWidth, primaryColor, bgColor, hueRange, fieldStrength, turbulence, particleAlpha, perlinOctaves, perlinLacunarity, perlinGain, curlDetail, curlRotation, vortexCount, vortexStrength, vortexDecay, vortexRadius, poleCount, poleStrength, poleOrbitSpeed, poleRepulsion, turbOctaves, turbDecay, turbFreqShift, streamAngle, streamDrift, streamRipple, spiralSense, spiralTight, spiralDecay, hexSize, hexTwist, hexBlend, attractorSigma, attractorRho, attractorBeta, radialStrength, radialSwirl, radialPulse, plasmaFreqX, plasmaFreqY, plasmaPhase, plasmaMix, driftWaves, driftSpread, driftCurl, driftPush };
    const newPresets = [...presets, p];
    setPresets(newPresets);
    setPresetName(''); setShowPresetInput(false);
  };

  const loadPreset = (p: Record<string, unknown>) => {
    if (p.type) setFlowType(p.type === 'grid' ? 'hex' : p.type);
    if (p.easingPreset) setEasingPreset(p.easingPreset);
    if (p.particleCount !== undefined) setParticleCount(p.particleCount);
    if (p.speed !== undefined) setSpeed(p.speed);
    if (p.noiseScale !== undefined) setNoiseScale(p.noiseScale);
    if (p.trailLength !== undefined) setTrailLength(p.trailLength);
    if (p.lineWidth !== undefined) setLineWidth(p.lineWidth);
    if (p.primaryColor !== undefined) setPrimaryColor(p.primaryColor);
    if (p.bgColor !== undefined) setBgColor(p.bgColor);
    if (p.hueRange !== undefined) setHueRange(p.hueRange);
    if (p.fieldStrength !== undefined) setFieldStrength(p.fieldStrength);
    if (p.turbulence !== undefined) setTurbulence(p.turbulence);
    if (p.particleAlpha !== undefined) setParticleAlpha(p.particleAlpha);
    if (p.perlinOctaves !== undefined) setPerlinOctaves(p.perlinOctaves);
    if (p.perlinLacunarity !== undefined) setPerlinLacunarity(p.perlinLacunarity);
    if (p.perlinGain !== undefined) setPerlinGain(p.perlinGain);
    if (p.curlDetail !== undefined) setCurlDetail(p.curlDetail);
    if (p.curlRotation !== undefined) setCurlRotation(p.curlRotation);
    if (p.vortexCount !== undefined) setVortexCount(p.vortexCount);
    if (p.vortexStrength !== undefined) setVortexStrength(p.vortexStrength);
    if (p.vortexDecay !== undefined) setVortexDecay(p.vortexDecay);
    if (p.vortexRadius !== undefined) setVortexRadius(p.vortexRadius);
    if (p.poleCount !== undefined) setPoleCount(p.poleCount);
    if (p.poleStrength !== undefined) setPoleStrength(p.poleStrength);
    if (p.poleOrbitSpeed !== undefined) setPoleOrbitSpeed(p.poleOrbitSpeed);
    if (p.poleRepulsion !== undefined) setPoleRepulsion(p.poleRepulsion);
    if (p.turbOctaves !== undefined) setTurbOctaves(p.turbOctaves);
    if (p.turbDecay !== undefined) setTurbDecay(p.turbDecay);
    if (p.turbFreqShift !== undefined) setTurbFreqShift(p.turbFreqShift);
    if (p.streamAngle !== undefined) setStreamAngle(p.streamAngle);
    if (p.streamDrift !== undefined) setStreamDrift(p.streamDrift);
    if (p.streamRipple !== undefined) setStreamRipple(p.streamRipple);
    if (p.spiralSense !== undefined) setSpiralSense(p.spiralSense);
    if (p.spiralTight !== undefined) setSpiralTight(p.spiralTight);
    if (p.spiralDecay !== undefined) setSpiralDecay(p.spiralDecay);
    if (p.hexSize !== undefined) setHexSize(p.hexSize);
    if (p.hexTwist !== undefined) setHexTwist(p.hexTwist);
    if (p.hexBlend !== undefined) setHexBlend(p.hexBlend);
    if (p.gridSize !== undefined) setHexSize(p.gridSize);
    if (p.gridSkew !== undefined) setHexTwist(p.gridSkew);
    if (p.gridBlend !== undefined) setHexBlend(p.gridBlend);
    if (p.attractorSigma !== undefined) setAttractorSigma(p.attractorSigma);
    if (p.attractorRho !== undefined) setAttractorRho(p.attractorRho);
    if (p.attractorBeta !== undefined) setAttractorBeta(p.attractorBeta);
    if (p.radialStrength !== undefined) setRadialStrength(p.radialStrength);
    if (p.radialSwirl !== undefined) setRadialSwirl(p.radialSwirl);
    if (p.radialPulse !== undefined) setRadialPulse(p.radialPulse);
    if (p.plasmaFreqX !== undefined) setPlasmaFreqX(p.plasmaFreqX);
    if (p.plasmaFreqY !== undefined) setPlasmaFreqY(p.plasmaFreqY);
    if (p.plasmaPhase !== undefined) setPlasmaPhase(p.plasmaPhase);
    if (p.plasmaMix !== undefined) setPlasmaMix(p.plasmaMix);
    if (p.driftWaves !== undefined) setDriftWaves(p.driftWaves);
    if (p.driftSpread !== undefined) setDriftSpread(p.driftSpread);
    if (p.driftCurl !== undefined) setDriftCurl(p.driftCurl);
    if (p.driftPush !== undefined) setDriftPush(p.driftPush);
  };

  const deletePreset = (idx: number) => {
    const newPresets = presets.filter((_, i) => i !== idx);
    setPresets(newPresets);
  };

  // Canvas setup & resize
  useEffect(() => {
    const canvas = canvasRef.current;
    const trailCanvas = trailCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !trailCanvas || !container) return;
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
      trailCanvas.width = w * dpr; trailCanvas.height = h * dpr;
      trailCanvas.style.width = `${w}px`; trailCanvas.style.height = `${h}px`;
      setCanvasDims({ w: Math.round(w * dpr), h: Math.round(h * dpr) });
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [canvasFormat]);

  // Initialize particles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = getInteractiveCanvasDpr();
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    particlesRef.current = Array.from({ length: budgetedParticleCount }, () => {
      const x = Math.random() * w;
      const y = Math.random() * h;
      return {
        x, y, px: x, py: y,
        vx: 0, vy: 0,
        age: Math.floor(Math.random() * 200),
        maxAge: 150 + Math.floor(Math.random() * 150),
        hue: hexToHue(primaryColor) + (Math.random() - 0.5) * hueRange
      };
    });
    // Clear trail canvas
    const tCtx = trailCanvasRef.current?.getContext('2d', { alpha: true, desynchronized: true });
    if (tCtx && trailCanvasRef.current) {
      tCtx.clearRect(0, 0, trailCanvasRef.current.width, trailCanvasRef.current.height);
    }
  }, [budgetedParticleCount, flowType, primaryColor, hueRange]);

  // Get field direction at a point
  const getField = useCallback((x: number, y: number, t: number, cw: number, ch: number): [number, number] => {
    const ns = noiseScale;
    const fs = fieldStrength;
    const tb = turbulence;

    switch (flowType) {
      case 'perlin': {
        // Multi-octave Perlin noise
        let angle = 0;
        let amp = fs;
        let freq = ns;
        for (let oct = 0; oct < budgetedPerlinOctaves; oct++) {
          angle += noise2D(x * freq + t * 0.2, y * freq) * Math.PI * 2 * amp;
          freq *= perlinLacunarity;
          amp *= perlinGain;
        }
        const n2 = noise2D(x * ns * 2 + 100 + t * 0.15, y * ns * 2 + 100) * tb;
        return [Math.cos(angle + n2) * speed, Math.sin(angle + n2) * speed];
      }
      case 'curl': {
        const eps = curlDetail;
        const n1 = noise2D((x + eps) * ns + t * 0.15, y * ns);
        const n2 = noise2D((x - eps) * ns + t * 0.15, y * ns);
        const n3 = noise2D(x * ns + t * 0.15, (y + eps) * ns);
        const n4 = noise2D(x * ns + t * 0.15, (y - eps) * ns);
        let curlX = (n3 - n4) / (2 * eps) * fs * 300;
        let curlY = -(n1 - n2) / (2 * eps) * fs * 300;
        // Apply rotation bias
        if (curlRotation !== 0) {
          const cosR = Math.cos(curlRotation);
          const sinR = Math.sin(curlRotation);
          const rx = curlX * cosR - curlY * sinR;
          const ry = curlX * sinR + curlY * cosR;
          curlX = rx; curlY = ry;
        }
        return [curlX * speed * 0.01, curlY * speed * 0.01];
      }
      case 'vortex': {
        let vx = 0, vy = 0;
        for (let i = 0; i < budgetedVortexCount; i++) {
          const angle = (i / vortexCount) * Math.PI * 2 + t * 0.1;
          const vcx = cw / 2 + Math.cos(angle) * cw * vortexRadius;
          const vcy = ch / 2 + Math.sin(angle) * ch * vortexRadius;
          const dx = x - vcx;
          const dy = y - vcy;
          const dist = Math.sqrt(dx * dx + dy * dy) + 1;
          // Decay: strength falls off more with distance
          const strength = vortexStrength / Math.pow(dist, 1 + vortexDecay) * fs;
          const sign = i % 2 === 0 ? 1 : -1;
          vx += -dy / dist * strength * sign;
          vy += dx / dist * strength * sign;
        }
        const nv = noise2D(x * ns * 3 + t * 0.2, y * ns * 3) * tb * speed;
        return [(vx + Math.cos(nv) * tb) * speed * 0.01, (vy + Math.sin(nv) * tb) * speed * 0.01];
      }
      case 'magnetic': {
        let mfx = 0, mfy = 0;
        for (let i = 0; i < budgetedPoleCount; i++) {
          const angle = (i / poleCount) * Math.PI * 2 + t * poleOrbitSpeed;
          const r = Math.min(cw, ch) * 0.3;
          const pcx = cw / 2 + Math.cos(angle) * r;
          const pcy = ch / 2 + Math.sin(angle + 0.5) * r;
          const dx = x - pcx;
          const dy = y - pcy;
          const dist = Math.sqrt(dx * dx + dy * dy) + 10;
          const polarity = i % 2 === 0 ? 1 : -1;
          const radial = polarity * poleStrength / (dist * dist + 140) * fs;
          const tangential = poleRepulsion * (0.3 + 18 / (dist + 40));
          mfx += dx * radial + (-dy / dist) * tangential;
          mfy += dy * radial + (dx / dist) * tangential;
        }
        const centerDx = (x - cw * 0.5) / Math.max(1, cw);
        const centerDy = (y - ch * 0.5) / Math.max(1, ch);
        const saddleStrength = poleStrength * fs * 0.018;
        mfx += (-centerDx + centerDy * 0.6) * saddleStrength;
        mfy += (centerDy - centerDx * 0.4) * saddleStrength;
        return [mfx * speed * 0.1, mfy * speed * 0.1];
      }
      case 'turbulence': {
        let angle = 0;
        let amp = fs;
        for (let oct = 0; oct < budgetedTurbOctaves; oct++) {
          const scale = ns * Math.pow(2, oct);
          const freqOffset = turbFreqShift * oct * 0.1;
          angle += noise2D(x * scale + t * (0.1 + oct * 0.05) + freqOffset, y * scale + freqOffset) * Math.PI * 2 * amp;
          amp *= turbDecay;
        }
        const turb = tb * Math.sin(t * 0.5 + x * 0.005) * 0.5;
        return [Math.cos(angle + turb) * speed, Math.sin(angle + turb) * speed];
      }
      case 'stream': {
        const baseAngle = streamAngle * Math.PI / 180;
        const dirX = Math.cos(baseAngle);
        const dirY = Math.sin(baseAngle);
        const normalX = -dirY;
        const normalY = dirX;
        const minDim = Math.max(1, Math.min(cw, ch));
        const across = ((x - cw * 0.5) * normalX + (y - ch * 0.5) * normalY) / minDim;
        const along = ((x - cw * 0.5) * dirX + (y - ch * 0.5) * dirY) / minDim;
        const laneFreq = 2.8 + streamRipple * 18;
        const laneWave = Math.sin(across * laneFreq * Math.PI * 2 + Math.sin(along * 8 + t * 0.8) * 0.8);
        const laneCore = 1 - smoothstep(0.18, 0.98, Math.abs(laneWave));
        const meander = Math.sin(along * 10 + t * 1.4) * streamDrift * 0.9
          + (noise2D(across * 5 + 24 + t * 0.2, along * 6 + 11) - 0.5) * streamDrift * 0.9;
        const forward = speed * fs * (0.48 + laneCore * 1.15);
        return [
          dirX * forward + normalX * meander * speed * 0.42,
          dirY * forward + normalY * meander * speed * 0.42,
        ];
      }
      case 'spiral': {
        const cx = cw / 2, cy = ch / 2;
        const dx = x - cx, dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        const angle = Math.atan2(dy, dx);
        const spin = spiralSense * (1 + spiralTight * 100 / dist) * (1 - spiralDecay * dist / Math.min(cw, ch));
        const vx = -Math.sin(angle) * spin * speed * 0.05 * fs;
        const vy = Math.cos(angle) * spin * speed * 0.05 * fs;
        const nv = noise2D(x * ns + t * 0.15, y * ns) * tb * speed;
        return [(vx + Math.cos(nv) * tb) * 0.5, (vy + Math.sin(nv) * tb) * 0.5];
      }
      case 'hex': {
        const s = hexSize;
        const q = (x / s) * (2 / Math.sqrt(3));
        const r = (y / s) - (x / s) / Math.sqrt(3);
        const qi = Math.floor(q);
        const ri = Math.floor(r);
        const qf = q - qi, rf = r - ri;
        const twist = hexTwist * t * speed * 0.1;
        const n0 = noise2D(qi, ri + twist) * Math.PI * 2;
        const n1 = noise2D(qi + 1, ri + twist) * Math.PI * 2;
        const n2 = noise2D(qi, ri + 1 + twist) * Math.PI * 2;
        const angle = n0 * (1 - qf) * (1 - rf) + n1 * qf * (1 - rf) + n2 * (1 - qf) * rf + (n0 + n1 + n2) / 3 * qf * rf * hexBlend;
        const str = 0.4 + 0.4 * (0.5 + 0.5 * Math.sin(angle + t * 0.5));
        return [Math.cos(angle) * speed * fs * str, Math.sin(angle) * speed * fs * str];
      }
      case 'attractor': {
        const scale = 0.015;
        const xx = (x - cw / 2) * scale + t * 0.5;
        const yy = (y - ch / 2) * scale;
        const zz = 10;
        const fx = attractorSigma * (yy - xx);
        const fy = xx * (attractorRho - zz) - yy;
        const len = Math.sqrt(fx * fx + fy * fy) + 1;
        const n = noise2D(x * ns + t * 0.2, y * ns) * tb;
        return [(fx / len + Math.cos(n) * tb) * speed * fs * 2, (fy / len + Math.sin(n) * tb) * speed * fs * 2];
      }
      case 'radial': {
        const cx = cw / 2, cy = ch / 2;
        const dx = x - cx, dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        const normX = dx / dist, normY = dy / dist;
        const minDim = Math.max(1, Math.min(cw, ch));
        const ringRadius = minDim * (0.16 + clamp(radialStrength / 650, 0, 0.22));
        const ringDelta = (dist - ringRadius) / ringRadius;
        const pulse = 1 + Math.sin(t * speed * 0.8 + dist * 0.012) * radialPulse * 0.45;
        const basin = -Math.tanh(ringDelta * 1.8) * radialStrength * fs * 0.024;
        const swirl = radialSwirl * radialStrength * fs * 0.016 / (1 + dist / minDim * 1.4);
        const breath = Math.sin(Math.atan2(dy, dx) * 3 + t * speed * 0.45) * radialPulse * radialStrength * 0.003;
        return [
          (normX * basin - normY * swirl + normX * breath) * pulse * speed,
          (normY * basin + normX * swirl + normY * breath) * pulse * speed,
        ];
      }
      case 'plasma': {
        const sc = Math.max(0.08, ns * 280);
        const sx = (xx: number, yy: number) => {
          const px = (xx - cw * 0.5) * sc;
          const py = (yy - ch * 0.5) * sc;
          return Math.sin(px * plasmaFreqX + t * speed * 0.46)
            + Math.sin(py * plasmaFreqY - t * speed * 0.34)
            + Math.sin((px + py) * plasmaMix * 0.7 + t * speed * 0.62)
            + Math.cos((px - py) * plasmaPhase * 0.9 - t * speed * 0.28) * 0.8;
        };
        const eps = 2.2;
        const gx = sx(x + eps, y) - sx(x - eps, y);
        const gy = sx(x, y + eps) - sx(x, y - eps);
        const tangentX = -gy;
        const tangentY = gx;
        const gradientLen = Math.sqrt(gx * gx + gy * gy) + 1e-4;
        const tangentLen = Math.sqrt(tangentX * tangentX + tangentY * tangentY) + 1e-4;
        const blend = clamp(0.24 + plasmaMix * 0.18, 0.18, 0.7);
        const dirX = mixNumber(tangentX / tangentLen, gx / gradientLen, blend);
        const dirY = mixNumber(tangentY / tangentLen, gy / gradientLen, blend);
        const amp = (0.45 + Math.min(1.4, gradientLen * 0.18)) * speed * fs;
        return [dirX * amp, dirY * amp];
      }
      case 'drift': {
        const dcx = cw / 2, dcy = ch / 2;
        let dvx = 0, dvy = 0;
        for (let w = 0; w < driftWaves; w++) {
          const wAngle = (w / driftWaves) * Math.PI * 2 + t * speed * 0.15;
          const dirX = Math.cos(wAngle), dirY = Math.sin(wAngle);
          const proj = ((x - dcx) * dirX + (y - dcy) * dirY) * 0.003;
          const waveV = Math.sin(proj * 20 * driftSpread + t * speed * 2) * fs;
          const curl = Math.cos(proj * 15 + t * speed * 1.5) * driftCurl * fs;
          dvx += (-dirY * waveV + dirX * curl) * driftPush;
          dvy += (dirX * waveV + dirY * curl) * driftPush;
        }
        const dn = noise2D(x * ns + t * 0.15, y * ns) * tb;
        return [(dvx + Math.cos(dn) * tb) * speed * 0.5, (dvy + Math.sin(dn) * tb) * speed * 0.5];
      }
      default:
        return [0, 0];
    }
  }, [flowType, noiseScale, speed, fieldStrength, turbulence, budgetedPerlinOctaves, perlinLacunarity, perlinGain, curlDetail, curlRotation, budgetedVortexCount, vortexStrength, vortexDecay, vortexRadius, budgetedPoleCount, poleStrength, poleOrbitSpeed, poleRepulsion, budgetedTurbOctaves, turbDecay, turbFreqShift, streamAngle, streamDrift, streamRipple, spiralSense, spiralTight, spiralDecay, hexSize, hexTwist, hexBlend, attractorSigma, attractorRho, attractorBeta, radialStrength, radialSwirl, radialPulse, plasmaFreqX, plasmaFreqY, plasmaPhase, plasmaMix, driftWaves, driftSpread, driftCurl, driftPush]);

  // Animation loop
  useEffect(() => {
    if (!isAnimationVisible) return undefined;
    const canvas = canvasRef.current;
    const trailCanvas = trailCanvasRef.current;
    if (!canvas || !trailCanvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    const tCtx = trailCanvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx || !tCtx) return;

    let lastTs = 0;
    const animate = (ts: number) => {
      const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      if (isPlaying) timeRef.current += dt;
      const tRaw = timeRef.current;
      const timeline = tRaw * speed;
      const cycle = Math.floor(timeline);
      const phase = timeline - cycle;
      const easedPhase = applyEasing(phase, easingPreset);
      const easedT = (cycle + easedPhase) / Math.max(speed, 0.0001);
      const motionGain = getEasingMotionGain(phase, easingPreset);
      const t = easingPreset === 'linear' ? tRaw : easedT;

      const dpr = getInteractiveCanvasDpr();
      const cw = canvas.width / dpr;
      const ch = canvas.height / dpr;

      tCtx.save();
      tCtx.scale(dpr, dpr);
      // Only fade trail when playing; when paused keep current frame
      if (isPlaying) {
        tCtx.globalCompositeOperation = 'destination-out';
        tCtx.fillStyle = `rgba(0,0,0,${1 - trailLength})`;
        tCtx.fillRect(0, 0, cw, ch);
        tCtx.globalCompositeOperation = 'source-over';
      }

      if (isPlaying) {
        const particles = particlesRef.current;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.px = p.x;
          p.py = p.y;

          const [fx, fy] = getField(p.x, p.y, t, cw, ch);
          p.vx = p.vx * 0.9 + fx * 0.1 * motionGain;
          p.vy = p.vy * 0.9 + fy * 0.1 * motionGain;
          p.x += p.vx;
          p.y += p.vy;
          p.age++;

          // Reset if out of bounds or too old
          if (p.x < -10 || p.x > cw + 10 || p.y < -10 || p.y > ch + 10 || p.age > p.maxAge) {
            p.x = Math.random() * cw;
            p.y = Math.random() * ch;
            p.px = p.x;
            p.py = p.y;
            p.vx = 0;
            p.vy = 0;
            p.age = 0;
            p.hue = hexToHue(primaryColor) + (Math.random() - 0.5) * hueRange;
          }

          // Draw trail
          const lifeRatio = 1 - p.age / p.maxAge;
          const alpha = lifeRatio * particleAlpha * (0.9 + Math.min(0.22, Math.abs(motionGain - 1) * 0.18));
          const [r, g, b] = hslToRgb(((p.hue % 360) + 360) % 360, 0.75, 0.55);

          tCtx.beginPath();
          tCtx.moveTo(p.px, p.py);
          tCtx.lineTo(p.x, p.y);
          tCtx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
          tCtx.lineWidth = lineWidth * lifeRatio * (0.92 + Math.min(0.18, Math.abs(motionGain - 1) * 0.12));
          tCtx.lineCap = 'round';
          tCtx.stroke();
        }
      }
      tCtx.restore();

      // Composite: dark bg + trail canvas
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = bgColorRef.current;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
      ctx.drawImage(trailCanvas, 0, 0);

      animFrameRef.current = requestAnimationFrame(animate);
    };

    animFrameRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isAnimationVisible, isPlaying, speed, easingPreset, getField, trailLength, lineWidth, particleAlpha, primaryColor, hueRange]);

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
          const a = document.createElement('a'); a.href = url; a.download = `flow-${flowType}.webm`; a.click();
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
    const a = document.createElement('a');
    a.href = url; a.download = `flow-${flowType}.${exportFormat}`;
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
      {/* Canvas */}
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
        <canvas ref={trailCanvasRef} style={{ display: 'none', position: 'absolute' }} />
        <canvas ref={canvasRef} style={{ borderRadius: canvasFormat !== 'full' ? '8px' : '0' }} />
        <CanvasGuideOverlay
          open={canvasDims.w > 0 && canvasDims.h > 0}
          frameWidth={canvasDims.w / getInteractiveCanvasDpr()}
          frameHeight={canvasDims.h / getInteractiveCanvasDpr()}
          accentColor={COLORS.accent}
          mode="type"
        />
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
              {(['flow', 'nova', 'thread', 'form'] as const).map((tool) => (
                <button
                  key={tool}
                  onClick={() => onSwitchTool?.(tool)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'flow' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'transparent',
                    border: tool === 'flow' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid transparent',
                    color: tool === 'flow' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600, fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'flow' ? 'default' : 'pointer'
                  }}
                >
                  {tool}
                </button>
              ))}
            </div>
          </div>

          {/* Field — current type with Calligraph, as in Blur/Form */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Field
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' }}>
                  <CalligraphAnimatedBounds as="span" wrapperAs="span" animation="snappy" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    {flowTypes.find((f) => f.id === flowType)?.label ?? flowType}
                  </CalligraphAnimatedBounds>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {flowTypes.map((t) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setFlowType(t.id)}
                        data-effect-option="true"
                        aria-label={getFlowEffectDescription(t.id) ? `${t.label}: ${getFlowEffectDescription(t.id)}` : t.label}
                        aria-pressed={flowType === t.id}
                        className="px-[8px] py-[7px] rounded-squircle-sm transition-all text-center truncate"
                        style={{
                          backgroundColor: flowType === t.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-soft-bg)',
                          border: flowType === t.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-soft)',
                          color: flowType === t.id ? COLORS.accent : COLORS.text,
                          fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES,
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        }}
                      >
                        {t.label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" sideOffset={6}>
                      <EffectTooltipCard id={`flow-${t.id}`} label={t.label} description={getFlowEffectDescription(t.id) ?? 'Flow effect'} showPreview={false} />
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

          {/* Color + Easing: one grid, aligned labels and controls */}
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
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.88)', transition: 'transform 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[12px] pt-[8px]">
              <motion.div
                key={flowType}
                layout
                initial={{ opacity: 0.72, scale: 0.995 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }}
                className="space-y-[12px]"
              >
                <CustomSlider label="particles" value={particleCount} onValueChange={setParticleCount} min={100} max={3000} step={50} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={0.1} max={5} step={0.1} />
                <CustomSlider label="noise scale" value={noiseScale} onValueChange={setNoiseScale} min={0.0005} max={0.02} step={0.0005} />
                <CustomSlider label="trail" value={trailLength} onValueChange={setTrailLength} min={0.8} max={0.99} step={0.01} />
                <CustomSlider label="line width" value={lineWidth} onValueChange={setLineWidth} min={0.5} max={5} step={0.25} />
                <CustomSlider label="strength" value={fieldStrength} onValueChange={setFieldStrength} min={0.1} max={3} step={0.1} />
                <CustomSlider label="turbulence" value={turbulence} onValueChange={setTurbulence} min={0} max={2} step={0.1} />
                <CustomSlider label="alpha" value={particleAlpha} onValueChange={setParticleAlpha} min={0.1} max={1} step={0.05} />
                <CustomSlider label="hue range" value={hueRange} onValueChange={setHueRange} min={0} max={180} step={5} />

                {flowType === 'perlin' && (
                  <>
                    <CustomSlider label="octaves" value={perlinOctaves} onValueChange={setPerlinOctaves} min={1} max={6} step={1} />
                    <CustomSlider label="lacunarity" value={perlinLacunarity} onValueChange={setPerlinLacunarity} min={1} max={4} step={0.1} />
                    <CustomSlider label="gain" value={perlinGain} onValueChange={setPerlinGain} min={0.1} max={0.9} step={0.05} />
                  </>
                )}

                {flowType === 'curl' && (
                  <>
                    <CustomSlider label="detail" value={curlDetail} onValueChange={setCurlDetail} min={0.1} max={5} step={0.1} />
                    <CustomSlider label="rotation" value={curlRotation} onValueChange={setCurlRotation} min={-3.14} max={3.14} step={0.1} />
                  </>
                )}

                {flowType === 'vortex' && (
                  <>
                    <CustomSlider label="vortex count" value={vortexCount} onValueChange={setVortexCount} min={1} max={8} step={1} />
                    <CustomSlider label="vortex str" value={vortexStrength} onValueChange={setVortexStrength} min={50} max={500} step={10} />
                    <CustomSlider label="vortex decay" value={vortexDecay} onValueChange={setVortexDecay} min={0} max={1.5} step={0.1} />
                    <CustomSlider label="orbit radius" value={vortexRadius} onValueChange={setVortexRadius} min={0.05} max={0.45} step={0.05} />
                  </>
                )}

                {flowType === 'magnetic' && (
                  <>
                    <CustomSlider label="pole count" value={poleCount} onValueChange={setPoleCount} min={2} max={8} step={1} />
                    <CustomSlider label="pole str" value={poleStrength} onValueChange={setPoleStrength} min={50} max={400} step={10} />
                    <CustomSlider label="orbit speed" value={poleOrbitSpeed} onValueChange={setPoleOrbitSpeed} min={0} max={0.5} step={0.02} />
                    <CustomSlider label="pole repel" value={poleRepulsion} onValueChange={setPoleRepulsion} min={0} max={2} step={0.1} />
                  </>
                )}

                {flowType === 'turbulence' && (
                  <>
                    <CustomSlider label="turb octaves" value={turbOctaves} onValueChange={setTurbOctaves} min={1} max={8} step={1} />
                    <CustomSlider label="turb decay" value={turbDecay} onValueChange={setTurbDecay} min={0.2} max={0.8} step={0.05} />
                    <CustomSlider label="freq shift" value={turbFreqShift} onValueChange={setTurbFreqShift} min={-2} max={2} step={0.1} />
                  </>
                )}

                {flowType === 'stream' && (
                  <>
                    <CustomSlider label="flow angle" value={streamAngle} onValueChange={setStreamAngle} min={0} max={360} step={5} />
                    <CustomSlider label="side drift" value={streamDrift} onValueChange={setStreamDrift} min={0} max={1.5} step={0.05} />
                    <CustomSlider label="ripple" value={streamRipple} onValueChange={setStreamRipple} min={0} max={0.5} step={0.02} />
                  </>
                )}

                {flowType === 'spiral' && (
                  <>
                    <CustomSlider label="spin dir" value={spiralSense} onValueChange={setSpiralSense} min={-1} max={1} step={0.5} />
                    <CustomSlider label="tightness" value={spiralTight} onValueChange={setSpiralTight} min={0.1} max={2} step={0.1} />
                    <CustomSlider label="falloff" value={spiralDecay} onValueChange={setSpiralDecay} min={0} max={0.8} step={0.05} />
                  </>
                )}

                {flowType === 'hex' && (
                  <>
                    <CustomSlider label="cell size" value={hexSize} onValueChange={setHexSize} min={20} max={200} step={10} />
                    <CustomSlider label="twist" value={hexTwist} onValueChange={setHexTwist} min={0} max={1} step={0.05} />
                    <CustomSlider label="blend" value={hexBlend} onValueChange={setHexBlend} min={0} max={1} step={0.05} />
                  </>
                )}

                {flowType === 'attractor' && (
                  <>
                    <CustomSlider label="sigma" value={attractorSigma} onValueChange={setAttractorSigma} min={5} max={20} step={0.5} />
                    <CustomSlider label="rho" value={attractorRho} onValueChange={setAttractorRho} min={10} max={50} step={1} />
                    <CustomSlider label="beta" value={attractorBeta} onValueChange={setAttractorBeta} min={1} max={5} step={0.1} />
                  </>
                )}

                {flowType === 'radial' && (
                  <>
                    <CustomSlider label="push str" value={radialStrength} onValueChange={setRadialStrength} min={50} max={400} step={10} />
                    <CustomSlider label="swirl" value={radialSwirl} onValueChange={setRadialSwirl} min={-0.5} max={0.5} step={0.02} />
                    <CustomSlider label="pulse" value={radialPulse} onValueChange={setRadialPulse} min={0} max={1} step={0.05} />
                  </>
                )}

                {flowType === 'plasma' && (
                  <>
                    <CustomSlider label="freq X" value={plasmaFreqX} onValueChange={setPlasmaFreqX} min={0.5} max={5} step={0.25} />
                    <CustomSlider label="freq Y" value={plasmaFreqY} onValueChange={setPlasmaFreqY} min={0.5} max={5} step={0.25} />
                    <CustomSlider label="rings" value={plasmaPhase} onValueChange={setPlasmaPhase} min={0.1} max={3} step={0.1} />
                    <CustomSlider label="mix" value={plasmaMix} onValueChange={setPlasmaMix} min={0.5} max={4} step={0.25} />
                  </>
                )}

                {flowType === 'drift' && (
                  <>
                    <CustomSlider label="waves" value={driftWaves} onValueChange={setDriftWaves} min={2} max={8} step={1} />
                    <CustomSlider label="spread" value={driftSpread} onValueChange={setDriftSpread} min={0.1} max={2} step={0.1} />
                    <CustomSlider label="curl" value={driftCurl} onValueChange={setDriftCurl} min={0} max={1.5} step={0.1} />
                    <CustomSlider label="push" value={driftPush} onValueChange={setDriftPush} min={0.1} max={1} step={0.05} />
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
        <div className="p-[10px] flex items-center gap-[6px]">
          <button onClick={() => exportCanvas()} disabled={exportingVideo} className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
            style={{ backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)', color: COLORS.accent, fontFamily: FONT, fontSize: '16px', fontFeatureSettings: FONT_FEATURES, cursor: exportingVideo ? 'wait' : 'pointer', height: '28px', transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', opacity: exportingVideo ? 0.7 : 1 }}>
            <Download className="w-[14px] h-[14px]" /> {exportingVideo ? `Recording ${Math.max(1, exportProgress.progress)}%` : 'Export'}
          </button>
          <div className="flex gap-[2px]">
            {(['png', 'jpg', 'mp4'] as const).map((format) => (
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
