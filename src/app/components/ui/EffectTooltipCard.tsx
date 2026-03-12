import { useEffect, useMemo, useRef } from 'react';
import rasterDemoImage from '../../../assets/e1f9e603598fa5ad1f54d703528af62a778c41ac.png';

type EffectTooltipCardProps = {
  id: string;
  label: string;
  description: string;
  imageSrc?: string | null;
  showPreview?: boolean;
};

const PREVIEW_DISPLAY_WIDTH = 220;
const PREVIEW_DISPLAY_HEIGHT = 186;
const PREVIEW_RENDER_SCALE = 2;
const PREVIEW_WIDTH = PREVIEW_DISPLAY_WIDTH * PREVIEW_RENDER_SCALE;
const PREVIEW_HEIGHT = PREVIEW_DISPLAY_HEIGHT * PREVIEW_RENDER_SCALE;
const PREVIEW_SPLIT = Math.round(PREVIEW_WIDTH * 0.49);

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const hashString = (input: string) => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return Math.abs(hash >>> 0);
};

const parseId = (id: string) => {
  const splitAt = id.indexOf('-');
  if (splitAt === -1) return { scope: 'generic', effect: id.toLowerCase() };
  return {
    scope: id.slice(0, splitAt).toLowerCase(),
    effect: id.slice(splitAt + 1).toLowerCase(),
  };
};

const titleCaseLabel = (raw: string) => {
  const acronyms = new Set(['dof', 'rgb', 'cmyk', 'fx', 'uv', 'hdr']);
  return raw.replace(/[A-Za-z0-9]+/g, (word) => {
    const clean = word.toLowerCase();
    if (acronyms.has(clean)) return clean.toUpperCase();
    if (/^[A-Z0-9]{2,}$/.test(word)) return word;
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  });
};

const sampleBilinear = (
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  minX = 0,
) => {
  const clampedX = clamp(x, minX, width - 1);
  const clampedY = clamp(y, 0, height - 1);
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = clampedX - x0;
  const ty = clampedY - y0;
  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const r = lerp(lerp(source[i00], source[i10], tx), lerp(source[i01], source[i11], tx), ty);
  const g = lerp(lerp(source[i00 + 1], source[i10 + 1], tx), lerp(source[i01 + 1], source[i11 + 1], tx), ty);
  const b = lerp(lerp(source[i00 + 2], source[i10 + 2], tx), lerp(source[i01 + 2], source[i11 + 2], tx), ty);
  return [r, g, b] as const;
};

const boxBlurSample = (
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
  minX: number,
) => {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  const rr = Math.max(1, Math.round(radius));
  for (let oy = -rr; oy <= rr; oy += 1) {
    for (let ox = -rr; ox <= rr; ox += 1) {
      const [sr, sg, sb] = sampleBilinear(source, width, height, x + ox, y + oy, minX);
      r += sr;
      g += sg;
      b += sb;
      n += 1;
    }
  }
  return [r / n, g / n, b / n] as const;
};

const rgbToHsl = (r: number, g: number, b: number) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d === 0) return [0, 0, l] as const;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l] as const;
};

const hslToRgb = (h: number, s: number, l: number) => {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v] as const;
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = hue2rgb(p, q, h + 1 / 3);
  const g = hue2rgb(p, q, h);
  const b = hue2rgb(p, q, h - 1 / 3);
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)] as const;
};

const applyContrast = (value: number, amount: number) => clamp((value - 127.5) * amount + 127.5, 0, 255);

const PREVIEW_CACHE_LIMIT = 120;
const previewImagePromises = new Map<string, Promise<HTMLImageElement>>();
const previewImageLoaded = new Map<string, HTMLImageElement>();
const previewCache = new Map<string, Uint8ClampedArray>();

