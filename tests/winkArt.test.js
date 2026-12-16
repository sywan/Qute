import test from 'node:test';
import assert from 'node:assert/strict';
import { makeImage } from '../src/engines/imageOps.js';
import { applyWinkArt, findLines, lineLooks } from '../src/winkArt.js';
import { applyWinkTone, defaultWink } from '../src/winkCore.js';

function scene() {
  const img = makeImage(72, 72);
  for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) {
    const p = (y * 72 + x) * 4;
    const inside = x >= 18 && x < 54 && y >= 17 && y < 55;
    img.data.set(inside ? [58, 87, 132, 255] : [240, 221, 197, 255], p);
  }
  return img;
}
const at = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];

test('line looks are distinct and none preserves the edited photo', () => {
  const edited = applyWinkTone(scene(), { exposure: .1, contrast: .04, warmth: .03, vibrance: .05 });
  assert.equal(applyWinkArt(edited, { artStyle: 'none' }).image, edited);
  assert.equal(applyWinkArt(edited, { artStyle: 'charcoal', artStrength: 0 }).image, edited);
  const looks = ['clean', 'delicate', 'neon', 'graphite', 'charcoal', 'colored', 'hatch'];
  const outputs = looks.map((artStyle) => applyWinkArt(edited, { artStyle, artStrength: .9, artDetail: .6, artPaper: .3 }).image);
  assert.equal(new Set(outputs.map((img) => at(img, 30, 30).join(','))).size, looks.length);
  assert.ok(at(outputs[0], 4, 4)[0] > 245);
  assert.ok(at(outputs[2], 4, 4)[0] < 30);
  assert.ok(findLines(edited, .6).lines.some(Boolean));
  assert.deepEqual(lineLooks.map((look) => look.group).filter((group) => group === 'line').length, 4);
});

test('one-line portrait uses a detected face and falls back to contours for a group', () => {
  const img = scene();
  const face = { x: 36, y: 34, w: 28, h: 30,
    landmarks: [[30, 30], [42, 30], [36, 36], [31, 43], [41, 43]] };
  const settings = { artStyle: 'oneLine', artStrength: .8, artDetail: .5, artPaper: .2 };
  const portrait = applyWinkArt(img, settings, [face]);
  const group = applyWinkArt(img, settings, [face, face]);
  assert.equal(portrait.fallback, false);
  assert.equal(group.fallback, true);
  assert.ok(portrait.image.data.some((value) => value < 100));
  assert.ok(at(portrait.image, 4, 4)[0] > 240);
  assert.notDeepEqual([...portrait.image.data], [...group.image.data]);
});

test('art settings remain separate from one-click tone and shape settings', () => {
  const settings = { ...defaultWink, exposure: .22, chin: .34, artStyle: 'graphite' };
  const changed = { ...settings, artStyle: 'colored' };
  assert.equal(changed.exposure, .22);
  assert.equal(changed.chin, .34);
  assert.equal(changed.preset, settings.preset);
  const source = scene();
  const adjusted = applyWinkTone(source, { exposure: .3, contrast: .08, warmth: .12, vibrance: .18 });
  const look = { artStyle: 'colored', artStrength: .85, artDetail: .55, artPaper: .25 };
  const fromEdited = applyWinkArt(adjusted, look).image;
  const fromOriginal = applyWinkArt(source, look).image;
  assert.notDeepEqual(at(fromEdited, 30, 30), at(fromOriginal, 30, 30));
  assert.deepEqual(at(source, 30, 30), [58, 87, 132]);
});
