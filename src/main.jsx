import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initialLanguage, messages } from './i18n';
import { runPipeline } from './engines/pipeline';
import { engineById, engineLabel, setServerEngineInfo, settingsForGoal, withReference, withServerEngines } from './engines/registry';
import { fetchServerEngines, normalizeServerURL } from './engines/server';
import { classifyError, slowAfter } from './engines/errors';
import { describePipeline } from './engines/summary';
import StylePanel from './StylePanel';
import WinkPanel from './WinkPanel';
import { defaultWink, prepareWinkPreview, renderWinkPreview, runWink } from './wink';
import { shapeKeys } from './winkShape';
import { hasWinkEffects } from './winkFx';
import { emptyHistory, rememberEdit, redoEdit, undoEdit } from './editHistory';
import { ACCEPT, normalizeImageFile } from './imageDecode';
import { artworkImage, artworkThumb, artworks } from './artworks';
import { cameraFilter, cameraPresets, defaultCameraSettings, renderCameraFrame } from './cameraEffects';
import './styles.css';

const base = import.meta.env.BASE_URL;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'; // from package.json (vite.config.js)
const styles = [
  { id: 'none', label: 'noReference', description: 'noReferenceDesc', image: null },
  ...artworks.map((art) => ({ ...art, image: artworkImage(base, art.id), thumb: artworkThumb(base, art.id) })),
  { id: 'custom', label: 'custom', description: 'customDesc', image: null }
];
const quickWinkFilter = (settings) => ({
  filter: `brightness(${(2 ** (settings.exposure || 0)).toFixed(3)}) contrast(${(1 + (settings.contrast || 0)).toFixed(3)}) saturate(${(1 + (settings.vibrance || 0)).toFixed(3)})`
});

