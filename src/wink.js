import { canvasToBlob, imageDataToCanvas, loadImage, toImageData } from './engines/canvas';
import { applyBeautyROI } from './engines/imageOps';
import { detectFaces } from './engines/onnx';
import { applyWinkRetouch } from './winkRetouch';
import { applyWinkTone, contentAwareShrink } from './winkCore';
import { applyWinkShape, hasShapeEdits } from './winkShape';
import { applyWinkArt } from './winkArt';
import { applyWinkEffects, hasWinkEffects, needsWinkFaceEffects } from './winkFx';
export { defaultWink, winkPresets } from './winkCore';

const hasPortraitEdits = (settings) => hasShapeEdits(settings) || ['skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].some((key) => (settings[key] || 0) > 0);
const checkAbort = (signal) => { if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); };

// Decode and detect once per photo. Reusing this small image keeps slider previews responsive.
export async function prepareWinkPreview(photoURL, signal) {
  const photo = await loadImage(photoURL);
  checkAbort(signal);
  const image = toImageData(photo, 640);
  let faces = [];
  try { faces = (await detectFaces(image)).filter((face) => face.w >= 20 && face.h >= 20); }
  catch (error) { console.warn('Qute Wink: preview face detection skipped', error); }
  checkAbort(signal);
  return { image, faces, retouchCache: new Map() };
}

export async function renderWinkPreview(prepared, settings, signal) {
  checkAbort(signal);
  let image = prepared.image;
  let faces = prepared.faces;
  let legsSkipped = settings.legs > 0 && (prepared.faces.length !== 1 || prepared.faces[0].h > image.height * .22 || prepared.faces[0].y > image.height * .43);
  if (hasPortraitEdits(settings) && prepared.faces.length) {
    const key = ['skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots', 'part', 'hairDensity', 'hairPuff', 'eyes', 'nose', 'chin', 'fullerLips', 'lipTint', 'legs', 'legStart'].map((name) => settings[name] || 0).join(',');
    if (prepared.retouchCache.has(key)) {
      const cached = prepared.retouchCache.get(key);
      image = cached.image; faces = cached.faces;
    }
    else {
      const shaped = applyWinkShape(image, prepared.faces, settings);
      legsSkipped = shaped.legsSkipped;
      faces = shaped.faces;
      image = applyWinkRetouch(shaped.image, shaped.faces, settings);
      if (settings.skin > 0 || settings.lipTint > 0) image = applyBeautyROI(image, shaped.faces, { smooth: Math.min(0.35, settings.skin || 0), brighten: Math.min(0.18, (settings.skin || 0) * 0.4), lips: Math.min(0.35, (settings.lipTint || 0) * 0.35) });
      prepared.retouchCache.set(key, { image, faces });
      if (prepared.retouchCache.size > 4) prepared.retouchCache.delete(prepared.retouchCache.keys().next().value);
    }
  }
  else if (settings.legs > 0) legsSkipped = true;
  checkAbort(signal);
  image = applyWinkTone(image, settings);
  if (settings.squeeze < 0.999 && settings.subject) {
    const width = image.width;
    image = await contentAwareShrink(image, settings.squeeze, settings.subject, { signal });
    const scale = image.width / width;
    faces = faces.map((f) => ({ ...f, x: f.x * scale, w: f.w * scale, landmarks: f.landmarks.map(([x, y]) => [x * scale, y]) }));
  }
  checkAbort(signal);
  const art = applyWinkArt(image, settings, faces);
  image = art.image;
  checkAbort(signal);
  const fx = applyWinkEffects(image, faces, settings);
  image = fx.image;
  checkAbort(signal);
  const blob = await canvasToBlob(imageDataToCanvas(image));
  checkAbort(signal);
  return { blob, width: image.width, height: image.height, legsSkipped, artFallback: art.fallback, accessoriesSkipped: fx.accessoriesSkipped };
}

export async function runWink({ photoURL, settings, signal, onStep = () => {}, onProgress = () => {} }) {
  const check = () => checkAbort(signal);
  onStep('winkReading');
  const photo = await loadImage(photoURL);
  const squeeze = Number(settings.squeeze) < 0.999;
  let image = toImageData(photo, squeeze ? 720 : settings.artStyle !== 'none' ? 1800 : 2400);
  check();
  let skinSkipped = false;
  let legsSkipped = false;
  let artFaces = [];
  if (hasPortraitEdits(settings)) {
    onStep('winkPortraitStep');
    try {
      const faces = (await detectFaces(image)).filter((face) => face.w >= 20 && face.h >= 20);
      check();
      if (faces.length) {
        const shaped = applyWinkShape(image, faces, settings);
        legsSkipped = shaped.legsSkipped;
        artFaces = shaped.faces;
        image = applyWinkRetouch(shaped.image, shaped.faces, settings);
        if (settings.skin > 0 || settings.lipTint > 0) image = applyBeautyROI(image, shaped.faces, { smooth: Math.min(0.35, settings.skin || 0), brighten: Math.min(0.18, (settings.skin || 0) * 0.4), lips: Math.min(0.35, (settings.lipTint || 0) * 0.35) });
      }
      else { skinSkipped = true; legsSkipped = settings.legs > 0; }
    } catch (error) { skinSkipped = true; legsSkipped = settings.legs > 0; console.warn('Qute Wink: portrait retouch skipped', error); }
  }
  else if (settings.artStyle === 'oneLine' || needsWinkFaceEffects(settings)) {
    try { artFaces = (await detectFaces(image)).filter((face) => face.w >= 20 && face.h >= 20); }
    catch (error) { console.warn('Qute Wink: one-line face detection skipped', error); }
  }
  check();
  onStep('winkToneStep');
  image = applyWinkTone(image, settings);
  if (squeeze) {
    check();
    onStep('winkSqueezeStep');
    const width = image.width;
    image = await contentAwareShrink(image, settings.squeeze, settings.subject, { signal, onProgress });
    const scale = image.width / width;
    artFaces = artFaces.map((f) => ({ ...f, x: f.x * scale, w: f.w * scale, landmarks: f.landmarks.map(([x, y]) => [x * scale, y]) }));
  }
  check();
  if (settings.artStyle !== 'none') onStep('winkArtStep');
  const art = applyWinkArt(image, settings, artFaces);
  image = art.image;
  check();
  if (hasWinkEffects(settings)) onStep('winkFxStep');
  const fx = applyWinkEffects(image, artFaces, settings);
  image = fx.image;
  check();
  onStep('winkExportStep');
  const blob = await canvasToBlob(imageDataToCanvas(image), image.width * image.height > 4.2e6 ? 'image/jpeg' : 'image/png', 0.94);
  return { blob, width: image.width, height: image.height, skinSkipped, legsSkipped, artFallback: art.fallback, accessoriesSkipped: fx.accessoriesSkipped };
}
