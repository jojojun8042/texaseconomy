import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME, fails, give, join, land, newGame, step } from './helper.js';
import { latLngToCell, gridDisk } from '../../shared/hex.js';
import { LANDMARKS } from '../../shared/landmarks.js';
import { dailyUpkeep } from '../../shared/economy.js';
import { RULES } from '../../shared/rules.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const base = (c) => land.basePrice(c);

test('내 칸과 붙은 빈 칸을 오늘 땅값에 산다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  fails(() => g.do('a', 'buyLand', { cell: step(2) }), /붙은/);
  g.do('a', 'buyLand', { cell: step(1) });
  near(g.nation('a').treasury, 1000 - base(step(1)));
  fails(() => g.do('a', 'buyLand', { cell: step(1) }), /주인/);
  fails(() => g.do('a', 'buyLand', { cell: '1e1_2' }), /육지/);
  g.set('a', { treasury: 1 });
  fails(() => g.do('a', 'buyLand', { cell: step(2) }), /부족/);
});

test('게임에 되팔면 70%를 받고 빈 땅이 된다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  give(g, 'a', step(1), step(2));
  fails(() => g.do('a', 'sellBack', { cell: HOME }), /수도/);
  fails(() => g.do('a', 'sellBack', { cell: step(1) }), /끊기는/);
  g.do('a', 'sellBack', { cell: step(2) });
  near(g.nation('a').treasury, 1000 + base(step(2)) * 0.7);
  assert.equal(g.one('SELECT * FROM cells WHERE cell = ?', step(2)), null);
});

test('다른 나라 땅: 내놓은 칸만, 붙어 있을 때, 관세를 더 내고 산다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(3));
  give(g, 'a', step(1));
  give(g, 'b', step(2));
  g.run('UPDATE cells SET farms = 2 WHERE cell = ?', step(2));
  const p = base(step(2));
  fails(() => g.do('a', 'buyFrom', { cell: step(2), price: p }), /내놓은/);
  fails(() => g.do('b', 'sell', { cell: step(2), price: p * 3 + 2 }), /50~300%/);
  fails(() => g.do('b', 'sell', { cell: step(3), price: p }), /수도/);
  g.do('b', 'sell', { cell: step(2), price: p });
  fails(() => g.do('a', 'buyFrom', { cell: step(2), price: p - 1 }), /가격이 바뀌/);
  g.do('a', 'buyFrom', { cell: step(2), price: p });
  near(g.nation('a').treasury, 1000 - p * 1.05);
  near(g.nation('b').treasury, 1000 + p * 1.05);
  const c = g.one('SELECT * FROM cells WHERE cell = ?', step(2));
  assert.deepEqual([c.owner, c.farms, c.sale], ['a', 2, null]);
});

test('떨어진 칸은 무역 협정이 있어야 사고, 관세가 없다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  give(g, 'b', step(7));
  const p = base(step(7));
  g.do('b', 'sell', { cell: step(7), price: p });
  fails(() => g.do('a', 'buyFrom', { cell: step(7), price: p }), /붙어/);
  g.do('a', 'propose', { kind: 'trade', to: 'b' });
  g.do('b', 'answerTreaty', { id: g.do('b', 'me').treaties.offers[0].id, accept: true });
  g.do('a', 'buyFrom', { cell: step(7), price: p });
  near(g.nation('a').treasury, 1000 - p);
});

test('건물은 한 칸에 3개, 요새는 1개, 랜드마크 칸에는 못 짓는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.set('a', { treasury: 10000 });
  g.do('a', 'build', { cell: HOME, kind: 'house' });
  near(g.nation('a').treasury, 9700);
  assert.equal(g.do('a', 'me').nation.capacity, 1250);
  g.do('a', 'build', { cell: HOME, kind: 'fort' });
  fails(() => g.do('a', 'build', { cell: HOME, kind: 'fort' }), /1개만/);
  g.do('a', 'build', { cell: HOME, kind: 'farm' });
  fails(() => g.do('a', 'build', { cell: HOME, kind: 'farm' }), /3개/);
  fails(() => g.do('a', 'build', { cell: HOME, kind: 'toString' }), /지을 수 없는/);
  g.do('a', 'demolish', { cell: HOME, kind: 'house' });
  near(g.nation('a').treasury, 10000 - 300 - 400 - 200 + 90);
  give(g, 'a', LANDMARKS[0].cell);
  fails(() => g.do('a', 'build', { cell: LANDMARKS[0].cell, kind: 'farm' }), /랜드마크/);
});

test('알려 준 유지비만큼 새벽 5시 정산 때 국고에서 나간다', () => {
  for (const kind of ['farm', 'factory', 'house', 'fort']) {
    const g = newGame();
    join(g, 'a', HOME);
    g.do('a', 'build', { cell: HOME, kind });
    const before = g.nation('a').treasury;
    g.nextDay();
    const { money } = JSON.parse(g.nation('a').report);
    near(money.upkeep, dailyUpkeep(kind, RULES));
    near(g.nation('a').treasury - before, money.tax + money.facility + money.tourism - money.upkeep - money.army - money.budget, 0.05);
  }
});

test('교육이 15 미만이면 새 건물을 못 짓는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.set('a', { ix: { happy: 60, econ: 50, food: 70, health: 60, safety: 60, edu: 14, env: 70 } });
  fails(() => g.do('a', 'build', { cell: HOME, kind: 'farm' }), /교육/);
});

test('거래와 건물이 다음 날 둘레 땅값을 올린다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.do('a', 'buyLand', { cell: step(1) });
  const far = step(4); // 산 칸에서 3칸
  const before = g.do('a', 'cell', { cell: far }).price;
  assert.equal(before, base(far));
  g.nextDay();
  const f = g.one('SELECT f FROM prices WHERE cell = ?', far).f;
  near(f, 1.01, 1e-9);
  assert.equal(g.one('SELECT f FROM prices WHERE cell = ?', step(5)), null);
  g.nextDay();
  near(g.one('SELECT f FROM prices WHERE cell = ?', far).f, 1.01 - 0.01 * 0.02, 1e-9);
  const h = g.do('a', 'cell', { cell: far }).history;
  assert.deepEqual(h.map((x) => x.day), ['2026-12-22', '2026-12-23', '2026-12-24']);
});

test('랜드마크 칸은 기본 땅값의 3배다', () => {
  const g = newGame();
  const l = LANDMARKS.find((x) => x.name === '경복궁');
  join(g, 'a', gridDisk(l.cell, 1).find((c) => c !== l.cell && land.has(c)));
  assert.equal(g.do('a', 'cell', { cell: l.cell }).price, base(l.cell) * 3);
  assert.ok(g.do('a', 'me').nation.forecast.money.tourism > 0);
  assert.ok(land.has(latLngToCell(l.lat, l.lng)));
});
