import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './utils/load-ts-module.mjs';

const {
  SESSION_RESTORE_STORAGE_KEY,
  clearSessionRestore,
  isSessionRestorePayload,
  readSessionRestore,
  writeSessionRestore,
} = await loadTsModule('src/app/lib/session-restore.ts');

const createStorage = (initial = {}) => {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
    removeItem(key) {
      store.delete(key);
    },
  };
};

test('session restore: validates a supported payload shape', () => {
  assert.equal(isSessionRestorePayload({
    v: 1,
    tool: 'blur',
    savedAt: Date.now(),
    data: { blurType: 'field', intensity: 18 },
  }), true);
});

test('session restore: rejects malformed payloads', () => {
  assert.equal(isSessionRestorePayload({
    v: 2,
    tool: 'blur',
    savedAt: Date.now(),
    data: { blurType: 'field' },
  }), false);

  assert.equal(isSessionRestorePayload({
    v: 1,
    tool: 'nova',
    savedAt: Date.now(),
    data: { intensity: 1 },
  }), false);

  assert.equal(isSessionRestorePayload({
    v: 1,
    tool: 'warp',
    savedAt: 0,
    data: [],
  }), false);
});

test('session restore: writes and reads payloads round-trip', () => {
  const storage = createStorage();
  const payload = {
    v: 1,
    tool: 'color',
    savedAt: 1735852800000,
    data: { colorType: 'oxide', xIntensity: 0.72 },
  };

  writeSessionRestore(payload, storage);

  assert.equal(typeof storage.getItem(SESSION_RESTORE_STORAGE_KEY), 'string');
  assert.deepEqual(readSessionRestore(storage), payload);
});

test('session restore: returns null for invalid stored JSON', () => {
  const storage = createStorage({
    [SESSION_RESTORE_STORAGE_KEY]: '{bad-json',
  });

  assert.equal(readSessionRestore(storage), null);
});

test('session restore: clear removes the stored payload', () => {
  const storage = createStorage({
    [SESSION_RESTORE_STORAGE_KEY]: JSON.stringify({
      v: 1,
      tool: 'blur',
      savedAt: 1735852800000,
      data: { blurType: 'field' },
    }),
  });

  clearSessionRestore(storage);

  assert.equal(storage.getItem(SESSION_RESTORE_STORAGE_KEY), null);
  assert.equal(readSessionRestore(storage), null);
});
