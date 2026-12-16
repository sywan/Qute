import { makeImage } from './engines/imageOps.js';

export const lineLooks = [
  { id: 'clean', group: 'line', mark: '◇' },
  { id: 'delicate', group: 'line', mark: '〰' },
  { id: 'neon', group: 'line', mark: '✧' },
  { id: 'oneLine', group: 'line', mark: '∞' },
  { id: 'graphite', group: 'sketch', mark: '✎' },
  { id: 'charcoal', group: 'sketch', mark: '◩' },
  { id: 'colored', group: 'sketch', mark: '✿' },
  { id: 'hatch', group: 'sketch', mark: '▧' }
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const grain = (x, y) => (((x * 374761393 + y * 668265263) ^ ((x + y) * 1274126177)) >>> 0) % 17 - 8;

function luminance(image) {
  const gray = new Float32Array(image.width * image.height);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = .299 * image.data[p] + .587 * image.data[p + 1] + .114 * image.data[p + 2];
  }
  return gray;
}

// Two-pass box smoothing keeps the edge detector reasonably quiet on camera noise.
function blur(gray, w, h, radius) {
  const temp = new Float32Array(gray.length), out = new Float32Array(gray.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, count = 0;
    for (let dx = -radius; dx <= radius; dx++) {
      const xx = clamp(x + dx, 0, w - 1);
      sum += gray[y * w + xx]; count++;
    }
    temp[y * w + x] = sum / count;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, count = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const yy = clamp(y + dy, 0, h - 1);
      sum += temp[yy * w + x]; count++;
    }
    out[y * w + x] = sum / count;
  }
  return out;
}

// Sobel + nonmaximum suppression + two-threshold connectivity. This extracts thin image
// contours; it does not infer a semantic drawing or invent features hidden in the photo.
export function findLines(image, detail = .5) {
  const { width: w, height: h } = image, gray = luminance(image), soft = blur(gray, w, h, detail > .7 ? 1 : 2);
  const mag = new Float32Array(w * h), dir = new Uint8Array(w * h), candidates = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = -soft[i - w - 1] - 2 * soft[i - 1] - soft[i + w - 1] + soft[i - w + 1] + 2 * soft[i + 1] + soft[i + w + 1];
    const gy = -soft[i - w - 1] - 2 * soft[i - w] - soft[i - w + 1] + soft[i + w - 1] + 2 * soft[i + w] + soft[i + w + 1];
    mag[i] = Math.hypot(gx, gy) / 4;
    const angle = Math.atan2(gy, gx) * 180 / Math.PI;
    const a = ((angle + 180) % 180);
    dir[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
  }
  const high = 30 - clamp(detail, 0, 1) * 12, low = high * .4;
  const queue = new Int32Array(w * h);
  let tail = 0;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, m = mag[i];
    if (m < low) continue;
    const d = dir[i], step = d === 0 ? 1 : d === 1 ? w + 1 : d === 2 ? w : w - 1;
    if (m < mag[i - step] || m < mag[i + step]) continue;
    candidates[i] = m >= high ? 2 : 1;
    if (candidates[i] === 2) queue[tail++] = i;
  }
  const lines = new Uint8Array(w * h);
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    if (lines[i]) continue;
    lines[i] = 1;
    for (const offset of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
      const n = i + offset;
      if (n >= 0 && n < lines.length && candidates[n] === 1) {
        candidates[n] = 2;
        queue[tail++] = n;
      }
    }
  }
  return { lines, gray };
}

function plot(image, x, y, radius, rgb) {
  const { width: w, height: h, data } = image;
  const r = Math.max(.7, radius);
  for (let yy = Math.max(0, Math.floor(y - r - 1)); yy <= Math.min(h - 1, Math.ceil(y + r + 1)); yy++) {
    for (let xx = Math.max(0, Math.floor(x - r - 1)); xx <= Math.min(w - 1, Math.ceil(x + r + 1)); xx++) {
      const alpha = clamp(r + .5 - Math.hypot(xx - x, yy - y), 0, 1);
      if (!alpha) continue;
      const p = (yy * w + xx) * 4;
      for (let c = 0; c < 3; c++) data[p + c] = data[p + c] * (1 - alpha) + rgb[c] * alpha;
    }
  }
}

