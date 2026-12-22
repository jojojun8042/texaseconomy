import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DAY, HOME, HOUR, T0, fails, give, join, land, newGame, step } from './helper.js';
import { Game } from '../src/game.js';
import { gridDisk, gridDistance, latLngToCell } from '../../shared/hex.js';
import { LANDMARKS } from '../../shared/landmarks.js';

const shore = (lat, lng) => { const at = latLngToCell(lat, lng); return land.coasts().map((c) => [gridDistance(c, at), c]).sort((a, b) => a[0] - b[0])[0][1]; };
const inner = (c) => gridDisk(c, 6).find((x) => land.has(x) && !land.coast(x));
const beside = (c, not = []) => gridDisk(c, 1).find((x) => x !== c && land.has(x) && !not.includes(x));
const EAST = shore(37.2767, 129.326); // 삼척
const ISLE = shore(37.4771, 130.8104); // 울릉도
const JEJU = shore(33.562, 126.7662);
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const price = (c) => land.basePrice(c);

function world(places, treasury = 5000) {
  const g = newGame();
  for (const [u, c] of Object.entries(places)) join(g, u, c);
  g.nextDay(8); // 새 나라 보호가 끝난 뒤
  for (const u of Object.keys(places)) g.set(u, { treasury });
  return g;
}
const port = (g, u, c) => g.do(u, 'build', { cell: c, kind: 'port' });
const borrow = (g, u, owner, days = 7, fee = 0) => {
  g.do(u, 'portAsk', { to: owner, days, fee });
  g.do(owner, 'portAnswer', { id: g.do(owner, 'me').ports.offers.at(-1).id, accept: true });
};

test('항구는 바다와 닿은 칸에 1개만 짓는다', () => {
  const g = world({ a: EAST, b: HOME });
  fails(() => port(g, 'b', HOME), /바다와 닿은/);
  port(g, 'a', EAST);
  near(g.nation('a').treasury, 4600);
  fails(() => port(g, 'a', EAST), /1개만/);
  assert.equal(g.do('a', 'me').cells[0].ports, 1);
  assert.equal(g.do('b', 'cell', { cell: EAST }).row.ports, 1);
  assert.equal(g.do('b', 'world').cells.find((c) => c[0] === EAST)[8], 1);
  g.do('a', 'demolish', { cell: EAST, kind: 'port' });
  near(g.nation('a').treasury, 4600 + 120);
});

test('한 칸짜리 섬인 인천항에서도 항구를 지어 나갈 수 있다', () => {
  const l = LANDMARKS.find((x) => x.name === '인천항');
  const g = world({ a: l.cell });
  fails(() => g.do('a', 'build', { cell: l.cell, kind: 'farm' }), /랜드마크/);
  port(g, 'a', l.cell);
  g.do('a', 'buyLand', { cell: land.coasts().find((c) => land.mass(c) === land.mass(HOME) && gridDistance(c, l.cell) < 40) });
});

test('항구가 있어야 바다 건너 빈 바닷가 칸을 산다', () => {
  const g = world({ a: EAST });
  fails(() => g.do('a', 'buyLand', { cell: ISLE }), /항구/);
  port(g, 'a', EAST);
  g.do('a', 'buyLand', { cell: ISLE });
  near(g.nation('a').treasury, 5000 - 400 - price(ISLE));
  fails(() => g.do('a', 'buyLand', { cell: JEJU }), /항구/);
  g.do('a', 'buyLand', { cell: beside(ISLE) });
});

test('섬에서 시작한 나라가 시작 예산으로 육지에 건너간다', () => {
  const g = newGame();
  join(g, 'a', ISLE);
  port(g, 'a', ISLE);
  g.do('a', 'buyLand', { cell: EAST });
  assert.ok(g.nation('a').treasury >= 0);
});

test('항구가 없어져도 건너가서 산 땅은 남고, 거기서 계속 넓힌다', () => {
  const g = world({ a: EAST });
  port(g, 'a', EAST);
  g.do('a', 'buyLand', { cell: ISLE });
  g.do('a', 'demolish', { cell: EAST, kind: 'port' });
  g.nextDay();
  assert.equal(g.do('a', 'me').cells.length, 2);
  g.do('a', 'buyLand', { cell: beside(ISLE) });
  g.do('a', 'sellBack', { cell: ISLE }); // 바다 건너 땅은 수도와 끊긴 걸로 보고 막지 않는다
});

test('점령당한 항구는 못 쓴다', () => {
  const g = world({ a: beside(EAST), b: HOME });
  give(g, 'a', EAST);
  port(g, 'a', EAST);
  g.run("UPDATE cells SET occupier = 'b', war = 1 WHERE cell = ?", EAST);
  fails(() => g.do('a', 'buyLand', { cell: ISLE }), /항구/);
});

