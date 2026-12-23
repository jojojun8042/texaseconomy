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

test('새로 들어온 공부가 없으면 직접 눌렀을 때만 알려준다', () => {
  assert.equal(syncText({ td: 0, missedMs: 0 }, true), '');
  assert.equal(syncText({ td: 0, missedMs: 0 }, false), '새로 들어온 공부 기록이 없어요.');
});

const HOW = '플래너 설정에서 공부 시각을 텍사스 이코노미에 보내는 데 동의했는지 확인해 주세요.';

test('확인되지 않아 빠진 공부가 있으면 저절로 가져왔을 때도 얼마나 빠졌는지와 동의하는 곳을 알려준다', () => {
  assert.equal(syncText({ td: 0, missedMs: 80 * 60000 }, true), `타이머로 확인되지 않은 공부 80분은 돈이 되지 않았어요. ${HOW}`);
  assert.equal(syncText({ td: 0, missedMs: 80 * 60000 }, false), `타이머로 확인되지 않은 공부 80분은 돈이 되지 않았어요. ${HOW}`);
});

test('돈이 들어왔어도 빠진 공부가 있으면 함께 알려준다', () => {
  assert.equal(syncText({ td: 100, missedMs: 30 * 60000 }, true), `공부한 만큼 100 TD가 들어왔어요. 타이머로 확인되지 않은 공부 30분은 돈이 되지 않았어요. ${HOW}`);
});

test('1분도 안 되게 빠진 것은 알리지 않는다', () => {
  assert.equal(syncText({ td: 100, missedMs: 59999 }, true), '공부한 만큼 100 TD가 들어왔어요.');
});