// A deliberately abstract continuous stroke based on one detected face's five landmarks.
// This is a single connected line, but it cannot recover the subject's exact hairstyle.
function oneLinePortrait(image, face, strength, paper) {
  const out = makeImage(image.width, image.height);
  const bg = 253 - Math.round(paper * 9);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = bg; out.data[i + 1] = bg - 1; out.data[i + 2] = bg - 3; out.data[i + 3] = 255;
  }
  const { x, y, w, h, landmarks } = face;
  const [eyeA, eyeB, nose, mouthA, mouthB] = landmarks;
  const eyes = [eyeA, eyeB].sort((a, b) => a[0] - b[0]);
  const mouth = [mouthA, mouthB].sort((a, b) => a[0] - b[0]);
  const points = [
    [x - w * 1.25, y + h * 1.35], [x - w * .72, y + h * .82], [x - w * .62, y + h * .25],
    [x - w * .65, y - h * .26], [x - w * .42, y - h * .75], [x, y - h * .87],
    [x + w * .51, y - h * .61], [x + w * .67, y - h * .12], [x + w * .53, y + h * .36],
    [x + w * .12, y + h * .66], [x - w * .35, y + h * .43], [eyes[0][0] - w * .17, eyes[0][1]],
    eyes[0], [eyes[0][0] + w * .16, eyes[0][1]], [nose[0], nose[1] - h * .1],
    [eyes[1][0] - w * .15, eyes[1][1]], eyes[1], [eyes[1][0] + w * .16, eyes[1][1]],
    [nose[0] + w * .08, nose[1]], nose, [mouth[0][0] - w * .08, mouth[0][1]],
    mouth[0], [x, (mouth[0][1] + mouth[1][1]) / 2 + h * .045], mouth[1],
    [x + w * .18, y + h * .55], [x + w * .38, y + h * .96], [x + w * 1.23, y + h * 1.3]
  ];
  const width = Math.max(.85, Math.min(2.8, w * .012)) * (.75 + strength * .45);
  const ink = [35, 37, 43];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
    const steps = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 1.5));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const px = .5 * ((2 * b[0]) + (-a[0] + c[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (-a[0] + 3 * b[0] - 3 * c[0] + d[0]) * t3);
      const py = .5 * ((2 * b[1]) + (-a[1] + c[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * t3);
      plot(out, px, py, width, ink);
    }
  }
  return out;
}

export function applyWinkArt(image, settings, faces = []) {
  const style = settings.artStyle || 'none';
  if (style === 'none') return { image, fallback: false };
  const strength = clamp(Number(settings.artStrength ?? .85), 0, 1);
  const detail = clamp(Number(settings.artDetail ?? .55), 0, 1);
  const paper = clamp(Number(settings.artPaper ?? .25), 0, 1);
  if (strength === 0) return { image, fallback: false };
  const fallback = style === 'oneLine' && faces.length !== 1;
  if (style === 'oneLine' && !fallback) return { image: oneLinePortrait(image, faces[0], strength, paper), fallback: false };
  const selected = fallback ? 'clean' : style;
  const { width: w, height: h, data } = image;
  const { lines, gray } = findLines(image, detail);
  const out = makeImage(w, h);
  const dark = selected === 'neon';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4, edge = lines[i] ? 1 : 0;
    const noise = grain(x, y) * paper * (selected === 'charcoal' ? 3.2 : selected === 'graphite' || selected === 'colored' ? 1.7 : .65);
    const shade = (255 - gray[i]) / 255;
    let r, g, b;
    if (dark) {
      const glow = edge * strength;
      r = 14 + 215 * glow; g = 15 + 190 * glow; b = 25 + 225 * glow;
    } else if (selected === 'delicate') {
      const ink = edge * strength;
      r = 253 - ink * (253 - data[p] * .52) - noise;
      g = 252 - ink * (252 - data[p + 1] * .55) - noise;
      b = 249 - ink * (249 - data[p + 2] * .59) - noise;
    } else if (selected === 'graphite' || selected === 'charcoal' || selected === 'hatch') {
      const charcoal = selected === 'charcoal', hatch = selected === 'hatch';
      const tone = charcoal ? shade * .93 : shade * .47;
      const diagonal = ((x + y) % 9 <= 1 || (shade > .6 && (x - y + h * 9) % 9 <= 1));
      const hatchMark = hatch && diagonal && shade > .24 ? Math.min(.55, shade * .75) : 0;
      const mark = strength * (tone + edge * (charcoal ? .78 : .74) + hatchMark);
      r = 250 - 225 * Math.min(1, mark) - noise;
      g = r - (charcoal ? 1 : 2); b = r - (charcoal ? 2 : 4);
    } else if (selected === 'colored') {
      const wash = .38 + strength * .52;
      const ink = edge * strength * .65;
      r = 250 * (1 - wash) + data[p] * wash - ink * 115 - noise;
      g = 248 * (1 - wash) + data[p + 1] * wash - ink * 115 - noise;
      b = 245 * (1 - wash) + data[p + 2] * wash - ink * 115 - noise;
    } else {
      const value = 254 - edge * strength * 235 - noise;
      r = value; g = value - 1; b = value - 3;
    }
    out.data[p] = clamp(r, 0, 255); out.data[p + 1] = clamp(g, 0, 255); out.data[p + 2] = clamp(b, 0, 255); out.data[p + 3] = data[p + 3];
  }
  return { image: out, fallback };
}
