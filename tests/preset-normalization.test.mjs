import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './utils/load-ts-module.mjs';

const {
  clampSeedToFourDigits,
  normalizeBlurPresetType,
  normalizeWarpPresetType,
  normalizeColorPresetType,
} = await loadTsModule('src/app/lib/preset-normalization.ts');

test('preset normalization: blur aliases map to supported effects', () => {
  assert.equal(normalizeBlurPresetType('bilateral'), 'defocus');
  assert.equal(normalizeBlurPresetType('spectralBloom'), 'perona');
  assert.equal(normalizeBlurPresetType('velocitySmear'), 'haar');
  assert.equal(normalizeBlurPresetType('dof'), 'dof');
  assert.equal(normalizeBlurPresetType('not-real'), 'dof');
});

test('preset normalization: warp aliases map to supported effects', () => {
  assert.equal(normalizeWarpPresetType('lego'), 'brick');
  assert.equal(normalizeWarpPresetType('pinwheel'), 'slit');
  assert.equal(normalizeWarpPresetType('flux'), 'magnet');
  assert.equal(normalizeWarpPresetType('pageFold'), 'pageFold');
  assert.equal(normalizeWarpPresetType('unknown'), 'pageFold');
});

test('preset normalization: color aliases map to supported effects', () => {
  assert.equal(normalizeColorPresetType('voronoi'), 'glyphic');
  assert.equal(normalizeColorPresetType('velvia'), 'cinema');
  assert.equal(normalizeColorPresetType('acidwash'), 'toxic');
  assert.equal(normalizeColorPresetType('kaleidoscope'), 'kaleidoscope');
  assert.equal(normalizeColorPresetType('nope'), 'kaleidoscope');
});

test('preset normalization: seed is clamped to four digits', () => {
  assert.equal(clampSeedToFourDigits(-10), 1000);
  assert.equal(clampSeedToFourDigits(999), 1000);
  assert.equal(clampSeedToFourDigits(1337), 1337);
  assert.equal(clampSeedToFourDigits(99999), 9999);
  assert.equal(clampSeedToFourDigits(Number.NaN), 1337);
});
