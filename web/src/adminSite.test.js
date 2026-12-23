import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../../shared/rules.js';
import { DAY, HOUR } from '../../shared/time.js';
import { fromLocal, passesSettle, rulesForm, rulesOf } from './adminSite.js';

const T = Date.parse('2026-12-22T10:00:00+09:00');
const data = { rules: RULES, now: T, nextDay: Date.parse('2026-12-23T05:00:00+09:00'), told: 7 * DAY };

test('숫자 칸: %는 100을 곱해서 보여 주고, 고친 것만 서버의 값으로 되돌려 보낸다', () => {
  const form = rulesForm(RULES);
  assert.deepEqual([form.upkeep, form.studyPay, form.rateA], [1, 100, 0.8]);
  assert.deepEqual(rulesOf(data, form), { ok: true, changes: {}, lines: [], bad: [], mixed: false, from: data.nextDay });
  const r = rulesOf(data, { ...form, upkeep: 0.5, studyPay: 120 });
  assert.deepEqual(r.changes, { studyPay: { from: 100, to: 120 }, upkeep: { from: 0.01, to: 0.005 } });
  assert.deepEqual(r.lines, [['1시간 공부하면 받는 돈', '100 TD', '120 TD'], ['짓는 값 대비 하루 유지비', '1%', '0.5%']]);
  assert.equal(r.from, data.nextDay);
});

test('불리한 변경이 하나라도 있으면 모두 7일 뒤부터라고 알려 준다', () => {
  const r = rulesOf(data, { ...rulesForm(RULES), studyPay: 120, fee: 0.5 });
  assert.deepEqual([r.bad, r.from, r.mixed], [['주식 수수료'], data.nextDay + 7 * DAY, true], '이로운 것은 따로 하면 더 빠르다');
  assert.equal(rulesOf(data, { ...rulesForm(RULES), fee: 0.5 }).mixed, false);
});

test('비어 있거나 범위를 벗어난 칸이 있으면 보낼 수 없다', () => {
  for (const v of [null, 1000, 100.5]) assert.equal(rulesOf(data, { ...rulesForm(RULES), studyPay: v }).ok, false, String(v));
});

test('시각 칸은 기기의 시간대와 상관없이 한국 시각으로 읽는다', () => {
  assert.equal(fromLocal('2026-12-22T10:00'), T);
  assert.equal(fromLocal(''), null);
});

test('점검이 새벽 5시에 걸치는지 안다', () => {
  assert.equal(passesSettle(T, 60), false);
  assert.equal(passesSettle(data.nextDay - HOUR, 59), false);
  assert.equal(passesSettle(data.nextDay - HOUR, 60), true);
  assert.equal(passesSettle(data.nextDay, 30), true, '5시에 시작해도 그날 정산을 못 할 수 있다');
  assert.equal(passesSettle(T, 1440), true);
});
