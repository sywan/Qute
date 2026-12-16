import React, { useState } from 'react';
import { winkPresets } from './winkCore';
import { lineLooks } from './winkArt';
import WinkSubjectEditor from './WinkSubjectEditor';

const controls = [
  ['exposure', -0.4, 0.4], ['contrast', -0.25, 0.25],
  ['warmth', -0.25, 0.25], ['vibrance', -0.25, 0.35]
];
const portraitControls = [
  ['skin', 0, 0.35], ['wrinkles', 0, 1], ['eyeLines', 0, 1],
  ['forehead', 0, 1], ['smileLines', 0, 1], ['spots', 0, 1]
];
const shapeControls = [
  ['part', 0, 1], ['hairDensity', 0, 1], ['hairPuff', 0, 1], ['eyes', 0, 1], ['nose', 0, 1],
  ['chin', 0, 1], ['fullerLips', 0, 1], ['lipTint', 0, 1], ['legs', 0, 1]
];
const fxChoices = [['fxSparkles', '✦'], ['fxGlitter', '✧'], ['fxGlasses', '◎'], ['fxMustache', '〰'], ['fxHat', '▰'], ['fxCrown', '♛']];
const presetIcons = { natural: '☀', cream: '◡', lively: '✿', softglow: '✧', clear: '◌', warmface: '♡', daylight: '◒', sunset: '✳', bluehour: '☾', forest: '♣', coast: '≋', mist: '☁' };

