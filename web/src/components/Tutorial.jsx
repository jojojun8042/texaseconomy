// 튜토리얼 안내. 눌러야 할 곳만 밝게 두고 나머지는 어둡게 가리고 막는다. 순서와 규칙은 tutorial.js에 있다
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cellToBoundary } from '../../../shared/hex.js';
import { cardOf, find, mayPress, targetsOf } from '../tutorial.js';
import { flyTo } from './MapView.jsx';

const PAD = 6;
const MOVES = ['dragPan', 'scrollZoom', 'boxZoom', 'doubleClickZoom', 'touchZoomRotate', 'keyboard'];

// 지도 위 칸 하나가 화면에서 차지하는 네모
function cellBox(map, cell) {
  const at = map.getContainer().getBoundingClientRect();
  const points = cellToBoundary(cell).map((p) => map.project(p));
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x: at.x + x, y: at.y + y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export default function Tutorial({ step, started, changed, note, mapRef, onNext, onCell }) {
  const [hole, setHole] = useState(null);
  const target = useRef(null); // 지금 누를 수 있는 요소

  const measure = () => {
    const el = (step.look ? [step.look] : targetsOf(step, document)).reduce((found, name) => found || find(document, name), null);
    let box = null;
    target.current = null;
    if (el) {
      const area = el.closest('label') || el; // 슬라이더는 이름과 숫자까지 같이 밝힌다
      if (area.closest('.panel')) area.scrollIntoView({ block: 'nearest' });
      box = area.getBoundingClientRect();
      if (!step.look) target.current = area;
    } else if (step.cell && mapRef.current) {
      box = cellBox(mapRef.current, step.cell);
      target.current = mapRef.current.getCanvasContainer();
    }
    const next = box && { left: box.x - PAD, top: box.y - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 };
    setHole((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(measure);
  useEffect(() => {
    const again = () => latest.current();
    const t = setInterval(again, 100);
    window.addEventListener('resize', again);
    return () => { clearInterval(t); window.removeEventListener('resize', again); };
  }, []);

  // 지도에서 고를 칸으로 데려가고, 그 칸이 화면 밖으로 밀려나지 않게 지도를 멈춰 둔다
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const k of MOVES) map[k].disable();
    if (step.cell) flyTo(map, step.cell, 13);
  }, [step, mapRef]);

  useEffect(() => {
    const guard = (e) => {
      if (!(e.target instanceof Element)) return;
      if (e.type === 'keydown' && e.key === 'Tab') return;
      if (mayPress(e.type, e.target, target.current)) {
        if (e.type === 'click' && step.click && find(document, step.click)?.contains(e.target)) onNext();
        return;
      }
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };
    const types = ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick', 'wheel', 'keydown'];
    for (const t of types) document.addEventListener(t, guard, { capture: true, passive: false });
    return () => { for (const t of types) document.removeEventListener(t, guard, { capture: true }); };
  }); // 단계가 바뀔 때마다 새 onNext를 쓴다

  const low = hole && hole.top + hole.height / 2 < window.innerHeight / 2; // 누를 곳을 가리지 않게 반대쪽에 띄운다
  const { text, button } = cardOf(step, started, changed);
  const noMap = step.cell && !hole; // 지도를 그릴 수 없는 기기에서는 버튼으로 칸을 고른다
  return (
    <div className="tut">
      {hole ? <div className="tut-hole" style={hole} /> : <div className="tut-dim" />}
      <div className={`tut-card ${low ? 'low' : ''}`} role="dialog" aria-label="튜토리얼" aria-live="polite">
        {note && <p className="muted small">{note}</p>}
        <p>{text}</p>
        {button && <button className="btn solid" onClick={onNext}>{button}</button>}
        {noMap && <button className="btn solid" onClick={() => onCell(step.cell)}>노란 칸 고르기</button>}
      </div>
    </div>
  );
}
