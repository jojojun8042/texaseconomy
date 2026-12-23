// 매일 새벽 5시 정산. 끝난 날의 돈과 지수를 계산하고, 전쟁, 대출, 순위, 땅값까지 차례로 처리한다.
import { dailyMoney, dailyUpkeep, facilityIncome, gdpOf, nextCpi, softBonus, tourismIncome } from '../../shared/economy.js';
import { CRISIS, INDEX_NAMES, INDICES, nextIndices, popChange, WARN } from '../../shared/indices.js';
import { gridDisk } from '../../shared/hex.js';
import { cellBonus, nationEffects } from '../../shared/landmarks.js';
import { BUILD_REACH, dailyPriceFactor, TRADE_REACH } from '../../shared/market.js';
import { addDays, DAY, dayKey, HOUR } from '../../shared/time.js';
import { RULES } from '../../shared/rules.js';
import { studyTD } from '../../shared/study.js';
import { capacity, COLUMN, freeCell, heldCells, priceOf } from './lands.js';
import { settleLoans } from './bank.js';
import { settleVassals } from './diplomacy.js';
import { settleWars, warZone } from './wars.js';
import { awardBadges } from './ranking.js';
import { settlePorts } from './ports.js';
import { DORMANT } from './nation.js';

const HALF_AFTER_WAR = 3 * DAY; // 전쟁으로 빼앗은 랜드마크는 이만큼 효과가 절반이다

// 나라가 받는 랜드마크 효과
export function effectsOf(g, uid, now, cells = heldCells(g, uid), zone = warZone(g)) {
  const taken = new Map(cells.map((c) => [c.cell, c.taken_at]));
  return nationEffects(taken.keys(), {
    scale: (l) => (taken.get(l.cell) && now < taken.get(l.cell) + HALF_AFTER_WAR ? 0.5 : 1),
    noTour: (l) => zone.has(l.cell),
  });
}

// 오늘 공부로 받은 돈. study_td 칸이 생기기 전에 들어온 공부는 비어 있어서 처음 숫자로 센다
export const studyPaid = (n) => n.study_td ?? studyTD(n.study_ms, RULES);

// 하루치 계산. 아무것도 저장하지 않아서, 화면에 보여 줄 "다음 정산 예상"에도 그대로 쓴다
function plan(g, n, now, zone, luck) {
  const cells = heldCells(g, n.uid);
  const ix = JSON.parse(n.ix);
  const { taxes, rate, budgets } = JSON.parse(n.policy);
  const eff = effectsOf(g, n.uid, now, cells, zone);
  const war = !!g.one("SELECT 1 AS x FROM wars WHERE state = 'on' AND (a = ? OR b = ?)", n.uid, n.uid);
  const people = { pop: n.pop, soldiers: n.soldiers };

  const income = dailyMoney({ ...people, indices: ix, taxes, taxBoost: eff.tax });
  const works = cells.filter((c) => c.farms + c.factories).map((c) => ({ ...c, ...cellBonus(c.cell) }));
  const rules = { ...g.rules, farmIncome: g.rules.farmIncome * g.boost.farm, factoryIncome: g.rules.factoryIncome * g.boost.factory }; // 이벤트
  let facility = facilityIncome(works, ix, rules);
  let riot = null;
  if (luck && ix.happy < CRISIS && works.length) {
    // 폭동: 시설 하나가 하루 멈춘다
    riot = works[Math.floor(luck() * works.length)];
    const stopped = riot.factories ? { ...riot, factories: 1, farms: 0 } : { ...riot, farms: 1, factories: 0 };
    facility -= facilityIncome([stopped], ix, rules);
  }
  const sum = (k) => cells.reduce((s, c) => s + c[k], 0);
  const upkeep = Object.entries(COLUMN).reduce((s, [kind, column]) => s + sum(column) * dailyUpkeep(kind, g.rules), 0);
  const army = n.soldiers * g.rules.soldierUpkeep;

  // 관광 수입은 관광 예산을 실제로 낸 만큼 늘어난다. 먼저 예산 없이 계산해서 낼 수 있는 비율을 정한다
  const tour = (budget) => tourismIncome({ base: eff.tour * g.boost.tour, budget, pop: n.pop, airport: eff.airport, safety: ix.safety });
  const wanted = Object.values(budgets).reduce((s, v) => s + v, 0);
  const have = Math.max(0, n.treasury + income.tax + facility + tour(0) - upkeep - army);
  const share = wanted > 0 ? Math.min(1, have / wanted) : 1;
  const paid = Object.fromEntries(Object.entries(budgets).map(([k, v]) => [k, v * share]));
  const tourism = tour(paid.tourism);

  const next = nextIndices({
    indices: ix, ...people, budgets: paid, taxes, rate, cpi: n.cpi, farms: sum('farms'), factories: sum('factories'),
    landmarks: eff.index, budgetBoost: eff.budget, studyHours: n.study_ms / HOUR, war, popGrowth: n.pop_growth,
  });
  const growth = popChange(ix, sum('houses'));
  const pop = Math.min(capacity(g, n.uid), n.pop * (1 + growth));
  const interest = Math.min(n.deposit, g.rules.depositCap) * g.rules.depositRate;
  const parts = { study: studyPaid(n), production: income.production, facility, tourism, invest: n.invest + interest };
  return {
    ...next, pop, growth: n.pop > 0 ? pop / n.pop - 1 : 0, interest, share, riot, parts,
    defense: softBonus(paid.defense, n.pop, 0.3), cpi: nextCpi(n.cpi, { rate, vat: taxes.vat }), gdp: gdpOf({ ...parts, cpi: n.cpi }),
    money: { tax: income.tax, income: income.income, corp: income.corp, vat: income.vat, facility, tourism, upkeep, army, budget: wanted * share },
    treasury: Math.max(0, n.treasury + income.tax + facility + tourism - upkeep - army - wanted * share),
  };
}

