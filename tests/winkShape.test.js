import test from 'node:test';
import assert from 'node:assert/strict';
import { makeImage, planChibiWarp } from '../src/engines/imageOps.js';
import { applyWinkShape, fillHairPart, lengthenLegs, thickenHairline } from '../src/winkShape.js';

const face = { x: 50, y: 76, w: 40, h: 45, hairlineY: 60,
  landmarks: [[42, 69], [58, 69], [50, 77], [44, 87], [56, 87]] };
const pixel = (img, x, y) => img.data[(y * img.width + x) * 4];

test('part fill borrows dark hair texture only inside a bright narrow part', () => {
  const image = makeImage(100, 120);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 100; x++) {
    const i = (y * 100 + x) * 4;
    const value = x >= 48 && x <= 52 && y >= 28 && y <= 58 ? 185 : 45;
    image.data.set([value, value, value, 255], i);
  }
  const filled = fillHairPart(image, [face], 1);
  assert.ok(pixel(filled, 50, 44) < pixel(image, 50, 44) - 30);
  assert.equal(pixel(filled, 40, 44), pixel(image, 40, 44));
  assert.equal(pixel(filled, 50, 90), pixel(image, 50, 90));
  assert.equal(pixel(image, 50, 44), 185);
});

test('hair density targets a wider thin band while preserving the face below the hairline', () => {
  const image = makeImage(100, 120);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 100; x++) {
    const i = (y * 100 + x) * 4;
    const value = y >= 44 && y <= 57 && x >= 40 && x <= 60 ? 155 : 45;
    image.data.set([value, value, value, 255], i);
  }
  const thickened = thickenHairline(image, [face], 1);
  assert.ok(pixel(thickened, 42, 51) < pixel(image, 42, 51));
  assert.equal(pixel(thickened, 50, 76), pixel(image, 50, 76));
  assert.equal(pixel(thickened, 25, 51), pixel(image, 25, 51));
});

test('leg adjustment moves only the lower single-person region and leaves framing fixed', () => {
  const image = makeImage(120, 200);
  for (let y = 0; y < 200; y++) for (let x = 0; x < 120; x++) {
    const i = (y * 120 + x) * 4;
    image.data.set([y, y, y, 255], i);
  }
  const small = { ...face, x: 60, y: 24, w: 16, h: 17 };
  const longer = lengthenLegs(image, [small], 1, .5);
  assert.ok(pixel(longer, 60, 135) < pixel(image, 60, 135));
  assert.equal(pixel(longer, 0, 135), pixel(image, 0, 135));
  assert.equal(pixel(longer, 60, 45), pixel(image, 60, 45));
  assert.equal(pixel(longer, 60, 197), pixel(image, 60, 197));
  assert.equal(lengthenLegs(image, [small, small], 1), image);
});

test('face shape uses landmarks and skips photos without a detected face', () => {
  const plan = planChibiWarp([face], { eyes: .4, nose: .5, chin: .3, lips: .2 }, 100, 120);
  assert.ok(plan.featureBulges.some((bulge) => bulge.x === 50 && bulge.y === 77 && bulge.amount < 0));
  const image = makeImage(100, 120);
  const result = applyWinkShape(image, [], { part: 1, eyes: 1, legs: 1 });
  assert.equal(result.image, image);
  assert.equal(result.legsSkipped, true);
});