export default function WinkPanel({ t, photo, settings, setSettings, busy, workspace, progressView, legPreviewSkipped, artPreviewFallback, fxPreviewSkipped }) {
  const [activeTab, setActiveTab] = useState('art');
  const choose = (id) => setSettings((current) => ({ ...current, ...winkPresets[id], preset: id }));
  const set = (key, value) => setSettings((current) => ({ ...current, [key]: value, preset: 'custom' }));
  const setArt = (key, value) => setSettings((current) => ({ ...current, [key]: value }));
  const toggleFx = (key) => setSettings((current) => ({ ...current, [key]: !current[key], ...(key === 'fxHat' ? { fxCrown: false } : key === 'fxCrown' ? { fxHat: false } : {}) }));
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
    </div>
    <div className="wink-tools">
      <div className="wink-control-tabs" role="group" aria-label={t('winkControls')}>
        {['art', 'fx', 'shape', 'tone', 'skin', 'frame'].map((tab) => <button type="button" key={tab} aria-pressed={activeTab === tab} aria-controls="wink-control-panel" className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)}>{t('winkTab_' + tab)}</button>)}
      </div>
      <div id="wink-control-panel" className="wink-control-panel" role="region" aria-label={t('winkTab_' + activeTab)}>
      {activeTab === 'fx' && <section className="wink-card wink-fx-card" aria-labelledby="wink-fx-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">✦</span><div><h3 id="wink-fx-title">{t('winkFxTitle')}</h3><p>{t('winkFxIntro')}</p></div></div>
        <div className="wink-fx-grid">{fxChoices.map(([key, icon]) => <button type="button" key={key} className={'wink-fx-choice' + (settings[key] ? ' selected' : '')} aria-pressed={!!settings[key]} disabled={busy} onClick={() => toggleFx(key)}><span aria-hidden="true">{icon}</span><strong>{t('winkFx_' + key)}</strong></button>)}</div>
        {settings.fxHat && <div className="wink-fx-patterns"><span>{t('winkFxPattern')}</span><div>{['dots', 'stripes', 'stars'].map((pattern) => <button type="button" key={pattern} aria-pressed={settings.fxHatPattern === pattern} className={settings.fxHatPattern === pattern ? 'selected' : ''} disabled={busy} onClick={() => setArt('fxHatPattern', pattern)}>{t('winkFxPattern_' + pattern)}</button>)}</div></div>}
        <label className="wink-slider wink-fx-amount"><span>{t('winkFxAmount')} <strong>{Math.round((settings.fxAmount ?? .6) * 100)}%</strong></span><input type="range" min="0.2" max="1" step="0.01" value={settings.fxAmount ?? .6} disabled={busy} onChange={(event) => setArt('fxAmount', Number(event.target.value))} /></label>
        {fxPreviewSkipped && <p className="wink-shape-warning" role="status">{t('winkFxSkipped')}</p>}
        <p className="wink-small-note">{t('winkFxNote')}</p>
      </section>}
      {activeTab === 'art' && <section className="wink-card wink-art-card" aria-labelledby="wink-art-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">✎</span><div><h3 id="wink-art-title">{t('winkArtTitle')}</h3><p>{t('winkArtIntro')}</p></div></div>
        <button type="button" className={'wink-art-none' + (settings.artStyle === 'none' ? ' selected' : '')} aria-pressed={settings.artStyle === 'none'} disabled={busy} onClick={() => setArt('artStyle', 'none')}>{t('winkArt_none')}</button>
        {['line', 'sketch'].map((group) => <div className="wink-art-group" key={group}>
          <h4>{t('winkArtGroup_' + group)}</h4>
          <div className="wink-art-looks">{lineLooks.filter((look) => look.group === group).map((look) => <button type="button" key={look.id} className={'wink-art-look' + (settings.artStyle === look.id ? ' selected' : '')} aria-pressed={settings.artStyle === look.id} disabled={busy} onClick={() => setArt('artStyle', look.id)}><span className={'wink-art-swatch wink-art-swatch-' + look.id} aria-hidden="true">{look.mark}</span><span>{t('winkArt_' + look.id)}</span></button>)}</div>
        </div>)}
        {settings.artStyle !== 'none' && <div className="wink-sliders wink-art-sliders">{[['artStrength', 0, 1], ['artDetail', 0, 1], ['artPaper', 0, 1]].filter(([key]) => key !== 'artPaper' || settings.artStyle !== 'neon').map(([key, min, max]) => <label className="wink-slider" key={key}><span>{t('winkControl_' + key)} <strong>{Math.round(settings[key] * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key]} disabled={busy} onChange={(event) => setArt(key, Number(event.target.value))} /></label>)}</div>}
        {artPreviewFallback && <p className="wink-shape-warning" role="status">{t('winkArtFallback')}</p>}
        <p className="wink-small-note">{t('winkArtNote')}</p>
      </section>}
      {activeTab === 'frame' && <>
      <section className="wink-card wink-squeeze-card" aria-labelledby="wink-squeeze-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">⌑</span><div><h3 id="wink-squeeze-title">{t('winkSqueeze')}</h3><p>{t('winkSqueezeHelp')}</p></div></div>
        <label className="wink-slider"><span>{t('winkWidth')} <strong>{Math.round(settings.squeeze * 100)}%</strong></span><input type="range" min="0.78" max="1" step="0.01" value={settings.squeeze} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, squeeze: Number(event.target.value) }))} /></label>
        {settings.squeeze < 1 && photo && <div className="wink-squeeze-editor">
          <WinkSubjectEditor {...{ t, photo, subject, busy }} onChange={setSettings} />
          <div className="wink-squeeze-fields">
            <p className="wink-small-note">{t('winkSubjectHelp')}</p>
            {subject && <div className="wink-sliders wink-protection-sliders">
              <label className="wink-slider"><span>{t('winkProtectWidth')} <strong>{Math.round((subject.rx ?? subject.radius ?? 0.2) * 100)}%</strong></span><input type="range" min="0.05" max="0.48" step="0.01" value={subject.rx ?? subject.radius ?? 0.2} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, subject: { ...current.subject, rx: Number(event.target.value) } }))} /></label>
              <label className="wink-slider"><span>{t('winkProtectHeight')} <strong>{Math.round((subject.ry ?? subject.radius ?? 0.2) * 100)}%</strong></span><input type="range" min="0.05" max="0.48" step="0.01" value={subject.ry ?? subject.radius ?? 0.2} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, subject: { ...current.subject, ry: Number(event.target.value) } }))} /></label>
              <label className="wink-slider"><span>{t('winkProtectRotate')} <strong>{subject.angle ?? 0}°</strong></span><input type="range" min="-180" max="180" step="1" value={subject.angle ?? 0} disabled={busy} onChange={(event) => setSettings((current) => ({ ...current, subject: { ...current.subject, angle: Number(event.target.value) } }))} /></label>
            </div>}
            <p className="wink-small-note">{t('winkSqueezeLimit')}</p>
          </div>
        </div>}
      </section>
      </>}
      {activeTab === 'tone' && <>
      <section className="wink-card" aria-labelledby="wink-tune-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">◐</span><div><h3 id="wink-tune-title">{t('winkTune')}</h3><p>{t('winkTuneHelp')}</p></div></div>
        <div className="wink-sliders">{controls.map(([key, min, max]) => <label key={key} className="wink-slider"><span>{t('winkControl_' + key)} <strong>{Math.round(settings[key] * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key]} disabled={busy} onChange={(event) => set(key, Number(event.target.value))} /></label>)}</div>
      </section>
      </>}
      {activeTab === 'skin' && <>
      <section className="wink-card wink-retouch-card" aria-labelledby="wink-retouch-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">♡</span><div><h3 id="wink-retouch-title">{t('winkRetouchTitle')}</h3><p>{t('winkRetouchIntro')}</p></div></div>
        <div className="wink-sliders">{portraitControls.map(([key, min, max]) => <label key={key} className="wink-slider"><span>{t('winkControl_' + key)} <strong>{Math.round((settings[key] || 0) * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key] || 0} disabled={busy} onChange={(event) => set(key, Number(event.target.value))} /></label>)}</div>
        <p className="wink-small-note">{t('winkSkinNote')}</p>
      </section>
      </>}
      {activeTab === 'shape' && <section className="wink-card wink-shape-card" aria-labelledby="wink-shape-title">
        <div className="wink-card-head"><span className="wink-card-icon" aria-hidden="true">◇</span><div><h3 id="wink-shape-title">{t('winkShapeTitle')}</h3><p>{t('winkShapeIntro')}</p></div></div>
        <div className="wink-sliders">{shapeControls.map(([key, min, max]) => <label key={key} className="wink-slider"><span>{t('winkControl_' + key)} <strong>{Math.round((settings[key] || 0) * 100)}%</strong></span><input type="range" min={min} max={max} step="0.01" value={settings[key] || 0} disabled={busy} onChange={(event) => set(key, Number(event.target.value))} /></label>)}</div>
        {settings.legs > 0 && <label className="wink-slider wink-leg-start"><span>{t('winkLegStart')} <strong>{Math.round((settings.legStart ?? .55) * 100)}%</strong></span><input type="range" min="0.35" max="0.72" step="0.01" value={settings.legStart ?? .55} disabled={busy} onChange={(event) => set('legStart', Number(event.target.value))} /></label>}
        {legPreviewSkipped && <p className="wink-shape-warning" role="status">{t('winkLegsSkipped')}</p>}
        <p className="wink-small-note">{t('winkShapeNote')}</p>
      </section>}
      </div>
      <div className="wink-action">
        <p>{t('winkLiveHelp')}</p>
        {settings.squeeze < 1 && !subject && <small role="status">{t('winkPickFirst')}</small>}
        {progressView}
      </div>
    </div>
  </div>;
}
