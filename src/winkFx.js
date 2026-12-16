import { makeImage } from './engines/imageOps.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hash = (n) => { let x = (n * 1664525 + 1013904223) >>> 0; x ^= x >>> 16; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296; };
export const hasWinkEffects = (s) => !!(s.fxSparkles || s.fxGlitter || s.fxGlasses || s.fxMustache || s.fxHat || s.fxCrown);
export const needsWinkFaceEffects = (s) => !!(s.fxGlasses || s.fxMustache || s.fxHat || s.fxCrown);

function dot(out, x, y, radius, rgb, opacity = 1) {
  const { width: w, height: h, data } = out;
  const r = Math.max(.5, radius);
  for (let yy = Math.max(0, Math.floor(y - r - 1)); yy <= Math.min(h - 1, Math.ceil(y + r + 1)); yy++) {
    for (let xx = Math.max(0, Math.floor(x - r - 1)); xx <= Math.min(w - 1, Math.ceil(x + r + 1)); xx++) {
      const a = opacity * clamp(r + .6 - Math.hypot(xx - x, yy - y), 0, 1);
      if (!a) continue;
      const p = (yy * w + xx) * 4;
      for (let c = 0; c < 3; c++) data[p + c] = data[p + c] * (1 - a) + rgb[c] * a;
    }
  }
}

function line(out, x0, y0, x1, y1, radius, rgb, opacity = 1) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.7));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    dot(out, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, rgb, opacity);
  }
}

function ellipse(out, cx, cy, rx, ry, rgb, fill = true, opacity = 1, width = 1) {
  if (rx <= 0 || ry <= 0) return;
  if (!fill) {
    const steps = Math.ceil(2 * Math.PI * Math.max(rx, ry) * 1.5);
    for (let i = 0; i < steps; i++) {
      const a = 2 * Math.PI * i / steps;
      dot(out, cx + rx * Math.cos(a), cy + ry * Math.sin(a), width, rgb, opacity);
    }
    return;
  }
  for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(out.height - 1, Math.ceil(cy + ry)); y++) {
    const t = (y - cy) / ry;
    if (Math.abs(t) > 1) continue;
    const extent = rx * Math.sqrt(1 - t * t);
    for (let x = Math.max(0, Math.ceil(cx - extent)); x <= Math.min(out.width - 1, Math.floor(cx + extent)); x++) dot(out, x, y, .5, rgb, opacity);
  }
}

function polygon(out, points, rgb, opacity = 1) {
  const minY = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1]))));
  const maxY = Math.min(out.height - 1, Math.ceil(Math.max(...points.map((p) => p[1]))));
  for (let y = minY; y <= maxY; y++) {
    const intersections = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) intersections.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      for (let x = Math.max(0, Math.ceil(intersections[i])); x <= Math.min(out.width - 1, Math.floor(intersections[i + 1])); x++) dot(out, x, y, .5, rgb, opacity);
    }
  }
}

function sparkle(out, x, y, r, rgb, opacity) {
  dot(out, x, y, r * 1.7, rgb, opacity * .13);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line(out, x, y, x + dx * r, y + dy * r, Math.max(.7, r * .13), rgb, opacity);
  dot(out, x, y, Math.max(.9, r * .24), [255, 255, 255], opacity);
}

function glasses(out, face, amount) {
  const [a, b] = face.landmarks;
  const left = a[0] < b[0] ? a : b, right = a[0] < b[0] ? b : a;
  const d = Math.hypot(right[0] - left[0], right[1] - left[1]) || face.w * .4;
  const rx = d * .32, ry = d * .27, stroke = Math.max(1.2, d * .055);
  const frame = [71, 48, 83];
  for (const e of [left, right]) {
    ellipse(out, e[0], e[1], rx * .86, ry * .86, [143, 118, 164], true, .12 + amount * .14);
    ellipse(out, e[0], e[1], rx, ry, frame, false, .9, stroke);
    line(out, e[0] - rx * .45, e[1] - ry * .55, e[0] + rx * .18, e[1] - ry * .75, .7, [255, 255, 255], .65);
  }
  line(out, left[0] + rx, left[1] - ry * .13, right[0] - rx, right[1] - ry * .13, stroke, frame);
  line(out, left[0] - rx, left[1] - ry * .13, left[0] - rx * 1.6, left[1] - ry * .4, stroke, frame);
  line(out, right[0] + rx, right[1] - ry * .13, right[0] + rx * 1.6, right[1] - ry * .4, stroke, frame);
}