const loadPreviewImage = (src?: string | null) => {
  const resolvedSrc = src ?? rasterDemoImage;
  const loaded = previewImageLoaded.get(resolvedSrc);
  if (loaded) return Promise.resolve(loaded);
  const pending = previewImagePromises.get(resolvedSrc);
  if (pending) return pending;
  const request = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      previewImageLoaded.set(resolvedSrc, img);
      previewImagePromises.delete(resolvedSrc);
      resolve(img);
    };
    img.onerror = (error) => {
      previewImagePromises.delete(resolvedSrc);
      reject(error);
    };
    img.src = resolvedSrc;
  });
  previewImagePromises.set(resolvedSrc, request);
  return request;
};

const previewCacheGet = (key: string) => {
  const value = previewCache.get(key);
  if (!value) return null;
  // LRU bump: recent entries move to the tail of insertion order.
  previewCache.delete(key);
  previewCache.set(key, value);
  return value;
};

const previewCacheSet = (key: string, value: Uint8ClampedArray) => {
  if (previewCache.has(key)) previewCache.delete(key);
  previewCache.set(key, value);
  while (previewCache.size > PREVIEW_CACHE_LIMIT) {
    const oldestKey = previewCache.keys().next().value;
    if (!oldestKey) break;
    previewCache.delete(oldestKey);
  }
};

const drawImageContained = (
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
) => {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  // Fill the full preview with the same image first, so no black/cut letterbox bands appear.
  const coverScale = Math.max(width / iw, height / ih);
  const coverW = Math.max(1, Math.round(iw * coverScale));
  const coverH = Math.max(1, Math.round(ih * coverScale));
  const coverX = Math.round((width - coverW) * 0.5);
  const coverY = Math.round((height - coverH) * 0.5);
  ctx.save();
  ctx.filter = `blur(${Math.round(12 * PREVIEW_RENDER_SCALE)}px) saturate(1.05) brightness(0.9)`;
  ctx.drawImage(img, coverX, coverY, coverW, coverH);
  ctx.restore();
  ctx.fillStyle = 'oklch(0.2 0.01 300 / 0.2)';
  ctx.fillRect(0, 0, width, height);

  const scale = Math.min(width / iw, height / ih);
  const drawW = Math.max(1, Math.round(iw * scale));
  const drawH = Math.max(1, Math.round(ih * scale));
  const drawX = Math.round((width - drawW) * 0.5);
  const drawY = Math.round((height - drawH) * 0.5);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  ctx.strokeStyle = 'oklch(1 0 0 / 0.1)';
  ctx.lineWidth = Math.max(1, Math.round(PREVIEW_RENDER_SCALE * 0.6));
  ctx.strokeRect(drawX + 0.5, drawY + 0.5, drawW - 1, drawH - 1);
};

