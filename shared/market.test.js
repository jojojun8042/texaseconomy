import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from './rules.js';
import { bankLimit, bankRate, borderCells, connected, credit, dailyPriceFactor, loanOwed, landPrice } from './market.js';
import { gridDisk } from './hex.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('땅값은 기본값 × 변동 배율이고 랜드마크 칸은 3배다', () => {
  assert.equal(landPrice({ base: 1000, factor: 1, bonus: 0, mark: false }), 1000);
  assert.equal(landPrice({ base: 1000, factor: 1.1, bonus: 0.2, mark: false }), 1320);
  assert.equal(landPrice({ base: 1000, factor: 1, bonus: 0, mark: true }), 3000);
});

test('하루 땅값 변동', () => {
  const at = (o) => dailyPriceFactor(1, { trades: 0, builds: 0, war: false, unsafe: false, ...o });
  near(at({}), 1);
  near(at({ trades: 2 }), 1.02);
  near(at({ trades: 9 }), 1.05);
  near(at({ builds: 9 }), 1.03);
  near(at({ war: true }), 0.95);
  near(at({ unsafe: true }), 0.98);
  near(at({ trades: 9, builds: 9 }), 1.08);
});

test('땅값은 기본값과의 차이의 2%씩 돌아가고 하루 10%를 넘지 않는다', () => {
  near(dailyPriceFactor(1.5, { trades: 0, builds: 0, war: false, unsafe: false }), 1.5 - 0.5 * 0.02);
  near(dailyPriceFactor(0.5, { trades: 0, builds: 0, war: false, unsafe: false }), 0.51);
  near(dailyPriceFactor(0.1, { trades: 5, builds: 3, war: false, unsafe: false }), 0.11);
});

test('판 뒤에 수도와 끊기는 칸이 생기는지 안다', () => {
  const line = ['0_0', '1_0', '2_0', '3_0'];
  assert.equal(connected('0_0', line, '3_0'), true, '끝 칸은 팔아도 된다');
  assert.equal(connected('0_0', line, '1_0'), false, '가운데를 팔면 끊긴다');
  assert.equal(connected('0_0', ['0_0', '1_0', '9_9'], '1_0'), true, '원래 떨어져 있던 칸은 세지 않는다');
});

test('국경 칸: 내 칸과 붙은 상대 칸', () => {
  assert.deepEqual(borderCells(new Set(['0_0']), new Set(['1_0', '2_0', '9_9'])), ['1_0']);
  assert.equal(borderCells(new Set(['0_0']), new Set(gridDisk('0_0', 1).filter((c) => c !== '0_0'))).length, 6);
});

test('신용등급에 따라 이자와 한도가 다르다', () => {
  assert.deepEqual(['A', 'B', 'C', 'D'].map((x) => bankRate(x, RULES)), [0.008, 0.01, 0.015, 0]);
  assert.equal(bankLimit('A', 1000, RULES), 3000);
  assert.equal(bankLimit('B', 1000, RULES), 2000);
  assert.equal(bankLimit('C', 1000, RULES), 1000);
  assert.equal(bankLimit('D', 1000, RULES), 0);
});

test('등급은 A~D 안에서 움직인다', () => {
  assert.equal(credit('B', -1), 'C');
  assert.equal(credit('D', -1), 'D');
  assert.equal(credit('B', 1), 'A');
  assert.equal(credit('A', 1), 'A');
});

test('갚을 돈: 하루 이자를 더하고, 연체한 날은 이자가 2배다', () => {
  near(loanOwed({ amount: 1000, rate: 0.01, days: 7, late: 0 }), 1070);
  near(loanOwed({ amount: 1000, rate: 0.01, days: 7, late: 2 }), 1110);
});
