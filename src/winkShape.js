import { applyWarp, estimateHair, makeImage, mapFaces, planChibiWarp } from './engines/imageOps.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const shapeKeys = ['part', 'hairDensity', 'hairPuff', 'eyes', 'nose', 'chin', 'fullerLips', 'lipTint', 'legs'];
export const hasShapeEdits = (s) => shapeKeys.some((key) => (s[key] || 0) > 0);

// Copy neighbouring hair texture into a narrow, light scalp strip above the detected hairline.
// A dark donor on both sides is required; an uncertain part is deliberately left alone.
export function fillHairPart(image, faces, strength) {
  if (!strength || !faces.length) return image;
  const { width: w, height: h, data } = image;
  const out = makeImage(w, h, new Uint8ClampedArray(data));
  for (const face of faces) {
    const line = Number.isFinite(face.hairlineY) ? face.hairlineY : estimateHair(image, face).y;
    const top = clamp(Math.floor(line - face.h * 0.78), 0, h - 1);
    const bottom = clamp(Math.ceil(line - face.h * 0.04), 0, h - 1);
    const half = Math.max(2, face.w * 0.075);
    const donorOffset = Math.max(4, face.w * 0.16);
    if (bottom <= top || face.w < 25) continue;
    for (let y = top; y <= bottom; y++) {
      const vertical = Math.sin(Math.PI * (y - top) / Math.max(1, bottom - top));
      const luma = (i) => .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2];
      const leftHair = (y * w + clamp(Math.round(face.x - donorOffset), 0, w - 1)) * 4;
      const rightHair = (y * w + clamp(Math.round(face.x + donorOffset), 0, w - 1)) * 4;
      if (luma(leftHair) > 180 || luma(rightHair) > 180) continue;
      for (let x = Math.max(1, Math.floor(face.x - half)); x <= Math.min(w - 2, Math.ceil(face.x + half)); x++) {
        const side = x < face.x ? -1 : 1;
        const dx = Math.abs(x - face.x) / half;
        const sourceX = clamp(Math.round(x + side * donorOffset), 0, w - 1);
        const target = (y * w + x) * 4, donor = (y * w + sourceX) * 4;
        const contrast = luma(target) - luma(donor);
        // Avoid painting over dark hair or copying a bright background into the part.
        if (contrast < 14 || luma(donor) > 180) continue;
        const weight = clamp(strength, 0, 1) * .82 * smooth((contrast - 14) / 42) * smooth(1 - dx) * vertical;
        for (let c = 0; c < 3; c++) out.data[target + c] = data[target + c] * (1 - weight) + data[donor + c] * weight;
      }
    }
  }
  return out;
}

// Soften light, thin patches at the front of the hair using texture from just above them.
// This stays inside the hair cap; it does not move its outer contour.
export function thickenHairline(image, faces, strength) {
  if (!strength || !faces.length) return image;
  const { width: w, height: h, data } = image;
  const out = makeImage(w, h, new Uint8ClampedArray(data));
  for (const face of faces) {
    const line = Number.isFinite(face.hairlineY) ? face.hairlineY : estimateHair(image, face).y;
    const top = clamp(Math.floor(line - face.h * .36), 0, h - 1);
    const bottom = clamp(Math.ceil(line - face.h * .04), 0, h - 1);
    if (bottom <= top || face.w < 25) continue;
    for (let y = top; y <= bottom; y++) {
      const vertical = Math.sin(Math.PI * (y - top) / Math.max(1, bottom - top));
      const donorY = clamp(Math.round(y - face.h * .21), 0, h - 1);
      for (let x = Math.max(0, Math.floor(face.x - face.w * .4)); x <= Math.min(w - 1, Math.ceil(face.x + face.w * .4)); x++) {
        const horizontal = 1 - smooth(Math.abs(x - face.x) / (face.w * .4));
        const target = (y * w + x) * 4, donor = (donorY * w + x) * 4;
        const currentLum = .299 * data[target] + .587 * data[target + 1] + .114 * data[target + 2];
        const donorLum = .299 * data[donor] + .587 * data[donor + 1] + .114 * data[donor + 2];
        if (currentLum - donorLum < 18 || donorLum > 180) continue;
        const weight = .52 * clamp(strength, 0, 1) * smooth((currentLum - donorLum - 18) / 45) * horizontal * vertical;
        for (let c = 0; c < 3; c++) out.data[target + c] = data[target + c] * (1 - weight) + data[donor + c] * weight;
      }
    }
  }
  return out;
}

