import test from 'node:test';
import assert from 'node:assert/strict';
import { applyWinkRetouch } from '../src/winkRetouch.js';

const width = 160, height = 160;
const face = { x: 80, y: 80, w: 100, h: 120, landmarks: [[62, 65], [98, 65], [80, 84], [68, 111], [92, 111]] };

function portrait() {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([200, 150, 130, 255], i);
  const paint = (x, y, colour) => data.set([...colour, 255], (y * width + x) * 4);
  for (let x = 68; x <= 92; x++) paint(x, 43, [168, 118, 98]); // forehead line
  for (let x = 47; x <= 52; x++) paint(x, 67, [168, 118, 98]); // eye-corner line
  for (let y = 90; y <= 93; y++) for (let x = 109; x <= 112; x++) paint(x, y, [150, 103, 87]); // small cheek spot
  for (let y = 92; y <= 103; y++) paint(Math.round(72 - (y - 88) * 0.45), y, [162, 112, 92]); // left nasolabial fold
  paint(62, 65, [30, 30, 30]); // eye
  paint(80, 111, [155, 60, 75]); // mouth
  return { width, height, data };
}

const red = (image, x, y) => image.data[(y * width + x) * 4];

test('retouch can be disabled without touching the photo', () => {
  const original = portrait();
  assert.equal(applyWinkRetouch(original, [face], {}), original);
  assert.equal(applyWinkRetouch(original, [], { wrinkles: 1, spots: 1 }), original);
});

test('forehead, eye-corner and spot controls fade their own regions gently', () => {
  const original = portrait();
  const forehead = applyWinkRetouch(original, [face], { forehead: 1 });
  const eyes = applyWinkRetouch(original, [face], { eyeLines: 1 });
  const spots = applyWinkRetouch(original, [face], { spots: 1 });
  assert.ok(red(forehead, 80, 43) > red(original, 80, 43));
  assert.equal(red(forehead, 49, 67), red(original, 49, 67));
  assert.ok(red(eyes, 49, 67) > red(original, 49, 67));
  assert.equal(red(eyes, 80, 43), red(original, 80, 43));
  assert.ok(red(spots, 110, 91) > red(original, 110, 91));
  assert.ok(red(spots, 110, 91) < 200, 'spot is faded, not painted over');
  for (const output of [forehead, eyes, spots]) {
    assert.equal(red(output, 62, 65), 30, 'eye remains untouched');
    assert.equal(red(output, 80, 111), 155, 'mouth remains untouched');
    assert.equal(red(output, 10, 10), 200, 'background remains untouched');
  }
  assert.equal(red(original, 80, 43), 168, 'input is unchanged');
});

test('smile-line control gently targets the folds beside the nose without changing mouth or eyes', () => {
  const original = portrait();
  const output = applyWinkRetouch(original, [face], { smileLines: 1 });
  const low = applyWinkRetouch(original, [face], { smileLines: 0.2 });
  assert.ok(red(output, 68, 97) >= red(original, 68, 97) + 12, '100% makes a visible change');
  assert.ok(red(low, 68, 97) < red(output, 68, 97), 'strength scales with the slider');
  assert.ok(red(output, 68, 97) < 200, 'the fold is softened, not painted over');
  assert.equal(red(output, 80, 43), red(original, 80, 43));
  assert.equal(red(output, 62, 65), red(original, 62, 65));
  assert.equal(red(output, 80, 111), red(original, 80, 111));
  assert.equal(red(output, 10, 10), red(original, 10, 10));
});
