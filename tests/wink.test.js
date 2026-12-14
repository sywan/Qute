import test from 'node:test';
import assert from 'node:assert/strict';
import { applyWinkTone, contentAwareShrink, defaultWink, winkPresets } from '../src/winkCore.js';

test('Wink presets cover portraits and scenery without lip paint', () => {
  assert.equal(Object.keys(winkPresets).length, 12);
  assert.equal(Object.values(winkPresets).filter((preset) => preset.category === 'portrait').length, 6);
  assert.equal(Object.values(winkPresets).filter((preset) => preset.category === 'scenery').length, 6);
  assert.equal(new Set(Object.values(winkPresets).map(({ exposure, contrast, warmth, vibrance }) => [exposure, contrast, warmth, vibrance].join(','))).size, 12);
  assert.ok(Object.values(winkPresets).every((preset) => 'smileLines' in preset));
  assert.equal(defaultWink.subject, null);
  assert.ok(!('lips' in defaultWink));
});

test('Wink tone is restrained and preserves transparency', () => {
  const image = { width: 1, height: 1, data: new Uint8ClampedArray([100, 110, 120, 73]) };
  const output = applyWinkTone(image, winkPresets.natural);
  assert.equal(output.data[3], 73);
  assert.ok(output.data[0] > 100 && output.data[0] < 125);
  assert.deepEqual([...image.data], [100, 110, 120, 73]);
});

test('smart squeeze keeps a protected subject and reduces only width', async () => {
  const width = 12, height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    data[p] = x >= 5 && x <= 6 && y >= 3 && y <= 4 ? 220 : 30;
    data[p + 1] = data[p + 2] = data[p]; data[p + 3] = 255;
  }
  const original = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0);
  try {
    const output = await contentAwareShrink({ width, height, data }, 0.8, { x: 0.5, y: 0.5, radius: 0.24 });
    assert.equal(output.width, 10);
    assert.equal(output.height, height);
    let protectedPixels = 0;
    for (let i = 0; i < output.data.length; i += 4) if (output.data[i] === 220) protectedPixels++;
    assert.equal(protectedPixels, 4);
  } finally { globalThis.requestAnimationFrame = original; }
});

test('smart squeeze uses separate protection axes and rotation', async () => {
  const width = 20, height = 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    data[p] = data[p + 1] = data[p + 2] = 30;
    data[p + 3] = x + 1; // Tracks which column each seam removes without changing its energy.
  }
  const original = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0);
  try {
    const image = { width, height, data };
    const vertical = await contentAwareShrink(image, 0.95, { x: 0, y: 0.5, rx: 0.05, ry: 0.5, angle: 0 });
    const small = await contentAwareShrink(image, 0.95, { x: 0, y: 0.5, rx: 0.05, ry: 0.05, angle: 0 });
    const rotated = await contentAwareShrink(image, 0.95, { x: 0, y: 0.5, rx: 0.05, ry: 0.5, angle: 90 });
    const retainedFirstColumn = (output) => [...output.data].filter((_, index) => index % 4 === 3 && output.data[index] === 1).length;
    assert.equal(retainedFirstColumn(vertical), height);
    assert.ok(retainedFirstColumn(small) < height);
    assert.notDeepEqual([...vertical.data], [...rotated.data]);
  } finally { globalThis.requestAnimationFrame = original; }
});
