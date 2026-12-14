import React, { useRef } from 'react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const normalized = (event, element) => {
  const rect = element.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
};

export default function WinkSubjectEditor({ t, photo, subject, onChange, busy }) {
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const current = subject && { ...subject, rx: subject.rx ?? subject.radius ?? 0.2, ry: subject.ry ?? subject.radius ?? 0.2, angle: subject.angle ?? 0 };
  const update = (patch) => onChange((previous) => ({ ...previous, subject: { ...previous.subject, ...patch } }));
  const pointerDown = (event) => {
    if (busy || !imageRef.current) return;
    const point = normalized(event, imageRef.current);
    if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
    const action = event.target.dataset.action || 'place';
    if (!current || action === 'place') {
      update({ x: point.x, y: point.y, rx: current?.rx ?? 0.2, ry: current?.ry ?? 0.2, angle: current?.angle ?? 0 });
      dragRef.current = { action: 'move', start: point, subject: { ...current, x: point.x, y: point.y } };
    } else {
      dragRef.current = { action, start: point, subject: current };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const pointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || !imageRef.current) return;
    const point = normalized(event, imageRef.current);
    const subject = drag.subject;
    if (drag.action === 'move') {
      update({ x: clamp(subject.x + point.x - drag.start.x, 0, 1), y: clamp(subject.y + point.y - drag.start.y, 0, 1) });
    } else if (drag.action === 'rotate') {
      update({ angle: Math.round(Math.atan2(point.y - subject.y, point.x - subject.x) * 180 / Math.PI + 90) });
    } else {
      const angle = subject.angle * Math.PI / 180;
      const dx = point.x - subject.x, dy = point.y - subject.y;
      if (drag.action === 'width') update({ rx: clamp(dx * Math.cos(angle) + dy * Math.sin(angle), 0.05, 0.48) });
      if (drag.action === 'height') update({ ry: clamp(-dx * Math.sin(angle) + dy * Math.cos(angle), 0.05, 0.48) });
    }
  };
  const pointerUp = (event) => {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const keyDown = (event) => {
    if (!current || busy || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.05 : 0.01;
    update({ x: clamp(current.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), 0, 1), y: clamp(current.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0), 0, 1) });
  };
  const cx = (current?.x ?? 0) * 1000, cy = (current?.y ?? 0) * 1000;
  const rx = (current?.rx ?? 0) * 1000, ry = (current?.ry ?? 0) * 1000;
  return <div className="wink-subject-picker" role="group" tabIndex={0} aria-label={t('winkSubjectHelp')} onKeyDown={keyDown} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
    <img ref={imageRef} src={photo.url} alt="" draggable="false" onDragStart={(event) => event.preventDefault()} />
    {current && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
      <g transform={`rotate(${current.angle} ${cx} ${cy})`}>
        <ellipse data-action="move" cx={cx} cy={cy} rx={rx} ry={ry} />
        <line x1={cx} y1={cy - ry} x2={cx} y2={cy - ry - 55} />
        <circle className="wink-handle wink-handle-width" data-action="width" cx={cx + rx} cy={cy} r="32" />
        <circle className="wink-handle wink-handle-height" data-action="height" cx={cx} cy={cy + ry} r="32" />
        <circle className="wink-handle wink-handle-rotate" data-action="rotate" cx={cx} cy={cy - ry - 55} r="32" />
      </g>
    </svg>}
  </div>;
}
