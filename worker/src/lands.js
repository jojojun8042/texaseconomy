// 땅: 값, 사고팔기, 건물, 주인 바꾸기
import { josa } from '../../shared/josa.js';
import { fail, money } from './game.js';
import { buildCost, BUILDINGS, CAPITAL_PEOPLE, CELL_PEOPLE } from '../../shared/economy.js';
import { CRISIS } from '../../shared/indices.js';
import { gridDisk } from '../../shared/hex.js';
import { cellBonus } from '../../shared/landmarks.js';
import { connected, landPrice, MAX_BUILDINGS, SALE_MAX, SALE_MIN } from '../../shared/market.js';
import { dayKey } from '../../shared/time.js';
import { hasTreaty } from './diplomacy.js';
import { lending, seawayOf } from './ports.js';

export const COLUMN = { farm: 'farms', factory: 'factories', house: 'houses', fort: 'forts', port: 'ports' };
export const cellRow = (g, cell) => g.one('SELECT * FROM cells WHERE cell = ?', String(cell || ''));

// 오늘 땅값
export function priceOf(g, cell) {
  const p = g.one('SELECT f FROM prices WHERE cell = ?', cell);
  const b = cellBonus(cell);
  return landPrice({ base: g.land.basePrice(cell), factor: p ? p.f : 1, bonus: b.price, mark: !!b.mark });
}

export function ownCell(g, uid, cell) {
  const c = cellRow(g, cell);
  if (!c || c.owner !== uid) fail('내 땅이 아니에요.');
  if (c.occupier) fail('전쟁에서 점령당한 칸이에요. 전쟁이 끝난 뒤에 할 수 있어요.');
  return c;
}

// 내가 다스리는 칸 (점령당한 칸은 빼고)
export const heldCells = (g, uid) => g.all('SELECT * FROM cells WHERE owner = ? AND occupier IS NULL', uid);

export function capacity(g, uid) {
  const r = g.one('SELECT COUNT(*) AS n, COALESCE(SUM(houses), 0) AS houses FROM cells WHERE owner = ? AND occupier IS NULL', uid);
  return r.n ? r.n * CELL_PEOPLE + (CAPITAL_PEOPLE - CELL_PEOPLE) + r.houses * BUILDINGS.house.people : 0;
}

// 땅이 줄어서 다 살 수 없게 된 만큼 인구가 준다
export function fitPeople(g, uid) {
  const n = g.nation(uid);
  const pop = Math.min(n.pop, capacity(g, uid));
  g.run('UPDATE nations SET pop = ?, soldiers = ? WHERE uid = ?', pop, Math.min(n.soldiers, Math.floor(pop)), uid);
}

const event = (g, cell, kind, now) => g.run('INSERT INTO events (day, cell, kind) VALUES (?, ?, ?)', dayKey(now), cell, kind);

// 칸을 빈 땅으로 만든다
export function freeCell(g, cell) {
  g.run('DELETE FROM cells WHERE cell = ?', cell);
  g.bump();
}

// 칸의 주인을 바꾼다. 건물은 따라간다
export function transfer(g, cell, to, { takenAt = 0 } = {}) {
  g.run('UPDATE cells SET owner = ?, sale = NULL, pledged = 0, occupier = NULL, war = 0, taken_at = ? WHERE cell = ?', to, takenAt, cell);
  g.bump();
}

const touching = (g, uid, cell) => gridDisk(cell, 1).some((c) => c !== cell && g.one('SELECT 1 AS x FROM cells WHERE cell = ? AND owner = ? AND occupier IS NULL', c, uid));

// 붙어 있거나 항구로 건너갈 수 있는 칸
const reachable = (g, uid, cell, now) => touching(g, uid, cell) || seawayOf(g, uid, now)(cell);

export const LENDING = '항구를 빌려주는 동안에는 이 칸을 팔거나 항구를 허물 수 없어요.';

