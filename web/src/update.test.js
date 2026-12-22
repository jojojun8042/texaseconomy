// 새 버전이 올라오면 앱을 다시 볼 때 새로 여는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { watchVersion } from './update.js';

// 화면을 껐다 켜는 것과 시간이 흐르는 것을 흉내 낸다
function setup(t, { answer, busy = false }) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const s = { answer, busy, reloads: 0, asked: 0, hidden: false };
  const doc = new EventTarget();
  Object.defineProperty(doc, 'hidden', { get: () => s.hidden });
  watchVersion({
    version: 'old', doc,
    fetchVersion: async () => { s.asked += 1; return s.answer(); },
    isBusy: () => s.busy,
    reload: () => { s.reloads += 1; },
  });
  s.look = async (hidden = false) => { s.hidden = hidden; doc.dispatchEvent(new Event('visibilitychange')); await new Promise(setImmediate); };
  return s;
}

test('다시 볼 때 새 버전이면 한 번만 새로 연다', async (t) => {
  const s = setup(t, { answer: () => 'new' });
  assert.equal(s.asked, 0, '처음 열 때는 이미 새 화면이라 묻지 않는다');
  await s.look();
  t.mock.timers.tick(60000);
  assert.equal(s.reloads, 1);
});

test('같은 버전이면 그대로 둔다', async (t) => {
  const s = setup(t, { answer: () => 'old' });
  await s.look();
  t.mock.timers.tick(60000);
  assert.equal(s.reloads, 0);
});

test('화면을 끌 때는 묻지 않는다', async (t) => {
  const s = setup(t, { answer: () => 'new' });
  await s.look(true);
  assert.equal(s.asked, 0);
});

test('입력하는 중이면 끝날 때까지 기다렸다가 새로 연다', async (t) => {
  const s = setup(t, { answer: () => 'new', busy: true });
  await s.look();
  t.mock.timers.tick(60000);
  assert.equal(s.reloads, 0);
  s.busy = false;
  t.mock.timers.tick(60000);
  assert.equal(s.reloads, 1);
});

test('인터넷이 끊겨 버전을 못 받으면 그대로 둔다', async (t) => {
  const s = setup(t, { answer: () => { throw new Error('offline'); } });
  await s.look();
  t.mock.timers.tick(60000);
  assert.equal(s.reloads, 0);
});
