import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './utils/load-ts-module.mjs';

const {
  compositeEffectImageData,
  DEFAULT_EFFECT_COMPOSITE_SETTINGS,
} = await loadTsModule('src/app/lib/effect-composite.ts');

const makeImage = (w, h, rgba) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    data.set(rgba, i * 4);
  }
  return data;
};

test('composite: normal mode with full opacity copies effected image', () => {
  const original = makeImage(2, 2, [10, 20, 30, 255]);
  const effected = makeImage(2, 2, [200, 180, 160, 255]);
  const out = new Uint8ClampedArray(original.length);

  compositeEffectImageData(original, effected, out, 2, 2, {
    ...DEFAULT_EFFECT_COMPOSITE_SETTINGS,
    blendMode: 'normal',
    opacity: 1,
    maskMode: 'none',
    invertMask: false,
    vignetteStrength: 0,
    grainStrength: 0,
  });

  assert.deepEqual(Array.from(out), Array.from(effected));
});

test('composite: zero opacity preserves original image', () => {
  const original = makeImage(1, 1, [64, 32, 16, 255]);
  const effected = makeImage(1, 1, [255, 255, 255, 255]);
  const out = new Uint8ClampedArray(original.length);

  compositeEffectImageData(original, effected, out, 1, 1, {
    ...DEFAULT_EFFECT_COMPOSITE_SETTINGS,
    opacity: 0,
  });

  assert.deepEqual(Array.from(out), Array.from(original));
});

test('composite: radial mask limits blend to mask center', () => {
  const w = 5;
  const h = 5;
  const original = makeImage(w, h, [30, 30, 30, 255]);
  const effected = makeImage(w, h, [220, 220, 220, 255]);
  const out = new Uint8ClampedArray(original.length);

  compositeEffectImageData(original, effected, out, w, h, {
    ...DEFAULT_EFFECT_COMPOSITE_SETTINGS,
    blendMode: 'normal',
    opacity: 1,
    maskMode: 'radial',
    maskCenterX: 0.5,
    maskCenterY: 0.5,
    maskRadius: 0.35,
    maskFeather: 0.2,
  });

  const centerIdx = ((2 * w) + 2) * 4;
  const cornerIdx = 0;
  assert.ok(out[centerIdx] > out[cornerIdx], 'center should be more affected than corners');
});

test('composite: vignette darkens corners when enabled', () => {
  const w = 6;
  const h = 6;
  const original = makeImage(w, h, [180, 180, 180, 255]);
  const effected = makeImage(w, h, [180, 180, 180, 255]);
  const out = new Uint8ClampedArray(original.length);

  compositeEffectImageData(original, effected, out, w, h, {
    ...DEFAULT_EFFECT_COMPOSITE_SETTINGS,
    blendMode: 'normal',
    opacity: 1,
    vignetteStrength: 1,
  });

  const centerIdx = ((3 * w) + 3) * 4;
  const cornerIdx = 0;
  assert.ok(out[centerIdx] > out[cornerIdx], 'vignette should keep center brighter than corner');
});

test('composite: grain adds variation', () => {
  const w = 8;
  const h = 8;
  const original = makeImage(w, h, [120, 120, 120, 255]);
  const effected = makeImage(w, h, [120, 120, 120, 255]);
  const out = new Uint8ClampedArray(original.length);

  compositeEffectImageData(original, effected, out, w, h, {
    ...DEFAULT_EFFECT_COMPOSITE_SETTINGS,
    blendMode: 'normal',
    opacity: 1,
    grainStrength: 1,
  });

  const uniqueValues = new Set();
  for (let i = 0; i < out.length; i += 4) {
    uniqueValues.add(out[i]);
  }
  assert.ok(uniqueValues.size > 1, 'grain should produce per-pixel variation');
});
