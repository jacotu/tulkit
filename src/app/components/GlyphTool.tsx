import { useState, useRef, useEffect, useCallback, useMemo, type ChangeEvent } from 'react';
import { motion } from 'motion/react';
import { Calligraph } from 'calligraph';
import {
  X,
  Download,
  PanelRightClose,
  PanelRightOpen,
  Expand,
  ChevronDown,
  Play,
  Pause,
  Save,
  Trash2,
  Upload,
  Maximize2,
  Smartphone,
  RectangleVertical,
  Monitor,
  Copy,
  RefreshCw,
  FolderOpen,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { Input } from './ui/input';
import { SiteColorPicker } from './ui/site-color-picker';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { useStoredPresets } from '../lib/preset-storage';
import { getThemeDefaultStageBg, normalizeThemeColorLiteral } from '../lib/ui-theme';
import { getInteractiveCanvasDpr } from '../lib/render-profile';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';
import { useAnimationVisibility } from '../lib/use-animation-visibility';

interface GlyphToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'kinetic' | 'field' | 'glyph') => void;
  onTogglePreviewOnly?: () => void;
}

type GlyphMode = 'scatter' | 'arc' | 'ribbon' | 'orbit' | 'ladder' | 'fan' | 'helix' | 'burst' | 'bridge';
type TextUnit = 'glyph' | 'word' | 'chunk';
type CanvasFormat = 'full' | '9:16' | '4:5' | '16:9';
type ExportFormat = 'png' | 'jpg' | 'webp';

type GlyphPreset = {
  name: string;
  mode: GlyphMode;
  text: string;
  textUnit: TextUnit;
  fontSize: number;
  letterSpacing: number;
  lineHeight: number;
  speed: number;
  offsetX: number;
  offsetY: number;
  waveAmount: number;
  driftAmount: number;
  orbitAmount: number;
  arcAmount: number;
  stairAmount: number;
  rotationAmount: number;
  depthAmount?: number;
  phaseSpread?: number;
  sizeVariation: number;
  stretchVariation: number;
  slantX: number;
  textColor: string;
  bgColor: string;
  fontName: string;
  canvasFormat: CanvasFormat;
  seed: number;
};

const FORMAT_RATIOS: Record<Exclude<CanvasFormat, 'full'>, number> = { '9:16': 9 / 16, '4:5': 4 / 5, '16:9': 16 / 9 };
const FORMAT_ICONS: { id: CanvasFormat; label: string; icon: LucideIcon }[] = [
  { id: 'full', label: 'Full', icon: Maximize2 },
  { id: '9:16', label: '9×16', icon: Smartphone },
  { id: '4:5', label: '4×5', icon: RectangleVertical },
  { id: '16:9', label: '16×9', icon: Monitor },
];

const FONT = 'var(--font-ui)';
const FONT_FEATURES = 'var(--font-features)';
const DEFAULT_STAGE_BG = getThemeDefaultStageBg();
const PREVIEW_MAX_DPR = 1.35;
const TARGET_PREVIEW_FPS = 48;
const FRAME_INTERVAL_MS = 1000 / TARGET_PREVIEW_FPS;
const MAX_RENDER_UNITS = 360;
const DEFAULT_TOOL_TEXT = 'tulkit';
const CUSTOM_FONT_NAME = 'TulkitGlyphCustom';
const DEFAULT_CANVAS_FONT = "'AcrylicOrtho-Regular', system-ui, -apple-system, sans-serif";

const TOOL_LABELS: { id: 'kinetic' | 'glyph' | 'field'; label: string }[] = [
  { id: 'kinetic', label: 'kinetic' },
  { id: 'glyph', label: 'glyph' },
  { id: 'field', label: 'field' },
];

const TEXT_UNIT_OPTIONS: { id: TextUnit; label: string }[] = [
  { id: 'glyph', label: 'Glyph' },
  { id: 'word', label: 'Word' },
  { id: 'chunk', label: 'Chunk' },
];

const GLYPH_MODES: {
  id: GlyphMode;
  label: string;
  signature: string;
  note: string;
}[] = [
  { id: 'scatter', label: 'Scatter', signature: 'Scatter Drift', note: 'Loose seeded offsets with animated wave and lateral drift.' },
  { id: 'arc', label: 'Arc', signature: 'Arc Spine', note: 'Bends a line into a rising typographic spine with suspended motion.' },
  { id: 'ribbon', label: 'Ribbon', signature: 'Ribbon Strip', note: 'Turns glyphs into a flowing band with strong wave and elastic offsets.' },
  { id: 'orbit', label: 'Orbit', signature: 'Orbit Relay', note: 'Lets letters circle a shared invisible core with orbital parallax.' },
  { id: 'ladder', label: 'Ladder', signature: 'Ladder Stack', note: 'Builds stepped poster rhythm with vertical climbs and broken pacing.' },
  { id: 'fan', label: 'Fan', signature: 'Fan Bloom', note: 'Opens letters from a shared hinge into a graphic radial spread.' },
  { id: 'helix', label: 'Helix', signature: 'Helix Coil', note: 'Wraps glyphs around an invisible corkscrew with depth and offset.' },
  { id: 'burst', label: 'Burst', signature: 'Burst Core', note: 'Pushes the line outward from a bright center with explosive spacing.' },
  { id: 'bridge', label: 'Bridge', signature: 'Bridge Span', note: 'Hangs the line on a suspended curve with sag and side tension.' },
];

const GLYPH_MODE_WEIGHTS: Record<
  GlyphMode,
  {
    offset: number;
    wave: number;
    drift: number;
    orbit: number;
    arc: number;
    stair: number;
    rotation: number;
  }
> = {
  scatter: { offset: 1, wave: 0.62, drift: 0.95, orbit: 0.28, arc: 0.24, stair: 0.18, rotation: 0.65 },
  arc: { offset: 0.48, wave: 0.34, drift: 0.28, orbit: 0.18, arc: 1, stair: 0.22, rotation: 0.34 },
  ribbon: { offset: 0.34, wave: 1, drift: 0.54, orbit: 0.2, arc: 0.18, stair: 0.16, rotation: 0.42 },
  orbit: { offset: 0.26, wave: 0.26, drift: 0.34, orbit: 1, arc: 0.16, stair: 0.14, rotation: 0.58 },
  ladder: { offset: 0.3, wave: 0.24, drift: 0.36, orbit: 0.14, arc: 0.3, stair: 1, rotation: 0.28 },
  fan: { offset: 0.12, wave: 0.18, drift: 0.22, orbit: 0.72, arc: 0.46, stair: 0.12, rotation: 1.16 },
  helix: { offset: 0.08, wave: 0.48, drift: 0.12, orbit: 1.12, arc: 0.12, stair: 0.08, rotation: 0.62 },
  burst: { offset: 0.82, wave: 0.18, drift: 0.92, orbit: 0.76, arc: 0.08, stair: 0.08, rotation: 0.94 },
  bridge: { offset: 0.14, wave: 0.22, drift: 0.28, orbit: 0.14, arc: 0.88, stair: 0.34, rotation: 0.26 },
};