function mustSellable(g, n, c, now) {
  if (c.cell === n.capital) fail('수도 칸은 팔 수 없어요.');
  if (c.pledged) fail('대출 담보로 잡힌 칸은 팔 수 없어요.');
  if (c.ports && lending(g, n.uid, now)) fail(LENDING);
  const mine = g.all('SELECT cell FROM cells WHERE owner = ?', n.uid).map((x) => x.cell);
  if (!connected(n.capital, mine, c.cell)) fail('이 칸을 팔면 수도와 끊기는 땅이 생겨서 팔 수 없어요.');
}

function buyLand(g, uid, { cell }, now) {
  g.started(uid);
  cell = String(cell || '');
  if (!g.land.has(cell)) fail('지도 안의 육지 칸만 살 수 있어요.');
  if (cellRow(g, cell)) fail('이미 주인이 있는 칸이에요.');
  if (!reachable(g, uid, cell, now)) fail('내 칸과 붙은 빈 칸이나, 항구에서 배로 갈 수 있는 바닷가 칸만 살 수 있어요.');
  g.spend(uid, priceOf(g, cell), '빈 땅 사기', now);
  g.run('INSERT INTO cells (cell, owner) VALUES (?, ?)', cell, uid);
  event(g, cell, 'trade', now);
  g.bump();
}

// 다른 나라에 팔려고 내놓는다. price가 0이면 거둬들인다
function sell(g, uid, { cell, price }, now) {
  const n = g.started(uid);
  const c = ownCell(g, uid, cell);
  if (price === 0) g.run('UPDATE cells SET sale = NULL WHERE cell = ?', c.cell);
  else {
    mustSellable(g, n, c, now);
    price = money(price, '판매 가격');
    const today = priceOf(g, c.cell);
    if (price < today * SALE_MIN || price > today * SALE_MAX) fail(`판매 가격은 오늘 땅값의 50~300%인 ${Math.ceil(today * SALE_MIN)}~${Math.floor(today * SALE_MAX)} TD 사이로 정해 주세요.`);
    g.run('UPDATE cells SET sale = ? WHERE cell = ?', price, c.cell);
  }
  g.bump();
}

function buyFrom(g, uid, { cell, price }, now) {
  g.started(uid);
  const c = cellRow(g, cell);
  if (!c || !c.sale || c.occupier) fail('팔려고 내놓은 칸이 아니에요.');
  if (c.owner === uid) fail('이미 내 땅이에요.');
  if (price !== c.sale) fail('그 사이에 가격이 바뀌었어요. 다시 확인해 주세요.');
  const trade = hasTreaty(g, 'trade', uid, c.owner, now);
  if (!trade && !reachable(g, uid, c.cell, now)) fail('내 칸과 붙어 있거나 항구에서 배로 갈 수 있는 칸만 살 수 있어요. 무역 협정을 맺으면 떨어져 있어도 살 수 있어요.');
  const seller = g.nation(c.owner);
  mustSellable(g, seller, c, now); // 내놓은 뒤에 땅이 바뀌었을 수 있다
  const tariff = trade ? 0 : Math.round(c.sale * JSON.parse(seller.policy).taxes.tariff) / 100;
  g.spend(uid, c.sale + tariff, `${seller.nick}에서 땅 사기`, now);
  g.pay(seller.uid, c.sale, `${g.nick(uid)}에 땅 팔기`, now);
  if (tariff) g.pay(seller.uid, tariff * (1 + g.effects(seller.uid, now).tariff), '관세', now);
  transfer(g, c.cell, uid);
  event(g, c.cell, 'trade', now);
  fitPeople(g, seller.uid);
  g.alert(seller.uid, 'trade', `${josa(g.nick(uid), '이', '가')} 내놓은 땅을 ${c.sale} TD에 샀어요.`, now, c.cell);
}

function sellBack(g, uid, { cell }, now) {
  const n = g.started(uid);
  const c = ownCell(g, uid, cell);
  mustSellable(g, n, c, now);
  g.pay(uid, priceOf(g, c.cell) * g.rules.sellBack, '땅 되팔기', now);
  freeCell(g, c.cell);
  event(g, c.cell, 'trade', now);
  fitPeople(g, uid);
}

