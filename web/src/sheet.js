// 휴대폰에서 아래에서 올라온 창을 손가락으로 쓸어내려 닫는다
const START = 4; // 이만큼(px) 움직여야 방향을 정한다
const FAR = 0.3; // 창 높이의 30%보다 많이 내리면 닫는다
const FAST = 0.5; // 짧게 쓸어도 1ms에 0.5px보다 빠르면 닫는다
const RECENT = 100; // 빠르기는 손을 떼기 전 0.1초만 보고 잰다
const SLIDE = 180;
const OWN_DRAG = 'input[type=range], textarea, .chart svg'; // 손가락으로 끄는 일을 스스로 쓰는 것들

// 누른 곳부터 창까지 가운데 아래로 스크롤해 둔 것이 있는지
function scrolled(el, panel) {
  for (let at = el; at && at !== panel; at = at.parentElement) if (at.scrollTop > 0) return true;
  return false;
}

// isSheet: 지금 창이 아래에서 올라온 모양인지. 돌려주는 함수를 부르면 지켜보기를 그만둔다
export function watchSheet(panel, { isSheet, onClose }) {
  let from = null; // 손가락이 처음 닿은 곳
  let moved = 0; // 창을 끌어내린 거리. 0이면 아직 끄는 중이 아니다
  let trail = [];
  let timer = null;

  const back = () => {
    if (moved) Object.assign(panel.style, { transform: '', transition: `transform ${SLIDE}ms ease-out` });
    from = null;
    moved = 0;
  };
  const start = (e) => {
    if (timer) return;
    back();
    if (e.touches.length !== 1 || !isSheet() || e.target.closest(OWN_DRAG) || scrolled(e.target, panel)) return;
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    trail = [];
  };
  const move = (e) => {
    if (!from) return;
    const [dx, dy] = [e.touches[0].clientX - from.x, e.touches[0].clientY - from.y];
    if (!moved) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < START) return;
      if (dy <= Math.abs(dx)) { from = null; return; } // 위나 옆으로 밀었으면 스크롤에 맡긴다
    }
    if (e.cancelable) e.preventDefault(); // 브라우저가 스크롤이나 새로고침을 시작하지 않게 한다
    moved = Math.max(1, dy);
    trail = [...trail.filter((p) => e.timeStamp - p.t <= RECENT), { y: dy, t: e.timeStamp }];
    Object.assign(panel.style, { transform: `translateY(${moved}px)`, transition: 'none' });
  };
  const end = (e) => {
    if (!moved) { from = null; return; }
    const recent = trail.filter((p) => e.timeStamp - p.t <= RECENT);
    const [a, b] = [recent[0], recent.at(-1)];
    const speed = recent.length > 1 ? (b.y - a.y) / Math.max(1, b.t - a.t) : 0;
    if (moved < panel.offsetHeight * FAR && speed < FAST) { back(); return; }
    from = null;
    Object.assign(panel.style, { transform: 'translateY(100%)', transition: `transform ${SLIDE}ms ease-out` });
    timer = setTimeout(onClose, SLIDE);
  };

  const on = { touchstart: start, touchmove: move, touchend: end, touchcancel: back };
  for (const [type, f] of Object.entries(on)) panel.addEventListener(type, f, { passive: false }); // passive면 preventDefault가 듣지 않는다
  return () => {
    clearTimeout(timer);
    for (const [type, f] of Object.entries(on)) panel.removeEventListener(type, f);
    Object.assign(panel.style, { transform: '', transition: '' });
  };
}
