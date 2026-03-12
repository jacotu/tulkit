import type { BlurEffect, ColorEffect, WarpEffect } from './effect-catalog';
import { BLUR_EFFECTS, COLOR_EFFECTS, WARP_EFFECTS } from './effect-catalog';

const BLUR_IDS = new Set<BlurEffect>(BLUR_EFFECTS.map((effect) => effect.id));
const WARP_IDS = new Set<WarpEffect>(WARP_EFFECTS.map((effect) => effect.id));
const COLOR_IDS = new Set<ColorEffect>(COLOR_EFFECTS.map((effect) => effect.id));

const LEGACY_BLUR_TYPE_MAP: Record<string, BlurEffect> = {
  bilateral: 'defocus',
  spectralBloom: 'perona',
  nebula: 'perona',
  velocitySmear: 'haar',
  comet: 'haar',
  caustic: 'tensor',
  glint: 'tensor',
  flare: 'diffusion',
};

const LEGACY_WARP_TYPE_MAP: Record<string, WarpEffect> = {
  bulge: 'cubify',
  lego: 'brick',
  pinch: 'dent',
  barrel: 'prism',
  pinwheel: 'slit',
  spiral: 'eddy',
  tunnel: 'runnel',
  orbit: 'slit',
  helix: 'loom',
  morph: 'depth',
  rift: 'fracture',
  coil: 'eddy',
  weave: 'loom',
  twine: 'zipper',
  drift: 'runnel',
  pulse: 'depth',
  vortex: 'magnet',
  gyre: 'slit',
  knot: 'eddy',
  chisel: 'terrace',
  ribbon: 'scanner',
  phase: 'depth',
  flux: 'magnet',
  pleat: 'magnet',
};

const LEGACY_COLOR_TYPE_MAP: Record<string, ColorEffect> = {
  voronoi: 'glyphic',
  liquidChroma: 'nebula',
  fluidMorph: 'mercury',
  pixelStretch: 'mirage',
  chromaticWarp: 'opal',
  dataGlitch: 'cinema',
  hueVortex: 'nebula',
  refraction: 'haze',
  spectralEtch: 'glyphic',
  petrochrome: 'oxide',
  diffraction: 'opal',
  xenonBleed: 'plasma',
  enamelMelt: 'saffron',
  topoWire: 'glyphic',
  quantumTiles: 'cinema',
  velvetNoir: 'haze',
  risoheat: 'saffron',
  anodic: 'mercury',
  cyanotype: 'haze',
  infrared: 'toxic',
  velvia: 'cinema',
  monolith: 'oxide',
  spectrine: 'opal',
  acidwash: 'toxic',
  vapor: 'haze',
  ember: 'plasma',
  prismata: 'glyphic',
  silkscreen: 'saffron',
  mandelbrot: 'isophote',
  riemann: 'eigenmap',
  laguerre: 'crossProcess',
  chebyshev: 'splitToning',
  bessel: 'filmLut',
  laplace: 'isophote',
  moire: 'glyphic',
  reaction: 'nebula',
  harmonic: 'ultravox',
};

export const clampSeedToFourDigits = (value: number) => {
  const rounded = Math.floor(Number.isFinite(value) ? value : 1337);
  return Math.max(1000, Math.min(9999, rounded));
};

export const normalizeBlurPresetType = (value: unknown): BlurEffect => {
  const raw = typeof value === 'string' ? value : 'dof';
  const mapped = LEGACY_BLUR_TYPE_MAP[raw] ?? raw;
  return BLUR_IDS.has(mapped as BlurEffect) ? (mapped as BlurEffect) : 'dof';
};

export const normalizeWarpPresetType = (value: unknown): WarpEffect => {
  const raw = typeof value === 'string' ? value : 'pageFold';
  const mapped = LEGACY_WARP_TYPE_MAP[raw] ?? raw;
  return WARP_IDS.has(mapped as WarpEffect) ? (mapped as WarpEffect) : 'pageFold';
};

export const normalizeColorPresetType = (value: unknown): ColorEffect => {
  const raw = typeof value === 'string' ? value : 'kaleidoscope';
  const mapped = LEGACY_COLOR_TYPE_MAP[raw] ?? raw;
  return COLOR_IDS.has(mapped as ColorEffect) ? (mapped as ColorEffect) : 'kaleidoscope';
};
