import { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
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
import { WARP_EFFECTS, getWarpEffectDescription, type WarpEffect } from '../lib/effect-catalog';
import { getAdaptivePreviewSize, getInteractiveCanvasDpr, getProgressivePreviewSize, getRenderProfile } from '../lib/render-profile';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { FrameCropOverlay } from './ui/FrameCropOverlay';
import { CanvasControlOverlay } from './ui/CanvasControlOverlay';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { RasterExamplesTray } from './ui/RasterExamplesTray';
import { DEFAULT_FRAME_CROP_SETTINGS, drawFrameCropToCanvas, normalizeFrameCropSettings, type FrameCropSettings } from '../lib/frame-crop';
import { clampSeedToFourDigits, normalizeWarpPresetType } from '../lib/preset-normalization';
import { useEffectGridKeyboardNavigation } from '../lib/effect-grid-keyboard';
import { buildSharedPresetUrl, downloadPresetPayload } from '../lib/preset-share';
import { useRasterHistory } from '../lib/use-raster-history';
import { useRasterTaskStatus } from '../lib/use-raster-task-status';
import { RasterTaskStatus } from './ui/RasterTaskStatus';
import { RasterResolutionNotice } from './ui/RasterResolutionNotice';
import { canvasToUrlWithFallback, clearManagedObjectUrl, replaceManagedObjectUrl, revokeObjectUrl } from '../lib/object-url';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';

interface WarpToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'blur' | 'color' | 'warp') => void;
  onTogglePreviewOnly?: () => void;
  initialWarpType?: WarpType;
  onInitialEffectApplied?: () => void;
  initialSharedPresetData?: Record<string, unknown> | null;
  onInitialSharedPresetApplied?: () => void;
  initialSessionRestoreData?: Record<string, unknown> | null;
  onInitialSessionRestoreApplied?: () => void;
  onSessionSnapshotChange?: (snapshot: Record<string, unknown>) => void;
}

type WarpType = WarpEffect;

const WARP_GPU_PREVIEW_ELIGIBLE = new Set<WarpType>();

const WARP_COMPOSITE_SEED_ENABLED_TYPES = new Set<WarpType>([
  'tiles',
  'turbulence',
  'jitter',
  'voronoi',
  'crystallize',
  'fragment',
  'shard',
  'eddy',
  'fracture',
  'loom',
  'scanner',
  'braid',
  'chladni',
]);

const HEAVY_WARP_PREVIEW_TYPES = new Set<WarpType>([
  'kaleidoscope',
  'liquify',
  'tiles',
  'turbulence',
  'displace',
  'voronoi',
  'crystallize',
  'fragment',
  'shard',
  'fracture',
  'scanner',
  'caustic',
  'droste',
  'braid',
]);

// Theme colors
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

