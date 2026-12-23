import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from './rules.js';
import { battle, cellsTaken, pickTargets, supply } from './war.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('보급 배율은 0.5에서 1.5까지다', () => {
  near(supply(50, 100, RULES), 1);
  near(supply(0, 100, RULES), 0.5);
  near(supply(1000, 100, RULES), 1.5);
  near(supply(10, 0, RULES), 1);
});

test('공격이 더 크면 1칸, 2배면 2칸, 3배면 3칸이고 같으면 막는다', () => {
  assert.equal(cellsTaken(100, 100), 0);
  assert.equal(cellsTaken(101, 100), 1);
  assert.equal(cellsTaken(200, 100), 2);
  assert.equal(cellsTaken(300, 100), 3);
  assert.equal(cellsTaken(900, 100), 3);
  assert.equal(cellsTaken(1, 0), 3);
  assert.equal(cellsTaken(0, 0), 0);
});

test('진 쪽은 20%, 이긴 쪽은 10%를 잃는다', () => {
  const r = battle({ attack: 100, attackSupply: 1, attackBonus: 0, defend: 50, defendSupply: 1, defendBonus: 0, help: [] });
  assert.deepEqual([r.win, r.cells, r.attackLost, r.defendLost], [true, 2, 10, 10]);
  const l = battle({ attack: 50, attackSupply: 1, attackBonus: 0, defend: 100, defendSupply: 1, defendBonus: 0, help: [] });
  assert.deepEqual([l.win, l.cells, l.attackLost, l.defendLost], [false, 0, 10, 10]);
});

test('보급과 보너스가 전투력에 곱해진다', () => {
  const r = battle({ attack: 100, attackSupply: 1.5, attackBonus: 0.3, defend: 100, defendSupply: 0.5, defendBonus: 0.5, help: [] });
  near(r.attackPower, 195);
  near(r.defendPower, 75);
  near(r.ratio, 2.6);
  assert.equal(r.cells, 2);
});

test('지원군은 방어에 더해지고 똑같이 죽는다', () => {
  const r = battle({ attack: 100, attackSupply: 1, attackBonus: 0, defend: 60, defendSupply: 1, defendBonus: 0, help: [{ from: 'c', n: 50, supply: 1 }] });
  assert.equal(r.win, false);
  near(r.defendPower, 110);
  assert.deepEqual(r.helpLost, [{ from: 'c', lost: 5 }]);
});

test('공격을 보내지 않으면 아무 일도 없다', () => {
  const r = battle({ attack: 0, attackSupply: 1, attackBonus: 0, defend: 100, defendSupply: 1, defendBonus: 0, help: [] });
  assert.deepEqual([r.win, r.cells, r.attackLost, r.defendLost], [false, 0, 0, 0]);
});

const field = (over = {}) => ({
  mine: new Set(['0_0', '0_1']), held: new Set(), enemy: new Set(['1_0', '2_0', '3_0', '1_1']), capital: '2_0', forts: new Set(), wish: [], ratio: 1.2, count: 1, value: () => 1, ...over,
});

test('국경 칸만 점령하고, 고른 칸을 먼저 점령한다', () => {
  assert.deepEqual(pickTargets(field({ wish: ['3_0', '1_1'] })), ['1_1'], '3_0은 국경이 아니다');
  assert.deepEqual(pickTargets(field({ value: (c) => (c === '1_0' ? 9 : 1) })), ['1_0'], '안 고르면 비싼 칸부터');
});

test('한 번에 여러 칸이면 방금 점령한 칸 옆도 이어서 점령한다', () => {
  assert.deepEqual(pickTargets(field({ count: 3, wish: ['1_0', '1_1'] })), ['1_0', '1_1', '2_0']);
});

test('수도는 붙은 칸을 먼저 점령해야 고를 수 있다', () => {
  const near = field({ mine: new Set(['1_0']), enemy: new Set(['2_0', '3_0']), wish: ['2_0'] });
  assert.deepEqual(pickTargets(near), [], '수도만 국경이면 점령할 곳이 없다');
  assert.deepEqual(pickTargets({ ...near, held: new Set(['3_0']), enemy: new Set(['2_0']) }), ['2_0']);
});

test('요새는 전투력이 1.5배 이상이어야 점령한다', () => {
  const f = field({ enemy: new Set(['1_0']), capital: null, forts: new Set(['1_0']) });
  assert.deepEqual(pickTargets({ ...f, ratio: 1.4 }), []);
  assert.deepEqual(pickTargets({ ...f, ratio: 1.5 }), ['1_0']);
});

test('바다로 갈 수 있는 칸은 붙어 있지 않아도 점령하고, 이어서 옆 칸으로 간다', () => {
  const island = field({ enemy: new Set(['20_0', '21_0', '22_0']), capital: '22_0', count: 3 });
  assert.deepEqual(pickTargets(island), []);
  assert.deepEqual(pickTargets({ ...island, sea: (c) => c === '20_0' }), ['20_0', '21_0', '22_0']);
  assert.deepEqual(pickTargets({ ...island, enemy: new Set(['22_0']), sea: () => true }), [], '수도에는 바로 상륙하지 못한다');
});
