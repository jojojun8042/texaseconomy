import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTEND_MIN, monthDays, rewardAt, rewardText, streakAt } from './attend.js';
import { boostAt, EVENTS, eventAt } from './events.js';
import { addDays, DAY, MINUTE } from './time.js';

test('3일째 100, 7일마다 300, 30일마다 500 TD', () => {
  assert.equal(ATTEND_MIN, 30 * MINUTE);
  const paid = Array.from({ length: 60 }, (_, i) => [i + 1, rewardAt(i + 1)]).filter(([, td]) => td);
  assert.deepEqual(paid, [[3, 100], [7, 300], [14, 300], [21, 300], [28, 300], [30, 500], [35, 300], [42, 300], [49, 300], [56, 300], [60, 500]]);
  assert.equal(rewardAt(210), 800, '둘이 겹치면 더해 준다');
  assert.equal(rewardText(30), '30일 연속');
});

test('연속 일수는 그날까지 빠짐없이 이어진 날의 수다', () => {
  const days = new Set(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-03']);
  assert.deepEqual(['2026-12-29', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map((d) => streakAt(days, d)), [0, 2, 3, 0, 1]);
});

test('달력은 일요일부터 시작하고, 그 달의 모든 날이 한 번씩 들어 있다', () => {
  const list = monthDays('2027-01');
  assert.equal(list.indexOf('2027-01-01'), 5, '2027년 1월 1일은 금요일');
  assert.deepEqual(list.filter(Boolean), Array.from({ length: 31 }, (_, i) => addDays('2027-01-01', i)));
  assert.equal(list.length % 7, 0);
});

test('이벤트는 시작한 때부터 끝나기 직전까지만 배율을 준다', () => {
  const list = [{ id: 1, kind: 'harvest', from: 0, until: 7 * DAY }];
  assert.deepEqual(boostAt(list, 0), { farm: 2, factory: 1, tour: 1, study: 1 });
  assert.equal(eventAt(list, 7 * DAY - 1).id, 1);
  assert.equal(eventAt(list, 7 * DAY), null);
  assert.deepEqual(boostAt([], 0), { farm: 1, factory: 1, tour: 1, study: 1 });
  assert.deepEqual(Object.values(EVENTS).map((e) => e.name), ['풍년', '경기 호황', '관광 주간', '시험 기간']);
});