const r2 = (v) => Math.round(v * 100) / 100;
const roundAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)]));
const summary = (p) => ({
  pop: r2(p.pop), cpi: r2(p.cpi), treasury: r2(p.treasury), gdp: r2(p.gdp.real), nominal: r2(p.gdp.nominal), interest: r2(p.interest), share: r2(p.share), defense: r2(p.defense),
  money: roundAll(p.money), parts: roundAll(p.parts), indices: roundAll(p.indices), why: Object.fromEntries(INDICES.map((k) => [k, p.why[k].map(([name, v]) => [name, r2(v)])])),
});

// 지금 설정 그대로 다음 새벽 5시가 되면 어떻게 되는지
export const forecast = (g, n, now) => summary(plan(g, n, now, warZone(g), null));

const CRISES = {
  happy: '폭동이 일어났어요. 시설 하나가 하루 동안 멈춰요.', econ: '실업 사태예요. 인구가 하루 1%씩 더 줄어요.', food: '기근이 들었어요. 인구와 건강이 빠르게 떨어져요.',
  health: '전염병이 돌아요. 인구가 하루 2%씩 줄어요.', safety: '반란이 일어났어요.', edu: '연구가 중단됐어요. 새 건물을 지을 수 없어요.', env: '오염 사태예요. 농장 생산이 절반이 돼요.',
};

function warnings(g, n, before, after, now) {
  for (const k of INDICES) {
    if (after[k] < CRISIS && before[k] >= CRISIS) g.alert(n.uid, 'crisis', `${INDEX_NAMES[k]} 지수가 15 아래로 떨어졌어요. ${CRISES[k]}`, now);
    else if (after[k] < WARN && before[k] >= WARN) g.alert(n.uid, 'index', `${INDEX_NAMES[k]} 지수가 30 아래로 떨어졌어요. 예산을 늘려 주세요.`, now);
  }
}

function settleNation(g, n, T, day, zone) {
  const p = plan(g, n, T, zone, g.rand);
  const before = JSON.parse(n.ix);
  g.run('UPDATE nations SET pop = ?, pop_growth = ?, cpi = ?, ix = ?, defense = ?, deposit = deposit + ?, study_ms = 0, study_td = 0, invest = 0, soldiers = MIN(soldiers, ?), report = ? WHERE uid = ?',
    p.pop, p.growth, p.cpi, JSON.stringify(p.indices), p.defense, p.interest, Math.floor(p.pop), JSON.stringify({ day, ...summary(p) }), n.uid);
  g.pay(n.uid, p.treasury - n.treasury, '하루 정산', T);
  g.run('INSERT INTO gdp (uid, day, real, parts) VALUES (?, ?, ?, ?)', n.uid, day, p.gdp.real, JSON.stringify(roundAll({ ...p.parts, nominal: p.gdp.nominal, cpi: n.cpi })));
  if (p.riot) g.alert(n.uid, 'crisis', '폭동으로 시설 하나가 하루 동안 멈췄어요.', T, p.riot.cell);
  if (before.safety < CRISIS) {
    const lose = heldCells(g, n.uid).filter((c) => c.cell !== n.capital && !c.pledged);
    if (lose.length) {
      const c = lose[Math.floor(g.rand() * lose.length)];
      freeCell(g, c.cell);
      g.alert(n.uid, 'crisis', '반란으로 땅 한 칸이 빈 땅이 됐어요.', T, c.cell);
    }
  }
  warnings(g, n, before, p.indices, T);
  // 내일 30 아래로 내려갈 지수를 미리 알려준다
  const tomorrow = plan(g, g.nation(n.uid), T, zone, null).indices;
  const soon = INDICES.filter((k) => p.indices[k] >= WARN && tomorrow[k] < WARN);
  if (soon.length) g.alert(n.uid, 'index', `이대로면 내일 ${soon.map((k) => INDEX_NAMES[k]).join(', ')} 지수가 30 아래로 내려가요.`, T);
}