const renderBlurPixel = (
  source: Uint8ClampedArray,
  x: number,
  y: number,
  effect: string,
  seed: number,
) => {
  const minX = PREVIEW_SPLIT;

  if (/chromatic|prism|channel/.test(effect)) {
    const shift = /prism/.test(effect) ? 3.2 : 2.2;
    const [rr] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + shift, y, minX);
    const [, gg] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x, y, minX);
    const [, , bb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x - shift, y, minX);
    return [rr, gg, bb] as const;
  }

  if (/motion|anisotropic/.test(effect)) {
    const angle = ((seed % 180) * Math.PI) / 180;
    const dx = Math.cos(angle) * 1.25;
    const dy = Math.sin(angle) * 1.25;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = -7; i <= 7; i += 1) {
      const [sr, sg, sb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + dx * i, y + dy * i, minX);
      r += sr;
      g += sg;
      b += sb;
      n += 1;
    }
    return [r / n, g / n, b / n] as const;
  }

  if (/zoom|radial|godrays|tensor|diffusion/.test(effect)) {
    const cx = PREVIEW_SPLIT + (PREVIEW_WIDTH - PREVIEW_SPLIT) * 0.55;
    const cy = PREVIEW_HEIGHT * 0.46;
    const dx = cx - x;
    const dy = cy - y;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < 12; i += 1) {
      const t = i / 11;
      const [sr, sg, sb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + dx * t * 0.28, y + dy * t * 0.28, minX);
      r += sr;
      g += sg;
      b += sb;
      n += 1;
    }
    const nr = r / n;
    const ng = g / n;
    const nb = b / n;
    const luminance = (nr * 0.2126 + ng * 0.7152 + nb * 0.0722) / 255;
    const bloom = smoothstep(0.55, 0.95, luminance) * 55;
    return [nr + bloom, ng + bloom * 0.9, nb + bloom * 0.75] as const;
  }

  if (/spin/.test(effect)) {
    const cx = PREVIEW_SPLIT + (PREVIEW_WIDTH - PREVIEW_SPLIT) * 0.5;
    const cy = PREVIEW_HEIGHT * 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);
    const baseAngle = Math.atan2(dy, dx);
    const strength = clamp(radius * 0.045, 0.2, 1.8);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = -4; i <= 4; i += 1) {
      const a = baseAngle + i * 0.08 * strength;
      const sx = cx + Math.cos(a) * radius;
      const sy = cy + Math.sin(a) * radius;
      const [sr, sg, sb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, sx, sy, minX);
      r += sr;
      g += sg;
      b += sb;
      n += 1;
    }
    return [r / n, g / n, b / n] as const;
  }

  if (/echo|frost/.test(effect)) {
    const [r0, g0, b0] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x, y, minX);
    const [r1, g1, b1] = boxBlurSample(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + 2.2, y - 1.4, 2.6, minX);
    return [lerp(r0, r1, 0.45), lerp(g0, g1, 0.45), lerp(b0, b1, 0.45)] as const;
  }

  const softRadius = /dof|lens|bokeh|defocus|iris|gaussian|box|kawase|kuwahara|surface|perona|haar|median/.test(effect) ? 3.6 : 2.1;
  return boxBlurSample(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x, y, softRadius, minX);
};

