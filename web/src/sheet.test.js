// 아래에서 올라온 창을 쓸어내려 닫기. 닫혀야 할 때만 닫히고, 스크롤이나 슬라이더를 방해하지 않는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { watchSheet } from './sheet.js';

// 브라우저 없이 쓰는 가짜 창. 창 > 내용(scrollTop) > 누른 곳
function setup({ scrollTop = 0, slider = false, sheet = true } = {}) {
  const on = {};
  const panel = { style: {}, offsetHeight: 400, scrollTop: 0, addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t) => { delete on[t]; } };
  const body = { scrollTop, parentElement: panel };
  const target = { scrollTop: 0, parentElement: body, closest: () => (slider ? {} : null) };
  let closed = 0;
  const stop = watchSheet(panel, { isSheet: () => sheet, onClose: () => { closed += 1; } });
  let blocked = 0;
  const send = (type, y, t, x = 100, fingers = 1) => on[type]?.({ target, timeStamp: t, touches: Array(type === 'touchend' ? 0 : fingers).fill({ clientX: x, clientY: y }), cancelable: true, preventDefault: () => { blocked += 1; } });
  return { panel, send, stop, on, closed: () => closed, blocked: () => blocked };
}
const swipe = (s, ys, gap = 100) => { ys.forEach((y, i) => s.send(i ? 'touchmove' : 'touchstart', y, i * gap)); s.send('touchend', 0, (ys.length - 1) * gap); };

test('많이 쓸어내리면 창이 손가락을 따라오다가 닫힌다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  s.send('touchstart', 100, 0);
  s.send('touchmove', 250, 500);
  assert.equal(s.panel.style.transform, 'translateY(150px)');
  s.send('touchend', 0, 1000);
  t.mock.timers.tick(1000);
  assert.equal(s.closed(), 1);
});

test('조금만 천천히 내리면 제자리로 돌아간다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  swipe(s, [100, 120, 140]);
  t.mock.timers.tick(1000);
  assert.equal(s.closed(), 0);
  assert.equal(s.panel.style.transform, '');
});

test('짧아도 빠르게 쓸면 닫힌다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  swipe(s, [100, 130, 170], 20);
  t.mock.timers.tick(1000);
  assert.equal(s.closed(), 1);
});

test('끄는 동안 브라우저의 당겨서 새로고침을 막는다', () => {
  const s = setup();
  swipe(s, [100, 120, 140]);
  assert.equal(s.blocked(), 2);
});

for (const [name, opts, ys, x] of [
  ['내용을 아래로 읽던 중이면 스크롤에 맡긴다', { scrollTop: 30 }, [100, 200, 300]],
  ['슬라이더나 차트를 만질 때는 움직이지 않는다', { slider: true }, [100, 200, 300]],
  ['창이 옆에 있는 넓은 화면에서는 움직이지 않는다', { sheet: false }, [100, 200, 300]],
  ['위로 밀기 시작했으면 스크롤에 맡긴다', {}, [300, 250, 500]],
  ['옆으로 밀면 움직이지 않는다', {}, [100, 120, 140], 300],
]) {
  test(name, (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const s = setup(opts);
    ys.forEach((y, i) => s.send(i ? 'touchmove' : 'touchstart', y, i * 100, i && x ? x : 100));
    s.send('touchend', 0, 300);
    t.mock.timers.tick(1000);
    assert.equal(s.closed(), 0);
    assert.equal(s.blocked(), 0);
    assert.ok(!s.panel.style.transform);
  });
}

test('두 번째 손가락이 닿으면 제자리로 돌아간다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  s.send('touchstart', 100, 0);
  s.send('touchmove', 300, 100);
  s.send('touchstart', 300, 200, 100, 2);
  s.send('touchend', 0, 300);
  t.mock.timers.tick(1000);
  assert.equal(s.closed(), 0);
  assert.equal(s.panel.style.transform, '');
});

test('내려가는 사이에 다른 메뉴를 열면 새 창은 닫히지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  swipe(s, [100, 300]);
  s.stop();
  t.mock.timers.tick(1000);
  assert.equal(s.closed(), 0);
  assert.equal(s.panel.style.transform, '');
  assert.deepEqual(Object.keys(s.on), []);
});
