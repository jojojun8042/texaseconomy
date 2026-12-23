import test from 'node:test';
import assert from 'node:assert/strict';
import { INDICES, START_INDICES, budgetEffect, nextIndices, popChange } from './indices.js';

// 아무 일도 없는 나라: 예산 0, 기본 세율, 공장 없음
const quiet = (over = {}) => ({
  indices: { ...START_INDICES }, pop: 500, budgets: {}, taxes: { income: 20, corp: 15, vat: 10, tariff: 5 }, rate: 3, cpi: 100,
  farms: 0, factories: 0, landmarks: {}, budgetBoost: 0, studyHours: 0, war: false, soldiers: 0, popGrowth: 0, ...over,
});
const change = (over) => {
  const s = quiet(over);
  const r = nextIndices(s).indices;
  return Object.fromEntries(INDICES.map((k) => [k, Math.round((r[k] - s.indices[k]) * 100) / 100]));
};

test('가만히 두면 표에 적힌 만큼 떨어진다', () => {
  // 교육은 예산이 0이라 1이 더 떨어지고, 환경이 70 이상이라 건강은 1만 떨어진다
  assert.deepEqual(change(), { happy: -3, econ: -2, food: -5, health: -1, safety: -2, edu: -2, env: -1 });
});

test('예산 효과는 기획서의 예시와 같다', () => {
  const at = (b) => Math.round(budgetEffect(b, 500) * 10) / 10;
  assert.deepEqual([5, 10, 20, 40].map(at), [3.1, 5.1, 6.9, 7.9]);
  assert.equal(budgetEffect(10, 0), 0, '국민이 없으면 효과도 없다');
});

test('하루 약 26 TD면 지수 7개를 지킨다', () => {
  const budgets = { welfare: 4.7, industry: 2.88, farm: 9.81, health: 2.88, safety: 2.88, edu: 1.34, env: 1.34 };
  assert.ok(Math.abs(Object.values(budgets).reduce((a, b) => a + b) - 25.8) < 0.1);
  const c = change({ budgets, indices: { ...START_INDICES, env: 60 } });
  for (const k of INDICES) assert.ok(Math.abs(c[k]) < 0.02, `${k} ${c[k]}`);
});

test('세금이 행복과 경제를 움직인다', () => {
  assert.equal(change({ taxes: { income: 30, corp: 15, vat: 10 } }).happy, -5);
  assert.equal(change({ taxes: { income: 9, corp: 15, vat: 10 } }).happy, -2);
  assert.equal(change({ taxes: { income: 20, corp: 15, vat: 20 } }).happy, -5);
  assert.equal(change({ taxes: { income: 20, corp: 15, vat: 5 } }).happy, -2);
  assert.equal(change({ taxes: { income: 20, corp: 25, vat: 10 } }).econ, -4);
  assert.equal(change({ taxes: { income: 20, corp: 5, vat: 10 } }).econ, -1);
  assert.equal(change({ taxes: { income: 24, corp: 19, vat: 14 } }).happy, -3, '5%p가 안 되면 그대로');
});

test('금리와 물가가 경제와 행복을 움직인다', () => {
  assert.equal(change({ rate: 1 }).econ, 0);
  assert.equal(change({ rate: 5 }).econ, -4);
  assert.equal(change({ cpi: 110 }).happy, -3);
  assert.equal(change({ cpi: 111 }).happy, -4);
  assert.equal(change({ cpi: 125 }).happy, -5);
});

test('공부한 시간만큼 교육이 오르고 하루 6까지다', () => {
  assert.equal(change({ studyHours: 2, budgets: { edu: 1000 } }).edu, 9, '예산 8 + 공부 2 = 10이 한도, 감소 1');
  assert.equal(change({ studyHours: 9 }).edu, 4);
});

test('하루에 오르는 양은 모두 합쳐 10까지다', () => {
  assert.equal(change({ budgets: { welfare: 1e6 }, landmarks: { happy: 6 }, taxes: { income: 0, corp: 15, vat: 0 } }).happy, 7);
});

test('랜드마크가 올리는 지수는 하루 6까지, 떨어뜨리는 것은 그대로', () => {
  assert.equal(change({ landmarks: { happy: 9 } }).happy, 3);
  assert.equal(change({ landmarks: { env: -1 } }).env, -2);
});