type GlyphFxProfile = {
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

const GLYPH_FX: Record<GlyphMode, GlyphFxProfile> = {
  scatter: { glow: 0.58, chroma: 0.34, grain: 0.2, scan: 0.08, vignette: 0.24, hueA: 176, hueB: 232, pulse: 0.5, drift: 1.3 },
  arc: { glow: 0.48, chroma: 0.24, grain: 0.14, scan: 0.05, vignette: 0.2, hueA: 42, hueB: 198, pulse: 0.34, drift: 0.8 },
  ribbon: { glow: 0.64, chroma: 0.42, grain: 0.2, scan: 0.08, vignette: 0.28, hueA: 166, hueB: 296, pulse: 0.6, drift: 1.7 },
  orbit: { glow: 0.72, chroma: 0.5, grain: 0.16, scan: 0.06, vignette: 0.34, hueA: 214, hueB: 282, pulse: 0.7, drift: 2.1 },
  ladder: { glow: 0.42, chroma: 0.22, grain: 0.24, scan: 0.16, vignette: 0.26, hueA: 184, hueB: 28, pulse: 0.36, drift: 1.0 },
  fan: { glow: 0.68, chroma: 0.48, grain: 0.18, scan: 0.06, vignette: 0.3, hueA: 248, hueB: 34, pulse: 0.62, drift: 1.9 },
  helix: { glow: 0.74, chroma: 0.52, grain: 0.18, scan: 0.08, vignette: 0.32, hueA: 276, hueB: 188, pulse: 0.68, drift: 2.2 },
  burst: { glow: 0.82, chroma: 0.56, grain: 0.2, scan: 0.08, vignette: 0.36, hueA: 24, hueB: 214, pulse: 0.78, drift: 2.6 },
  bridge: { glow: 0.5, chroma: 0.28, grain: 0.16, scan: 0.1, vignette: 0.24, hueA: 156, hueB: 226, pulse: 0.44, drift: 1.1 },
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function colorWithAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mulberry32(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = Math.imul(value ^ (value >>> 15), value | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function getRenderableText(value: string) {
  const normalized = value.replace(/\r/g, '');
  return normalized.trim() ? normalized : DEFAULT_TOOL_TEXT;
}

function getChunkedWord(word: string) {
  const chunkSize = word.length >= 7 ? 3 : 2;
  const chunks: string[] = [];
  for (let index = 0; index < word.length; index += chunkSize) {
    chunks.push(word.slice(index, index + chunkSize));
  }
  return chunks;
}

function getTextLines(value: string, mode: TextUnit) {
  return getRenderableText(value)
    .split('\n')
    .map((line) => {
      if (!line.trim()) return [' '];
      if (mode === 'glyph') return Array.from(line);
      if (mode === 'word') return line.split(/(\s+)/).filter(Boolean);

      const words = line.split(/\s+/).filter(Boolean);
      const chunks: string[] = [];
      words.forEach((word, index) => {
        chunks.push(...getChunkedWord(word));
        if (index < words.length - 1) chunks.push(' ');
      });
      return chunks.length > 0 ? chunks : [' '];
    });
}

function getFrameSize(containerWidth: number, containerHeight: number, format: CanvasFormat) {
  if (containerWidth <= 0 || containerHeight <= 0) return { width: 0, height: 0 };
  if (format === 'full') return { width: containerWidth, height: containerHeight };

  const ratio = FORMAT_RATIOS[format];
  let width = containerWidth;
  let height = width / ratio;
  if (height > containerHeight) {
    height = containerHeight;
    width = height * ratio;
  }

  return {
    width: Math.max(1, Math.floor(width)),
    height: Math.max(1, Math.floor(height)),
  };
}

function CustomSlider({
  value,
  onValueChange,
  min,
  max,
  step = 0.01,
  label,
}: {
  value: number;
  onValueChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const sliderRef = useRef<HTMLDivElement>(null);
  const percentage = ((value - min) / (max - min)) * 100;

  const updateValue = useCallback((event: MouseEvent | React.MouseEvent) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const nextValue = Math.round((min + (pct / 100) * (max - min)) / step) * step;
    onValueChange(Math.max(min, Math.min(max, nextValue)));
  }, [max, min, onValueChange, step]);

  useEffect(() => {
    if (!isDragging) return;
    const move = (event: MouseEvent) => updateValue(event);
    const up = () => setIsDragging(false);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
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
          border: '1px solid var(--surface-border-soft)',
          transition: 'background-color 0.35s ease-in-out',
        }}
        onMouseDown={(event) => {
          setIsDragging(true);
          updateValue(event);
        }}
      >
        <div
          className="absolute left-[2px] rounded-squircle-lg flex items-center px-[12px] pointer-events-none"
          style={{
            width: `max(${minPillWidth}px, ${percentage}%)`,
            top: '2px',
            bottom: '2px',
            boxSizing: 'border-box',
            backgroundColor: 'var(--accent-surface-strong-bg)',
            border: '1px solid var(--accent-surface-strong-border)',
            transition: 'width 0.55s ease-in-out',
          }}
        >
          <span
            style={{
              fontFamily: FONT,
              color: 'var(--color-accent)',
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
              backgroundColor: isDragging ? 'var(--color-accent)' : 'var(--color-text-faint)',
              opacity: isDragging ? 1 : 0.22,
              transition: 'opacity 0.2s ease-out, background-color 0.2s ease-out',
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
          onChange={(event) => onValueChange(Number.parseFloat(event.target.value) || min)}
          min={min}
          max={max}
          step={step}
          style={{
            fontFamily: FONT,
            fontFeatureSettings: FONT_FEATURES,
            backgroundColor: 'var(--panel-hover-strong-bg)',
            border: '1px solid var(--surface-border-soft)',
            borderRadius: '10px',
            transition: 'all 0.35s ease-in-out',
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

export function GlyphTool({
  onClose,
  onSwitchTool,
  onTogglePreviewOnly,
}: GlyphToolProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fontFileRef = useRef<HTMLInputElement>(null);
  const isAnimationVisible = useAnimationVisibility(containerRef);

  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [presetsOpen, setPresetsOpen] = useState(true);
  const [showPresetInput, setShowPresetInput] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [isPlaying, setIsPlaying] = useState(true);
  const [glyphMode, setGlyphMode] = useState<GlyphMode>('scatter');
  const [text, setText] = useState(DEFAULT_TOOL_TEXT);
  const [textUnit, setTextUnit] = useState<TextUnit>('glyph');
  const [fontSize, setFontSize] = useState(170);
  const [letterSpacing, setLetterSpacing] = useState(26);
  const [lineHeight, setLineHeight] = useState(178);
  const [speed, setSpeed] = useState(0.72);
  const [offsetX, setOffsetX] = useState(24);
  const [offsetY, setOffsetY] = useState(20);
  const [waveAmount, setWaveAmount] = useState(26);
  const [driftAmount, setDriftAmount] = useState(18);
  const [orbitAmount, setOrbitAmount] = useState(34);
  const [arcAmount, setArcAmount] = useState(34);
  const [stairAmount, setStairAmount] = useState(22);
  const [rotationAmount, setRotationAmount] = useState(8);
  const [depthAmount, setDepthAmount] = useState(18);
  const [phaseSpread, setPhaseSpread] = useState(16);
  const [sizeVariation, setSizeVariation] = useState(0.22);
  const [stretchVariation, setStretchVariation] = useState(0.12);
  const [slantX, setSlantX] = useState(0);
  const [textColor, setTextColor] = useState('#7AE9BB');
  const [bgColor, setBgColor] = useState(DEFAULT_STAGE_BG);
  const [fontName, setFontName] = useState(DEFAULT_CANVAS_FONT);
  const [customFontLabel, setCustomFontLabel] = useState('');
  const [canvasFormat, setCanvasFormat] = useState<CanvasFormat>('full');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [seed, setSeed] = useState(12345);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 });
  const [presets, setPresets] = useStoredPresets<GlyphPreset>('glyphPresets');

  const themeDefaultBgRef = useRef(DEFAULT_STAGE_BG);
  const postFxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const postFxCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const noiseTexRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const syncThemeBg = () => {
      const previousDefault = themeDefaultBgRef.current;
      const nextDefault = getThemeDefaultStageBg();
      themeDefaultBgRef.current = nextDefault;
      setBgColor((current) => normalizeThemeColorLiteral(current) === normalizeThemeColorLiteral(previousDefault) ? nextDefault : current);
    };
    const observer = new MutationObserver((mutations) => {
      if (mutations.some((mutation) => mutation.attributeName === 'data-ui-theme')) syncThemeBg();
    });
    syncThemeBg();
    observer.observe(root, { attributes: true, attributeFilter: ['data-ui-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      setContainerSize({
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const frameSize = useMemo(
    () => getFrameSize(containerSize.width, containerSize.height, canvasFormat),
    [canvasFormat, containerSize.height, containerSize.width],
  );

  const glyphSizeRange = useMemo(() => {
    const pulseSwing = sizeVariation * 0.42;
    const baseMinScale = Math.max(0.24, 1 - sizeVariation * 1.95 - pulseSwing);
    const baseMaxScale = Math.max(baseMinScale, 1 + sizeVariation * 1.95 + pulseSwing);
    const stretchMinY = Math.max(0.4, 1 - stretchVariation * 1.25);
    const stretchMaxY = Math.max(stretchMinY, 1 + stretchVariation * 1.25);
    const depthMin = Math.max(0.35, 1 - depthAmount * 0.0115);
    const depthMax = Math.max(depthMin, 1 + depthAmount * 0.0125);
    const minHeight = Math.round(fontSize * baseMinScale * stretchMinY * depthMin);
    const maxHeight = Math.round(fontSize * baseMaxScale * stretchMaxY * depthMax);
    return {
      min: Math.max(12, minHeight),
      max: Math.max(Math.max(12, minHeight), maxHeight),
    };
  }, [depthAmount, fontSize, sizeVariation, stretchVariation]);

  const getPreviewDpr = useCallback(() => getInteractiveCanvasDpr(PREVIEW_MAX_DPR), []);

  const handleFontUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const fontFace = new FontFace(CUSTOM_FONT_NAME, buffer);
      await fontFace.load();
      document.fonts.add(fontFace);
      setFontName(`'${CUSTOM_FONT_NAME}'`);
      setCustomFontLabel(file.name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Glyph font load error:', error);
    }
  };

  const randomizeSeed = () => {
    setSeed((current) => (current * 1664525 + 1013904223) % 2147483647);
  };

  const applyGlyphSignature = (mode: GlyphMode) => {
    setGlyphMode(mode);
    if (mode === 'scatter') {
      setOffsetX(28); setOffsetY(20); setWaveAmount(22); setDriftAmount(22); setOrbitAmount(12); setArcAmount(18); setStairAmount(18); setRotationAmount(8); setDepthAmount(16); setPhaseSpread(18); setSizeVariation(0.24); setStretchVariation(0.12); setSlantX(0);
    } else if (mode === 'arc') {
      setOffsetX(14); setOffsetY(12); setWaveAmount(16); setDriftAmount(14); setOrbitAmount(10); setArcAmount(48); setStairAmount(14); setRotationAmount(6); setDepthAmount(12); setPhaseSpread(12); setSizeVariation(0.18); setStretchVariation(0.08); setSlantX(0);
    } else if (mode === 'ribbon') {
      setOffsetX(10); setOffsetY(10); setWaveAmount(38); setDriftAmount(26); setOrbitAmount(16); setArcAmount(16); setStairAmount(16); setRotationAmount(7); setDepthAmount(20); setPhaseSpread(24); setSizeVariation(0.16); setStretchVariation(0.14); setSlantX(8);
    } else if (mode === 'orbit') {
      setOffsetX(8); setOffsetY(8); setWaveAmount(18); setDriftAmount(16); setOrbitAmount(54); setArcAmount(14); setStairAmount(12); setRotationAmount(10); setDepthAmount(28); setPhaseSpread(22); setSizeVariation(0.2); setStretchVariation(0.1); setSlantX(0);
    } else if (mode === 'ladder') {
      setOffsetX(14); setOffsetY(8); setWaveAmount(14); setDriftAmount(14); setOrbitAmount(10); setArcAmount(18); setStairAmount(40); setRotationAmount(5); setDepthAmount(12); setPhaseSpread(10); setSizeVariation(0.14); setStretchVariation(0.08); setSlantX(4);
    } else if (mode === 'fan') {
      setOffsetX(10); setOffsetY(6); setWaveAmount(12); setDriftAmount(18); setOrbitAmount(42); setArcAmount(22); setStairAmount(8); setRotationAmount(16); setDepthAmount(30); setPhaseSpread(26); setSizeVariation(0.2); setStretchVariation(0.1); setSlantX(-4);
    } else if (mode === 'helix') {
      setOffsetX(4); setOffsetY(6); setWaveAmount(20); setDriftAmount(8); setOrbitAmount(52); setArcAmount(12); setStairAmount(8); setRotationAmount(12); setDepthAmount(34); setPhaseSpread(34); setSizeVariation(0.26); setStretchVariation(0.12); setSlantX(0);
    } else if (mode === 'burst') {
      setOffsetX(24); setOffsetY(20); setWaveAmount(8); setDriftAmount(34); setOrbitAmount(38); setArcAmount(8); setStairAmount(6); setRotationAmount(18); setDepthAmount(32); setPhaseSpread(30); setSizeVariation(0.3); setStretchVariation(0.16); setSlantX(0);
    } else if (mode === 'bridge') {
      setOffsetX(6); setOffsetY(10); setWaveAmount(10); setDriftAmount(12); setOrbitAmount(8); setArcAmount(40); setStairAmount(18); setRotationAmount(4); setDepthAmount(14); setPhaseSpread(14); setSizeVariation(0.16); setStretchVariation(0.08); setSlantX(0);
    }
  };

  const savePreset = () => {
    if (!presetName.trim()) return;
    setPresets((previous) => [
      ...previous,
      {
        name: presetName.trim(),
        mode: glyphMode,
        text,
        textUnit,
        fontSize,
        letterSpacing,
        lineHeight,
        speed,
        offsetX,
        offsetY,
        waveAmount,
        driftAmount,
        orbitAmount,
        arcAmount,
        stairAmount,
        rotationAmount,
        depthAmount,
        phaseSpread,
        sizeVariation,
        stretchVariation,
        slantX,
        textColor,
        bgColor,
        fontName,
        canvasFormat,
        seed,
      },
    ]);
    setPresetName('');
    setShowPresetInput(false);
  };

  const loadPreset = (preset: GlyphPreset) => {
    setGlyphMode(preset.mode);
    setText(preset.text);
    setTextUnit(preset.textUnit);
    setFontSize(preset.fontSize);
    setLetterSpacing(preset.letterSpacing);
    setLineHeight(preset.lineHeight);
    setSpeed(preset.speed);
    setOffsetX(preset.offsetX);
    setOffsetY(preset.offsetY);
    setWaveAmount(preset.waveAmount);
    setDriftAmount(preset.driftAmount);
    setOrbitAmount(preset.orbitAmount);
    setArcAmount(preset.arcAmount);
    setStairAmount(preset.stairAmount);
    setRotationAmount(preset.rotationAmount);
    setDepthAmount(preset.depthAmount ?? 18);
    setPhaseSpread(preset.phaseSpread ?? 16);
    setSizeVariation(preset.sizeVariation);
    setStretchVariation(preset.stretchVariation);
    setSlantX(preset.slantX);
    setTextColor(preset.textColor);
    setBgColor(preset.bgColor);
    setFontName(preset.fontName || DEFAULT_CANVAS_FONT);
    setCanvasFormat(preset.canvasFormat);
    setSeed(preset.seed);
  };

  const deletePreset = (index: number) => {
    setPresets((previous) => previous.filter((_, presetIndex) => presetIndex !== index));
  };

  const copyFrameToClipboard = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !navigator.clipboard || typeof window.ClipboardItem === 'undefined') return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Copy frame failed:', error);
    }
  }, []);

  const exportFrame = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mimeType = exportFormat === 'png' ? 'image/png' : exportFormat === 'jpg' ? 'image/jpeg' : 'image/webp';
    const quality = exportFormat === 'png' ? undefined : 0.94;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mimeType, quality));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `glyph-${glyphMode}.${exportFormat}`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [exportFormat, glyphMode]);

  const ensureNoiseTexture = useCallback(() => {
    if (noiseTexRef.current) return noiseTexRef.current;
    const noise = document.createElement('canvas');
    noise.width = 128;
    noise.height = 128;
    const noiseCtx = noise.getContext('2d');
    if (!noiseCtx) return noise;
    const image = noiseCtx.createImageData(noise.width, noise.height);
    for (let index = 0; index < image.data.length; index += 4) {
      const seedValue = index / 4;
      const rnd = Math.sin(seedValue * 12.9898 + 78.233) * 43758.5453123;
      const sample = rnd - Math.floor(rnd);
      const value = 84 + Math.floor(sample * 170);
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
    noiseCtx.putImageData(image, 0, 0);
    noiseTexRef.current = noise;
    return noise;
  }, []);

  const applyGlyphPostFx = useCallback((ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, time: number) => {
    const profile = GLYPH_FX[glyphMode];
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

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(fxCanvas, 0, 0);

    const drift = Math.sin(time * (0.36 + profile.pulse * 0.24)) * profile.drift;

    if (profile.glow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let pass = 0; pass < 2; pass += 1) {
        const blur = (1.3 + profile.glow * 5.0) * (pass + 1);
        const shift = drift * (pass === 0 ? 0.85 : -0.65);
        ctx.filter = `blur(${blur}px) saturate(${1.1 + profile.glow * 0.85})`;
        ctx.globalAlpha = 0.045 + profile.glow * (0.085 + pass * 0.06);
        ctx.drawImage(fxCanvas, shift, pass * 0.55);
      }
      ctx.restore();
    }

    if (profile.chroma > 0.01) {
      const split = 0.6 + profile.chroma * 2.7 + Math.abs(drift) * 0.45;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = `saturate(${1.05 + profile.chroma * 0.18}) contrast(${1.04 + profile.chroma * 0.14})`;
      ctx.globalAlpha = 0.035 + profile.chroma * 0.065;
      ctx.drawImage(fxCanvas, split, -split * 0.22);
      ctx.drawImage(fxCanvas, -split, split * 0.28);
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, colorWithAlpha(bgColor, 0.1 + profile.vignette * 0.05));
    gradient.addColorStop(0.45, 'rgba(255, 255, 255, 0.015)');
    gradient.addColorStop(1, `rgba(0, 0, 0, ${0.08 + profile.vignette * 0.1})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (profile.scan > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.024 + profile.scan * 0.06;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      const step = Math.max(2, Math.round(6 - profile.scan * 3));
      const phaseY = Math.floor((time * 68 * (0.72 + profile.scan * 0.8)) % step);
      for (let y = phaseY; y < canvas.height; y += step) {
        ctx.fillRect(0, y, canvas.width, 1);
      }
      ctx.restore();
    }

    if (profile.grain > 0.01) {
      const noise = ensureNoiseTexture();
      const noiseWidth = noise.width;
      const noiseHeight = noise.height;
      const shiftX = Math.floor((time * 24 + profile.hueA * 0.38) % noiseWidth);
      const shiftY = Math.floor((time * 17 + profile.hueB * 0.24) % noiseHeight);
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.018 + profile.grain * 0.05;
      for (let y = -noiseHeight + shiftY; y < canvas.height; y += noiseHeight) {
        for (let x = -noiseWidth + shiftX; x < canvas.width; x += noiseWidth) {
          ctx.drawImage(noise, x, y);
        }
      }
      ctx.restore();
    }

    if (profile.vignette > 0.01) {
      ctx.save();
      const radial = ctx.createRadialGradient(
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.08,
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.78,
      );
      radial.addColorStop(0, 'rgba(0, 0, 0, 0)');
      radial.addColorStop(0.7, `rgba(0, 0, 0, ${0.04 + profile.vignette * 0.08})`);
      radial.addColorStop(1, `rgba(0, 0, 0, ${0.12 + profile.vignette * 0.2})`);
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    ctx.restore();
  }, [bgColor, ensureNoiseTexture, glyphMode]);

  const renderScene = useCallback((timeMs: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const frameWidth = Math.max(1, frameSize.width);
    const frameHeight = Math.max(1, frameSize.height);
    const dpr = getPreviewDpr();
    const pixelWidth = Math.max(1, Math.round(frameWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(frameHeight * dpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${frameWidth}px`;
      canvas.style.height = `${frameHeight}px`;
      setCanvasDims({ w: pixelWidth, h: pixelHeight });
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, frameWidth, frameHeight);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, frameWidth, frameHeight);

    const budget = getEffectBudget({ pixelCount: pixelWidth * pixelHeight });
    const lines = getTextLines(text, textUnit);
    const allVisibleUnits = lines.reduce((sum, line) => sum + line.filter((token) => token.trim()).length, 0);
    const visibleLimit = budgetCount(Math.min(allVisibleUnits, MAX_RENDER_UNITS), budget, 18, Math.min(allVisibleUnits, MAX_RENDER_UNITS));
    const time = isPlaying ? timeMs * 0.001 : 0;
    const fontFamily = fontName || DEFAULT_CANVAS_FONT;
    const lineGap = Math.max(fontSize * 0.2, lineHeight);
    const totalBlockHeight = Math.max(0, (lines.length - 1) * lineGap);
    const startY = frameHeight * 0.5 - totalBlockHeight * 0.5;
    const baseSlant = Math.tan((slantX * Math.PI) / 180);

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${fontSize}px ${fontFamily}`;
    ctx.fontKerning = 'normal';

    const modeWeights = GLYPH_MODE_WEIGHTS[glyphMode];

    let globalUnitIndex = 0;

    lines.forEach((line, lineIndex) => {
      const visibleTokens = line.filter((token) => token.trim());
      const totalUnits = visibleTokens.length;
      const lineT = lines.length > 1 ? (lineIndex / (lines.length - 1)) * 2 - 1 : 0;
      const spaceAdvance = Math.max(fontSize * 0.28, letterSpacing * 0.45);

      let lineWidth = 0;
      line.forEach((token, tokenIndex) => {
        if (token === ' ') {
          lineWidth += spaceAdvance;
          return;
        }
        const tokenWidth = ctx.measureText(token).width;
        lineWidth += tokenWidth;
        if (tokenIndex < line.length - 1) lineWidth += letterSpacing;
      });

      let cursorX = frameWidth * 0.5 - lineWidth * 0.5;
      let visibleIndex = 0;
      const baseY = startY + lineIndex * lineGap;

      line.forEach((token, tokenIndex) => {
        if (token === ' ') {
          cursorX += spaceAdvance;
          return;
        }

        const tokenWidth = ctx.measureText(token).width;
        const baseX = cursorX + tokenWidth * 0.5;
        const spreadT = totalUnits > 1 ? (visibleIndex / (totalUnits - 1)) * 2 - 1 : 0;
        const random = mulberry32(seed + globalUnitIndex * 977 + lineIndex * 173);
        const phase = time * speed + globalUnitIndex * (0.14 + phaseSpread * 0.018) + random() * Math.PI * 2;
        const signedNoiseA = random() - 0.5;
        const signedNoiseB = random() - 0.5;
        const signedNoiseC = random() - 0.5;
        const jitterX = signedNoiseA * offsetX * 2 * modeWeights.offset;
        const jitterY = signedNoiseB * offsetY * 2 * modeWeights.offset;
        const centerPull = 1 - Math.abs(spreadT);
        const edgePull = Math.abs(spreadT);
        const arcLift = -(1 - spreadT * spreadT) * arcAmount * 2.15;
        const waveLift = Math.sin(phase * 1.18 + spreadT * Math.PI * 1.85 + lineT * 0.7) * waveAmount * (0.62 + edgePull * 0.78);
        const lateralDrift = Math.cos(phase * 0.96 + lineT * 0.55 + signedNoiseC * 1.4) * driftAmount * (0.4 + edgePull * 0.56);
        const orbitRadiusX = orbitAmount * (0.82 + edgePull * 0.68);
        const orbitRadiusY = orbitAmount * (0.58 + Math.abs(lineT) * 0.42 + edgePull * 0.24);
        const orbitalX = Math.cos(phase + spreadT * Math.PI * 1.25 + lineT * 0.45) * orbitRadiusX;
        const orbitalY = Math.sin(phase * 1.04 + spreadT * Math.PI * 0.82 + lineT * 0.9) * orbitRadiusY;
        const stairLevel = Math.round(spreadT * 2.5 + (visibleIndex % 2 === 0 ? -0.65 : 0.65));
        const stairLift = stairLevel * stairAmount * 0.78;
        const stairPush = (visibleIndex % 3 - 1) * stairAmount * 0.24;

        let drawX = baseX;
        let drawY = baseY;
        let depthSignal = 0;
        let modeRotationBias = 0;

        if (glyphMode === 'scatter') {
          drawX += jitterX * 1.35 + lateralDrift * 0.96 + signedNoiseA * driftAmount * 0.58;
          drawY += jitterY * 1.24 + waveLift * 0.38 + signedNoiseB * offsetY * 1.05;
          depthSignal = signedNoiseC * 0.32 + edgePull * 0.18;
          modeRotationBias = signedNoiseA * rotationAmount * 0.4;
        } else if (glyphMode === 'arc') {
          drawX += spreadT * Math.abs(spreadT) * driftAmount * 1.45 + Math.sin(phase * 0.48 + spreadT * 2.6) * orbitAmount * 0.18;
          drawY += arcLift * 1.28 + waveLift * 0.24 - edgePull * arcAmount * 0.18;
          depthSignal = centerPull * 0.34 - edgePull * 0.12;
          modeRotationBias = spreadT * rotationAmount * 0.36;
        } else if (glyphMode === 'ribbon') {
          drawX += spreadT * waveAmount * 0.92 + lateralDrift * 0.24 + orbitalX * 0.14;
          drawY += Math.sin(phase * 0.74 + spreadT * Math.PI * 2.8 + lineT * 0.45) * waveAmount * 0.96 + jitterY * 0.22;
          depthSignal = Math.sin(phase + spreadT * 2.4) * 0.3;
          modeRotationBias = Math.sin(phase * 0.62 + spreadT * 2.2) * rotationAmount * 0.18;
        } else if (glyphMode === 'orbit') {
          const orbitAngle = phase * 0.92 + spreadT * Math.PI * 2.3 + lineT * 0.4;
          const orbitRadius = orbitAmount * (1.05 + edgePull * 1.25) + fontSize * 0.12;
          drawX = frameWidth * 0.5 + Math.cos(orbitAngle) * orbitRadius + spreadT * letterSpacing * 0.4;
          drawY = baseY + Math.sin(orbitAngle * 1.06) * orbitRadius * 0.58 + lineT * fontSize * 0.18;
          depthSignal = Math.cos(orbitAngle) * 0.48;
          modeRotationBias = Math.sin(orbitAngle) * rotationAmount * 0.54;
        } else if (glyphMode === 'ladder') {
          drawX += lineIndex * driftAmount * 0.44 + stairPush * 1.45 + visibleIndex * (spreadT === 0 ? 0 : Math.sign(spreadT)) * letterSpacing * 0.14;
          drawY += stairLift * 1.38 + arcLift * 0.14 + (visibleIndex % 2 === 0 ? -1 : 1) * waveAmount * 0.14;
          depthSignal = ((visibleIndex % 3) - 1) * 0.18;
          modeRotationBias = stairLevel * rotationAmount * 0.08;
        } else if (glyphMode === 'fan') {
          const fanAngle = spreadT * 1.22 + Math.sin(phase * 0.32 + visibleIndex * 0.16) * 0.18;
          const fanRadius = fontSize * 0.4 + edgePull * (orbitAmount * 2.1 + driftAmount * 0.9 + lineGap * 0.16);
          drawX = frameWidth * 0.5 + Math.sin(fanAngle) * fanRadius;
          drawY = baseY + Math.cos(fanAngle) * (-fanRadius * 0.56) + centerPull * arcAmount * 0.14;
          depthSignal = Math.cos(fanAngle) * 0.52;
          modeRotationBias = fanAngle * (180 / Math.PI) * 0.34;
        } else if (glyphMode === 'helix') {
          const helixAngle = phase * 0.9 + spreadT * Math.PI * 3.4 + lineT * 0.55;
          const helixRadiusX = orbitAmount * 1.12 + fontSize * 0.22;
          const helixRadiusY = waveAmount * 0.86 + fontSize * 0.12;
          drawX = frameWidth * 0.5 + Math.cos(helixAngle) * helixRadiusX;
          drawY = baseY + spreadT * lineGap * 0.42 + Math.sin(helixAngle * 1.08) * helixRadiusY;
          depthSignal = Math.cos(helixAngle + Math.PI * 0.5) * 0.62;
          modeRotationBias = Math.sin(helixAngle) * rotationAmount * 0.32;
        } else if (glyphMode === 'burst') {
          const burstAngle = spreadT * Math.PI * 1.22 + phase * 0.1 + signedNoiseC * 1.1;
          const burstRadius = (driftAmount * 1.6 + orbitAmount * 0.74 + offsetX * 0.9) * (0.35 + edgePull * 1.28);
          drawX = frameWidth * 0.5 + Math.cos(burstAngle) * burstRadius + signedNoiseA * offsetX * 0.44;
          drawY = baseY + Math.sin(burstAngle) * burstRadius * 0.84 + signedNoiseB * offsetY * 0.44;
          depthSignal = 0.18 + edgePull * 0.54;
          modeRotationBias = burstAngle * (180 / Math.PI) * 0.28;
        } else if (glyphMode === 'bridge') {
          const bridgeSag = centerPull * arcAmount * 1.32;
          const bridgeTension = spreadT * driftAmount * (0.88 + edgePull * 0.64);
          drawX += bridgeTension + Math.sin(phase * 0.38 + spreadT * 2.1) * offsetX * 0.18;
          drawY += bridgeSag + Math.sin(phase * 0.64 + spreadT * 1.3) * waveAmount * 0.18 + stairLevel * stairAmount * 0.22;
          depthSignal = centerPull * 0.28 - edgePull * 0.12;
          modeRotationBias = spreadT * rotationAmount * 0.16;
        }

        const sizeNoise = (random() - 0.5) * 2;
        const stretchNoiseX = (random() - 0.5) * 2;
        const stretchNoiseY = (random() - 0.5) * 2;
        const baseScale = 1 + sizeNoise * sizeVariation * 1.95;
        const stretchX = 1 + stretchNoiseX * stretchVariation * 1.45;
        const stretchY = 1 + stretchNoiseY * stretchVariation * 1.25;
        const pulse = isPlaying ? Math.sin(phase * 1.12 + spreadT * 0.65) * sizeVariation * 0.42 : 0;
        const depthScale = Math.max(0.35, 1 + depthSignal * depthAmount * 0.018);
        const scale = Math.max(0.24, (baseScale + pulse) * depthScale);
        const scaleX = Math.max(0.4, scale * stretchX);
        const scaleY = Math.max(0.4, scale * stretchY);
        const rotation = (((random() - 0.5) * rotationAmount * 2) + modeRotationBias + (isPlaying ? Math.sin(phase * 0.76) * rotationAmount * 0.24 : 0)) * modeWeights.rotation;

        if (globalUnitIndex < visibleLimit) {
          ctx.save();
          ctx.translate(drawX, drawY);
          ctx.rotate((rotation * Math.PI) / 180);
          if (slantX !== 0) ctx.transform(1, 0, baseSlant, 1, 0, 0);
          ctx.scale(scaleX, scaleY);
          ctx.fillText(token, 0, 0);
          ctx.restore();
        }

        cursorX += tokenWidth;
        if (tokenIndex < line.length - 1) cursorX += letterSpacing;
        visibleIndex += 1;
        globalUnitIndex += 1;
      });
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    applyGlyphPostFx(ctx, canvas, time);
  }, [
    applyGlyphPostFx,
    arcAmount,
    bgColor,
    fontName,
    fontSize,
    frameSize.height,
    frameSize.width,
    getPreviewDpr,
    glyphMode,
    isPlaying,
    letterSpacing,
    lineHeight,
    offsetX,
    offsetY,
    orbitAmount,
    depthAmount,
    phaseSpread,
    rotationAmount,
    seed,
    sizeVariation,
    slantX,
    speed,
    stairAmount,
    stretchVariation,
    text,
    textColor,
    textUnit,
    driftAmount,
    waveAmount,
  ]);

  useEffect(() => {
    let frameId = 0;
    let lastTime = 0;

    const loop = (now: number) => {
      if (lastTime && now - lastTime < FRAME_INTERVAL_MS) {
        frameId = window.requestAnimationFrame(loop);
        return;
      }
      lastTime = now;
      renderScene(now);
      if (isPlaying && isAnimationVisible) {
        frameId = window.requestAnimationFrame(loop);
      }
    };

    renderScene(performance.now());
    if (isPlaying && isAnimationVisible) {
      frameId = window.requestAnimationFrame(loop);
    }

    return () => window.cancelAnimationFrame(frameId);
  }, [isAnimationVisible, isPlaying, renderScene]);

  const canvasGap = 14;
  const panelWidth = 350;
  const canvasRightInset = panelOpen ? canvasGap + panelWidth + canvasGap : canvasGap;

  return (
    <div className="w-full h-full relative" style={{ backgroundColor: bgColor }}>
      <div
        ref={containerRef}
        className="absolute flex items-center justify-center overflow-hidden"
        style={{
          left: 0,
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
            width: `${frameSize.width}px`,
            height: `${frameSize.height}px`,
          }}
        >
          <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%', borderRadius: canvasFormat !== 'full' ? '10px' : '0' }} />
          <CanvasGuideOverlay
            open={canvasDims.w > 0 && canvasDims.h > 0}
            frameWidth={canvasDims.w / Math.max(1, getPreviewDpr())}
            frameHeight={canvasDims.h / Math.max(1, getPreviewDpr())}
            accentColor="var(--color-accent)"
            mode="type"
          />
        </div>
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
          borderRadius: '28px',
          bottom: '70px',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        <div className="px-[24px] pt-[22px] pb-[40px] space-y-[12px] overflow-y-auto flex-1 min-h-0">
          <div className="pb-[14px]" style={{ borderBottom: '1px solid var(--surface-border-soft)' }}>
            <div className="flex items-center justify-between mb-[10px]">
              <div className="flex items-center gap-[4px]" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '12px', lineHeight: '1', color: 'var(--color-text-muted)' }}>
                <span>built by</span>
                <span style={{ color: 'var(--color-accent)' }}>jacotu</span>
              </div>
              <div className="flex gap-[6px]">
                <CanvasGuideControls
                  accentColor="var(--color-accent)"
                  fontFamily={FONT}
                  fontFeatureSettings={FONT_FEATURES}
                  mode="type"
                  side="bottom"
                  align="end"
                />
                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                  onClick={() => setIsPlaying((current) => !current)}
                  className="p-[7px] rounded-squircle-sm transition-all"
                  style={{
                    backgroundColor: isPlaying ? 'var(--accent-strong-bg)' : 'var(--accent-soft-bg)',
                    border: isPlaying ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--accent-soft-border)',
                  }}
                >
                  {isPlaying ? <Pause className="w-[15px] h-[15px]" style={{ color: 'var(--color-accent)' }} /> : <Play className="w-[15px] h-[15px]" style={{ color: 'var(--color-accent)' }} />}
                </button>
                <button type="button" aria-label="New seed" onClick={randomizeSeed} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                  <RefreshCw className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                </button>
                <button type="button" aria-label="Copy current frame" onClick={copyFrameToClipboard} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                  <Copy className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                </button>
                <button type="button" aria-label={onTogglePreviewOnly ? 'Hide panels for preview only mode' : panelOpen ? 'Hide settings panel' : 'Show settings panel'} onClick={() => { if (onTogglePreviewOnly) { onTogglePreviewOnly(); return; } setPanelOpen((current) => !current); }} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                  {onTogglePreviewOnly ? (
                    <Expand className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                  ) : panelOpen ? (
                    <PanelRightClose className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                  ) : (
                    <PanelRightOpen className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                  )}
                </button>
                {onClose && (
                  <button type="button" aria-label="Close panel" onClick={onClose} className="p-[7px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                    <X className="w-[15px] h-[15px]" style={{ color: 'var(--color-text-strong)' }} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-[4px] rounded-squircle-lg p-[3px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
              {TOOL_LABELS.map((tool) => (
                <button
                  key={tool.id}
                  onClick={() => tool.id !== 'glyph' && onSwitchTool?.(tool.id)}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool.id === 'glyph' ? 'var(--accent-strong-bg)' : 'transparent',
                    border: tool.id === 'glyph' ? '1px solid var(--accent-surface-border)' : '1px solid transparent',
                    color: tool.id === 'glyph' ? 'var(--color-accent)' : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600,
                    fontSize: '18px',
                    cursor: tool.id === 'glyph' ? 'default' : 'pointer',
                  }}
                >
                  {tool.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '14px', fontFeatureSettings: FONT_FEATURES, display: 'block', marginBottom: '6px' }}>text</label>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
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
              }}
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
                      fontFeatureSettings: FONT_FEATURES,
                      fontSize: '13px',
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <p style={{ marginTop: '6px', fontFamily: FONT, color: 'var(--color-text-faint)', fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
              Based on seeded per-letter transforms: good for one-line studies, poster fragments, and expressive openers.
            </p>
          </div>

          <div className="pt-[4px] grid grid-cols-[5.75rem_minmax(0,1fr)] gap-x-[12px] gap-y-[10px]">
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Color</span>
            <div className="min-w-0"><SiteColorPicker label="Color" value={textColor} onChange={setTextColor} hideLabel /></div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Background</span>
            <div className="min-w-0"><SiteColorPicker label="Background" value={bgColor} onChange={setBgColor} hideLabel /></div>
            <span className="self-center" style={{ fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES, color: 'var(--color-text-muted)' }}>Font</span>
            <div className="flex items-center gap-[6px] min-w-0">
              <button
                onClick={() => fontFileRef.current?.click()}
                className="flex-1 px-[8px] py-[6px] rounded-squircle-sm flex items-center gap-[6px] text-[13px] truncate min-w-0"
                style={{
                  backgroundColor: 'var(--panel-soft-bg)',
                  border: '1px solid var(--surface-border-soft)',
                  color: customFontLabel ? 'var(--color-accent)' : 'var(--color-text-strong)',
                  fontFamily: FONT,
                  fontFeatureSettings: FONT_FEATURES,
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

          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <div className="flex items-center gap-[8px]">
                <span style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Mode</span>
                <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-strong-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                  {GLYPH_MODES.find((mode) => mode.id === glyphMode)?.label ?? glyphMode}
                </span>
              </div>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: 'var(--color-text-muted)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {GLYPH_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => applyGlyphSignature(mode.id)}
                    className="px-[6px] py-[7px] rounded-squircle-sm transition-all text-center truncate"
                    style={{
                      backgroundColor: glyphMode === mode.id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                      border: glyphMode === mode.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                      color: glyphMode === mode.id ? 'var(--color-accent)' : 'var(--color-text-strong)',
                      fontFamily: FONT,
                      fontSize: '13px',
                      fontFeatureSettings: FONT_FEATURES,
                    }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <div className="rounded-squircle-md px-[10px] py-[8px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                <p style={{ fontFamily: FONT, color: 'var(--color-text-faint)', fontSize: '12px', fontFeatureSettings: FONT_FEATURES }}>
                  {GLYPH_MODES.find((mode) => mode.id === glyphMode)?.note}
                </p>
              </div>
            </CollapsibleContent>
          </Collapsible>

          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]">
              <span style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Canvas</span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: 'var(--color-text-muted)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px] space-y-[8px]">
              <p style={{ fontFamily: FONT, color: 'var(--color-text-muted)', fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>{canvasDims.w}×{canvasDims.h}px · seed {seed}</p>
              <div className="grid grid-cols-4 gap-[4px]">
                {FORMAT_ICONS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setCanvasFormat(id)}
                    className="flex flex-col items-center gap-[4px] py-[8px] rounded-squircle-md transition-all"
                    style={{
                      backgroundColor: canvasFormat === id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                      border: canvasFormat === id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                      color: canvasFormat === id ? 'var(--color-accent)' : 'var(--color-text-strong)',
                      fontFamily: FONT,
                      fontSize: '14px',
                      fontFeatureSettings: FONT_FEATURES,
                    }}
                  >
                    <Icon className="w-[16px] h-[16px]" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>

          <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <span style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Settings</span>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[8px]">
              <motion.div
                key={glyphMode}
                layout
                initial={{ opacity: 0.72, scale: 0.995 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1], layout: { duration: 0.38, ease: [0.22, 1, 0.36, 1] } }}
                style={{ transformOrigin: '50% 0%' }}
                className="space-y-[12px]"
              >
                <CustomSlider label="font size" value={fontSize} onValueChange={setFontSize} min={64} max={260} step={1} />
                <CustomSlider label="tracking" value={letterSpacing} onValueChange={setLetterSpacing} min={0} max={96} step={1} />
                <CustomSlider label="line height" value={lineHeight} onValueChange={setLineHeight} min={90} max={260} step={1} />
                <CustomSlider label="speed" value={speed} onValueChange={setSpeed} min={0.1} max={2} step={0.01} />
                <CustomSlider label="phase spread" value={phaseSpread} onValueChange={setPhaseSpread} min={0} max={36} step={1} />
                <CustomSlider label="offset X" value={offsetX} onValueChange={setOffsetX} min={0} max={48} step={1} />
                <CustomSlider label="offset Y" value={offsetY} onValueChange={setOffsetY} min={0} max={48} step={1} />
                <CustomSlider label="wave" value={waveAmount} onValueChange={setWaveAmount} min={0} max={64} step={1} />
                <CustomSlider label="drift" value={driftAmount} onValueChange={setDriftAmount} min={0} max={52} step={1} />
                <CustomSlider label="orbit" value={orbitAmount} onValueChange={setOrbitAmount} min={0} max={72} step={1} />
                <CustomSlider label="arc" value={arcAmount} onValueChange={setArcAmount} min={0} max={72} step={1} />
                <CustomSlider label="stair" value={stairAmount} onValueChange={setStairAmount} min={0} max={64} step={1} />
                <CustomSlider label="rotation" value={rotationAmount} onValueChange={setRotationAmount} min={0} max={24} step={0.5} />
                <CustomSlider label="depth" value={depthAmount} onValueChange={setDepthAmount} min={0} max={40} step={1} />
                <CustomSlider label="size variance" value={sizeVariation} onValueChange={setSizeVariation} min={0} max={0.45} step={0.01} />
                <CustomSlider label="stretch variance" value={stretchVariation} onValueChange={setStretchVariation} min={0} max={0.35} step={0.01} />
                <div className="grid grid-cols-2 gap-[6px]">
                  <div className="rounded-squircle-md px-[10px] py-[8px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                    <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '11px', lineHeight: '13px', color: 'var(--color-text-faint)' }}>smallest glyph</div>
                    <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '15px', lineHeight: '18px', color: 'var(--color-text-strong)' }}>
                      {glyphSizeRange.min}px
                    </div>
                  </div>
                  <div className="rounded-squircle-md px-[10px] py-[8px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                    <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '11px', lineHeight: '13px', color: 'var(--color-text-faint)' }}>largest glyph</div>
                    <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '15px', lineHeight: '18px', color: 'var(--color-text-strong)' }}>
                      {glyphSizeRange.max}px
                    </div>
                  </div>
                </div>
                <CustomSlider label="slant X" value={slantX} onValueChange={setSlantX} min={-24} max={24} step={1} />
              </motion.div>
            </CollapsibleContent>
          </Collapsible>

          <div className="rounded-squircle-xl overflow-hidden" style={{ backgroundColor: 'var(--accent-ghost-bg)', border: '1px solid var(--accent-surface-bg)' }}>
            <Collapsible open={presetsOpen} onOpenChange={setPresetsOpen}>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[8px]">
              <div className="flex items-center gap-[8px]">
                <span style={{ fontFamily: "'Visual', sans-serif", color: 'var(--color-accent)', fontSize: '18px', fontWeight: 600 }}>Presets</span>
                <span className="px-[6px] py-[1px] rounded-squircle-xs" style={{ backgroundColor: 'var(--accent-strong-bg)', color: 'var(--color-accent)', fontFamily: FONT, fontSize: '14px', fontFeatureSettings: FONT_FEATURES }}>
                  {presets.length}
                </span>
              </div>
              <ChevronDown className={`w-[14px] h-[14px] transition-transform ${presetsOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--color-accent)' }} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-[10px] pt-[8px]">
              <div className="rounded-squircle-lg px-[10px] py-[10px] space-y-[6px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
                <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '11px', lineHeight: '13px', color: 'var(--color-text-faint)' }}>
                  Built-in library
                </div>
                <div className="space-y-[6px] max-h-[252px] overflow-y-auto pr-[2px]">
                  {GLYPH_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => applyGlyphSignature(mode.id)}
                      className="w-full text-left rounded-squircle-md px-[10px] py-[8px] transition-colors"
                      style={{
                        backgroundColor: glyphMode === mode.id ? 'var(--accent-surface-strong-bg)' : 'var(--panel-subtle-bg)',
                        border: glyphMode === mode.id ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-[8px]">
                        <div className="min-w-0">
                          <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '13px', lineHeight: '16px', color: glyphMode === mode.id ? 'var(--color-accent)' : 'var(--color-text-strong)' }}>
                            {mode.signature}
                          </div>
                          <div style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '11px', lineHeight: '14px', color: 'var(--color-text-faint)' }}>
                            {mode.note}
                          </div>
                        </div>
                        <span className="shrink-0 px-[6px] py-[2px] rounded-squircle-xs" style={{ backgroundColor: glyphMode === mode.id ? 'var(--accent-strong-bg)' : 'var(--panel-hover-strong-bg)', color: glyphMode === mode.id ? 'var(--color-accent)' : 'var(--color-text-muted)', fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '11px' }}>
                          {mode.label}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              {showPresetInput ? (
                <div className="flex items-center gap-[6px]">
                  <input
                    value={presetName}
                    onChange={(event) => setPresetName(event.target.value)}
                    placeholder="name preset"
                    className="flex-1 rounded-squircle-sm px-[10px] py-[8px] outline-none"
                    style={{
                      backgroundColor: 'var(--panel-hover-strong-bg)',
                      border: '1px solid var(--surface-border-strong)',
                      color: 'var(--color-text-strong)',
                      fontFamily: FONT,
                      fontFeatureSettings: FONT_FEATURES,
                      fontSize: '13px',
                    }}
                  />
                  <button type="button" onClick={savePreset} className="h-[36px] px-[11px] rounded-squircle-sm" style={{ backgroundColor: 'var(--accent-surface-strong-bg)', border: '1px solid var(--accent-surface-strong-border)', color: 'var(--color-accent)' }}>
                    <Save className="w-[14px] h-[14px]" />
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setShowPresetInput(true)} className="w-full h-[36px] rounded-squircle-sm flex items-center justify-center gap-[6px]" style={{ backgroundColor: 'var(--accent-surface-bg)', border: '1px solid var(--accent-surface-border)', color: 'var(--color-accent)', fontFamily: FONT, fontFeatureSettings: FONT_FEATURES, fontSize: '13px' }}>
                  <Save className="w-[12px] h-[12px]" />
                  Save current
                </button>
              )}
              {presets.length > 0 ? (
                <div className="space-y-[6px]">
                  {presets.slice().reverse().map((preset, reverseIndex) => {
                    const actualIndex = presets.length - 1 - reverseIndex;
                    return (
                      <div key={`${preset.name}-${reverseIndex}`} className="flex items-center gap-[6px] rounded-squircle-md px-[10px] py-[8px]" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px solid var(--surface-border-soft)' }}>
                        <button type="button" onClick={() => loadPreset(preset)} className="flex-1 text-left min-w-0" style={{ fontFamily: FONT, fontFeatureSettings: FONT_FEATURES }}>
                          <div className="truncate" style={{ fontSize: '13px', lineHeight: '16px', color: 'var(--color-text-strong)' }}>{preset.name}</div>
                          <div className="truncate" style={{ fontSize: '11px', lineHeight: '13px', color: 'var(--color-text-faint)' }}>{preset.mode} · {preset.textUnit} · seed {preset.seed}</div>
                        </button>
                        <button type="button" aria-label={`Load preset ${preset.name}`} onClick={() => loadPreset(preset)} className="p-[6px] rounded-squircle-sm" style={{ backgroundColor: 'var(--accent-surface-bg)', border: '1px solid var(--accent-surface-border)', color: 'var(--color-accent)' }}>
                          <FolderOpen className="w-[12px] h-[12px]" />
                        </button>
                        <button type="button" onClick={() => deletePreset(actualIndex)} className="p-[6px] rounded-squircle-sm" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)', color: 'var(--color-text-muted)' }}>
                          <Trash2 className="w-[13px] h-[13px]" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="px-[10px] py-[8px] rounded-squircle-md" style={{ backgroundColor: 'var(--panel-subtle-bg)', border: '1px dashed var(--surface-border-soft)', color: 'var(--color-text-muted)', fontFamily: FONT, fontSize: '13px', fontFeatureSettings: FONT_FEATURES }}>
                  No presets yet. Save the current glyph study here.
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
        <div className="p-[10px] space-y-[6px]">
          {!isPlaying && (
            <p style={{ fontFamily: FONT, fontSize: '14px', color: 'var(--color-text-muted)', fontFeatureSettings: FONT_FEATURES }}>
              Frame frozen — export saves this frame
            </p>
          )}
          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              onClick={exportFrame}
              className="flex-1 px-[12px] py-[6px] rounded-squircle-md transition-all flex items-center justify-center gap-[6px]"
              style={{
                backgroundColor: 'var(--accent-surface-strong-bg)',
                border: '1px solid var(--accent-surface-strong-border)',
                color: 'var(--color-accent)',
                fontFamily: FONT,
                fontSize: '16px',
                fontFeatureSettings: FONT_FEATURES,
                cursor: 'pointer',
                height: '28px',
                transition: 'all 0.3s ease-in-out',
              }}
            >
              <Download className="w-[14px] h-[14px]" />
              Export
            </button>
            <div className="flex gap-[2px]">
              {(['png', 'jpg', 'webp'] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  onClick={() => setExportFormat(format)}
                  className="px-[12px] py-[6px] rounded-squircle-md transition-all uppercase flex items-center justify-center"
                  style={{
                    backgroundColor: exportFormat === format ? 'var(--accent-surface-strong-bg)' : 'var(--panel-soft-bg)',
                    border: exportFormat === format ? '1px solid var(--accent-surface-strong-border)' : '1px solid var(--surface-border-soft)',
                    color: exportFormat === format ? 'var(--color-accent)' : 'var(--color-text-strong)',
                    fontFamily: FONT,
                    fontSize: '16px',
                    fontFeatureSettings: FONT_FEATURES,
                    cursor: 'pointer',
                    height: '28px',
                    transition: 'all 0.3s ease-in-out',
                  }}
                >
                  {format}
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
