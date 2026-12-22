import test from 'node:test';
import assert from 'node:assert/strict';
import { openAtTop } from './notices.js';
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
