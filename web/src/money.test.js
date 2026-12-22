import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceText, changeText, syncText } from './money.js';

test('바뀐 돈은 소수점 아래를 버리고 적는다', () => {
  assert.equal(changeText(1.67), '+1');
  assert.equal(changeText(-1.67), '-1', '나간 돈도 0 쪽으로 버린다');
  assert.equal(changeText(12345.67), '+12,345', '큰돈도 올리지 않고 버린다');
});

test('1 TD보다 적게 바뀌면 +0이나 -0 대신 1 TD 미만이라고 적는다', () => {
  assert.equal(changeText(0.83), '1 TD 미만');
  assert.equal(changeText(-0.83), '1 TD 미만');
});

test('남은 돈은 소수점 아래를 버리고 적는다', () => {
  assert.equal(balanceText(1001.67), '1,001');
  assert.equal(balanceText(0.4), '0');
  assert.equal(balanceText(0.1 * 3 + 0.7 - 1e-13), '1', '컴퓨터 계산 오차 때문에 1이 모자라 보이면 안 된다');
});

test('공부 기록을 가져오면 정수로 알려준다', () => {
  assert.equal(syncText({ td: 1.67, missedMs: 0 }, true), '공부한 만큼 1 TD가 들어왔어요.');
  assert.equal(syncText({ td: 1200, missedMs: 0 }, false), '공부한 만큼 1,200 TD가 들어왔어요.');
});

test('1 TD보다 적게 들어오면 직접 눌렀을 때만 알려준다', () => {
  assert.equal(syncText({ td: 0.83, missedMs: 0 }, true), '');
  assert.equal(syncText({ td: 0.83, missedMs: 0 }, false), '1 TD보다 적은 돈이 들어왔어요. 국고에는 그대로 쌓여요.');
});

test('들어온 돈이 없으면 직접 눌렀을 때만 이유를 알려준다', () => {
  assert.equal(syncText({ td: 0, missedMs: 60000 }, true), '');
  assert.equal(syncText({ td: 0, missedMs: 60000 }, false), '타이머로 확인되지 않은 공부 시간은 빼고 가져왔어요.');
  assert.equal(syncText({ td: 0, missedMs: 0 }, false), '새로 들어온 공부 기록이 없어요.');
});
