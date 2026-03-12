const modules = import.meta.glob('./effects/*.glsl', {
  eager: true,
  import: 'default',
  query: '?raw',
}) as Record<string, string>;

const effectEntrySources: Record<string, string> = {};

for (const [path, source] of Object.entries(modules)) {
  const file = path.split('/').pop();
  if (!file || !file.endsWith('.glsl')) continue;
  const effectName = file.slice(0, -'.glsl'.length);
  effectEntrySources[effectName] = source;
}

const EFFECT_FILE_BY_ID: Record<string, string> = {
  neonflow: 'neon-flow',
  plasma: 'plasma',
  gradient: 'gradient',
  chladni: 'chladni',
  caustic: 'caustic',
  reactor: 'reactor',
  inversion: 'inversion',
  ramp: 'ramp',
  haloring: 'halo-ring',
  xorfield: 'xor-field',
  sunveil: 'sun-veil',
  polaris: 'polaris',
  flarecore: 'flare-core',
  interference: 'interference',
  facet: 'facet',
  ripple: 'ripple',
  trifold: 'tri-fold',
  petalgrid: 'petal-grid',
  cellmarch: 'cell-march',
  polarloom: 'polar-loom',
  skylume: 'sky-lume',
  spectra: 'spectra',
  boxray: 'box-ray',
  vertex: 'vertex',
  helix: 'helix',
  orbital: 'orbital',
  monopolar: 'mono-polar',
  fragments: 'fragments',
  arcloop: 'arc-loop',
  pulsebleed: 'pulse-bleed',
  swirlstack: 'swirl-stack',
  waveblend: 'wave-blend',
  bleedfield: 'bleed-field',
  gyroid: 'gyroid',
  fluxion: 'fluxion',
  relief: 'relief',
  lattice: 'lattice',
  wavefield: 'wave-field',
  diamondscope: 'diamond-scope',
  strata: 'strata',
  harmonic: 'harmonic',
  intersect: 'intersect',
};

export function getNovaEffectEntrySource(effectName: string): string | null {
  const file = EFFECT_FILE_BY_ID[effectName] ?? effectName;
  return effectEntrySources[file] ?? null;
}

export const NOVA_EFFECT_ENTRY_SOURCE_COUNT = Object.keys(effectEntrySources).length;