test('바다 건너 나라가 내놓은 바닷가 칸도 산다', () => {
  const g = world({ a: EAST, b: inner(ISLE) });
  give(g, 'b', ISLE);
  g.do('b', 'sell', { cell: ISLE, price: price(ISLE) });
  fails(() => g.do('a', 'buyFrom', { cell: ISLE, price: price(ISLE) }), /붙어/);
  port(g, 'a', EAST);
  g.do('a', 'buyFrom', { cell: ISLE, price: price(ISLE) });
  assert.equal(g.one('SELECT owner FROM cells WHERE cell = ?', ISLE).owner, 'a');
});

test('항구 유지비는 하루 4 TD다', () => {
  const g = world({ a: EAST });
  const before = g.do('a', 'me').nation.forecast.money.upkeep;
  port(g, 'a', EAST);
  near(g.do('a', 'me').nation.forecast.money.upkeep - before, 4);
});

// ---------- 빌리기 ----------

test('주인이 받아들이면 사용료를 내고 정한 기간 동안 항구를 쓴다', () => {
  const g = world({ a: HOME, b: EAST });
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: 50 }), /항구가 없/);
  port(g, 'b', EAST);
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 31, fee: 50 }), /30/);
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: -1 }), /사용료/);
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: 5001 }), /부족/);
  g.do('a', 'portAsk', { to: 'b', days: 7, fee: 50 });
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: 50 }), /이미/);
  fails(() => g.do('a', 'buyLand', { cell: ISLE }), /항구/);
  const [o] = g.do('b', 'me').ports.offers;
  assert.deepEqual([o.with.id, o.days, o.fee], ['a', 7, 50]);
  assert.equal(g.do('a', 'me').ports.sent.length, 1);
  fails(() => g.do('a', 'portAnswer', { id: o.id, accept: true }), /없어요/);
  g.do('b', 'portAnswer', { id: o.id, accept: true });
  near(g.nation('a').treasury, 4950);
  near(g.nation('b').treasury, 4650);
  assert.equal(g.do('a', 'me').ports.borrowed[0].with.id, 'b');
  assert.equal(g.do('b', 'me').ports.lent[0].with.id, 'a');
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: 0 }), /이미/);
  g.do('a', 'buyLand', { cell: ISLE });
  fails(() => g.do('b', 'buyLand', { cell: JEJU }), /항구/);
  g.now += 7 * DAY + 1;
  assert.equal(g.do('a', 'me').ports.borrowed.length, 0);
  fails(() => g.do('a', 'buyLand', { cell: land.coasts().find((c) => land.mass(c) === land.mass(ISLE) && gridDistance(c, ISLE) === 4) }), /항구/);
  assert.equal(g.do('a', 'me').cells.length, 2, '산 땅은 남는다');
});

test('빌려준 나라의 항구가 내 쪽 땅에 없고 가려는 섬에 있어도 된다', () => {
  const g = world({ a: EAST, b: inner(ISLE) });
  give(g, 'b', ISLE);
  port(g, 'b', ISLE);
  borrow(g, 'a', 'b');
  g.do('a', 'buyLand', { cell: land.coasts().find((c) => land.mass(c) === land.mass(ISLE) && c !== ISLE && !gridDisk(ISLE, 2).includes(c)) });
});

test('거절하거나 48시간 동안 답이 없으면 못 쓴다', () => {
  const g = world({ a: HOME, b: EAST });
  port(g, 'b', EAST);
  g.do('a', 'portAsk', { to: 'b', days: 7, fee: 0 });
  g.do('b', 'portAnswer', { id: g.do('b', 'me').ports.offers[0].id, accept: false });
  assert.equal(g.do('a', 'me').ports.sent.length, 0);
  g.do('a', 'portAsk', { to: 'b', days: 7, fee: 0 });
  const { id } = g.do('b', 'me').ports.offers[0];
  g.now += 48 * HOUR + 1;
  fails(() => g.do('b', 'portAnswer', { id, accept: true }), /시간이 지났/);
  fails(() => g.do('a', 'buyLand', { cell: ISLE }), /항구/);
});

test('받아들일 때 빌리는 나라의 국고가 모자라면 막는다', () => {
  const g = world({ a: HOME, b: EAST });
  port(g, 'b', EAST);
  g.do('a', 'portAsk', { to: 'b', days: 7, fee: 500 });
  g.set('a', { treasury: 10 });
  fails(() => g.do('b', 'portAnswer', { id: g.do('b', 'me').ports.offers[0].id, accept: true }), /모자라/);
});

