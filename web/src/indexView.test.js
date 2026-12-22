import test from 'node:test';
import assert from 'node:assert/strict';
import { aheadOf } from './indexView.js';

test('내일 점수는 서버가 주는 지금 점수처럼 소수 첫째 자리로 맞춘다', () => {
  assert.equal(aheadOf(60, 59).next, 59);
  assert.equal(aheadOf(60, 59.6).next, 59.6, '조금만 떨어져도 60으로 보이지 않는다');
  assert.equal(aheadOf(57.4, 57.36).next, 57.4, '그대로인데 떨어진 것처럼 보이지 않는다');
});

test('적힌 점수가 오를 때만 오른 것으로 본다', () => {
  assert.equal(aheadOf(50, 52.5).up, true);
  assert.equal(aheadOf(60, 60.04).up, false);
  assert.equal(aheadOf(60, 59).up, false);
});

test('내일 30점 아래면 위험이고, 딱 30점은 아니다', () => {
  assert.equal(aheadOf(31, 29.6).danger, true);
  assert.equal(aheadOf(31, 30).danger, false);
  assert.equal(aheadOf(20, 25).danger, true, '오르는 중이어도 아직 30 아래면 위험');
  assert.equal(aheadOf(28, 33).danger, false, '내일 벗어나면 위험이 아니다');
});
