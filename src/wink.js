import { canvasToBlob, imageDataToCanvas, loadImage, toImageData } from './engines/canvas';
import { applyBeautyROI } from './engines/imageOps';
import { detectFaces } from './engines/onnx';
import { applyWinkRetouch } from './winkRetouch';
import { applyWinkTone, contentAwareShrink } from './winkCore';
export { defaultWink, winkPresets } from './winkCore';

export async function runWink({ photoURL, settings, signal, onStep = () => {}, onProgress = () => {} }) {
  const check = () => { if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); };
  onStep('winkReading');
  const photo = await loadImage(photoURL);
  const squeeze = Number(settings.squeeze) < 0.999;
  let image = toImageData(photo, squeeze ? 720 : 2400);
  check();
  let skinSkipped = false;
  if (['skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].some((key) => (settings[key] || 0) > 0)) {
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
