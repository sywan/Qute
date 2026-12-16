import test from 'node:test';
import assert from 'node:assert/strict';
import { applyWinkEffects, hasWinkEffects, needsWinkFaceEffects } from '../src/winkFx.js';

const image = { width: 240, height: 240, data: new Uint8ClampedArray(240 * 240 * 4).fill(255) };
const face = { x: 120, y: 116, w: 100, h: 120, landmarks: [[101, 104], [139, 104], [120, 124], [106, 146], [134, 146]] };
const changed = (a, b) => a.data.some((value, i) => value !== b.data[i]);

test('effects are optional and do not mutate the edited input', () => {
  assert.equal(hasWinkEffects({}), false);
  assert.equal(needsWinkFaceEffects({ fxGlitter: true }), false);
  assert.equal(applyWinkEffects(image, [face], {}).image, image);
  const result = applyWinkEffects(image, [face], { fxSparkles: true, fxGlitter: true, fxAmount: .6 });
  assert.equal(result.accessoriesSkipped, false);
  assert.ok(changed(result.image, image));
  assert.deepEqual(result.image.data, applyWinkEffects(image, [face], { fxSparkles: true, fxGlitter: true, fxAmount: .6 }).image.data);
  assert.ok(image.data.every((value) => value === 255));
});

test('face accessories need a detected face, while stars still render without one', () => {
  const settings = { fxGlasses: true, fxMustache: true, fxHat: true, fxSparkles: true, fxAmount: .6 };
  const noFace = applyWinkEffects(image, [], settings);
  assert.equal(noFace.accessoriesSkipped, true);
  assert.ok(changed(noFace.image, image));
  const withFace = applyWinkEffects(image, [face], settings);
  assert.equal(withFace.accessoriesSkipped, false);
  assert.ok(changed(withFace.image, noFace.image));
  assert.ok(changed(applyWinkEffects(image, [face], { fxCrown: true }).image, image));
});
