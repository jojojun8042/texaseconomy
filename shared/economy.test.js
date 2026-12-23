import test from 'node:test';
import assert from 'node:assert/strict';
import { START_INDICES } from './indices.js';
import { BUILDINGS, dailyMoney, dailyUpkeep, facilityIncome, gdpOf, nextCpi, printMoney, softBonus, tourismIncome, cleanPolicy, DEFAULT_POLICY } from './economy.js';
import { RULES } from './rules.js';

const base = (over = {}) => ({ pop: 500, soldiers: 0, indices: { ...START_INDICES }, taxes: { income: 20, corp: 15, vat: 10, tariff: 5 }, taxBoost: 0, ...over });
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('국민 한 명이 하루 0.5씩 생산하고, 그 생산에서 세금을 걷는다', () => {
  const m = dailyMoney(base());
  near(m.production, 250);
  near(m.income, 30);
  near(m.corp, 15);
  near(m.vat, 9.6);
  near(m.tax, 54.6);
});

test('군인은 일하지 않는다', () => near(dailyMoney(base({ soldiers: 100 })).production, 200));

test('행복과 치안이 세금을 바꾼다', () => {
  const tax = (o, x = {}) => dailyMoney(base({ indices: { ...START_INDICES, ...o }, ...x })).tax;
  near(tax({ happy: 70 }), 54.6 * 1.05);
  near(tax({ happy: 29 }), 54.6 * 0.8);
  near(tax({ safety: 29 }), 54.6 * 0.9);
  near(tax({}, { taxBoost: 0.05 }), 54.6 * 1.05);
});

test('시설은 칸마다 랜드마크 배율을 받고 지수에 따라 달라진다', () => {
  const cells = [{ farms: 1, factories: 1, prod: 0, factory: 0 }, { farms: 0, factories: 2, prod: 0.2, factory: 0.3 }];
  const ix = { ...START_INDICES };
  near(facilityIncome(cells, ix, RULES), 40 + 60 * 1.5);
  near(facilityIncome(cells, { ...ix, health: 70, edu: 70 }, RULES), 130 * 1.05 * 1.1);
  near(facilityIncome(cells, { ...ix, health: 29, edu: 29 }, RULES), 130 * 0.8 * 0.9);
  near(facilityIncome([{ farms: 2, factories: 0, prod: 0, factory: 0 }], { ...ix, env: 14 }, RULES), 10);
});

test('국방, 관광 예산은 기준액이 인구 × 0.05다', () => {
  near(softBonus(25, 500, 0.5), 0.5 * (1 - Math.exp(-1)));
  assert.equal(softBonus(0, 500, 0.3), 0);
  assert.ok(softBonus(1e9, 500, 0.3) <= 0.3);
});

test('관광 수입은 예산, 공항, 치안을 곱한다', () => {
  near(tourismIncome({ base: 100, budget: 0, pop: 500, airport: 0, safety: 60 }), 100);
  near(tourismIncome({ base: 100, budget: 0, pop: 500, airport: 0.2, safety: 70 }), 144);
  near(tourismIncome({ base: 100, budget: 0, pop: 500, airport: 0, safety: 29 }), 50);
});

test('물가는 금리와 부가세로 움직이고 100 쪽으로 돌아간다', () => {
  near(nextCpi(100, { rate: 3, vat: 10 }), 100);
  near(nextCpi(100, { rate: 0, vat: 10 }), 100.9);
  near(nextCpi(100, { rate: 10, vat: 10 }), 97.9);
  near(nextCpi(100, { rate: 3, vat: 20 }), 102);
  near(nextCpi(120, { rate: 3, vat: 10 }), 118);
  assert.equal(nextCpi(200, { rate: 0, vat: 20 }) <= 200, true);
  assert.equal(nextCpi(90, { rate: 10, vat: 0 }), 90);
});

test('화폐 발행은 국고의 5%까지, 1%마다 물가 1', () => {
  assert.deepEqual(printMoney(1000, 100, 30), { amount: 30, cpi: 103 });
  assert.deepEqual(printMoney(1000, 100, 50), { amount: 50, cpi: 105 });
  assert.equal(printMoney(1000, 100, 51), null);
  assert.equal(printMoney(1000, 100, 0), null);
});

test('GDP는 투자 수익을 절반만 넣고 물가로 나눈다', () => {
  const g = gdpOf({ study: 200, production: 100, facility: 40, tourism: 10, invest: 20, cpi: 125 });
  near(g.nominal, 360);
  near(g.real, 288);
  assert.equal(gdpOf({ study: 0, production: 0, facility: 0, tourism: 0, invest: -50, cpi: 100 }).real, 0);
});

test('설정값은 정해진 범위 안에서만 받는다', () => {
  assert.deepEqual(cleanPolicy(DEFAULT_POLICY), DEFAULT_POLICY);
  const p = structuredClone(DEFAULT_POLICY);
  for (const [path, bad] of [['taxes.income', 51], ['taxes.corp', 41], ['taxes.vat', 21], ['taxes.tariff', 31], ['taxes.income', -1], ['rate', 11], ['budgets.welfare', -1], ['budgets.welfare', 'abc'], ['rate', null]]) {
    const q = structuredClone(p);
    const [a, b] = path.split('.');
    if (b) q[a][b] = bad; else q[a] = bad;
    assert.equal(cleanPolicy(q), null, path);
  }
  assert.equal(cleanPolicy(null), null);
});

test('건물의 하루 유지비는 짓는 값의 1%다', () => {
  assert.deepEqual(Object.keys(BUILDINGS).map((k) => [k, dailyUpkeep(k, RULES)]), [['farm', 2], ['factory', 5], ['house', 3], ['fort', 4], ['port', 4]]);
});
