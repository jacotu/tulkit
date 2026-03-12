import test from 'node:test';
import assert from 'node:assert/strict';
import { readStoredList, writeStoredList } from '../src/app/lib/preset-storage.js';

function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

test('readStoredList returns empty array for missing key', () => {
  const storage = createStorage();
  const value = readStoredList('missing', storage);
  assert.deepEqual(value, []);
});

test('readStoredList returns empty array for malformed json', () => {
  const storage = createStorage({ bad: '{not-json' });
  const value = readStoredList('bad', storage);
  assert.deepEqual(value, []);
});

test('writeStoredList + readStoredList roundtrip array payload', () => {
  const storage = createStorage();
  const payload = [{ name: 'preset-a' }, { name: 'preset-b' }];

  writeStoredList('presets', payload, storage);

  const restored = readStoredList('presets', storage);
  assert.deepEqual(restored, payload);
});

test('readStoredList ignores non-array json payload', () => {
  const storage = createStorage({ presets: JSON.stringify({ not: 'array' }) });
  const restored = readStoredList('presets', storage);
  assert.deepEqual(restored, []);
});

test('readStoredList returns empty array when storage implementation is invalid', () => {
  const storage = { getItem: 'not-a-function' };
  const restored = readStoredList('presets', storage);
  assert.deepEqual(restored, []);
});

test('writeStoredList swallows storage write errors', () => {
  const storage = {
    getItem() {
      return null;
    },
    setItem() {
      throw new Error('quota exceeded');
    },
  };

  assert.doesNotThrow(() => {
    writeStoredList('presets', [{ name: 'safe' }], storage);
  });
});
