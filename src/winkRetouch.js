import { beautyMasks, estimateHairline } from './engines/imageOps.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const amount = (value) => clamp(Number(value) || 0, 0, 1);

function ellipse(x, y, cx, cy, rx, ry) {
  const distance = Math.hypot((x - cx) / rx, (y - cy) / ry);
  return clamp((1 - distance) * 4, 0, 1);
}

function foreheadWeight(x, y, face, hairline) {
  const [rightEye, leftEye] = face.landmarks;
  const eyeY = (rightEye[1] + leftEye[1]) / 2;
  const eyeDistance = Math.hypot(leftEye[0] - rightEye[0], leftEye[1] - rightEye[1]);
  const top = Math.max(face.y - face.h * 0.53, hairline + face.h * 0.04);
  const bottom = eyeY - eyeDistance * 0.32;
  if (bottom - top < 4 || y < top || y > bottom) return 0;
  const horizontal = clamp((face.w * 0.44 - Math.abs(x - face.x)) / (face.w * 0.12), 0, 1);
  const feather = Math.max(2, (bottom - top) * 0.2);
  return horizontal * Math.min(1, (y - top) / feather, (bottom - y) / feather);
}

function eyeTailWeight(x, y, face) {
  const [eyeA, eyeB] = face.landmarks;
  const left = eyeA[0] < eyeB[0] ? eyeA : eyeB;
  const right = eyeA[0] < eyeB[0] ? eyeB : eyeA;
  const distance = Math.hypot(right[0] - left[0], right[1] - left[1]) || face.w * 0.4;
  const rx = distance * 0.34, ry = distance * 0.3;
  return Math.max(
    ellipse(x, y, left[0] - distance * 0.38, left[1] + distance * 0.03, rx, ry),
    ellipse(x, y, right[0] + distance * 0.38, right[1] + distance * 0.03, rx, ry)
  );
}

function smileSideWeight(x, y, nose, mouth, side, eyeDistance) {
  const top = nose[1] + eyeDistance * 0.12;
  const bottom = mouth[1] - eyeDistance * 0.12;
  if (bottom <= top || y < top || y > bottom) return 0;
  const t = (y - top) / (bottom - top);
  const startX = nose[0] + side * eyeDistance * 0.24;
  const endX = mouth[0] + side * eyeDistance * 0.08;
  const curveX = startX * (1 - t) + endX * t + side * eyeDistance * 0.07 * Math.sin(Math.PI * t);
  const halfWidth = Math.max(3, eyeDistance * 0.18);
  const across = clamp(1 - Math.abs(x - curveX) / halfWidth, 0, 1);
  const along = Math.min(1, t * 7, (1 - t) * 5);
  return across * along;
}

