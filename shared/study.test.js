import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptStudy, logIntervals, verifiedParts, studyTD } from './study.js';
import { RULES } from './rules.js';

const kst = (s) => Date.parse(`${s}+09:00`);
const H = 3600000;
const total = (list) => list.reduce((s, [a, b]) => s + b - a, 0);

test('공부 1시간은 100 TD다', () => {
  assert.equal(studyTD(H, RULES), 100);
  assert.equal(studyTD(90 * 60000, RULES), 150);
});

test('플래너 기록에서 공부한 구간만 꺼낸다', () => {
  assert.deepEqual(logIntervals({ segs: [['s', 10, 20], ['b', 20, 30], ['s', 30, 25], ['s', 30, 40], 'x'] }), [[10, 20], [30, 40]]);
  assert.deepEqual(logIntervals(null), []);
});

test('겹치는 시간은 한 번만 인정한다', () => {
  const s = kst('2026-12-22T10:00:00');
  assert.deepEqual(acceptStudy([[s, s + H]], [[s + H / 2, s + 2 * H]], () => RULES), [[s + H, s + 2 * H]]);
});

test('하루(새벽 5시 기준) 12시간까지만 인정한다', () => {
  const s = kst('2026-12-22T06:00:00');
  assert.equal(total(acceptStudy([], [[s, s + 20 * H]], () => RULES)), 12 * H);
  assert.equal(total(acceptStudy([[s, s + 10 * H]], [[s + 11 * H, s + 15 * H]], () => RULES)), 2 * H);
});

test('새벽 5시를 넘기면 다음 날 한도로 센다', () => {
  const s = kst('2026-12-22T06:00:00');
  const e = kst('2026-12-23T07:00:00');
  assert.equal(total(acceptStudy([], [[s, e]], () => RULES)), 14 * H);
});

test('서버가 확인한 시간과 겹치는 공부만 남긴다 (3분까지 봐준다)', () => {
  const s = kst('2026-12-22T10:00:00');
  assert.deepEqual(verifiedParts([[s, s + H]], [[s + 10 * 60000, s + 20 * 60000]], 0), [[s + 7 * 60000, s + 23 * 60000]]);
  assert.deepEqual(verifiedParts([[s, s + H]], [], s + 2 * H), [[s, s + H]], '확인을 시작하기 전 기록은 그대로');
});