// Move the lower body's internal rows downward without changing the image size. The guide
// chooses where legs begin; a horizontal feather avoids a hard edge around the subject.
export function lengthenLegs(image, faces, strength, start = .55) {
  if (!strength || faces.length !== 1) return image;
  const f = faces[0], { width: w, height: h, data } = image;
  if (f.h > h * .22 || f.y > h * .43) return image;
  const y0 = clamp(start, .35, .72) * h, y1 = h * .96;
  const inner = Math.max(f.w * 2.1, w * .1), outer = Math.max(f.w * 3.4, w * .18);
  const out = makeImage(w, h, new Uint8ClampedArray(data));
  for (let y = Math.ceil(y0); y < Math.min(h, y1); y++) {
    const t = (y - y0) / (y1 - y0);
    const shift = .11 * clamp(strength, 0, 1) * (y1 - y0) * Math.sin(Math.PI * t);
    if (shift < .1) continue;
    for (let x = Math.max(0, Math.floor(f.x - outer)); x < Math.min(w, Math.ceil(f.x + outer)); x++) {
      const radius = Math.abs(x - f.x);
      const feather = radius <= inner ? 1 : 1 - smooth((radius - inner) / (outer - inner));
      if (!feather) continue;
      const sourceY = clamp(y - shift * feather, 0, h - 1);
      const low = Math.floor(sourceY), high = Math.min(h - 1, low + 1), mix = sourceY - low;
      const target = (y * w + x) * 4, a = (low * w + x) * 4, b = (high * w + x) * 4;
      for (let c = 0; c < 4; c++) out.data[target + c] = data[a + c] * (1 - mix) + data[b + c] * mix;
    }
  }
  return out;
}

export function applyWinkShape(image, faces, settings) {
  if (!faces.length || !hasShapeEdits(settings)) return { image, faces, legsSkipped: (settings.legs || 0) > 0 };
  let working = image;
  const hair = (settings.part || 0) > 0 || (settings.hairDensity || 0) > 0 || (settings.hairPuff || 0) > 0;
  const preparedFaces = hair ? faces.map((f) => { const estimate = estimateHair(image, f); return { ...f, hairlineY: estimate.y, hairThin: estimate.thin }; }) : faces;
  if (settings.part > 0) working = fillHairPart(working, preparedFaces, settings.part);
  if (settings.hairDensity > 0) working = thickenHairline(working, preparedFaces, settings.hairDensity);
  const geometry = ['hairPuff', 'eyes', 'nose', 'chin', 'fullerLips'].some((key) => (settings[key] || 0) > 0);
  let mappedFaces = preparedFaces;
  if (geometry) {
    const plan = planChibiWarp(preparedFaces, { hair: settings.hairPuff || 0, eyes: (settings.eyes || 0) * .6, nose: settings.nose || 0, chin: (settings.chin || 0) * .6, lips: (settings.fullerLips || 0) * .55 }, image.width, image.height);
    working = applyWarp(working, plan);
    mappedFaces = mapFaces(preparedFaces, plan);
  }
  const legsSkipped = (settings.legs || 0) > 0 && (faces.length !== 1 || faces[0].h > image.height * .22 || faces[0].y > image.height * .43);
  if (!legsSkipped && settings.legs > 0) working = lengthenLegs(working, mappedFaces, settings.legs, settings.legStart);
  return { image: working, faces: mappedFaces, legsSkipped };
}