test('농장은 하루 3까지 식량을 올리고 공장은 환경을 떨어뜨린다', () => {
  assert.equal(change({ farms: 2 }).food, -4);
  assert.equal(change({ farms: 100 }).food, -2);
  assert.equal(change({ factories: 4 }).env, -3);
});

test('지수끼리 서로 영향을 준다', () => {
  const ix = (o) => ({ ...START_INDICES, env: 60, ...o });
  assert.equal(change({ indices: ix() }).health, -2);
  assert.equal(change({ indices: ix({ env: 29 }) }).health, -4);
  assert.equal(change({ indices: ix({ food: 39 }) }).health, -3);
  assert.equal(change({ indices: ix({ food: 14 }) }).health, -6, '기근은 3이 더 떨어진다');
  assert.equal(change({ indices: ix({ happy: 29 }) }).safety, -4);
  assert.equal(change({ indices: ix({ edu: 70 }) }).econ, -1);
});

test('전쟁 중이면 행복, 경제, 식량, 치안이 2씩 더 떨어진다', () => {
  const a = change();
  const b = change({ war: true });
  for (const k of ['happy', 'econ', 'food', 'safety']) assert.equal(b[k], a[k] - 2);
  for (const k of ['health', 'edu', 'env']) assert.equal(b[k], a[k]);
});

test('인구의 10%를 징병할 때마다 행복이 1 더 떨어진다', () => {
  assert.equal(change({ soldiers: 49 }).happy, -3);
  assert.equal(change({ soldiers: 50 }).happy, -4);
  assert.equal(change({ soldiers: 100 }).happy, -5);
});

test('지수는 10에서 멈추고 100을 넘지 않는다', () => {
  const low = Object.fromEntries(INDICES.map((k) => [k, 11]));
  for (const k of INDICES) assert.equal(nextIndices(quiet({ indices: low })).indices[k], 10);
  const r = nextIndices(quiet({ indices: { ...START_INDICES, happy: 99 }, budgets: { welfare: 1e6 }, taxes: { income: 0, corp: 15, vat: 0 } }));
  assert.equal(r.indices.happy, 100);
});

test('왜 바뀌었는지 이유를 함께 돌려준다', () => {
  const r = nextIndices(quiet({ budgets: { welfare: 10 } }));
  const sum = r.why.happy.reduce((s, [, v]) => s + v, 0);
  assert.ok(Math.abs(sum - (r.indices.happy - 60)) < 1e-9);
  assert.ok(r.why.happy.some(([name]) => name === '복지 예산'));
});

test('인구 변화율은 행복, 식량, 건강 평균을 따른다', () => {
  const at = (n, o = {}) => popChange({ ...START_INDICES, happy: n, food: n, health: n, ...o });
  assert.ok(Math.abs(at(70) - 0.005) < 1e-12);
  assert.ok(Math.abs(at(40)) < 1e-12);
  assert.ok(at(100) <= 0.015);
  assert.ok(Math.abs(popChange({ ...START_INDICES, happy: 25, food: 30, health: 20 }) + 0.0025) < 1e-12);
});

test('주택 하나마다 인구가 하루 0.1%p 더 늘고, 5채까지 쳐 준다', () => {
  const base = popChange({ ...START_INDICES });
  assert.ok(Math.abs(popChange({ ...START_INDICES }, 2) - (base + 0.002)) < 1e-12);
  assert.ok(Math.abs(popChange({ ...START_INDICES }, 9) - (base + 0.005)) < 1e-12);
  // 인구가 줄고 있을 때는 주택이 막아 주지 않는다
  const shrink = { ...START_INDICES, happy: 25, food: 30, health: 20 };
  assert.equal(popChange(shrink, 5), popChange(shrink));
});

test('위기에는 인구가 더 줄고, 식량이 30 미만이면 늘지 않는다', () => {
  assert.equal(popChange({ ...START_INDICES, happy: 100, health: 100, food: 29 }), 0);
  const base = popChange({ ...START_INDICES });
  assert.ok(Math.abs(popChange({ ...START_INDICES, econ: 14 }) - (base - 0.01)) < 1e-12);
  assert.ok(popChange({ ...START_INDICES, health: 14 }) < -0.015);
  assert.ok(popChange({ ...START_INDICES, food: 14 }) <= -0.01);
});
