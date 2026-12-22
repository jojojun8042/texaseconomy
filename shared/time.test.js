import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOUR, dayKey, dayStart, weekKey, monthKey, addDays } from './time.js';

const kst = (s) => Date.parse(`${s}+09:00`);

test('하루는 새벽 5시에 바뀐다', () => {
  assert.equal(dayKey(kst('2026-12-23T04:59:59')), '2026-12-22');
  assert.equal(dayKey(kst('2026-12-23T05:00:00')), '2026-12-23');
  assert.equal(dayStart(kst('2026-12-23T04:59:59')), kst('2026-12-22T05:00:00'));
  assert.equal(dayStart(kst('2026-12-23T05:00:00')), kst('2026-12-23T05:00:00'));
});

test('한 주는 월요일에 시작한다', () => {
  assert.equal(weekKey('2026-12-22'), '2026-12-21'); // 화요일
  assert.equal(weekKey('2026-12-27'), '2026-12-21'); // 일요일
  assert.equal(weekKey('2026-12-28'), '2026-12-28');
  assert.equal(monthKey('2026-12-28'), '2026-12');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(DAY, 24 * HOUR);
});