function mustache(out, face, amount) {
  const [, , nose, a, b] = face.landmarks;
  const left = a[0] < b[0] ? a : b, right = a[0] < b[0] ? b : a;
  const width = Math.max(4, right[0] - left[0]), cx = (left[0] + right[0]) / 2;
  const cy = nose[1] + (Math.min(left[1], right[1]) - nose[1]) * .65;
  const rise = Math.max(2, width * .18);
  const dark = [70, 44, 51];
  polygon(out, [[cx, cy + rise * .12], [cx - width * .22, cy - rise * .38], [cx - width * .5, cy - rise * .05], [cx - width * .53, cy + rise * .58], [cx - width * .18, cy + rise * .72]], dark, .75 + amount * .25);
  polygon(out, [[cx, cy + rise * .12], [cx + width * .22, cy - rise * .38], [cx + width * .5, cy - rise * .05], [cx + width * .53, cy + rise * .58], [cx + width * .18, cy + rise * .72]], dark, .75 + amount * .25);
  line(out, cx - width * .36, cy + rise * .12, cx - width * .08, cy + rise * .3, .7, [168, 124, 120], .6);
}

function hat(out, face, amount, pattern) {
  const { x, y, w, h } = face;
  const base = y - h * .53, top = base - h * .43;
  const half = w * .54, brim = w * .79;
  const crown = [[x - half * .85, top], [x + half * .85, top], [x + half, base - h * .06], [x - half, base - h * .06]];
  polygon(out, crown, [146, 99, 156], .82 + amount * .18);
  if (pattern === 'stripes') for (let i = -2; i <= 2; i++) line(out, x + i * w * .16, top + h * .04, x + (i + .25) * w * .16, base - h * .09, Math.max(.8, w * .012), [244, 203, 216], .75);
  else if (pattern === 'stars') for (let i = 0; i < 5; i++) sparkle(out, x + (i - 2) * w * .17, top + h * (.12 + (i % 2) * .13), Math.max(2, w * .035), [255, 225, 174], .8);
  else for (let i = 0; i < 9; i++) dot(out, x + ((i % 3) - 1) * w * .21, top + h * (.1 + Math.floor(i / 3) * .11), Math.max(1, w * .022), [250, 218, 228], .8);
  polygon(out, [[x - brim, base - h * .1], [x + brim, base - h * .1], [x + brim * .83, base + h * .04], [x - brim * .83, base + h * .04]], [95, 66, 114], .95);
  line(out, x - brim * .75, base - h * .09, x + brim * .75, base - h * .09, Math.max(1, w * .018), [255, 215, 220], .65);
}

function crown(out, face, amount) {
  const { x, y, w, h } = face;
  const base = y - h * .53, top = base - h * .44, half = w * .53;
  const points = [[x - half, base], [x - half * 1.12, top + h * .06], [x - half * .54, top + h * .23], [x - half * .3, top - h * .03], [x, top + h * .2], [x + half * .3, top - h * .03], [x + half * .54, top + h * .23], [x + half * 1.12, top + h * .06], [x + half, base]];
  polygon(out, points, [247, 192, 75], .86 + amount * .14);
  line(out, x - half, base - h * .06, x + half, base - h * .06, Math.max(1, w * .028), [166, 111, 55]);
  for (const [dx, color] of [[-.32, [206, 96, 132]], [0, [92, 166, 200]], [.32, [206, 96, 132]]]) dot(out, x + dx * w, base - h * .11, Math.max(2, w * .045), color, .9);
  sparkle(out, x, top - h * .03, Math.max(3, w * .09), [255, 243, 189], .8);
}

export function applyWinkEffects(image, faces = [], settings = {}) {
  if (!hasWinkEffects(settings)) return { image, accessoriesSkipped: false };
  const out = makeImage(image.width, image.height, new Uint8ClampedArray(image.data));
  const amount = clamp(Number(settings.fxAmount ?? .6), 0, 1);
  const size = Math.min(out.width, out.height);
  if (settings.fxGlitter) {
    const n = Math.round(55 + 115 * amount);
    for (let i = 0; i < n; i++) {
      const x = hash(i * 7 + 13) * out.width, y = hash(i * 11 + 29) * out.height;
      const color = i % 3 === 0 ? [255, 231, 157] : i % 3 === 1 ? [245, 186, 216] : [184, 225, 249];
      dot(out, x, y, Math.max(.8, size * (.0017 + .0014 * hash(i * 19))), color, .4 + amount * .35);
    }
  }
  if (settings.fxSparkles) {
    const n = Math.round(7 + 15 * amount);
    for (let i = 0; i < n; i++) {
      const x = hash(i * 17 + 7) * out.width, y = hash(i * 23 + 31) * out.height;
      const r = Math.max(2.5, size * (.008 + .008 * hash(i * 29)));
      sparkle(out, x, y, r, i % 2 ? [255, 224, 161] : [255, 255, 255], .68 + amount * .28);
    }
  }
  const accessoriesSkipped = needsWinkFaceEffects(settings) && !faces.length;
  for (const face of faces) {
    if (settings.fxHat && !settings.fxCrown) hat(out, face, amount, settings.fxHatPattern || 'dots');
    if (settings.fxCrown) crown(out, face, amount);
    if (settings.fxGlasses) glasses(out, face, amount);
    if (settings.fxMustache) mustache(out, face, amount);
  }
  return { image: out, accessoriesSkipped };
}