// This is a conservative, deterministic retouch: it only raises local dark detail inside
// detected skin. Five landmarks cannot identify individual wrinkles or freckles precisely.
export function applyWinkRetouch(image, faces, options = {}) {
  const wrinkles = amount(options.wrinkles);
  const eyeLines = amount(options.eyeLines);
  const forehead = amount(options.forehead);
  const smileLines = amount(options.smileLines);
  const spots = amount(options.spots);
  if (!faces.length || !(wrinkles || eyeLines || forehead || smileLines || spots)) return image;
  const { width, height, data } = image;
  const result = new Uint8ClampedArray(data);

  for (const face of faces) {
    if (face.w < 30 || face.h < 30 || face.landmarks?.length < 5) continue;
    const pad = Math.max(6, Math.ceil(face.w * 0.14));
    const x0 = Math.max(0, Math.floor(face.x - face.w * 0.6 - pad));
    const y0 = Math.max(0, Math.floor(face.y - face.h * 0.65 - pad));
    const x1 = Math.min(width, Math.ceil(face.x + face.w * 0.6 + pad));
    const y1 = Math.min(height, Math.ceil(face.y + face.h * 0.7 + pad));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) continue;
    const crop = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    for (let y = 0; y < h; y++) crop.data.set(data.subarray(((y + y0) * width + x0) * 4, ((y + y0) * width + x0 + w) * 4), y * w * 4);
    const local = { ...face, x: face.x - x0, y: face.y - y0, landmarks: face.landmarks.map(([x, y]) => [x - x0, y - y0]) };
    const skin = beautyMasks(crop, [local]).skin;
    const luminance = new Float32Array(w * h);
    for (let i = 0; i < luminance.length; i++) {
      const p = i * 4;
      luminance[i] = 0.299 * crop.data[p] + 0.587 * crop.data[p + 1] + 0.114 * crop.data[p + 2];
    }
    const hairline = forehead > 0 ? estimateHairline(image, face) : 0;
    const [eyeA, eyeB, nose, mouthA, mouthB] = face.landmarks;
    const smileDistance = Math.hypot(eyeB[0] - eyeA[0], eyeB[1] - eyeA[1]) || face.w * 0.4;
    const leftMouth = mouthA[0] < mouthB[0] ? mouthA : mouthB;
    const rightMouth = mouthA[0] < mouthB[0] ? mouthB : mouthA;
    const wrinkleRadius = Math.max(2, Math.round(face.w * 0.03));
    const smileRadius = Math.max(3, Math.round(face.w * 0.045));
    const spotRadius = Math.max(2, Math.round(face.w * 0.018));
    const spotOuter = Math.max(4, Math.round(face.w * 0.04));
    const lum = (x, y) => luminance[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
    const rgb = (x, y, c) => crop.data[(clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)) * 4 + c];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, mask = skin[i];
      if (mask < 0.08) continue;
      const gx = x + x0, gy = y + y0;
      const smileWeight = smileLines ? Math.max(smileSideWeight(gx, gy, nose, leftMouth, -1, smileDistance), smileSideWeight(gx, gy, nose, rightMouth, 1, smileDistance)) : 0;
      const wrinkleAmount = clamp(
        wrinkles * 0.45 + (eyeLines ? eyeLines * 0.65 * eyeTailWeight(gx, gy, face) : 0) + (forehead ? forehead * 0.65 * foreheadWeight(gx, gy, face, hairline) : 0), 0, 1
      );
      let lift = 0;
      if (wrinkleAmount > 0) {
        const r = wrinkleRadius, centre = lum(x, y);
        const across = (lum(x - r, y) + lum(x + r, y)) / 2 - centre;
        const vertical = (lum(x, y - r) + lum(x, y + r)) / 2 - centre;
        lift = clamp((Math.max(across, vertical) - 3) * 0.65, 0, 18) * wrinkleAmount * mask;
      }
      if (smileWeight > 0) {
        const centre = lum(x, y);
        const across = (lum(x - smileRadius, y) + lum(x + smileRadius, y)) / 2 - centre;
        // A wider band and stronger local contrast lift make 100% visibly useful,
        // while the neighbour contrast caps the lift so texture does not turn white.
        lift += clamp((across - 2) * 1.2, 0, Math.min(42, Math.max(0, across) * 0.85)) * smileLines * smileWeight * mask;
      }
      let spotMix = 0, spotDistance = spotRadius;
      if (spots > 0) {
        const centre = lum(x, y);
        let bestScore = 0;
        for (const distance of [spotRadius, spotOuter]) {
          const horizontal = (lum(x - distance, y) + lum(x + distance, y)) / 2 - centre;
          const vertical = (lum(x, y - distance) + lum(x, y + distance)) / 2 - centre;
          const score = Math.min(horizontal, vertical);
          if (score > bestScore) { bestScore = score; spotDistance = distance; }
        }
        if (bestScore > 6) {
          spotMix = clamp((bestScore - 6) / 30, 0, 1);
          // Require surrounding pixels to be skin too; this protects eyes, lips and face edges.
          const d = spotDistance;
          const surrounding = [skin[y * w + clamp(x - d, 0, w - 1)], skin[y * w + clamp(x + d, 0, w - 1)], skin[clamp(y - d, 0, h - 1) * w + x], skin[clamp(y + d, 0, h - 1) * w + x]];
          spotMix *= Math.min(mask, ...surrounding) * spots * 0.75;
        }
      }
      if (!lift && !spotMix) continue;
      const source = i * 4, target = (gy * width + gx) * 4;
      for (let c = 0; c < 3; c++) {
        const surround = spotMix ? (rgb(x - spotDistance, y, c) + rgb(x + spotDistance, y, c) + rgb(x, y - spotDistance, c) + rgb(x, y + spotDistance, c)) / 4 : crop.data[source + c];
        result[target + c] = clamp(crop.data[source + c] + clamp((surround - crop.data[source + c]) * spotMix, -18, 36) + lift, 0, 255);
      }
    }
  }
  return { width, height, data: result };
}
