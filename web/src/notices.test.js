import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTICES, openAtTop, rememberSeen, unreadNotices } from './notices.js';
import { orRetry } from './update.js';

test('긴 공지는 아래 버튼으로 밀려 내려가지 않고 제목부터 보인다', () => {
  const box = { open: false, scrollTop: 0, showModal() { this.open = true; this.scrollTop = 120; } }; // 브라우저는 열면서 버튼이 보이는 곳까지 내린다
  openAtTop(box);
  assert.deepEqual([box.open, box.scrollTop], [true, 0]);
  openAtTop(box); // 이미 열려 있으면 그대로 둔다
});

test('따로 불러오는 화면을 받지 못하면 빈 화면 대신 안내를 보여 준다', async () => {
  const Retry = () => null;
  assert.equal((await orRetry(async () => { throw new Error('404'); }, Retry)()).default, Retry);
  assert.equal((await orRetry(async () => ({ default: 'ok' }), Retry)()).default, 'ok');
});

const box = (o = {}) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; } });
const POSTED = [{ id: 4, at: Date.parse('2026-12-24T01:00:00+09:00'), title: '하나', lines: ['가'] }, { id: 5, at: 0, title: '둘', lines: ['나'] }];

test('약관 공지 다음에 관리자가 올린 공지를 먼저 올린 것부터 모두 보여 준다', () => {
  const list = unreadNotices(box(), POSTED);
  assert.deepEqual(list.map((n) => n.title), [NOTICES[0].title, '하나', '둘']);
  assert.equal(list[1].date, '2026년 12월 24일');
});

test('닫은 공지는 다시 보이지 않고, 새 공지가 약관 공지를 가리지 않는다', () => {
  const store = box({ 'economy-notice': NOTICES[1].id });
  assert.equal(unreadNotices(store, [])[0].id, NOTICES[0].id);
  rememberSeen(store, unreadNotices(store, POSTED)[1], POSTED);
  assert.deepEqual(unreadNotices(store, POSTED).map((n) => n.title), [NOTICES[0].title, '둘']);
  rememberSeen(store, unreadNotices(store, POSTED)[0], POSTED);
  assert.deepEqual(unreadNotices(store, POSTED).map((n) => n.title), ['둘']);
  assert.equal(store.getItem('economy-notice'), NOTICES[0].id, '지금까지 쓰던 자리에 그대로 적는다');
});

test('더는 내려오지 않는 공지는 본 목록에서도 지우고, 깨진 값이 있어도 멈추지 않는다', () => {
  const store = box({ 'economy-notice': NOTICES[0].id, 'economy-notice-posted': '[1,4]' });
  rememberSeen(store, unreadNotices(store, POSTED)[0], POSTED);
  assert.equal(store.getItem('economy-notice-posted'), '[4,5]');
  assert.equal(unreadNotices(box({ 'economy-notice-posted': '{' }), POSTED).length, 3);
});
