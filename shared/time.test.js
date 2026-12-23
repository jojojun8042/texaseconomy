import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOUR, dayKey, dayStart, weekKey, monthKey, addDays, koreanTime } from './time.js';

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

test('한국 시각을 글자로 적는다', () => {
  const at = (s) => koreanTime(Date.parse(`${s}+09:00`));
  assert.equal(at('2026-12-22T11:00:00'), '12월 22일 오전 11시');
  assert.equal(at('2026-12-22T13:05:00'), '12월 22일 오후 1시 5분');
  assert.equal(at('2026-12-23T00:30:00'), '12월 23일 오전 12시 30분');
  assert.equal(at('2026-12-23T12:00:00'), '12월 23일 오후 12시');
});
