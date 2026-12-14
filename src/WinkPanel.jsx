import React from 'react';
import { winkPresets } from './winkCore';

const controls = [
  ['exposure', -0.4, 0.4], ['contrast', -0.25, 0.25],
  ['warmth', -0.25, 0.25], ['vibrance', -0.25, 0.35]
];
const portraitControls = [
  ['skin', 0, 0.35], ['wrinkles', 0, 1], ['eyeLines', 0, 1],
  ['forehead', 0, 1], ['smileLines', 0, 1], ['spots', 0, 1]
];
const presetIcons = { natural: '☀', cream: '◡', lively: '✿', softglow: '✧', clear: '◌', warmface: '♡', daylight: '◒', sunset: '✳', bluehour: '☾', forest: '♣', coast: '≋', mist: '☁' };

export default function WinkPanel({ t, photo, settings, setSettings, busy, result, generate, workspace, progressView }) {
  const choose = (id) => setSettings((current) => ({ ...current, ...winkPresets[id], preset: id }));
  const set = (key, value) => setSettings((current) => ({ ...current, [key]: value, preset: 'custom' }));
  const selectSubject = (event) => {
    const image = event.currentTarget.querySelector('img');
    if (!image?.naturalWidth) return;
    const rect = image.getBoundingClientRect();
    const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    const left = rect.left + (rect.width - width) / 2, top = rect.top + (rect.height - height) / 2;
    const x = (event.clientX - left) / width, y = (event.clientY - top) / height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    setSettings((current) => ({ ...current, subject: { x, y, radius: current.subject?.radius || 0.2 } }));
  };
  const subject = settings.subject;
  return <div className="wink-layout">
    <div className="wink-main">{workspace}
      <section className="wink-card wink-looks-card" aria-labelledby="wink-preset-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">✿</span><div><h3 id="wink-preset-title">{t('winkLooks')}</h3><p>{t('winkLooksHelp')}</p></div></div>
        {['portrait', 'scenery'].map((category) => <div className="wink-preset-group" key={category}>
          <h4>{t('winkCategory_' + category)}</h4>
          <div className="wink-presets">{Object.entries(winkPresets).filter(([, preset]) => preset.category === category).map(([id]) =>
            <button type="button" key={id} aria-pressed={settings.preset === id} className={'wink-preset' + (settings.preset === id ? ' selected' : '')} onClick={() => choose(id)} disabled={busy}>
              <span className={'wink-preset-art wink-art-' + id} aria-hidden="true">{presetIcons[id]}</span>
              <strong>{t('winkPreset_' + id)}</strong>
            </button>)}
          </div>
        </div>)}
      </section>
      <div className="wink-action">
        <p>{t('winkLocalNote')}</p>
        <button type="button" className="button button-primary generate-button" onClick={generate} disabled={busy || !photo || (settings.squeeze < 1 && !subject)}>{busy ? t('working') : result ? t('winkAgain') : t('winkApply')} ✦</button>
        {settings.squeeze < 1 && !subject && <small role="status">{t('winkPickFirst')}</small>}
        {progressView}
      </div>
    </div>
    <div className="wink-tools">
      <section className="wink-card" aria-labelledby="wink-tune-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">◐</span><div><h3 id="wink-tune-title">{t('winkTune')}</h3><p>{t('winkTuneHelp')}</p></div></div>
        <div className="wink-sliders">{controls.map(([key, min, max]) => <label key={key} className="wink-slider"><span>{t('winkControl_' + key)} <strong>{Math.round(settings[key] * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key]} disabled={busy} onChange={(event) => set(key, Number(event.target.value))} /></label>)}</div>
      </section>
      <section className="wink-card wink-retouch-card" aria-labelledby="wink-retouch-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">♡</span><div><h3 id="wink-retouch-title">{t('winkRetouchTitle')}</h3><p>{t('winkRetouchIntro')}</p></div></div>
        <div className="wink-sliders">{portraitControls.map(([key, min, max]) => <label key={key} className="wink-slider"><span>{t('winkControl_' + key)} <strong>{Math.round((settings[key] || 0) * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key] || 0} disabled={busy} onChange={(event) => set(key, Number(event.target.value))} /></label>)}</div>
        <p className="wink-small-note">{t('winkSkinNote')}</p>
      </section>
      <section className="wink-card" aria-labelledby="wink-squeeze-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">⌑</span><div><h3 id="wink-squeeze-title">{t('winkSqueeze')}</h3><p>{t('winkSqueezeHelp')}</p></div></div>
        <label className="wink-slider"><span>{t('winkWidth')} <strong>{Math.round(settings.squeeze * 100)}%</strong></span><input type="range" min="0.78" max="1" step="0.01" value={settings.squeeze} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, squeeze: Number(event.target.value) }))} /></label>
        {settings.squeeze < 1 && photo && <>
          <p className="wink-small-note">{t('winkSubjectHelp')}</p>
          <button type="button" className="wink-subject-picker" aria-label={t('winkSubjectHelp')} onClick={selectSubject} disabled={busy}>
            <img src={photo.url} alt="" />
            {subject && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><ellipse cx={subject.x * 1000} cy={subject.y * 1000} rx={subject.radius * 1000} ry={subject.radius * 1000} /></svg>}
          </button>
          {subject && <label className="wink-slider"><span>{t('winkProtectSize')} <strong>{Math.round(subject.radius * 100)}%</strong></span><input type="range" min="0.1" max="0.32" step="0.01" value={subject.radius} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, subject: { ...current.subject, radius: Number(event.target.value) } }))} /></label>}
          <p className="wink-small-note">{t('winkSqueezeLimit')}</p>
        </>}
      </section>
    </div>
  </div>;
}
