// 작은 화면 부품들
import { useState } from 'react';
import { amount, dayText } from '../util.js';
import { GOOD, WARN, CRISIS } from '../../../shared/indices.js';

export function Section({ title, side, children }) {
  return (
    <section className="section">
      {title && <div className="section-head"><h2>{title}</h2>{side}</div>}
      {children}
    </section>
  );
}

// [이름, 값] 줄 목록
export function Rows({ list }) {
  return <dl className="rows">{list.filter(Boolean).map(([k, v, tone]) => <div key={k}><dt>{k}</dt><dd className={tone || ''}>{v}</dd></div>)}</dl>;
}

export function Tabs({ list, value, onChange }) {
  return <div className="tabs" role="tablist">{list.map(([k, name]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{name}</button>)}</div>;
}

// 숫자를 적는 칸. 비어 있거나 숫자가 아니면 null을 넘긴다
export function Num({ label, value, onChange, step = 1, min = 0, max, unit, id }) {
  const [text, setText] = useState(null); // 적는 중인 글자 ('1.'처럼 아직 숫자가 아닐 수 있다)
  const show = text !== null ? text : value ?? '';
  const change = (e) => {
    const t = e.target.value;
    setText(t);
    onChange(t.trim() === '' || !Number.isFinite(Number(t)) ? null : Number(t));
  };
  return (
    <label className="num">
      <span>{label}</span>
      <span className="num-box"><input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} value={show} onChange={change} onBlur={() => setText(null)} />{unit && <i>{unit}</i>}</span>
    </label>
  );
}

// 누르면 한 번 더 물어보는 버튼. 되돌릴 수 없거나 큰돈이 드는 일에 쓴다
export function AskButton({ children, ask, onYes, className = 'btn', disabled, tut }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={className} disabled={disabled} data-tut={tut} onClick={() => setOpen(true)}>{children}</button>;
  return (
    <div className="ask" role="group">
      <p>{ask}</p>
      <div className="btns"><button className="btn" onClick={() => setOpen(false)}>그만두기</button><button className={`${className} solid`} data-tut={tut} onClick={() => { setOpen(false); onYes(); }}>{children}</button></div>
    </div>
  );
}

export const tone = (v) => (v < CRISIS ? 'crisis' : v < WARN ? 'warn' : v >= GOOD ? 'good' : 'plain');

// 지수 막대. 15와 30에 눈금이 있다. next가 있으면 내일 값을 세모로 보여 준다
export function IndexBar({ value, next }) {
  return (
    <span className={`ibar ${tone(value)}`}>
      <span className="ibar-fill" style={{ width: `${value}%` }} />
      <i style={{ left: '15%' }} /><i style={{ left: '30%' }} />
      {next !== undefined && <b style={{ left: `${next}%` }} />}
    </span>
  );
}

// 선 그래프. points: [{ x(글자), y }]. 손가락이나 마우스를 올리면 그날 값을 보여 준다
export function Chart({ points, unit = 'TD', label }) {
  const [at, setAt] = useState(null);
  if (points.length < 2) return <p className="muted small">하루가 더 지나면 그래프가 그려져요.</p>;
  const [W, H, top, bottom] = [320, 110, 10, 18];
  const ys = points.map((p) => p.y);
  let [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  if (hi - lo < hi * 0.02 + 1e-9) [lo, hi] = [lo - Math.max(1, hi * 0.05), hi + Math.max(1, hi * 0.05)];
  const x = (i) => 4 + (i / (points.length - 1)) * (W - 8);
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`).join('');
  const show = points[at ?? points.length - 1];
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1)))));
  };
  return (
    <figure className="chart">
      <figcaption><b>{amount(show.y)} {unit}</b><span>{show.x}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}. 가장 낮은 값 ${amount(Math.min(...ys))}, 가장 높은 값 ${amount(Math.max(...ys))}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <path d={`${line}L${x(points.length - 1)} ${H - bottom}L${x(0)} ${H - bottom}Z`} className="chart-area" />
        <path d={line} className="chart-line" />
        <circle cx={x(at ?? points.length - 1)} cy={y(show.y)} r="4" className="chart-dot" />
        <text x="4" y={H - 4}>{points[0].x}</text>
        <text x={W - 4} y={H - 4} textAnchor="end">{points[points.length - 1].x}</text>
      </svg>
    </figure>
  );
}
export const dayPoints = (list, key) => list.map((d) => ({ x: dayText(d.day), y: d[key] }));

export const Swatch = ({ hue }) => <span className="swatch" style={{ background: `hsl(${hue}, 62%, 46%)` }} />;
export const Empty = ({ children }) => <p className="empty">{children}</p>;