function App() {
  const [language, setLanguage] = useState(initialLanguage);
  const t = (key) => messages[language][key];
  const [photo, setPhoto] = useState(null);
  const [reference, setReference] = useState(null);
  const [styleId, setStyleId] = useState('none');
  const [goal, setGoal] = useState('cute');
  const [mode, setMode] = useState('style');
  const [winkSettings, setWinkSettings] = useState(defaultWink);
  const [winkHistory, setWinkHistory] = useState(emptyHistory);
  const [styleHistory, setStyleHistory] = useState(emptyHistory);
  const [previewPrepared, setPreviewPrepared] = useState(null);
  const [winkPreview, setWinkPreview] = useState(null);
  const [previewStatus, setPreviewStatus] = useState('idle');
  const [serverURL, setServerURLState] = useState(() => { try { return localStorage.getItem('qute-server-url') || ''; } catch { return ''; } });
  const [serverEngines, setServerEngines] = useState([]);
  const [serverState, setServerState] = useState('idle');
  const [settings, setSettings] = useState(() => settingsForGoal('cute'));
  const [result, setResult] = useState(null);
  const [resultMeta, setResultMeta] = useState(null);
  const [phase, setPhase] = useState('idle');
  const [statusKey, setStatusKey] = useState('');
  const [progress, setProgress] = useState(null); // { key, index, total, steps, startedAt, stepAt }
  const [runError, setRunError] = useState(null); // { key, hint, detail, step }
  const [lastRunMs, setLastRunMs] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const runRef = useRef({ id: 0, controller: null });
  const [formatHint, setFormatHint] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraRequesting, setCameraRequesting] = useState(false);
  const [cameraSettings, setCameraSettings] = useState(defaultCameraSettings);
  const [cameraPreset, setCameraPreset] = useState('natural');
  const [referenceDragging, setReferenceDragging] = useState(false);
  const fileInput = useRef(null);
  const referenceInput = useRef(null);
  const video = useRef(null);
  const cameraStream = useRef(null);
  const photoRef = useRef(null);
  const referenceRef = useRef(null);
  const resultRef = useRef(null);
  const winkPreviewRef = useRef(null);
  const studioRef = useRef(null);
  const modeTabsRef = useRef(null);
  const previewPanelsRef = useRef(null);
  const [previewSplit, setPreviewSplit] = useState(50);
  const updatePreviewSplit = (clientX) => {
    const rect = previewPanelsRef.current?.getBoundingClientRect();
    if (rect?.width) setPreviewSplit(Math.max(25, Math.min(75, Math.round((clientX - rect.left) / rect.width * 100))));
  };

  useEffect(() => {
    const tabs = modeTabsRef.current;
    const studio = studioRef.current;
    if (!tabs || !studio) return undefined;
    const updateHeight = () => studio.style.setProperty('--studio-tabs-height', `${Math.ceil(tabs.getBoundingClientRect().height) + 8}px`);
    updateHeight();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateHeight);
    observer?.observe(tabs);
    window.addEventListener('resize', updateHeight);
    return () => { observer?.disconnect(); window.removeEventListener('resize', updateHeight); };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'zh-TW' ? 'zh-Hant' : 'en';
    document.title = language === 'zh-TW' ? 'Qute · 映趣 | 畫風轉換與俏俏修' : 'Qute · 映趣 | Photo styles and natural edits';
    localStorage.setItem('qute-language', language);
  }, [language]);
  useEffect(() => {
    if (cameraOpen && video.current && cameraStream.current) video.current.srcObject = cameraStream.current;
  }, [cameraOpen]);
  useEffect(() => () => {
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    [photoRef, referenceRef, resultRef, winkPreviewRef].forEach((ref) => { if (ref.current) URL.revokeObjectURL(ref.current); });
  }, []);
  useEffect(() => {
    if (mode !== 'wink' || !photo?.url || cameraOpen) { setPreviewPrepared(null); setPreviewStatus('idle'); return undefined; }
    const controller = new AbortController();
    let active = true;
    setPreviewPrepared(null);
    setPreviewStatus('preparing');
    prepareWinkPreview(photo.url, controller.signal).then((prepared) => {
      if (active) setPreviewPrepared({ ...prepared, url: photo.url });
    }).catch((error) => {
      if (active && error.name !== 'AbortError') { console.warn('Qute Wink preview unavailable', error); setPreviewStatus('error'); }
    });
    return () => { active = false; controller.abort(); };
  }, [mode, photo?.url, cameraOpen]);
  useEffect(() => {
    if (mode !== 'wink' || !previewPrepared || previewPrepared.url !== photo?.url) return undefined;
    const controller = new AbortController();
    let active = true;
    setPreviewStatus('rendering');
    const timer = setTimeout(async () => {
      try {
        const output = await renderWinkPreview(previewPrepared, winkSettings, controller.signal);
        if (!active) return;
        const url = URL.createObjectURL(output.blob);
        try {
          const decoded = new Image();
          decoded.src = url;
          await decoded.decode();
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
        if (!active) { URL.revokeObjectURL(url); return; }
        const previous = winkPreviewRef.current;
        winkPreviewRef.current = url;
        setWinkPreview({ url, blob: output.blob, photoURL: photo.url, key: JSON.stringify(winkSettings), legsSkipped: output.legsSkipped, artFallback: output.artFallback, accessoriesSkipped: output.accessoriesSkipped });
        setPreviewStatus('ready');
        if (previous) setTimeout(() => URL.revokeObjectURL(previous), 1000);
      } catch (error) {
        if (active && error.name !== 'AbortError') { console.warn('Qute Wink preview failed', error); setPreviewStatus('error'); }
      }
    }, 16);
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [mode, photo?.url, previewPrepared, winkSettings]);

  const replaceURL = (ref, url) => {
    if (ref.current) URL.revokeObjectURL(ref.current);
    ref.current = url;
  };
  const stopCamera = () => {
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    cameraStream.current = null;
    if (video.current) video.current.srcObject = null;
    setCameraOpen(false);
  };
  const clearResult = () => {
    if (resultRef.current) {
      const previous = resultRef.current;
      setTimeout(() => URL.revokeObjectURL(previous), 1000);
    }
    resultRef.current = null;
    setResult(null);
    setResultMeta(null);
  };
  const rememberStyle = (key) => setStyleHistory((history) => rememberEdit(history, { goal, styleId, settings }, key));
  const rememberWink = (key) => setWinkHistory((history) => rememberEdit(history, winkSettings, key));
  const changeWink = (update) => {
    const next = typeof update === 'function' ? update(winkSettings) : update;
    const changed = Object.keys(next).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(winkSettings[key]));
    if (!changed.length) return;
    rememberWink(changed.length === 1 ? changed[0] : 'preset:' + next.preset);
    setWinkSettings(next);
    clearResult();
  };
  const applyStyleSnapshot = (value) => { setGoal(value.goal); setStyleId(value.styleId); setSettings(value.settings); clearResult(); setStatusKey(''); };
  const undo = () => {
    if (mode === 'wink') {
      const next = undoEdit(winkHistory, winkSettings);
      setWinkHistory(next.history); setWinkSettings(next.value);
    } else {
      const next = undoEdit(styleHistory, { goal, styleId, settings });
      setStyleHistory(next.history); applyStyleSnapshot(next.value);
    }
    clearResult();
  };
  const redo = () => {
    if (mode === 'wink') {
      const next = redoEdit(winkHistory, winkSettings);
      setWinkHistory(next.history); setWinkSettings(next.value);
    } else {
      const next = redoEdit(styleHistory, { goal, styleId, settings });
      setStyleHistory(next.history); applyStyleSnapshot(next.value);
    }
    clearResult();
  };
  const resetEdits = () => {
    if (mode === 'wink') {
      rememberWink('reset'); setWinkSettings(defaultWink);
    } else {
      rememberStyle('reset'); applyStyleSnapshot({ goal: 'cute', styleId: 'none', settings: settingsForGoal('cute') });
    }
    clearResult(); setStatusKey('');
  };
  const acceptFile = async (file, kind) => {
    if (!file) return;
    let normalized;
    try {
      setStatusKey('readingImage');
      normalized = await normalizeImageFile(file);
    } catch (error) {
      setFormatHint(error.format || '');
      return setStatusKey(error.code || 'badFormat');
    }
    const url = URL.createObjectURL(normalized.file);
    const name = file.name + (normalized.converted ? ' → ' + normalized.file.name.split('.').pop().toUpperCase() : '');
    if (kind === 'photo') {
      replaceURL(photoRef, url);
      setPhoto({ url, name });
      setWinkSettings((current) => ({ ...current, subject: null }));
      setWinkHistory(emptyHistory()); setStyleHistory(emptyHistory());
      clearResult();
      setStatusKey(normalized.converted ? 'convertedReady' : 'ready');
      stopCamera();
    } else {
      setStyleHistory(emptyHistory());
      replaceURL(referenceRef, url);
      setReference({ url, name });
      if (styleId === 'none') setSettings((current) => withReference(current, goal, true));
      setStyleId('custom');
      clearResult();
      setStatusKey(normalized.converted ? 'convertedReference' : '');
    }
  };
  const openCamera = async () => {
    if (cameraRequesting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatusKey('cameraUnsupported');
      return;
    }
    setCameraRequesting(true);
    setStatusKey('cameraOpening');
    try {
      stopCamera();
      cameraStream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      setCameraOpen(true);
      setStatusKey('cameraReady');
    } catch (error) {
      setStatusKey(error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError' ? 'cameraDenied' : error.name === 'NotFoundError' ? 'cameraMissing' : 'cameraFailed');
    } finally { setCameraRequesting(false); }
  };
  const snap = () => {
    if (!video.current?.videoWidth) return setStatusKey('waitCamera');
    const canvas = document.createElement('canvas');
    if (!renderCameraFrame(video.current, canvas, cameraSettings)) return setStatusKey('waitCamera');
    canvas.toBlob((blob) => {
      if (blob) acceptFile(new File([blob], 'qute-camera.jpg', { type: 'image/jpeg' }), 'photo');
    }, 'image/jpeg', 0.94);
  };
  const setCameraAdjustment = (key, value) => {
    setCameraSettings((current) => ({ ...current, [key]: value }));
    setCameraPreset('custom');
  };
  const chooseCameraPreset = (id) => {
    setCameraSettings((current) => ({ ...current, ...cameraPresets[id] }));
    setCameraPreset(id);
  };
  const chooseGoal = (id) => {
    if (id === goal) return;
    rememberStyle('goal:' + id);
    setGoal(id);
    setSettings(settingsForGoal(id, { hasReference: styleId !== 'none', serverEngines }));
    clearResult();
  };
  const chooseReference = (id) => {
    if (id === styleId) return;
    rememberStyle('reference:' + id);
    const hadReference = styleId !== 'none';
    setStyleId(id);
    if ((id !== 'none') !== hadReference) setSettings((current) => withReference(current, goal, id !== 'none'));
    clearResult();
  };
  const updateSettings = (patch) => {
    const key = Object.keys(patch).map((field) => {
      const value = patch[field];
      if (!value || typeof value !== 'object') return field;
      const changed = Object.keys(value).filter((part) => JSON.stringify(value[part]) !== JSON.stringify(settings[field]?.[part]));
      return field + '.' + changed.join('.');
    }).join('|');
    rememberStyle(key);
    setSettings((current) => ({ ...current, ...patch })); clearResult();
  };
  const setServerURL = (value) => {
    setServerURLState(value);
    setStyleHistory(emptyHistory());
    setServerState('idle');
    setServerEngineInfo([]);
    setServerEngines([]);
    setSettings((current) => withServerEngines(current, goal, []));
    try { localStorage.setItem('qute-server-url', value); } catch { /* storage unavailable */ }
  };
  const connectServer = async () => {
    if (!normalizeServerURL(serverURL)) { setServerState('idle'); setServerEngines([]); return; }
    setServerState('checking');
    try {
      const list = await fetchServerEngines(serverURL);
      setServerEngineInfo(list);
      const available = list.filter((e) => e.available && engineById(e.id)?.kind === 'server').map((e) => e.id);
      setServerEngines(available);
      setStyleHistory(emptyHistory());
      setServerState('ok');
      setSettings((current) => withServerEngines(current, goal, available));
    } catch (error) {
      console.error('Qute server check failed', error);
      setServerEngineInfo([]);
      setServerEngines([]);
      setStyleHistory(emptyHistory());
      setServerState('error');
      setSettings((current) => withServerEngines(current, goal, []));
    }
  };
  useEffect(() => { if (normalizeServerURL(serverURL)) connectServer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const generate = async () => {
    if (!photo) return setStatusKey('missingPhoto');
    if (mode === 'wink') {
      if (winkSettings.squeeze < 1 && !winkSettings.subject) return setStatusKey('winkPickFirst');
      const controller = new AbortController();
      const run = { id: runRef.current.id + 1, controller };
      runRef.current = run;
      const startedAt = Date.now();
      const portraitRetouch = [...shapeKeys, 'skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].some((key) => (winkSettings[key] || 0) > 0);
      const steps = ['winkReading', ...(portraitRetouch ? ['winkPortraitStep'] : []), 'winkToneStep', ...(winkSettings.squeeze < 1 ? ['winkSqueezeStep'] : []), ...(winkSettings.artStyle !== 'none' ? ['winkArtStep'] : []), ...(hasWinkEffects(winkSettings) ? ['winkFxStep'] : []), 'winkExportStep'];
      setRunError(null); setPhase('generating'); setStatusKey(''); setNow(startedAt);
      setProgress({ key: steps[0], index: 0, total: steps.length, steps, startedAt, stepAt: startedAt, engineKind: 'browser' });
      try {
        const output = await runWink({ photoURL: photo.url, settings: winkSettings, signal: controller.signal,
          onStep: (key) => { if (runRef.current === run) setProgress((current) => ({ ...current, key, index: steps.indexOf(key), stepAt: Date.now() })); },
          onProgress: (fraction) => { if (runRef.current === run) setProgress((current) => ({ ...current, fraction })); }
        });
        if (runRef.current !== run) return;
        const url = URL.createObjectURL(output.blob);
        replaceURL(resultRef, url);
        setResult({ url, blob: output.blob });
        setResultMeta({ engine: 'wink', width: output.width, height: output.height });
        setLastRunMs(Date.now() - startedAt);
        setStatusKey(output.artFallback ? 'doneWinkArtFallback' : output.accessoriesSkipped ? 'doneWinkFxSkipped' : output.skinSkipped ? 'doneWinkNoFace' : output.legsSkipped ? 'doneWinkLegsSkipped' : 'doneWink');
        return { url, blob: output.blob };
      } catch (error) {
        if (runRef.current !== run) return;
        if (error.name === 'AbortError') setStatusKey('cancelled');
        else { console.error('Qute Wink failed', error); setRunError({ ...classifyError(error, { engineKind: 'browser', step: 'winkToneStep' }), step: '' }); }
      } finally {
        if (runRef.current === run) { setPhase('idle'); setProgress(null); runRef.current = { ...run, controller: null }; }
      }
      return;
    }
    const selected = styles.find((item) => item.id === styleId);
    const referenceURL = styleId === 'custom' ? reference?.url : selected?.image || null;
    if (styleId === 'custom' && !referenceURL) return setStatusKey('missingStyle');
    const controller = new AbortController();
    const run = { id: runRef.current.id + 1, controller };
    runRef.current = run;
    const startedAt = Date.now();
    const engineKind = engineById(settings.engine)?.kind || 'browser';
    let step = '';
    setRunError(null);
    setPhase('generating');
    setStatusKey('');
    setNow(startedAt);
    setProgress({ key: 'loadingPhoto', index: 0, total: 1, steps: ['loadingPhoto'], startedAt, stepAt: startedAt, engineKind });
    try {
      const output = await runPipeline({
        photoURL: photo.url, referenceURL, settings, serverURL: normalizeServerURL(serverURL), signal: controller.signal,
        onStep: (key, info = {}) => {
          if (runRef.current !== run) return;
          step = key;
          setProgress((current) => ({ ...current, key, index: info.index ?? current?.index ?? 0, total: info.total ?? current?.total ?? 1, steps: info.steps || current?.steps || [key], stepAt: Date.now() }));
        }
      });
      if (runRef.current !== run) return;
      const url = URL.createObjectURL(output.blob);
      replaceURL(resultRef, url);
      setResult({ url, blob: output.blob });
      setResultMeta({ engine: output.engine, faces: output.faces, width: output.width, height: output.height, limited: output.limitedBySource });
      setLastRunMs(Date.now() - startedAt);
      const engine = engineById(output.engine);
      const nothing = describePipeline(settings, { hasReference: !!referenceURL, serverEngines }).some((s) => s.key === 'sum_nothing');
      setStatusKey(nothing ? 'doneNothing' : engine.kind === 'server' ? 'doneServer' : Object.values(settings.warp).some((v) => v > 0) && !output.faces ? 'doneNoFaces' : 'done');
    } catch (error) {
      if (runRef.current !== run) return;
      console.error('Qute style transfer failed', error);
      const info = classifyError(error, { engineKind, step });
      if (info.key === 'cancelled') setStatusKey('cancelled');
      else setRunError({ ...info, step });
    } finally {
      if (runRef.current === run) { setPhase('idle'); setProgress(null); runRef.current = { ...run, controller: null }; }
    }
  };
  const cancelRun = () => {
    const run = runRef.current;
    run.controller?.abort();
    // Work already running inside the AI model cannot be interrupted; its result is ignored.
    runRef.current = { id: run.id + 1, controller: null };
    setPhase('idle'); setProgress(null); setStatusKey('cancelled');
  };
  // Elapsed-time ticker, plus errors that escape the pipeline (e.g. a WebAssembly crash).
  useEffect(() => {
    if (phase !== 'generating') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    const onFailure = (event) => {
      const error = event.reason || new Error('Unknown error');
      // Only crashes of the AI runtime end the run; unrelated page errors are ignored.
      if (!/wasm|webassembly|onnx|\bort\b|memory|abort\(/i.test(String(error?.message || error))) return;
      const run = runRef.current;
      run.controller?.abort();
      runRef.current = { id: run.id + 1, controller: null };
      console.error('Qute: uncaught error during transformation', error);
      setRunError({ ...classifyError(error, { engineKind: engineById(settings.engine)?.kind }), step: '' });
      setPhase('idle'); setProgress(null);
    };
    window.addEventListener('unhandledrejection', onFailure);
    return () => { clearInterval(timer); window.removeEventListener('unhandledrejection', onFailure); };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const download = async () => {
    const output = result || (mode === 'wink' ? await generate() : null);
    if (!output) { if (mode !== 'wink') setStatusKey('noResult'); return; }
    const anchor = document.createElement('a');
    anchor.href = output.url;
    anchor.download = 'qute-' + (mode === 'wink' ? 'wink' : goal) + '-' + Date.now() + (output.blob.type === 'image/jpeg' ? '.jpg' : '.png');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setStatusKey('downloadReady');
  };
  const share = async () => {
    const output = result || (mode === 'wink' && winkPreview?.key === JSON.stringify(winkSettings) && winkPreview?.photoURL === photo?.url ? winkPreview : null);
    if (!output) return setStatusKey(mode === 'wink' ? 'winkWaitPreview' : 'noResult');
    const file = new File([output.blob], 'qute-' + (mode === 'wink' ? 'wink' : goal) + (output.blob.type === 'image/jpeg' ? '.jpg' : '.png'), { type: output.blob.type || 'image/png' });
    if (!navigator.canShare?.({ files: [file] }) || !navigator.share) return setStatusKey('shareUnavailable');
    try { await navigator.share({ files: [file], title: 'Qute' }); }
    catch (error) { if (error.name !== 'AbortError') setStatusKey('shareFailed'); }
  };

  const busy = phase !== 'idle';
  const winkPreviewReady = mode === 'wink' && winkPreview?.photoURL === photo?.url && winkPreview?.key === JSON.stringify(winkSettings);
  const winkPreviewImage = winkPreview && photo && winkPreview.photoURL === photo.url ? winkPreview.url : null;
  const winkNeedsFace = [...shapeKeys, 'skin', 'wrinkles', 'eyeLines', 'forehead', 'smileLines', 'spots'].some((key) => (winkSettings[key] || 0) > 0);
  const serverMode = mode === 'style' && engineById(settings.engine)?.kind === 'server';
  const chooseMode = (next) => {
    if (busy || mode === next) return;
    if (cameraOpen) stopCamera();
    setMode(next); clearResult(); setStatusKey(''); setRunError(null);
    requestAnimationFrame(() => {
      if (studioRef.current) window.scrollTo({ top: window.scrollY + studioRef.current.getBoundingClientRect().top + 54, behavior: 'auto' });
    });
  };
  const secs = (ms) => (ms / 1000).toFixed(ms < 10000 ? 1 : 0);
  const statusText = statusKey ? t(statusKey).replace('{format}', (formatHint || '?').toUpperCase()) : '';
  const isDone = statusKey.startsWith('done');
  const progressView = <div className="run-box">
    {progress ? <div className="run-progress" role="status" aria-live="polite">
      <div className="run-head"><strong>{t('progressTitle')}</strong><span>{t('stepOf').replace('{i}', Math.min(progress.index + 1, progress.total)).replace('{n}', progress.total)} · {t('elapsedSec').replace('{s}', secs(now - progress.startedAt))}</span></div>
      <div className="run-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * (progress.index + (progress.fraction || 0)) / progress.total)}>
        <div className="run-bar-done" style={{ width: (100 * (progress.index + (progress.fraction || 0)) / progress.total) + '%' }} />
        <div className="run-bar-current" style={{ left: (100 * (progress.index + (progress.fraction || 0)) / progress.total) + '%', width: (100 * (1 - (progress.fraction || 0)) / progress.total) + '%' }} />
      </div>
      <ol className="run-steps">{progress.steps.map((key, i) => <li key={key} className={i < progress.index ? 'done' : i === progress.index ? 'current' : ''}><span aria-hidden="true">{i < progress.index ? '✓' : i === progress.index ? '●' : '○'}</span>{t(key).replace(/…$/, '')}</li>)}</ol>
      {now - progress.stepAt > slowAfter(progress.key, progress.engineKind) && <p className="run-slow">⏳ {t('slowStep')} {t(progress.key === 'stylizing' ? 'slowStylizing' : progress.key === 'serverWorking' ? 'slowServer' : 'slowGeneric')}</p>}
      <button type="button" className="button button-light run-cancel" onClick={cancelRun}>{t('cancelRun')} ■</button>
    </div>
      : runError ? <div className="run-error" role="alert">
        <strong>⚠ {t('runFailedTitle')}</strong>
        <p>{t(runError.key)}{runError.step ? ' ' + t('failedAtStep').replace('{step}', t(runError.step).replace(/…$/, '')) : ''}</p>
        {runError.hint && <p className="run-hint">{t(runError.hint)}</p>}
        {runError.detail && <details><summary>{t('technicalDetails')}</summary><code>{runError.detail} · v{APP_VERSION} · {mode === 'wink' ? 'wink' : settings.engine}</code></details>}
        <button type="button" className="button button-light" onClick={generate} disabled={!photo}>{t('tryAgain')} ↻</button>
      </div>
      : <p className={'status' + (isDone ? (['done', 'doneServer', 'doneWink'].includes(statusKey) ? ' status-ok' : ' status-warn') : statusKey === 'cancelled' ? '' : statusKey ? ' status-note' : '')} role="status" aria-live="polite">{statusText}{isDone && lastRunMs ? ' ' + t('doneIn').replace('{s}', secs(lastRunMs)) : ''}{!statusKey && !photo ? t('missingPhoto') : ''}</p>}
  </div>;
  const workspace = <div className="workspace" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); acceptFile(event.dataTransfer.files?.[0], 'photo'); }}>
            <div className="workspace-bar"><span>{t('yourPhoto')}</span><span className="muted">{photo?.name || t('noPhoto')}</span></div>
            {cameraOpen ? <div className="camera-state">
              <div className="camera-frame"><video ref={video} autoPlay playsInline muted aria-label={t('cameraPreview')} style={{ filter: cameraFilter(cameraSettings), transform: cameraSettings.mirror ? 'scaleX(-1)' : 'none' }} /><button type="button" className={'camera-mirror' + (cameraSettings.mirror ? ' active' : '')} aria-pressed={cameraSettings.mirror} onClick={() => setCameraSettings((current) => ({ ...current, mirror: !current.mirror }))}>⇄ {t('mirror')}</button></div>
              <div className="camera-editor"><div className="camera-editor-heading"><strong>{t('cameraAdjustments')}</strong><button type="button" onClick={() => { setCameraSettings(defaultCameraSettings); setCameraPreset('natural'); }}>{t('cameraReset')}</button></div>
                <div className="camera-presets" role="group" aria-label={t('cameraPresets')}>{Object.keys(cameraPresets).map((id) => <button type="button" key={id} className={cameraPreset === id ? 'active' : ''} aria-pressed={cameraPreset === id} onClick={() => chooseCameraPreset(id)}>{t('preset' + id[0].toUpperCase() + id.slice(1))}</button>)}</div>
                <div className="camera-sliders">{[['brightness', 60, 150], ['contrast', 60, 150], ['saturation', 0, 180]].map(([key, min, max]) => <label key={key}><span>{t(key)} <strong>{cameraSettings[key]}%</strong></span><input type="range" min={min} max={max} step="1" value={cameraSettings[key]} onChange={(event) => setCameraAdjustment(key, Number(event.target.value))} /></label>)}</div>
                <p>{t('cameraAdjustmentsHelp')}</p>
              </div>
              <div className="camera-actions"><button className="button button-light" onClick={stopCamera}>{t('cancel')}</button><button className="button button-primary" onClick={snap}>{t('snap')} ◎</button></div>
            </div>
              : photo ? <div className="preview-state"><div ref={previewPanelsRef} className={"preview-panels resizable-preview" + (mode === "wink" || result || progress ? " mobile-current-only" : " mobile-source-only")} style={{ '--preview-left': `${previewSplit}fr`, '--preview-right': `${100 - previewSplit}fr` }}><figure><figcaption>{t('original')}</figcaption><img src={photo.url} alt={t('original')} /></figure><div className="preview-divider" role="separator" aria-label={t('previewDivider')} aria-orientation="vertical" aria-valuemin="25" aria-valuemax="75" aria-valuenow={previewSplit} tabIndex={0} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); updatePreviewSplit(event.clientX); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) updatePreviewSplit(event.clientX); }} onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setPreviewSplit((value) => Math.max(25, Math.min(75, value + (event.key === 'ArrowRight' ? 5 : -5)))); } else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); setPreviewSplit(event.key === 'Home' ? 25 : 75); } }}><span aria-hidden="true">⋮</span></div><figure><figcaption>{mode === 'wink' ? t('winkLiveResult') : t('result')}{resultMeta && <span className="result-meta"> · {resultMeta.engine === 'wink' ? t('winkName') : engineLabel(t, resultMeta.engine, language)}{resultMeta.faces ? ' · ' + t('facesFound').replace('{n}', resultMeta.faces) : ''}{resultMeta.width ? ' · ' + resultMeta.width + '×' + resultMeta.height : ''}{resultMeta.limited ? ' (' + t('resLimited') + ')' : ''}</span>}</figcaption>{mode === 'wink' ? <><img src={result?.url || winkPreviewImage || photo.url} alt={t('winkLiveResult')} style={!result && !winkPreviewImage ? quickWinkFilter(winkSettings) : undefined} />{!result && <small className="wink-preview-state">{previewStatus === 'error' ? t('winkPreviewUnavailable') : winkPreviewReady ? winkNeedsFace && previewPrepared && !previewPrepared.faces.length ? t('winkPreviewNoFace') : t('winkPreviewReady') : t('winkPreviewing')}</small>}</> : progress ? <div className="result-placeholder result-working"><span className="spinner" aria-hidden="true" />{t(progress.key)}</div> : result ? <img src={result.url} alt={t('result')} /> : <div className="result-placeholder">✦</div>}</figure></div><div className="preview-actions"><button className="button button-light" onClick={() => fileInput.current?.click()} disabled={busy}>{t('changePhoto')}</button><button className="button button-light" onClick={openCamera} disabled={busy || cameraRequesting}>{t('retakePhoto')} ◎</button><button className="button button-primary" onClick={download} disabled={busy || (mode === 'style' && !result) || (mode === 'wink' && winkSettings.squeeze < 1 && !winkSettings.subject)}>{mode === 'wink' ? t('winkDownloadFull') : t('download')} ↓</button><button className="button button-light" onClick={share} disabled={busy || (mode === 'style' ? !result : !result && !winkPreviewReady)}>{mode === 'wink' && !result ? t('winkSharePreview') : t('share')} ↗</button></div></div>
              : <div className="empty-state"><div className="upload-icon">↥</div><h3>{t('uploadTitle')}</h3><p>{t('uploadHelp')}</p><div className="upload-actions"><button className="button button-primary" onClick={() => fileInput.current?.click()}>{t('choosePhoto')} ↗</button><button className="button button-light" onClick={openCamera} disabled={cameraRequesting}>{t('openCamera')} ◎</button></div><p className="drop-hint">{t('dropHint')}</p></div>}
            <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={(event) => { acceptFile(event.target.files?.[0], 'photo'); event.target.value = ''; }} />
          </div>;
  return <>
    <header className="topbar">
      <div className="brand-wrap"><a className="brand" href="./"><span className="brand-mark">Q</span><span>Qute <span className="brand-name-zh">· 映趣</span></span></a><a className="version-badge" href="https://github.com/sywan/Qute/commits/main" target="_blank" rel="noreferrer" title={t('versionTitle')}>v{APP_VERSION}</a></div>
      <div className="header-right">
        <span className="top-note"><span className="privacy-dot" />{t(serverMode ? 'privacyServer' : 'privacy')}</span>
        <div className="language-switch" role="group" aria-label="Language">
          <button type="button" className={language === 'zh-TW' ? 'active' : ''} onClick={() => setLanguage('zh-TW')} aria-pressed={language === 'zh-TW'}>繁中</button>
          <button type="button" className={language === 'en' ? 'active' : ''} onClick={() => setLanguage('en')} aria-pressed={language === 'en'}>EN</button>
        </div>
      </div>
    </header>
    <main>
      <section className="intro">
        <div className="intro-copy">
          <p className="eyebrow">{t('eyebrow')}</p>
          <h1>{t('hero1')} <em>{t('hero2')}</em></h1>
          <p className="lead">{t('lead')}</p>
        </div>
        <div className="intro-facts">
          <ul>{['factPrivate', 'factFree', 'factFaithful', 'factOpen'].map((key) => <li key={key}><span aria-hidden="true">✦</span>{t(key)}</li>)}</ul>
          <a className="why-link" href="#why">{t('whyLink')} ↓</a>
        </div>
      </section>
      <section ref={studioRef} className={'studio' + (photo && !cameraOpen ? ' has-photo' : '')} aria-labelledby="studio-title">
        <div className="section-heading"><span className="step-badge">01</span><div><p className="eyebrow">THE STUDIO</p><h2 id="studio-title">{mode === 'wink' ? t('winkName') : t('studio')}</h2></div></div>
        <div ref={modeTabsRef} className="studio-mode-tabs" role="tablist" aria-label={t('studioMode')}>
          <button type="button" role="tab" aria-selected={mode === 'style'} className={mode === 'style' ? 'active' : ''} disabled={busy} onClick={() => chooseMode('style')}><span aria-hidden="true">✦</span><strong>{t('studioStyle')}</strong><small>{t('studioStyleDesc')}</small></button>
          <button type="button" role="tab" aria-selected={mode === 'wink'} className={mode === 'wink' ? 'active' : ''} disabled={busy} onClick={() => chooseMode('wink')}><span aria-hidden="true">✿</span><strong>{t('winkName')}</strong><small>{t('winkTagline')}</small></button>
        </div>
        <div className="edit-history" role="group" aria-label={t('editHistory')}>
          <span>{mode === 'wink' ? t('winkLiveShort') : t('styleHistoryHelp')}</span>
          <div><button type="button" className="button button-light" onClick={undo} disabled={busy || !(mode === 'wink' ? winkHistory.past.length : styleHistory.past.length)}>{t('undoEdit')} ↶</button><button type="button" className="button button-light" onClick={redo} disabled={busy || !(mode === 'wink' ? winkHistory.future.length : styleHistory.future.length)}>{t('redoEdit')} ↷</button><button type="button" className="button button-light" onClick={resetEdits} disabled={busy}>{t('resetEdits')}</button></div>
        </div>
          {mode === 'style' ? <StylePanel {...{ t, language, busy, goal, chooseGoal, settings, updateSettings, styles, styleId, chooseReference, reference, referenceInput, referenceDragging, setReferenceDragging, acceptFile, serverURL, setServerURL, connectServer, serverEngines, serverState, generate, photo, result, progressView }} workspace={workspace} /> : <WinkPanel {...{ t, photo, busy, progressView }} settings={winkSettings} setSettings={changeWink} workspace={workspace} legPreviewSkipped={winkPreviewReady && winkPreview?.legsSkipped} artPreviewFallback={winkPreviewReady && winkPreview?.artFallback} fxPreviewSkipped={winkPreviewReady && winkPreview?.accessoriesSkipped} />}
          <input ref={referenceInput} type="file" accept={ACCEPT} hidden onChange={(event) => { acceptFile(event.target.files?.[0], 'reference'); event.target.value = ''; }} />
      </section>
      <section className="explain">{mode === 'style' ? <><p>{t('artistNotice')}</p><p>{t('modelSource')}</p></> : <p>{t('winkExplain')}</p>}</section>
      <section className="why" id="why" aria-labelledby="why-title">
        <div className="why-head"><p className="eyebrow">{t('whyEyebrow')}</p><h2 id="why-title">{t('whyTitle')}</h2><p>{t('whyIntro')}</p></div>
        <div className="why-cards">{['Private', 'Free', 'Faithful', 'Open', 'Grow'].map((key) => <article key={key}><h3>{t('why' + key + 'Title')}</h3><p>{t('why' + key)}</p></article>)}</div>
        <div className="why-compare">
          <table>
            <caption>{t('cmpCaption')}</caption>
            <thead><tr><th scope="col"></th><th scope="col">Qute</th><th scope="col">{t('cmpCloud')}</th></tr></thead>
            <tbody>{['Where', 'Cost', 'Internet', 'Change', 'Control', 'Polish', 'Upgrade'].map((row) => <tr key={row}><th scope="row">{t('cmp' + row)}</th><td>{t('cmp' + row + 'Qute')}</td><td>{t('cmp' + row + 'Cloud')}</td></tr>)}</tbody>
          </table>
          <p className="why-note"><strong>{t('whyWhenCloudTitle')}</strong> {t('whyWhenCloud')}</p>
        </div>
      </section>
    </main>
    <footer><span className="footer-brand">qute<span>.</span></span><span>{t('footer')}</span><a className="footer-qr" href={base + 'brand/qute-qr-code.png'} target="_blank" rel="noreferrer">▦ {t('shareQR')}</a><span>v{APP_VERSION} · React + AI</span></footer>
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
