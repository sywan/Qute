import { canvasToBlob, imageDataToCanvas, loadImage, toImageData } from './engines/canvas';
import { applyBeautyROI } from './engines/imageOps';
import { detectFaces } from './engines/onnx';
import { applyWinkRetouch } from './winkRetouch';
import { applyWinkTone, contentAwareShrink } from './winkCore';
export { defaultWink, winkPresets } from './winkCore';

const hasPortraitEdits = (settings) => ['skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].some((key) => (settings[key] || 0) > 0);
const checkAbort = (signal) => { if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); };

// Decode and detect once per photo. Reusing this small image keeps slider previews responsive.
export async function prepareWinkPreview(photoURL, signal) {
  const photo = await loadImage(photoURL);
  checkAbort(signal);
  const image = toImageData(photo, 640);
  let faces = [];
  try { faces = (await detectFaces(image)).filter((face) => face.w >= 30 && face.h >= 30); }
  catch (error) { console.warn('Qute Wink: preview face detection skipped', error); }
  checkAbort(signal);
  return { image, faces, retouchCache: new Map() };
}

export async function renderWinkPreview(prepared, settings, signal) {
  checkAbort(signal);
  let image = prepared.image;
  if (hasPortraitEdits(settings) && prepared.faces.length) {
    const key = ['skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].map((name) => settings[name] || 0).join(',');
    if (prepared.retouchCache.has(key)) image = prepared.retouchCache.get(key);
    else {
      image = applyWinkRetouch(image, prepared.faces, settings);
      if (settings.skin > 0) image = applyBeautyROI(image, prepared.faces, { smooth: Math.min(0.35, settings.skin), brighten: Math.min(0.18, settings.skin * 0.4), lips: 0 });
      prepared.retouchCache.set(key, image);
      if (prepared.retouchCache.size > 4) prepared.retouchCache.delete(prepared.retouchCache.keys().next().value);
    }
  }
  checkAbort(signal);
  image = applyWinkTone(image, settings);
  if (settings.squeeze < 0.999 && settings.subject) image = await contentAwareShrink(image, settings.squeeze, settings.subject, { signal });
  checkAbort(signal);
  const blob = await canvasToBlob(imageDataToCanvas(image));
  checkAbort(signal);
  return { blob, width: image.width, height: image.height };
}

export async function runWink({ photoURL, settings, signal, onStep = () => {}, onProgress = () => {} }) {
  const check = () => checkAbort(signal);
  onStep('winkReading');
  const photo = await loadImage(photoURL);
  const squeeze = Number(settings.squeeze) < 0.999;
  let image = toImageData(photo, squeeze ? 720 : 2400);
  check();
  let skinSkipped = false;
  if (hasPortraitEdits(settings)) {
    onStep('winkPortraitStep');
    try {
      const faces = (await detectFaces(image)).filter((face) => face.w >= 30 && face.h >= 30);
      check();
      if (faces.length) {
        image = applyWinkRetouch(image, faces, settings);
        if (settings.skin > 0) image = applyBeautyROI(image, faces, { smooth: Math.min(0.35, settings.skin), brighten: Math.min(0.18, settings.skin * 0.4), lips: 0 });
      }
      else skinSkipped = true;
    } catch (error) { skinSkipped = true; console.warn('Qute Wink: portrait retouch skipped', error); }
  }
  check();
  onStep('winkToneStep');
  image = applyWinkTone(image, settings);
  if (squeeze) {
    check();
    onStep('winkSqueezeStep');
    image = await contentAwareShrink(image, settings.squeeze, settings.subject, { signal, onProgress });
  }
  check();
  onStep('winkExportStep');
  const blob = await canvasToBlob(imageDataToCanvas(image), image.width * image.height > 4.2e6 ? 'image/jpeg' : 'image/png', 0.94);
  return { blob, width: image.width, height: image.height, skinSkipped };
}