// 이 칸에 이 건물을 지을 수 있는지
export function checkBuild(g, c, kind) {
  if (!Object.hasOwn(COLUMN, kind)) fail('지을 수 없는 건물이에요.');
  if (kind !== 'port' && cellBonus(c.cell).mark) fail('랜드마크 칸에는 항구만 지을 수 있어요.');
  if (kind === 'port' && !g.land.coast(c.cell)) fail('항구는 바다와 닿은 칸에만 지을 수 있어요.');
  if (c.farms + c.factories + c.houses + c.forts + c.ports >= MAX_BUILDINGS) fail('한 칸에는 건물을 3개까지 지을 수 있어요.');
  if ((kind === 'fort' || kind === 'port') && c[COLUMN[kind]]) fail(`${josa(BUILDINGS[kind].name, '은', '는')} 한 칸에 1개만 지을 수 있어요.`);
}

function build(g, uid, { cell, kind }, now) {
  const n = g.started(uid);
  const c = ownCell(g, uid, cell);
  checkBuild(g, c, kind);
  if (JSON.parse(n.ix).edu < CRISIS) fail('교육 지수가 15보다 낮아서 새 건물을 지을 수 없어요.');
  g.spend(uid, buildCost(kind, g.rules), `${BUILDINGS[kind].name} 짓기`, now);
  g.run(`UPDATE cells SET ${COLUMN[kind]} = ${COLUMN[kind]} + 1 WHERE cell = ?`, c.cell);
  event(g, c.cell, 'build', now);
  g.bump();
}

function demolish(g, uid, { cell, kind }, now) {
  g.started(uid);
  const c = ownCell(g, uid, cell);
  if (!Object.hasOwn(COLUMN, kind) || !c[COLUMN[kind]]) fail('이 칸에 없는 건물이에요.');
  if (kind === 'port' && lending(g, uid, now)) fail(LENDING);
  g.run(`UPDATE cells SET ${COLUMN[kind]} = ${COLUMN[kind]} - 1 WHERE cell = ?`, c.cell);
  g.pay(uid, buildCost(kind, g.rules) * g.rules.demolishBack, `${BUILDINGS[kind].name} 철거`, now);
  fitPeople(g, uid);
  g.bump();
}

// 칸 하나의 자세한 정보
function cell(g, uid, { cell: id }) {
  if (!g.land.has(String(id))) fail('육지 칸이 아니에요.');
  const c = cellRow(g, id);
  const base = landPrice({ base: g.land.basePrice(id), factor: 1, bonus: cellBonus(id).price, mark: !!cellBonus(id).mark });
  return {
    cell: id, price: priceOf(g, id), basePrice: base,
    history: g.all('SELECT day, price FROM price_log WHERE cell = ? ORDER BY day', id),
    row: c && { owner: c.owner, farms: c.farms, factories: c.factories, houses: c.houses, forts: c.forts, ports: c.ports, sale: c.sale, occupier: c.occupier, pledged: !!c.pledged },
  };
}

// 지도 전체. cells: [칸, 주인, 농장, 공장, 주택, 요새, 판매 가격, 점령한 나라, 항구]
function world(g, uid, { v }, now) {
  const version = Number(g.meta('version') || 0);
  if (v !== undefined && Number(v) === version) return { same: true, version, now };
  const owners = {};
  for (const n of g.all('SELECT n.uid, n.nick, n.hue, n.capital, n.protected_until, n.last_seen, m.clan, c.name FROM nations n LEFT JOIN clan_members m ON m.uid = n.uid LEFT JOIN clans c ON c.id = m.clan WHERE n.capital IS NOT NULL')) {
    owners[n.uid] = { nick: n.nick, hue: n.hue, capital: n.capital, protectedUntil: n.protected_until, resting: now - n.last_seen > 7 * 86400000, clan: n.clan ? { id: n.clan, name: n.name } : null };
  }
  const cells = g.all('SELECT * FROM cells').map((c) => [c.cell, c.owner, c.farms, c.factories, c.houses, c.forts, c.sale, c.occupier, c.ports]);
  return { version, now, cells, owners };
}

export const ops = { buyLand, sell, buyFrom, sellBack, build, demolish, cell, world };