// 땅값: 어제 거래와 건물, 전쟁, 치안을 반영하고 조금씩 기본값으로 돌아간다
function settlePrices(g, T, day, zone) {
  const count = new Map();
  const add = (cell, k) => {
    if (!g.land.has(cell)) return;
    if (!count.has(cell)) count.set(cell, { trades: 0, builds: 0, war: false, unsafe: false });
    if (k) count.get(cell)[k]++;
  };
  for (const e of g.all('SELECT cell, kind FROM events WHERE day <= ?', day)) {
    for (const c of gridDisk(e.cell, e.kind === 'trade' ? TRADE_REACH : BUILD_REACH)) add(c, e.kind === 'trade' ? 'trades' : 'builds');
  }
  g.run('DELETE FROM events WHERE day <= ?', day);
  for (const c of zone) add(c);
  for (const c of zone) if (count.has(c)) count.get(c).war = true;
  for (const n of g.all('SELECT uid, ix FROM nations WHERE capital IS NOT NULL')) {
    if (JSON.parse(n.ix).safety >= WARN) continue;
    for (const c of g.all('SELECT cell FROM cells WHERE owner = ?', n.uid)) { add(c.cell); count.get(c.cell).unsafe = true; }
  }
  const factor = new Map(g.all('SELECT cell, f FROM prices').map((r) => [r.cell, r.f]));
  for (const c of factor.keys()) add(c);
  const today = addDays(day, 1);
  for (const [cell, why] of count) {
    const was = factor.get(cell) ?? 1;
    if (!factor.has(cell)) g.run('INSERT OR REPLACE INTO price_log (cell, day, price) VALUES (?, ?, ?)', cell, day, priceOf(g, cell));
    const f = dailyPriceFactor(was, why);
    if (Math.abs(f - 1) < 0.0005) g.run('DELETE FROM prices WHERE cell = ?', cell);
    else g.run('INSERT INTO prices (cell, f) VALUES (?, ?) ON CONFLICT(cell) DO UPDATE SET f = excluded.f', cell, f);
    g.run('INSERT OR REPLACE INTO price_log (cell, day, price) VALUES (?, ?, ?)', cell, today, priceOf(g, cell));
  }
  g.run('DELETE FROM price_log WHERE day < ?', addDays(today, -7));
}

// 30일 넘게 안 들어온 나라는 수도와 대출 담보로 잡힌 칸만 남긴다
function settleDormant(g, T) {
  for (const n of g.all('SELECT uid, capital FROM nations WHERE capital IS NOT NULL AND last_seen < ?', T - DORMANT)) {
    const rest = g.all('SELECT cell FROM cells WHERE owner = ? AND cell != ? AND occupier IS NULL AND pledged = 0', n.uid, n.capital);
    for (const c of rest) freeCell(g, c.cell);
    if (rest.length) g.alert(n.uid, 'rest', '30일 넘게 쉬어서 수도를 뺀 땅이 모두 빈 땅이 됐어요.', T);
  }
}

// T: 방금 지난 새벽 5시. 그 직전에 끝난 하루를 정산한다
export function settleDay(g, T) {
  const day = dayKey(T - 1);
  const zone = warZone(g);
  for (const n of g.all('SELECT * FROM nations WHERE capital IS NOT NULL ORDER BY joined_at, uid')) settleNation(g, n, T, day, zone);
  settleWars(g, T, day);
  settleLoans(g, T);
  settleVassals(g, T, day);
  settlePorts(g, T);
  settlePrices(g, T, day, zone);
  settleDormant(g, T);
  awardBadges(g, T, day);
  g.run('DELETE FROM alerts WHERE at < ?', T - 60 * DAY);
  g.run('DELETE FROM ledger WHERE at < ?', T - 60 * DAY);
  g.bump(); // 쉬는 나라 표시와 땅값이 바뀐다
}