const warpCoord = (nx: number, ny: number, effect: string, seed: number) => {
  let x = nx;
  let y = ny;
  const phase = (seed % 2000) / 2000;

  if (/page|fold|origami|slit|zipper/.test(effect)) {
    const fold = 0.58;
    if (x > fold) {
      const mirrored = fold - (x - fold) * 0.62;
      x = mirrored;
      y += (x - fold) * 0.1;
    }
  } else if (/wave|ripple|turbulence|runnel|scanner|jitter|shear/.test(effect)) {
    x += Math.sin((ny * 6.2 + phase * 4.3) * Math.PI * 2) * 0.08;
    y += Math.sin((nx * 4.3 + phase * 3.1) * Math.PI * 2) * 0.055;
  } else if (/twirl|swirl|eddy|fan|loom|helicoid/.test(effect)) {
    const cx = 0.5;
    const cy = 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const twist = 2.2 * (1 - smoothstep(0, 0.8, radius));
    x = cx + Math.cos(angle + twist) * radius;
    y = cy + Math.sin(angle + twist) * radius;
  } else if (/saddle/.test(effect)) {
    const cx = 0.5;
    const cy = 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const k = 0.42;
    const wx = dx + (dx * dx - dy * dy) * k;
    const wy = dy - (dx * dx - dy * dy) * k * 0.84;
    x = cx + wx;
    y = cy + wy;
  } else if (/chladni/.test(effect)) {
    const cx = 0.5;
    const cy = 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const p = phase * Math.PI * 2;
    const f = Math.sin(dx * 16 + p) * Math.sin(dy * 12 - p)
      - Math.sin(dx * 12 - p * 0.8) * Math.sin(dy * 16 + p * 0.65);
    const gx = Math.cos(dx * 16 + p) * Math.sin(dy * 12 - p);
    const gy = Math.sin(dx * 16 + p) * Math.cos(dy * 12 - p);
    x += gx * f * 0.08;
    y += gy * f * 0.08;
  } else if (/fisheye|spherize|magnet|dent|depth|parallax/.test(effect)) {
    const cx = 0.5;
    const cy = 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);
    const k = 1 - Math.pow(clamp(radius / 0.85, 0, 1), 1.85) * 0.33;
    x = cx + dx * k;
    y = cy + dy * k;
  } else if (/droste/.test(effect)) {
    const dx = x - 0.5;
    const dy = y - 0.5;
    const r = Math.hypot(dx, dy) + 1e-4;
    const angle = Math.atan2(dy, dx);
    const rr = (Math.log(r) * 0.14 + phase) % 0.45 + 0.2;
    x = 0.5 + Math.cos(angle + r * 7.5) * rr;
    y = 0.5 + Math.sin(angle + r * 7.5) * rr;
  } else if (/polar/.test(effect)) {
    const dx = x - 0.5;
    const dy = y - 0.5;
    const r = Math.max(0.03, Math.hypot(dx, dy));
    const theta = Math.atan2(dy, dx);
    const inv = Math.min(3.2, 0.24 / (r * r + 0.012));
    const qx = dx * inv;
    const qy = dy * inv;
    const sectors = 7;
    const qTheta = Math.atan2(qy, qx);
    const local = Math.sin(qTheta * sectors + phase * Math.PI * 2);
    const bend = local * 0.18 * (1 - smoothstep(0.1, 0.9, r));
    const a = qTheta + bend;
    const qr = Math.min(0.7, Math.hypot(qx, qy) * 0.6);
    x = 0.5 + Math.cos(a) * qr;
    y = 0.5 + Math.sin(a) * qr;
  } else if (/singularity/.test(effect)) {
    const dx = x - 0.5;
    const dy = y - 0.5;
    const r = Math.max(0.01, Math.hypot(dx, dy));
    const theta = Math.atan2(dy, dx) + phase * Math.PI * 2;
    const branches = 6;
    const b = (theta + Math.PI) / (Math.PI * 2) * branches;
    const id = Math.floor(b);
    const local = b - id - 0.5;
    const cut = Math.tanh(local * 5.5);
    const logR = Math.log(r + 0.02);
    const u = logR * 1.35 + cut * 0.34;
    const v = theta * 1.24 + Math.sin(logR * 8.5 + id * 0.6) * 0.33;
    const rr = Math.min(0.78, Math.exp(u) * 0.58);
    x = 0.5 + Math.cos(v) * rr;
    y = 0.5 + Math.sin(v) * rr;
  } else if (/kaleidoscope|tiles|brick|cubify|voronoi|crystallize|fragment|shard|fracture|lattice|terrace|residue|conformal|braid/.test(effect)) {
    const cells = /brick|tiles/.test(effect) ? 7 : 9;
    x = (Math.floor(x * cells) + 0.5) / cells;
    y = (Math.floor(y * cells) + 0.5) / cells;
  } else {
    x += (y - 0.5) * 0.12;
    y += Math.sin((x * 6 + phase * 3) * Math.PI * 2) * 0.04;
  }

  return [clamp(x, 0, 1), clamp(y, 0, 1)] as const;
};