test('빌려주는 동안에는 항구를 허물거나 그 칸을 팔 수 없다', () => {
  const g = world({ a: HOME, b: inner(EAST) });
  give(g, 'b', EAST);
  port(g, 'b', EAST);
  borrow(g, 'a', 'b', 3);
  fails(() => g.do('b', 'demolish', { cell: EAST, kind: 'port' }), /빌려주는/);
  fails(() => g.do('b', 'sellBack', { cell: EAST }), /빌려주는/);
  fails(() => g.do('b', 'sell', { cell: EAST, price: price(EAST) }), /빌려주는/);
  g.now += 3 * DAY + 1;
  g.do('b', 'demolish', { cell: EAST, kind: 'port' });
});

test('기록을 지우면 빌린 것과 빌려준 것도 없어진다', () => {
  const g = world({ a: HOME, b: EAST });
  port(g, 'b', EAST);
  borrow(g, 'a', 'b');
  g.do('b', 'deleteAccount');
  assert.equal(g.do('a', 'me').ports.borrowed.length, 0);
  assert.equal(g.all('SELECT * FROM port_passes').length, 0);
});

test('빌린 기간이 끝나면 하루 정산 때 알려 준다', () => {
  const g = world({ a: HOME, b: EAST });
  port(g, 'b', EAST);
  borrow(g, 'a', 'b', 1);
  g.nextDay(2);
  assert.ok(g.do('a', 'me').alerts.some((x) => /항구를 빌린 기간이 끝났어요/.test(x.text)));
  assert.equal(g.all('SELECT * FROM port_passes').length, 0);
});

// ---------- 전쟁 ----------

test('내 항구가 있으면 바다 건너 나라에 선전포고하고 상륙한다', () => {
  const g = world({ a: EAST, b: inner(ISLE) });
  give(g, 'b', ISLE, ...gridDisk(ISLE, 2).filter((c) => land.has(c) && c !== ISLE && c !== inner(ISLE)));
  fails(() => g.do('a', 'declare', { to: 'b' }), /항구/);
  port(g, 'a', EAST);
  g.set('a', { pop: 1500, soldiers: 300 });
  g.do('a', 'declare', { to: 'b' });
  const war = g.do('a', 'me').wars[0];
  assert.ok(war.border.length && war.border.every((c) => land.coast(c)), '바닷가 칸만 목표로 고른다');
  assert.equal(g.do('b', 'me').wars[0].border.length, 0, '항구가 없는 쪽은 건너오지 못한다');
  g.do('a', 'warPlan', { war: war.id, attack: 300, defend: 0, budget: 150, wish: [ISLE] });
  g.nextDay(3);
  assert.equal(g.one('SELECT occupier FROM cells WHERE cell = ?', ISLE).occupier, 'a');
});

test('빌린 항구로는 선전포고할 수 없다', () => {
  const g = world({ a: HOME, b: EAST, c: ISLE });
  port(g, 'b', EAST);
  borrow(g, 'a', 'b');
  fails(() => g.do('a', 'declare', { to: 'c' }), /항구/);
});

test('두 나라가 전쟁하면 빌린 항구를 바로 못 쓴다', () => {
  const g = world({ a: beside(EAST), b: EAST });
  port(g, 'b', EAST);
  borrow(g, 'a', 'b');
  g.do('b', 'declare', { to: 'a' });
  assert.equal(g.do('a', 'me').ports.borrowed.length, 0);
  fails(() => g.do('a', 'buyLand', { cell: ISLE }), /항구/);
  fails(() => g.do('a', 'portAsk', { to: 'b', days: 7, fee: 0 }), /전쟁/);
});

// ---------- 이미 있는 게임 ----------

test('항구가 생기기 전에 저장한 땅도 그대로 이어진다', () => {
  const db = new DatabaseSync(':memory:');
  const sql = (q, ...a) => (/^\s*(select|pragma)/i.test(q) ? db.prepare(q).all(...a) : (db.prepare(q).run(...a), []));
  db.exec(`CREATE TABLE cells (cell TEXT PRIMARY KEY, owner TEXT NOT NULL, farms INTEGER NOT NULL DEFAULT 0, factories INTEGER NOT NULL DEFAULT 0, houses INTEGER NOT NULL DEFAULT 0, forts INTEGER NOT NULL DEFAULT 0,
    sale REAL, pledged INTEGER NOT NULL DEFAULT 0, occupier TEXT, war INTEGER NOT NULL DEFAULT 0, taken_at INTEGER NOT NULL DEFAULT 0)`);
  db.exec("INSERT INTO cells (cell, owner, farms, sale) VALUES ('0_0', 'a', 2, 70)");
  const store = { sql, exec: (s) => db.exec(s), atomic: (f) => f(), land };
  for (let i = 0; i < 2; i++) new Game(store, T0); // 서버가 다시 켜져도 괜찮아야 한다
  assert.deepEqual({ ...sql('SELECT owner, farms, sale, ports FROM cells')[0] }, { owner: 'a', farms: 2, sale: 70, ports: 0 });
});
