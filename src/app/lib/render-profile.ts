export type RenderTier = 'high' | 'balanced' | 'low';

export interface RenderProfile {
  tier: RenderTier;
  supportsCanvasFilter: boolean;
  supportsWebGL: boolean;
  prefersReducedMotion: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number | null;
  previewPixelBudget: number;
  previewScale: number;
  gpuRetryBaseMs: number;
}

export function getInteractiveCanvasDpr(maxDpr = 2): number {
  if (typeof window === 'undefined') return 1;
  const profile = getRenderProfile();
  const tierCap = profile.tier === 'low'
    ? 1
    : profile.tier === 'balanced'
      ? 1.35
      : 1.7;
  const reducedMotionCap = profile.prefersReducedMotion ? Math.min(tierCap, 1.2) : tierCap;
  return clamp(Math.min(window.devicePixelRatio || 1, maxDpr, reducedMotionCap), 1, maxDpr);
}

export interface AdaptivePreviewSizeInput {
  sourceWidth: number;
  sourceHeight: number;
  containerMax: number;
  dpr: number;
  profile: RenderProfile;
  minEdge?: number;
  edgeBoost?: number;
}

let cachedProfile: RenderProfile | null = null;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function detectCanvasFilterSupport(): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  return !!ctx && typeof ctx.filter === 'string';
}

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
  return !!gl;
}

export function getRenderProfile(): RenderProfile {
  if (cachedProfile) return cachedProfile;

  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { deviceMemory?: number })
    : null;

  const prefersReducedMotion = typeof window !== 'undefined'
    ? !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    : false;

  const threads = nav?.hardwareConcurrency ?? null;
  const memory = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null;
  const ua = nav?.userAgent ?? '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  let score = 0;
  if (typeof threads === 'number') {
    if (threads <= 4) score -= 2;
    else if (threads <= 6) score -= 1;
    else if (threads >= 12) score += 1;
  }
  if (typeof memory === 'number') {
    if (memory <= 4) score -= 2;
    else if (memory <= 6) score -= 1;
    else if (memory >= 8) score += 1;
  }
  if (isMobile) score -= 1;
  if (prefersReducedMotion) score -= 1;

  const tier: RenderTier = score <= -2 ? 'low' : score <= 1 ? 'balanced' : 'high';

  const supportsCanvasFilter = detectCanvasFilterSupport();
  const supportsWebGL = detectWebGLSupport();

  const previewPixelBudget = tier === 'low'
    ? 1_100_000
    : tier === 'balanced'
      ? 1_700_000
      : 2_500_000;

  const previewScale = tier === 'low'
    ? 0.82
    : tier === 'balanced'
      ? 0.94
      : 1;

  const gpuRetryBaseMs = tier === 'low'
    ? 4200
    : tier === 'balanced'
      ? 2600
      : 1700;

  cachedProfile = {
    tier,
    supportsCanvasFilter,
    supportsWebGL,
    prefersReducedMotion,
    deviceMemoryGb: memory,
    hardwareConcurrency: threads,
    previewPixelBudget,
    previewScale,
    gpuRetryBaseMs,
  };

  return cachedProfile;
}

export function getAdaptivePreviewSize({
  sourceWidth,
  sourceHeight,
  containerMax,
  dpr,
  profile,
  minEdge = 900,
  edgeBoost = 1.15,
}: AdaptivePreviewSizeInput): { width: number; height: number; scale: number; targetEdge: number } {
  const srcW = Math.max(1, sourceWidth);
  const srcH = Math.max(1, sourceHeight);
  const sourcePixels = srcW * srcH;
  const sourceEdge = Math.max(srcW, srcH);

  const targetEdge = Math.max(minEdge, Math.round(containerMax * Math.max(1, dpr) * edgeBoost * profile.previewScale));
  const edgeScale = Math.min(1, targetEdge / sourceEdge);
  const pixelScale = Math.min(1, Math.sqrt(profile.previewPixelBudget / Math.max(1, sourcePixels)));
  const scale = clamp(Math.min(edgeScale, pixelScale), 0.1, 1);

  return {
    width: Math.max(1, Math.floor(srcW * scale)),
    height: Math.max(1, Math.floor(srcH * scale)),
    scale,
    targetEdge,
  };
}

export function getProgressivePreviewSize({
  baseWidth,
  baseHeight,
  profile,
  minEdge = 420,
  strength,
}: {
  baseWidth: number;
  baseHeight: number;
  profile: RenderProfile;
  minEdge?: number;
  strength?: number;
}): { width: number; height: number; scale: number } {
  const factor = strength ?? (
    profile.tier === 'low'
      ? 0.58
      : profile.tier === 'balanced'
        ? 0.66
        : 0.74
  );
  const safeScale = clamp(factor, 0.38, 0.9);
  const width = Math.max(minEdge, Math.round(baseWidth * safeScale));
  const height = Math.max(1, Math.round(baseHeight * safeScale));
  return {
    width,
    height,
    scale: width / Math.max(1, baseWidth),
  };
}