// Custom slider - unified with BlurTool style, larger grab area
function CustomSlider({ value, onValueChange, min, max, step = 0.01, label }: {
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

export function WarpTool({
  onClose,
  onSwitchTool,
  onTogglePreviewOnly,
  initialWarpType,
  onInitialEffectApplied,
  initialSharedPresetData,
  onInitialSharedPresetApplied,
  initialSessionRestoreData,
  onInitialSessionRestoreApplied,
  onSessionSnapshotChange,
}: WarpToolProps) {
  const [warpType, setWarpType] = useState<WarpType>(initialWarpType ?? 'pageFold');
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const { status: taskStatus, setStatus: updateTaskStatus } = useRasterTaskStatus();
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [exportFormat, setExportFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [imageDisplaySize, setImageDisplaySize] = useState<{ width: number; height: number } | null>(null);
  
  // Page Fold (dramatic paper fold)
  const [foldAngle, setFoldAngle] = useState(58);
  const [foldPosition, setFoldPosition] = useState(0.5);
  const [foldDirection, setFoldDirection] = useState(0);
  const [foldIntensity, setFoldIntensity] = useState(0.42);
  const [foldShadows, setFoldShadows] = useState(0.6);
  
  // Wave
  const [waveAmplitude, setWaveAmplitude] = useState(28);
  const [waveFrequency, setWaveFrequency] = useState(0.04);
  const [waveSpeed, setWaveSpeed] = useState(0);
  const [waveDirection, setWaveDirection] = useState(0);
  const [wavePhase, setWavePhase] = useState(0);
  const [waveDetail, setWaveDetail] = useState(0.35);
  const [waveChop, setWaveChop] = useState(0.22);
  const [waveRadial, setWaveRadial] = useState(0.28);
  const [waveCenterX, setWaveCenterX] = useState(0.5);
  const [waveCenterY, setWaveCenterY] = useState(0.5);
  
  // Ripple
  const [rippleRadius, setRippleRadius] = useState(0.55);
  const [rippleStrength, setRippleStrength] = useState(62);
  const [rippleWaves, setRippleWaves] = useState(4);
  const [rippleCenterX, setRippleCenterX] = useState(0.5);
  const [rippleCenterY, setRippleCenterY] = useState(0.5);
  const [ripplePhase, setRipplePhase] = useState(0);
  
  // Cubify/Brick/Dent shared lens controls
  const [bulgeAmount, setBulgeAmount] = useState(0.62);
  const [bulgeRadius, setBulgeRadius] = useState(0.35);
  const [bulgeCenterX, setBulgeCenterX] = useState(0.5);
  const [bulgeCenterY, setBulgeCenterY] = useState(0.5);
  
  // Twirl
  const [twirlAngle, setTwirlAngle] = useState(220);
  const [twirlRadius, setTwirlRadius] = useState(0.42);
  const [twirlCenterX, setTwirlCenterX] = useState(0.5);
  const [twirlCenterY, setTwirlCenterY] = useState(0.5);
  
  // Spherize
  const [sphereAmount, setSphereAmount] = useState(0.58);
  const [sphereRadius, setSphereRadius] = useState(0.35);
  
  // Fisheye
  const [fisheyeAmount, setFisheyeAmount] = useState(0.58);
  const [fisheyeRadius, setFisheyeRadius] = useState(0.45);
  const [fisheyeCurve, setFisheyeCurve] = useState(0.45);
  const [fisheyeZoom, setFisheyeZoom] = useState(1.0);
  const [fisheyeAspect, setFisheyeAspect] = useState(0);
  const [fisheyeMode, setFisheyeMode] = useState(0);
  
  // Prism
  const [barrelAmount, setBarrelAmount] = useState(0.28);
  const [barrelZoom, setBarrelZoom] = useState(1.05);
  
  // Swirl
  const [swirlAngle, setSwirlAngle] = useState(420);
  const [swirlRadius, setSwirlRadius] = useState(0.38);
  const [swirlCenterX, setSwirlCenterX] = useState(0.5);
  const [swirlCenterY, setSwirlCenterY] = useState(0.5);
  
  // Kaleidoscope
  const [kaleidSides, setKaleidSides] = useState(8);
  const [kaleidAngle, setKaleidAngle] = useState(0);
  const [kaleidOffset, setKaleidOffset] = useState(0);
  const [kaleidScale, setKaleidScale] = useState(1.08);
  const [kaleidRotation, setKaleidRotation] = useState(0);
  const [kaleidMirror, setKaleidMirror] = useState(true);
  const [kaleidStyle, setKaleidStyle] = useState(0);
  const [kaleidMode, setKaleidMode] = useState(0);
  const [kaleidPulse, setKaleidPulse] = useState(0.18);
  const [kaleidDepth, setKaleidDepth] = useState(3);
  const [kaleidFacet, setKaleidFacet] = useState(0.42);
  const [kaleidAperture, setKaleidAperture] = useState(0.32);
  
  // Liquify
  const [liquifyRadius, setLiquifyRadius] = useState(90);
  const [liquifyStrength, setLiquifyStrength] = useState(0.58);
  const [liquifyCenterX, setLiquifyCenterX] = useState(0.5);
  const [liquifyCenterY, setLiquifyCenterY] = useState(0.5);
  const [liquifyMode, setLiquifyMode] = useState(0);
  
  // Tiles
  const [tilesCount, setTilesCount] = useState(6);
  const [tilesOffset, setTilesOffset] = useState(0.14);
  
  // Turbulence
  const [turbulenceAmount, setTurbulenceAmount] = useState(28);
  const [turbulenceScale, setTurbulenceScale] = useState(0.08);
  const [turbulenceOctaves, setTurbulenceOctaves] = useState(5);
  const [turbulenceSpeed, setTurbulenceSpeed] = useState(0);
  
  // Displace
  const [displaceStrength, setDisplaceStrength] = useState(26);
  const [displaceChannel, setDisplaceChannel] = useState(0);
  const [displaceDirection, setDisplaceDirection] = useState(0);
  const [displaceBlur, setDisplaceBlur] = useState(2.5);
  const [displaceInvert, setDisplaceInvert] = useState(false);
  const [displaceMapMode, setDisplaceMapMode] = useState<'image' | 'uploaded'>('image');
  const [displaceMapName, setDisplaceMapName] = useState<string | null>(null);
  const [displaceMapVersion, setDisplaceMapVersion] = useState(0);
  
  // Voronoi
  const [voronoiCells, setVoronoiCells] = useState(24);
  const [voronoiDistortion, setVoronoiDistortion] = useState(0.38);
  const [voronoiSeed, setVoronoiSeed] = useState(0);
  const [voronoiMode, setVoronoiMode] = useState(0);
  
  // Crystallize
  const [crystalSize, setCrystalSize] = useState(36);
  const [crystalAmount, setCrystalAmount] = useState(0.58);
  const [crystalSeed, setCrystalSeed] = useState(0);
  
  // Fragment
  const [fragmentCount, setFragmentCount] = useState(12);
  const [fragmentSize, setFragmentSize] = useState(0.35);
  const [fragmentRotation, setFragmentRotation] = useState(0);
  const [fragmentOffset, setFragmentOffset] = useState(0.24);
  
  // Spiral
  const [spiralTurns, setSpiralTurns] = useState(4);
  const [spiralRadius, setSpiralRadius] = useState(0.55);
  const [spiralCenterX, setSpiralCenterX] = useState(0.5);
  const [spiralCenterY, setSpiralCenterY] = useState(0.5);
  const [spiralDirection, setSpiralDirection] = useState(0);
  
  // Orbit
  const [pinwheelArms, setPinwheelArms] = useState(5);
  const [pinwheelStrength, setPinwheelStrength] = useState(0.58);
  const [pinwheelCenterX, setPinwheelCenterX] = useState(0.5);
  const [pinwheelCenterY, setPinwheelCenterY] = useState(0.5);
  const [pinwheelRotation, setPinwheelRotation] = useState(0);
  
  // Morph
  const [morphAmount, setMorphAmount] = useState(0.58);
  const [morphFrequency, setMorphFrequency] = useState(0.12);
  const [morphPhase, setMorphPhase] = useState(0);
  const [morphMode, setMorphMode] = useState(0);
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
  
  // Zoom and pan
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadHovered, setIsUploadHovered] = useState(false);
  const [rejectShake, setRejectShake] = useState(0);
  const [presets, setPresets] = useStoredPresets<{ id: string; name: string; data: Record<string, unknown> }>('warpPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(true);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const appliedSharedPresetSignatureRef = useRef<string | null>(null);
  const appliedSessionRestoreSignatureRef = useRef<string | null>(null);
  const sessionSnapshotRef = useRef<Record<string, unknown> | null>(null);
  const lastReportedSessionSnapshotRef = useRef<string | null>(null);
  const uploadedImageUrlRef = useRef<string | null>(null);
  const processedImageUrlRef = useRef<string | null>(null);
  const basePreviewImageUrlRef = useRef<string | null>(null);
  const displaceMapUrlRef = useRef<string | null>(null);

  // Apply initial effect from command palette and notify parent
  useEffect(() => {
    if (initialWarpType != null && onInitialEffectApplied) {
      setWarpType(initialWarpType);
      onInitialEffectApplied();
    }
  }, [initialWarpType, onInitialEffectApplied]);
  
  const buildWarpPresetData = () => ({
      warpType,
      foldAngle, foldPosition, foldDirection, foldIntensity, foldShadows,
      waveAmplitude, waveFrequency, waveSpeed, waveDirection, wavePhase, waveDetail, waveChop, waveRadial, waveCenterX, waveCenterY,
      rippleRadius, rippleStrength, rippleWaves, rippleCenterX, rippleCenterY, ripplePhase,
      bulgeAmount, bulgeRadius, bulgeCenterX, bulgeCenterY,
      twirlAngle, twirlRadius, twirlCenterX, twirlCenterY,
      sphereAmount, sphereRadius,
      fisheyeAmount, fisheyeRadius, fisheyeCurve, fisheyeZoom, fisheyeAspect, fisheyeMode,
      barrelAmount, barrelZoom,
      swirlAngle, swirlRadius, swirlCenterX, swirlCenterY,
      kaleidSides, kaleidAngle, kaleidOffset, kaleidScale, kaleidRotation, kaleidMirror, kaleidStyle, kaleidMode, kaleidPulse, kaleidDepth, kaleidFacet, kaleidAperture,
      liquifyRadius, liquifyStrength, liquifyCenterX, liquifyCenterY, liquifyMode,
      tilesCount, tilesOffset,
      turbulenceAmount, turbulenceScale, turbulenceOctaves, turbulenceSpeed,
      displaceStrength, displaceChannel, displaceDirection, displaceBlur, displaceInvert, displaceMapMode, displaceMapName,
      voronoiCells, voronoiDistortion, voronoiSeed, voronoiMode,
      crystalSize, crystalAmount, crystalSeed,
      fragmentCount, fragmentSize, fragmentRotation, fragmentOffset,
      spiralTurns, spiralRadius, spiralCenterX, spiralCenterY, spiralDirection,
      pinwheelArms, pinwheelStrength, pinwheelCenterX, pinwheelCenterY, pinwheelRotation,
      morphAmount, morphFrequency, morphPhase, morphMode,
      blendMode, effectOpacity, maskMode, maskCenterX, maskCenterY, maskRadius, maskFeather, maskAngle, invertMask,
      vignetteStrength, grainStrength,
      seedLock, effectSeed,
      frameCrop: { x: frameCropX, y: frameCropY, width: frameCropWidth, height: frameCropHeight },
      frameCropX, frameCropY, frameCropWidth, frameCropHeight,
  });

  const sessionSnapshot = buildWarpPresetData();
  const sessionSnapshotSignature = JSON.stringify(sessionSnapshot);
  sessionSnapshotRef.current = sessionSnapshot;

  // Save preset
  const savePreset = () => {
    if (!presetName.trim()) return;

    const newPreset = {
      id: Date.now().toString(),
      name: presetName.trim(),
      data: buildWarpPresetData(),
    };
    
    const updated = [...presets, newPreset];
    setPresets(updated);
    setPresetName('');
    setShowPresetInput(false);
  };

  const downloadCurrentPreset = () => {
    const payload = {
      v: 1 as const,
      tool: 'warp' as const,
      name: presetName.trim() || `${warpType} preset`,
      data: buildWarpPresetData(),
    };
    downloadPresetPayload(payload);
    toast.success('Preset downloaded', {
      description: 'Saved as JSON file.',
    });
  };

  const shareCurrentPresetLink = async () => {
    const payload = {
      v: 1 as const,
      tool: 'warp' as const,
      name: presetName.trim() || `${warpType} preset`,
      data: buildWarpPresetData(),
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
  const loadPreset = (preset: { id: string; name: string; data: Record<string, unknown> }) => {
    const d = preset.data;
    setWarpType(normalizeWarpPresetType(d.warpType));
    setFoldAngle(d.foldAngle ?? 45);
    setFoldPosition(d.foldPosition ?? 0.5);
    setFoldDirection(d.foldDirection ?? 0);
    setFoldIntensity(d.foldIntensity ?? 0.3);
    setFoldShadows(d.foldShadows ?? 0.5);
    setWaveAmplitude(d.waveAmplitude ?? 20);
    setWaveFrequency(d.waveFrequency ?? 0.05);
    setWavePhase(d.wavePhase ?? 0);
    setWaveSpeed(d.waveSpeed ?? 0);
    setWaveDirection(d.waveDirection ?? 0);
    setWaveDetail(d.waveDetail ?? 0.35);
    setWaveChop(d.waveChop ?? 0.22);
    setWaveRadial(d.waveRadial ?? 0.28);
    setWaveCenterX(d.waveCenterX ?? 0.5);
    setWaveCenterY(d.waveCenterY ?? 0.5);
    setRippleRadius(d.rippleRadius ?? 0.3);
    setRippleStrength(d.rippleStrength ?? 50);
    setRipplePhase(d.ripplePhase ?? 0);
    setRippleWaves(d.rippleWaves ?? 3);
    setRippleCenterX(d.rippleCenterX ?? 0.5);
    setRippleCenterY(d.rippleCenterY ?? 0.5);
    setBulgeAmount(d.bulgeAmount ?? 0.3);
    setBulgeRadius(d.bulgeRadius ?? 0.3);
    setBulgeCenterX(d.bulgeCenterX ?? 0.5);
    setBulgeCenterY(d.bulgeCenterY ?? 0.5);
    setTwirlAngle(d.twirlAngle ?? 180);
    setTwirlRadius(d.twirlRadius ?? 0.3);
    setTwirlCenterX(d.twirlCenterX ?? 0.5);
    setTwirlCenterY(d.twirlCenterY ?? 0.5);
    setSphereAmount(d.sphereAmount ?? 0.3);
    setSphereRadius(d.sphereRadius ?? 0.3);
    setFisheyeAmount(d.fisheyeAmount ?? 0.5);
    setFisheyeRadius(d.fisheyeRadius ?? 0.5);
    setFisheyeCurve(d.fisheyeCurve ?? 0.45);
    setFisheyeZoom(d.fisheyeZoom ?? 1.0);
    setFisheyeAspect(d.fisheyeAspect ?? 0);
    setFisheyeMode(d.fisheyeMode ?? 0);
    setBarrelAmount(d.barrelAmount ?? 0.2);
    setBarrelZoom(d.barrelZoom ?? 1.0);
    setSwirlAngle(d.swirlAngle ?? 360);
    setSwirlRadius(d.swirlRadius ?? 0.3);
    setSwirlCenterX(d.swirlCenterX ?? 0.5);
    setSwirlCenterY(d.swirlCenterY ?? 0.5);
    setKaleidSides(d.kaleidSides ?? 6);
    setKaleidAngle(d.kaleidAngle ?? 0);
    const loadedKaleidOffset = d.kaleidOffset ?? 0;
    setKaleidOffset(loadedKaleidOffset > 180 ? loadedKaleidOffset - 360 : loadedKaleidOffset);
    setKaleidScale(d.kaleidScale ?? 1.0);
    setKaleidRotation(d.kaleidRotation ?? 0);
    setKaleidMirror(d.kaleidMirror ?? true);
    setKaleidStyle(d.kaleidStyle ?? 0);
    setKaleidMode(d.kaleidMode ?? 0);
    setKaleidPulse(d.kaleidPulse ?? 0.18);
    setKaleidDepth(d.kaleidDepth ?? 3);
    setKaleidFacet(d.kaleidFacet ?? 0.42);
    setKaleidAperture(d.kaleidAperture ?? 0.32);
    setLiquifyRadius(d.liquifyRadius ?? 90);
    setLiquifyStrength(d.liquifyStrength ?? 0.5);
    setLiquifyCenterX(d.liquifyCenterX ?? 0.5);
    setLiquifyCenterY(d.liquifyCenterY ?? 0.5);
    setLiquifyMode(d.liquifyMode ?? 0);
    setTilesCount(d.tilesCount ?? 3);
    setTilesOffset(d.tilesOffset ?? 0);
    setTurbulenceAmount(d.turbulenceAmount ?? 20);
    setTurbulenceScale(d.turbulenceScale ?? 0.1);
    setTurbulenceOctaves(d.turbulenceOctaves ?? 4);
    setTurbulenceSpeed(d.turbulenceSpeed ?? 0);
    setDisplaceStrength(d.displaceStrength ?? 20);
    setDisplaceChannel(d.displaceChannel ?? 0);
    setDisplaceDirection(d.displaceDirection ?? 0);
    setDisplaceBlur(d.displaceBlur ?? 2);
    setDisplaceInvert(d.displaceInvert ?? false);
    setDisplaceMapMode(
      d.displaceMapMode === 'uploaded' && displaceMapImageRef.current ? 'uploaded' : 'image',
    );
    setVoronoiCells(d.voronoiCells ?? 20);
    setVoronoiDistortion(d.voronoiDistortion ?? 0.3);
    setVoronoiSeed(d.voronoiSeed ?? 0);
    setVoronoiMode(d.voronoiMode ?? 0);
    setCrystalSize(d.crystalSize ?? 30);
    setCrystalAmount(d.crystalAmount ?? 0.5);
    setCrystalSeed(d.crystalSeed ?? 0);
    setFragmentCount(d.fragmentCount ?? 10);
    setFragmentSize(d.fragmentSize ?? 0.3);
    setFragmentRotation(d.fragmentRotation ?? 0);
    setFragmentOffset(d.fragmentOffset ?? 0.2);
    setSpiralTurns(d.spiralTurns ?? 3);
    setSpiralRadius(d.spiralRadius ?? 0.5);
    setSpiralCenterX(d.spiralCenterX ?? 0.5);
    setSpiralCenterY(d.spiralCenterY ?? 0.5);
    setSpiralDirection(d.spiralDirection ?? 0);
    setPinwheelArms(d.pinwheelArms ?? 4);
    setPinwheelStrength(d.pinwheelStrength ?? 0.5);
    setPinwheelCenterX(d.pinwheelCenterX ?? 0.5);
    setPinwheelCenterY(d.pinwheelCenterY ?? 0.5);
    setPinwheelRotation(d.pinwheelRotation ?? 0);
    setMorphAmount(d.morphAmount ?? 0.5);
    setMorphFrequency(d.morphFrequency ?? 0.1);
    setMorphPhase(d.morphPhase ?? 0);
    setMorphMode(d.morphMode ?? 0);
    setBlendMode((d.blendMode as EffectBlendMode) ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.blendMode);
    setEffectOpacity(d.effectOpacity ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.opacity);
    setMaskMode((d.maskMode as EffectMaskMode) ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskMode);
    setMaskCenterX(d.maskCenterX ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskCenterX);
    setMaskCenterY(d.maskCenterY ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskCenterY);
    setMaskRadius(d.maskRadius ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskRadius);
    setMaskFeather(d.maskFeather ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskFeather);
    setMaskAngle(d.maskAngle ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.maskAngle);
    setInvertMask(d.invertMask ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.invertMask);
    setVignetteStrength(d.vignetteStrength ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.vignetteStrength ?? 0);
    setGrainStrength(d.grainStrength ?? DEFAULT_EFFECT_COMPOSITE_SETTINGS.grainStrength ?? 0);
    setSeedLock(d.seedLock ?? true);
    setEffectSeed(clampSeedToFourDigits(d.effectSeed ?? 1337));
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
  };

  const {
    canUndo,
    canRedo,
    undo,
    redo,
    reset: resetHistory,
  } = useRasterHistory<Record<string, unknown>>({
    snapshot: buildWarpPresetData(),
    applySnapshot: (snapshot) => loadPreset({
      id: 'history',
      name: 'History',
      data: snapshot,
    }),
    enabled: Boolean(uploadedImage),
  });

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
      description: 'Recovered your last warp setup.',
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
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const compareFrameRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainFileInputRef = useRef<HTMLInputElement>(null);
  const displaceMapInputRef = useRef<HTMLInputElement>(null);
  const originalImageRef = useRef<HTMLImageElement | null>(null);
  const displaceMapImageRef = useRef<HTMLImageElement | null>(null);
  const processingRef = useRef(false);
  const queuedProcessRef = useRef<boolean | null>(null);
  const canvasSizeRef = useRef<{ width: number; height: number } | null>(null);
  const previewRequestIdRef = useRef(0);
  const previewRefineTimerRef = useRef<number | null>(null);
  const demoImageLoadedRef = useRef(false);
  const gpuTempARef = useRef<HTMLCanvasElement | null>(null);
  const renderProfileRef = useRef(getRenderProfile());
  const gpuFailureCountRef = useRef(0);
  const gpuRetryAfterRef = useRef(0);

  useEffect(() => () => {
    if (previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    clearManagedObjectUrl(uploadedImageUrlRef);
    clearManagedObjectUrl(processedImageUrlRef);
    clearManagedObjectUrl(basePreviewImageUrlRef);
    clearManagedObjectUrl(displaceMapUrlRef);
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

  const getGpuTempCanvas = (ref: React.MutableRefObject<HTMLCanvasElement | null>, w: number, h: number) => {
    if (!ref.current) ref.current = document.createElement('canvas');
    if (ref.current.width !== w || ref.current.height !== h) {
      ref.current.width = w;
      ref.current.height = h;
    }
    return ref.current;
  };

  const tryGpuPreview = useCallback((
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    w: number,
    h: number,
    seedValue: number,
  ): boolean => {
    if (!WARP_GPU_PREVIEW_ELIGIBLE.has(warpType)) return false;

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const fract = (v: number) => v - Math.floor(v);
    const hash2 = (x: number, y: number, seed = 0) => fract(Math.sin((x + seed * 19.19) * 127.1 + (y + seed * 7.31) * 311.7) * 43758.5453123);
    const tempA = getGpuTempCanvas(gpuTempARef, w, h);
    const tctxA = tempA.getContext('2d');
    if (!tctxA) return false;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    tctxA.clearRect(0, 0, w, h);

    switch (warpType) {
      case 'wave': {
        const bandH = Math.max(2, Math.round(2 + (1 - waveDetail) * 5));
        const amp = waveAmplitude * (0.2 + waveDetail * 0.58);
        const freq = Math.max(0.6, waveFrequency * 90 + 1.4);
        const phase = wavePhase * Math.PI * 2 + waveSpeed * 0.35;
        const dir = waveDirection * Math.PI / 180;
        const cosD = Math.cos(dir);
        const sinD = Math.sin(dir);
        const cx = waveCenterX * w;
        const cy = waveCenterY * h;
        for (let y = 0; y < h; y += bandH) {
          const sliceH = Math.min(bandH, h - y);
          const ny = y / h;
          const dy = (y - cy) / Math.max(1, h);
          const radialFalloff = 1 - clamp(Math.abs(dy) * (0.55 + waveRadial * 0.9), 0, 0.94);
          const wave = Math.sin(ny * freq * Math.PI * 2 + phase);
          const chop = 1 + Math.abs(wave) * (waveChop * 1.4);
          const offset = wave * amp * chop * radialFalloff;
          const ox = cosD * offset;
          const oy = sinD * offset * 0.45;
          ctx.drawImage(img, 0, y, w, sliceH, ox, y + oy, w, sliceH);
        }
        break;
      }
      case 'tiles': {
        const count = clamp(Math.round(tilesCount), 2, 24);
        const tileW = Math.max(4, Math.floor(w / count));
        const tileH = Math.max(4, Math.floor(h / count));
        const offsetPx = tilesOffset * Math.min(tileW, tileH);
        for (let ty = 0; ty < count; ty++) {
          for (let tx = 0; tx < count; tx++) {
            const sx = tx * tileW;
            const sy = ty * tileH;
            const sw = tx === count - 1 ? w - sx : tileW;
            const sh = ty === count - 1 ? h - sy : tileH;
            const phase = ((tx + ty) % 2 === 0 ? -1 : 1) * offsetPx;
            const dx = sx + phase * (0.2 + tx / Math.max(1, count - 1));
            const dy = sy + phase * (0.18 + ty / Math.max(1, count - 1));
            ctx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
          }
        }
        break;
      }
      case 'jitter': {
        const block = Math.max(6, Math.round(30 - clamp(turbulenceScale * 150, 0, 20)));
        const amount = Math.max(1.5, turbulenceAmount * 0.16);
        for (let by = 0; by < h; by += block) {
          for (let bx = 0; bx < w; bx += block) {
            const bw = Math.min(block, w - bx);
            const bh = Math.min(block, h - by);
            const rnd = hash2(bx, by, (seedValue >>> 0) * 0.0001);
            const angle = rnd * Math.PI * 2;
            const dist = (rnd - 0.5) * 2 * amount;
            const ox = Math.cos(angle) * dist;
            const oy = Math.sin(angle) * dist;
            ctx.drawImage(img, bx, by, bw, bh, bx + ox, by + oy, bw, bh);
          }
        }
        break;
      }
      case 'scanner': {
        ctx.drawImage(img, 0, 0, w, h);
        const strength = 2.2 + turbulenceAmount * 0.04;
        const band = Math.max(2, Math.round(3 + waveDetail * 4));
        for (let y = 0; y < h; y += band) {
          const scan = Math.sin((y / h) * (22 + waveFrequency * 120) + wavePhase * Math.PI * 2);
          const ox = scan * strength;
          const sh = Math.min(band, h - y);
          ctx.drawImage(img, 0, y, w, sh, ox, y, w, sh);
        }
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      case 'slit': {
        const strips = Math.max(10, Math.round(24 + waveDetail * 34));
        const stripW = Math.max(2, Math.floor(w / strips));
        const amp = Math.max(3, waveAmplitude * 0.12);
        for (let x = 0; x < w; x += stripW) {
          const sw = Math.min(stripW, w - x);
          const nx = x / w;
          const oy = Math.sin(nx * Math.PI * 2 * (2 + waveFrequency * 32) + wavePhase * Math.PI * 2) * amp;
          ctx.drawImage(img, x, 0, sw, h, x, oy, sw, h);
        }
        break;
      }
      case 'prism': {
        tctxA.drawImage(img, 0, 0, w, h);
        const split = Math.max(1, barrelAmount * 20 + fisheyeAmount * 8);
        const angle = (swirlAngle + waveDirection) * Math.PI / 180;
        const ox = Math.cos(angle) * split;
        const oy = Math.sin(angle) * split;
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.24 + barrelAmount * 0.22;
        ctx.filter = `saturate(${120 + barrelAmount * 65}%)`;
        ctx.drawImage(tempA, ox, oy, w, h);
        ctx.globalAlpha = 0.2 + barrelAmount * 0.18;
        ctx.drawImage(tempA, -ox, -oy, w, h);
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      default:
        ctx.restore();
        return false;
    }

    ctx.restore();
    return true;
  }, [
    warpType,
    waveAmplitude,
    waveFrequency,
    waveSpeed,
    waveDirection,
    wavePhase,
    waveDetail,
    waveChop,
    waveRadial,
    waveCenterX,
    waveCenterY,
    tilesCount,
    tilesOffset,
    turbulenceAmount,
    turbulenceScale,
    barrelAmount,
    fisheyeAmount,
    swirlAngle,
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
    const canvas = forExport ? canvasRef.current : previewCanvasRef.current;
    if (!canvas) return;
    if (!forExport && previewPass === 'auto' && previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    const activePreviewRequestId = !forExport && previewPass === 'auto'
      ? ++previewRequestIdRef.current
      : (previewRequestId ?? previewRequestIdRef.current);

    const profile = renderProfileRef.current;
    const hasComposite =
      blendMode !== 'normal'
      || effectOpacity < 0.999
      || maskMode !== 'none'
      || invertMask
      || vignetteStrength > 0.0001
      || grainStrength > 0.0001;
    const canGpuType = WARP_GPU_PREVIEW_ELIGIBLE.has(warpType);
    const preferCpuReadback = forExport || hasComposite || !canGpuType || !profile.supportsCanvasFilter;
    const ctx = canvas.getContext('2d', preferCpuReadback ? { willReadFrequently: true } : undefined);
    if (!ctx) return;
    
    const img = originalImageRef.current;
    const dpr = getInteractiveCanvasDpr(2);
    const containerMax = imageContainerRef.current
      ? Math.max(imageContainerRef.current.clientWidth, imageContainerRef.current.clientHeight)
      : 900;
    const warpMinEdge = profile.tier === 'low' ? 980 : profile.tier === 'balanced' ? 1180 : 1320;
    const warpEdgeBoost = profile.tier === 'low' ? 1.16 : 1.26;
    const adaptive = getAdaptivePreviewSize({
      sourceWidth: img.width,
      sourceHeight: img.height,
      containerMax,
      dpr,
      profile,
      minEdge: warpMinEdge,
      edgeBoost: warpEdgeBoost,
    });
    const wantsProgressivePreview = !forExport
      && previewPass === 'auto'
      && HEAVY_WARP_PREVIEW_TYPES.has(warpType)
      && adaptive.width * adaptive.height > 820_000;
    const coarsePreview = wantsProgressivePreview
      ? getProgressivePreviewSize({
          baseWidth: adaptive.width,
          baseHeight: adaptive.height,
          profile,
          minEdge: 500,
          strength: 0.68,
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
    const targetW = forExport ? img.width : adaptive.width;
    const targetH = forExport ? img.height : adaptive.height;
    let w = targetW;
    let h = targetH;
    
    if (!forExport) {
      if (!canvasSizeRef.current || canvasSizeRef.current.width !== targetW || canvasSizeRef.current.height !== targetH) {
        canvasSizeRef.current = { width: targetW, height: targetH };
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
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    const framedSource = document.createElement('canvas');
    framedSource.width = w;
    framedSource.height = h;
    const framedCtx = framedSource.getContext('2d', { willReadFrequently: true });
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

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const canUseGpuPreview = !forExport
      && !hasComposite
      && canGpuType
      && profile.supportsCanvasFilter
      && now >= gpuRetryAfterRef.current;
    const activeSeed = seedLock ? (effectSeed >>> 0) : ((Date.now() >>> 0) ^ 0x85ebca6b);

    if (canUseGpuPreview && tryGpuPreview(ctx, sourceImage, w, h, activeSeed)) {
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
        detail: `${warpTypes.find((entry) => entry.id === warpType)?.label ?? warpType} warp`,
        progress: forExport ? 56 : 58,
      });
    }
    const imageData = ctx.getImageData(0, 0, w, h);
    const input = imageData.data;
    const output = new Uint8ClampedArray(input.length);
    
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => {
        applyWarpEffect(input, output, w, h, forExport, activeSeed);
        resolve();
      });
    });

    const finalOutput = new Uint8ClampedArray(output.length);
    compositeEffectImageData(
      input,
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
    ctx.putImageData(new ImageData(finalOutput, w, h), 0, 0);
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
      if (wantsProgressivePreview && activePreviewRequestId === previewRequestIdRef.current && typeof window !== 'undefined') {
        previewRefineTimerRef.current = window.setTimeout(() => {
          if (activePreviewRequestId !== previewRequestIdRef.current) return;
          processImage(false, 'refined', activePreviewRequestId);
        }, profile.tier === 'low' ? 160 : 100);
      }
    }
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Warp processing error:', err);
      updateTaskStatus(null);
      toast('Processing error', {
        description: 'Try another image or effect',
        icon: <ImageOff className="w-[18px] h-[18px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))' }} />,
      });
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
  }, [uploadedImage, warpType, foldAngle, foldPosition, foldDirection, foldIntensity, foldShadows, waveAmplitude, waveFrequency, waveSpeed, waveDirection, wavePhase, waveDetail, waveChop, waveRadial, waveCenterX, waveCenterY, rippleRadius, rippleStrength, rippleWaves, rippleCenterX, rippleCenterY, ripplePhase, bulgeAmount, bulgeRadius, bulgeCenterX, bulgeCenterY, twirlAngle, twirlRadius, twirlCenterX, twirlCenterY, sphereAmount, sphereRadius, fisheyeAmount, fisheyeRadius, fisheyeCurve, fisheyeZoom, fisheyeAspect, fisheyeMode, barrelAmount, barrelZoom, swirlAngle, swirlRadius, swirlCenterX, swirlCenterY, kaleidSides, kaleidAngle, kaleidOffset, kaleidScale, kaleidRotation, kaleidMirror, kaleidStyle, kaleidMode, kaleidPulse, kaleidDepth, kaleidFacet, kaleidAperture, liquifyRadius, liquifyStrength, liquifyCenterX, liquifyCenterY, liquifyMode, tilesCount, tilesOffset, turbulenceAmount, turbulenceScale, turbulenceOctaves, turbulenceSpeed, displaceStrength, displaceChannel, displaceDirection, displaceBlur, displaceInvert, displaceMapMode, displaceMapVersion, voronoiCells, voronoiDistortion, voronoiSeed, voronoiMode, crystalSize, crystalAmount, crystalSeed, fragmentCount, fragmentSize, fragmentRotation, fragmentOffset, spiralTurns, spiralRadius, spiralCenterX, spiralCenterY, spiralDirection, pinwheelArms, pinwheelStrength, pinwheelCenterX, pinwheelCenterY, pinwheelRotation, morphAmount, morphFrequency, morphPhase, morphMode, blendMode, effectOpacity, maskMode, maskCenterX, maskCenterY, maskRadius, maskFeather, maskAngle, invertMask, vignetteStrength, grainStrength, seedLock, effectSeed, compareMode, frameCropX, frameCropY, frameCropWidth, frameCropHeight, clearBasePreview, commitCanvasPreview, tryGpuPreview, updateTaskStatus]);

  const applyWarpEffect = (input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, forExport: boolean, seedValue: number) => {
    const budget = getEffectBudget({ pixelCount: w * h, forExport });
    const TAU = Math.PI * 2;
    const deg = Math.PI / 180;
    const seedBias = (seedValue % 100000) * 0.017;
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const clamp01 = (v: number) => clamp(v, 0, 1);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
      return t * t * (3 - 2 * t);
    };
    const fract = (v: number) => v - Math.floor(v);
    const hash2 = (x: number, y: number, seed = 0) => fract(Math.sin((x + seed * 19.19 + seedBias) * 127.1 + (y + seed * 7.31 - seedBias) * 311.7) * 43758.5453123);
    const noise2 = (x: number, y: number, seed = 0) => {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const n00 = hash2(x0, y0, seed);
      const n10 = hash2(x0 + 1, y0, seed);
      const n01 = hash2(x0, y0 + 1, seed);
      const n11 = hash2(x0 + 1, y0 + 1, seed);
      return lerp(lerp(n00, n10, ux), lerp(n01, n11, ux), uy);
    };
    const fbm = (x: number, y: number, octaves: number, seed = 0) => {
      let sum = 0;
      let amp = 0.5;
      let freq = 1;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += noise2(x * freq, y * freq, seed + i * 5.17) * amp;
        norm += amp;
        freq *= 2;
        amp *= 0.5;
      }
      return norm > 0 ? sum / norm : 0;
    };
    const reflectCoord = (value: number, max: number) => {
      if (max <= 1) return 0;
      const p = (max - 1) * 2;
      let v = value % p;
      if (v < 0) v += p;
      return v <= max - 1 ? v : p - v;
    };
    const wrap = (value: number, period: number) => {
      let out = value % period;
      if (out < 0) out += period;
      return out;
    };
    const pingPong = (value: number, len: number) => {
      const span = len * 2;
      const t = wrap(value, span);
      return t <= len ? t : span - t;
    };
    const previewTilesCount = budgetCount(Math.max(2, Math.round(tilesCount)), budget, 2, Math.max(2, Math.round(tilesCount)));
    const previewTurbulenceOctaves = budgetCount(Math.max(1, Math.round(turbulenceOctaves)), budget, 1, Math.max(1, Math.round(turbulenceOctaves)));
    const previewVoronoiCells = budgetCount(Math.max(5, Math.round(voronoiCells)), budget, 5, Math.max(5, Math.round(voronoiCells)));
    const previewFragmentCount = budgetCount(Math.max(5, Math.round(fragmentCount)), budget, 5, Math.max(5, Math.round(fragmentCount)));
    const sampleBilinear = (sx: number, sy: number): { r: number; g: number; b: number; a: number } => {
      const x = reflectCoord(sx, w);
      const y = reflectCoord(sy, h);
      const x1 = Math.floor(x);
      const y1 = Math.floor(y);
      const x2 = Math.min(w - 1, x1 + 1);
      const y2 = Math.min(h - 1, y1 + 1);
      const fx = x - x1;
      const fy = y - y1;
      const i11 = (y1 * w + x1) * 4;
      const i21 = (y1 * w + x2) * 4;
      const i12 = (y2 * w + x1) * 4;
      const i22 = (y2 * w + x2) * 4;
      const w11 = (1 - fx) * (1 - fy);
      const w21 = fx * (1 - fy);
      const w12 = (1 - fx) * fy;
      const w22 = fx * fy;
      return {
        r: input[i11] * w11 + input[i21] * w21 + input[i12] * w12 + input[i22] * w22,
        g: input[i11 + 1] * w11 + input[i21 + 1] * w21 + input[i12 + 1] * w12 + input[i22 + 1] * w22,
        b: input[i11 + 2] * w11 + input[i21 + 2] * w21 + input[i12 + 2] * w12 + input[i22 + 2] * w22,
        a: input[i11 + 3] * w11 + input[i21 + 3] * w21 + input[i12 + 3] * w12 + input[i22 + 3] * w22,
      };
    };
    const sampleMap = (map: Float32Array, px: number, py: number) => {
      const x = clamp(px, 0, w - 1);
      const y = clamp(py, 0, h - 1);
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const v00 = map[y0 * w + x0];
      const v10 = map[y0 * w + x1];
      const v01 = map[y1 * w + x0];
      const v11 = map[y1 * w + x1];
      return (
        v00 * (1 - fx) * (1 - fy)
        + v10 * fx * (1 - fy)
        + v01 * (1 - fx) * fy
        + v11 * fx * fy
      );
    };

    let meshWarpGridX: Float32Array | null = null;
    let meshWarpGridY: Float32Array | null = null;
    let meshWarpCols = 0;
    let meshWarpRows = 0;
    let meshWarpCellW = 1;
    let meshWarpCellH = 1;
    if (warpType === 'cubify') {
      meshWarpCols = budgetCount(Math.max(3, Math.round(3 + previewTilesCount * 1.25)), budget, 3, Math.max(3, Math.round(3 + previewTilesCount * 1.25)));
      meshWarpRows = meshWarpCols;
      meshWarpCellW = w / meshWarpCols;
      meshWarpCellH = h / meshWarpRows;
      meshWarpGridX = new Float32Array((meshWarpCols + 1) * (meshWarpRows + 1));
      meshWarpGridY = new Float32Array((meshWarpCols + 1) * (meshWarpRows + 1));
      const drift = tilesOffset * 1.7;
      const strength = Math.min(meshWarpCellW, meshWarpCellH) * (0.2 + bulgeAmount * 0.72);
      const tension = 0.65 + bulgeRadius * 1.9;
      const biasX = (bulgeCenterX - 0.5) * 2;
      const biasY = (bulgeCenterY - 0.5) * 2;
      for (let gy = 0; gy <= meshWarpRows; gy++) {
        for (let gx = 0; gx <= meshWarpCols; gx++) {
          const idx = gy * (meshWarpCols + 1) + gx;
          const gu = gx / Math.max(1, meshWarpCols);
          const gv = gy / Math.max(1, meshWarpRows);
          const dx = gu - bulgeCenterX;
          const dy = gv - bulgeCenterY;
          const dist = Math.hypot(dx, dy);
          const focus = Math.exp(-dist * (1.6 + tension * 1.8));
          const nA = fbm(gx * 0.63 + drift * 3.2, gy * 0.67 - drift * 2.4, 4, 91.7) - 0.5;
          const nB = fbm(gx * 0.71 - drift * 2.7, gy * 0.59 + drift * 3.6, 4, 93.9) - 0.5;
          const ribbon = Math.sin((gu * (2.3 + drift * 4.2) + gv * (1.35 + tension * 0.34)) * TAU + drift * 6.1);
          const fan = Math.sin((Math.atan2(dy, dx) + Math.PI) * (1.15 + tension * 0.4));
          const pullX = (-dx * focus * (0.44 + tension * 0.28) + biasX * (0.24 + focus * 0.34)) * strength;
          const pullY = (-dy * focus * (0.44 + tension * 0.28) + biasY * (0.24 + focus * 0.34)) * strength;
          meshWarpGridX[idx] = (nA * (0.82 + drift * 0.56) + ribbon * 0.24 + fan * 0.1) * strength + pullX;
          meshWarpGridY[idx] = (nB * (0.82 + drift * 0.56) - ribbon * 0.16 + fan * 0.14) * strength + pullY;
        }
      }
    }

    let displaceMap: Float32Array | null = null;
    if (warpType === 'displace') {
      let sourcePixels = input;
      if (displaceMapMode === 'uploaded' && displaceMapImageRef.current) {
        const mapCanvas = document.createElement('canvas');
        mapCanvas.width = w;
        mapCanvas.height = h;
        const mapCtx = mapCanvas.getContext('2d', { willReadFrequently: true });
        if (mapCtx) {
          const mapImage = displaceMapImageRef.current;
          const coverScale = Math.max(w / mapImage.width, h / mapImage.height);
          const drawW = mapImage.width * coverScale;
          const drawH = mapImage.height * coverScale;
          const drawX = (w - drawW) * 0.5;
          const drawY = (h - drawH) * 0.5;
          mapCtx.clearRect(0, 0, w, h);
          mapCtx.drawImage(mapImage, drawX, drawY, drawW, drawH);
          sourcePixels = mapCtx.getImageData(0, 0, w, h).data;
        }
      }
      const map = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          let value = 0;
          if (displaceChannel === 0) {
            value = sourcePixels[i] * 0.299 + sourcePixels[i + 1] * 0.587 + sourcePixels[i + 2] * 0.114;
          } else if (displaceChannel === 1) {
            value = sourcePixels[i];
          } else if (displaceChannel === 2) {
            value = sourcePixels[i + 1];
          } else {
            value = sourcePixels[i + 2];
          }
          if (displaceInvert) value = 255 - value;
          map[y * w + x] = (value / 255 - 0.5) * displaceStrength;
        }
      }

      const blurRadius = Math.max(0, Math.round(displaceBlur));
      if (blurRadius > 0) {
        const temp = new Float32Array(w * h);
        const out = new Float32Array(w * h);
        const kernel = blurRadius * 2 + 1;

        for (let y = 0; y < h; y++) {
          let sum = 0;
          for (let k = -blurRadius; k <= blurRadius; k++) {
            sum += map[y * w + clamp(k, 0, w - 1)];
          }
          temp[y * w] = sum / kernel;
          for (let x = 1; x < w; x++) {
            const removeX = clamp(x - blurRadius - 1, 0, w - 1);
            const addX = clamp(x + blurRadius, 0, w - 1);
            sum += map[y * w + addX] - map[y * w + removeX];
            temp[y * w + x] = sum / kernel;
          }
        }

        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (let k = -blurRadius; k <= blurRadius; k++) {
            sum += temp[clamp(k, 0, h - 1) * w + x];
          }
          out[x] = sum / kernel;
          for (let y = 1; y < h; y++) {
            const removeY = clamp(y - blurRadius - 1, 0, h - 1);
            const addY = clamp(y + blurRadius, 0, h - 1);
            sum += temp[addY * w + x] - temp[removeY * w + x];
            out[y * w + x] = sum / kernel;
          }
        }
        displaceMap = out;
      } else {
        displaceMap = map;
      }
    }

    let voronoiPoints: { x: number; y: number }[] = [];
    if (warpType === 'voronoi') {
      const cells = previewVoronoiCells;
      voronoiPoints = new Array(cells);
      for (let i = 0; i < cells; i++) {
        const px = hash2(i * 1.73, voronoiSeed * 17.3, 2.1) * w;
        const py = hash2(i * 3.91, voronoiSeed * 11.7, 3.4) * h;
        voronoiPoints[i] = { x: px, y: py };
      }
    }

    const causticSeedA = warpType === 'caustic' ? hash2(seedValue * 0.013, pinwheelArms * 1.7, 510.1) : 0;
    const causticSeedB = warpType === 'caustic' ? hash2(seedValue * 0.017, morphPhase * 0.01 + waveDirection * 0.004, 511.7) : 0;
    const causticSeedC = warpType === 'caustic' ? hash2(seedValue * 0.019, spiralRadius * 1.3 + morphFrequency * 17, 512.9) : 0;
    const causticMotif = warpType === 'caustic'
      ? Math.max(3, Math.round(pinwheelArms * (0.68 + causticSeedA * 0.52)))
      : 3;
    const causticOrient = waveDirection * deg + (causticSeedA - 0.5) * 1.2;
    const causticBasis1X = Math.cos(causticOrient) * (1.22 + causticSeedA * 0.48) - Math.sin(causticOrient) * (0.18 + causticSeedB * 0.22);
    const causticBasis1Y = Math.sin(causticOrient) * (0.88 + causticSeedB * 0.42) + Math.cos(causticOrient) * (0.14 + causticSeedA * 0.18);
    const causticOrient2 = causticOrient + 1.06 + causticSeedC * 0.54;
    const causticBasis2X = Math.cos(causticOrient2) * (0.92 + causticSeedB * 0.52);
    const causticBasis2Y = Math.sin(causticOrient2) * (1.34 + causticSeedA * 0.36);
    const causticOrient3 = causticOrient - 0.82 - causticSeedA * 0.32;
    const causticBasis3X = Math.cos(causticOrient3) * (1.74 + causticSeedC * 0.36);
    const causticBasis3Y = Math.sin(causticOrient3) * (0.96 + causticSeedB * 0.34);
    const causticOrient4 = causticOrient + TAU / causticMotif * (0.5 + causticSeedB * 0.4);
    const causticBasis4X = Math.cos(causticOrient4) * (0.58 + causticSeedA * 0.34);
    const causticBasis4Y = Math.sin(causticOrient4) * (0.64 + causticSeedC * 0.36);
    const causticFreq2 = 0.66 + causticSeedA * 0.18;
    const causticFreq3 = 0.4 + causticSeedB * 0.16;
    const causticFreq4 = 0.28 + causticSeedC * 0.16;

    const aaThreshold = forExport ? 7 : 10;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let nx = x;
        let ny = y;
        const u = x / Math.max(1, w - 1);
        const v = y / Math.max(1, h - 1);

        switch (warpType) {
          case 'pageFold': {
            const base = (foldDirection === 0 ? 0 : Math.PI * 0.5) + foldAngle * deg * 0.35;
            const folds = 2 + Math.round(foldIntensity * 8);
            const band = Math.min(w, h) * (0.028 + foldShadows * 0.1);
            let offX = 0;
            let offY = 0;
            for (let i = 0; i < folds; i++) {
              const fx = hash2(i * 2.7, foldPosition * 23.7, 10.1) * w;
              const fy = hash2(i * 3.9, foldPosition * 17.3, 11.3) * h;
              const angle = base + (hash2(i * 1.9, foldAngle * 0.1, 12.1) - 0.5) * (0.6 + foldIntensity * 1.5);
              const nxLine = Math.cos(angle + Math.PI * 0.5);
              const nyLine = Math.sin(angle + Math.PI * 0.5);
              const txLine = -nyLine;
              const tyLine = nxLine;
              const dx = x - fx;
              const dy = y - fy;
              const d = dx * nxLine + dy * nyLine;
              const along = dx * txLine + dy * tyLine;
              const profile = Math.exp(-Math.abs(d) / Math.max(1, band));
              const micro = (noise2(along * 0.015 + i * 4.7, d * 0.02 + i * 6.3, 13.7) - 0.5) * (0.2 + foldIntensity * 0.45);
              const push = Math.sign(d || 1) * profile * band * (0.05 + foldIntensity * 0.34) * (1 + micro);
              offX += nxLine * push;
              offY += nyLine * push;
            }
            const fabric = (fbm(u * 14 + foldPosition * 3, v * 14 + foldPosition * 5, 4, 14.9) - 0.5) * Math.min(w, h) * (0.003 + foldIntensity * 0.022);
            nx = x + offX + fabric;
            ny = y + offY + fabric * 0.8;
            break;
          }
          case 'wave': {
            const dir = waveDirection * deg;
            const dirX = Math.cos(dir);
            const dirY = Math.sin(dir);
            const perpX = -dirY;
            const perpY = dirX;
            const ph = wavePhase * TAU + waveSpeed * 0.35;
            const axis = x * dirX + y * dirY;
            const cx = waveCenterX * w;
            const cy = waveCenterY * h;
            const rx = x - cx;
            const ry = y - cy;
            const radialDist = Math.hypot(rx, ry);
            const invRad = 1 / Math.max(1e-4, radialDist);
            const radialX = rx * invRad;
            const radialY = ry * invRad;
            const main = Math.sin(axis * waveFrequency * TAU + ph) * waveAmplitude;
            const detail = Math.sin(axis * waveFrequency * TAU * (2.1 + waveDetail * 3.2) + ph * 1.6 + radialDist * 0.007) * waveAmplitude * (0.15 + waveDetail * 0.48);
            const radialWave = Math.sin(radialDist * waveFrequency * TAU * (0.6 + waveRadial * 1.8) - ph * 1.25) * waveAmplitude * waveRadial * (0.22 + waveDetail * 0.72);
            const drift = (fbm(u * (2 + waveFrequency * 70) + ph * 0.35, v * (2 + waveFrequency * 70) - ph * 0.25, 3, 20.1) - 0.5) * waveAmplitude * (0.1 + waveDetail * 0.24);
            const chop = 1 + waveChop * (
              Math.sin(axis * waveFrequency * TAU * 3.1 + ph * 1.7) * 0.62 +
              Math.sin(radialDist * waveFrequency * TAU * 1.55 - ph * 0.9) * 0.38
            );
            const offset = (main + detail + radialWave + drift) * chop;
            const radialMix = clamp01(waveRadial * 0.85);
            const offX = perpX * (1 - radialMix) + radialX * radialMix;
            const offY = perpY * (1 - radialMix) + radialY * radialMix;
            nx = x + offX * offset;
            ny = y + offY * offset;
            break;
          }
          case 'ripple': {
            const cx = rippleCenterX * w;
            const cy = rippleCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = rippleRadius * Math.min(w, h);
            if (dist < maxDist && maxDist > 1) {
              const r = dist / maxDist;
              const env = Math.pow(1 - r, 1.9);
              const phase = r * rippleWaves * TAU + ripplePhase * TAU + waveSpeed * 0.25;
              const micro = (fbm(u * 10 + ripplePhase * 2.1, v * 10 - ripplePhase * 2.3, 3, 21.9) - 0.5) * 0.28;
              const offset = Math.sin(phase) * rippleStrength * env * (1 + micro);
              const inv = 1 / Math.max(1e-4, dist);
              nx = x + dx * inv * offset;
              ny = y + dy * inv * offset;
            }
            break;
          }
          case 'shear': {
            const angle = waveDirection * deg;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            const cx = w * 0.5;
            const cy = h * 0.5;
            const fx = x - cx;
            const fy = y - cy;
            const axis = fx * cosA + fy * sinA;
            const ortho = -fx * sinA + fy * cosA;
            const baseShear = (waveAmplitude / 100) * 0.95;
            const modulation = 1 + 0.35 * Math.sin(axis * waveFrequency * TAU + wavePhase * TAU);
            const sheared = ortho + axis * baseShear * modulation;
            nx = cx + axis * cosA - sheared * sinA;
            ny = cy + axis * sinA + sheared * cosA;
            break;
          }
          case 'cubify': {
            const cols = meshWarpCols;
            const rows = meshWarpRows;
            const cellW = meshWarpCellW;
            const cellH = meshWarpCellH;
            const gx = clamp(x / Math.max(1e-4, cellW), 0, cols - 1e-4);
            const gy = clamp(y / Math.max(1e-4, cellH), 0, rows - 1e-4);
            const ix = Math.floor(gx);
            const iy = Math.floor(gy);
            const fx = gx - ix;
            const fy = gy - iy;
            const sx = fx * fx * (3 - 2 * fx);
            const sy = fy * fy * (3 - 2 * fy);
            const idx00 = iy * (cols + 1) + ix;
            const idx10 = idx00 + 1;
            const idx01 = Math.min(rows, iy + 1) * (cols + 1) + ix;
            const idx11 = idx01 + 1;
            const dx0 = meshWarpGridX![idx00] * (1 - sx) + meshWarpGridX![idx10] * sx;
            const dx1 = meshWarpGridX![idx01] * (1 - sx) + meshWarpGridX![idx11] * sx;
            const dy0 = meshWarpGridY![idx00] * (1 - sx) + meshWarpGridY![idx10] * sx;
            const dy1 = meshWarpGridY![idx01] * (1 - sx) + meshWarpGridY![idx11] * sx;
            const meshDx = dx0 * (1 - sy) + dx1 * sy;
            const meshDy = dy0 * (1 - sy) + dy1 * sy;
            const diagonalShear = ((meshWarpGridX![idx11] - meshWarpGridX![idx00]) - (meshWarpGridX![idx10] - meshWarpGridX![idx01])) * 0.16;
            const diagonalLift = ((meshWarpGridY![idx11] - meshWarpGridY![idx00]) - (meshWarpGridY![idx10] - meshWarpGridY![idx01])) * 0.16;
            const micro = (fbm(u * (5 + tilesOffset * 10), v * (5 + tilesOffset * 10), 3, 95.1) - 0.5) * (0.4 + bulgeRadius * 0.9);
            nx = x - meshDx - diagonalShear * (fy - 0.5) + micro;
            ny = y - meshDy - diagonalLift * (fx - 0.5) + micro * 0.8;
            break;
          }
          case 'brick': {
            const cols = budgetCount(Math.max(4, Math.round(4 + previewTilesCount * 1.1)), budget, 4, Math.max(4, Math.round(4 + previewTilesCount * 1.1)));
            const brickW = w / cols;
            const brickH = brickW * (0.52 + tilesOffset * 0.82);
            const shiftX = (bulgeCenterX - 0.5) * brickW * 1.8;
            const shiftY = (bulgeCenterY - 0.5) * brickH * 1.6;
            const ty = y + shiftY;
            const row = Math.floor(ty / brickH);
            const runningBond = (row & 1) ? brickW * 0.5 : 0;
            const tx = x + shiftX + runningBond;
            const localX = ((tx % brickW) + brickW) % brickW;
            const localY = ((ty % brickH) + brickH) % brickH;
            const localNX = localX / brickW * 2 - 1;
            const localNY = localY / brickH * 2 - 1;

            const seamSize = Math.max(1, Math.min(brickW, brickH) * (0.07 + tilesOffset * 0.16));
            const mortarX = 1 - smoothstep(seamSize, seamSize * 2.4, Math.min(localX, brickW - localX));
            const mortarY = 1 - smoothstep(seamSize * 0.85, seamSize * 2.1, Math.min(localY, brickH - localY));
            const mortar = Math.max(mortarX, mortarY);

            const dome = Math.pow(clamp01(1 - localNX * localNX), 0.86) * Math.pow(clamp01(1 - localNY * localNY), 0.72);
            const bevelX = Math.sign(localNX || 1) * Math.pow(Math.abs(localNX), 1.12);
            const bevelY = Math.sign(localNY || 1) * Math.pow(Math.abs(localNY), 1.08);
            const push = bulgeAmount * dome * Math.min(brickW, brickH) * (0.1 + bulgeRadius * 0.18);
            const crown = Math.sin(localNX * Math.PI) * Math.sin(localNY * Math.PI) * bulgeAmount * Math.min(brickW, brickH) * 0.04;

            const facetSteps = Math.max(3, Math.round(3 + tilesOffset * 10));
            const facetX = Math.round((localNX + 1) * 0.5 * facetSteps) / facetSteps * 2 - 1;
            const facetYSteps = Math.max(2, facetSteps - 1);
            const facetY = Math.round((localNY + 1) * 0.5 * facetYSteps) / facetYSteps * 2 - 1;

            nx = x
              - bevelX * push
              + (facetX - localNX) * brickW * 0.16
              + Math.sign(localNX || 1) * mortar * seamSize * (0.78 + tilesOffset * 0.82)
              + ((row & 1) ? 1 : -1) * seamSize * 0.06 * (0.4 + dome * 0.6);
            ny = y
              - bevelY * push * 0.72
              + (facetY - localNY) * brickH * 0.1
              + Math.sign(localNY || 1) * mortarY * seamSize * (0.42 + bulgeAmount * 0.68)
              - crown;
            break;
          }
          case 'dent': {
            const cx = bulgeCenterX * w;
            const cy = bulgeCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = bulgeRadius * Math.min(w, h);
            if (dist < maxDist && maxDist > 1) {
              const r = dist / maxDist;
              const env = smoothstep(1, 0, r);
              const sink = bulgeAmount * env * env;
              const rim = Math.sin(r * Math.PI) * bulgeAmount * 0.18;
              const factor = 1 + sink * 0.95 - rim;
              nx = cx + dx * factor;
              ny = cy + dy * factor;
            }
            break;
          }
          case 'twirl': {
            const cx = twirlCenterX * w;
            const cy = twirlCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = twirlRadius * Math.min(w, h);
            if (dist < maxDist && maxDist > 1) {
              const r = dist / maxDist;
              const env = Math.pow(1 - r, 2.35);
              const core = Math.exp(-Math.pow(r / Math.max(0.08, 0.25 - twirlRadius * 0.08), 2));
              const twist = twirlAngle * deg * (env * (0.6 + 0.8 * env) + core * 0.35);
              const pinch = 1 - env * (0.18 + twirlRadius * 0.22) - core * (0.12 + twirlRadius * 0.18);
              const ring = Math.sin(r * TAU * (2.2 + twirlRadius * 3.8) + wavePhase * TAU * 0.25) * env * (0.03 + twirlRadius * 0.08);
              const newDist = dist * pinch + ring * maxDist;
              const a = Math.atan2(dy, dx) + twist;
              nx = cx + Math.cos(a) * newDist;
              ny = cy + Math.sin(a) * newDist;
            }
            break;
          }
          case 'spherize': {
            const cx = bulgeCenterX * w;
            const cy = bulgeCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = sphereRadius * Math.min(w, h);
            if (dist < maxDist && maxDist > 1) {
              const r = dist / maxDist;
              const dome = 1 - Math.sqrt(Math.max(0, 1 - r * r));
              const newDist = dist * (1 - sphereAmount * dome * 0.95);
              const inv = 1 / Math.max(1e-4, dist);
              nx = cx + dx * inv * newDist;
              ny = cy + dy * inv * newDist;
            }
            break;
          }
          case 'fisheye': {
            const cx = bulgeCenterX * w;
            const cy = bulgeCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const maxDist = fisheyeRadius * Math.min(w, h);
            const dist = Math.hypot(dx, dy);
            if (dist < maxDist && maxDist > 1) {
              const aspect = 1 + fisheyeAspect * 0.7;
              const ex = dx / aspect;
              const ey = dy * aspect;
              const eDist = Math.hypot(ex, ey);
              const r = clamp01(eDist / maxDist);
              const strength = fisheyeAmount * (0.75 + fisheyeCurve * 2.35);
              let mapped = r;
              if (fisheyeMode === 0) {
                const fov = 0.85 + strength * 1.95;
                const denom = Math.max(1e-4, Math.tan(fov * 0.5));
                mapped = Math.tan(r * fov * 0.5) / denom;
              } else if (fisheyeMode === 1) {
                const k = 1 + strength * 5.4;
                mapped = Math.log1p(r * (Math.exp(k) - 1)) / k;
              } else {
                mapped = Math.pow(Math.asin(clamp01(r)) / (Math.PI * 0.5), 1 + strength * 0.85);
              }
              mapped = lerp(r, mapped, 0.05 + fisheyeAmount * 0.95);
              mapped = clamp01(mapped / Math.max(0.45, fisheyeZoom));
              const edgeBlend = smoothstep(0.92, 1, r);
              mapped = lerp(mapped, r, edgeBlend * 0.55);
              const newDist = mapped * maxDist;
              const inv = 1 / Math.max(1e-4, eDist);
              const nxLocal = ex * inv * newDist;
              const nyLocal = ey * inv * newDist;
              nx = cx + nxLocal * aspect;
              ny = cy + nyLocal / aspect;
            }
            break;
          }
          case 'prism': {
            const cx = bulgeCenterX * w;
            const cy = bulgeCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const norm = dist / Math.max(1, Math.min(w, h) * 0.5);
            const facets = Math.max(3, Math.round(3 + Math.abs(barrelAmount) * 24 + Math.max(0, pinwheelArms - 2) * 0.35));
            const sector = TAU / facets;
            const baseA = Math.atan2(dy, dx) + wavePhase * TAU * 0.04;
            const snappedA = Math.round(baseA / sector) * sector;
            const local = Math.abs((((baseA - snappedA) % sector) + sector) % sector - sector * 0.5);
            const ridge = 1 - clamp01(local / (sector * 0.5));
            const push = (barrelAmount * 0.9 + (barrelZoom - 1) * 0.55) * ridge * norm * norm * Math.min(w, h) * 0.42;
            const radial = dist + push;
            const twist = (barrelZoom - 1) * ridge * 0.28;
            nx = cx + Math.cos(snappedA + twist) * radial;
            ny = cy + Math.sin(snappedA + twist) * radial;
            break;
          }
          case 'swirl': {
            const cx = swirlCenterX * w;
            const cy = swirlCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const minDim = Math.min(w, h);
            const dist = Math.hypot(dx, dy);
            const norm = dist / Math.max(1, minDim * (0.6 + swirlRadius * 0.9));
            const a = Math.atan2(dy, dx);
            const phase = wavePhase * TAU * 0.25 + swirlRadius * 0.8;
            const turns = swirlAngle * deg * 0.12;
            const bandFreq = 3 + swirlRadius * 8;
            const band = Math.sin(a * bandFreq + norm * TAU * (1.2 + swirlRadius * 3.5) + phase);
            const torsion = Math.sin(norm * TAU * (2.4 + swirlRadius * 4.2) - a * (1.8 + swirlRadius * 2.4) + phase * 1.4);
            const tangential = turns * (0.25 + 0.75 * Math.exp(-norm * 0.9)) + band * (0.12 + swirlRadius * 0.3);
            const radialWarp = torsion * (0.05 + swirlRadius * 0.22) * minDim * (1 - Math.min(1, norm * 0.9));
            const newA = a + tangential;
            const newR = dist + radialWarp;
            nx = cx + Math.cos(newA) * newR;
            ny = cy + Math.sin(newA) * newR;
            break;
          }
          case 'kaleidoscope': {
            const cx = w * 0.5;
            const cy = h * 0.5;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const sides = Math.max(3, Math.round(kaleidSides));
            const sector = TAU / sides;
            const halfSector = sector * 0.5;
            const maxR = Math.max(1, Math.min(w, h) * 0.5);
            const radialNorm = clamp01(dist / maxR);
            const phase = kaleidOffset * deg;
            const style = Math.max(0, Math.min(7, Math.round(kaleidStyle)));
            const mode = Math.max(0, Math.min(3, Math.round(kaleidMode)));
            const pulse = clamp01(kaleidPulse);
            const depth = Math.max(1, Math.min(8, Math.round(kaleidDepth)));
            const facet = clamp01(kaleidFacet);
            const aperture = clamp01(kaleidAperture);

            const baseA = Math.atan2(dy, dx);

            // Alternative mapping spaces to make kaleidoscope produce radically different structures.
            if (mode === 1) {
              const thetaNorm = wrap((baseA + Math.PI + phase) / TAU + kaleidRotation * deg / TAU, 1);
              const folds = Math.max(2, Math.round(sides * (1 + facet * 1.8)));
              const band = thetaNorm * folds + kaleidAngle / 360;
              const mirroredBand = kaleidMirror ? pingPong(band, 1) : wrap(band, 1);
              let u = mirroredBand;
              let v = radialNorm;
              const curl = Math.sin(v * TAU * (2 + depth * 0.8) + phase + u * TAU * (1 + pulse * 3.2)) * (0.02 + pulse * 0.12 + facet * 0.1);
              const terrace = Math.max(3, Math.round(3 + depth * 3.5 + facet * 9));
              u = wrap(u + curl, 1);
              v = clamp01(lerp(v, Math.round(v * terrace) / terrace, facet * 0.78) + Math.sin(u * TAU * (1.5 + depth * 0.35) + phase) * (0.01 + pulse * 0.05));
              const atlasScale = Math.max(0.1, kaleidScale) * (1 - aperture * 0.5);
              nx = cx + (u * 2 - 1) * maxR * atlasScale;
              ny = cy + (v * 2 - 1) * maxR * atlasScale;
              break;
            }
            if (mode === 2) {
              const safeScale = Math.max(0.08, kaleidScale);
              const ux = (x - cx) / (maxR * safeScale);
              const uy = (y - cy) / (maxR * safeScale);
              const tileX = (ux + 1) * 0.5 * (2 + depth * 2 + facet * 6);
              const tileY = (uy + 1) * 0.5 * (2 + depth * 2 + pulse * 6);
              const fx = kaleidMirror ? pingPong(tileX + phase / TAU, 1) : wrap(tileX + phase / TAU, 1);
              const fy = kaleidMirror ? pingPong(tileY - phase / TAU, 1) : wrap(tileY - phase / TAU, 1);
              const diag = (fx + fy) * 0.5;
              const hinge = Math.sin((fx - fy) * Math.PI * (2 + depth) + phase + kaleidAngle * deg) * (0.04 + facet * 0.2 + pulse * 0.08);
              const gridZoom = 1 - aperture * 0.46 + diag * aperture * 0.34;
              nx = cx + (fx * 2 - 1 + hinge) * maxR * gridZoom;
              ny = cy + (fy * 2 - 1 - hinge) * maxR * gridZoom;
              break;
            }
            if (mode === 3) {
              const laneCount = Math.max(3, Math.round(sides * (0.8 + facet * 2.5)));
              const spoke = (baseA + Math.PI + phase + kaleidRotation * deg) / TAU * laneCount;
              const foldedSpoke = kaleidMirror ? pingPong(spoke, 1) : wrap(spoke, 1);
              const inv = 1 / (0.06 + radialNorm * (1.2 + aperture * 1.45));
              const ring = fract(inv * (0.3 + depth * 0.18) + pulse * 0.23 + kaleidAngle / 360);
              const twist = Math.sin(radialNorm * TAU * (3 + depth) - phase + foldedSpoke * TAU * 2.1) * (0.1 + pulse * 0.32 + facet * 0.14);
              const tunnelA = foldedSpoke * TAU + twist;
              const tunnelR = ring * maxR * (0.42 + Math.max(0.1, kaleidScale) * 0.7);
              nx = cx + Math.cos(tunnelA) * tunnelR;
              ny = cy + Math.sin(tunnelA) * tunnelR;
              break;
            }

            // Keep mode 0 very close to a classic mirrored wedge kaleidoscope.
            let angleWarp = 0;
            if (style !== 0) {
              angleWarp =
                Math.sin(dist * (0.008 + pulse * 0.024 + depth * 0.0012) + phase * (1 + facet * 0.6)) * (0.05 + pulse * 0.16 + facet * 0.08) +
                Math.cos(baseA * (1.2 + pulse * 2.6 + depth * 0.24) - phase * (0.55 + aperture * 0.45)) * (0.02 + pulse * 0.08 + facet * 0.06);
            }
            const warpedA = wrap(baseA + kaleidRotation * deg + angleWarp, TAU);
            const sectorIndex = Math.floor(warpedA / sector);
            const sectorStart = sectorIndex * sector;
            const local = warpedA - sectorStart;

            let shapedLocal = local;
            let radialMultiplier = 1;
            if (style !== 0) {
              radialMultiplier = 1 + Math.sin(dist * (0.014 + pulse * 0.028 + facet * 0.012) + phase) * (0.015 + pulse * 0.09 + facet * 0.06);
            }

            if (style === 1) {
              const subCount = Math.max(2, Math.round(2 + pulse * 8 + facet * 5));
              const sub = sector / subCount;
              shapedLocal = pingPong(local + Math.sin(dist * 0.012 + phase) * sub * (0.24 + facet * 0.28), sub);
              radialMultiplier *= 1 + Math.sin(local * subCount * 1.2 + phase) * (0.02 + pulse * 0.08 + facet * 0.07);
            } else if (style === 2) {
              shapedLocal = wrap(local + radialNorm * sector * (0.65 + pulse * 1.28 + facet * 0.65), sector);
              radialMultiplier *= 1 + radialNorm * (0.06 + pulse * 0.15 + facet * 0.14);
            } else if (style === 3) {
              const ringFold = pingPong(radialNorm * (1 + pulse * 4.5 + facet * 3.2) + phase / TAU, 1);
              shapedLocal = wrap(local + ringFold * sector * (0.34 + pulse * 0.46 + facet * 0.32), sector);
              radialMultiplier = (ringFold * (0.28 + pulse * 0.44 + facet * 0.34) + 0.45) * (0.92 + 0.2 * Math.abs(kaleidScale));
            } else if (style === 4) {
              const shard = Math.abs(Math.sin((local / sector) * Math.PI * (2 + sides * 0.24 + depth * 0.35)));
              shapedLocal = local * (0.82 + shard * (0.74 + pulse * 0.54 + facet * 0.46));
              radialMultiplier *= 1 + shard * (0.06 + pulse * 0.16 + facet * 0.18);
            } else if (style === 5) {
              const petal = Math.sin(baseA * Math.max(3, Math.round(sides * (0.52 + facet * 0.92))) + radialNorm * (6 + pulse * 7 + depth * 0.85) + phase);
              shapedLocal = local + petal * sector * (0.07 + pulse * 0.12 + facet * 0.11);
              radialMultiplier *= 1 + petal * (0.04 + pulse * 0.09 + facet * 0.1);
            } else if (style === 6) {
              const microFacets = Math.max(3, Math.round(3 + sides * (0.5 + facet * 2.2) + depth));
              const q = Math.round((local / sector) * microFacets) / microFacets;
              shapedLocal = q * sector + Math.sin(radialNorm * TAU * (2 + depth) + phase) * sector * (0.02 + pulse * 0.08 + facet * 0.08);
              const stair = Math.round(radialNorm * (microFacets * 0.7)) / Math.max(1, microFacets * 0.7);
              radialMultiplier *= 1 + (stair - radialNorm) * (0.16 + facet * 0.44);
            } else if (style === 7) {
              const petals = Math.max(4, Math.round(sides * (0.75 + facet * 1.8)));
              const rose = Math.sin(baseA * petals + radialNorm * TAU * (1.6 + depth * 0.42) + phase);
              shapedLocal = local + rose * sector * (0.06 + pulse * 0.1 + aperture * 0.08);
              radialMultiplier *= 1 + rose * (0.05 + facet * 0.16) + Math.sin(radialNorm * TAU * depth + phase) * (0.01 + facet * 0.05);
            }

            const recursion = style === 0 ? Math.min(2, depth) : depth;
            for (let layer = 0; layer < recursion; layer++) {
              const layerT = (layer + 1) / recursion;
              const layerSpan = Math.max(sector * (0.55 / (1 + layer * 0.9)), sector * (0.04 + facet * 0.03));
              const layerPhase = phase * (1 + layer * 0.37) + radialNorm * TAU * (0.8 + layerT * (2.2 + pulse * 2.4));
              const jitter = Math.sin(layerPhase + sectorIndex * 0.37 + local * (2 + layer * 0.9)) * (sector * (0.01 + facet * 0.08) / (layer + 1));
              const foldedLayer = kaleidMirror ? pingPong(shapedLocal + jitter, layerSpan) : wrap(shapedLocal + jitter, layerSpan * 2);
              const mixAmt = style === 0 ? (0.12 + facet * 0.16) / (layer + 1) : (0.28 + layerT * 0.34 + aperture * 0.18) / (layer + 1);
              shapedLocal = lerp(shapedLocal, foldedLayer, clamp01(mixAmt));
              radialMultiplier *= 1 + Math.sin(layerPhase + shapedLocal * (1 + facet * 4.5)) * (0.004 + facet * 0.022);
            }

            const aperturePinch = style === 0 ? aperture * 0.2 : aperture * (0.35 + facet * 0.35);
            shapedLocal = halfSector + (shapedLocal - halfSector) * (1 - aperturePinch);
            const facetBands = Math.max(4, Math.round(sides * (1 + facet * 5) + depth * 2));
            const quantRadius = Math.round(radialNorm * facetBands) / facetBands;
            const bandDelta = quantRadius - radialNorm;
            radialMultiplier *= 1 + bandDelta * (0.12 + facet * 0.55);
            radialMultiplier *= 1 + Math.sin((shapedLocal / Math.max(sector, 1e-4)) * Math.PI * (2 + depth) + phase) * (0.015 + facet * 0.06);

            const foldedLocal = kaleidMirror ? pingPong(shapedLocal, halfSector) : wrap(shapedLocal, sector);
            let finalA = sectorStart + foldedLocal + kaleidAngle * deg + phase * (style === 0 ? 0.03 : 0.08);
            if (style === 5 && sectorIndex % 2 === 1) {
              finalA += sector * (0.06 + pulse * 0.12 + facet * 0.08);
            }
            if (style === 7) {
              finalA += Math.sin(radialNorm * TAU * depth + phase) * sector * (0.015 + facet * 0.08);
            }

            const apertureRadial = 1 - aperture * (0.12 + facet * 0.14) + (Math.abs(foldedLocal - halfSector) / Math.max(halfSector, 1e-4)) * aperture * (0.08 + facet * 0.16);
            const safeRadial = clamp(radialMultiplier, 0.08, 3.6);
            const rd = dist * kaleidScale * safeRadial * Math.max(0.15, apertureRadial);
            nx = cx + Math.cos(finalA) * rd;
            ny = cy + Math.sin(finalA) * rd;
            break;
          }
          case 'liquify': {
            const cx = liquifyCenterX * w;
            const cy = liquifyCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = Math.max(1, liquifyRadius);
            if (dist < maxDist) {
              const invDist = 1 / Math.max(1e-4, dist);
              const r = clamp01(dist / maxDist);
              const env = Math.pow(1 - r, 1.85);
              const phase = wavePhase * TAU + morphPhase * deg * 0.4;
              const fieldX = (x - cx) / maxDist;
              const fieldY = (y - cy) / maxDist;
              const flowNoiseA = fbm(
                fieldX * (3 + morphFrequency * 8) + phase * 0.17,
                fieldY * (3 + morphFrequency * 8) - phase * 0.13,
                4,
                30.9
              ) - 0.5;
              const flowNoiseB = fbm(
                fieldX * (4 + morphFrequency * 12) - phase * 0.11,
                fieldY * (4 + morphFrequency * 12) + phase * 0.19,
                3,
                31.7
              ) - 0.5;
              const driftA = Math.atan2(dy, dx) + flowNoiseA * 1.8 + flowNoiseB * 0.95;
              const driftMag = liquifyStrength * env * maxDist * (0.1 + Math.abs(flowNoiseB) * 0.22);
              const radial = liquifyStrength * env * maxDist * (0.42 + Math.abs(flowNoiseA) * 0.58);
              const tangent = liquifyStrength * env * maxDist * (0.2 + Math.abs(flowNoiseB) * 0.4);
              const swirlSign = flowNoiseA >= 0 ? 1 : -1;

              if (liquifyMode === 0) {
                nx = x + dx * invDist * radial - dy * invDist * tangent * swirlSign;
                ny = y + dy * invDist * radial + dx * invDist * tangent * swirlSign;
              } else if (liquifyMode === 1) {
                nx = x - dx * invDist * radial - dy * invDist * tangent * swirlSign;
                ny = y - dy * invDist * radial + dx * invDist * tangent * swirlSign;
              } else {
                const baseA = Math.atan2(dy, dx);
                const twist = (liquifyStrength * 1.75 + flowNoiseA * 0.95) * env * (1 + morphFrequency * 0.85);
                const curl = flowNoiseB * env * 1.15;
                const rd = dist * (1 - liquifyStrength * env * 0.32) + flowNoiseA * maxDist * env * 0.08;
                const finalA = baseA + twist + curl;
                nx = cx + Math.cos(finalA) * rd;
                ny = cy + Math.sin(finalA) * rd;
              }

              nx += Math.cos(driftA) * driftMag;
              ny += Math.sin(driftA) * driftMag;
            }
            break;
          }
          case 'tiles': {
            const count = previewTilesCount;
            const tileW = w / count;
            const tileH = h / count;
            const tx = Math.floor(x / tileW);
            const ty = Math.floor(y / tileH);
            const idSeed = tx + ty * count;
            const jitterA = hash2(idSeed * 1.7, tilesOffset * 25.3, 31.7);
            const jitterB = hash2(idSeed * 2.9, tilesOffset * 17.9, 32.9);
            const localX = (x - (tx + 0.5) * tileW) / tileW;
            const localY = (y - (ty + 0.5) * tileH) / tileH;
            const rot = (jitterA - 0.5) * tilesOffset * 2.6;
            const scale = 1 - tilesOffset * 0.24 + (jitterB - 0.5) * 0.08;
            const shear = (jitterB - 0.5) * tilesOffset * 0.35;
            const px = localX + localY * shear;
            const py = localY + localX * shear;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            const rx = (px * cos - py * sin) * scale;
            const ry = (px * sin + py * cos) * scale;
            const offsetX = (jitterA - 0.5) * tilesOffset * tileW * 1.2;
            const offsetY = (jitterB - 0.5) * tilesOffset * tileH * 1.2;
            nx = (tx + 0.5) * tileW + rx * tileW + offsetX;
            ny = (ty + 0.5) * tileH + ry * tileH + offsetY;
            break;
          }
          case 'lattice': {
            const freq = budgetCount(Math.max(2, Math.round(previewTilesCount)), budget, 2, Math.max(2, Math.round(previewTilesCount)));
            const phase = wavePhase * TAU;
            const amp = (0.02 + tilesOffset * 0.2) * Math.min(w, h);
            const cross = Math.sin((u + v) * freq * TAU + phase * 0.7);
            const sx = Math.sin(v * freq * TAU + phase);
            const sy = Math.sin(u * freq * TAU - phase);
            nx = x + (sx + cross * 0.35) * amp;
            ny = y + (sy - cross * 0.35) * amp;
            break;
          }
          case 'turbulence': {
            const oct = previewTurbulenceOctaves;
            const scale = 1 / Math.max(1e-4, turbulenceScale * Math.min(w, h));
            const phase = turbulenceSpeed * 0.45;
            const n1 = fbm((x * scale) + phase, (y * scale) - phase * 0.7, oct, 40.1) - 0.5;
            const n2 = fbm((x * scale) + 19.3 - phase * 0.6, (y * scale) - 11.7 + phase, oct, 41.9) - 0.5;
            nx = x + n1 * turbulenceAmount * 2;
            ny = y + n2 * turbulenceAmount * 2;
            break;
          }
          case 'jitter': {
            const cell = Math.max(10, Math.round(10 + turbulenceScale * 180));
            const gx = Math.floor(x / cell);
            const gy = Math.floor(y / cell);
            const fx = x / cell - gx;
            const fy = y / cell - gy;
            const sx = fx * fx * (3 - 2 * fx);
            const sy = fy * fy * (3 - 2 * fy);
            const sampleJitter = (ix: number, iy: number, seedOffset: number) => {
              const a = hash2(ix, iy, 70.3 + seedOffset) * TAU;
              const m = (hash2(ix, iy, 71.9 - seedOffset) - 0.5) * 2;
              return { x: Math.cos(a) * m, y: Math.sin(a) * m };
            };
            const j00 = sampleJitter(gx, gy, turbulenceSpeed * 1.7);
            const j10 = sampleJitter(gx + 1, gy, turbulenceSpeed * 1.7);
            const j01 = sampleJitter(gx, gy + 1, turbulenceSpeed * 1.7);
            const j11 = sampleJitter(gx + 1, gy + 1, turbulenceSpeed * 1.7);
            const flowX = lerp(lerp(j00.x, j10.x, sx), lerp(j01.x, j11.x, sx), sy);
            const flowY = lerp(lerp(j00.y, j10.y, sx), lerp(j01.y, j11.y, sx), sy);
            const oct = Math.max(2, previewTurbulenceOctaves);
            const microX = fbm(u * (5 + oct * 0.9) + turbulenceSpeed * 0.2, v * (5 + oct * 0.9) - turbulenceSpeed * 0.17, 3, 72.7) - 0.5;
            const microY = fbm(u * (6 + oct * 0.8) - turbulenceSpeed * 0.14, v * (6 + oct * 0.8) + turbulenceSpeed * 0.19, 3, 73.9) - 0.5;
            const lum = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
            const glide = 0.38 + (1 - Math.max(Math.abs(fx * 2 - 1), Math.abs(fy * 2 - 1))) * 0.44 + lum * 0.18;
            const amp = turbulenceAmount * (0.08 + 0.05 / Math.max(1, oct - 1)) * (0.75 + turbulenceScale * 0.65);
            const shear = Math.sin((gx + gy * 0.7) * 0.9 + turbulenceSpeed * 1.6) * cell * 0.05 * (0.2 + turbulenceScale * 0.6);
            nx = x + (flowX * 0.78 + microX * 0.22) * amp * glide + shear * (fy - 0.5);
            ny = y + (flowY * 0.78 + microY * 0.22) * amp * glide - shear * (fx - 0.5);
            break;
          }
          case 'displace': {
            const map = displaceMap!;
            const value = sampleMap(map, x, y);
            if (displaceDirection === 0) {
              nx = x + value;
            } else if (displaceDirection === 1) {
              ny = y + value;
            } else {
              const gx = sampleMap(map, x + 1, y) - sampleMap(map, x - 1, y);
              const gy = sampleMap(map, x, y + 1) - sampleMap(map, x, y - 1);
              const mag = Math.hypot(gx, gy);
              if (mag > 1e-4) {
                const edgeFlow = 0.7 + displaceBlur * 0.08;
                nx = x + (gx / mag) * value * edgeFlow;
                ny = y + (gy / mag) * value * edgeFlow;
              }
            }
            break;
          }
          case 'voronoi': {
            let nearest = Infinity;
            let second = Infinity;
            let px = x;
            let py = y;
            let qx = x;
            let qy = y;
            for (let i = 0; i < voronoiPoints.length; i++) {
              const p = voronoiPoints[i];
              const dx = x - p.x;
              const dy = y - p.y;
              let d = 0;
              if (voronoiMode === 0) d = Math.hypot(dx, dy);
              else if (voronoiMode === 1) d = Math.abs(dx) + Math.abs(dy);
              else d = Math.max(Math.abs(dx), Math.abs(dy));
              if (d < nearest) {
                second = nearest;
                qx = px;
                qy = py;
                nearest = d;
                px = p.x;
                py = p.y;
              } else if (d < second) {
                second = d;
                qx = p.x;
                qy = p.y;
              }
            }
            const dx = px - x;
            const dy = py - y;
            const dist = Math.hypot(dx, dy);
            const edgeDx = qx - px;
            const edgeDy = qy - py;
            const edgeLen = Math.max(1e-4, Math.hypot(edgeDx, edgeDy));
            const tangentX = -edgeDy / edgeLen;
            const tangentY = edgeDx / edgeLen;
            const edgeGap = clamp01((second - nearest) / Math.max(1, Math.min(w, h) * 0.14));
            const ridge = 1 - edgeGap;
            const centerPull = voronoiDistortion * (0.16 + edgeGap * 0.56);
            const boundarySlide = ridge * ridge * (0.08 + voronoiDistortion * 0.22);
            const bead = (hash2(Math.floor(px * 0.1), Math.floor(py * 0.1), 88.1) - 0.5) * Math.min(w, h) * 0.02 * ridge;
            const normalPush = Math.min(w, h) * boundarySlide * 0.12;
            const inv = 1 / Math.max(1e-4, dist);
            nx = x + dx * centerPull + dx * inv * normalPush + tangentX * (normalPush * 0.38 + bead);
            ny = y + dy * centerPull + dy * inv * normalPush + tangentY * (normalPush * 0.38 + bead);
            break;
          }
          case 'crystallize': {
            const cell = Math.max(8, crystalSize);
            const gx = Math.floor(x / cell);
            const gy = Math.floor(y / cell);
            let nearestD2 = Infinity;
            let secondD2 = Infinity;
            let sx = x;
            let sy = y;
            let tx = x;
            let ty = y;
            let sidX = gx;
            let sidY = gy;
            for (let oy = -1; oy <= 1; oy++) {
              for (let ox = -1; ox <= 1; ox++) {
                const cxCell = gx + ox;
                const cyCell = gy + oy;
                const px = (cxCell + hash2(cxCell, cyCell, crystalSeed * 3.1 + 50.7)) * cell;
                const py = (cyCell + hash2(cxCell, cyCell, crystalSeed * 5.1 + 51.9)) * cell;
                const dxCell = px - x;
                const dyCell = py - y;
                const d2 = dxCell * dxCell + dyCell * dyCell;
                if (d2 < nearestD2) {
                  secondD2 = nearestD2;
                  tx = sx;
                  ty = sy;
                  nearestD2 = d2;
                  sx = px;
                  sy = py;
                  sidX = cxCell;
                  sidY = cyCell;
                } else if (d2 < secondD2) {
                  secondD2 = d2;
                  tx = px;
                  ty = py;
                }
              }
            }
            const dx = x - sx;
            const dy = y - sy;
            const dist = Math.sqrt(Math.max(1e-6, nearestD2));
            const second = Math.sqrt(Math.max(nearestD2, secondD2));
            const edgeGap = clamp01((second - dist) / Math.max(1e-4, cell * 0.65));
            const edgeDx = tx - sx;
            const edgeDy = ty - sy;
            const edgeLen = Math.max(1e-4, Math.hypot(edgeDx, edgeDy));
            const axisX = edgeDx / edgeLen;
            const axisY = edgeDy / edgeLen;
            const tangentX = -axisY;
            const tangentY = axisX;
            const localN = dx * axisX + dy * axisY;
            const localT = dx * tangentX + dy * tangentY;
            const facetN = Math.max(4, cell * (0.22 + (1 - crystalAmount) * 0.16));
            const facetT = Math.max(4, cell * (0.18 + (1 - crystalAmount) * 0.14));
            const snappedN = Math.round(localN / facetN) * facetN;
            const snappedT = Math.round(localT / facetT) * facetT;
            const bevel = (1 - edgeGap) * (0.08 + crystalAmount * 0.24) * cell;
            const drift = (hash2(sidX, sidY, crystalSeed * 7.3 + 55.1) - 0.5) * cell * 0.1;
            const targetX = sx + snappedN * axisX + snappedT * tangentX + axisX * bevel + tangentX * drift;
            const targetY = sy + snappedN * axisY + snappedT * tangentY + axisY * bevel + tangentY * drift;
            const blend = 0.28 + crystalAmount * 0.62;
            nx = lerp(x, targetX, blend);
            ny = lerp(y, targetY, blend);
            break;
          }
          case 'fragment': {
            const grid = Math.max(2, Math.round(Math.sqrt(previewFragmentCount * 1.5)));
            const cellW = w / grid;
            const cellH = h / grid;
            const cxCell = Math.floor(x / cellW);
            const cyCell = Math.floor(y / cellH);
            const id = (cxCell + cyCell * grid) % Math.max(1, previewFragmentCount);
            const seedA = hash2(id * 1.3, previewFragmentCount * 2.1, 60.1);
            const seedB = hash2(id * 2.7, previewFragmentCount * 3.7, 61.3);
            const seedC = hash2(id * 3.9, previewFragmentCount * 4.1, 62.7);
            const centerX = (cxCell + 0.5) * cellW;
            const centerY = (cyCell + 0.5) * cellH;
            const dx = x - centerX;
            const dy = y - centerY;
            const rot = (seedA - 0.5) * fragmentRotation * deg;
            const scale = 1 + (seedB - 0.5) * fragmentSize * 0.8;
            const ox = (seedC - 0.5) * fragmentOffset * w * 0.8;
            const oy = (seedA - 0.5) * fragmentOffset * h * 0.8;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            nx = centerX + (dx * cos - dy * sin) * scale + ox;
            ny = centerY + (dx * sin + dy * cos) * scale + oy;
            break;
          }
          case 'shard': {
            const cx = spiralCenterX * w;
            const cy = spiralCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = Math.max(1, spiralRadius * Math.min(w, h));
            if (dist < maxDist) {
              const r = clamp01(dist / maxDist);
              const base = Math.atan2(dy, dx);
              const facets = Math.max(3, Math.round(4 + spiralTurns * 1.2 + pinwheelArms * 0.2));
              const sector = TAU / facets;
              const sectorId = Math.floor((base + Math.PI) / sector);
              const snapped = sectorId * sector - Math.PI + sector * 0.5;
              const local = ((((base - snapped) % sector) + sector) % sector) - sector * 0.5;
              const wedge = 1 - clamp01(Math.abs(local) / (sector * 0.5));
              const seedA = hash2(sectorId, Math.floor(r * 14), 150.3);
              const seedB = hash2(Math.floor(r * 9), sectorId, 151.7);
              const dir = spiralDirection === 0 ? 1 : -1;
              const facetA = snapped + (seedA - 0.5) * sector * 0.42;
              const radialBands = Math.max(3, Math.round(3 + spiralTurns * 0.7));
              const band = Math.round(r * radialBands) / radialBands;
              const push = wedge * (0.18 + morphAmount * 0.42) * maxDist * (1 - band * 0.78);
              const shear = (seedB - 0.5) * morphAmount * maxDist * 0.12 * (1 - r);
              const newR = band * maxDist + push;
              nx = cx + Math.cos(facetA + dir * wedge * 0.06) * newR - Math.sin(facetA) * shear;
              ny = cy + Math.sin(facetA + dir * wedge * 0.06) * newR + Math.cos(facetA) * shear;
            }
            break;
          }
          case 'eddy': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const radius = Math.max(1, spiralRadius * Math.min(w, h));
            if (dist < radius * 1.08) {
              const r = clamp01(dist / radius);
              const phase = morphPhase * deg * 0.78;
              const vortices = Math.max(3, Math.round(pinwheelArms));
              const flowA = fbm(u * (4 + morphFrequency * 18) + phase * 0.16, v * (4 + morphFrequency * 18) - phase * 0.12, 3, 160.5) - 0.5;
              const flowB = fbm(u * (6 + morphFrequency * 22) - phase * 0.08, v * (6 + morphFrequency * 22) + phase * 0.14, 2, 162.7) - 0.5;
              const baseA = Math.atan2(dy, dx);
              const core = Math.pow(1 - r, 1.15);
              const ringCenter = 0.34 + morphFrequency * 0.16;
              const ring = Math.exp(-Math.pow((r - ringCenter) / (0.15 + (1 - morphAmount) * 0.08), 2));
              const lobe = Math.sin(baseA * vortices + r * TAU * (1.6 + morphFrequency * 7.5) + phase + flowA * 1.4);
              const mainTwist = core * (0.42 + pinwheelStrength * 2.25) * (1 + flowA * 0.24);
              const recirculation = ring * lobe * (0.22 + morphAmount * 0.96);
              const swirlJitter = (flowB * 0.55 + lobe * 0.45) * ring * (0.12 + pinwheelStrength * 0.68);
              const newA = baseA + mainTwist + recirculation + swirlJitter;
              const pump = (
                Math.sin(baseA * (vortices * 0.5 + 1.8) - phase * 0.7 + r * TAU * (2.4 + morphFrequency * 6.4)) * 0.55
                + flowB * 0.7
              ) * (0.06 + morphAmount * 0.22);
              const vent = ring * (flowA * 0.55 + lobe * 0.45) * (0.09 + pinwheelStrength * 0.18);
              const drift = flowA * morphAmount * radius * 0.04 * core;
              const newR = Math.max(0, dist * (1 + pump * (1 - r * 0.58)) + vent * radius);
              nx = cx + Math.cos(newA) * newR - Math.sin(newA) * drift;
              ny = cy + Math.sin(newA) * newR + Math.cos(newA) * drift;
            }
            break;
          }
          case 'spline': {
            const phase = morphPhase * deg;
            const angle = waveDirection * deg;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const px = (x - w * 0.5) * ca + (y - h * 0.5) * sa;
            const py = -(x - w * 0.5) * sa + (y - h * 0.5) * ca;
            const freq = 0.004 + morphFrequency * 0.05;
            const lanes = Math.max(2, pinwheelArms);
            const curve = Math.sin(px * freq * TAU + phase + Math.sin(py * freq * 0.5 * TAU) * 1.2);
            const lane = Math.sin(py * freq * TAU * lanes - phase * 0.7);
            const amp = morphAmount * Math.min(w, h) * 0.12;
            const ox = curve * amp;
            const oy = lane * amp * 0.6;
            nx = x + ox * ca - oy * sa;
            ny = y + ox * sa + oy * ca;
            break;
          }
          case 'fracture': {
            const cx = spiralCenterX * w;
            const cy = spiralCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = Math.max(1, spiralRadius * Math.min(w, h));
            if (dist < maxDist) {
              const r = clamp01(dist / maxDist);
              const dir = waveDirection * deg + morphPhase * deg * 0.08;
              const ca = Math.cos(dir);
              const sa = Math.sin(dir);
              const px = dx * ca + dy * sa;
              const py = -dx * sa + dy * ca;
              const primary = Math.sin(px / maxDist * TAU * (1.6 + spiralTurns * 0.42) + fbm(py / maxDist * 4 + morphPhase * 0.3, px / maxDist * 4, 3, 170.9) * 1.4);
              const secondary = Math.sin((px * 0.55 + py * 1.25) / maxDist * TAU * (2.2 + morphFrequency * 8.5) - morphPhase * deg * 0.7);
              const crack = primary + secondary * 0.58;
              const crackMask = Math.exp(-Math.pow(crack / (0.22 + (1 - morphAmount) * 0.14), 2));
              const slip = Math.sign(primary || 1) * crackMask * (0.08 + morphAmount * 0.26) * maxDist * (1 - r * 0.82);
              const grain = (fbm(u * 7 + r * 5, v * 7 - r * 4, 3, 171.9) - 0.5) * maxDist * 0.04 * crackMask;
              nx = x - sa * slip + ca * grain;
              ny = y + ca * slip + sa * grain;
            }
            break;
          }
          case 'zipper': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const angle = waveDirection * deg + pinwheelRotation * deg * 0.15;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const lx = x - cx;
            const ly = y - cy;
            const along = lx * ca + ly * sa;
            const across = -lx * sa + ly * ca;
            const teeth = Math.sin(along * (0.01 + morphFrequency * 0.11) * TAU + morphPhase * deg);
            const bite = Math.exp(-Math.abs(across) / Math.max(1, (0.06 + spiralRadius * 0.14) * Math.min(w, h)));
            const pull = (0.35 + pinwheelStrength) * bite * Math.min(w, h) * 0.06;
            const jag = teeth * pull;
            const close = -Math.sign(across || 1) * pull * (0.3 + 0.7 * morphAmount);
            nx = x - sa * (jag + close);
            ny = y + ca * (jag + close);
            break;
          }
          case 'loom': {
            const strands = Math.max(2, pinwheelArms);
            const phase = morphPhase * deg;
            const freq = 1.8 + strands * 0.4 + morphFrequency * 12;
            const warp = Math.sin(u * freq * TAU + Math.sin(v * freq * TAU) * 0.85 + phase);
            const weft = Math.sin(v * freq * TAU + Math.sin(u * freq * TAU) * 0.85 - phase);
            const crossing = Math.sign(Math.sin((u + v) * freq * TAU * 0.5 + phase));
            const amp = morphAmount * Math.min(w, h) * 0.11;
            nx = x + warp * amp * (0.55 + 0.45 * crossing);
            ny = y + weft * amp * (0.55 - 0.45 * crossing);
            break;
          }
          case 'slit': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const angle = waveDirection * deg + pinwheelRotation * deg * 0.15;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const lx = x - cx;
            const ly = y - cy;
            const along = lx * ca + ly * sa;
            const across = -lx * sa + ly * ca;
            const strips = Math.max(3, Math.round(pinwheelArms + 2));
            const stripW = Math.max(1, minDim / strips);
            const stripPos = across / stripW;
            const stripe = Math.floor(stripPos + strips * 0.5);
            const local = stripPos - Math.floor(stripPos);
            const centerWeight = 1 - Math.abs(local * 2 - 1);
            const phase = morphPhase * deg;
            const seed = hash2(stripe, pinwheelRotation * 0.37, 211.3) - 0.5;
            const drift = Math.sin(stripe * 0.9 + phase + along * (0.003 + morphFrequency * 0.02));
            const shift = (seed * 1.2 + drift * 0.8) * (0.35 + pinwheelStrength) * morphAmount * stripW * 2.2;
            const squeeze = (1 - centerWeight) * pinwheelStrength * 0.22;
            const shear = Math.sin(along * (0.01 + morphFrequency * 0.08) + phase + stripe * 0.5) * morphAmount * stripW * 0.35;
            const nAlong = along + shift;
            const nAcross = across * (1 - squeeze) + shear;
            nx = cx + nAlong * ca - nAcross * sa;
            ny = cy + nAlong * sa + nAcross * ca;
            break;
          }
          case 'runnel': {
            const minDim = Math.min(w, h);
            const angle = waveDirection * deg;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const along = x * ca + y * sa;
            const across = -x * sa + y * ca;
            const phase = morphPhase * deg;
            const baseScale = Math.max(1, minDim * (0.035 + morphFrequency * 0.14));
            const flow = fbm(along / baseScale * 1.25 + phase * 0.18, across / baseScale * 0.42 - phase * 0.22, 4, 180.1) - 0.5;
            const grooveField = Math.sin(across / (baseScale * 0.42) + flow * 4.2 + phase * (1.4 + pinwheelStrength * 0.8));
            const groove = Math.exp(-Math.pow(grooveField / (0.24 + (1 - morphAmount) * 0.12), 2));
            const run = Math.sin(along / baseScale * (1.2 + pinwheelStrength * 4.6) - phase * 0.85 + flow * 2.2);
            const depth = groove * morphAmount * minDim * (0.04 + pinwheelStrength * 0.12);
            nx = x + ca * run * depth * 0.72 - sa * Math.sign(grooveField || 1) * depth;
            ny = y + sa * run * depth * 0.72 + ca * Math.sign(grooveField || 1) * depth;
            break;
          }
          case 'depth': {
            const cx = spiralCenterX * w;
            const cy = spiralCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const minDim = Math.min(w, h);
            const layers = Math.max(3, pinwheelArms);
            const lum = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
            const layerId = Math.round(lum * (layers - 1));
            const layerT = layerId / Math.max(1, layers - 1);
            const depth = layerT - 0.5;
            const phase = morphPhase * deg;
            const dir = waveDirection * deg;
            const ca = Math.cos(dir);
            const sa = Math.sin(dir);
            const freq = 0.8 + morphFrequency * 5.2;
            const waveA = Math.sin((u + v) * freq * TAU + layerId * 0.75 + phase);
            const waveB = Math.sin((u - v) * freq * TAU * 1.4 - phase + layerT * 6);
            const parallax = depth * morphAmount * minDim * (0.08 + pinwheelStrength * 0.2) + waveA * pinwheelStrength * minDim * 0.03;
            const tangent = waveB * morphAmount * minDim * 0.018;
            const scale = 1 + depth * pinwheelStrength * (0.06 + morphAmount * 0.15);
            const rx = dx * scale;
            const ry = dy * scale;
            nx = cx + rx + ca * parallax - sa * tangent;
            ny = cy + ry + sa * parallax + ca * tangent;
            break;
          }
          case 'magnet': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.25;
            const poles = Math.max(2, Math.min(8, Math.round(pinwheelArms)));
            const fieldR = Math.max(1, spiralRadius * minDim);
            const sigma = fieldR * (0.22 + morphFrequency * 0.45);
            let fx = 0;
            let fy = 0;
            for (let i = 0; i < poles; i++) {
              const seedA = hash2(i * 1.7, poles * 2.1, 260.3);
              const seedB = hash2(i * 2.9, poles * 3.4, 261.7);
              const seedC = hash2(i * 4.1, poles * 1.9, 262.9);
              const a = (i / poles) * TAU + phase + (seedA - 0.5) * 1.25;
              const r = fieldR * (0.28 + seedB * 0.58);
              const px = cx + Math.cos(a) * r;
              const py = cy + Math.sin(a) * r;
              const dxP = px - x;
              const dyP = py - y;
              const d2 = dxP * dxP + dyP * dyP + 1;
              const d = Math.sqrt(d2);
              const fall = Math.exp(-d2 / Math.max(1, sigma * sigma));
              const polarity = seedC > 0.5 ? 1 : -1;
              const pull = polarity * (0.28 + pinwheelStrength * 1.1) * fall;
              const swirl = polarity * (0.16 + morphAmount * 0.9) * fall;
              fx += (dxP / d) * pull - (dyP / d) * swirl;
              fy += (dyP / d) * pull + (dxP / d) * swirl;
            }
            const amp = morphAmount * minDim * 0.2;
            nx = x + fx * amp;
            ny = y + fy * amp;
            break;
          }
          case 'terrace': {
            const minDim = Math.min(w, h);
            const steps = Math.max(3, Math.round(pinwheelArms + 2));
            const lum = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
            const q = Math.round(lum * (steps - 1)) / Math.max(1, steps - 1);
            const bandF = lum * steps;
            const frac = bandF - Math.floor(bandF);
            const ridge = 1 - Math.abs(frac * 2 - 1);
            const dir = waveDirection * deg;
            const ca = Math.cos(dir);
            const sa = Math.sin(dir);
            const phase = morphPhase * deg;
            const contour = Math.sin((u - v) * (2 + morphFrequency * 10) * TAU + q * TAU * 2 + phase);
            const terraceShift = (q - lum) * morphAmount * (0.55 + pinwheelStrength * 1.35) * minDim * 0.6;
            const ridgeShift = (ridge - 0.5) * pinwheelStrength * minDim * 0.09;
            const cross = contour * morphAmount * minDim * 0.045;
            nx = x + ca * (terraceShift + ridgeShift) - sa * cross;
            ny = y + sa * (terraceShift + ridgeShift) + ca * cross;
            break;
          }
          case 'polar': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const minDim = Math.min(w, h);
            const radius = Math.max(1, spiralRadius * minDim);
            const rn = Math.max(1e-4, dist / radius);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.34;
            const sectors = Math.max(3, Math.round(pinwheelArms));
            const theta = Math.atan2(dy, dx) + phase;
            const sector = TAU / sectors;
            const wrapped = ((theta % sector) + sector) % sector;
            const mirrored = Math.abs(wrapped / sector * 2 - 1);
            const foldSign = wrapped < sector * 0.5 ? -1 : 1;
            const fold = foldSign * (1 - Math.pow(mirrored, 0.65 + pinwheelStrength * 0.5));

            const inv = 1 / rn;
            const rInv = lerp(rn, inv, clamp01(0.38 + morphAmount * 0.82));
            const wave = Math.sin(rInv * (8 + morphFrequency * 28) + theta * (0.4 + pinwheelStrength * 0.8) + phase)
              * (0.14 + morphAmount * 0.42);
            const angle = theta + fold * (0.45 + pinwheelStrength * 1.05) + wave;
            const mappedR = clamp(rInv * (0.36 + morphAmount * 0.78), 0, 2.2) * radius;

            const tx = cx + Math.cos(angle) * mappedR;
            const ty = cy + Math.sin(angle) * mappedR;
            const fadeOut = clamp01(Math.max(0, rn - 1) * 1.35);
            const mixAmt = clamp01((0.72 + morphAmount * 0.2 + pinwheelStrength * 0.12) * (1 - fadeOut));
            nx = lerp(x, tx, mixAmt);
            ny = lerp(y, ty, mixAmt);
            break;
          }
          case 'scanner': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const angle = waveDirection * deg + pinwheelRotation * deg * 0.12;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const lx = x - cx;
            const ly = y - cy;
            const along = lx * ca + ly * sa;
            const across = -lx * sa + ly * ca;
            const lines = Math.max(12, Math.round(pinwheelArms * 7));
            const lineH = Math.max(1, minDim / lines);
            const phase = morphPhase * deg;
            const scan = across + minDim * 0.5;
            const lineId = Math.floor(scan / lineH);
            const lineCenter = (lineId + 0.5) * lineH - minDim * 0.5;
            const segW = Math.max(4, minDim * (0.03 + (1 - morphFrequency) * 0.22));
            const segId = Math.floor((along + minDim * 0.5) / segW);
            const head = (((morphPhase + 0.18) % 1) + 1) % 1;
            const acrossNorm = across / minDim + 0.5;
            const wrappedHead = ((((acrossNorm - head) + 0.5) % 1) + 1) % 1 - 0.5;
            const headMask = Math.exp(-Math.pow(wrappedHead / (0.05 + (1 - morphFrequency) * 0.08), 2));
            const lineSeed = hash2(lineId, Math.floor(head * 1000), 300.1) - 0.5;
            const segSeed = hash2(segId, lineId, 301.7) - 0.5;
            const holdSeed = hash2(segId * 1.3, lineId * 0.7, 302.9);
            const alt = (lineId & 1) ? 1 : -1;
            const lineWave = Math.sin(lineId * 0.41 + phase + along * (0.0015 + morphFrequency * 0.012));
            const baseShift = (lineSeed * 0.8 + segSeed * 0.6 + lineWave * 0.5) * (0.24 + morphAmount * 0.66) * minDim * (0.04 + headMask * 0.12);
            const interlace = alt * lineH * pinwheelStrength * 0.24;
            const trail = Math.exp(-Math.pow(Math.max(0, wrappedHead) / (0.12 + (1 - morphFrequency) * 0.1), 2)) * (0.08 + pinwheelStrength * 0.16) * minDim;
            let nAlong = along + baseShift + interlace + trail * (segSeed * 0.5 + lineSeed * 0.5);
            if (holdSeed > 0.94) {
              const block = Math.max(1, segW * (0.5 + morphFrequency * 0.9));
              nAlong = Math.round(nAlong / block) * block;
            }
            let nAcross = lineCenter + (across - lineCenter) * (1 - headMask * (0.42 + pinwheelStrength * 0.44));
            nAcross += lineSeed * lineH * (0.1 + headMask * 0.35);
            if (holdSeed > 0.965) {
              nAcross += alt * lineH * (0.8 + pinwheelStrength * 1.2);
            }
            nx = cx + nAlong * ca - nAcross * sa;
            ny = cy + nAlong * sa + nAcross * ca;
            break;
          }
          case 'fan': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = Math.max(1, spiralRadius * minDim);
            if (dist < maxDist * 1.08) {
              const r = clamp01(dist / maxDist);
              const sectors = Math.max(3, Math.round(pinwheelArms + 3));
              const sector = TAU / sectors;
              const phase = morphPhase * deg + waveDirection * deg * 0.2;
              const a = Math.atan2(dy, dx);
              const wrapped = ((a + Math.PI + phase) % TAU + TAU) % TAU;
              const sid = Math.floor(wrapped / sector);
              const local = ((wrapped % sector) / sector) * 2 - 1;
              const vane = Math.sign(local || 1) * Math.pow(Math.abs(local), 0.65);
              const swing = Math.sin(sid * 1.13 + r * (2 + morphFrequency * 6) * TAU + pinwheelRotation * deg) * pinwheelStrength * (1 - r) * 1.65;
              const bend = vane * morphAmount * (1 - r) * 1.35;
              const finalA = a + swing + bend;
              const rd = dist * (1 + Math.sin(r * sectors * TAU + phase + sid * 0.5) * morphAmount * 0.12);
              nx = cx + Math.cos(finalA) * rd;
              ny = cy + Math.sin(finalA) * rd;
            }
            break;
          }
          case 'origami': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.32;
            const baseRot = waveDirection * deg;
            const foldScale = Math.max(8, minDim * (0.045 + spiralRadius * 0.2));
            const sharpness = 0.1 + morphFrequency * 0.3;
            const foldStrength = 0.2 + morphAmount * 1.15;
            let px = x - cx;
            let py = y - cy;

            for (let fam = 0; fam < 3; fam++) {
              const a = baseRot + fam * (TAU / 3);
              const ca = Math.cos(a);
              const sa = Math.sin(a);
              const normal = -sa * px + ca * py;
              const along = ca * px + sa * py;
              const cell = normal / foldScale + fam * 0.23 + phase / TAU;
              const nearest = Math.round(cell);
              const local = cell - nearest;
              const absLocal = Math.abs(local);
              const width = 0.08 + sharpness * 0.34;
              const seam = Math.exp(-Math.pow(absLocal / Math.max(1e-4, width), 2));
              const parity = ((nearest + fam) & 1) ? -1 : 1;
              const folded = Math.sign(local || 1) * Math.pow(absLocal, 0.82 + morphFrequency * 0.95) * parity;
              const foldDelta = (folded - local) * foldScale * (0.55 + foldStrength * 0.6);
              const panelSpan = foldScale * (0.56 + morphFrequency * 0.62);
              const snappedAlong = Math.round(along / panelSpan) * panelSpan;
              const planeMix = (1 - seam) * (0.08 + pinwheelStrength * 0.2);
              const planeAlong = lerp(along, snappedAlong, planeMix);
              const ridge = Math.sin(planeAlong / foldScale * (1.2 + pinwheelArms * 0.24) + phase * (1 + fam * 0.18))
                * seam * (0.06 + pinwheelStrength * 0.14) * foldScale;
              const newNormal = normal + foldDelta + ridge;
              px = planeAlong * ca - newNormal * sa;
              py = planeAlong * sa + newNormal * ca;
            }

            const pleat = Math.sin((px + py) / foldScale * (1.2 + morphFrequency * 2.2) + phase)
              * (0.02 + pinwheelStrength * 0.08) * foldScale;
            const panelScale = foldScale * (0.72 + morphFrequency * 0.48);
            const panelA = Math.round((px * Math.cos(baseRot) + py * Math.sin(baseRot)) / panelScale) * panelScale;
            const panelB = Math.round((-px * Math.sin(baseRot) + py * Math.cos(baseRot)) / panelScale) * panelScale;
            const flatness = 0.06 + pinwheelStrength * 0.14;
            const flatX = panelA * Math.cos(baseRot) - panelB * Math.sin(baseRot);
            const flatY = panelA * Math.sin(baseRot) + panelB * Math.cos(baseRot);
            nx = cx + lerp(px, flatX, flatness) + Math.cos(baseRot + TAU * 0.25) * pleat;
            ny = cy + lerp(py, flatY, flatness) + Math.sin(baseRot + TAU * 0.25) * pleat;
            break;
          }
          case 'singularity': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const radius = Math.max(1, spiralRadius * minDim);
            const rn = Math.max(1e-4, dist / radius);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.27;
            const branches = Math.max(2, Math.round(pinwheelArms));
            const theta = Math.atan2(dy, dx) + phase;
            const branchCoord = (theta / TAU) * branches;
            const branchId = Math.floor(branchCoord);
            const local = branchCoord - branchId - 0.5;
            const cut = Math.tanh(local * (2.8 + pinwheelStrength * 8.2));
            const logR = Math.log(rn + 0.018);
            const u = logR * (1.15 + morphAmount * 1.85) + cut * (0.34 + pinwheelStrength * 0.82);
            const v = theta * (1.05 + pinwheelStrength * 0.86)
              + Math.sin(u * (5 + morphFrequency * 18) + branchId * 0.73 + phase) * (0.22 + morphAmount * 0.88);
            const expR = Math.exp(u);
            const branchWave = Math.sin(branchId * 1.37 + u * 2.8 + phase) * (0.08 + pinwheelStrength * 0.24);
            const mappedR = clamp(expR * (0.46 + morphAmount * 0.82), 0, 2.1) * radius;
            const tx = cx + Math.cos(v + branchWave) * mappedR;
            const ty = cy + Math.sin(v + branchWave) * mappedR;
            const fadeOut = clamp01(Math.max(0, rn - 1) * 1.3);
            const mixAmt = clamp01((0.7 + morphAmount * 0.22 + pinwheelStrength * 0.14) * (1 - fadeOut));
            nx = lerp(x, tx, mixAmt);
            ny = lerp(y, ty, mixAmt);
            break;
          }
          case 'droste': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const maxDist = Math.max(1, spiralRadius * minDim);
            const r = Math.max(1e-4, dist / maxDist);
            const a = Math.atan2(dy, dx);
            const phase = morphPhase * deg;
            const turns = Math.max(1.2, spiralTurns * 0.8 + pinwheelStrength * 2.6);
            const logR = Math.log(r + 1e-4);
            const spiralT = logR * turns - a * (0.35 + morphFrequency * 1.8) + phase * 0.4;
            const cycle = fract(spiralT / TAU + 0.5);
            const recR = Math.pow(cycle, 0.75 + (1 - morphAmount) * 0.6);
            const recA = a + logR * (2.2 + morphAmount * 6.5) + phase;
            const shear = Math.sin(cycle * TAU * (2 + pinwheelArms * 0.25) + phase) * pinwheelStrength * 0.25;
            nx = cx + Math.cos(recA + shear) * recR * maxDist;
            ny = cy + Math.sin(recA + shear) * recR * maxDist;
            break;
          }
          case 'parallax': {
            const cx = spiralCenterX * w;
            const cy = spiralCenterY * h;
            const minDim = Math.min(w, h);
            const lum = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
            const phase = morphPhase * deg;
            const depthNoise = (fbm(u * (3 + morphFrequency * 12) + phase * 0.2, v * (3 + morphFrequency * 12) - phase * 0.2, 3, 470.3) - 0.5) * (0.18 + morphAmount * 0.36);
            const depthMap = (lum - 0.5) * (0.9 + pinwheelStrength * 1.2) + depthNoise;
            const yaw = (waveDirection - 180) * deg * 0.32;
            const pitch = (pinwheelRotation - 180) * deg * 0.2;
            const xN = (x - cx) / Math.max(1, minDim);
            const yN = (y - cy) / Math.max(1, minDim);

            const camX = xN + Math.cos(yaw) * depthMap * (0.3 + morphAmount * 0.5);
            const camY = yN + Math.sin(yaw) * depthMap * (0.3 + morphAmount * 0.5);
            const zBase = 1.2 + depthMap * (0.8 + morphAmount * 1.3);

            const ry = camY * Math.cos(pitch) - zBase * Math.sin(pitch);
            const rz = camY * Math.sin(pitch) + zBase * Math.cos(pitch);
            const rx = camX * Math.cos(yaw) + rz * Math.sin(yaw) * 0.3;
            const perspective = 1 / Math.max(0.35, 1 + rz * (0.3 + pinwheelStrength * 0.5));
            const shutter = (v - 0.5) * (0.02 + morphFrequency * 0.12) * (0.35 + pinwheelStrength * 0.75);

            nx = cx + (rx + shutter) * minDim * perspective;
            ny = cy + ry * minDim * perspective;
            break;
          }
          case 'caustic': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            const radius = Math.max(1, spiralRadius * minDim);
            const r = clamp01(dist / radius);
            const phase = morphPhase * deg;
            const fu = dx / radius;
            const fv = dy / radius;
            const freq = TAU * (1.15 + morphFrequency * 10.8 + causticSeedC * 0.6);
            const freq2 = freq * causticFreq2;
            const freq3 = freq * causticFreq3;
            const freq4 = freq * causticFreq4;
            const h1 = (fu * causticBasis1X + fv * causticBasis1Y) * freq + phase;
            const h2 = (fu * causticBasis2X + fv * causticBasis2Y) * freq2 - phase * (1.08 + causticSeedB * 0.26);
            const h3 = (fu * causticBasis3X + fv * causticBasis3Y) * freq3 + phase * (0.62 + causticSeedA * 0.24);
            const h4 = (fu * causticBasis4X + fv * causticBasis4Y) * freq4 + phase * (1.36 + causticSeedC * 0.28);
            const lattice = Math.sin(Math.atan2(dy, dx) * causticMotif + r * TAU * (1.2 + morphFrequency * 4.5) + phase * (0.5 + causticSeedA * 0.3));

            const dhdx = (
              Math.cos(h1) * (causticBasis1X * freq) +
              Math.cos(h2) * (causticBasis2X * freq2) +
              Math.cos(h3) * (causticBasis3X * freq3) +
              Math.cos(h4) * (causticBasis4X * freq4)
            ) / 4;
            const dhdy = (
              Math.cos(h1) * (causticBasis1Y * freq) +
              Math.cos(h2) * (causticBasis2Y * freq2) +
              Math.cos(h3) * (causticBasis3Y * freq3) +
              Math.cos(h4) * (causticBasis4Y * freq4)
            ) / 4;
            const gradMag = Math.hypot(dhdx, dhdy);
            const d2hdx2 = (
              -Math.sin(h1) * Math.pow(causticBasis1X * freq, 2) +
              -Math.sin(h2) * Math.pow(causticBasis2X * freq2, 2) +
              -Math.sin(h3) * Math.pow(causticBasis3X * freq3, 2) +
              -Math.sin(h4) * Math.pow(causticBasis4X * freq4, 2)
            ) / 4;
            const d2hdy2 = (
              -Math.sin(h1) * Math.pow(causticBasis1Y * freq, 2) +
              -Math.sin(h2) * Math.pow(causticBasis2Y * freq2, 2) +
              -Math.sin(h3) * Math.pow(causticBasis3Y * freq3, 2) +
              -Math.sin(h4) * Math.pow(causticBasis4Y * freq4, 2)
            ) / 4;
            const laplace = d2hdx2 + d2hdy2;
            const tangentX = -dhdy / Math.max(1e-5, gradMag);
            const tangentY = dhdx / Math.max(1e-5, gradMag);
            const convergence = clamp01(Math.abs(laplace) / (freq * freq * (0.26 + (1 - r) * 0.62)));
            const refraction = (0.024 + morphAmount * 0.14 + pinwheelStrength * 0.12) * (1 - r * (0.48 + causticSeedB * 0.14));
            const shiftX = -dhdx * refraction * radius;
            const shiftY = -dhdy * refraction * radius;
            const focus = 1 / (1 + gradMag * (0.2 + pinwheelStrength * 1.6));
            const shimmer = Math.sin((h1 - h2 + h3 * 0.8 + h4 * 1.3) + lattice * (0.6 + causticSeedC * 0.7));
            const pocket = Math.exp(-Math.pow((r - (0.28 + causticSeedB * 0.26)) / (0.18 + (1 - morphAmount) * 0.1), 2));
            const causticDrift = shimmer * convergence * radius * (0.014 + morphAmount * 0.034 + causticSeedA * 0.012);
            nx = x + shiftX * focus + tangentX * causticDrift + shiftY * pocket * 0.08;
            ny = y + shiftY * focus + tangentY * causticDrift - shiftX * pocket * 0.08;
            break;
          }
          case 'braid': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const radius = Math.max(1, spiralRadius * minDim);
            const r = Math.hypot(dx, dy);
            const rn = clamp01(r / radius);
            const a = Math.atan2(dy, dx);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.2;
            const strands = Math.max(3, Math.round(pinwheelArms));
            const p = Math.max(2, Math.round(2 + strands * 0.45));
            const q = Math.max(1, Math.round(1 + morphFrequency * 10));
            const track = a * p + phase;
            const lane = Math.sin(track) * (0.2 + pinwheelStrength * 0.32);
            const centerR = 0.46 + lane * 0.25 + Math.sin(a * q - phase * 0.7) * 0.07;
            const delta = rn - centerR;
            const thickness = 0.035 + (1 - morphAmount) * 0.03;
            const env = Math.exp(-(delta * delta) / Math.max(1e-4, thickness * thickness));
            const over = Math.sign(Math.sin(track * (0.5 + q * 0.15) + phase) || 1);
            const tangential = over * env * (0.16 + pinwheelStrength * 0.55) + Math.sin(rn * TAU * (1.5 + q) + phase) * morphAmount * 0.09;
            const radial = -delta * env * (0.8 + morphAmount * 1.3);
            const newR = r + radial * radius * 0.55;
            const newA = a + tangential * (1 - rn * 0.75);
            nx = cx + Math.cos(newA) * newR;
            ny = cy + Math.sin(newA) * newR;
            break;
          }
          case 'helicoid': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const dx = x - cx;
            const dy = y - cy;
            const radius = Math.max(1, spiralRadius * minDim);
            const r = Math.hypot(dx, dy);
            const rn = clamp01(r / radius);
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.32;
            const theta = Math.atan2(dy, dx);
            const blades = Math.max(2, Math.round(pinwheelArms));
            const dir = waveDirection * deg;
            const axisX = Math.cos(dir);
            const axisY = Math.sin(dir);
            const orthoX = -axisY;
            const orthoY = axisX;
            const screwCoord = theta * (0.9 + pinwheelStrength * 2.4) + Math.log(rn + 0.06) * (1.6 + morphAmount * 2.8) + phase;
            const ribbon = Math.sin(screwCoord * blades + rn * TAU * (0.6 + morphFrequency * 3.4));
            const seam = Math.cos(screwCoord * (blades * 0.5 + 1.2) - phase * 0.6);
            const helixTwist = (1 - Math.pow(rn, 0.72)) * (0.34 + pinwheelStrength * 1.24) * (1 + ribbon * (0.18 + morphAmount * 0.14));
            const axialShift = ribbon * (0.08 + morphAmount * 0.3) * radius * (1 - rn * 0.62);
            const radialLift = seam * (0.06 + morphAmount * 0.18) * radius * (1 - rn * 0.74);
            const edgeFold = Math.sin(theta * (blades * 0.5 + 0.8) + phase + rn * TAU * (2.2 + morphFrequency * 5.6))
              * (0.03 + pinwheelStrength * 0.1) * radius * (1 - rn * 0.5);
            const newA = theta + helixTwist + ribbon * (0.1 + morphAmount * 0.22) + seam * (0.04 + morphFrequency * 0.16) + rn * (0.06 + pinwheelStrength * 0.12);
            const newR = Math.max(0, r + radialLift + edgeFold);
            const tx = cx + Math.cos(newA) * newR + axisX * axialShift + orthoX * edgeFold * 0.45;
            const ty = cy + Math.sin(newA) * newR + axisY * axialShift + orthoY * edgeFold * 0.45;
            const mixAmt = clamp01(0.78 + morphAmount * 0.16 + pinwheelStrength * 0.08);
            nx = lerp(x, tx, mixAmt);
            ny = lerp(y, ty, mixAmt);
            break;
          }
          case 'saddle': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const radius = Math.max(1, spiralRadius * minDim);
            const dx = x - cx;
            const dy = y - cy;
            const xN = dx / radius;
            const yN = dy / radius;
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.2;
            const dir = waveDirection * deg;
            const ca = Math.cos(dir);
            const sa = Math.sin(dir);
            const rx = xN * ca - yN * sa;
            const ry = xN * sa + yN * ca;
            const radial = Math.hypot(rx, ry);
            const falloff = 1 / (1 + radial * radial * (0.42 + pinwheelStrength * 0.68));
            const saddle = rx * rx - ry * ry;
            const cross = 2 * rx * ry;
            const bend = 0.34 + morphAmount * 1.28;
            const tension = 0.22 + pinwheelStrength * 1.05;
            const asymFreq = 2.6 + morphFrequency * 10.5;
            const asymA = Math.sin((rx + ry) * asymFreq + phase);
            const asymB = Math.sin((rx - ry) * (asymFreq * 0.88 + 1.2) - phase * 0.74);
            const asym = (asymA - asymB) * (0.05 + morphFrequency * 0.1);
            const gradX = 2 * rx;
            const gradY = -2 * ry;
            const gradMag = Math.hypot(gradX, gradY);
            const normGX = gradX / Math.max(1e-4, gradMag);
            const normGY = gradY / Math.max(1e-4, gradMag);
            const fold = Math.tanh(saddle * (1.2 + pinwheelStrength * 1.8)) * (0.12 + morphAmount * 0.22);
            const channel = Math.exp(-Math.pow(cross / (0.18 + (1 - morphAmount) * 0.14), 2)) * (0.06 + pinwheelStrength * 0.16);
            const wx = rx
              + normGX * saddle * bend * (0.86 + falloff * 0.44)
              + normGY * cross * tension * 0.32
              + asym
              + channel * Math.sign(rx || 1) * fold;
            const wy = ry
              + normGY * saddle * bend * (0.86 + falloff * 0.44)
              - normGX * cross * tension * 0.32
              - asym
              - channel * Math.sign(ry || 1) * fold;
            const outX = wx * ca + wy * sa;
            const outY = -wx * sa + wy * ca;
            const targetX = cx + outX * radius;
            const targetY = cy + outY * radius;
            const mixAmt = clamp01((0.72 + morphAmount * 0.16 + pinwheelStrength * 0.08) * (0.68 + falloff * 0.32));
            nx = lerp(x, targetX, mixAmt);
            ny = lerp(y, targetY, mixAmt);
            break;
          }
          case 'chladni': {
            const cx = pinwheelCenterX * w;
            const cy = pinwheelCenterY * h;
            const minDim = Math.min(w, h);
            const radius = Math.max(1, spiralRadius * minDim);
            const xN = (x - cx) / radius;
            const yN = (y - cy) / radius;
            const phase = morphPhase * deg + pinwheelRotation * deg * 0.22;
            const n = Math.max(2, Math.round(pinwheelArms));
            const m = Math.max(2, Math.round(2 + morphFrequency * 18));
            const kx = Math.PI * n;
            const ky = Math.PI * m;
            const f1 = Math.sin(kx * xN + phase) * Math.sin(ky * yN - phase);
            const f2 = Math.sin(ky * xN - phase * 0.8) * Math.sin(kx * yN + phase * 0.65);
            const field = f1 - f2;

            const dfdx = kx * Math.cos(kx * xN + phase) * Math.sin(ky * yN - phase)
              - ky * Math.cos(ky * xN - phase * 0.8) * Math.sin(kx * yN + phase * 0.65);
            const dfdy = ky * Math.sin(kx * xN + phase) * Math.cos(ky * yN - phase)
              - kx * Math.sin(ky * xN - phase * 0.8) * Math.cos(kx * yN + phase * 0.65);
            const gLen = Math.max(1e-5, Math.hypot(dfdx, dfdy));
            const gx = dfdx / gLen;
            const gy = dfdy / gLen;
            const tx = -gy;
            const ty = gx;
            const node = 1 - Math.min(1, Math.abs(field));
            const normalPush = field * (0.06 + morphAmount * 0.34);
            const tangentFlow = node * (0.04 + pinwheelStrength * 0.28)
              * Math.sin((xN - yN) * (10 + morphFrequency * 24) + phase);
            const ox = gx * normalPush + tx * tangentFlow;
            const oy = gy * normalPush + ty * tangentFlow;
            nx = x + ox * radius;
            ny = y + oy * radius;
            break;
          }
        }

        let pixel = sampleBilinear(nx, ny);
        const displacement = Math.hypot(nx - x, ny - y);
        if (displacement > aaThreshold) {
          const t = clamp01((displacement - aaThreshold) / 30);
          const mid = sampleBilinear((nx + x) * 0.5, (ny + y) * 0.5);
          const q1 = sampleBilinear(lerp(x, nx, 0.33), lerp(y, ny, 0.33));
          const q2 = sampleBilinear(lerp(x, nx, 0.66), lerp(y, ny, 0.66));
          const baseBlend = t * (forExport ? 0.36 : 0.3);
          const auxBlend = t * (forExport ? 0.24 : 0.2);
          const mixR = (mid.r + q1.r + q2.r) / 3;
          const mixG = (mid.g + q1.g + q2.g) / 3;
          const mixB = (mid.b + q1.b + q2.b) / 3;
          const mixA = (mid.a + q1.a + q2.a) / 3;
          pixel = {
            r: lerp(lerp(pixel.r, mid.r, baseBlend), mixR, auxBlend),
            g: lerp(lerp(pixel.g, mid.g, baseBlend), mixG, auxBlend),
            b: lerp(lerp(pixel.b, mid.b, baseBlend), mixB, auxBlend),
            a: lerp(lerp(pixel.a, mid.a, baseBlend), mixA, auxBlend),
          };
        }

        output[idx] = pixel.r;
        output[idx + 1] = pixel.g;
        output[idx + 2] = pixel.b;
        output[idx + 3] = pixel.a;
      }
    }
  };

  useEffect(() => {
    if (!uploadedImage || !originalImageRef.current) return;
    const timeout = setTimeout(() => processImage(false), 120);
    return () => clearTimeout(timeout);
  }, [processImage, uploadedImage]);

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
      } else {
        if (import.meta.env.DEV) console.warn('Failed to load raster demo image');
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
      setProcessedImage(src);
      const maxSize = 900;
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const displayWidth = Math.floor(img.width * scale);
      const displayHeight = Math.floor(img.height * scale);
      setImageDisplaySize({ width: displayWidth, height: displayHeight });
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

  const clearDisplaceMapUpload = () => {
    displaceMapImageRef.current = null;
    clearManagedObjectUrl(displaceMapUrlRef);
    setDisplaceMapName(null);
    setDisplaceMapMode('image');
    setDisplaceMapVersion((current) => current + 1);
  };

  const handleDisplaceMapUpload = (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Choose a displacement map', {
        description: 'Supported formats: JPG, PNG, WebP, GIF',
        icon: <ImageOff className="w-[18px] h-[18px]" style={{ color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))' }} />,
      });
      return;
    }
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => {
      revokeObjectUrl(src);
      toast('Could not load displacement map', {
        description: 'Try another image',
      });
    };
    img.onload = () => {
      displaceMapImageRef.current = img;
      replaceManagedObjectUrl(displaceMapUrlRef, src);
      setDisplaceMapName(file.name);
      setDisplaceMapMode('uploaded');
      setDisplaceMapVersion((current) => current + 1);
      toast.success('Displacement map loaded', {
        description: file.name,
      });
    };
    img.src = src;
  };

  const handleDisplaceMapFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) handleDisplaceMapUpload(file);
    event.target.value = '';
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
    setZoom(prev => Math.max(0.5, Math.min(5, prev * delta)));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!processedImage || frameControlsOpen || e.button !== 0) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - panX, y: e.clientY - panY });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !processedImage) return;
    setPanX(e.clientX - dragStart.x);
    setPanY(e.clientY - dragStart.y);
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
    if (isDragging) {
      const handleGlobalMouseMove = (e: MouseEvent) => {
        if (!processedImage) return;
        setPanX(e.clientX - dragStart.x);
        setPanY(e.clientY - dragStart.y);
      };
      const handleGlobalMouseUp = () => {
        setIsDragging(false);
      };
      document.addEventListener('mousemove', handleGlobalMouseMove);
      document.addEventListener('mouseup', handleGlobalMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleGlobalMouseMove);
        document.removeEventListener('mouseup', handleGlobalMouseUp);
      };
    }
  }, [isDragging, dragStart, processedImage, frameControlsOpen]);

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

  const handleZoomIn = () => {
    setZoom(prev => Math.min(5, prev * 1.2));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(0.5, prev / 1.2));
  };

  const handleResetZoom = () => {
    setZoom(1);
    setPanX(0);
    setPanY(0);
  };

  const exportImage = async () => {
    updateTaskStatus({
      mode: 'export',
      label: 'Preparing export',
      detail: 'Rendering full-resolution warp',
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
    link.download = `${warpType}-warp-${Date.now()}.${exportFormat}`;
    link.click();
    updateTaskStatus({
      mode: 'export',
      label: 'Export ready',
      detail: 'Full-resolution file downloaded',
      progress: 100,
    }, 800);
    window.setTimeout(() => URL.revokeObjectURL(dataUrl), 1000);
  };

  const warpTypes: ReadonlyArray<{ id: WarpType; label: string }> = WARP_EFFECTS;
  const applyWarpType = (nextType: WarpType) => {
    if (nextType === 'cubify') {
      setBulgeAmount(0.56);
      setBulgeRadius(0.48);
      setTilesCount(7);
      setTilesOffset(0.18);
      setBulgeCenterX(0.5);
      setBulgeCenterY(0.5);
    } else if (nextType === 'displace') {
      setDisplaceStrength(24);
      setDisplaceBlur(2);
      setDisplaceChannel(0);
      setDisplaceDirection(2);
    } else if (nextType === 'brick') {
      setBulgeAmount(0.34);
      setBulgeRadius(0.62);
      setTilesCount(8);
      setTilesOffset(0.08);
      setBulgeCenterX(0.5);
      setBulgeCenterY(0.5);
    } else if (nextType === 'jitter') {
      setTurbulenceAmount(16);
      setTurbulenceScale(0.07);
      setTurbulenceOctaves(3);
      setTurbulenceSpeed(0.12);
    } else if (nextType === 'voronoi') {
      setVoronoiCells(18);
      setVoronoiDistortion(0.46);
      setVoronoiMode(0);
    } else if (nextType === 'crystallize') {
      setCrystalSize(52);
      setCrystalAmount(0.74);
    } else if (nextType === 'shard') {
      setSpiralRadius(0.68);
      setSpiralTurns(6);
      setPinwheelArms(7);
      setMorphAmount(0.72);
      setMorphFrequency(0.14);
      setSpiralDirection(1);
    } else if (nextType === 'fracture') {
      setSpiralRadius(0.7);
      setSpiralTurns(7);
      setMorphAmount(0.5);
      setMorphFrequency(0.2);
      setWaveDirection(32);
    } else if (nextType === 'eddy') {
      setSpiralRadius(0.68);
      setPinwheelArms(7);
      setPinwheelStrength(0.74);
      setMorphAmount(0.62);
      setMorphFrequency(0.18);
      setMorphPhase(24);
    } else if (nextType === 'slit') {
      setPinwheelArms(10);
      setPinwheelStrength(0.34);
      setMorphAmount(0.42);
      setMorphFrequency(0.1);
      setWaveDirection(90);
    } else if (nextType === 'runnel') {
      setPinwheelStrength(0.44);
      setMorphAmount(0.34);
      setMorphFrequency(0.18);
      setWaveDirection(18);
    } else if (nextType === 'scanner') {
      setPinwheelArms(18);
      setPinwheelStrength(0.36);
      setMorphAmount(0.32);
      setMorphFrequency(0.24);
      setWaveDirection(0);
    } else if (nextType === 'origami') {
      setSpiralRadius(0.44);
      setPinwheelArms(6);
      setPinwheelStrength(0.46);
      setMorphAmount(0.58);
      setMorphFrequency(0.12);
      setWaveDirection(35);
    } else if (nextType === 'caustic') {
      setSpiralRadius(0.76);
      setPinwheelArms(9);
      setPinwheelStrength(0.48);
      setMorphAmount(0.42);
      setMorphFrequency(0.31);
      setWaveDirection(22);
    } else if (nextType === 'braid') {
      setSpiralRadius(0.74);
      setPinwheelArms(5);
      setPinwheelStrength(0.8);
      setMorphAmount(0.48);
      setMorphFrequency(0.24);
    } else if (nextType === 'helicoid') {
      setSpiralRadius(0.76);
      setPinwheelArms(6);
      setPinwheelStrength(0.8);
      setMorphAmount(0.7);
      setMorphFrequency(0.2);
      setWaveDirection(112);
      setPinwheelRotation(18);
      setMorphPhase(18);
    } else if (nextType === 'saddle') {
      setSpiralRadius(0.88);
      setPinwheelStrength(0.72);
      setMorphAmount(0.54);
      setMorphFrequency(0.11);
      setWaveDirection(32);
      setPinwheelRotation(14);
      setMorphPhase(10);
    } else if (nextType === 'chladni') {
      setSpiralRadius(0.82);
      setPinwheelArms(5);
      setPinwheelStrength(0.44);
      setMorphAmount(0.38);
      setMorphFrequency(0.22);
    }
    setWarpType(nextType);
  };
  const warpTypeKeyboardNav = useEffectGridKeyboardNavigation<WarpType>({
    items: warpTypes,
    activeId: warpType,
    onApply: applyWarpType,
    columns: 3,
  });
  const activeWarpType = warpTypes.find((entry) => entry.id === warpType);
  const blendModeOptions = EFFECT_BLEND_MODE_OPTIONS;
  const activeBlendIndex = Math.max(0, blendModeOptions.findIndex(({ id }) => id === blendMode));
  const activeBlendLabel = blendModeOptions[activeBlendIndex]?.label ?? 'Normal';
  const isSeedSupported = WARP_COMPOSITE_SEED_ENABLED_TYPES.has(warpType);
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
  const warpCanvasOverlay = processedImage && imageDisplaySize && !frameControlsOpen ? (() => {
    const minFrameSize = Math.max(1, Math.min(imageDisplaySize.width, imageDisplaySize.height));

    if (warpType === 'wave') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={waveCenterX}
          centerY={waveCenterY}
          radius={0.2}
          showRadius={false}
          radiusMetric="min"
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag wave center"
          onChange={({ centerX: nextX, centerY: nextY }) => {
            setWaveCenterX(nextX);
            setWaveCenterY(nextY);
          }}
        />
      );
    }

    if (warpType === 'ripple') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={rippleCenterX}
          centerY={rippleCenterY}
          radius={rippleRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={1}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag ripple center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setRippleCenterX(nextX);
            setRippleCenterY(nextY);
            setRippleRadius(radius);
          }}
        />
      );
    }

    if (warpType === 'bulge' || warpType === 'cubify' || warpType === 'brick' || warpType === 'dent' || warpType === 'sphere') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={bulgeCenterX}
          centerY={bulgeCenterY}
          radius={warpType === 'sphere' ? sphereRadius : bulgeRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={0.8}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label={warpType === 'sphere' ? 'Drag sphere center' : 'Drag warp center'}
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setBulgeCenterX(nextX);
            setBulgeCenterY(nextY);
            if (warpType === 'sphere') setSphereRadius(radius);
            else setBulgeRadius(radius);
          }}
        />
      );
    }

    if (warpType === 'twirl') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={twirlCenterX}
          centerY={twirlCenterY}
          radius={twirlRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={0.8}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag twirl center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setTwirlCenterX(nextX);
            setTwirlCenterY(nextY);
            setTwirlRadius(radius);
          }}
        />
      );
    }

    if (warpType === 'swirl') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={swirlCenterX}
          centerY={swirlCenterY}
          radius={swirlRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={0.8}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag swirl center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setSwirlCenterX(nextX);
            setSwirlCenterY(nextY);
            setSwirlRadius(radius);
          }}
        />
      );
    }

    if (warpType === 'liquify') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={liquifyCenterX}
          centerY={liquifyCenterY}
          radius={Math.max(0.08, Math.min(0.8, liquifyRadius / minFrameSize))}
          radiusMetric="min"
          minRadius={0.05}
          maxRadius={0.8}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag liquify center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setLiquifyCenterX(nextX);
            setLiquifyCenterY(nextY);
            setLiquifyRadius(Math.max(24, Math.min(minFrameSize * 0.8, radius * minFrameSize)));
          }}
        />
      );
    }

    if (warpType === 'spiral') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={spiralCenterX}
          centerY={spiralCenterY}
          radius={spiralRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={1}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag spiral center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setSpiralCenterX(nextX);
            setSpiralCenterY(nextY);
            setSpiralRadius(radius);
          }}
        />
      );
    }

    if (warpType === 'pinwheel' || warpType === 'bloom' || warpType === 'wobble' || warpType === 'scanner' || warpType === 'braid' || warpType === 'chladni' || warpType === 'caustic' || warpType === 'droste' || warpType === 'helix' || warpType === 'vortex') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={pinwheelCenterX}
          centerY={pinwheelCenterY}
          radius={spiralRadius}
          radiusMetric="min"
          minRadius={0.1}
          maxRadius={1}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag warp center"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setPinwheelCenterX(nextX);
            setPinwheelCenterY(nextY);
            setSpiralRadius(radius);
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
        aria-label={processedImage ? undefined : 'Upload image for warp tool'}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onClick={() => !processedImage && mainFileInputRef.current?.click()}
        onKeyDown={(event) => {
          if (processedImage) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            mainFileInputRef.current?.click();
          }
        }}
        style={{
          cursor: processedImage ? undefined : 'pointer'
        }}
      >
        <input 
          ref={mainFileInputRef} 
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
            {warpCanvasOverlay}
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
                onClick={handleZoomIn}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent }}
                title="Zoom in"
              >
                <ZoomIn className="w-[20px] h-[20px]" />
              </button>
              <button
                onClick={handleZoomOut}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent }}
                title="Zoom out"
              >
                <ZoomOut className="w-[20px] h-[20px]" />
              </button>
              <button
                onClick={handleResetZoom}
                className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: COLORS.bg, border: '1px solid var(--surface-border-soft)', color: COLORS.accent }}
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
        <div className="px-[24px] pt-[22px] pb-[42px] space-y-[12px] overflow-y-auto flex-1 min-h-0">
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
                    if (tool === 'warp') return;
                    onSwitchTool?.(tool);
                  }}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'warp' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'transparent',
                    border: tool === 'warp' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid transparent',
                    color: tool === 'warp' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600,
                    fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'warp' ? 'default' : 'pointer'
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
            className="w-full px-[14px] py-[10px] rounded-squircle-md transition-all flex items-center justify-center gap-[8px] "
            style={{ 
              transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
              backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', 
              border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
              color: COLORS.accent, 
              fontFamily: FONT, 
              fontSize: '16px', 
              fontFeatureSettings: FONT_FEATURES 
            }}>
            <Upload className="w-[15px] h-[15px]" />
            {uploadedImage ? 'Change Image' : 'Upload Image'}
          </button>
          <div className="space-y-[6px]">
            <div className="flex items-center justify-between py-[6px]">
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Type
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' }}>
                  <span
                    title={getWarpEffectDescription(warpType)}
                    style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}
                  >
                    {activeWarpType?.label ?? warpType}
                  </span>
                </span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-[4px]">
              {warpTypes.map((t, index) => (
                <Tooltip key={t.id}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      ref={(element) => warpTypeKeyboardNav.setButtonRef(index, element)}
                      onClick={() => applyWarpType(t.id)}
                      onFocus={() => warpTypeKeyboardNav.onButtonFocus(index)}
                      onKeyDown={(event) => warpTypeKeyboardNav.onButtonKeyDown(event, index)}
                      data-effect-option="true"
                      aria-label={getWarpEffectDescription(t.id) ? `${t.label}: ${getWarpEffectDescription(t.id)}` : t.label}
                      aria-pressed={warpType === t.id}
                      className="px-[8px] py-[8px] rounded-squircle-sm transition-all text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                      style={{
                        transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                        backgroundColor: warpType === t.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                        border: warpType === t.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                        opacity: 0.95,
                        color: warpType === t.id ? COLORS.accent : COLORS.text,
                        fontFamily: FONT,
                        fontSize: '13px',
                        fontFeatureSettings: FONT_FEATURES,
                      }}
                    >
                      {t.label}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={6}>
                    <EffectTooltipCard
                      id={`warp-${t.id}`}
                      label={t.label}
                      description={getWarpEffectDescription(t.id) ?? 'Warp effect'}
                      imageSrc={uploadedImage}
                    />
                  </TooltipContent>
                </Tooltip>
              ))}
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
                key={warpType}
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

              {/* Page Fold */}
              {warpType === 'pageFold' && (
                <>
                  <CustomSlider label="angle" value={foldAngle} onValueChange={setFoldAngle} min={0} max={90} step={1} />
                  <CustomSlider label="position" value={foldPosition} onValueChange={setFoldPosition} min={0} max={1} step={0.01} />
                  <CustomSlider label="intensity" value={foldIntensity} onValueChange={setFoldIntensity} min={0} max={1} step={0.05} />
                  <CustomSlider label="shadows" value={foldShadows} onValueChange={setFoldShadows} min={0} max={1} step={0.01} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>direction</Label>
                    <div className="flex gap-[4px]">
                      {[{ id: 0, label: 'Horizontal' }, { id: 1, label: 'Vertical' }].map(m => (
                        <button key={m.id} onClick={() => setFoldDirection(m.id)}
                          className="flex-1 px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ 
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                            backgroundColor: foldDirection === m.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', 
                            border: foldDirection === m.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            opacity: 0.95,
                            color: foldDirection === m.id ? COLORS.accent : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES 
                          }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              
              {/* Wave */}
              {warpType === 'wave' && (
                <>
                  <CustomSlider label="amplitude" value={waveAmplitude} onValueChange={setWaveAmplitude} min={0} max={100} step={1} />
                  <CustomSlider label="frequency" value={waveFrequency} onValueChange={setWaveFrequency} min={0.01} max={0.2} step={0.01} />
                  <CustomSlider label="phase" value={wavePhase} onValueChange={setWavePhase} min={0} max={1} step={0.02} />
                  <CustomSlider label="speed" value={waveSpeed} onValueChange={setWaveSpeed} min={0} max={10} step={0.1} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="detail" value={waveDetail} onValueChange={setWaveDetail} min={0} max={1} step={0.01} />
                  <CustomSlider label="chop" value={waveChop} onValueChange={setWaveChop} min={0} max={1} step={0.01} />
                  <CustomSlider label="radial" value={waveRadial} onValueChange={setWaveRadial} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerX" value={waveCenterX} onValueChange={setWaveCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={waveCenterY} onValueChange={setWaveCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Shear */}
              {warpType === 'shear' && (
                <>
                  <CustomSlider label="amount" value={waveAmplitude} onValueChange={setWaveAmplitude} min={0} max={100} step={1} />
                  <CustomSlider label="frequency" value={waveFrequency} onValueChange={setWaveFrequency} min={0.01} max={0.2} step={0.01} />
                  <CustomSlider label="phase" value={wavePhase} onValueChange={setWavePhase} min={0} max={1} step={0.02} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                </>
              )}
              
              {/* Ripple */}
              {warpType === 'ripple' && (
                <>
                  <CustomSlider label="radius" value={rippleRadius} onValueChange={setRippleRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="strength" value={rippleStrength} onValueChange={setRippleStrength} min={0} max={200} step={1} />
                  <CustomSlider label="waves" value={rippleWaves} onValueChange={setRippleWaves} min={1} max={10} step={0.5} />
                  <CustomSlider label="phase" value={ripplePhase} onValueChange={setRipplePhase} min={0} max={1} step={0.02} />
                  <CustomSlider label="centerX" value={rippleCenterX} onValueChange={setRippleCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={rippleCenterY} onValueChange={setRippleCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Mesh Warp */}
              {warpType === 'cubify' && (
                <>
                  <CustomSlider label="strength" value={bulgeAmount} onValueChange={setBulgeAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="tension" value={bulgeRadius} onValueChange={setBulgeRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="density" value={tilesCount} onValueChange={setTilesCount} min={2} max={20} step={1} />
                  <CustomSlider label="drift" value={tilesOffset} onValueChange={setTilesOffset} min={0} max={0.5} step={0.05} />
                  <CustomSlider label="biasX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="biasY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Brick */}
              {warpType === 'brick' && (
                <>
                  <CustomSlider label="studDepth" value={bulgeAmount} onValueChange={setBulgeAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="studSize" value={bulgeRadius} onValueChange={setBulgeRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="blocks" value={tilesCount} onValueChange={setTilesCount} min={2} max={24} step={1} />
                  <CustomSlider label="groove" value={tilesOffset} onValueChange={setTilesOffset} min={0} max={0.5} step={0.05} />
                  <CustomSlider label="offsetX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="offsetY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Dent */}
              {warpType === 'dent' && (
                <>
                  <CustomSlider label="amount" value={bulgeAmount} onValueChange={setBulgeAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="radius" value={bulgeRadius} onValueChange={setBulgeRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="centerX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Twirl */}
              {warpType === 'twirl' && (
                <>
                  <CustomSlider label="angle" value={twirlAngle} onValueChange={setTwirlAngle} min={0} max={720} step={1} />
                  <CustomSlider label="radius" value={twirlRadius} onValueChange={setTwirlRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="centerX" value={twirlCenterX} onValueChange={setTwirlCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={twirlCenterY} onValueChange={setTwirlCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Spherize */}
              {warpType === 'spherize' && (
                <>
                  <CustomSlider label="amount" value={sphereAmount} onValueChange={setSphereAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="radius" value={sphereRadius} onValueChange={setSphereRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="centerX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Fisheye */}
              {warpType === 'fisheye' && (
                <>
                  <CustomSlider label="amount" value={fisheyeAmount} onValueChange={setFisheyeAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="radius" value={fisheyeRadius} onValueChange={setFisheyeRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="curve" value={fisheyeCurve} onValueChange={setFisheyeCurve} min={0} max={1} step={0.01} />
                  <CustomSlider label="zoom" value={fisheyeZoom} onValueChange={setFisheyeZoom} min={0.5} max={1.8} step={0.01} />
                  <CustomSlider label="aspect" value={fisheyeAspect} onValueChange={setFisheyeAspect} min={-0.7} max={0.7} step={0.01} />
                  <CustomSlider label="centerX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>mode</Label>
                    <div className="grid grid-cols-3 gap-[4px]">
                      {[
                        { id: 0, label: 'Lens' },
                        { id: 1, label: 'Bubble' },
                        { id: 2, label: 'Sphere' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setFisheyeMode(m.id)}
                          className="px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px]"
                          style={{
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                            backgroundColor: fisheyeMode === m.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                            border: fisheyeMode === m.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: fisheyeMode === m.id ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              
              {/* Prism */}
              {warpType === 'prism' && (
                <>
                  <CustomSlider label="amount" value={barrelAmount} onValueChange={setBarrelAmount} min={-0.5} max={0.5} step={0.05} />
                  <CustomSlider label="zoom" value={barrelZoom} onValueChange={setBarrelZoom} min={0.5} max={2} step={0.1} />
                  <CustomSlider label="facets" value={pinwheelArms} onValueChange={setPinwheelArms} min={3} max={18} step={1} />
                  <CustomSlider label="centerX" value={bulgeCenterX} onValueChange={setBulgeCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={bulgeCenterY} onValueChange={setBulgeCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Swirl */}
              {warpType === 'swirl' && (
                <>
                  <CustomSlider label="angle" value={swirlAngle} onValueChange={setSwirlAngle} min={0} max={720} step={1} />
                  <CustomSlider label="radius" value={swirlRadius} onValueChange={setSwirlRadius} min={0.1} max={0.8} step={0.05} />
                  <CustomSlider label="centerX" value={swirlCenterX} onValueChange={setSwirlCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={swirlCenterY} onValueChange={setSwirlCenterY} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Kaleidoscope */}
              {warpType === 'kaleidoscope' && (
                <>
                  <CustomSlider label="sides" value={kaleidSides} onValueChange={setKaleidSides} min={3} max={24} step={1} />
                  <CustomSlider label="angle" value={kaleidAngle} onValueChange={setKaleidAngle} min={0} max={360} step={1} />
                  <CustomSlider label="offset" value={kaleidOffset} onValueChange={setKaleidOffset} min={-180} max={180} step={1} />
                  <CustomSlider label="scale" value={kaleidScale} onValueChange={setKaleidScale} min={0.25} max={2.6} step={0.05} />
                  <CustomSlider label="rotation" value={kaleidRotation} onValueChange={setKaleidRotation} min={0} max={360} step={1} />
                  <CustomSlider label="pulse" value={kaleidPulse} onValueChange={setKaleidPulse} min={0} max={1} step={0.01} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>mode</Label>
                    <div className="grid grid-cols-4 gap-[4px]">
                      {['Mirror', 'Atlas', 'Grid', 'Tunnel'].map((label, i) => (
                        <button key={label} onClick={() => setKaleidMode(i)}
                          className="px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: kaleidMode === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                            border: kaleidMode === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: kaleidMode === i ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES
                          }}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <CustomSlider label="depth" value={kaleidDepth} onValueChange={setKaleidDepth} min={1} max={8} step={1} />
                  <CustomSlider label="facet" value={kaleidFacet} onValueChange={setKaleidFacet} min={0} max={1} step={0.01} />
                  <CustomSlider label="aperture" value={kaleidAperture} onValueChange={setKaleidAperture} min={0} max={1} step={0.01} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>style</Label>
                    <div className="grid grid-cols-4 gap-[4px]">
                      {['Classic', 'Facet', 'Spiral', 'Tunnel', 'Shard', 'Petal', 'Prism', 'Rosette'].map((label, i) => (
                        <button key={label} onClick={() => setKaleidStyle(i)}
                          className="px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: kaleidStyle === i ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                            border: kaleidStyle === i ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: kaleidStyle === i ? COLORS.accent : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES
                          }}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>mirror</Label>
                    <button onClick={() => setKaleidMirror(!kaleidMirror)}
                      className="w-full px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                      style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: kaleidMirror ? COLORS.accent : 'var(--panel-hover-strong-bg)', 
                        border: kaleidMirror ? 'none' : '1px solid var(--surface-border-strong)',
                        color: kaleidMirror ? COLORS.bg : COLORS.text, 
                        fontFamily: FONT, 
                        fontFeatureSettings: FONT_FEATURES 
                      }}>
                      {kaleidMirror ? 'On' : 'Off'}
                    </button>
                  </div>
                </>
              )}
              
              {/* Liquify */}
              {warpType === 'liquify' && (
                <>
                  <CustomSlider label="radius" value={liquifyRadius} onValueChange={setLiquifyRadius} min={20} max={360} step={2} />
                  <CustomSlider label="strength" value={liquifyStrength} onValueChange={setLiquifyStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="centerX" value={liquifyCenterX} onValueChange={setLiquifyCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={liquifyCenterY} onValueChange={setLiquifyCenterY} min={0} max={1} step={0.01} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>mode</Label>
                    <div className="flex gap-[4px]">
                      {[{ id: 0, label: 'Push' }, { id: 1, label: 'Pull' }, { id: 2, label: 'Twist' }].map(m => (
                        <button key={m.id} onClick={() => setLiquifyMode(m.id)}
                          className="flex-1 px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: liquifyMode === m.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', 
                            border: liquifyMode === m.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: liquifyMode === m.id ? COLORS.accent : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES 
                          }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              
              {/* Tiles */}
              {warpType === 'tiles' && (
                <>
                  <CustomSlider label="count" value={tilesCount} onValueChange={setTilesCount} min={2} max={20} step={1} />
                  <CustomSlider label="offset" value={tilesOffset} onValueChange={setTilesOffset} min={0} max={0.5} step={0.05} />
                </>
              )}
              
              {/* Lattice */}
              {warpType === 'lattice' && (
                <>
                  <CustomSlider label="count" value={tilesCount} onValueChange={setTilesCount} min={2} max={20} step={1} />
                  <CustomSlider label="offset" value={tilesOffset} onValueChange={setTilesOffset} min={0} max={0.5} step={0.05} />
                  <CustomSlider label="phase" value={wavePhase} onValueChange={setWavePhase} min={0} max={1} step={0.02} />
                </>
              )}
              
              {/* Turbulence */}
              {warpType === 'turbulence' && (
                <>
                  <CustomSlider label="amount" value={turbulenceAmount} onValueChange={setTurbulenceAmount} min={0} max={100} step={1} />
                  <CustomSlider label="scale" value={turbulenceScale} onValueChange={setTurbulenceScale} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="octaves" value={turbulenceOctaves} onValueChange={setTurbulenceOctaves} min={1} max={8} step={1} />
                  <CustomSlider label="speed" value={turbulenceSpeed} onValueChange={setTurbulenceSpeed} min={0} max={10} step={0.1} />
                </>
              )}
              
              {/* Jitter */}
              {warpType === 'jitter' && (
                <>
                  <CustomSlider label="amount" value={turbulenceAmount} onValueChange={setTurbulenceAmount} min={0} max={100} step={1} />
                  <CustomSlider label="scale" value={turbulenceScale} onValueChange={setTurbulenceScale} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="octaves" value={turbulenceOctaves} onValueChange={setTurbulenceOctaves} min={1} max={8} step={1} />
                  <CustomSlider label="speed" value={turbulenceSpeed} onValueChange={setTurbulenceSpeed} min={0} max={10} step={0.1} />
                </>
              )}
              
              {/* Displace - image-based displacement mapping */}
              {warpType === 'displace' && (
                <>
                  <input
                    ref={displaceMapInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleDisplaceMapFileInputChange}
                  />
                  <CustomSlider label="strength" value={displaceStrength} onValueChange={setDisplaceStrength} min={0} max={100} step={1} />
                  <CustomSlider label="blur" value={displaceBlur} onValueChange={setDisplaceBlur} min={0} max={10} step={1} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>source</Label>
                    <div className="grid grid-cols-2 gap-[4px]">
                      {([
                        { id: 'image', label: 'Image' },
                        { id: 'uploaded', label: 'Map' },
                      ] as const).map((option) => (
                        <button
                          key={option.id}
                          onClick={() => {
                            if (option.id === 'uploaded' && !displaceMapImageRef.current) {
                              displaceMapInputRef.current?.click();
                              return;
                            }
                            setDisplaceMapMode(option.id);
                          }}
                          className="px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px]"
                          style={{
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                            backgroundColor: displaceMapMode === option.id ? COLORS.accent : 'var(--panel-hover-strong-bg)',
                            border: displaceMapMode === option.id ? 'none' : '1px solid var(--surface-border-strong)',
                            color: displaceMapMode === option.id ? COLORS.bg : COLORS.text,
                            fontFamily: FONT,
                            fontFeatureSettings: FONT_FEATURES,
                          }}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-[6px]">
                    <button
                      type="button"
                      onClick={() => displaceMapInputRef.current?.click()}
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
                      {displaceMapName ? 'Replace Map' : 'Upload Map'}
                    </button>
                    {displaceMapName && (
                      <button
                        type="button"
                        onClick={clearDisplaceMapUpload}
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
                  {displaceMapName && (
                    <div
                      className="px-[8px] py-[7px] rounded-squircle-sm"
                      style={{
                        backgroundColor: displaceMapMode === 'uploaded' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.14)' : 'var(--panel-soft-bg)',
                        border: displaceMapMode === 'uploaded' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)' : '1px solid var(--surface-border-strong)',
                        color: displaceMapMode === 'uploaded' ? COLORS.accent : COLORS.textMuted,
                        fontFamily: FONT,
                        fontSize: '12px',
                        fontFeatureSettings: FONT_FEATURES,
                      }}
                    >
                      Map: {displaceMapName}
                    </div>
                  )}
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>channel</Label>
                    <div className="grid grid-cols-2 gap-[4px]">
                      {[{ id: 0, label: 'Luminance' }, { id: 1, label: 'Red' }, { id: 2, label: 'Green' }, { id: 3, label: 'Blue' }].map(m => (
                        <button key={m.id} onClick={() => setDisplaceChannel(m.id)}
                          className="px-[6px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: displaceChannel === m.id ? COLORS.accent : 'var(--panel-hover-strong-bg)', 
                            border: displaceChannel === m.id ? 'none' : '1px solid var(--surface-border-strong)',
                            color: displaceChannel === m.id ? COLORS.bg : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES 
                          }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>direction</Label>
                    <div className="flex gap-[4px]">
                      {[{ id: 0, label: 'Horizontal' }, { id: 1, label: 'Vertical' }, { id: 2, label: 'Gradient' }].map(m => (
                        <button key={m.id} onClick={() => setDisplaceDirection(m.id)}
                          className="flex-1 px-[6px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: displaceDirection === m.id ? COLORS.accent : 'var(--panel-hover-strong-bg)', 
                            border: displaceDirection === m.id ? 'none' : '1px solid var(--surface-border-strong)',
                            color: displaceDirection === m.id ? COLORS.bg : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES 
                          }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>invert</Label>
                    <button onClick={() => setDisplaceInvert(!displaceInvert)}
                      className="w-full px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                      style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: displaceInvert ? COLORS.accent : 'var(--panel-hover-strong-bg)', 
                        border: displaceInvert ? 'none' : '1px solid var(--surface-border-strong)',
                        color: displaceInvert ? COLORS.bg : COLORS.text, 
                        fontFamily: FONT, 
                        fontFeatureSettings: FONT_FEATURES 
                      }}>
                      {displaceInvert ? 'On' : 'Off'}
                    </button>
                  </div>
                </>
              )}
              
              {/* Voronoi */}
              {warpType === 'voronoi' && (
                <>
                  <CustomSlider label="cells" value={voronoiCells} onValueChange={setVoronoiCells} min={5} max={50} step={1} />
                  <CustomSlider label="distortion" value={voronoiDistortion} onValueChange={setVoronoiDistortion} min={0} max={1} step={0.05} />
                  <CustomSlider label="seed" value={voronoiSeed} onValueChange={setVoronoiSeed} min={0} max={100} step={1} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>mode</Label>
                    <div className="flex gap-[4px]">
                      {[{ id: 0, label: 'Euclidean' }, { id: 1, label: 'Manhattan' }, { id: 2, label: 'Chebyshev' }].map(m => (
                        <button key={m.id} onClick={() => setVoronoiMode(m.id)}
                          className="flex-1 px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px] "
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: voronoiMode === m.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', 
                            border: voronoiMode === m.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: voronoiMode === m.id ? COLORS.accent : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES 
                          }}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              
              {/* Crystallize */}
              {warpType === 'crystallize' && (
                <>
                  <CustomSlider label="size" value={crystalSize} onValueChange={setCrystalSize} min={10} max={100} step={5} />
                  <CustomSlider label="amount" value={crystalAmount} onValueChange={setCrystalAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="seed" value={crystalSeed} onValueChange={setCrystalSeed} min={0} max={100} step={1} />
                </>
              )}
              
              {/* Fragment */}
              {warpType === 'fragment' && (
                <>
                  <CustomSlider label="count" value={fragmentCount} onValueChange={setFragmentCount} min={5} max={30} step={1} />
                  <CustomSlider label="size" value={fragmentSize} onValueChange={setFragmentSize} min={0} max={1} step={0.05} />
                  <CustomSlider label="rotation" value={fragmentRotation} onValueChange={setFragmentRotation} min={0} max={360} step={1} />
                  <CustomSlider label="offset" value={fragmentOffset} onValueChange={setFragmentOffset} min={0} max={1} step={0.05} />
                </>
              )}
              
              {/* Shard */}
              {warpType === 'shard' && (
                <>
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="facets" value={spiralTurns} onValueChange={setSpiralTurns} min={1} max={14} step={0.5} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={spiralCenterX} onValueChange={setSpiralCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={spiralCenterY} onValueChange={setSpiralCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Eddy */}
              {warpType === 'eddy' && (
                <>
                  <CustomSlider label="eddies" value={pinwheelArms} onValueChange={setPinwheelArms} min={3} max={16} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Spline */}
              {warpType === 'spline' && (
                <>
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="strands" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={20} step={1} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                </>
              )}

              {/* Fracture */}
              {warpType === 'fracture' && (
                <>
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="cracks" value={spiralTurns} onValueChange={setSpiralTurns} min={1} max={14} step={0.5} />
                  <CustomSlider label="grain" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={spiralCenterX} onValueChange={setSpiralCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={spiralCenterY} onValueChange={setSpiralCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Zipper */}
              {warpType === 'zipper' && (
                <>
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Loom */}
              {warpType === 'loom' && (
                <>
                  <CustomSlider label="strands" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={20} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                </>
              )}

              {/* Slit */}
              {warpType === 'slit' && (
                <>
                  <CustomSlider label="strips" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={20} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Runnel */}
              {warpType === 'runnel' && (
                <>
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                </>
              )}

              {/* Depth */}
              {warpType === 'depth' && (
                <>
                  <CustomSlider label="layers" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={spiralCenterX} onValueChange={setSpiralCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={spiralCenterY} onValueChange={setSpiralCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Magnet */}
              {warpType === 'magnet' && (
                <>
                  <CustomSlider label="poles" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={12} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Terrace */}
              {warpType === 'terrace' && (
                <>
                  <CustomSlider label="levels" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                </>
              )}

              {/* Inversion */}
              {warpType === 'polar' && (
                <>
                  <CustomSlider label="sectors" value={pinwheelArms} onValueChange={setPinwheelArms} min={3} max={20} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="inversion" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Scanner */}
              {warpType === 'scanner' && (
                <>
                  <CustomSlider label="lines" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={30} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Fan */}
              {warpType === 'fan' && (
                <>
                  <CustomSlider label="blades" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Origami */}
              {warpType === 'origami' && (
                <>
                  <CustomSlider label="folds" value={pinwheelArms} onValueChange={setPinwheelArms} min={3} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Monodromy */}
              {warpType === 'singularity' && (
                <>
                  <CustomSlider label="branches" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={12} step={1} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="bend" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Droste */}
              {warpType === 'droste' && (
                <>
                  <CustomSlider label="turns" value={spiralTurns} onValueChange={setSpiralTurns} min={1} max={14} step={0.5} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Parallax */}
              {warpType === 'parallax' && (
                <>
                  <CustomSlider label="layers" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={spiralCenterX} onValueChange={setSpiralCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={spiralCenterY} onValueChange={setSpiralCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Caustic */}
              {warpType === 'caustic' && (
                <>
                  <CustomSlider label="cells" value={pinwheelArms} onValueChange={setPinwheelArms} min={3} max={16} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                </>
              )}

              {/* Braid */}
              {warpType === 'braid' && (
                <>
                  <CustomSlider label="strands" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Helicoid */}
              {warpType === 'helicoid' && (
                <>
                  <CustomSlider label="blades" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Saddle */}
              {warpType === 'saddle' && (
                <>
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="direction" value={waveDirection} onValueChange={setWaveDirection} min={0} max={360} step={1} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
                </>
              )}

              {/* Chladni */}
              {warpType === 'chladni' && (
                <>
                  <CustomSlider label="modes" value={pinwheelArms} onValueChange={setPinwheelArms} min={2} max={24} step={1} />
                  <CustomSlider label="amount" value={morphAmount} onValueChange={setMorphAmount} min={0} max={1} step={0.05} />
                  <CustomSlider label="strength" value={pinwheelStrength} onValueChange={setPinwheelStrength} min={0} max={1} step={0.05} />
                  <CustomSlider label="frequency" value={morphFrequency} onValueChange={setMorphFrequency} min={0.01} max={0.5} step={0.01} />
                  <CustomSlider label="radius" value={spiralRadius} onValueChange={setSpiralRadius} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="phase" value={morphPhase} onValueChange={setMorphPhase} min={0} max={360} step={1} />
                  <CustomSlider label="centerX" value={pinwheelCenterX} onValueChange={setPinwheelCenterX} min={0} max={1} step={0.01} />
                  <CustomSlider label="centerY" value={pinwheelCenterY} onValueChange={setPinwheelCenterY} min={0} max={1} step={0.01} />
                  <CustomSlider label="rotation" value={pinwheelRotation} onValueChange={setPinwheelRotation} min={0} max={360} step={1} />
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
                      style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.2)', 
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
                      style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: 'var(--panel-hover-strong-bg)', 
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
                    style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)', 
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
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: 'var(--panel-hover-strong-bg)', 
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
                          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: 'var(--panel-hover-strong-bg)', 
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
            ...(uploadedImage ? {} : { display: 'none' }),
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

      {!panelOpen && (
        <motion.button type="button" aria-label="Show settings panel" title="Show settings panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg transition-all z-20"
          style={{ 
            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
            backgroundColor: COLORS.bg 
          }}>
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