const renderColorPixel = (
  source: Uint8ClampedArray,
  x: number,
  y: number,
  effect: string,
  seed: number,
) => {
  const minX = PREVIEW_SPLIT;
  const [baseR, baseG, baseB] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x, y, minX);
  let [h, s, l] = rgbToHsl(baseR, baseG, baseB);

  let hueShift = 0;
  let satMul = 1;
  let lumPow = 1;
  let contrast = 1;

  if (/noir|monolith|velvet/.test(effect)) {
    satMul *= 0.18;
    contrast *= 1.2;
    lumPow = 0.92;
  }
  if (/toxic|acid|xenon|plasma|ultravox|quantum/.test(effect)) {
    hueShift += 0.12;
    satMul *= 1.34;
    contrast *= 1.08;
  }
  if (/infrared|ember|saffron|oxide|anodic/.test(effect)) {
    hueShift -= 0.05;
    satMul *= 1.2;
  }
  if (/cyan|haze|lumen|vapor|cool/.test(effect)) {
    hueShift += 0.08;
    satMul *= 1.12;
  }
  if (/hue|chroma|spect|prism|nebula|mirage|petrochrome|diffraction|moire|harmonic/.test(effect)) {
    hueShift += 0.14 + ((seed % 19) / 100);
  }
  if (/duotone|splittoning/i.test(effect)) {
    satMul *= 1.08;
    contrast *= 1.18;
    l = clamp(Math.pow(l, 0.92), 0, 1);
  }
  if (/filmlut|bleachbypass|crossprocess/i.test(effect)) {
    hueShift += 0.04 + ((seed % 7) / 200);
    satMul *= 1.12;
    contrast *= 1.12;
    l = clamp(Math.pow(l, 0.96), 0, 1);
  }
  if (/isophote|eigenmap|laplace|reaction/i.test(effect)) {
    hueShift += 0.17 + ((seed % 11) / 100);
    satMul *= 1.22;
    contrast *= 1.14;
    l = clamp(Math.pow(l, 0.93), 0, 1);
  }
  if (/cinema|splitgrade|relight/.test(effect)) {
    if (l > 0.52) h = lerp(h, 0.11, 0.35);
    else h = lerp(h, 0.61, 0.38);
    satMul *= 1.1;
    contrast *= 1.1;
  }
  if (/riso|silkscreen|poster|glyphic|datamosh|screen/.test(effect)) {
    l = Math.round(l * 6) / 6;
  }

  h = (h + hueShift) % 1;
  s = clamp(s * satMul, 0, 1);
  l = clamp(Math.pow(l, lumPow), 0, 1);
  let [r0, g0, b0] = hslToRgb(h, s, l);
  r0 = applyContrast(r0, contrast);
  g0 = applyContrast(g0, contrast);
  b0 = applyContrast(b0, contrast);

  if (/split|chroma|prism|spect|diffraction|crossprocess|filmlut|moire|harmonic/i.test(effect)) {
    const [rr] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + 2.3, y, minX);
    const [, , bb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x - 2.3, y, minX);
    return [lerp(r0, rr, 0.4), g0, lerp(b0, bb, 0.4)] as const;
  }

  return [r0, g0, b0] as const;
};

const renderGenerativePixel = (
  source: Uint8ClampedArray,
  x: number,
  y: number,
  scope: string,
  effect: string,
  seed: number,
) => {
  const minX = PREVIEW_SPLIT;
  const nx = (x - PREVIEW_SPLIT) / (PREVIEW_WIDTH - PREVIEW_SPLIT);
  const ny = y / PREVIEW_HEIGHT;
  const t = (seed % 997) / 997;

  const flowX = Math.sin((ny * 8 + t * 5) * Math.PI * 2) * 1.8;
  const flowY = Math.cos((nx * 7 - t * 3) * Math.PI * 2) * 1.4;
  const [sr, sg, sb] = sampleBilinear(source, PREVIEW_WIDTH, PREVIEW_HEIGHT, x + flowX, y + flowY, minX);
  let [h, s, l] = rgbToHsl(sr, sg, sb);

  if (scope === 'flow' || /flow|thread|weave/.test(effect)) {
    h = (h + 0.04) % 1;
    s = clamp(s * 1.18, 0, 1);
  } else if (scope === 'field' || /field|noise|grid/.test(effect)) {
    h = (h + 0.08) % 1;
    l = clamp(l * 1.07, 0, 1);
  } else if (scope === 'form' || /form|solid|glyph/.test(effect)) {
    s = clamp(s * 0.88, 0, 1);
    l = clamp(l * 1.04, 0, 1);
  } else if (scope === 'kinetic' || scope === 'text') {
    const pulse = 0.12 * Math.sin((nx * 16 + ny * 8 + t * 6) * Math.PI * 2);
    l = clamp(l + pulse, 0, 1);
    s = clamp(s * 1.14, 0, 1);
  } else {
    h = (h + 0.05) % 1;
    s = clamp(s * 1.08, 0, 1);
  }

  if (/glow|flare|nova|bleed|lume/.test(effect)) {
    l = clamp(l * 1.12, 0, 1);
  }

  return hslToRgb(h, s, l);
};

