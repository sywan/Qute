const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const winkPresets = {
  natural: { category: 'portrait', exposure: 0.08, contrast: 0.02, warmth: 0.02, vibrance: 0.06, skin: 0.16, wrinkles: 0.2, eyeLines: 0.1, forehead: 0.1, smileLines: 0.12, spots: 0.1 },
  cream: { category: 'portrait', exposure: 0.15, contrast: -0.04, warmth: 0.07, vibrance: -0.02, skin: 0.25, wrinkles: 0.28, eyeLines: 0.16, forehead: 0.16, smileLines: 0.22, spots: 0.2 },
  lively: { category: 'portrait', exposure: 0.09, contrast: 0.06, warmth: 0.03, vibrance: 0.14, skin: 0.12, wrinkles: 0.14, eyeLines: 0.08, forehead: 0.08, smileLines: 0.08, spots: 0.1 },
  softglow: { category: 'portrait', exposure: 0.13, contrast: -0.08, warmth: 0.04, vibrance: 0.02, skin: 0.21, wrinkles: 0.24, eyeLines: 0.18, forehead: 0.18, smileLines: 0.25, spots: 0.16 },
  clear: { category: 'portrait', exposure: 0.06, contrast: 0.08, warmth: -0.06, vibrance: 0.1, skin: 0.1, wrinkles: 0.1, eyeLines: 0.06, forehead: 0.06, smileLines: 0.08, spots: 0.09 },
  warmface: { category: 'portrait', exposure: 0.1, contrast: 0, warmth: 0.14, vibrance: 0.08, skin: 0.18, wrinkles: 0.22, eyeLines: 0.13, forehead: 0.13, smileLines: 0.2, spots: 0.13 },
  daylight: { category: 'scenery', exposure: 0.09, contrast: 0.07, warmth: 0.01, vibrance: 0.18, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 },
  sunset: { category: 'scenery', exposure: 0.04, contrast: 0.06, warmth: 0.2, vibrance: 0.13, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 },
  bluehour: { category: 'scenery', exposure: -0.06, contrast: 0.09, warmth: -0.17, vibrance: 0.11, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 },
  forest: { category: 'scenery', exposure: 0.03, contrast: 0.1, warmth: -0.06, vibrance: 0.16, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 },
  coast: { category: 'scenery', exposure: 0.13, contrast: 0.02, warmth: -0.11, vibrance: 0.13, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 },
  mist: { category: 'scenery', exposure: 0.11, contrast: -0.13, warmth: -0.03, vibrance: -0.11, skin: 0, wrinkles: 0, eyeLines: 0, forehead: 0, smileLines: 0, spots: 0 }
};

export const defaultWink = { ...winkPresets.natural, preset: 'natural', squeeze: 1, subject: null,
  part: 0, hairDensity: 0, hairPuff: 0, eyes: 0, nose: 0, chin: 0, fullerLips: 0, lipTint: 0, legs: 0, legStart: 0.55,
  artStyle: 'none', artStrength: 0.85, artDetail: 0.55, artPaper: 0.25,
  fxSparkles: false, fxGlitter: false, fxGlasses: false, fxMustache: false, fxHat: false, fxCrown: false, fxHatPattern: 'dots', fxAmount: 0.6 };

// Deliberately restrained global adjustments. No face geometry or lip paint is applied.
export function applyWinkTone(image, settings) {
  const out = new Uint8ClampedArray(image.data);
  const exposure = 2 ** clamp(Number(settings.exposure) || 0, -0.4, 0.4);
  const contrast = 1 + clamp(Number(settings.contrast) || 0, -0.25, 0.25);
  const warmth = clamp(Number(settings.warmth) || 0, -0.25, 0.25) * 32;
  const vibrance = clamp(Number(settings.vibrance) || 0, -0.25, 0.35);
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i] * exposure, g = out[i + 1] * exposure, b = out[i + 2] * exposure;
    const mean = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const vivid = 1 + vibrance * (1 - spread / 255);
    out[i] = clamp((mean + (r - mean) * vivid - 128) * contrast + 128 + warmth, 0, 255);
    out[i + 1] = clamp((mean + (g - mean) * vivid - 128) * contrast + 128 + warmth * 0.08, 0, 255);
    out[i + 2] = clamp((mean + (b - mean) * vivid - 128) * contrast + 128 - warmth, 0, 255);
  }
  return { width: image.width, height: image.height, data: out };
}

// Remove low-energy vertical seams; a user-picked ellipse receives a high protection cost.
// It is an approximate content-aware resize, not semantic subject segmentation.
export async function contentAwareShrink(image, ratio, subject, { signal, onProgress = () => {} } = {}) {
  if (!subject) throw new Error('Select the subject to protect');
  let current = image;
  const target = Math.max(2, Math.round(image.width * clamp(ratio, 0.78, 1)));
  const total = image.width - target;
  let cx = subject.x * image.width, cy = subject.y * image.height;
  const rx = Math.max(4 / image.width, subject.rx ?? subject.radius ?? 0.2);
  const ry = Math.max(4 / image.height, subject.ry ?? subject.radius ?? 0.2);
  const angle = (subject.angle ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (let n = 0; n < total; n++) {
    if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    const { width: w, height: h, data } = current;
    const parent = new Int8Array(w * h);
    let prev = new Float32Array(w), next = new Float32Array(w);
    let bestX = 0, best = Infinity;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const left = (y * w + Math.max(0, x - 1)) * 4;
        const right = (y * w + Math.min(w - 1, x + 1)) * 4;
        const up = (Math.max(0, y - 1) * w + x) * 4;
        const down = (Math.min(h - 1, y + 1) * w + x) * 4;
        let energy = 1;
        for (let c = 0; c < 3; c++) energy += Math.abs(data[left + c] - data[right + c]) + Math.abs(data[up + c] - data[down + c]);
        const nx = (x - cx) / image.width, ny = (y - cy) / image.height;
        const dx = (nx * cos + ny * sin) / rx, dy = (-nx * sin + ny * cos) / ry;
        if (dx * dx + dy * dy < 1.18) energy += 100000;
        let pick = x, cost = y ? prev[x] : 0;
        if (y && x > 0 && prev[x - 1] < cost) { pick = x - 1; cost = prev[pick]; }
        if (y && x + 1 < w && prev[x + 1] < cost) { pick = x + 1; cost = prev[pick]; }
        parent[y * w + x] = pick - x;
        next[x] = energy + cost;
      }
      [prev, next] = [next, prev];
    }
    for (let x = 0; x < w; x++) if (prev[x] < best) { best = prev[x]; bestX = x; }
    const seam = new Int32Array(h);
    for (let y = h - 1, x = bestX; y >= 0; y--) { seam[y] = x; x += parent[y * w + x]; }
    const reduced = new Uint8ClampedArray((w - 1) * h * 4);
    for (let y = 0; y < h; y++) {
      const source = y * w * 4, dest = y * (w - 1) * 4, cut = seam[y] * 4;
      reduced.set(data.subarray(source, source + cut), dest);
      reduced.set(data.subarray(source + cut + 4, source + w * 4), dest + cut);
    }
    if (seam[Math.round(clamp(cy, 0, h - 1))] < cx) cx--;
    current = { width: w - 1, height: h, data: reduced };
    if (n % 8 === 7 || n === total - 1) {
      onProgress((n + 1) / total);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }
  return current;
}
