import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './utils/load-ts-module.mjs';

const {
  BLUR_EFFECTS,
  WARP_EFFECTS,
  COLOR_EFFECTS,
  getBlurEffectDescription,
  getWarpEffectDescription,
  getColorEffectDescription,
} = await loadTsModule('src/app/lib/effect-catalog.ts');

const expectUniqueIds = (effects, label) => {
  const ids = effects.map((item) => item.id);
  const unique = new Set(ids);
  assert.equal(unique.size, ids.length, `${label} ids should be unique`);
};

test('effect-catalog: ids are unique inside each tool set', () => {
  expectUniqueIds(BLUR_EFFECTS, 'blur');
  expectUniqueIds(WARP_EFFECTS, 'warp');
  expectUniqueIds(COLOR_EFFECTS, 'color');
});

test('effect-catalog: every blur effect resolves a non-empty description', () => {
  for (const effect of BLUR_EFFECTS) {
    const desc = getBlurEffectDescription(effect.id);
    assert.equal(typeof desc, 'string');
    assert.ok(desc.length > 0, `missing description for blur:${effect.id}`);
  }
});

test('effect-catalog: every warp effect resolves a non-empty description', () => {
  for (const effect of WARP_EFFECTS) {
    const desc = getWarpEffectDescription(effect.id);
    assert.equal(typeof desc, 'string');
    assert.ok(desc.length > 0, `missing description for warp:${effect.id}`);
  }
});

test('effect-catalog: every color effect resolves a non-empty description', () => {
  for (const effect of COLOR_EFFECTS) {
    const desc = getColorEffectDescription(effect.id);
    assert.equal(typeof desc, 'string');
    assert.ok(desc.length > 0, `missing description for color:${effect.id}`);
  }
});

test('effect-catalog: unknown ids return undefined descriptions', () => {
  assert.equal(getBlurEffectDescription('unknown-blur-id'), undefined);
  assert.equal(getWarpEffectDescription('unknown-warp-id'), undefined);
  assert.equal(getColorEffectDescription('unknown-color-id'), undefined);
});
