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
import { BLUR_EFFECTS, getBlurEffectDescription, type BlurEffect } from '../lib/effect-catalog';
import { getAdaptivePreviewSize, getInteractiveCanvasDpr, getProgressivePreviewSize, getRenderProfile } from '../lib/render-profile';
import { EffectTooltipCard } from './ui/EffectTooltipCard';
import { FrameCropOverlay } from './ui/FrameCropOverlay';
import { CanvasControlOverlay } from './ui/CanvasControlOverlay';
import { CanvasGuideControls } from './ui/CanvasGuideControls';
import { CanvasGuideOverlay } from './ui/CanvasGuideOverlay';
import { RasterExamplesTray } from './ui/RasterExamplesTray';
import { DEFAULT_FRAME_CROP_SETTINGS, drawFrameCropToCanvas, normalizeFrameCropSettings, type FrameCropSettings } from '../lib/frame-crop';
import { clampSeedToFourDigits, normalizeBlurPresetType } from '../lib/preset-normalization';
import { useEffectGridKeyboardNavigation } from '../lib/effect-grid-keyboard';
import { buildSharedPresetUrl, downloadPresetPayload } from '../lib/preset-share';
import { useRasterHistory } from '../lib/use-raster-history';
import { RasterTaskStatus, type RasterTaskStatus as RasterTaskStatusState } from './ui/RasterTaskStatus';
import { RasterResolutionNotice } from './ui/RasterResolutionNotice';
import { canvasToUrlWithFallback, clearManagedObjectUrl, replaceManagedObjectUrl, revokeObjectUrl } from '../lib/object-url';
import { budgetCount, getEffectBudget } from '../lib/effect-budget';

interface BlurToolProps {
  onClose?: () => void;
  onSwitchTool?: (tool: 'blur' | 'color' | 'warp') => void;
  onTogglePreviewOnly?: () => void;
  initialBlurType?: BlurType;
  onInitialEffectApplied?: () => void;
  initialSharedPresetData?: Record<string, unknown> | null;
  onInitialSharedPresetApplied?: () => void;
  initialSessionRestoreData?: Record<string, unknown> | null;
  onInitialSessionRestoreApplied?: () => void;
  onSessionSnapshotChange?: (snapshot: Record<string, unknown>) => void;
}

type BlurType = BlurEffect;

// Keep preview rendering on CPU to match export and avoid GPU/CPU visual drift.
const GPU_PREVIEW_ELIGIBLE = new Set<BlurType>();