const renderPreviewData = async (
  id: string,
  imageSrc: string | null | undefined,
  imageSignature: string,
): Promise<ImageData> => {
  const cacheKey = `${id}|${imageSignature}`;
  const cached = previewCacheGet(cacheKey);
  if (cached) {
    return new ImageData(new Uint8ClampedArray(cached), PREVIEW_WIDTH, PREVIEW_HEIGHT);
  }

  const { scope, effect } = parseId(id);
  const seed = hashString(id);
  const img = await loadPreviewImage(imageSrc);

  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = PREVIEW_WIDTH;
  sourceCanvas.height = PREVIEW_HEIGHT;
  const sourceCtx = sourceCanvas.getContext('2d');
  if (!sourceCtx) {
    return new ImageData(PREVIEW_WIDTH, PREVIEW_HEIGHT);
  }
  sourceCtx.imageSmoothingEnabled = true;
  sourceCtx.imageSmoothingQuality = 'high';

  drawImageContained(sourceCtx, img, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  const sourceImage = sourceCtx.getImageData(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  const output = new Uint8ClampedArray(sourceImage.data);

  for (let y = 0; y < PREVIEW_HEIGHT; y += 1) {
    for (let x = PREVIEW_SPLIT; x < PREVIEW_WIDTH; x += 1) {
      let pixel: readonly [number, number, number];
      if (scope === 'blur') {
        pixel = renderBlurPixel(sourceImage.data, x, y, effect, seed);
      } else if (scope === 'warp') {
        const nx = (x - PREVIEW_SPLIT) / (PREVIEW_WIDTH - PREVIEW_SPLIT);
        const ny = y / PREVIEW_HEIGHT;
        const [mx, my] = warpCoord(nx, ny, effect, seed);
        const sx = PREVIEW_SPLIT + mx * (PREVIEW_WIDTH - PREVIEW_SPLIT - 1);
        const sy = my * (PREVIEW_HEIGHT - 1);
        pixel = sampleBilinear(sourceImage.data, PREVIEW_WIDTH, PREVIEW_HEIGHT, sx, sy, PREVIEW_SPLIT);
      } else if (scope === 'color') {
        pixel = renderColorPixel(sourceImage.data, x, y, effect, seed);
      } else {
        pixel = renderGenerativePixel(sourceImage.data, x, y, scope, effect, seed);
      }

      const index = (y * PREVIEW_WIDTH + x) * 4;
      output[index] = clamp(pixel[0], 0, 255);
      output[index + 1] = clamp(pixel[1], 0, 255);
      output[index + 2] = clamp(pixel[2], 0, 255);
      output[index + 3] = 255;
    }
  }

  previewCacheSet(cacheKey, new Uint8ClampedArray(output));
  return new ImageData(output, PREVIEW_WIDTH, PREVIEW_HEIGHT);
};

const drawOverlay = (ctx: CanvasRenderingContext2D) => {
  const scale = PREVIEW_RENDER_SCALE;
  const stripHeight = Math.round(18 * scale);
  const splitLineWidth = Math.max(2, Math.round(2 * scale));
  const rootStyles = typeof window !== 'undefined' ? window.getComputedStyle(document.documentElement) : null;
  const uiFont = rootStyles?.getPropertyValue('--font-ui').trim() || "'StatesRoundedWeb-Book', monospace";
  ctx.fillStyle = 'oklch(0.16 0.01 280 / 0.72)';
  ctx.fillRect(0, 0, PREVIEW_WIDTH, stripHeight);
  ctx.fillStyle = 'oklch(1 0 0 / 0.34)';
  ctx.fillRect(PREVIEW_SPLIT - Math.floor(splitLineWidth * 0.5), 0, splitLineWidth, PREVIEW_HEIGHT);
  ctx.fillStyle = 'oklch(1 0 0 / 0.96)';
  ctx.font = `${Math.round(10 * scale)}px ${uiFont}`;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'oklch(0 0 0 / 0.72)';
  ctx.shadowBlur = Math.round(2 * scale);
  const labelY = Math.round(stripHeight * 0.57);
  ctx.fillText('Before', Math.round(8 * scale), labelY);
  ctx.fillText('After', PREVIEW_SPLIT + Math.round(8 * scale), labelY);
  ctx.shadowBlur = 0;
};

const drawLoading = (ctx: CanvasRenderingContext2D) => {
  const gradient = ctx.createLinearGradient(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  gradient.addColorStop(0, 'oklch(0.25 0.01 300)');
  gradient.addColorStop(1, 'oklch(0.2 0.01 320)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  drawOverlay(ctx);
};

export function EffectTooltipCard({ id, label, description, imageSrc, showPreview = true }: EffectTooltipCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestRef = useRef(0);
  const stableId = useMemo(() => id, [id]);
  const displayLabel = useMemo(() => titleCaseLabel(label), [label]);
  const imageSignature = useMemo(() => {
    if (!imageSrc) return 'default';
    const head = imageSrc.slice(0, 4096);
    return `${imageSrc.length}:${hashString(head)}`;
  }, [imageSrc]);

  useEffect(() => {
    if (!showPreview) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const requestId = ++requestRef.current;
    drawLoading(ctx);
    renderPreviewData(stableId, imageSrc, imageSignature)
      .then((imageData) => {
        if (requestId !== requestRef.current || !canvasRef.current) return;
        const currentCtx = canvasRef.current.getContext('2d');
        if (!currentCtx) return;
        currentCtx.putImageData(imageData, 0, 0);
        drawOverlay(currentCtx);
      })
      .catch(() => {
        if (requestId !== requestRef.current || !canvasRef.current) return;
        const currentCtx = canvasRef.current.getContext('2d');
        if (!currentCtx) return;
        drawLoading(currentCtx);
      });
  }, [stableId, imageSrc, imageSignature, showPreview]);

  return (
    <div className={showPreview ? 'w-[220px]' : 'w-[220px] max-w-[220px]'}>
      {showPreview ? (
        <div
          className="rounded-squircle-sm overflow-hidden"
          style={{
            height: '186px',
            border: '1px solid var(--surface-border-strong)',
            boxShadow: 'inset 0 0 0 1px var(--surface-border-soft)',
            position: 'relative',
            backgroundColor: 'var(--panel-shell-bg)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={PREVIEW_WIDTH}
            height={PREVIEW_HEIGHT}
            style={{ width: '100%', height: '100%', display: 'block', imageRendering: 'auto' }}
          />
        </div>
      ) : null}
      <p
        style={{
          margin: showPreview ? '10px 0 0 0' : '0',
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: '16px',
          lineHeight: '17px',
          color: 'var(--color-text-strong)',
          textTransform: 'none',
        }}
      >
        {displayLabel}
      </p>
      <p
        style={{
          margin: '5px 0 0 0',
          fontFamily: 'var(--font-ui)',
          fontFeatureSettings: 'var(--font-features)',
          fontSize: '12px',
          lineHeight: '16px',
          color: 'var(--color-text-soft)',
        }}
      >
        {description}
      </p>
    </div>
  );
}