const HEAVY_BLUR_PREVIEW_TYPES = new Set<BlurType>([
  'dof',
  'lens',
  'hexBokeh',
  'iris',
  'shape',
  'channel',
  'tensor',
  'diffusion',
  'kuwahara',
  'median',
  'perona',
  'haar',
  'field',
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

export function BlurTool({
  onClose,
  onSwitchTool,
  onTogglePreviewOnly,
  initialBlurType,
  onInitialEffectApplied,
  initialSharedPresetData,
  onInitialSharedPresetApplied,
  initialSessionRestoreData,
  onInitialSessionRestoreApplied,
  onSessionSnapshotChange,
}: BlurToolProps) {
  const [blurType, setBlurType] = useState<BlurType>(initialBlurType ?? 'dof');
  const [intensity, setIntensity] = useState(10);
  const [quality, setQuality] = useState(28);
  const [centerX, setCenterX] = useState(0.5);
  const [centerY, setCenterY] = useState(0.5);
  const [focusBrightness, setFocusBrightness] = useState(0.55);
  const [highlightBoost, setHighlightBoost] = useState(1.8);
  // DOF parameters (cinematic defaults)
  const [dofFocus, setDofFocus] = useState(0.5);
  const [dofAperture, setDofAperture] = useState(0.42);
  const [dofRange, setDofRange] = useState(0.18);
  const [dofFocalLength, setDofFocalLength] = useState(85);
  const [dofVignette, setDofVignette] = useState(0.38);
  const [dofDither, setDofDither] = useState(0.45);
  const [dofUsePoint, setDofUsePoint] = useState(true);
  const [dofFocusRadius, setDofFocusRadius] = useState(0.18);
  const [dofBokeh, setDofBokeh] = useState(0.75);
  const [dofTransition, setDofTransition] = useState(0.4);
  const [dofFringe, setDofFringe] = useState(0.25);
  const [dofCatEye, setDofCatEye] = useState(0.28);
  const [dofEdgeProtect, setDofEdgeProtect] = useState(0.62);
  const [dofDepthSmooth, setDofDepthSmooth] = useState(0.38);
  const [dofHighlightThreshold, setDofHighlightThreshold] = useState(0.56);
  const [angle, setAngle] = useState(0);
  const [focusPosition, setFocusPosition] = useState(0.5);
  const [focusWidth, setFocusWidth] = useState(0.18);
  const [tiltAngle, setTiltAngle] = useState(0);
  const [tiltSoftness, setTiltSoftness] = useState(0.22);
  const [chromaticOffset, setChromaticOffset] = useState(8);
  const [spinAmount, setSpinAmount] = useState(0.14);
  const [spinFalloff, setSpinFalloff] = useState(1.2);
  const [radialFalloff, setRadialFalloff] = useState(1.2);
  const [godraysExposure, setGodraysExposure] = useState(0.38);
  const [godraysDecay, setGodraysDecay] = useState(0.965);
  const [prismDispersion, setPrismDispersion] = useState(1.15);
  const [threshold, setThreshold] = useState(18);
  const [irisRadius, setIrisRadius] = useState(0.35);
  const [bloomIntensity, setBloomIntensity] = useState(1.9);
  const [bloomThreshold, setBloomThreshold] = useState(0.52);
  const [echoCount, setEchoCount] = useState(6);
  const [echoDecay, setEchoDecay] = useState(0.78);
  const [frostDistort, setFrostDistort] = useState(10);
  const [kuwaharaSize, setKuwaharaSize] = useState(5);
  const [defocusRing, setDefocusRing] = useState(0.38);
  const [defocusFeather, setDefocusFeather] = useState(0.32);
  const [ortonBlend, setOrtonBlend] = useState(0.58);
  const [ortonContrast, setOrtonContrast] = useState(0.34);
  const [ortonWarmth, setOrtonWarmth] = useState(0.18);
  // Lens blur (cinematic bokeh)
  const [lensHighlights, setLensHighlights] = useState(0.65);
  const [lensAngle, setLensAngle] = useState(0);
  const [lensAnamorphic, setLensAnamorphic] = useState(0.15);
  const [lensBlades, setLensBlades] = useState(8);
  const [lensCurvature, setLensCurvature] = useState(0.1);
  const [lensGamma, setLensGamma] = useState(1.05);
  const [lensFeather, setLensFeather] = useState(0.18);
  // Gaussian
  const [gaussianSigma, setGaussianSigma] = useState(1.8);
  const [gaussianQuality, setGaussianQuality] = useState(4);
  // Field blur
  const [fieldPoints, setFieldPoints] = useState(5);
  const [fieldPattern, setFieldPattern] = useState(0);
  // Glint
  const [glintStreaks, setGlintStreaks] = useState(9);
  const [glintThreshold, setGlintThreshold] = useState(0.56);
  const [glintLength, setGlintLength] = useState(0.74);
  const [glintIntensity, setGlintIntensity] = useState(0.95);
  const [glintChroma, setGlintChroma] = useState(0.3);
  const [glintAngle, setGlintAngle] = useState(0);
  const [glintSharpness, setGlintSharpness] = useState(0.56);
  // Flare
  const [flareThreshold, setFlareThreshold] = useState(0.58);
  const [flareStretch, setFlareStretch] = useState(0.85);
  const [flareGhosts, setFlareGhosts] = useState(4);
  const [flareIntensity, setFlareIntensity] = useState(0.72);
  const [flareChroma, setFlareChroma] = useState(0.24);
  // Shape blur
  const [shapeType, setShapeType] = useState(0); // 0=star, 1=heart, 2=cross
  // Channel blur
  const [channelR, setChannelR] = useState(10);
  const [channelG, setChannelG] = useState(5);
  const [channelB, setChannelB] = useState(14);
  // Halation (film highlight bleed)
  const [halationThreshold, setHalationThreshold] = useState(0.65);
  const [halationRadius, setHalationRadius] = useState(36);
  const [halationColor, setHalationColor] = useState(18);
  const [halationIntensity, setHalationIntensity] = useState(0.58);
  const [halationSaturation, setHalationSaturation] = useState(0.7);
  // Perona-Malik anisotropic diffusion
  const [peronaKappa, setPeronaKappa] = useState(24);
  const [peronaIterations, setPeronaIterations] = useState(10);
  const [peronaStep, setPeronaStep] = useState(0.16);
  const [peronaBlend, setPeronaBlend] = useState(0.82);
  // Haar wavelet smoothing
  const [haarLevels, setHaarLevels] = useState(3);
  const [haarDetail, setHaarDetail] = useState(0.28);
  const [haarSoft, setHaarSoft] = useState(0.36);
  const [haarHalo, setHaarHalo] = useState(0.18);
  const [haarBlend, setHaarBlend] = useState(0.78);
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
  const [effectSeed, setEffectSeed] = useState(1337);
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

  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [taskStatus, setTaskStatus] = useState<RasterTaskStatusState | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [isChanging, setIsChanging] = useState(false);
  const [exportFormat, setExportFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [imageDisplaySize, setImageDisplaySize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadHovered, setIsUploadHovered] = useState(false);
  const [rejectShake, setRejectShake] = useState(0);
  const [presets, setPresets] = useStoredPresets<{ id: string; name: string; data: Record<string, unknown> }>('blurPresets');
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(true);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const demoImageLoadedRef = useRef(false);
  const appliedSharedPresetSignatureRef = useRef<string | null>(null);
  const appliedSessionRestoreSignatureRef = useRef<string | null>(null);
  const sessionSnapshotRef = useRef<Record<string, unknown> | null>(null);
  const lastReportedSessionSnapshotRef = useRef<string | null>(null);
  const lastAppliedInitialBlurTypeRef = useRef<BlurType | null>(null);
  
  // Apply initial effect from command palette and notify parent
  useEffect(() => {
    if (initialBlurType == null) return;
    if (lastAppliedInitialBlurTypeRef.current === initialBlurType) return;
    lastAppliedInitialBlurTypeRef.current = initialBlurType;
    setBlurType(initialBlurType);
    onInitialEffectApplied?.();
  }, [initialBlurType, onInitialEffectApplied]);

  const buildBlurPresetData = () => ({
      blurType,
      intensity,
      quality,
      centerX,
      centerY,
      focusBrightness,
      highlightBoost,
      dofFocus,
      dofAperture,
      dofRange,
      dofFocalLength,
      dofVignette,
      dofDither,
      dofUsePoint,
      dofFocusRadius,
      dofBokeh,
      dofTransition,
      dofFringe,
      dofCatEye,
      dofEdgeProtect,
      dofDepthSmooth,
      dofHighlightThreshold,
      angle,
      focusPosition,
      focusWidth,
      tiltAngle,
      tiltSoftness,
      chromaticOffset,
      spinAmount,
      spinFalloff,
      radialFalloff,
      godraysExposure,
      godraysDecay,
      prismDispersion,
      threshold,
      irisRadius,
      bloomIntensity,
      bloomThreshold,
      echoCount,
      echoDecay,
      frostDistort,
      kuwaharaSize,
      defocusRing,
      defocusFeather,
      ortonBlend,
      ortonContrast,
      ortonWarmth,
      lensHighlights,
      lensAngle,
      lensAnamorphic,
      lensBlades,
      lensCurvature,
      lensGamma,
      lensFeather,
      gaussianSigma,
      gaussianQuality,
      fieldPoints,
      fieldPattern,
      glintStreaks,
      glintThreshold,
      glintLength,
      glintIntensity,
      glintChroma,
      glintAngle,
      glintSharpness,
      flareThreshold,
      flareStretch,
      flareGhosts,
      flareIntensity,
      flareChroma,
      shapeType,
      channelR,
      channelG,
      channelB,
      halationThreshold,
      halationRadius,
      halationColor,
      halationIntensity,
      halationSaturation,
      peronaKappa,
      peronaIterations,
      peronaStep,
      peronaBlend,
      haarLevels,
      haarDetail,
      haarSoft,
      haarHalo,
      haarBlend,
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
      frameCrop: { x: frameCropX, y: frameCropY, width: frameCropWidth, height: frameCropHeight },
      frameCropX,
      frameCropY,
      frameCropWidth,
      frameCropHeight,
  });

  const sessionSnapshot = buildBlurPresetData();
  const sessionSnapshotSignature = JSON.stringify(sessionSnapshot);
  sessionSnapshotRef.current = sessionSnapshot;

  // Save preset
  const savePreset = () => {
    if (!presetName.trim()) return;

    const newPreset = {
      id: Date.now().toString(),
      name: presetName.trim(),
      data: buildBlurPresetData(),
    };
    
    const updated = [...presets, newPreset];
    setPresets(updated);
    setPresetName('');
    setShowPresetInput(false);
  };

  const downloadCurrentPreset = () => {
    const payload = {
      v: 1 as const,
      tool: 'blur' as const,
      name: presetName.trim() || `${blurType} preset`,
      data: buildBlurPresetData(),
    };
    downloadPresetPayload(payload);
    toast.success('Preset downloaded', {
      description: 'Saved as JSON file.',
    });
  };

  const shareCurrentPresetLink = async () => {
    const payload = {
      v: 1 as const,
      tool: 'blur' as const,
      name: presetName.trim() || `${blurType} preset`,
      data: buildBlurPresetData(),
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
    setBlurType(normalizeBlurPresetType(d.blurType));
    setIntensity(d.intensity ?? 8);
    setQuality(d.quality ?? 24);
    setCenterX(d.centerX ?? 0.5);
    setCenterY(d.centerY ?? 0.5);
    setFocusBrightness(d.focusBrightness ?? 0.5);
    setHighlightBoost(d.highlightBoost ?? 1.5);
    setDofFocus(d.dofFocus ?? 0.5);
    setDofAperture(d.dofAperture ?? 0.3);
    setDofRange(d.dofRange ?? 0.15);
    setDofFocalLength(d.dofFocalLength ?? 50.0);
    setDofVignette(d.dofVignette ?? 0.3);
    setDofDither(d.dofDither ?? 0.5);
    setDofUsePoint(d.dofUsePoint ?? true);
    setDofFocusRadius(d.dofFocusRadius ?? 0.2);
    setDofBokeh(d.dofBokeh ?? 0.6);
    setDofTransition(d.dofTransition ?? 0.3);
    setDofFringe(d.dofFringe ?? 0.2);
    setDofCatEye(d.dofCatEye ?? 0.28);
    setDofEdgeProtect(d.dofEdgeProtect ?? 0.62);
    setDofDepthSmooth(d.dofDepthSmooth ?? 0.38);
    setDofHighlightThreshold(d.dofHighlightThreshold ?? 0.56);
    setAngle(d.angle ?? 0);
    setFocusPosition(d.focusPosition ?? 0.5);
    setFocusWidth(d.focusWidth ?? 0.2);
    setTiltAngle(d.tiltAngle ?? 0);
    setTiltSoftness(d.tiltSoftness ?? 0.22);
    setChromaticOffset(d.chromaticOffset ?? 5);
    setSpinAmount(d.spinAmount ?? 0.1);
    setSpinFalloff(d.spinFalloff ?? 1.2);
    setRadialFalloff(d.radialFalloff ?? 1.2);
    setGodraysExposure(d.godraysExposure ?? 0.38);
    setGodraysDecay(d.godraysDecay ?? 0.965);
    setPrismDispersion(d.prismDispersion ?? 1.15);
    setThreshold(d.threshold ?? 15);
    setIrisRadius(d.irisRadius ?? 0.3);
    setBloomIntensity(d.bloomIntensity ?? 1.5);
    setBloomThreshold(d.bloomThreshold ?? 0.6);
    setEchoCount(d.echoCount ?? 5);
    setEchoDecay(d.echoDecay ?? 0.78);
    setFrostDistort(d.frostDistort ?? 8);
    setKuwaharaSize(d.kuwaharaSize ?? 4);
    setDefocusRing(d.defocusRing ?? 0.38);
    setDefocusFeather(d.defocusFeather ?? 0.32);
    setOrtonBlend(d.ortonBlend ?? 0.58);
    setOrtonContrast(d.ortonContrast ?? 0.34);
    setOrtonWarmth(d.ortonWarmth ?? 0.18);
    setLensHighlights(d.lensHighlights ?? 0.5);
    setLensAngle(d.lensAngle ?? 0);
    setLensAnamorphic(d.lensAnamorphic ?? 0);
    setLensBlades(d.lensBlades ?? 6);
    setLensCurvature(d.lensCurvature ?? 0);
    setLensGamma(d.lensGamma ?? 1.0);
    setLensFeather(d.lensFeather ?? 0.2);
    setGaussianSigma(d.gaussianSigma ?? 1.5);
    setGaussianQuality(d.gaussianQuality ?? 3);
    setFieldPoints(d.fieldPoints ?? 4);
    setFieldPattern(d.fieldPattern ?? 0);
    setGlintStreaks(d.glintStreaks ?? 9);
    setGlintThreshold(d.glintThreshold ?? 0.56);
    setGlintLength(d.glintLength ?? 0.74);
    setGlintIntensity(d.glintIntensity ?? 0.95);
    setGlintChroma(d.glintChroma ?? 0.3);
    setGlintAngle(d.glintAngle ?? 0);
    setGlintSharpness(d.glintSharpness ?? 0.56);
    setFlareThreshold(d.flareThreshold ?? 0.58);
    setFlareStretch(d.flareStretch ?? 0.85);
    setFlareGhosts(d.flareGhosts ?? 4);
    setFlareIntensity(d.flareIntensity ?? 0.72);
    setFlareChroma(d.flareChroma ?? 0.24);
    setShapeType(d.shapeType ?? 0);
    setChannelR(d.channelR ?? 8);
    setChannelG(d.channelG ?? 4);
    setChannelB(d.channelB ?? 12);
    setHalationThreshold(d.halationThreshold ?? 0.7);
    setHalationRadius(d.halationRadius ?? 30);
    setHalationColor(d.halationColor ?? 15);
    setHalationIntensity(d.halationIntensity ?? 0.5);
    setHalationSaturation(d.halationSaturation ?? 0.6);
    setPeronaKappa(d.peronaKappa ?? d.nebulaThreshold ?? d.spectralThreshold ?? 24);
    setPeronaIterations(d.peronaIterations ?? d.nebulaRadius ?? d.spectralRadius ?? 10);
    setPeronaStep(d.peronaStep ?? d.nebulaSwirl ?? d.spectralDispersion ?? 0.16);
    setPeronaBlend(d.peronaBlend ?? d.nebulaIntensity ?? d.spectralBoost ?? 0.82);
    setHaarLevels(d.haarLevels ?? d.cometSamples ?? d.smearSamples ?? 3);
    setHaarDetail(d.haarDetail ?? d.cometTrail ?? d.smearDistance ?? 0.28);
    setHaarSoft(d.haarSoft ?? d.cometTurbulence ?? d.smearJitter ?? 0.36);
    setHaarHalo(d.haarHalo ?? d.cometChroma ?? d.smearChroma ?? 0.18);
    setHaarBlend(d.haarBlend ?? d.cometBlend ?? d.smearBlend ?? 0.78);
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
    snapshot: buildBlurPresetData(),
    applySnapshot: (snapshot) => loadPreset({
      id: 'history',
      name: 'History',
      data: snapshot,
    }),
    enabled: Boolean(uploadedImage && imageReady),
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
      description: 'Recovered your last blur setup.',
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
  const mainFileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalImageRef = useRef<HTMLImageElement | null>(null);
  const processingRef = useRef(false);
  const queuedProcessRef = useRef<boolean | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const compareFrameRef = useRef<HTMLDivElement>(null);
  const canvasSizeRef = useRef<{ width: number; height: number } | null>(null);
  const previewRequestIdRef = useRef(0);
  const previewRefineTimerRef = useRef<number | null>(null);
  const taskStatusTimeoutRef = useRef<number | null>(null);
  const gpuTempARef = useRef<HTMLCanvasElement | null>(null);
  const gpuTempBRef = useRef<HTMLCanvasElement | null>(null);
  const renderProfileRef = useRef(getRenderProfile());
  const gpuFailureCountRef = useRef(0);
  const gpuRetryAfterRef = useRef(0);
  const uploadedImageUrlRef = useRef<string | null>(null);
  const processedImageUrlRef = useRef<string | null>(null);
  const basePreviewImageUrlRef = useRef<string | null>(null);
  const [, setPreviewBackend] = useState<'gpu' | 'cpu'>('cpu');

  useEffect(() => () => {
    if (previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    clearManagedObjectUrl(uploadedImageUrlRef);
    clearManagedObjectUrl(processedImageUrlRef);
    clearManagedObjectUrl(basePreviewImageUrlRef);
  }, []);

  const clearTaskStatusTimeout = useCallback(() => {
    if (taskStatusTimeoutRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(taskStatusTimeoutRef.current);
      taskStatusTimeoutRef.current = null;
    }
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

  const updateTaskStatus = useCallback((next: RasterTaskStatusState | null, clearAfterMs = 0) => {
    clearTaskStatusTimeout();
    setTaskStatus(next);
    if (next && clearAfterMs > 0 && typeof window !== 'undefined') {
      taskStatusTimeoutRef.current = window.setTimeout(() => {
        setTaskStatus(null);
        taskStatusTimeoutRef.current = null;
      }, clearAfterMs);
    }
  }, [clearTaskStatusTimeout]);

  useEffect(() => () => {
    clearTaskStatusTimeout();
  }, [clearTaskStatusTimeout]);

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
    scaledIntensity: number,
    sampleCount: number,
  ): boolean => {
    // Keep export deterministic/high fidelity on CPU.
    // GPU path is preview-only and limited to effects with stable visual parity.
    if (!GPU_PREVIEW_ELIGIBLE.has(blurType)) return false;

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const baseBlurPx = clamp(scaledIntensity * 0.75, 0, 42);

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

    switch (blurType) {
      case 'gaussian': {
        ctx.filter = `blur(${baseBlurPx}px)`;
        ctx.drawImage(img, 0, 0, w, h);
        ctx.filter = 'none';
        break;
      }
      case 'box': {
        // 2-pass box-like approximation using lower sigma blur.
        tctxA.filter = `blur(${clamp(baseBlurPx * 0.72, 0, 32)}px)`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';
        tctxB.filter = `blur(${clamp(baseBlurPx * 0.54, 0, 24)}px)`;
        tctxB.drawImage(tempA, 0, 0, w, h);
        tctxB.filter = 'none';
        ctx.drawImage(tempB, 0, 0, w, h);
        break;
      }
      case 'kawase':
      case 'dualKawase': {
        const passes = blurType === 'dualKawase'
          ? clamp(Math.round(quality / 6), 2, 6)
          : clamp(Math.round(quality / 8), 1, 5);
        let src = tempA;
        let dst = tempB;
        let sctx = tctxA;
        let dctx = tctxB;
        sctx.drawImage(img, 0, 0, w, h);
        for (let p = 0; p < passes; p++) {
          dctx.clearRect(0, 0, w, h);
          const px = blurType === 'dualKawase'
            ? clamp(1.2 + p * 1.1 + baseBlurPx * 0.12, 0.5, 24)
            : clamp(0.8 + p * 0.9 + baseBlurPx * 0.08, 0.5, 20);
          dctx.filter = `blur(${px}px)`;
          dctx.drawImage(src, 0, 0, w, h);
          dctx.filter = 'none';
          [src, dst] = [dst, src];
          [sctx, dctx] = [dctx, sctx];
        }
        ctx.drawImage(src, 0, 0, w, h);
        break;
      }
      case 'motion': {
        const samples = clamp(Math.round(sampleCount * 0.6), 8, 28);
        const rad = angle * Math.PI / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);
        const span = clamp(baseBlurPx * 1.6, 2, 56);
        let total = 0;
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          const center = t - 0.5;
          const weight = 1 - Math.abs(center) * 0.88;
          total += weight;
        }
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          const center = t - 0.5;
          const weight = (1 - Math.abs(center) * 0.88) / Math.max(1e-4, total);
          const ox = dx * center * span;
          const oy = dy * center * span;
          ctx.globalAlpha = weight * (0.9 + echoDecay * 0.2);
          ctx.setTransform(1, 0, 0, 1, ox, oy);
          ctx.drawImage(img, 0, 0, w, h);
        }
        break;
      }
      case 'zoom':
      case 'radial': {
        const samples = clamp(Math.round(sampleCount * 0.58), 10, 30);
        const cxPix = centerX * w;
        const cyPix = centerY * h;
        const zoomGain = blurType === 'zoom' ? 0.03 : 0.018;
        const span = clamp(baseBlurPx * zoomGain, 0.002, 0.08);
        let total = 0;
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          total += 1 - Math.abs(t - 0.5) * 0.8;
        }
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          const center = t - 0.5;
          const scale = 1 + center * span;
          const weight = (1 - Math.abs(center) * 0.8) / Math.max(1e-4, total);
          ctx.globalAlpha = weight;
          ctx.setTransform(scale, 0, 0, scale, cxPix * (1 - scale), cyPix * (1 - scale));
          ctx.drawImage(img, 0, 0, w, h);
        }
        break;
      }
      case 'spin': {
        const samples = clamp(Math.round(sampleCount * 0.5), 10, 30);
        const cxPix = centerX * w;
        const cyPix = centerY * h;
        const intensityGain = clamp(0.22 + baseBlurPx * 0.104, 0.12, 2.8);
        const maxRot = clamp(spinAmount * 0.7 * intensityGain, 0.003, 0.85);
        let total = 0;
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          total += 1 - Math.abs(t - 0.5) * 0.76;
        }
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          const center = t - 0.5;
          const a = center * maxRot * spinFalloff;
          const weight = (1 - Math.abs(center) * 0.76) / Math.max(1e-4, total);
          ctx.globalAlpha = weight;
          ctx.setTransform(1, 0, 0, 1, cxPix, cyPix);
          ctx.rotate(a);
          ctx.drawImage(img, -cxPix, -cyPix, w, h);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        break;
      }
      case 'chromatic':
      case 'prism': {
        const dir = blurType === 'prism' ? prismDispersion : 1;
        const intensityGain = clamp(0.22 + baseBlurPx * 0.104, 0.08, 2.6);
        const off = clamp(chromaticOffset * intensityGain * dir, 0, 32);
        const fringeAlpha = clamp(0.14 + intensityGain * 0.22, 0.08, 0.52);
        const rad = angle * Math.PI / 180;
        const ox = Math.cos(rad) * off;
        const oy = Math.sin(rad) * off;
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = fringeAlpha;
        ctx.filter = 'saturate(145%)';
        ctx.drawImage(img, ox, oy, w, h);
        ctx.globalAlpha = fringeAlpha * 0.84;
        ctx.drawImage(img, -ox, -oy, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = 'none';
        break;
      }
      case 'bloom': {
        tctxA.drawImage(img, 0, 0, w, h);
        tctxB.filter = `blur(${clamp(baseBlurPx * 1.25, 0, 64)}px)`;
        tctxB.drawImage(tempA, 0, 0, w, h);
        tctxB.filter = 'none';
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.12 + bloomIntensity * 0.18, 0.1, 0.78);
        ctx.drawImage(tempB, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      case 'halation': {
        const warm = clamp(1 + halationColor * 0.02, 1, 2.4);
        const sat = clamp(1 + halationSaturation * 0.38, 1, 1.55);
        tctxA.filter = `brightness(${clamp(1.08 + (1 - halationThreshold) * 0.85, 1, 1.95)}) contrast(${clamp(1.06 + (1 - halationThreshold) * 1.1, 1, 2.4)}) saturate(${sat})`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';

        tctxB.filter = `blur(${clamp((halationRadius * 0.18 + baseBlurPx * 0.5) * warm, 1, 72)}px)`;
        tctxB.drawImage(tempA, 0, 0, w, h);
        tctxB.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.1 + halationIntensity * 0.62, 0.1, 0.85);
        ctx.drawImage(tempB, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      case 'orton': {
        tctxA.filter = `blur(${clamp(baseBlurPx * 1.08, 0.5, 42)}px)`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.08 + ortonBlend * 0.52, 0.08, 0.78);
        ctx.drawImage(tempA, 0, 0, w, h);
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = clamp(0.03 + ortonBlend * 0.2, 0.03, 0.32);
        ctx.drawImage(tempA, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        const warmth = clamp(ortonWarmth, 0, 1);
        const contrastBoost = clamp(1 + ortonContrast * 0.75, 1, 1.95);
        tctxB.clearRect(0, 0, w, h);
        tctxB.drawImage(ctx.canvas, 0, 0, w, h);
        ctx.clearRect(0, 0, w, h);
        ctx.filter = `contrast(${contrastBoost}) saturate(${clamp(1 + warmth * 0.24, 1, 1.24)})`;
        ctx.drawImage(tempB, 0, 0, w, h);
        ctx.filter = 'none';
        break;
      }
      case 'echo': {
        const echoes = clamp(echoCount, 2, 14);
        const rad = angle * Math.PI / 180;
        const dirX = Math.cos(rad);
        const dirY = Math.sin(rad);
        let total = 0;
        for (let e = 0; e < echoes; e++) total += Math.pow(clamp(echoDecay, 0.35, 0.98), e);
        for (let e = 0; e < echoes; e++) {
          const weight = Math.pow(clamp(echoDecay, 0.35, 0.98), e) / Math.max(1e-4, total);
          const offset = e * clamp(baseBlurPx * 0.85, 1, 34);
          ctx.globalAlpha = weight;
          ctx.setTransform(1, 0, 0, 1, -dirX * offset, -dirY * offset);
          ctx.drawImage(img, 0, 0, w, h);
        }
        ctx.globalAlpha = 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        break;
      }
      case 'channel': {
        const intensityGain = clamp(0.22 + baseBlurPx * 0.104, 0.08, 2.8);
        const rOff = clamp(channelR * 0.45 * intensityGain, 0, 28);
        const gOff = clamp(channelG * 0.45 * intensityGain, 0, 28);
        const bOff = clamp(channelB * 0.45 * intensityGain, 0, 28);
        const base = Math.max(rOff, gOff, bOff);
        const smearAlpha = clamp(0.12 + intensityGain * 0.16, 0.08, 0.54);
        const rad = angle * Math.PI / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.filter = `blur(${clamp(base * 0.28, 0, 16)}px)`;
        ctx.globalAlpha = smearAlpha;
        ctx.drawImage(img, dx * rOff, dy * rOff, w, h);
        ctx.globalAlpha = smearAlpha * 0.86;
        ctx.drawImage(img, -dy * gOff, dx * gOff, w, h);
        ctx.globalAlpha = smearAlpha * 0.78;
        ctx.drawImage(img, -dx * bOff, -dy * bOff, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = 'none';
        break;
      }
      case 'godrays': {
        const samples = clamp(Math.round(sampleCount * 0.72), 12, 36);
        const cxPix = centerX * w;
        const cyPix = centerY * h;
        const spread = clamp(0.025 + scaledIntensity * 0.0026, 0.015, 0.14);
        const decay = clamp(godraysDecay, 0.82, 0.995);
        const exposure = clamp(godraysExposure, 0.08, 1.6);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < samples; i++) {
          const t = i / Math.max(1, samples - 1);
          const scale = 1 + t * spread;
          const wgt = Math.pow(decay, i) * (0.5 + (1 - t) * 0.5);
          ctx.globalAlpha = clamp((wgt * exposure) / (samples * 0.24), 0.01, 0.24);
          ctx.setTransform(scale, 0, 0, scale, cxPix * (1 - scale), cyPix * (1 - scale));
          ctx.drawImage(img, 0, 0, w, h);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      case 'tensor': {
        const taps = clamp(Math.round(glintStreaks), 4, 16);
        const orientation = (glintAngle + angle) * Math.PI / 180;
        const spanPx = clamp(glintLength * Math.min(w, h) * 0.34 + baseBlurPx * 0.56, 6, Math.min(w, h) * 0.5);
        const thresholdBoost = clamp(1.12 + (1 - glintThreshold) * 1.25, 1.12, 2.4);
        const sat = clamp(1 + glintChroma * 0.55, 1, 1.6);
        tctxA.filter = `brightness(${thresholdBoost}) contrast(${1.12 + (1 - glintThreshold) * 1.05}) saturate(${sat})`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        const gain = clamp(0.16 + glintIntensity * 0.38, 0.16, 0.68);
        const sharpPx = clamp(0.55 + (1 - glintSharpness) * 2.8, 0.55, 3.4);
        for (let i = -taps; i <= taps; i++) {
          const t = i / Math.max(1, taps);
          const ox = Math.cos(orientation) * spanPx * t;
          const oy = Math.sin(orientation) * spanPx * t;
          const weight = Math.exp(-Math.abs(t) * (1.3 + (1 - glintSharpness) * 1.9));
          ctx.filter = `blur(${sharpPx}px)`;
          ctx.globalAlpha = gain * weight / (taps * 0.62 + 1);
          ctx.drawImage(tempA, ox, oy, w, h);
        }
        const ortho = orientation + Math.PI * 0.5;
        const orthoSpan = spanPx * 0.36;
        for (let i = -Math.floor(taps * 0.55); i <= Math.floor(taps * 0.55); i++) {
          const t = i / Math.max(1, Math.floor(taps * 0.55));
          const ox = Math.cos(ortho) * orthoSpan * t;
          const oy = Math.sin(ortho) * orthoSpan * t;
          const weight = Math.exp(-Math.abs(t) * (2.1 + glintSharpness * 0.9));
          ctx.filter = `blur(${clamp(sharpPx * 1.12, 0.7, 4)}px)`;
          ctx.globalAlpha = gain * 0.22 * weight / (taps * 0.44 + 1);
          ctx.drawImage(tempA, ox, oy, w, h);
        }
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = clamp(0.1 + glintIntensity * 0.26, 0.1, 0.42);
        ctx.drawImage(tempA, 0, 0, w, h);
        ctx.globalAlpha = 1;
        break;
      }
      case 'diffusion': {
        const ghosts = clamp(Math.round(flareGhosts), 2, 9);
        const stretch = clamp(flareStretch, 0.2, 1.8);
        const thresholdBoost = clamp(1.1 + (1 - flareThreshold) * 0.95, 1.1, 2.2);
        const chroma = clamp(flareChroma, 0, 1.4);
        tctxA.filter = `brightness(${thresholdBoost}) contrast(${1.08 + (1 - flareThreshold) * 1.05}) saturate(${1 + chroma * 0.85})`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        const axisX = (0.5 - centerX) * w * stretch * 0.95;
        const axisY = (0.5 - centerY) * h * stretch * 0.95;
        for (let g = 0; g < ghosts; g++) {
          const t = (g + 1) / (ghosts + 1);
          const ox = axisX * t;
          const oy = axisY * t;
          ctx.filter = `blur(${clamp(1.2 + t * 6 + chroma * 4, 1.2, 16)}px)`;
          ctx.globalAlpha = clamp((0.12 + flareIntensity * 0.25) * (1 - t * 0.5), 0.05, 0.42);
          ctx.drawImage(tempA, ox, oy, w, h);
        }
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = clamp(0.1 + flareIntensity * 0.22, 0.1, 0.42);
        ctx.filter = `blur(${clamp(2 + stretch * 7, 2, 12)}px)`;
        ctx.drawImage(tempA, 0, 0, w, h);
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;
      }
      default: {
        // Generic compositor-based fallback for blur families not mapped one-to-one yet.
        const signature = Array.from(blurType).reduce(
          (acc, ch, index) => (acc + ch.charCodeAt(0) * (index + 7)) % 12289,
          211,
        );
        const blurPx = clamp(baseBlurPx * (0.45 + (signature % 5) * 0.12), 1.2, 24);
        const split = clamp(0.8 + (signature % 7) * 0.5 + scaledIntensity * 0.05, 0.8, 10);
        const sat = 108 + (signature % 6) * 8;
        const contrast = 102 + (signature % 4) * 7;

        tctxA.filter = `blur(${blurPx.toFixed(2)}px) saturate(${sat}%) contrast(${contrast}%)`;
        tctxA.drawImage(img, 0, 0, w, h);
        tctxA.filter = 'none';

        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.12 + (signature % 4) * 0.04;
        ctx.drawImage(tempA, split, -split * 0.36, w, h);
        ctx.globalAlpha = 0.1 + (signature % 3) * 0.04;
        ctx.drawImage(tempA, -split * 0.68, split * 0.28, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = 'none';

        if ((signature & 1) === 0) {
          const glow = ctx.createRadialGradient(
            centerX * w,
            centerY * h,
            0,
            centerX * w,
            centerY * h,
            Math.max(w, h) * 0.42,
          );
          glow.addColorStop(0, 'rgba(255,255,255,0.08)');
          glow.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = 'source-over';
        }
        break;
      }
    }

    ctx.restore();
    return true;
  }, [
    blurType,
    angle,
    quality,
    centerX,
    centerY,
    spinAmount,
    spinFalloff,
    chromaticOffset,
    prismDispersion,
    bloomIntensity,
    halationThreshold,
    halationRadius,
    halationColor,
    halationIntensity,
    halationSaturation,
    ortonBlend,
    ortonContrast,
    ortonWarmth,
    echoCount,
    echoDecay,
    channelR,
    channelG,
    channelB,
    godraysExposure,
    godraysDecay,
    glintStreaks,
    glintThreshold,
    glintLength,
    glintIntensity,
    glintChroma,
    glintAngle,
    glintSharpness,
    flareThreshold,
    flareStretch,
    flareGhosts,
    flareIntensity,
    flareChroma,
  ]);

  // Optimized blur processing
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
    
    const profile = renderProfileRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    if (!forExport && previewPass === 'auto' && previewRefineTimerRef.current != null && typeof window !== 'undefined') {
      window.clearTimeout(previewRefineTimerRef.current);
      previewRefineTimerRef.current = null;
    }
    const activePreviewRequestId = !forExport && previewPass === 'auto'
      ? ++previewRequestIdRef.current
      : (previewRequestId ?? previewRequestIdRef.current);

    // Adaptive preview size by device budget and viewport size.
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
      minEdge: 860,
      edgeBoost: 1.12,
    });
    const forceCompactPreview = !forExport && blurType === 'lens';
    const wantsProgressivePreview = !forExport
      && previewPass === 'auto'
      && (HEAVY_BLUR_PREVIEW_TYPES.has(blurType) || forceCompactPreview)
      && adaptive.width * adaptive.height > 750_000;
    const coarsePreview = wantsProgressivePreview
      ? getProgressivePreviewSize({
          baseWidth: adaptive.width,
          baseHeight: adaptive.height,
          profile,
          minEdge: forceCompactPreview ? 320 : 460,
          strength: blurType === 'lens' ? 0.84 : blurType === 'dof' ? 0.72 : 0.64,
        })
      : null;
    shouldShowTaskStatus = forExport || wantsProgressivePreview || previewPass === 'refined';
    if (shouldShowTaskStatus) {
      updateTaskStatus({
        mode: forExport ? 'export' : 'preview',
        label: forExport
          ? 'Preparing export'
          : previewPass === 'refined'
            ? 'Refining preview'
            : 'Updating preview',
        detail: forExport ? 'Sizing full-resolution frame' : 'Sizing adaptive preview',
        progress: forExport ? 8 : 12,
      });
    }
    let w: number;
    let h: number;
    let scale: number;
    
    if (forExport) {
      scale = 1;
      w = img.width;
      h = img.height;
    } else {
      const fullPreviewSize = { width: adaptive.width, height: adaptive.height };
      if (!canvasSizeRef.current || canvasSizeRef.current.width !== fullPreviewSize.width || canvasSizeRef.current.height !== fullPreviewSize.height) {
        canvasSizeRef.current = fullPreviewSize;
      }
      if (forceCompactPreview && coarsePreview) {
        w = coarsePreview.width;
        h = coarsePreview.height;
        scale = w / Math.max(1, img.width);
      } else if (wantsProgressivePreview && coarsePreview) {
        w = coarsePreview.width;
        h = coarsePreview.height;
        scale = w / Math.max(1, img.width);
      } else {
        w = canvasSizeRef.current.width;
        h = canvasSizeRef.current.height;
        scale = w / Math.max(1, img.width);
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
    } else if (!forExport && compareMode) {
      clearBasePreview();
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
    
    // Use scale to normalize effect intensity
    const scaledIntensity = intensity * scale;
    const budget = getEffectBudget({ pixelCount: w * h, forExport });
    const samples = budgetCount(Math.max(8, Math.floor(quality * (forExport ? 1 : 0.5))), budget, 8, Math.max(8, Math.floor(quality)));
    const activeSeed = seedLock ? (effectSeed >>> 0) : ((Date.now() >>> 0) ^ 0xa53c49e1);
    const hasComposite =
      blendMode !== 'normal'
      || effectOpacity < 0.999
      || maskMode !== 'none'
      || invertMask
      || vignetteStrength > 0.0001
      || grainStrength > 0.0001;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const canUseGpuPreview = !forExport
      && !hasComposite
      && profile.supportsCanvasFilter
      && GPU_PREVIEW_ELIGIBLE.has(blurType)
      && now >= gpuRetryAfterRef.current;

    if (canUseGpuPreview && tryGpuPreview(ctx, sourceImage, w, h, scaledIntensity, samples)) {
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
        detail: `${blurTypes.find((entry) => entry.id === blurType)?.label ?? blurType} blur`,
        progress: forExport ? 54 : 58,
      });
    }

    const imageData = ctx.getImageData(0, 0, w, h);
    const input = imageData.data;
    const output = new Uint8ClampedArray(input.length);

    await new Promise<void>(resolve => {
      requestAnimationFrame(() => {
        switch (blurType) {
          // Classic Blurs
          case 'gaussian': {
            // Multi-pass gaussian: apply gaussianQuality times for smoother result
            gaussianBlur(input, output, w, h, scaledIntensity, gaussianSigma);
            for (let pass = 1; pass < gaussianQuality; pass++) {
              const src = new Uint8ClampedArray(output);
              gaussianBlur(src, output, w, h, scaledIntensity, gaussianSigma);
            }
            break;
          }
          case 'box': boxBlur(input, output, w, h, scaledIntensity); break;
          case 'kawase': kawaseBlur(input, output, w, h, scaledIntensity); break;
          case 'dualKawase': dualKawaseBlur(input, output, w, h, scaledIntensity); break;
          // Lens & Depth
          case 'dof': dofBlur(input, output, w, h, scaledIntensity, dofFocus, dofAperture, dofRange, dofFocalLength, dofVignette, dofDither, samples, dofUsePoint, centerX, centerY, dofFocusRadius, dofBokeh, dofTransition, dofFringe, dofCatEye, dofEdgeProtect, dofDepthSmooth, dofHighlightThreshold); break;
          case 'hexBokeh': hexBokehBlur(input, output, w, h, scaledIntensity, highlightBoost, samples); break;
          case 'lens': lensBlur(input, output, w, h, scaledIntensity, forExport, {
            highlights: lensHighlights,
            angle: lensAngle * Math.PI / 180,
            anamorphic: lensAnamorphic,
            blades: lensBlades,
            curvature: lensCurvature,
            gamma: lensGamma,
            feather: lensFeather
          }); break;
          case 'prism': prismBlur(input, output, w, h, scaledIntensity * prismDispersion, angle, samples); break;
          case 'iris': irisBlur(input, output, w, h, scaledIntensity, centerX, centerY, irisRadius); break;
          case 'field': fieldBlur(input, output, w, h, scaledIntensity, fieldPoints, fieldPattern, activeSeed); break;
          case 'tiltshift': tiltShiftBlur(input, output, w, h, scaledIntensity, focusPosition, focusWidth, tiltAngle, tiltSoftness); break;
          // Motion & Directional
          case 'radial': radialBlur(input, output, w, h, scaledIntensity, centerX, centerY, samples, radialFalloff); break;
          case 'zoom': zoomBlur(input, output, w, h, scaledIntensity, centerX, centerY, samples, radialFalloff); break;
          case 'spin': spinBlur(input, output, w, h, scaledIntensity, spinAmount, centerX, centerY, samples, spinFalloff); break;
          case 'motion': motionBlur(input, output, w, h, scaledIntensity, angle, samples); break;
          // Advanced Blurs
          case 'surface': surfaceBlur(input, output, w, h, scaledIntensity, threshold); break;
          case 'anisotropic': anisotropicBlur(input, output, w, h, scaledIntensity, samples); break;
          case 'kuwahara': kuwaharaBlur(input, output, w, h, scaledIntensity, kuwaharaSize); break;
          case 'defocus': defocusBlur(input, output, w, h, scaledIntensity, samples, defocusRing, defocusFeather); break;
          case 'median': medianBlur(input, output, w, h, scaledIntensity); break;
          // Special Effects
          case 'chromatic': chromaticAberration(input, output, w, h, scaledIntensity, chromaticOffset * scale, centerX, centerY); break;
          case 'bloom': bloomBlur(input, output, w, h, scaledIntensity, bloomIntensity, bloomThreshold); break;
          case 'godrays': godRaysBlur(input, output, w, h, scaledIntensity, centerX, centerY, samples, godraysExposure, godraysDecay); break;
          case 'frost': frostBlur(input, output, w, h, frostDistort * scale, scaledIntensity); break;
          case 'echo': echoBlur(input, output, w, h, echoCount, scaledIntensity, angle, echoDecay); break;
          case 'orton': ortonBlur(input, output, w, h, scaledIntensity, ortonBlend, ortonContrast, ortonWarmth); break;
          // New Effects
          case 'tensor': tensorBlur(input, output, w, h, scaledIntensity, glintStreaks, glintThreshold, glintLength, glintIntensity, glintChroma, glintAngle, glintSharpness); break;
          case 'diffusion': diffusionBlur(input, output, w, h, scaledIntensity, flareThreshold, flareStretch, flareGhosts, flareIntensity, flareChroma, angle, centerX, centerY); break;
          case 'shape': shapeBlur(input, output, w, h, scaledIntensity, shapeType); break;
          case 'channel': channelBlur(input, output, w, h, scaledIntensity, channelR, channelG, channelB, angle); break;
          case 'perona': peronaBlur(input, output, w, h, scaledIntensity, peronaIterations, peronaKappa, peronaStep, peronaBlend); break;
          case 'haar': haarBlur(input, output, w, h, scaledIntensity, haarLevels, haarDetail, haarSoft, haarHalo, haarBlend); break;
          case 'halation': {
            // Step 1: Extract bright pixels and tint them warm
            const bright = new Uint8ClampedArray(input.length);
            const thresh = halationThreshold;
            const sat = halationSaturation;
            const warmth = Math.max(0, halationColor / 40);
            
            for (let i = 0; i < input.length; i += 4) {
              const lum = (input[i] * 0.299 + input[i+1] * 0.587 + input[i+2] * 0.114) / 255;
              if (lum > thresh) {
                const excess = (lum - thresh) / (1 - thresh + 0.001);
                const rGain = 1 + excess * sat * (0.85 + warmth * 1.25);
                const gGain = 1 + excess * sat * (0.3 + warmth * 0.6);
                const bGain = Math.max(0, 1 - excess * sat * (0.2 + warmth * 0.9));
                bright[i] = Math.min(255, input[i] * rGain) * excess;
                bright[i+1] = Math.min(255, input[i+1] * gGain) * excess * (0.48 + warmth * 0.22);
                bright[i+2] = Math.min(255, input[i+2] * bGain) * excess * (0.22 - warmth * 0.1);
                bright[i+3] = 255;
              }
            }
            
            // Step 2: Blur the bright layer (two-pass box blur for speed)
            const rad = Math.max(1, Math.round(halationRadius * scaledIntensity / 10));
            const hTemp = new Uint8ClampedArray(bright.length);
            // Horizontal pass
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                let r = 0, g = 0, b = 0, count = 0;
                for (let dx = -rad; dx <= rad; dx++) {
                  const sx = Math.max(0, Math.min(w - 1, x + dx));
                  const idx = (y * w + sx) * 4;
                  r += bright[idx]; g += bright[idx+1]; b += bright[idx+2];
                  count++;
                }
                const idx = (y * w + x) * 4;
                hTemp[idx] = r / count; hTemp[idx+1] = g / count; hTemp[idx+2] = b / count; hTemp[idx+3] = 255;
              }
            }
            // Vertical pass
            const blurred = new Uint8ClampedArray(bright.length);
            for (let x = 0; x < w; x++) {
              for (let y = 0; y < h; y++) {
                let r = 0, g = 0, b = 0, count = 0;
                for (let dy = -rad; dy <= rad; dy++) {
                  const sy = Math.max(0, Math.min(h - 1, y + dy));
                  const idx = (sy * w + x) * 4;
                  r += hTemp[idx]; g += hTemp[idx+1]; b += hTemp[idx+2];
                  count++;
                }
                const idx = (y * w + x) * 4;
                blurred[idx] = r / count; blurred[idx+1] = g / count; blurred[idx+2] = b / count; blurred[idx+3] = 255;
              }
            }
            
            // Step 3: Screen blend blurred warm glow over original
            const hIntensity = halationIntensity;
            for (let i = 0; i < input.length; i += 4) {
              const br = blurred[i] * hIntensity;
              const bg = blurred[i+1] * hIntensity;
              const bb = blurred[i+2] * hIntensity;
              // Screen blend: result = 1 - (1-a)(1-b)
              output[i] = Math.min(255, input[i] + br - (input[i] * br) / 255);
              output[i+1] = Math.min(255, input[i+1] + bg - (input[i+1] * bg) / 255);
              output[i+2] = Math.min(255, input[i+2] + bb - (input[i+2] * bb) / 255);
              output[i+3] = input[i+3];
            }
            break;
          }
          default: output.set(input);
        }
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
      if (wantsProgressivePreview && !forceCompactPreview && activePreviewRequestId === previewRequestIdRef.current && typeof window !== 'undefined') {
        previewRefineTimerRef.current = window.setTimeout(() => {
          if (activePreviewRequestId !== previewRequestIdRef.current) return;
          processImage(false, 'refined', activePreviewRequestId);
        }, profile.tier === 'low' ? 150 : 95);
      }
    }
    
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Blur processing error:', err);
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
  }, [uploadedImage, blurType, intensity, quality, centerX, centerY, focusBrightness, highlightBoost, angle, focusPosition, focusWidth, tiltAngle, tiltSoftness, chromaticOffset, spinAmount, spinFalloff, radialFalloff, godraysExposure, godraysDecay, prismDispersion, threshold, irisRadius, bloomIntensity, bloomThreshold, echoCount, echoDecay, frostDistort, kuwaharaSize, defocusRing, defocusFeather, ortonBlend, ortonContrast, ortonWarmth, lensHighlights, lensAngle, lensAnamorphic, lensBlades, lensCurvature, lensGamma, lensFeather, gaussianSigma, gaussianQuality, glintStreaks, glintThreshold, glintLength, glintIntensity, glintChroma, glintAngle, glintSharpness, flareThreshold, flareStretch, flareGhosts, flareIntensity, flareChroma, shapeType, channelR, channelG, channelB, dofFocus, dofAperture, dofRange, dofFocalLength, dofVignette, dofDither, dofUsePoint, dofFocusRadius, dofBokeh, dofTransition, dofFringe, dofCatEye, dofEdgeProtect, dofDepthSmooth, dofHighlightThreshold, fieldPoints, fieldPattern, halationThreshold, halationRadius, halationColor, halationIntensity, halationSaturation, peronaKappa, peronaIterations, peronaStep, peronaBlend, haarLevels, haarDetail, haarSoft, haarHalo, haarBlend, blendMode, effectOpacity, maskMode, maskCenterX, maskCenterY, maskRadius, maskFeather, maskAngle, invertMask, vignetteStrength, grainStrength, seedLock, effectSeed, compareMode, frameCropX, frameCropY, frameCropWidth, frameCropHeight, clearBasePreview, commitCanvasPreview, tryGpuPreview, updateTaskStatus]);

  // ===== BLUR ALGORITHMS =====

  function toLinearApprox(value: number) {
    const v = value / 255;
    return v * v;
  }

  function fromLinearApprox(value: number) {
    return Math.min(255, Math.max(0, Math.sqrt(Math.max(0, value)) * 255));
  }

  function sampleBilinearRGBA(
    input: Uint8ClampedArray,
    w: number,
    h: number,
    sx: number,
    sy: number,
  ) {
    const cx = Math.max(0, Math.min(w - 1, sx));
    const cy = Math.max(0, Math.min(h - 1, sy));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const tx = cx - x0;
    const ty = cy - y0;
    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;
    const i00 = (y0 * w + x0) * 4;
    const i10 = (y0 * w + x1) * 4;
    const i01 = (y1 * w + x0) * 4;
    const i11 = (y1 * w + x1) * 4;
    return {
      r: input[i00] * w00 + input[i10] * w10 + input[i01] * w01 + input[i11] * w11,
      g: input[i00 + 1] * w00 + input[i10 + 1] * w10 + input[i01 + 1] * w01 + input[i11 + 1] * w11,
      b: input[i00 + 2] * w00 + input[i10 + 2] * w10 + input[i01 + 2] * w01 + input[i11 + 2] * w11,
      a: input[i00 + 3] * w00 + input[i10 + 3] * w10 + input[i01 + 3] * w01 + input[i11 + 3] * w11,
    };
  }

  // Gaussian Blur with proper Gaussian kernel
  function gaussianBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, amount: number, sigmaMult: number = 1) {
    const sigma = amount * sigmaMult;
    const radius = Math.max(1, Math.ceil(sigma * 2.5));
    const kernel: number[] = [];
    let sum = 0;
    
    for (let i = -radius; i <= radius; i++) {
      const val = Math.exp(-(i * i) / (2 * sigma * sigma));
      kernel.push(val);
      sum += val;
    }
    kernel.forEach((_, i) => kernel[i] /= sum);
    
    const temp = new Uint8ClampedArray(input.length);
    
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let k = -radius; k <= radius; k++) {
          const nx = Math.min(w - 1, Math.max(0, x + k));
          const idx = (y * w + nx) * 4;
          const weight = kernel[k + radius];
          r += toLinearApprox(input[idx]) * weight;
          g += toLinearApprox(input[idx + 1]) * weight;
          b += toLinearApprox(input[idx + 2]) * weight;
          a += input[idx + 3] * weight;
        }
        const idx = (y * w + x) * 4;
        temp[idx] = fromLinearApprox(r);
        temp[idx + 1] = fromLinearApprox(g);
        temp[idx + 2] = fromLinearApprox(b);
        temp[idx + 3] = a;
      }
    }
    
    // Vertical pass
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let k = -radius; k <= radius; k++) {
          const ny = Math.min(h - 1, Math.max(0, y + k));
          const idx = (ny * w + x) * 4;
          const weight = kernel[k + radius];
          r += toLinearApprox(temp[idx]) * weight;
          g += toLinearApprox(temp[idx + 1]) * weight;
          b += toLinearApprox(temp[idx + 2]) * weight;
          a += temp[idx + 3] * weight;
        }
        const idx = (y * w + x) * 4;
        output[idx] = fromLinearApprox(r);
        output[idx + 1] = fromLinearApprox(g);
        output[idx + 2] = fromLinearApprox(b);
        output[idx + 3] = a;
      }
    }
  }

  // Box Blur - uniform kernel
  function boxBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number) {
    const fullRadius = Math.max(1, Math.round(radius));
    const passes = fullRadius > 12 ? 3 : fullRadius > 5 ? 2 : 1;
    let src = new Uint8ClampedArray(input);
    let dst = new Uint8ClampedArray(input.length);
    const temp = new Uint8ClampedArray(input.length);

    for (let pass = 0; pass < passes; pass++) {
      const r = Math.max(1, Math.round((fullRadius / passes) * (0.85 + pass * 0.25)));
      const div = 2 * r + 1;

      for (let y = 0; y < h; y++) {
        let rSum = 0; let gSum = 0; let bSum = 0; let aSum = 0;
        for (let i = -r; i <= r; i++) {
          const pos = Math.max(0, Math.min(w - 1, i));
          const idx = (y * w + pos) * 4;
          rSum += toLinearApprox(src[idx]);
          gSum += toLinearApprox(src[idx + 1]);
          bSum += toLinearApprox(src[idx + 2]);
          aSum += src[idx + 3];
        }
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          temp[idx] = fromLinearApprox(rSum / div);
          temp[idx + 1] = fromLinearApprox(gSum / div);
          temp[idx + 2] = fromLinearApprox(bSum / div);
          temp[idx + 3] = aSum / div;
          const addIdx = (y * w + Math.min(w - 1, x + r + 1)) * 4;
          const subIdx = (y * w + Math.max(0, x - r)) * 4;
          rSum += toLinearApprox(src[addIdx]) - toLinearApprox(src[subIdx]);
          gSum += toLinearApprox(src[addIdx + 1]) - toLinearApprox(src[subIdx + 1]);
          bSum += toLinearApprox(src[addIdx + 2]) - toLinearApprox(src[subIdx + 2]);
          aSum += src[addIdx + 3] - src[subIdx + 3];
        }
      }

      for (let x = 0; x < w; x++) {
        let rSum = 0; let gSum = 0; let bSum = 0; let aSum = 0;
        for (let i = -r; i <= r; i++) {
          const pos = Math.max(0, Math.min(h - 1, i));
          const idx = (pos * w + x) * 4;
          rSum += toLinearApprox(temp[idx]);
          gSum += toLinearApprox(temp[idx + 1]);
          bSum += toLinearApprox(temp[idx + 2]);
          aSum += temp[idx + 3];
        }
        for (let y = 0; y < h; y++) {
          const idx = (y * w + x) * 4;
          dst[idx] = fromLinearApprox(rSum / div);
          dst[idx + 1] = fromLinearApprox(gSum / div);
          dst[idx + 2] = fromLinearApprox(bSum / div);
          dst[idx + 3] = aSum / div;
          const addIdx = (Math.min(h - 1, y + r + 1) * w + x) * 4;
          const subIdx = (Math.max(0, y - r) * w + x) * 4;
          rSum += toLinearApprox(temp[addIdx]) - toLinearApprox(temp[subIdx]);
          gSum += toLinearApprox(temp[addIdx + 1]) - toLinearApprox(temp[subIdx + 1]);
          bSum += toLinearApprox(temp[addIdx + 2]) - toLinearApprox(temp[subIdx + 2]);
          aSum += temp[addIdx + 3] - temp[subIdx + 3];
        }
      }

      [src, dst] = [dst, src];
    }

    output.set(src);
  }

  // Kawase Blur - fast multi-pass approximation (from GPU Gems)
  function kawaseBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, iterations: number) {
    let src = new Uint8ClampedArray(input);
    let dst = new Uint8ClampedArray(input.length);
    const passes = Math.max(1, Math.round(iterations));
    
    for (let pass = 0; pass < passes; pass++) {
      const offset = (pass + 1) * (0.55 + iterations * 0.03);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          let r = src[idx] * 2.2;
          let g = src[idx + 1] * 2.2;
          let b = src[idx + 2] * 2.2;
          let a = src[idx + 3] * 2.2;
          const offsets = [
            [-offset, -offset], [offset, -offset], [-offset, offset], [offset, offset],
            [-offset, 0], [offset, 0], [0, -offset], [0, offset],
          ];
          for (const [ox, oy] of offsets) {
            const nx = Math.min(w - 1, Math.max(0, Math.round(x + ox)));
            const ny = Math.min(h - 1, Math.max(0, Math.round(y + oy)));
            const si = (ny * w + nx) * 4;
            const axis = ox === 0 || oy === 0;
            const weight = axis ? 1.4 : 1.0;
            r += src[si] * weight;
            g += src[si + 1] * weight;
            b += src[si + 2] * weight;
            a += src[si + 3] * weight;
          }
          const norm = 2.2 + 4.0 + 5.6;
          dst[idx] = r / norm;
          dst[idx + 1] = g / norm;
          dst[idx + 2] = b / norm;
          dst[idx + 3] = a / norm;
        }
      }
      [src, dst] = [dst, src];
    }
    output.set(src);
  }

  // Dual Kawase Blur - down/up sampling technique (from pmndrs/postprocessing)
  function dualKawaseBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, iterations: number) {
    const passes = Math.max(1, Math.round(iterations / 2));
    let src = new Uint8ClampedArray(input);
    let dst = new Uint8ClampedArray(input.length);
    
    // Down sample passes
    for (let pass = 0; pass < passes; pass++) {
      const offset = 1 + pass * 0.6;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          let r = src[idx] * 4;
          let g = src[idx + 1] * 4;
          let b = src[idx + 2] * 4;
          let a = src[idx + 3] * 4;
          const offsets = [
            [-offset, -offset], [offset, -offset], [-offset, offset], [offset, offset],
            [-offset, 0], [offset, 0], [0, -offset], [0, offset],
          ];
          for (const [ox, oy] of offsets) {
            const nx = Math.min(w - 1, Math.max(0, Math.round(x + ox)));
            const ny = Math.min(h - 1, Math.max(0, Math.round(y + oy)));
            const si = (ny * w + nx) * 4;
            const axis = ox === 0 || oy === 0;
            const weight = axis ? 2 : 1;
            r += src[si] * weight;
            g += src[si + 1] * weight;
            b += src[si + 2] * weight;
            a += src[si + 3] * weight;
          }
          dst[idx] = r / 16;
          dst[idx + 1] = g / 16;
          dst[idx + 2] = b / 16;
          dst[idx + 3] = a / 16;
        }
      }
      [src, dst] = [dst, src];
    }
    
    // Up sample passes
    for (let pass = passes - 1; pass >= 0; pass--) {
      const offset = 1 + pass * 0.6;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          let r = src[idx] * 2;
          let g = src[idx + 1] * 2;
          let b = src[idx + 2] * 2;
          let a = src[idx + 3] * 2;
          const offs = [
            [-offset, 0], [offset, 0], [0, -offset], [0, offset],
            [-offset, -offset], [offset, -offset], [-offset, offset], [offset, offset]
          ];
          for (const [ox, oy] of offs) {
            const nx = Math.min(w - 1, Math.max(0, Math.round(x + ox)));
            const ny = Math.min(h - 1, Math.max(0, Math.round(y + oy)));
            const si = (ny * w + nx) * 4;
            const weight = (ox === 0 || oy === 0) ? 2 : 1;
            r += src[si] * weight; g += src[si + 1] * weight; b += src[si + 2] * weight; a += src[si + 3] * weight;
          }
          dst[idx] = r / 14; dst[idx + 1] = g / 14; dst[idx + 2] = b / 14; dst[idx + 3] = a / 14;
        }
      }
      [src, dst] = [dst, src];
    }
    output.set(src);
  }

  // Tent Blur - linear (triangular) kernel
  function tentBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number) {
    const r = Math.max(1, Math.round(radius));
    const temp = new Uint8ClampedArray(input.length);
    
    // Build tent kernel
    const kernel: number[] = [];
    let sum = 0;
    for (let i = -r; i <= r; i++) {
      const val = r + 1 - Math.abs(i);
      kernel.push(val);
      sum += val;
    }
    kernel.forEach((_, i) => kernel[i] /= sum);
    
    // Horizontal
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let rr = 0, gg = 0, bb = 0, aa = 0;
        for (let k = -r; k <= r; k++) {
          const nx = Math.min(w - 1, Math.max(0, x + k));
          const idx = (y * w + nx) * 4;
          const wt = kernel[k + r];
          rr += input[idx] * wt; gg += input[idx + 1] * wt; bb += input[idx + 2] * wt; aa += input[idx + 3] * wt;
        }
        const idx = (y * w + x) * 4;
        temp[idx] = rr; temp[idx + 1] = gg; temp[idx + 2] = bb; temp[idx + 3] = aa;
      }
    }
    
    // Vertical
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let rr = 0, gg = 0, bb = 0, aa = 0;
        for (let k = -r; k <= r; k++) {
          const ny = Math.min(h - 1, Math.max(0, y + k));
          const idx = (ny * w + x) * 4;
          const wt = kernel[k + r];
          rr += temp[idx] * wt; gg += temp[idx + 1] * wt; bb += temp[idx + 2] * wt; aa += temp[idx + 3] * wt;
        }
        const idx = (y * w + x) * 4;
        output[idx] = rr; output[idx + 1] = gg; output[idx + 2] = bb; output[idx + 3] = aa;
      }
    }
  }

  // Triangle Blur - similar to tent but with squared falloff
  function triangleBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number) {
    const r = Math.max(1, Math.round(radius));
    const temp = new Uint8ClampedArray(input.length);
    
    // Triangular kernel with squared falloff
    const kernel: number[] = [];
    let sum = 0;
    for (let i = -r; i <= r; i++) {
      const t = 1 - Math.abs(i) / (r + 1);
      const val = t * t;
      kernel.push(val);
      sum += val;
    }
    kernel.forEach((_, i) => kernel[i] /= sum);
    
    // Horizontal
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let rr = 0, gg = 0, bb = 0, aa = 0;
        for (let k = -r; k <= r; k++) {
          const nx = Math.min(w - 1, Math.max(0, x + k));
          const idx = (y * w + nx) * 4;
          const wt = kernel[k + r];
          rr += input[idx] * wt; gg += input[idx + 1] * wt; bb += input[idx + 2] * wt; aa += input[idx + 3] * wt;
        }
        const idx = (y * w + x) * 4;
        temp[idx] = rr; temp[idx + 1] = gg; temp[idx + 2] = bb; temp[idx + 3] = aa;
      }
    }
    
    // Vertical
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let rr = 0, gg = 0, bb = 0, aa = 0;
        for (let k = -r; k <= r; k++) {
          const ny = Math.min(h - 1, Math.max(0, y + k));
          const idx = (ny * w + x) * 4;
          const wt = kernel[k + r];
          rr += temp[idx] * wt; gg += temp[idx + 1] * wt; bb += temp[idx + 2] * wt; aa += temp[idx + 3] * wt;
        }
        const idx = (y * w + x) * 4;
        output[idx] = rr; output[idx + 1] = gg; output[idx + 2] = bb; output[idx + 3] = aa;
      }
    }
  }

  // Depth of Field - realistic DOF with optimized depth map generation
  // Fast depth estimation using luminance + simplified edge detection
  // Enhanced Depth of Field based on GLSL shader
  // Implements: linearized depth, CoC calculation, spiral bokeh sampling, vignette, dithering
  function dofBlur(
    input: Uint8ClampedArray, 
    output: Uint8ClampedArray, 
    w: number, 
    h: number, 
    maxBlur: number, 
    focalDepth: number, 
    fstop: number, 
    focusRange: number,
    focalLength: number,
    vignetteStrength: number,
    ditherAmount: number,
    samples: number,
    usePointFocus?: boolean,
    focusXNorm?: number,
    focusYNorm?: number,
    sharpRadiusNorm?: number,
    bokehIntensity?: number,
    transitionZone?: number,
    fringeAmount?: number,
    catEyeAmount?: number,
    edgeProtection?: number,
    depthSmoothness?: number,
    highlightThreshold?: number
  ) {
    const bokeh = bokehIntensity ?? 0.6;
    const transition = transitionZone ?? 0.3;
    const fringe = fringeAmount ?? 0.2;
    const catEye = Math.max(0, Math.min(1, catEyeAmount ?? 0.25));
    const edgeProtect = Math.max(0, Math.min(1, edgeProtection ?? 0.62));
    const depthSmooth = Math.max(0, Math.min(1, depthSmoothness ?? 0.35));
    const highlightThresh = Math.max(0.3, Math.min(0.92, highlightThreshold ?? 0.55));
    const blurStrength = Math.max(0.0001, maxBlur);
    
    const depthMap = new Float32Array(w * h);
    const usePoint = usePointFocus === true && focusXNorm !== undefined && focusYNorm !== undefined && sharpRadiusNorm !== undefined;
    const fx = (focusXNorm ?? 0.5) * w;
    const fy = (focusYNorm ?? 0.5) * h;
    const maxDist = Math.sqrt(w * w + h * h) * 0.5;
    const sampleLuminanceAt = (sx: number, sy: number) => {
      const ix = Math.max(0, Math.min(w - 1, Math.round(sx)));
      const iy = Math.max(0, Math.min(h - 1, Math.round(sy)));
      const idx = (iy * w + ix) * 4;
      return (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
    };
    const smoothUnit = (value: number) => {
      const v = Math.max(0, Math.min(1, value));
      return v * v * (3 - 2 * v);
    };
    const blurResponse = smoothUnit(Math.min(1, blurStrength / 24));
    const opticalBlur = Math.pow(blurStrength, 0.88) * (0.92 + bokeh * 0.08);
    const blurCap = 16 + blurResponse * 12;
    const bilinearColorSample = (sx: number, sy: number, out: Float32Array) => {
      const cx = Math.max(0, Math.min(w - 1, sx));
      const cy = Math.max(0, Math.min(h - 1, sy));
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const tx = cx - x0;
      const ty = cy - y0;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      const i00 = (y0 * w + x0) * 4;
      const i10 = (y0 * w + x1) * 4;
      const i01 = (y1 * w + x0) * 4;
      const i11 = (y1 * w + x1) * 4;
      out[0] = input[i00] * w00 + input[i10] * w10 + input[i01] * w01 + input[i11] * w11;
      out[1] = input[i00 + 1] * w00 + input[i10 + 1] * w10 + input[i01 + 1] * w01 + input[i11 + 1] * w11;
      out[2] = input[i00 + 2] * w00 + input[i10 + 2] * w10 + input[i01 + 2] * w01 + input[i11 + 2] * w11;
      out[3] = input[i00 + 3] * w00 + input[i10 + 3] * w10 + input[i01 + 3] * w01 + input[i11 + 3] * w11;
    };
    const bilinearDepthSample = (sx: number, sy: number) => {
      const cx = Math.max(0, Math.min(w - 1, sx));
      const cy = Math.max(0, Math.min(h - 1, sy));
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const tx = cx - x0;
      const ty = cy - y0;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      return (
        depthMap[y0 * w + x0] * w00 +
        depthMap[y0 * w + x1] * w10 +
        depthMap[y1 * w + x0] * w01 +
        depthMap[y1 * w + x1] * w11
      );
    };
    
    if (usePoint) {
      // Point focus stays lens-like: slightly organic and soft, but not object-aware.
      // This breaks a perfect circular mask without turning the effect into segmentation.
      const sharpR = (sharpRadiusNorm ?? 0.2) * maxDist;
      const transitionWidth = Math.max(12, sharpR * (0.3 + transition * 1.28) * (1 + blurResponse * 0.32) + opticalBlur * 0.85);
      const transR = sharpR + transitionWidth;
      const outerR = transR + transitionWidth * (0.95 + transition * 0.9) + opticalBlur * (0.55 + transition * 0.25);
      const radialScaleX = 1;
      const radialScaleY = 1;
      const shapePower = 1.96 - catEye * 0.06;
      const coreR = sharpR * (0.18 + (1 - transition) * 0.06);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = x - fx;
          const dy = y - fy;
          const ndx = Math.abs(dx) * radialScaleX;
          const ndy = Math.abs(dy) * radialScaleY;
          const shapedDist = Math.pow(Math.pow(ndx, shapePower) + Math.pow(ndy, shapePower), 1 / shapePower);
          const angle = Math.atan2(dy, dx);
          const bandLift = Math.max(0, 1 - shapedDist / Math.max(outerR, 1));
          const organicWave =
            Math.sin(angle * 3.0 + shapedDist * 0.012 + fx * 0.013) * 0.55 +
            Math.cos(angle * 2.0 - shapedDist * 0.017 + fy * 0.011) * 0.45;
          const shapeOffset = organicWave * bandLift * sharpR * (0.015 + transition * 0.01);
          const localCoreR = Math.max(2, coreR + shapeOffset * 0.35);
          const localSharpR = sharpR + shapeOffset * 0.55;
          const localTransR = transR + shapeOffset * 0.75;

          let depthValue = 0;
          if (shapedDist <= localCoreR) {
            depthValue = 0;
          } else if (shapedDist <= localSharpR) {
            const t = (shapedDist - localCoreR) / Math.max(1, localSharpR - localCoreR);
            depthValue = smoothUnit(t) * 0.11;
          } else if (shapedDist <= localTransR) {
            const t = (shapedDist - localSharpR) / Math.max(1, localTransR - localSharpR);
            depthValue = 0.11 + smoothUnit(t) * 0.39;
          } else {
            const t = Math.max(0, Math.min(1, (shapedDist - localTransR) / Math.max(1, outerR - localTransR)));
            depthValue = 0.5 + smoothUnit(t) * 0.5;
          }

          depthMap[y * w + x] = Math.max(0, Math.min(1, depthValue));
        }
      }
    } else {
      // Luminance-based depth map with edge preservation
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const r = input[idx] / 255;
          const g = input[idx + 1] / 255;
          const b = input[idx + 2] / 255;
          const lum = r * 0.299 + g * 0.587 + b * 0.114;
          // Edge detection for depth-aware blur
          let edge = 0;
          if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
            const idxL = (y * w + x - 1) * 4, idxR = (y * w + x + 1) * 4;
            const idxU = ((y - 1) * w + x) * 4, idxD = ((y + 1) * w + x) * 4;
            const lumL = (input[idxL] * 0.299 + input[idxL + 1] * 0.587 + input[idxL + 2] * 0.114) / 255;
            const lumR = (input[idxR] * 0.299 + input[idxR + 1] * 0.587 + input[idxR + 2] * 0.114) / 255;
            const lumU = (input[idxU] * 0.299 + input[idxU + 1] * 0.587 + input[idxU + 2] * 0.114) / 255;
            const lumD = (input[idxD] * 0.299 + input[idxD + 1] * 0.587 + input[idxD + 2] * 0.114) / 255;
            edge = Math.max(Math.abs(lumL - lumR), Math.abs(lumU - lumD));
          }
          depthMap[y * w + x] = Math.max(0, Math.min(1, (1 - lum * 0.7) + edge * 0.3));
        }
      }
    }

    // Optional depth-map smoothing with edge awareness to reduce noisy CoC transitions.
    if (depthSmooth > 0.01) {
      const smoothBlend = 0.18 + depthSmooth * 0.62;
      const passes = depthSmooth > 0.66 ? 2 : 1;
      const tempDepth = new Float32Array(depthMap.length);
      for (let pass = 0; pass < passes; pass++) {
        tempDepth.set(depthMap);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            const center = tempDepth[p];
            let sum = center * 4;
            let wt = 4;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = Math.max(0, Math.min(w - 1, x + dx));
                const ny = Math.max(0, Math.min(h - 1, y + dy));
                const np = ny * w + nx;
                const neighbor = tempDepth[np];
                const diff = Math.abs(neighbor - center);
                const edgeAware = 1 - Math.min(1, diff * 3.5);
                const localW = 0.45 + edgeAware * 0.55;
                sum += neighbor * localW;
                wt += localW;
              }
            }
            const blurred = sum / wt;
            depthMap[p] = center * (1 - smoothBlend) + blurred * smoothBlend;
          }
        }
      }
    }
    
    const GOLDEN_ANGLE = 2.399963229728653;
    const focusMin = usePoint ? 0 : Math.max(0, focalDepth - focusRange);
    const focusMax = usePoint ? (sharpRadiusNorm ?? 0.2) : Math.min(1, focalDepth + focusRange);
    const sampleColor = new Float32Array(4);
    const fringeColorR = new Float32Array(4);
    const fringeColorB = new Float32Array(4);
    
    // Normalize focal length (35mm equivalent)
    const focalLengthNorm = focalLength / 50.0;
    const computeSignedCoc = (sampleDepth: number) => {
      if (usePoint) {
        const shoulder = sampleDepth * sampleDepth * (3 - 2 * sampleDepth);
        const response =
          shoulder * (0.62 + transition * 0.08) +
          Math.pow(sampleDepth, 1.14 + transition * 0.22) * (0.38 - transition * 0.08);
        return response * opticalBlur * fstop * focalLengthNorm * (0.94 + bokeh * 0.18);
      }
      if (sampleDepth < focusMin) {
        const distFromFocus = focusMin - sampleDepth;
        const normDist = focusMin > 0 ? distFromFocus / focusMin : 0;
        return -Math.pow(normDist, 1.08 + transition) * opticalBlur * fstop * focalLengthNorm;
      }
      if (sampleDepth > focusMax) {
        const distFromFocus = sampleDepth - focusMax;
        const range = 1 - focusMax;
        const normDist = range > 0 ? distFromFocus / range : 0;
        return Math.pow(normDist, 1.08 + transition) * opticalBlur * fstop * focalLengthNorm;
      }
      return 0;
    };
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const depth = depthMap[y * w + x];
        // Calculate Circle of Confusion (CoC) with smooth transition
        const signedCoc = computeSignedCoc(depth);
        const coc = Math.abs(signedCoc);
        
        // If CoC is very small, keep sharp
        if (coc < 0.5) {
          output[idx] = input[idx];
          output[idx + 1] = input[idx + 1];
          output[idx + 2] = input[idx + 2];
          output[idx + 3] = input[idx + 3];
          continue;
        }
        
        // Disc/bokeh sampling with golden angle spiral
        let rAcc = 0, gAcc = 0, bAcc = 0, aAcc = 0, totalWeight = 0;
        let farRAcc = 0, farGAcc = 0, farBAcc = 0, farAAcc = 0, farWeight = 0;
        let nearRAcc = 0, nearGAcc = 0, nearBAcc = 0, nearAAcc = 0, nearWeight = 0;
        // Also accumulate separate channels for chromatic fringe
        let rFringe = 0, gFringe = 0, bFringe = 0, fringeW = 0;
        const sampleCount = Math.min(Math.max(samples, 12), 48);
        const maxRadius = Math.min(coc * (0.88 + bokeh * 0.08), blurCap);
        const frameCx = w * 0.5;
        const frameCy = h * 0.5;
        const px = x - frameCx;
        const py = y - frameCy;
        const distFromCenter = Math.hypot(px, py);
        const edgeNorm = Math.min(1, distFromCenter / maxDist);
        let radialX = 1;
        let radialY = 0;
        if (distFromCenter > 0.0001) {
          const invLen = 1 / distFromCenter;
          radialX = px * invLen;
          radialY = py * invLen;
        }
        const tangentialX = -radialY;
        const tangentialY = radialX;
        const catEyeWarp = catEye * edgeNorm;
        const nearCut = 0.035 + edgeProtect * 0.09;
        const crossCut = 0.12 + edgeProtect * 0.18;
        
        for (let i = 0; i < sampleCount; i++) {
          // Golden angle spiral distribution (uniform disc)
          const theta = i * GOLDEN_ANGLE;
          const radiusFrac = Math.sqrt((i + 0.5) / sampleCount);
          const radius = radiusFrac * maxRadius;
          const baseX = Math.cos(theta) * radius;
          const baseY = Math.sin(theta) * radius;
          let sampleX = baseX;
          let sampleY = baseY;

          if (catEyeWarp > 0.001) {
            const projRadial = baseX * radialX + baseY * radialY;
            const projTangential = baseX * tangentialX + baseY * tangentialY;
            const radialScale = Math.max(0.35, 1 - catEyeWarp * 0.72);
            const tangentialScale = 1 + catEyeWarp * 0.42;
            sampleX = projRadial * radialScale * radialX + projTangential * tangentialScale * tangentialX;
            sampleY = projRadial * radialScale * radialY + projTangential * tangentialScale * tangentialY;
          }

          const samplePx = x + sampleX;
          const samplePy = y + sampleY;
          bilinearColorSample(samplePx, samplePy, sampleColor);
          
          // Depth-aware weight to prevent foreground/background bleeding
          const sampleDepth = bilinearDepthSample(samplePx, samplePy);
          const sampleSignedCoc = usePoint ? 0 : computeSignedCoc(sampleDepth);
          const depthDiff = Math.abs(sampleDepth - depth);
          let weight = 1.0;
          // Only accept samples from similar or further depth.
          if (sampleDepth < depth - nearCut) {
            const bleed = (depth - sampleDepth - nearCut) / Math.max(0.02, crossCut * 1.15);
            const gate = 1 - smoothUnit(bleed);
            weight *= Math.max(0.05 + (1 - edgeProtect) * 0.12, gate * (0.58 + edgeProtect * 0.3));
          } else if (depthDiff > crossCut) {
            const separation = (depthDiff - crossCut) / Math.max(0.02, crossCut * 1.7);
            const gate = 1 - smoothUnit(separation);
            weight *= Math.max(0.14, gate * (0.82 + edgeProtect * 0.12));
          }
          
          // Bokeh highlight boost — cinematic highlight bloom without hard clipping.
          const sampleLum = (sampleColor[0] + sampleColor[1] + sampleColor[2]) / 765;
          if (bokeh > 0.01 && sampleLum > highlightThresh) {
            const lumRange = Math.max(0.05, 1 - highlightThresh);
            const highlightMask = Math.max(0, Math.min(1, (sampleLum - highlightThresh) / lumRange));
            const highlight = Math.pow(highlightMask, 1.45 - bokeh * 0.18) * (0.42 + bokeh * 1.16);
            weight *= 1.0 + highlight * (0.9 + radiusFrac * 0.45);
          }
          
          // Keep the disc soft in the middle and slightly denser toward the shoulder.
          const edgeW = 0.98 + radiusFrac * radiusFrac * (0.04 + blurResponse * 0.03);
          weight *= edgeW;
          
          rAcc += sampleColor[0] * weight;
          gAcc += sampleColor[1] * weight;
          bAcc += sampleColor[2] * weight;
          aAcc += sampleColor[3] * weight;
          totalWeight += weight;

          const treatAsNear = !usePoint && sampleSignedCoc < -0.12;
          if (treatAsNear) {
            const layerWeight = weight * (0.8 + Math.min(1, Math.abs(sampleSignedCoc) / Math.max(1, maxRadius)) * 0.4);
            nearRAcc += sampleColor[0] * layerWeight;
            nearGAcc += sampleColor[1] * layerWeight;
            nearBAcc += sampleColor[2] * layerWeight;
            nearAAcc += sampleColor[3] * layerWeight;
            nearWeight += layerWeight;
          } else {
            farRAcc += sampleColor[0] * weight;
            farGAcc += sampleColor[1] * weight;
            farBAcc += sampleColor[2] * weight;
            farAAcc += sampleColor[3] * weight;
            farWeight += weight;
          }
          
          // Chromatic fringe: sample at slightly offset radii per channel
          if (fringe > 0.01 && radius > maxRadius * 0.3) {
            const fOff = fringe * 2;
            bilinearColorSample(x + sampleX * (1 + fOff * 0.08), y + sampleY * (1 + fOff * 0.08), fringeColorR);
            bilinearColorSample(x + sampleX * (1 - fOff * 0.06), y + sampleY * (1 - fOff * 0.06), fringeColorB);
            rFringe += fringeColorR[0] * weight;
            gFringe += sampleColor[1] * weight;
            bFringe += fringeColorB[2] * weight;
            fringeW += weight;
          }
        }
        
        if (totalWeight > 0) {
          let finalR = farWeight > 0 ? farRAcc / farWeight : rAcc / totalWeight;
          let finalG = farWeight > 0 ? farGAcc / farWeight : gAcc / totalWeight;
          let finalB = farWeight > 0 ? farBAcc / farWeight : bAcc / totalWeight;
          let finalA = farWeight > 0 ? farAAcc / farWeight : aAcc / totalWeight;
          
          // Blend with chromatic fringe
          if (fringe > 0.01 && fringeW > 0) {
            const fMix = fringe * 0.5 * Math.min(1, coc / 8); // fringe increases with blur amount
            finalR = finalR * (1 - fMix) + (rFringe / fringeW) * fMix;
            finalG = finalG * (1 - fMix * 0.3) + (gFringe / fringeW) * fMix * 0.3; // green stays mostly stable
            finalB = finalB * (1 - fMix) + (bFringe / fringeW) * fMix;
          }

          if (!usePoint && nearWeight > 0.0001) {
            const nearPresence = nearWeight / Math.max(1e-5, nearWeight + farWeight);
            const centerNear = signedCoc < 0 ? Math.min(1, coc / Math.max(1, maxBlur * 0.9)) : 0;
            const nearMix = Math.max(0, Math.min(1, nearPresence * (0.78 + centerNear * 0.34)));
            const nearR = nearRAcc / nearWeight;
            const nearG = nearGAcc / nearWeight;
            const nearB = nearBAcc / nearWeight;
            const nearA = nearAAcc / nearWeight;
            finalR = finalR * (1 - nearMix) + nearR * nearMix;
            finalG = finalG * (1 - nearMix) + nearG * nearMix;
            finalB = finalB * (1 - nearMix) + nearB * nearMix;
            finalA = finalA * (1 - nearMix) + nearA * nearMix;
          }
          
          output[idx] = Math.min(255, Math.max(0, finalR));
          output[idx + 1] = Math.min(255, Math.max(0, finalG));
          output[idx + 2] = Math.min(255, Math.max(0, finalB));
          output[idx + 3] = Math.min(255, Math.max(0, finalA));
        } else {
          output[idx] = input[idx];
          output[idx + 1] = input[idx + 1];
          output[idx + 2] = input[idx + 2];
          output[idx + 3] = input[idx + 3];
        }
      }
    }
    
    // Vignette (darken edges — simulates real lens vignetting)
    if (vignetteStrength > 0) {
      const vcx = w / 2;
      const vcy = h / 2;
      const vMaxDist = Math.sqrt(vcx * vcx + vcy * vcy);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const dx = x - vcx;
          const dy = y - vcy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          // Smooth vignette falloff
          const vf = dist / vMaxDist;
          const vignette = 1.0 - vf * vf * vignetteStrength;
          output[idx] = Math.min(255, output[idx] * vignette);
          output[idx + 1] = Math.min(255, output[idx + 1] * vignette);
          output[idx + 2] = Math.min(255, output[idx + 2] * vignette);
        }
      }
    }
    
    // Dithering to reduce banding
    if (ditherAmount > 0) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const noise = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
          const dither = (noise - 0.5) * ditherAmount * 2;
          output[idx] = Math.min(255, Math.max(0, output[idx] + dither));
          output[idx + 1] = Math.min(255, Math.max(0, output[idx + 1] + dither));
          output[idx + 2] = Math.min(255, Math.max(0, output[idx + 2] + dither));
        }
      }
    }
  }

  // Hex Bokeh Blur - hexagonal aperture bokeh
  function hexBokehBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number, boost: number, samples: number) {
    const hexAngles = [0, Math.PI / 3, 2 * Math.PI / 3, Math.PI, 4 * Math.PI / 3, 5 * Math.PI / 3];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const bright = (input[idx] + input[idx + 1] + input[idx + 2]) / 765;
        const blur = bright * radius;
        if (blur < 1) { output[idx] = input[idx]; output[idx + 1] = input[idx + 1]; output[idx + 2] = input[idx + 2]; output[idx + 3] = input[idx + 3]; continue; }
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        const rings = Math.max(1, Math.floor(samples / 6));
        for (let ring = 0; ring <= rings; ring++) {
          const rad = (ring / rings) * blur;
          for (const ha of hexAngles) {
            const nx = Math.min(w - 1, Math.max(0, Math.round(x + Math.cos(ha) * rad)));
            const ny = Math.min(h - 1, Math.max(0, Math.round(y + Math.sin(ha) * rad)));
            const si = (ny * w + nx) * 4;
            const sb = (input[si] + input[si + 1] + input[si + 2]) / 765;
            const weight = 1 + (sb > 0.6 ? (sb - 0.6) * boost * 5 : 0);
            r += input[si] * weight; g += input[si + 1] * weight; b += input[si + 2] * weight; a += input[si + 3] * weight; wt += weight;
          }
        }
        output[idx] = Math.min(255, r / wt); output[idx + 1] = Math.min(255, g / wt); output[idx + 2] = Math.min(255, b / wt); output[idx + 3] = a / wt;
      }
    }
  }

  // Lens Blur - Professional implementation
  // Based on glfx.js (Evan Wallace) + SIGGRAPH 2011 (John White)
  // Extended with: anamorphic, polygonal iris, curvature, gamma
  function lensBlur(
    input: Uint8ClampedArray, 
    output: Uint8ClampedArray, 
    w: number, 
    h: number, 
    radius: number,
    forExport: boolean,
    params: {
      highlights: number;   // 0-1: bokeh brightness power
      angle: number;        // rotation in radians
      anamorphic: number;   // -1 to 1: cinema stretch
      blades: number;       // 3-16: aperture blades
      curvature: number;   // -1 to 1: shape (diamond to rounded)
      gamma: number;       // highlight gamma
      feather: number;     // edge softness
    }
  ) {
    const { highlights, angle, anamorphic, blades, curvature, gamma, feather } = params;
    const SAMPLES = forExport ? 30 : 8;
    
    // Power mapping for bokeh effect (glfx.js style)
    const power = Math.pow(10, highlights * 1.2);
    
    // Anamorphic stretch (cinema look)
    const scaleX = 1.0 + anamorphic * 1.2;
    const scaleY = 1.0 - anamorphic * 0.4;
    
    // Build directions based on blade count (polygonal iris)
    const numDirs = forExport
      ? Math.max(3, Math.floor(blades / 2))
      : Math.max(2, Math.min(4, Math.floor(blades / 3)));
    const step = Math.PI * 2 / blades;
    const dir: { dx: number; dy: number }[] = [];
    
    for (let i = 0; i < numDirs; i++) {
      const a = angle + i * step;
      dir.push({ 
        dx: radius * Math.sin(a) * scaleX / w, 
        dy: radius * Math.cos(a) * scaleY / h 
      });
    }
    
    // Curvature warp function (shape distortion)
    const warp = (d: { dx: number; dy: number }, c: number): { dx: number; dy: number } => {
      const r = Math.sqrt(d.dx * d.dx + d.dy * d.dy);
      if (r === 0) return d;
      // c: -1 = diamond, 0 = polygon, 1 = rounded
      const k = Math.pow(r, 1 + c * 0.5);
      const scale = k / r;
      return { dx: d.dx * scale, dy: d.dy * scale };
    };
    
    // Sample along a direction with curvature and feathering
    const sampleDirection = (data: Float32Array, x: number, y: number, delta: { dx: number; dy: number }) => {
      const offset = ((x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      let rSum = 0, gSum = 0, bSum = 0, total = 0;
      
      for (let t = 0; t <= SAMPLES; t++) {
        const percent = (t + offset) / SAMPLES;
        const warped = warp({ dx: delta.dx * percent, dy: delta.dy * percent }, curvature);
        
        // Feathering: reduce weight at edges
        const edgeDist = percent;
        const featherWeight = feather > 0 
          ? 1 - Math.pow(Math.max(0, edgeDist - (1 - feather)) / feather, 2)
          : 1;
        
        const sx = Math.round(x + warped.dx * w);
        const sy = Math.round(y + warped.dy * h);
        
        if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
          const si = (sy * w + sx) * 4;
          const weight = featherWeight;
          rSum += data[si] * weight;
          gSum += data[si + 1] * weight;
          bSum += data[si + 2] * weight;
          total += weight;
        }
      }
      
      return total > 0 ? { r: rSum / total, g: gSum / total, b: bSum / total } : { r: 0, g: 0, b: 0 };
    };
    
    // Pre-pass: apply power and gamma (HDR-ish highlight shaping)
    const powered = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 4) {
      const r = Math.pow(input[i] / 255, gamma);
      const g = Math.pow(input[i + 1] / 255, gamma);
      const b = Math.pow(input[i + 2] / 255, gamma);
      powered[i] = Math.pow(r, power);
      powered[i + 1] = Math.pow(g, power);
      powered[i + 2] = Math.pow(b, power);
      powered[i + 3] = input[i + 3] / 255;
    }
    
    // Pass 1: Blur along direction 0
    const temp1 = new Float32Array(input.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const s = sampleDirection(powered, x, y, dir[0]);
        temp1[idx] = s.r;
        temp1[idx + 1] = s.g;
        temp1[idx + 2] = s.b;
        temp1[idx + 3] = powered[idx + 3];
      }
    }
    
    // Pass 2: Blur along remaining directions, combine
    const temp2 = new Float32Array(input.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let rSum = 0, gSum = 0, bSum = 0;
        
        for (let d = 1; d < dir.length; d++) {
          const s = sampleDirection(temp1, x, y, dir[d]);
          rSum += s.r;
          gSum += s.g;
          bSum += s.b;
        }
        
        const count = dir.length - 1;
        temp2[idx] = rSum / count;
        temp2[idx + 1] = gSum / count;
        temp2[idx + 2] = bSum / count;
        temp2[idx + 3] = temp1[idx + 3];
      }
    }
    
    // Pass 3: Final combine with inverse power and gamma
    const invPower = 1 / power;
    const invGamma = 1 / gamma;
    const secondaryDir = dir[Math.min(1, dir.length - 1)];
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const s = sampleDirection(temp1, x, y, secondaryDir);
        
        // Combine: (sample + 2 * temp2) / 3
        let r = (s.r + 2 * temp2[idx]) / 3;
        let g = (s.g + 2 * temp2[idx + 1]) / 3;
        let b = (s.b + 2 * temp2[idx + 2]) / 3;
        
        // Apply inverse power and gamma
        r = Math.pow(Math.pow(r, invPower), invGamma);
        g = Math.pow(Math.pow(g, invPower), invGamma);
        b = Math.pow(Math.pow(b, invPower), invGamma);
        
        output[idx] = Math.min(255, Math.max(0, r * 255));
        output[idx + 1] = Math.min(255, Math.max(0, g * 255));
        output[idx + 2] = Math.min(255, Math.max(0, b * 255));
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Prism Blur - splits colors like a prism, very unusual effect
  function prismBlur(
    input: Uint8ClampedArray, 
    output: Uint8ClampedArray, 
    w: number, 
    h: number, 
    spread: number,
    angle: number,
    samples: number
  ) {
    const angleRad = angle * Math.PI / 180;
    const sampleCount = Math.min(samples, 24);
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        
        let rSum = 0, gSum = 0, bSum = 0;
        let rCount = 0, gCount = 0, bCount = 0;
        
        // Sample red channel shifted one direction
        for (let i = 0; i < sampleCount; i++) {
          const t = (i / sampleCount - 0.5) * 2;
          const dist = t * spread;
          const sx = Math.round(x + Math.cos(angleRad) * dist);
          const sy = Math.round(y + Math.sin(angleRad) * dist);
          if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
            const si = (sy * w + sx) * 4;
            rSum += input[si];
            rCount++;
          }
        }
        
        // Green stays centered with slight blur
        for (let i = 0; i < sampleCount; i++) {
          const t = (i / sampleCount - 0.5) * 2;
          const dist = t * spread * 0.3;
          const sx = Math.round(x + Math.cos(angleRad + Math.PI/2) * dist);
          const sy = Math.round(y + Math.sin(angleRad + Math.PI/2) * dist);
          if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
            const si = (sy * w + sx) * 4;
            gSum += input[si + 1];
            gCount++;
          }
        }
        
        // Blue channel shifted opposite direction
        for (let i = 0; i < sampleCount; i++) {
          const t = (i / sampleCount - 0.5) * 2;
          const dist = -t * spread;
          const sx = Math.round(x + Math.cos(angleRad) * dist);
          const sy = Math.round(y + Math.sin(angleRad) * dist);
          if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
            const si = (sy * w + sx) * 4;
            bSum += input[si + 2];
            bCount++;
          }
        }
        
        output[idx] = rCount > 0 ? rSum / rCount : input[idx];
        output[idx + 1] = gCount > 0 ? gSum / gCount : input[idx + 1];
        output[idx + 2] = bCount > 0 ? bSum / bCount : input[idx + 2];
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Shutter Blur - single-image motion-estimated smear with pseudo tracking flow.
  function irisBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, maxBlur: number, cx: number, cy: number, rad: number) {
    void cx;
    void cy;
    const softBlur = new Uint8ClampedArray(input.length);
    gaussianBlur(input, softBlur, w, h, Math.max(0.8, maxBlur * 0.24));

    const fieldSpan = 1 + rad * 6.5;
    const trailGain = 0.58 + rad * 1.1;
    const shutterBias = 0.2 + rad * 0.46;
    const trailSamples = Math.max(12, Math.min(32, Math.round(12 + maxBlur * 0.5)));
    const estimateLuma = (sx: number, sy: number) => {
      const sample = sampleBilinearRGBA(input, w, h, sx, sy);
      return (sample.r * 0.299 + sample.g * 0.587 + sample.b * 0.114) / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const baseLuma = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
        const gx = estimateLuma(x + fieldSpan, y) - estimateLuma(x - fieldSpan, y);
        const gy = estimateLuma(x, y + fieldSpan) - estimateLuma(x, y - fieldSpan);
        const g45 = estimateLuma(x + fieldSpan, y + fieldSpan) - estimateLuma(x - fieldSpan, y - fieldSpan);
        const g135 = estimateLuma(x - fieldSpan, y + fieldSpan) - estimateLuma(x + fieldSpan, y - fieldSpan);
        const gxx = gx * gx + 0.18 * (g45 * g45 + g135 * g135);
        const gyy = gy * gy + 0.18 * (g45 * g45 + g135 * g135);
        const gxy = gx * gy + 0.12 * (g45 * g45 - g135 * g135);
        const tensorTrace = gxx + gyy;
        const tensorRoot = Math.sqrt(Math.max(0, (gxx - gyy) * (gxx - gyy) + 4 * gxy * gxy));
        const coherence = tensorTrace > 1e-5 ? tensorRoot / tensorTrace : 0;
        const axis = 0.5 * Math.atan2(2 * gxy, gxx - gyy + 1e-6);
        let dirX = Math.cos(axis);
        let dirY = Math.sin(axis);
        const ahead = estimateLuma(x + dirX * fieldSpan * 1.8, y + dirY * fieldSpan * 1.8);
        const behind = estimateLuma(x - dirX * fieldSpan * 1.8, y - dirY * fieldSpan * 1.8);
        if (ahead < behind) {
          dirX = -dirX;
          dirY = -dirY;
        }
        const contrast = Math.min(1, Math.hypot(gx, gy) * (2.8 + rad * 3.6));
        const energy = Math.min(1, coherence * 0.72 + contrast * 0.42);
        const trailLength = maxBlur * trailGain * Math.min(1, Math.max(0, 0.08 + energy));
        if (trailLength < 0.35) {
          output[idx] = input[idx];
          output[idx + 1] = input[idx + 1];
          output[idx + 2] = input[idx + 2];
          output[idx + 3] = input[idx + 3];
          continue;
        }

        const lateralSpread = trailLength * (0.04 + (1 - coherence) * 0.08 + rad * 0.04);
        const highlight = Math.max(0, (baseLuma - 0.64) / 0.36);
        let rAcc = toLinearApprox(input[idx]) * 1.15;
        let gAcc = toLinearApprox(input[idx + 1]) * 1.15;
        let bAcc = toLinearApprox(input[idx + 2]) * 1.15;
        let aAcc = input[idx + 3] * 1.15;
        let wt = 1.15;

        for (let i = 0; i < trailSamples; i++) {
          const t = i / Math.max(1, trailSamples - 1);
          const shutterT = Math.pow(t, 0.8 + rad * 1.4);
          const signedOffset = (shutterT * (1 + shutterBias) - shutterBias) * trailLength;
          const wobble = Math.sin((x * 0.037 + y * 0.023) + t * Math.PI * 2.4) * lateralSpread;
          const sampleX = x + dirX * signedOffset - dirY * wobble;
          const sampleY = y + dirY * signedOffset + dirX * wobble;
          const raw = sampleBilinearRGBA(input, w, h, sampleX, sampleY);
          const softened = sampleBilinearRGBA(softBlur, w, h, sampleX, sampleY);
          const trailMix = Math.min(1, 0.18 + t * (0.62 + coherence * 0.2));
          const sampleR = raw.r * (1 - trailMix) + softened.r * trailMix;
          const sampleG = raw.g * (1 - trailMix) + softened.g * trailMix;
          const sampleB = raw.b * (1 - trailMix) + softened.b * trailMix;
          const sampleLuma = (sampleR * 0.299 + sampleG * 0.587 + sampleB * 0.114) / 255;
          const edgeGate = Math.max(0, 1 - Math.abs(sampleLuma - baseLuma) * (2.4 - coherence * 0.8));
          const weight = edgeGate * (0.34 + (1 - Math.abs(t - 0.62)) * 0.66);
          rAcc += toLinearApprox(sampleR) * weight;
          gAcc += toLinearApprox(sampleG) * weight;
          bAcc += toLinearApprox(sampleB) * weight;
          aAcc += raw.a * weight;
          wt += weight;
        }

        const smearR = fromLinearApprox(rAcc / wt);
        const smearG = fromLinearApprox(gAcc / wt);
        const smearB = fromLinearApprox(bAcc / wt);
        const blurMask = Math.min(1, 0.12 + energy * 0.88);
        const glow = highlight * blurMask * (3 + maxBlur * 0.14);
        output[idx] = Math.min(255, input[idx] * (1 - blurMask) + smearR * blurMask + glow);
        output[idx + 1] = Math.min(255, input[idx + 1] * (1 - blurMask) + smearG * blurMask + glow * 0.78);
        output[idx + 2] = Math.min(255, input[idx + 2] * (1 - blurMask) + smearB * blurMask + glow * 0.52);
        output[idx + 3] = aAcc / wt;
      }
    }
  }

  // Field Blur - multiple focus points
  function generateFieldPoints(count: number, pattern: number, seed: number): { x: number; y: number; blur: number; radius: number; twist: number }[] {
    const points: { x: number; y: number; blur: number; radius: number; twist: number }[] = [];
    let randState = (seed >>> 0) ^ 0x9e3779b9;
    const seededRandom = () => {
      randState = (randState * 1664525 + 1013904223) >>> 0;
      return randState / 0xffffffff;
    };
    switch (pattern) {
      case 0: { // Offset lens chart
        const cols = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / cols);
        let idx = 0;
        for (let row = 0; row < rows && idx < count; row++) {
          for (let col = 0; col < cols && idx < count; col++) {
            const x = cols === 1 ? 0.5 : (col + 0.5 + (row & 1 ? 0.16 : -0.16)) / cols;
            const y = rows === 1 ? 0.5 : (row + 0.5) / rows;
            const dx = x - 0.5;
            const dy = y - 0.5;
            const r = Math.min(1, Math.hypot(dx, dy) * 1.8);
            const blur = Math.min(1, 0.18 + r * 0.72);
            const radius = 0.12 + (1 - r) * 0.08;
            points.push({ x, y, blur, radius, twist: Math.atan2(dy, dx) });
            idx++;
          }
        }
        break;
      }
      case 1: { // Aperture ring
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const ring = 0.28 + Math.sin(angle * 2) * 0.04;
          const x = 0.5 + Math.cos(angle) * ring;
          const y = 0.5 + Math.sin(angle) * ring;
          const blur = 0.34 + 0.44 * (0.5 + 0.5 * Math.sin(angle * 1.7 - Math.PI * 0.35));
          const radius = 0.11 + 0.03 * (0.5 + 0.5 * Math.cos(angle * 2.1));
          points.push({ x, y, blur, radius, twist: angle });
        }
        break;
      }
      case 2: { // Focus rail
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const curve = Math.sin(t * Math.PI) * 0.1;
          const x = 0.12 + t * 0.76;
          const y = 0.16 + t * 0.68 + curve * 0.25;
          const blur = 0.08 + 0.82 * Math.pow(Math.sin(t * Math.PI), 1.18);
          const radius = 0.1 + (0.5 - Math.abs(t - 0.5)) * 0.1;
          points.push({ x, y, blur, radius, twist: Math.PI * 0.22 });
        }
        break;
      }
      case 3: { // Optical field
        points.push({ x: 0.5, y: 0.5, blur: 0.04, radius: 0.19, twist: 0 });
        const ring = count - 1;
        for (let i = 0; i < ring; i++) {
          const angle = (i / ring) * Math.PI * 2;
          const ringRadius = 0.34 + Math.sin(angle * 3) * 0.03;
          const x = 0.5 + Math.cos(angle) * ringRadius;
          const y = 0.5 + Math.sin(angle) * ringRadius;
          const blur = 0.58 + 0.28 * (0.5 + 0.5 * Math.sin(angle * 2 - Math.PI * 0.2));
          points.push({ x, y, blur, radius: 0.12, twist: angle + Math.PI * 0.5 });
        }
        break;
      }
      default: {
        for (let i = 0; i < count; i++) {
          const x = seededRandom();
          const y = seededRandom();
          points.push({
            x,
            y,
            blur: 0.16 + seededRandom() * 0.72,
            radius: 0.09 + seededRandom() * 0.1,
            twist: seededRandom() * Math.PI * 2,
          });
        }
      }
    }
    return points;
  }

  function fieldBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, maxBlur: number, numPoints: number, pattern: number, seed: number) {
    const points = generateFieldPoints(numPoints, pattern, seed);
    const softBlur = new Uint8ClampedArray(input.length);
    gaussianBlur(input, softBlur, w, h, Math.max(1, maxBlur * 0.58));
    const lensBlur = new Uint8ClampedArray(input.length);
    defocusBlur(
      input,
      lensBlur,
      w,
      h,
      Math.max(1, maxBlur * 0.9),
      Math.max(12, Math.min(24, Math.round(12 + maxBlur * 0.3))),
      0.64,
      0.24,
    );

    for (let y = 0; y < h; y++) {
      const py = h > 1 ? y / (h - 1) : 0;
      for (let x = 0; x < w; x++) {
        const normX = w > 1 ? x / (w - 1) : 0;
        const normY = py;
        let blurAmount = 0;
        let focusPull = 0;
        let twistField = 0;
        let totalWeight = 0;
        let nearest = Infinity;
        let second = Infinity;
        for (const p of points) {
          const dx = normX - p.x;
          const dy = normY - p.y;
          const dist = Math.hypot(dx, dy);
          const dNorm = dist / Math.max(1e-4, p.radius);
          const weight = Math.exp(-dNorm * dNorm);
          if (dist < nearest) {
            second = nearest;
            nearest = dist;
          } else if (dist < second) {
            second = dist;
          }
          blurAmount += p.blur * weight;
          focusPull += (1 - p.blur) * weight;
          twistField += Math.cos(Math.atan2(dy, dx) - p.twist) * weight;
          totalWeight += weight;
        }

        const baseField = totalWeight > 0 ? blurAmount / totalWeight : 0;
        const focusField = totalWeight > 0 ? focusPull / totalWeight : 0;
        const seam = 1 - Math.min(1, (second - nearest) / 0.16);
        const frameEdge = Math.min(1, Math.hypot(normX - 0.5, normY - 0.5) * 1.75);
        const optical = Math.min(1, Math.max(0, baseField - focusField * 0.32 + seam * 0.22 + frameEdge * 0.08));
        const lensMix = Math.min(1, optical * (0.48 + seam * 0.38 + Math.abs(twistField) * 0.12));
        const idx = (y * w + x) * 4;
        const luma = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
        const highlight = Math.max(0, (luma - 0.68) / 0.32) * lensMix;
        const mixedR = softBlur[idx] * (1 - lensMix) + lensBlur[idx] * lensMix + highlight * (6 + maxBlur * 0.28);
        const mixedG = softBlur[idx + 1] * (1 - lensMix) + lensBlur[idx + 1] * lensMix + highlight * (4 + maxBlur * 0.18);
        const mixedB = softBlur[idx + 2] * (1 - lensMix) + lensBlur[idx + 2] * lensMix + highlight * (2 + maxBlur * 0.12);
        output[idx] = input[idx] * (1 - optical) + mixedR * optical;
        output[idx + 1] = input[idx + 1] * (1 - optical) + mixedG * optical;
        output[idx + 2] = input[idx + 2] * (1 - optical) + mixedB * optical;
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Tilt Shift Blur - miniature/toy effect with controllable angle and transition.
  function tiltShiftBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    maxBlur: number,
    focusPos: number,
    focusW: number,
    angleDeg: number,
    softness: number
  ) {
    const blurred = new Uint8ClampedArray(input.length);
    gaussianBlur(input, blurred, w, h, maxBlur);

    const angleRad = angleDeg * Math.PI / 180;
    const nx = -Math.sin(angleRad);
    const ny = Math.cos(angleRad);
    const focusLine = focusPos - 0.5;
    const soft = Math.max(0.02, softness);
    const halfBand = Math.max(0.01, focusW * 0.5);

    for (let y = 0; y < h; y++) {
      const v = y / Math.max(1, h - 1) - 0.5;
      for (let x = 0; x < w; x++) {
        const u = x / Math.max(1, w - 1) - 0.5;
        const axisDist = Math.abs((u * nx + v * ny) - focusLine);
        const edge = Math.max(0, axisDist - halfBand);
        const t = Math.min(1, edge / soft);
        const blendAmount = t * t * (3 - 2 * t);

        const idx = (y * w + x) * 4;
        output[idx] = input[idx] * (1 - blendAmount) + blurred[idx] * blendAmount;
        output[idx + 1] = input[idx + 1] * (1 - blendAmount) + blurred[idx + 1] * blendAmount;
        output[idx + 2] = input[idx + 2] * (1 - blendAmount) + blurred[idx + 2] * blendAmount;
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Radial Blur - blur radiating from center
  function radialBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, cx: number, cy: number, samples: number, falloff: number = 1) {
    const cX = cx * w, cY = cy * h;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cX, dy = y - cY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const maxD = Math.sqrt(w * w + h * h) / 2;
        const normDist = Math.min(1, dist / (maxD + 0.001));
        const blur = Math.pow(normDist, falloff) * strength;
        const dirX = dist > 0 ? dx / dist : 0, dirY = dist > 0 ? dy / dist : 0;
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        for (let i = 0; i < samples; i++) {
          const t = (i / samples - 0.5) * 2;
          const nx = x - dirX * t * blur;
          const ny = y - dirY * t * blur;
          const sample = sampleBilinearRGBA(input, w, h, nx, ny);
          const weight = 1 - Math.abs(t) * 0.5;
          r += toLinearApprox(sample.r) * weight;
          g += toLinearApprox(sample.g) * weight;
          b += toLinearApprox(sample.b) * weight;
          a += sample.a * weight;
          wt += weight;
        }
        const idx = (y * w + x) * 4;
        output[idx] = fromLinearApprox(r / wt);
        output[idx + 1] = fromLinearApprox(g / wt);
        output[idx + 2] = fromLinearApprox(b / wt);
        output[idx + 3] = a / wt;
      }
    }
  }

  // Zoom Blur - motion blur from zoom effect
  function zoomBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, cx: number, cy: number, samples: number, falloff: number = 1) {
    const cX = cx * w, cY = cy * h;
    const maxD = Math.sqrt(w * w + h * h) / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = cX - x, dy = cY - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const normDist = Math.min(1, dist / (maxD + 0.001));
        const mult = Math.pow(normDist, falloff) * strength * 0.05;
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        for (let i = 0; i < samples; i++) {
          const t = i / samples;
          const nx = x + dx * t * mult;
          const ny = y + dy * t * mult;
          const sample = sampleBilinearRGBA(input, w, h, nx, ny);
          const weight = 1 - t * 0.44;
          r += toLinearApprox(sample.r) * weight;
          g += toLinearApprox(sample.g) * weight;
          b += toLinearApprox(sample.b) * weight;
          a += sample.a * weight;
          wt += weight;
        }
        const idx = (y * w + x) * 4;
        output[idx] = fromLinearApprox(r / wt);
        output[idx + 1] = fromLinearApprox(g / wt);
        output[idx + 2] = fromLinearApprox(b / wt);
        output[idx + 3] = a / wt;
      }
    }
  }

  // Spin Blur - rotational motion blur with controllable radial falloff.
  function spinBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    strength: number,
    amount: number,
    cx: number,
    cy: number,
    samples: number,
    falloff: number
  ) {
    const cX = cx * w, cY = cy * h;
    const maxDist = Math.max(1, Math.min(w, h) * 0.5);
    const intensityGain = Math.min(2.8, Math.max(0.12, 0.24 + (strength / 10) * 0.76));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cX, dy = y - cY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const normDist = Math.min(1, dist / maxDist);
        const localAmount = Math.min(2.4, amount * intensityGain * Math.pow(normDist, Math.max(0.1, falloff)) * 2.2);
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        for (let i = 0; i < samples; i++) {
          const t = (i / samples - 0.5) * 2;
          const newAng = ang + t * localAmount;
          const nx = Math.min(w - 1, Math.max(0, Math.round(cX + Math.cos(newAng) * dist)));
          const ny = Math.min(h - 1, Math.max(0, Math.round(cY + Math.sin(newAng) * dist)));
          const si = (ny * w + nx) * 4;
          const weight = 1 - Math.abs(t) * 0.3;
          r += input[si] * weight; g += input[si + 1] * weight; b += input[si + 2] * weight; a += input[si + 3] * weight; wt += weight;
        }
        const idx = (y * w + x) * 4;
        output[idx] = r / wt; output[idx + 1] = g / wt; output[idx + 2] = b / wt; output[idx + 3] = a / wt;
      }
    }
  }

  // Motion Blur - linear motion blur
  function motionBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, angleDeg: number, samples: number) {
    const rad = angleDeg * Math.PI / 180;
    const dirX = Math.cos(rad), dirY = Math.sin(rad);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        for (let i = 0; i < samples; i++) {
          const t = (i / samples - 0.5) * 2;
          const nx = x + dirX * t * strength;
          const ny = y + dirY * t * strength;
          const sample = sampleBilinearRGBA(input, w, h, nx, ny);
          const weight = 1 - Math.abs(t) * 0.26;
          r += toLinearApprox(sample.r) * weight;
          g += toLinearApprox(sample.g) * weight;
          b += toLinearApprox(sample.b) * weight;
          a += sample.a * weight;
          wt += weight;
        }
        const idx = (y * w + x) * 4;
        output[idx] = fromLinearApprox(r / wt);
        output[idx + 1] = fromLinearApprox(g / wt);
        output[idx + 2] = fromLinearApprox(b / wt);
        output[idx + 3] = a / wt;
      }
    }
  }

  // Directional Blur - one-way motion blur

  // Defocus Blur - disk-style lens defocus with ring and feather control.
  function defocusBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    radius: number,
    samples: number,
    ring: number,
    feather: number
  ) {
    const GOLDEN_ANGLE = 2.399963229728653;
    const sampleCount = Math.max(10, Math.min(48, samples));
    const maxR = Math.max(1, radius);
    const ringBias = Math.min(0.95, Math.max(0.05, ring));
    const edgeSoft = Math.min(0.95, Math.max(0.05, feather));

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let rSum = input[idx] * 0.9;
        let gSum = input[idx + 1] * 0.9;
        let bSum = input[idx + 2] * 0.9;
        let aSum = input[idx + 3] * 0.9;
        let wt = 0.9;

        for (let i = 0; i < sampleCount; i++) {
          const t = (i + 0.5) / sampleCount;
          const radial = Math.sqrt(t);
          const theta = i * GOLDEN_ANGLE;
          const ringPeak = Math.exp(-Math.pow((radial - (0.62 + ringBias * 0.25)) / (0.18 + edgeSoft * 0.2), 2));
          const shapeW = (1 - edgeSoft * radial * 0.45) * (0.7 + ringPeak * ringBias * 1.6);
          const sx = Math.min(w - 1, Math.max(0, Math.round(x + Math.cos(theta) * radial * maxR)));
          const sy = Math.min(h - 1, Math.max(0, Math.round(y + Math.sin(theta) * radial * maxR)));
          const si = (sy * w + sx) * 4;

          rSum += input[si] * shapeW;
          gSum += input[si + 1] * shapeW;
          bSum += input[si + 2] * shapeW;
          aSum += input[si + 3] * shapeW;
          wt += shapeW;
        }

        output[idx] = rSum / wt;
        output[idx + 1] = gSum / wt;
        output[idx + 2] = bSum / wt;
        output[idx + 3] = aSum / wt;
      }
    }
  }

  // Surface Blur - edge-aware smoothing
  function surfaceBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number, thresh: number) {
    const r = Math.max(1, Math.round(radius));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const centerR = input[idx], centerG = input[idx + 1], centerB = input[idx + 2];
        let rSum = 0, gSum = 0, bSum = 0, aSum = 0, wt = 0;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = Math.min(w - 1, Math.max(0, x + dx));
            const ny = Math.min(h - 1, Math.max(0, y + dy));
            const si = (ny * w + nx) * 4;
            const diff = Math.abs(input[si] - centerR) + Math.abs(input[si + 1] - centerG) + Math.abs(input[si + 2] - centerB);
            if (diff < thresh * 3) {
              const weight = 1 - diff / (thresh * 3);
              rSum += input[si] * weight; gSum += input[si + 1] * weight; bSum += input[si + 2] * weight; aSum += input[si + 3] * weight; wt += weight;
            }
          }
        }
        output[idx] = wt > 0 ? rSum / wt : centerR;
        output[idx + 1] = wt > 0 ? gSum / wt : centerG;
        output[idx + 2] = wt > 0 ? bSum / wt : centerB;
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Anisotropic Blur - blur along image structure
  function anisotropicBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, samples: number) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        
        // Calculate gradient using Sobel
        let gx = 0, gy = 0;
        const sobelX = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]];
        const sobelY = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]];
        
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.min(w - 1, Math.max(0, x + dx));
            const ny = Math.min(h - 1, Math.max(0, y + dy));
            const si = (ny * w + nx) * 4;
            const gray = (input[si] + input[si + 1] + input[si + 2]) / 3;
            gx += gray * sobelX[dy + 1][dx + 1];
            gy += gray * sobelY[dy + 1][dx + 1];
          }
        }
        
        // Blur perpendicular to gradient (along edges)
        const gradMag = Math.sqrt(gx * gx + gy * gy);
        let dirX = 0, dirY = 1;
        if (gradMag > 1) {
          dirX = -gy / gradMag;
          dirY = gx / gradMag;
        }
        
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        for (let i = 0; i < samples; i++) {
          const t = (i / samples - 0.5) * 2;
          const offset = t * strength;
          const nx = Math.min(w - 1, Math.max(0, Math.round(x + dirX * offset)));
          const ny = Math.min(h - 1, Math.max(0, Math.round(y + dirY * offset)));
          const si = (ny * w + nx) * 4;
          const weight = 1 - Math.abs(t) * 0.5;
          r += input[si] * weight; g += input[si + 1] * weight; b += input[si + 2] * weight; a += input[si + 3] * weight; wt += weight;
        }
        output[idx] = r / wt; output[idx + 1] = g / wt; output[idx + 2] = b / wt; output[idx + 3] = a / wt;
      }
    }
  }

  // Median Blur - preserves edges while reducing noise
  function medianBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number) {
    const r = Math.max(1, Math.min(6, Math.round(radius / 2.5)));
    const windowSize = (r * 2 + 1) * (r * 2 + 1);
    const half = Math.floor(windowSize / 2) + 1;
    const bins = 64; // 4-level luminance quantization for faster median lookup.
    const hist = new Int32Array(bins);
    const sumR = new Int32Array(bins);
    const sumG = new Int32Array(bins);
    const sumB = new Int32Array(bins);

    const clampX = (x: number) => (x < 0 ? 0 : x >= w ? w - 1 : x);
    const clampY = (y: number) => (y < 0 ? 0 : y >= h ? h - 1 : y);
    const lumaBin = (rr: number, gg: number, bb: number) => {
      const l = (77 * rr + 150 * gg + 29 * bb) >> 8; // 0..255
      return l >> 2; // 0..63
    };

    const addPixel = (x: number, y: number, sign: 1 | -1) => {
      const idx = (y * w + x) * 4;
      const rr = input[idx];
      const gg = input[idx + 1];
      const bb = input[idx + 2];
      const b = lumaBin(rr, gg, bb);
      hist[b] += sign;
      sumR[b] += rr * sign;
      sumG[b] += gg * sign;
      sumB[b] += bb * sign;
    };

    const avgBin = (arr: Int32Array, bin: number, fallback: number) => {
      const count = hist[bin];
      return count > 0 ? arr[bin] / count : fallback;
    };

    for (let y = 0; y < h; y++) {
      hist.fill(0);
      sumR.fill(0);
      sumG.fill(0);
      sumB.fill(0);

      // Build histogram window for x = 0.
      for (let dy = -r; dy <= r; dy++) {
        const sy = clampY(y + dy);
        for (let dx = -r; dx <= r; dx++) {
          const sx = clampX(dx);
          addPixel(sx, sy, 1);
        }
      }

      for (let x = 0; x < w; x++) {
        let acc = 0;
        let midBin = bins - 1;
        for (let b = 0; b < bins; b++) {
          acc += hist[b];
          if (acc >= half) {
            midBin = b;
            break;
          }
        }

        const prevBin = Math.max(0, midBin - 1);
        const nextBin = Math.min(bins - 1, midBin + 1);
        const baseR = avgBin(sumR, midBin, input[(y * w + x) * 4]);
        const baseG = avgBin(sumG, midBin, input[(y * w + x) * 4 + 1]);
        const baseB = avgBin(sumB, midBin, input[(y * w + x) * 4 + 2]);
        const prevR = avgBin(sumR, prevBin, baseR);
        const prevG = avgBin(sumG, prevBin, baseG);
        const prevB = avgBin(sumB, prevBin, baseB);
        const nextR = avgBin(sumR, nextBin, baseR);
        const nextG = avgBin(sumG, nextBin, baseG);
        const nextB = avgBin(sumB, nextBin, baseB);

        const idx = (y * w + x) * 4;
        output[idx] = Math.max(0, Math.min(255, baseR * 0.6 + prevR * 0.2 + nextR * 0.2));
        output[idx + 1] = Math.max(0, Math.min(255, baseG * 0.6 + prevG * 0.2 + nextG * 0.2));
        output[idx + 2] = Math.max(0, Math.min(255, baseB * 0.6 + prevB * 0.2 + nextB * 0.2));
        output[idx + 3] = input[idx + 3];

        // Slide window to x + 1.
        if (x < w - 1) {
          const removeX = clampX(x - r);
          const addX = clampX(x + r + 1);
          for (let dy = -r; dy <= r; dy++) {
            const sy = clampY(y + dy);
            addPixel(removeX, sy, -1);
            addPixel(addX, sy, 1);
          }
        }
      }
    }
  }

  // Kuwahara Blur - artistic/painterly effect (from WebGL/ShaderToy)
  function kuwaharaBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, amount: number, size: number) {
    const intensityGain = Math.max(0.08, amount / 10);
    const r = Math.max(2, Math.round(size * (0.38 + intensityGain * 0.62)));
    const blend = Math.max(0.12, Math.min(1, 0.12 + intensityGain * 0.88));
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // 4 quadrants
        const quadrants = [
          { x1: -r, y1: -r, x2: 0, y2: 0 },
          { x1: 0, y1: -r, x2: r, y2: 0 },
          { x1: -r, y1: 0, x2: 0, y2: r },
          { x1: 0, y1: 0, x2: r, y2: r }
        ];
        
        let minVariance = Infinity;
        let bestR = 0, bestG = 0, bestB = 0;
        
        for (const q of quadrants) {
          let rSum = 0, gSum = 0, bSum = 0;
          let rSq = 0, gSq = 0, bSq = 0;
          let count = 0;
          
          for (let dy = q.y1; dy <= q.y2; dy++) {
            for (let dx = q.x1; dx <= q.x2; dx++) {
              const nx = Math.min(w - 1, Math.max(0, x + dx));
              const ny = Math.min(h - 1, Math.max(0, y + dy));
              const si = (ny * w + nx) * 4;
              rSum += input[si]; gSum += input[si + 1]; bSum += input[si + 2];
              rSq += input[si] * input[si]; gSq += input[si + 1] * input[si + 1]; bSq += input[si + 2] * input[si + 2];
              count++;
            }
          }
          
          const avgR = rSum / count, avgG = gSum / count, avgB = bSum / count;
          const varR = rSq / count - avgR * avgR;
          const varG = gSq / count - avgG * avgG;
          const varB = bSq / count - avgB * avgB;
          const variance = varR + varG + varB;
          
          if (variance < minVariance) {
            minVariance = variance;
            bestR = avgR; bestG = avgG; bestB = avgB;
          }
        }
        
        const idx = (y * w + x) * 4;
        output[idx] = Math.round(input[idx] * (1 - blend) + bestR * blend);
        output[idx + 1] = Math.round(input[idx + 1] * (1 - blend) + bestG * blend);
        output[idx + 2] = Math.round(input[idx + 2] * (1 - blend) + bestB * blend);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Chromatic Aberration - color fringing effect
  function chromaticAberration(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, offset: number, cx: number, cy: number) {
    const cX = cx * w, cY = cy * h;
    const intensityGain = Math.min(2.6, Math.max(0.06, 0.18 + (strength / 10) * 0.82));
    const spread = offset * intensityGain;
    const fringeStrength = Math.min(1, 0.22 + intensityGain * 0.78);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cX, dy = y - cY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const maxD = Math.sqrt(w * w + h * h) / 2;
        const normDist = dist / maxD;
        const amount = normDist * spread;
        const fringe = Math.min(1, normDist * fringeStrength);
        const dirX = dist > 0 ? dx / dist : 0, dirY = dist > 0 ? dy / dist : 0;
        const rx = Math.min(w - 1, Math.max(0, Math.round(x + dirX * amount)));
        const ry = Math.min(h - 1, Math.max(0, Math.round(y + dirY * amount)));
        const bx = Math.min(w - 1, Math.max(0, Math.round(x - dirX * amount)));
        const by = Math.min(h - 1, Math.max(0, Math.round(y - dirY * amount)));
        const idx = (y * w + x) * 4;
        output[idx] = Math.round(input[idx] * (1 - fringe) + input[(ry * w + rx) * 4] * fringe);
        output[idx + 1] = input[idx + 1];
        output[idx + 2] = Math.round(input[idx + 2] * (1 - fringe) + input[(by * w + bx) * 4 + 2] * fringe);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Bloom Blur - glow effect (similar to UnrealBloomPass)
  function bloomBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number, intensity: number, thresh: number) {
    // Extract bright areas
    const bright = new Uint8ClampedArray(input.length);
    for (let i = 0; i < input.length; i += 4) {
      const lum = (input[i] + input[i + 1] + input[i + 2]) / 765;
      if (lum > thresh) {
        const factor = (lum - thresh) / (1 - thresh);
        bright[i] = input[i] * factor;
        bright[i + 1] = input[i + 1] * factor;
        bright[i + 2] = input[i + 2] * factor;
        bright[i + 3] = input[i + 3];
      } else {
        bright[i] = bright[i + 1] = bright[i + 2] = 0;
        bright[i + 3] = input[i + 3];
      }
    }
    
    // Blur bright areas
    const blurred = new Uint8ClampedArray(input.length);
    gaussianBlur(bright, blurred, w, h, radius);
    
    // Additive blend
    for (let i = 0; i < input.length; i += 4) {
      output[i] = Math.min(255, input[i] + blurred[i] * intensity);
      output[i + 1] = Math.min(255, input[i + 1] + blurred[i + 1] * intensity);
      output[i + 2] = Math.min(255, input[i + 2] + blurred[i + 2] * intensity);
      output[i + 3] = input[i + 3];
    }
  }

  // Orton Blur - dreamy photographic glow with contrast retention.
  function ortonBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    radius: number,
    blend: number,
    contrast: number,
    warmth: number
  ) {
    const blurred = new Uint8ClampedArray(input.length);
    gaussianBlur(input, blurred, w, h, Math.max(1, radius * 0.85));
    const blendAmt = Math.min(1, Math.max(0, blend));
    const contrastAmt = Math.min(1, Math.max(0, contrast));
    const warm = Math.min(1, Math.max(0, warmth));

    for (let i = 0; i < input.length; i += 4) {
      const br = input[i] / 255;
      const bg = input[i + 1] / 255;
      const bb = input[i + 2] / 255;

      const lr = blurred[i] / 255;
      const lg = blurred[i + 1] / 255;
      const lb = blurred[i + 2] / 255;

      const screenR = 1 - (1 - br) * (1 - lr);
      const screenG = 1 - (1 - bg) * (1 - lg);
      const screenB = 1 - (1 - bb) * (1 - lb);

      const mulR = br * lr;
      const mulG = bg * lg;
      const mulB = bb * lb;

      let gr = mulR * 0.35 + screenR * 0.65;
      let gg = mulG * 0.35 + screenG * 0.65;
      let gb = mulB * 0.35 + screenB * 0.65;

      const warmLift = warm * 0.22;
      gr = Math.min(1, gr * (1 + warmLift));
      gg = Math.min(1, gg * (1 + warmLift * 0.45));
      gb = Math.min(1, gb * (1 - warmLift * 0.55));

      let rr = br * (1 - blendAmt) + gr * blendAmt;
      let rg = bg * (1 - blendAmt) + gg * blendAmt;
      let rb = bb * (1 - blendAmt) + gb * blendAmt;

      const c = 1 + contrastAmt * 1.3;
      rr = Math.min(1, Math.max(0, (rr - 0.5) * c + 0.5));
      rg = Math.min(1, Math.max(0, (rg - 0.5) * c + 0.5));
      rb = Math.min(1, Math.max(0, (rb - 0.5) * c + 0.5));

      output[i] = rr * 255;
      output[i + 1] = rg * 255;
      output[i + 2] = rb * 255;
      output[i + 3] = input[i + 3];
    }
  }

  // God Rays Blur - volumetric light scattering
  function godRaysBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, cx: number, cy: number, samples: number, exposure: number = 0.3, decay: number = 0.96) {
    const cX = cx * w, cY = cy * h;
    const weight = 0.5;
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        
        let r = 0, g = 0, b = 0;
        let illuminationDecay = 1.0;
        
        const deltaX = (x - cX) / samples * strength * 0.01;
        const deltaY = (y - cY) / samples * strength * 0.01;
        
        let sampleX = x, sampleY = y;
        
        for (let i = 0; i < samples; i++) {
          sampleX -= deltaX;
          sampleY -= deltaY;
          
          const sx = Math.min(w - 1, Math.max(0, Math.round(sampleX)));
          const sy = Math.min(h - 1, Math.max(0, Math.round(sampleY)));
          const si = (sy * w + sx) * 4;
          
          r += input[si] * illuminationDecay * weight;
          g += input[si + 1] * illuminationDecay * weight;
          b += input[si + 2] * illuminationDecay * weight;
          
          illuminationDecay *= decay;
        }
        
        output[idx] = Math.min(255, input[idx] * (1 - exposure) + r * exposure);
        output[idx + 1] = Math.min(255, input[idx + 1] * (1 - exposure) + g * exposure);
        output[idx + 2] = Math.min(255, input[idx + 2] * (1 - exposure) + b * exposure);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Frost Blur - frosted glass effect with noise
  function frostBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, distortion: number, blur: number) {
    // First apply base blur
    const blurred = new Uint8ClampedArray(input.length);
    gaussianBlur(input, blurred, w, h, blur);
    
    // Apply noise-based distortion
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        
        // Pseudo-random noise based on position
        const hash1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const hash2 = Math.sin(x * 78.233 + y * 12.9898) * 43758.5453;
        const dx = (hash1 - Math.floor(hash1) - 0.5) * distortion * 2;
        const dy = (hash2 - Math.floor(hash2) - 0.5) * distortion * 2;
        
        const nx = Math.min(w - 1, Math.max(0, Math.round(x + dx)));
        const ny = Math.min(h - 1, Math.max(0, Math.round(y + dy)));
        const si = (ny * w + nx) * 4;
        
        output[idx] = blurred[si];
        output[idx + 1] = blurred[si + 1];
        output[idx + 2] = blurred[si + 2];
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Echo Blur - trailing/afterimage effect with decay curve.
  function echoBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    echoes: number,
    spacing: number,
    angleDeg: number,
    decay: number
  ) {
    const rad = angleDeg * Math.PI / 180;
    const dirX = Math.cos(rad), dirY = Math.sin(rad);
    const decayClamped = Math.min(0.98, Math.max(0.35, decay));
    
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let r = 0, g = 0, b = 0, a = 0, wt = 0;
        
        for (let e = 0; e < echoes; e++) {
          const offset = e * spacing;
          const nx = Math.min(w - 1, Math.max(0, Math.round(x - dirX * offset)));
          const ny = Math.min(h - 1, Math.max(0, Math.round(y - dirY * offset)));
          const si = (ny * w + nx) * 4;
          
          const weight = Math.pow(decayClamped, e);
          r += input[si] * weight;
          g += input[si + 1] * weight;
          b += input[si + 2] * weight;
          a += input[si + 3] * weight;
          wt += weight;
        }
        
        output[idx] = r / wt;
        output[idx + 1] = g / wt;
        output[idx + 2] = b / wt;
        output[idx + 3] = a / wt;
      }
    }
  }

  // Tensor Blur - local structure-tensor directional smoothing.
  function tensorBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    radius: number,
    streaks: number,
    threshold: number,
    length: number,
    intensity: number,
    chroma: number,
    angleDeg: number,
    sharpness: number
  ) {
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const thresholdLuma = threshold * 255;
    const baseAngle = angleDeg * Math.PI / 180;
    const tapCount = Math.max(3, Math.min(14, Math.round(streaks)));
    const maxSpan = Math.max(4, Math.round(radius * (2.2 + length * 8.2)));
    const anisotropy = 0.2 + length * 1.2;
    const chromaShift = Math.round(chroma * (2 + radius * 0.24));
    const blend = clamp(intensity / 1.35, 0.05, 1);
    const coherence = clamp(sharpness, 0.05, 1);
    const sigma = Math.max(6, 58 - threshold * 34);

    const luma = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        luma[y * w + x] = input[i] * 0.299 + input[i + 1] * 0.587 + input[i + 2] * 0.114;
      }
    }

    const sample = (sx: number, sy: number, c: 0 | 1 | 2) => {
      const nx = Math.max(0, Math.min(w - 1, sx));
      const ny = Math.max(0, Math.min(h - 1, sy));
      return input[(ny * w + nx) * 4 + c];
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const centerLum = luma[y * w + x];
        const gx = luma[y * w + Math.min(w - 1, x + 1)] - luma[y * w + Math.max(0, x - 1)];
        const gy = luma[Math.min(h - 1, y + 1) * w + x] - luma[Math.max(0, y - 1) * w + x];
        const localTheta = Math.atan2(gy, gx) + baseAngle;
        const edgeMag = Math.hypot(gx, gy) / 255;
        const span = Math.round(maxSpan * (0.45 + anisotropy * (0.4 + edgeMag * 0.85)));
        const dirX = Math.cos(localTheta);
        const dirY = Math.sin(localTheta);
        const orthoX = -dirY;
        const orthoY = dirX;
        const highlight = clamp((centerLum - thresholdLuma) / Math.max(1, 255 - thresholdLuma), 0, 1);
        const edgeLift = 0.22 + edgeMag * 1.15;

        let rAcc = input[idx] * 1.3;
        let gAcc = input[idx + 1] * 1.3;
        let bAcc = input[idx + 2] * 1.3;
        let wt = 1.3;

        for (let t = -tapCount; t <= tapCount; t++) {
          if (t === 0) continue;
          const n = t / Math.max(1, tapCount);
          const along = n * span;
          const across = Math.sin(n * Math.PI * 2) * (1 - coherence) * span * 0.35;
          const sx = Math.round(x + dirX * along + orthoX * across);
          const sy = Math.round(y + dirY * along + orthoY * across);
          const sLum = luma[Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))];
          const lumDiff = Math.abs(sLum - centerLum);
          const edgeWeight = Math.exp(-lumDiff / sigma);
          const spatial = Math.exp(-Math.abs(n) * (1.2 + (1 - coherence) * 3.2));
          const wgt = edgeWeight * spatial * (0.7 + edgeLift * 0.55);
          rAcc += sample(sx + chromaShift, sy, 0) * wgt;
          gAcc += sample(sx, sy, 1) * wgt;
          bAcc += sample(sx - chromaShift, sy, 2) * wgt;
          wt += wgt;
        }

        const tr = rAcc / wt;
        const tg = gAcc / wt;
        const tb = bAcc / wt;
        const streakSpan = Math.max(span, Math.round(span * (1.25 + length * 1.5)));
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;
        const streakSamples = tapCount * 2;
        for (let s = 1; s <= streakSamples; s++) {
          const t = s / streakSamples;
          const dist = t * streakSpan;
          const axisWeight = Math.pow(1 - t, 1.15);
          for (let sign = -1; sign <= 1; sign += 2) {
            const sx = Math.round(x + dirX * dist * sign);
            const sy = Math.round(y + dirY * dist * sign);
            const sLum = luma[Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))];
            const lumGate = clamp((sLum - thresholdLuma) / Math.max(1, 255 - thresholdLuma), 0, 1);
            if (lumGate <= 0) continue;
            const wgt = axisWeight * lumGate * (0.35 + edgeLift * 0.9);
            sr += sample(sx + chromaShift, sy, 0) * wgt;
            sg += sample(sx, sy, 1) * wgt;
            sb += sample(sx - chromaShift, sy, 2) * wgt;
            sw += wgt;
          }
        }
        const streakGain = (0.08 + highlight * (0.46 + length * 0.4)) * blend;
        const srOut = sw > 0 ? sr / sw : tr;
        const sgOut = sw > 0 ? sg / sw : tg;
        const sbOut = sw > 0 ? sb / sw : tb;
        const mixR = tr * (1 - streakGain) + srOut * streakGain;
        const mixG = tg * (1 - streakGain) + sgOut * streakGain;
        const mixB = tb * (1 - streakGain) + sbOut * streakGain;
        output[idx] = Math.round(input[idx] * (1 - blend) + mixR * blend);
        output[idx + 1] = Math.round(input[idx + 1] * (1 - blend) + mixG * blend);
        output[idx + 2] = Math.round(input[idx + 2] * (1 - blend) + mixB * blend);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Diffusion Blur - edge-aware iterative diffusion with optional chroma bleed.
  function diffusionBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    radius: number,
    threshold: number,
    stretch: number,
    ghosts: number,
    intensity: number,
    chroma: number,
    angleDeg: number,
    cx: number,
    cy: number
  ) {
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const lumAt = (buf: Uint8ClampedArray, idx: number) => buf[idx] * 0.299 + buf[idx + 1] * 0.587 + buf[idx + 2] * 0.114;
    const sampleIdx = (sx: number, sy: number) => {
      const nx = Math.max(0, Math.min(w - 1, sx));
      const ny = Math.max(0, Math.min(h - 1, sy));
      return (ny * w + nx) * 4;
    };

    const passCount = Math.max(2, Math.min(10, Math.round(ghosts)));
    const radiusPx = Math.max(1, Math.round(radius * (0.28 + stretch * 1.15)));
    const thresholdLuma = threshold * 255;
    const lumSigma = Math.max(8, 70 - threshold * 48);
    const blend = clamp(intensity / 1.2, 0.05, 1);
    const anis = angleDeg * Math.PI / 180;
    const dirX = Math.cos(anis);
    const dirY = Math.sin(anis);
    const centerX = cx * (w - 1);
    const centerY = cy * (h - 1);
    const maxR = Math.max(1, Math.hypot(Math.max(centerX, w - centerX), Math.max(centerY, h - centerY)));

    let src = new Uint8ClampedArray(input);
    let dst = new Uint8ClampedArray(input.length);

    for (let pass = 0; pass < passCount; pass++) {
      const step = Math.max(1, Math.round(radiusPx * (0.45 + pass * 0.32)));
      const tapOffsets = [
        [-step, 0], [step, 0], [0, -step], [0, step],
        [-step, -step], [step, -step], [-step, step], [step, step],
        [Math.round(dirX * step * 1.4), Math.round(dirY * step * 1.4)],
        [Math.round(-dirX * step * 1.4), Math.round(-dirY * step * 1.4)],
      ];

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const baseLum = lumAt(src, idx);
          let rAcc = src[idx] * 1.15;
          let gAcc = src[idx + 1] * 1.15;
          let bAcc = src[idx + 2] * 1.15;
          let wt = 1.15;

          for (let t = 0; t < tapOffsets.length; t++) {
            const ox = tapOffsets[t][0];
            const oy = tapOffsets[t][1];
            if (ox === 0 && oy === 0) continue;
            const sIdx = sampleIdx(x + ox, y + oy);
            const l = lumAt(src, sIdx);
            const lumDiff = Math.abs(l - baseLum);
            const sim = Math.exp(-lumDiff / lumSigma);
            const diag = ox !== 0 && oy !== 0;
            const baseW = diag ? 0.56 : 0.92;
            const passFade = 1 - pass / Math.max(1, passCount + 1);
            const wgt = baseW * sim * (0.65 + passFade * 0.35);
            rAcc += src[sIdx] * wgt;
            gAcc += src[sIdx + 1] * wgt;
            bAcc += src[sIdx + 2] * wgt;
            wt += wgt;
          }

          let nr = rAcc / wt;
          let ng = gAcc / wt;
          let nb = bAcc / wt;

          const radial = Math.hypot(x - centerX, y - centerY) / maxR;
          const edgeLift = clamp((baseLum - thresholdLuma) / Math.max(1, 255 - thresholdLuma), 0, 1);
          const halo = Math.pow(edgeLift, 1.05) * (0.08 + stretch * 0.22) * (0.6 + radial * 0.4) * 255;
          nr = clamp(nr + halo, 0, 255);
          ng = clamp(ng + halo * 0.88, 0, 255);
          nb = clamp(nb + halo * 0.74, 0, 255);

          dst[idx] = nr;
          dst[idx + 1] = ng;
          dst[idx + 2] = nb;
          dst[idx + 3] = src[idx + 3];
        }
      }

      const swap = src;
      src = dst;
      dst = swap;
    }

    const chromaPx = Math.round(chroma * (1 + radius * 0.22));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const rIdx = sampleIdx(x + chromaPx, y);
        const bIdx = sampleIdx(x - chromaPx, y);
        const dr = src[rIdx];
        const dg = src[idx + 1];
        const db = src[bIdx + 2];
        output[idx] = Math.round(input[idx] * (1 - blend) + dr * blend);
        output[idx + 1] = Math.round(input[idx + 1] * (1 - blend) + dg * blend);
        output[idx + 2] = Math.round(input[idx + 2] * (1 - blend) + db * blend);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Shape Blur - aperture-shaped blur using filled kernels instead of contour-only outlines.
  function shapeBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, radius: number, shapeType: number) {
    const r = Math.max(2, radius);
    const step = 1 / Math.max(4, Math.round(r / 2.4));
    const samples: { x: number; y: number; weight: number }[] = [{ x: 0, y: 0, weight: 1.4 }];

    const insideShape = (nx: number, ny: number) => {
      const rr = Math.hypot(nx, ny);
      if (rr > 1.05) return false;
      if (shapeType === 0) {
        const a = Math.atan2(ny, nx);
        const boundary = 0.38 + 0.52 * Math.pow(Math.max(0, Math.cos(a * 5)), 0.65);
        return rr <= boundary;
      }
      if (shapeType === 1) {
        const x = nx * 1.15;
        const y = ny * 1.2;
        const heart = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
        return heart <= 0;
      }
      return Math.abs(nx) <= 0.28 || Math.abs(ny) <= 0.28;
    };

    for (let gy = -1; gy <= 1; gy += step) {
      for (let gx = -1; gx <= 1; gx += step) {
        if (!insideShape(gx, gy)) continue;
        const rr = Math.hypot(gx, gy);
        const weight = 0.18 + Math.pow(Math.max(0, 1 - rr * 0.9), 1.15);
        samples.push({ x: gx * r, y: gy * r, weight });
      }
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let rAcc = 0;
        let gAcc = 0;
        let bAcc = 0;
        let aAcc = 0;
        let wt = 0;

        for (const sample of samples) {
          const px = sampleBilinearRGBA(input, w, h, x + sample.x, y + sample.y);
          rAcc += toLinearApprox(px.r) * sample.weight;
          gAcc += toLinearApprox(px.g) * sample.weight;
          bAcc += toLinearApprox(px.b) * sample.weight;
          aAcc += px.a * sample.weight;
          wt += sample.weight;
        }

        output[idx] = fromLinearApprox(rAcc / wt);
        output[idx + 1] = fromLinearApprox(gAcc / wt);
        output[idx + 2] = fromLinearApprox(bAcc / wt);
        output[idx + 3] = aAcc / wt;
      }
    }
  }

  // Channel Blur - separate blur per RGB channel
  function channelBlur(input: Uint8ClampedArray, output: Uint8ClampedArray, w: number, h: number, strength: number, rBlur: number, gBlur: number, bBlur: number, angleDeg: number) {
    const rBuf = new Uint8ClampedArray(input.length);
    const gBuf = new Uint8ClampedArray(input.length);
    const bBuf = new Uint8ClampedArray(input.length);
    const intensityGain = Math.min(2.8, Math.max(0.08, 0.22 + (strength / 10) * 0.78));
    const rRadius = rBlur * intensityGain;
    const gRadius = gBlur * intensityGain;
    const bRadius = bBlur * intensityGain;

    if (rRadius > 0.35) gaussianBlur(input, rBuf, w, h, Math.max(0.6, rRadius * 0.82));
    else rBuf.set(input);
    if (gRadius > 0.35) gaussianBlur(input, gBuf, w, h, Math.max(0.6, gRadius * 0.8));
    else gBuf.set(input);
    if (bRadius > 0.35) gaussianBlur(input, bBuf, w, h, Math.max(0.6, bRadius * 0.84));
    else bBuf.set(input);

    const rad = angleDeg * Math.PI / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const orthoX = -dirY;
    const orthoY = dirX;
    const maxBlur = Math.max(rRadius, gRadius, bRadius);
    const baseBlend = Math.min(1, maxBlur / 18);
    const highlightShift = 1.05 + intensityGain * 0.95;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const luma = (input[idx] * 0.299 + input[idx + 1] * 0.587 + input[idx + 2] * 0.114) / 255;
        const highlight = Math.max(0, (luma - 0.48) / 0.52);

        const rSample = sampleBilinearRGBA(
          rBuf,
          w,
          h,
          x + dirX * (rRadius * 0.34 + highlight * 1.8 * highlightShift),
          y + dirY * (rRadius * 0.34 + highlight * 1.8 * highlightShift),
        );
        const gSample = sampleBilinearRGBA(
          gBuf,
          w,
          h,
          x + orthoX * (gRadius * 0.12),
          y + orthoY * (gRadius * 0.12),
        );
        const bSample = sampleBilinearRGBA(
          bBuf,
          w,
          h,
          x - dirX * (bRadius * 0.42 + highlight * 2.2 * highlightShift),
          y - dirY * (bRadius * 0.42 + highlight * 2.2 * highlightShift),
        );

        const preserve = 0.12 + (1 - highlight) * 0.18;
        const spectral = Math.min(1, baseBlend * Math.min(1.3, 0.56 + intensityGain * 0.44) * (0.78 + highlight * 0.22));
        output[idx] = Math.round(rSample.r * (1 - preserve) + input[idx] * preserve);
        output[idx + 1] = Math.round((gSample.g * 0.84 + input[idx + 1] * 0.16) * (1 - spectral * 0.08) + input[idx + 1] * spectral * 0.08);
        output[idx + 2] = Math.round(bSample.b * (1 - preserve * 0.55) + input[idx + 2] * preserve * 0.55);
        output[idx + 3] = input[idx + 3];
      }
    }
  }

  // Perona-Malik anisotropic diffusion: iterative PDE smoothing with edge stopping.
  function peronaBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    amount: number,
    iterationsControl: number,
    kappaControl: number,
    stepControl: number,
    blendControl: number,
  ) {
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const iterations = Math.max(1, Math.min(32, Math.round(iterationsControl)));
    const kappa = clamp(kappaControl, 1, 120) * (0.6 + amount * 0.03);
    const kappa2 = kappa * kappa;
    const lambda = clamp(stepControl, 0.02, 0.24);
    const blend = clamp(blendControl, 0.1, 1);

    let src = new Float32Array(input.length);
    let dst = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) src[i] = input[i];

    for (let it = 0; it < iterations; it++) {
      for (let y = 0; y < h; y++) {
        const yn = y > 0 ? y - 1 : y;
        const ys = y < h - 1 ? y + 1 : y;
        for (let x = 0; x < w; x++) {
          const xn = x > 0 ? x - 1 : x;
          const xs = x < w - 1 ? x + 1 : x;
          const idx = (y * w + x) * 4;
          const nIdx = (yn * w + x) * 4;
          const sIdx = (ys * w + x) * 4;
          const wIdx = (y * w + xn) * 4;
          const eIdx = (y * w + xs) * 4;

          for (let c = 0; c < 3; c++) {
            const center = src[idx + c];
            const dN = src[nIdx + c] - center;
            const dS = src[sIdx + c] - center;
            const dW = src[wIdx + c] - center;
            const dE = src[eIdx + c] - center;

            // Exponential conduction: strong smoothing in flat regions, weak near edges.
            const cN = Math.exp(-(dN * dN) / kappa2);
            const cS = Math.exp(-(dS * dS) / kappa2);
            const cW = Math.exp(-(dW * dW) / kappa2);
            const cE = Math.exp(-(dE * dE) / kappa2);

            dst[idx + c] = center + lambda * (cN * dN + cS * dS + cW * dW + cE * dE);
          }
          dst[idx + 3] = src[idx + 3];
        }
      }
      [src, dst] = [dst, src];
    }

    for (let i = 0; i < input.length; i += 4) {
      output[i] = clamp(input[i] * (1 - blend) + src[i] * blend, 0, 255);
      output[i + 1] = clamp(input[i + 1] * (1 - blend) + src[i + 1] * blend, 0, 255);
      output[i + 2] = clamp(input[i + 2] * (1 - blend) + src[i + 2] * blend, 0, 255);
      output[i + 3] = input[i + 3];
    }
  }

  // Haar wavelet smoothing: multiscale low-pass with controllable detail shrinkage.
  function haarBlur(
    input: Uint8ClampedArray,
    output: Uint8ClampedArray,
    w: number,
    h: number,
    amount: number,
    levelsControl: number,
    detailControl: number,
    softControl: number,
    haloControl: number,
    blendControl: number,
  ) {
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const clamp01 = (v: number) => clamp(v, 0, 1);
    const levels = Math.max(1, Math.min(5, Math.round(levelsControl)));
    const detailKeep = clamp01(detailControl);
    const soft = clamp01(softControl);
    const halo = clamp01(haloControl);
    const blend = clamp(blendControl, 0.1, 1);

    let src = new Float32Array(input.length);
    let dst = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) src[i] = input[i];

    const sample = (arr: Float32Array, x: number, y: number, c: number) => {
      const sx = x < 0 ? 0 : x >= w ? w - 1 : x;
      const sy = y < 0 ? 0 : y >= h ? h - 1 : y;
      return arr[(sy * w + sx) * 4 + c];
    };

    for (let level = 0; level < levels; level++) {
      const step = 1 << level;
      const mix = 0.48 + soft * 0.42;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) {
            const a = sample(src, x, y, c);
            const b = sample(src, x + step, y, c);
            const d = sample(src, x, y + step, c);
            const e = sample(src, x + step, y + step, c);
            const ll = (a + b + d + e) * 0.25;
            const detail = a - ll;
            const restored = ll + detail * detailKeep;
            dst[idx + c] = src[idx + c] * (1 - mix) + restored * mix;
          }
          dst[idx + 3] = src[idx + 3];
        }
      }
      [src, dst] = [dst, src];
    }

    const haloScale = halo * (0.35 + amount * 0.015);
    if (haloScale > 1e-4) {
      const haloBuf = new Float32Array(input.length);
      const haloStep = 1 << levels;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) {
            const center = src[idx + c];
            const cross =
              sample(src, x - haloStep, y, c) +
              sample(src, x + haloStep, y, c) +
              sample(src, x, y - haloStep, c) +
              sample(src, x, y + haloStep, c);
            const low = (center + cross * 0.5) / 3;
            haloBuf[idx + c] = Math.max(0, low - center) * haloScale;
          }
        }
      }
      for (let i = 0; i < input.length; i += 4) {
        src[i] += haloBuf[i];
        src[i + 1] += haloBuf[i + 1];
        src[i + 2] += haloBuf[i + 2];
      }
    }

    const quiltAmount = (1 - detailKeep) * (0.08 + soft * 0.18);
    if (quiltAmount > 1e-4) {
      const cell = 1 << levels;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const qx = Math.floor(x / cell) * cell;
          const qy = Math.floor(y / cell) * cell;
          const seamX = 1 - Math.min(1, Math.abs((((x + 0.5) % cell) + cell) % cell - cell * 0.5) / Math.max(1, cell * 0.5));
          const seamY = 1 - Math.min(1, Math.abs((((y + 0.5) % cell) + cell) % cell - cell * 0.5) / Math.max(1, cell * 0.5));
          const seam = Math.max(seamX, seamY);
          for (let c = 0; c < 3; c++) {
            const block =
              sample(src, qx, qy, c) +
              sample(src, qx + cell, qy, c) +
              sample(src, qx, qy + cell, c) +
              sample(src, qx + cell, qy + cell, c);
            const quilt = block * 0.25;
            const mixAmt = quiltAmount * (0.42 + seam * 0.58);
            src[idx + c] = src[idx + c] * (1 - mixAmt) + quilt * mixAmt;
          }
        }
      }
    }

    for (let i = 0; i < input.length; i += 4) {
      output[i] = clamp(input[i] * (1 - blend) + src[i] * blend, 0, 255);
      output[i + 1] = clamp(input[i + 1] * (1 - blend) + src[i + 1] * blend, 0, 255);
      output[i + 2] = clamp(input[i + 2] * (1 - blend) + src[i + 2] * blend, 0, 255);
      output[i + 3] = input[i + 3];
    }
  }

  useEffect(() => {
    if (!uploadedImage || !imageReady || !originalImageRef.current) return;
    const timeout = setTimeout(() => processImage(false), 120);
    return () => clearTimeout(timeout);
  }, [processImage, uploadedImage, imageReady]);

  useEffect(() => {
    if (!uploadedImage || !imageReady) return;
    resetHistory();
  }, [uploadedImage, imageReady, resetHistory]);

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
    setImageReady(false);
    canvasSizeRef.current = null;
    setImageDisplaySize(null);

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
      setImageReady(true);
      setZoom(1);
      setPanX(0);
      setPanY(0);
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

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!processedImage || frameControlsOpen) return;
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.5, Math.min(5, zoom * delta));
    setZoom(newZoom);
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
      detail: 'Rendering full-resolution blur',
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
    link.download = `${blurType}-blur-${Date.now()}.${exportFormat}`;
    link.click();
    updateTaskStatus({
      mode: 'export',
      label: 'Export ready',
      detail: 'Full-resolution file downloaded',
      progress: 100,
    }, 800);
    window.setTimeout(() => URL.revokeObjectURL(dataUrl), 1000);
  };

  const blurTypes: ReadonlyArray<{ id: BlurType; label: string }> = BLUR_EFFECTS;
  const applyBlurType = (nextType: BlurType) => {
    setIsChanging(true);
    if (nextType === 'iris') {
      setIntensity(18);
      setIrisRadius(0.28);
      setQuality(30);
    } else if (nextType === 'field') {
      setIntensity(13);
      setFieldPoints(7);
      setFieldPattern(3);
      setQuality(30);
    } else if (nextType === 'shape') {
      setIntensity(11);
      setShapeType(0);
      setQuality(28);
    } else if (nextType === 'channel') {
      setIntensity(10);
      setChannelR(11);
      setChannelG(4);
      setChannelB(15);
      setAngle(16);
    } else if (nextType === 'halation') {
      setIntensity(9);
      setHalationThreshold(0.72);
      setHalationRadius(42);
      setHalationColor(24);
      setHalationIntensity(0.66);
      setHalationSaturation(0.82);
    } else if (nextType === 'haar') {
      setIntensity(12);
      setHaarLevels(4);
      setHaarDetail(0.16);
      setHaarSoft(0.54);
      setHaarHalo(0.28);
      setHaarBlend(0.86);
      setQuality(26);
    }
    setBlurType(nextType);
    setTimeout(() => setIsChanging(false), 300);
  };
  const blurTypeKeyboardNav = useEffectGridKeyboardNavigation<BlurType>({
    items: blurTypes,
    activeId: blurType,
    onApply: applyBlurType,
    columns: 3,
  });
  const blendModeOptions = EFFECT_BLEND_MODE_OPTIONS;
  const activeBlendIndex = Math.max(0, blendModeOptions.findIndex(({ id }) => id === blendMode));
  const activeBlendLabel = blendModeOptions[activeBlendIndex]?.label ?? 'Normal';
  const seedEnabledBlurTypes = new Set<BlurType>(['field']);
  const isSeedSupported = seedEnabledBlurTypes.has(blurType);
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
  const blurCanvasOverlay = processedImage && imageDisplaySize && !frameControlsOpen ? (() => {
    if (blurType === 'dof' && dofUsePoint) {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={centerX}
          centerY={centerY}
          radius={dofFocusRadius}
          radiusMetric="diagonalHalf"
          minRadius={0.02}
          maxRadius={0.8}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag focus"
          onChange={({ centerX: nextX, centerY: nextY, radius }) => {
            setCenterX(nextX);
            setCenterY(nextY);
            setDofFocusRadius(radius);
          }}
        />
      );
    }

    if (blurType === 'radial' || blurType === 'zoom' || blurType === 'spin') {
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="radial"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={centerX}
          centerY={centerY}
          radius={0.2}
          showRadius={false}
          radiusMetric="min"
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label={blurType === 'spin' ? 'Drag spin center' : blurType === 'zoom' ? 'Drag zoom center' : 'Drag radial center'}
          onChange={({ centerX: nextX, centerY: nextY }) => {
            setCenterX(nextX);
            setCenterY(nextY);
          }}
        />
      );
    }

    if (blurType === 'tiltshift') {
      const normalAngle = ((tiltAngle + 90) % 360 + 360) % 360;
      const normalRad = normalAngle * Math.PI / 180;
      const nextCenterX = Math.max(0, Math.min(1, 0.5 + Math.cos(normalRad) * (focusPosition - 0.5)));
      const nextCenterY = Math.max(0, Math.min(1, 0.5 + Math.sin(normalRad) * (focusPosition - 0.5)));
      return (
        <CanvasControlOverlay
          open={isCanvasOverlayHovered}
          variant="band"
          frameWidth={imageDisplaySize.width}
          frameHeight={imageDisplaySize.height}
          centerX={nextCenterX}
          centerY={nextCenterY}
          radius={focusWidth * 0.5}
          angle={normalAngle}
          radiusMetric="normalized"
          minRadius={0.025}
          maxRadius={0.2}
          accentColor={COLORS.accent}
          fontFamily={FONT}
          fontFeatureSettings={FONT_FEATURES}
          label="Drag focus band"
          onChange={({ centerX: nextX, centerY: nextY, radius, angle }) => {
            const normalizedAngle = ((angle % 360) + 360) % 360;
            const angleRad = normalizedAngle * Math.PI / 180;
            const projection = (nextX - 0.5) * Math.cos(angleRad) + (nextY - 0.5) * Math.sin(angleRad);
            setFocusPosition(Math.max(0, Math.min(1, 0.5 + projection)));
            setFocusWidth(Math.max(0.05, Math.min(0.4, radius * 2)));
            setTiltAngle(((normalizedAngle - 90) % 360 + 360) % 360);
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
      className="absolute inset-0 rounded-squircle-xl overflow-hidden backdrop-blur-[20px] transition-all" 
      style={{ 
        backgroundColor: 'var(--color-panel-bg)', 
        backdropFilter: isChanging ? 'blur(30px) saturate(180%)' : 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: isChanging ? 'blur(30px) saturate(180%)' : 'blur(20px) saturate(180%)',
        border: '1px solid var(--surface-border-soft)',
        transition: 'backdrop-filter 0.3s cubic-bezier(0.34, 1.2, 0.64, 1), -webkit-backdrop-filter 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
      }}
    >
      <canvas ref={canvasRef} className="hidden" />
      <canvas ref={previewCanvasRef} className="hidden" />
      
      <div 
        ref={imageContainerRef}
        className="absolute inset-0 flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing"
        role={!processedImage ? 'button' : undefined}
        tabIndex={processedImage ? -1 : 0}
        aria-label={processedImage ? undefined : 'Upload image for blur tool'}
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
            {blurCanvasOverlay}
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
                    setCompareMode((v) => !v);
                  }}
                  className="w-[40px] h-[40px] rounded-squircle-md transition-all flex items-center justify-center"
                  style={{
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    backgroundColor: COLORS.bg,
                    border: compareMode && !frameControlsOpen ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.38)' : '1px solid var(--surface-border-soft)',
                    color: frameControlsOpen ? COLORS.textMuted : (compareMode ? COLORS.accent : COLORS.text),
                    opacity: frameControlsOpen ? 0.7 : 1,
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
                    if (tool === 'blur') return;
                    onSwitchTool?.(tool);
                  }}
                  className="flex-1 py-[6px] rounded-squircle-md transition-all capitalize"
                  style={{
                    backgroundColor: tool === 'blur' ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' : 'transparent',
                    border: tool === 'blur' ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.3)' : '1px solid transparent',
                    color: tool === 'blur' ? COLORS.accent : 'var(--color-text-muted)',
                    fontFamily: "'Visual', sans-serif",
                    fontWeight: 600,
                    fontSize: '18px',
                    transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                    cursor: tool === 'blur' ? 'default' : 'pointer'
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
            <Upload className="w-[15px] h-[15px]" />
            {uploadedImage ? 'Change Image' : 'Upload Image'}
          </button>
          {/* Type selector — effect name morphs on switch, lightly emphasized */}
          <Collapsible defaultOpen>
            <CollapsibleTrigger className="w-full flex items-center justify-between py-[6px]" title={getBlurEffectDescription(blurType)}>
              <span className="text-balance flex items-center gap-[6px]" style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                Type
                <span className="rounded-squircle-sm px-[6px] py-[2px]" style={{ background: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)', border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.18)' }}>
                  <span style={{ fontFamily: "'Visual', sans-serif", color: COLORS.accent, fontSize: '18px', fontWeight: 600 }}>
                    {blurTypes.find((b) => b.id === blurType)?.label ?? blurType}
                  </span>
                </span>
              </span>
              <ChevronDown className="w-[14px] h-[14px]" style={{ color: COLORS.textMuted }} aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-[6px]">
              <div className="grid grid-cols-3 gap-[4px]">
                {blurTypes.map((t, index) => (
                  <Tooltip key={t.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        ref={(element) => blurTypeKeyboardNav.setButtonRef(index, element)}
                        onClick={() => applyBlurType(t.id)}
                        onFocus={() => blurTypeKeyboardNav.onButtonFocus(index)}
                        onKeyDown={(event) => blurTypeKeyboardNav.onButtonKeyDown(event, index)}
                        data-effect-option="true"
                        aria-label={getBlurEffectDescription(t.id) ? `${t.label}: ${getBlurEffectDescription(t.id)}` : t.label}
                        aria-pressed={blurType === t.id}
                        className="px-[8px] py-[7px] rounded-squircle-sm transition-all text-center truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        style={{
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                          backgroundColor: blurType === t.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)',
                          border: blurType === t.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          opacity: 0.95,
                          color: blurType === t.id ? COLORS.accent : COLORS.text,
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
                        id={`blur-${t.id}`}
                        label={t.label}
                        description={getBlurEffectDescription(t.id) ?? 'Blur effect'}
                        imageSrc={uploadedImage}
                      />
                    </TooltipContent>
                  </Tooltip>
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
                key={blurType}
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
                  <div className="space-y-[12px] rounded-squircle-lg px-[16px] py-[14px]" style={{ backgroundColor: 'var(--panel-soft-bg)', border: '1px solid var(--surface-border-soft)' }}>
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
                            style={{
                              color: COLORS.textMuted,
                            }}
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
                            style={{
                              color: COLORS.textMuted,
                            }}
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
                              setSeedLock((v) => !v);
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
                  {/* Intensity for most effects */}
                  {!['spin', 'chromatic', 'kuwahara'].includes(blurType) && (
                    <CustomSlider label="intensity" value={intensity} onValueChange={setIntensity} min={1} max={40} step={1} />
                  )}
                  
                  {/* Quality samples */}
                  {['dof', 'hexBokeh', 'radial', 'zoom', 'motion', 'spin', 'anisotropic', 'godrays', 'prism', 'defocus'].includes(blurType) && (
                    <CustomSlider label="quality" value={quality} onValueChange={setQuality} min={8} max={48} step={1} />
                  )}
                  
                  {/* Center position */}
                  {['radial', 'zoom', 'spin', 'chromatic', 'godrays', 'diffusion'].includes(blurType) && (
                    <>
                      <CustomSlider label="centerX" value={centerX} onValueChange={setCenterX} min={0} max={1} />
                      <CustomSlider label="centerY" value={centerY} onValueChange={setCenterY} min={0} max={1} />
                    </>
                  )}
                  
                  {/* Radial/Zoom falloff */}
                  {['radial', 'zoom'].includes(blurType) && (
                    <CustomSlider label="falloff" value={radialFalloff} onValueChange={setRadialFalloff} min={0.5} max={2.5} step={0.1} />
                  )}
                  
                  {/* God Rays */}
                  {blurType === 'godrays' && (
                    <>
                      <CustomSlider label="exposure" value={godraysExposure} onValueChange={setGodraysExposure} min={0.1} max={0.8} step={0.02} />
                      <CustomSlider label="decay" value={godraysDecay} onValueChange={setGodraysDecay} min={0.9} max={0.995} step={0.005} />
                    </>
                  )}
                  
                  {/* Prism dispersion */}
                  {blurType === 'prism' && (
                    <CustomSlider label="dispersion" value={prismDispersion} onValueChange={setPrismDispersion} min={0.5} max={2} step={0.05} />
                  )}
                  
                  {/* DOF parameters */}
                  {blurType === 'dof' && (
                <>
                  <div className="flex items-center gap-[8px]">
                    <span style={{ fontFamily: FONT, fontSize: '16px', color: COLORS.textMuted }}>Mode:</span>
                    <button onClick={() => setDofUsePoint(true)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                      style={{ backgroundColor: dofUsePoint ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: dofUsePoint ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: dofUsePoint ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                      Point
                    </button>
                    <button onClick={() => setDofUsePoint(false)} className="px-[8px] py-[4px] rounded-squircle-xs text-[12px]"
                      style={{ backgroundColor: !dofUsePoint ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', border: !dofUsePoint ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)', color: !dofUsePoint ? COLORS.accent : COLORS.text, fontFamily: FONT }}>
                      Luminance
                    </button>
                  </div>
                  {dofUsePoint && (
                    <>
                      {/* Visual focal point picker */}
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '16/10', borderRadius: '8px', overflow: 'hidden', border: `1px solid ${COLORS.border}`, cursor: 'crosshair', backgroundColor: 'oklch(0 0 0 / 0.3)', marginBottom: '4px' }}
                        role="button"
                        tabIndex={0}
                        aria-label="Adjust depth of field focus point"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setCenterX(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
                          setCenterY(Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)));
                        }}
                        onKeyDown={(e) => {
                          const step = e.shiftKey ? 0.05 : 0.02;
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            setCenterX((current) => Math.max(0, current - step));
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            setCenterX((current) => Math.min(1, current + step));
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setCenterY((current) => Math.max(0, current - step));
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setCenterY((current) => Math.min(1, current + step));
                          } else if (e.key === 'Home') {
                            e.preventDefault();
                            setCenterX(0.5);
                            setCenterY(0.5);
                          }
                        }}
                        onMouseMove={(e) => {
                          if (e.buttons === 1) {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setCenterX(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
                            setCenterY(Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)));
                          }
                        }}
                      >
                        {/* Grid lines */}
                        <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(oklch(1 0 0 / 0.06) 1px, transparent 1px), linear-gradient(90deg, oklch(1 0 0 / 0.06) 1px, transparent 1px)', backgroundSize: '33.33% 33.33%' }} />
                        {/* Focus band preview — intentionally softer and slightly oval so it does not imply a hard circular mask */}
                        <div style={{
                          position: 'absolute',
                          left: `${centerX * 100}%`,
                          top: `${centerY * 100}%`,
                          width: `${Math.min(dofFocusRadius * 118, 70)}%`,
                          height: `${Math.min(dofFocusRadius * 98, 58)}%`,
                          transform: 'translate(-50%, -50%)',
                          borderRadius: '45% / 42%',
                          background: 'radial-gradient(ellipse at center, oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.065) 0%, oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.038) 34%, oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.012) 56%, oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0) 72%)',
                          boxShadow: 'inset 0 0 0 1px oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.16)',
                          pointerEvents: 'none',
                        }} />
                        <div style={{
                          position: 'absolute',
                          left: `${centerX * 100}%`,
                          top: `${centerY * 100}%`,
                          width: `${Math.min(dofFocusRadius * 150, 90)}%`,
                          height: `${Math.min(dofFocusRadius * 132, 78)}%`,
                          transform: 'translate(-50%, -50%)',
                          borderRadius: '46% / 44%',
                          boxShadow: 'inset 0 0 0 1px oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.08)',
                          opacity: 0.6,
                          pointerEvents: 'none',
                        }} />
                        {/* Focal point crosshair */}
                        <div style={{ position: 'absolute', left: `${centerX * 100}%`, top: 0, bottom: 0, width: '1px', backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', top: `${centerY * 100}%`, left: 0, right: 0, height: '1px', backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)', pointerEvents: 'none' }} />
                        {/* Center dot */}
                        <div style={{
                          position: 'absolute',
                          left: `${centerX * 100}%`,
                          top: `${centerY * 100}%`,
                          width: '10px',
                          height: '10px',
                          transform: 'translate(-50%, -50%)',
                          borderRadius: '50%',
                          backgroundColor: COLORS.accent,
                          boxShadow: `0 0 8px ${COLORS.accent}`,
                          pointerEvents: 'none',
                        }} />
                        {/* Coordinates label */}
                        <div style={{
                          position: 'absolute',
                          bottom: '4px',
                          right: '6px',
                          fontSize: '12px',
                          fontFamily: FONT,
                          color: COLORS.textMuted,
                          pointerEvents: 'none',
                        }}>
                          {centerX.toFixed(2)} × {centerY.toFixed(2)}
                        </div>
                      </div>
                      <CustomSlider label="sharp radius" value={dofFocusRadius} onValueChange={setDofFocusRadius} min={0.02} max={0.8} step={0.01} />
                    </>
                  )}
                  {!dofUsePoint && (
                    <>
                      <CustomSlider label="focal depth" value={dofFocus} onValueChange={setDofFocus} min={0} max={1} step={0.01} />
                      <CustomSlider label="focus range" value={dofRange} onValueChange={setDofRange} min={0.05} max={0.5} step={0.01} />
                    </>
                  )}
                  <CustomSlider label="f-stop" value={dofAperture} onValueChange={setDofAperture} min={0.1} max={2} step={0.05} />
                  <CustomSlider label="focal length" value={dofFocalLength} onValueChange={setDofFocalLength} min={35} max={200} step={5} />
                  <CustomSlider label="bokeh" value={dofBokeh} onValueChange={setDofBokeh} min={0} max={1} step={0.05} />
                  <CustomSlider label="highlight" value={dofHighlightThreshold} onValueChange={setDofHighlightThreshold} min={0.35} max={0.9} step={0.01} />
                  <CustomSlider label="transition" value={dofTransition} onValueChange={setDofTransition} min={0} max={1} step={0.05} />
                  <CustomSlider label="fringe" value={dofFringe} onValueChange={setDofFringe} min={0} max={0.8} step={0.05} />
                  <CustomSlider label="cat-eye" value={dofCatEye} onValueChange={setDofCatEye} min={0} max={1} step={0.01} />
                  <CustomSlider label="edge guard" value={dofEdgeProtect} onValueChange={setDofEdgeProtect} min={0} max={1} step={0.01} />
                  <CustomSlider label="depth smooth" value={dofDepthSmooth} onValueChange={setDofDepthSmooth} min={0} max={1} step={0.01} />
                  <CustomSlider label="vignette" value={dofVignette} onValueChange={setDofVignette} min={0} max={1} step={0.05} />
                  <CustomSlider label="dither" value={dofDither} onValueChange={setDofDither} min={0} max={1} step={0.05} />
                </>
              )}
              
              {/* Highlight boost for hexBokeh */}
              {blurType === 'hexBokeh' && (
                <CustomSlider label="highlight" value={highlightBoost} onValueChange={setHighlightBoost} min={1} max={4} step={0.1} />
              )}
              
              {/* Gaussian sigma & quality */}
              {blurType === 'gaussian' && (
                <>
                  <CustomSlider label="sigma" value={gaussianSigma} onValueChange={setGaussianSigma} min={0.5} max={3} step={0.1} />
                  <CustomSlider label="quality" value={gaussianQuality} onValueChange={setGaussianQuality} min={1} max={5} step={1} />
                </>
              )}
              
              {/* Lens blur professional parameters */}
              {blurType === 'lens' && (
                <>
                  {/* Iris Shape */}
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>Iris Blades</Label>
                    <div className="grid grid-cols-5 gap-[3px]">
                      {[3, 5, 6, 8, 12].map(blades => (
                        <button key={blades} onClick={() => setLensBlades(blades)}
                          className="px-[4px] py-[5px] rounded-squircle-xs transition-all text-[12px]"
                        style={{ 
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                          backgroundColor: lensBlades === blades ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', 
                          border: lensBlades === blades ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                          opacity: 0.95,
                          color: lensBlades === blades ? COLORS.accent : COLORS.text, 
                          fontFamily: FONT, 
                          fontFeatureSettings: FONT_FEATURES 
                        }}>
                          {blades}
                        </button>
                      ))}
                    </div>
                  </div>
                  
                  {/* Highlights (bokeh power) */}
                  <CustomSlider label="highlights" value={lensHighlights} onValueChange={setLensHighlights} min={0} max={1} step={0.05} />
                  
                  {/* Rotation */}
                  <CustomSlider label="angle" value={lensAngle} onValueChange={setLensAngle} min={0} max={360} step={1} />
                  
                  {/* Anamorphic stretch */}
                  <CustomSlider label="anamorphic" value={lensAnamorphic} onValueChange={setLensAnamorphic} min={-1} max={1} step={0.05} />
                  
                  {/* Curvature (shape) */}
                  <CustomSlider label="curvature" value={lensCurvature} onValueChange={setLensCurvature} min={-1} max={1} step={0.05} />
                  
                  {/* Gamma */}
                  <CustomSlider label="gamma" value={lensGamma} onValueChange={setLensGamma} min={0.5} max={2} step={0.05} />
                  
                  {/* Feather (edge softness) */}
                  <CustomSlider label="feather" value={lensFeather} onValueChange={setLensFeather} min={0} max={0.5} step={0.02} />
                </>
              )}
              
              {/* Angle */}
                  {['motion', 'echo', 'prism', 'diffusion'].includes(blurType) && (
                    <CustomSlider label="angle" value={angle} onValueChange={setAngle} min={0} max={360} step={1} />
                  )}
              
              {/* Spin amount */}
              {blurType === 'spin' && (
                <>
                  <CustomSlider label="spin" value={spinAmount} onValueChange={setSpinAmount} min={0} max={0.5} />
                  <CustomSlider label="falloff" value={spinFalloff} onValueChange={setSpinFalloff} min={0.2} max={2.5} step={0.05} />
                </>
              )}
              
              {/* Tilt shift */}
              {blurType === 'tiltshift' && (
                <>
                  <CustomSlider label="focusPos" value={focusPosition} onValueChange={setFocusPosition} min={0} max={1} />
                  <CustomSlider label="focusWidth" value={focusWidth} onValueChange={setFocusWidth} min={0.05} max={0.4} />
                  <CustomSlider label="angle" value={tiltAngle} onValueChange={setTiltAngle} min={0} max={360} step={1} />
                  <CustomSlider label="softness" value={tiltSoftness} onValueChange={setTiltSoftness} min={0.05} max={0.5} step={0.01} />
                </>
              )}
              
              {/* Field blur */}
              {blurType === 'field' && (
                <>
                  <CustomSlider label="points" value={fieldPoints} onValueChange={setFieldPoints} min={2} max={8} step={1} />
                  <div className="space-y-[6px]">
                    <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>Pattern</Label>
                    <div className="grid grid-cols-4 gap-[3px]">
                      {[{ id: 0, label: 'Grid' }, { id: 1, label: 'Circle' }, { id: 2, label: 'Diag' }, { id: 3, label: 'Radial' }].map(p => (
                        <button key={p.id} onClick={() => setFieldPattern(p.id)}
                          className="px-[4px] py-[5px] rounded-squircle-xs transition-all text-[12px]"
                          style={{ 
                            backgroundColor: fieldPattern === p.id ? 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.25)' : 'var(--panel-hover-strong-bg)', 
                            border: fieldPattern === p.id ? '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)' : '1px solid var(--surface-border-strong)',
                            color: fieldPattern === p.id ? COLORS.accent : COLORS.text, 
                            fontFamily: FONT, 
                            fontFeatureSettings: FONT_FEATURES,
                            transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)'
                          }}>
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              
              {/* Chromatic */}
              {blurType === 'chromatic' && (
                <CustomSlider label="offset" value={chromaticOffset} onValueChange={setChromaticOffset} min={0} max={25} step={1} />
              )}
              
              {/* Surface threshold */}
              {blurType === 'surface' && (
                <CustomSlider label="threshold" value={threshold} onValueChange={setThreshold} min={5} max={50} step={1} />
              )}
              {blurType === 'defocus' && (
                <>
                  <CustomSlider label="ring" value={defocusRing} onValueChange={setDefocusRing} min={0.05} max={0.95} step={0.01} />
                  <CustomSlider label="feather" value={defocusFeather} onValueChange={setDefocusFeather} min={0.05} max={0.95} step={0.01} />
                </>
              )}
              
              {/* Shutter radius */}
              {blurType === 'iris' && (
                <CustomSlider label="track radius" value={irisRadius} onValueChange={setIrisRadius} min={0.1} max={0.5} />
              )}
              
              {/* Bloom */}
              {blurType === 'bloom' && (
                <>
                  <CustomSlider label="glow" value={bloomIntensity} onValueChange={setBloomIntensity} min={0.5} max={3} step={0.1} />
                  <CustomSlider label="threshold" value={bloomThreshold} onValueChange={setBloomThreshold} min={0.2} max={0.9} step={0.05} />
                </>
              )}

              {/* Orton */}
              {blurType === 'orton' && (
                <>
                  <CustomSlider label="blend" value={ortonBlend} onValueChange={setOrtonBlend} min={0} max={1} step={0.01} />
                  <CustomSlider label="contrast" value={ortonContrast} onValueChange={setOrtonContrast} min={0} max={1} step={0.01} />
                  <CustomSlider label="warmth" value={ortonWarmth} onValueChange={setOrtonWarmth} min={0} max={1} step={0.01} />
                </>
              )}
              
              {/* Echo */}
              {blurType === 'echo' && (
                <>
                  <CustomSlider label="echoes" value={echoCount} onValueChange={setEchoCount} min={2} max={12} step={1} />
                  <CustomSlider label="decay" value={echoDecay} onValueChange={setEchoDecay} min={0.35} max={0.98} step={0.01} />
                </>
              )}
              
              {/* Frost */}
              {blurType === 'frost' && (
                <CustomSlider label="distort" value={frostDistort} onValueChange={setFrostDistort} min={1} max={20} step={1} />
              )}
              
              {/* Kuwahara */}
              {blurType === 'kuwahara' && (
                <CustomSlider label="size" value={kuwaharaSize} onValueChange={setKuwaharaSize} min={2} max={8} step={1} />
              )}
              
              {/* Tensor */}
              {blurType === 'tensor' && (
                <>
                  <CustomSlider label="taps" value={glintStreaks} onValueChange={setGlintStreaks} min={3} max={12} step={1} />
                  <CustomSlider label="edge gate" value={glintThreshold} onValueChange={setGlintThreshold} min={0.4} max={0.95} step={0.05} />
                  <CustomSlider label="anisotropy" value={glintLength} onValueChange={setGlintLength} min={0.2} max={1} step={0.1} />
                  <CustomSlider label="blend" value={glintIntensity} onValueChange={setGlintIntensity} min={0.05} max={1.8} step={0.05} />
                  <CustomSlider label="chroma bleed" value={glintChroma} onValueChange={setGlintChroma} min={0} max={0.8} step={0.02} />
                  <CustomSlider label="orientation" value={glintAngle} onValueChange={setGlintAngle} min={0} max={360} step={1} />
                  <CustomSlider label="coherence" value={glintSharpness} onValueChange={setGlintSharpness} min={0.05} max={1} step={0.01} />
                </>
              )}

              {blurType === 'diffusion' && (
                <>
                  <CustomSlider label="threshold" value={flareThreshold} onValueChange={setFlareThreshold} min={0.35} max={0.9} step={0.01} />
                  <CustomSlider label="radius" value={flareStretch} onValueChange={setFlareStretch} min={0.2} max={1.4} step={0.02} />
                  <CustomSlider label="passes" value={flareGhosts} onValueChange={setFlareGhosts} min={2} max={10} step={1} />
                  <CustomSlider label="blend" value={flareIntensity} onValueChange={setFlareIntensity} min={0.1} max={1.8} step={0.05} />
                  <CustomSlider label="chroma" value={flareChroma} onValueChange={setFlareChroma} min={0} max={0.8} step={0.02} />
                </>
              )}
              
              {/* Shape */}
              {blurType === 'shape' && (
                <div className="space-y-[6px]">
                  <Label style={{ fontFamily: FONT, color: COLORS.accent, fontSize: '16px', fontFeatureSettings: FONT_FEATURES }}>Shape</Label>
                  <div className="flex gap-[4px]">
                    {[{ id: 0, label: 'Star' }, { id: 1, label: 'Heart' }, { id: 2, label: 'Cross' }].map(s => (
                      <button key={s.id} onClick={() => setShapeType(s.id)}
                        className="flex-1 px-[8px] py-[6px] rounded-squircle-sm transition-all text-[12px]"
                        style={{ 
                          transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)',
                          backgroundColor: shapeType === s.id ? COLORS.accent : 'var(--panel-hover-strong-bg)', 
                          border: shapeType === s.id ? 'none' : '1px solid var(--surface-border-strong)',
                          color: shapeType === s.id ? COLORS.bg : COLORS.text, 
                          fontFamily: FONT, 
                          fontFeatureSettings: FONT_FEATURES 
                        }}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Channel */}
              {blurType === 'channel' && (
                <>
                  <CustomSlider label="red" value={channelR} onValueChange={setChannelR} min={0} max={20} step={1} />
                  <CustomSlider label="green" value={channelG} onValueChange={setChannelG} min={0} max={20} step={1} />
                  <CustomSlider label="blue" value={channelB} onValueChange={setChannelB} min={0} max={20} step={1} />
                </>
              )}
              {blurType === 'halation' && (
                <>
                  <CustomSlider label="threshold" value={halationThreshold} onValueChange={setHalationThreshold} min={0.3} max={0.95} step={0.01} />
                  <CustomSlider label="radius" value={halationRadius} onValueChange={setHalationRadius} min={5} max={80} step={1} />
                  <CustomSlider label="color warmth" value={halationColor} onValueChange={setHalationColor} min={0} max={40} step={1} />
                  <CustomSlider label="intensity" value={halationIntensity} onValueChange={setHalationIntensity} min={0.1} max={1} step={0.05} />
                  <CustomSlider label="saturation" value={halationSaturation} onValueChange={setHalationSaturation} min={0} max={1} step={0.05} />
                </>
              )}
              {blurType === 'perona' && (
                <>
                  <CustomSlider label="iterations" value={peronaIterations} onValueChange={setPeronaIterations} min={4} max={24} step={1} />
                  <CustomSlider label="kappa" value={peronaKappa} onValueChange={setPeronaKappa} min={6} max={90} step={1} />
                  <CustomSlider label="time step" value={peronaStep} onValueChange={setPeronaStep} min={0.05} max={0.24} step={0.01} />
                  <CustomSlider label="blend" value={peronaBlend} onValueChange={setPeronaBlend} min={0.2} max={1} step={0.01} />
                </>
              )}
              {blurType === 'haar' && (
                <>
                  <CustomSlider label="levels" value={haarLevels} onValueChange={setHaarLevels} min={1} max={5} step={1} />
                  <CustomSlider label="detail keep" value={haarDetail} onValueChange={setHaarDetail} min={0} max={1} step={0.01} />
                  <CustomSlider label="softness" value={haarSoft} onValueChange={setHaarSoft} min={0} max={1} step={0.01} />
                  <CustomSlider label="halo" value={haarHalo} onValueChange={setHaarHalo} min={0} max={1} step={0.01} />
                  <CustomSlider label="blend" value={haarBlend} onValueChange={setHaarBlend} min={0.1} max={1} step={0.01} />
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
                      fontFeatureSettings: FONT_FEATURES,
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
                      fontFeatureSettings: FONT_FEATURES,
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

      {!panelOpen && (
        <motion.button type="button" aria-label="Show settings panel" title="Show settings panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPanelOpen(true)}
          className="absolute right-[14px] top-[14px] p-[12px] rounded-squircle-lg shadow-lg transition-all z-20"
          style={{ transition: 'all 0.3s cubic-bezier(0.34, 1.2, 0.64, 1)', backgroundColor: COLORS.bg }}>
          <PanelRightOpen className="w-[20px] h-[20px]" style={{ color: COLORS.text }} aria-hidden />
        </motion.button>
      )}
    </div>
  );
}
