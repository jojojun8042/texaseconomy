// 튜토리얼에서만 쓰는 연습 나라. 진짜 서버 대신 이 파일이 답해서 실제 나라에는 아무것도 남지 않는다.
// 계산은 서버와 같은 shared의 규칙을 쓴다. 숫자는 관리자가 바꿔도 처음 그대로라서 연습이 막히지 않는다. 전쟁, 랜드마크, 군대처럼 연습에 안 나오는 것은 뺐다
import { CAPITAL_PEOPLE, CELL_PEOPLE, cleanPolicy, dailyMoney, dailyUpkeep, DEFAULT_POLICY, facilityIncome, gdpOf, nextCpi, START_POP } from '../../shared/economy.js';
import { INDICES, nextIndices, popChange, START_INDICES } from '../../shared/indices.js';
import { landPrice } from '../../shared/market.js';
import { RULES } from '../../shared/rules.js';
import { studyTD } from '../../shared/study.js';
import { DAY, dayKey, dayStart, HOUR } from '../../shared/time.js';

// 연습에 쓰는 두 칸. 랜드마크 효과가 닿지 않고 둘레가 모두 육지인 곳이다
export const HOME = '31_192';
export const SIDE = '30_192';
const ID = 'practice';

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const roundAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));
const sum = (list) => list.reduce((a, b) => a + b, 0);

// 하루치 계산. 서버의 settle.js와 같은 순서다
function plan(s) {
  const { taxes, rate, budgets } = s.policy;
  const people = { pop: s.pop, soldiers: 0 };
  const farms = sum(s.cells.map((c) => c.farms));
  const { production, tax, income, corp, vat } = dailyMoney({ ...people, indices: s.indices, taxes, taxBoost: 0 });
  const facility = facilityIncome(s.cells.map((c) => ({ ...c, prod: 0, factory: 0 })), s.indices, RULES);
  const upkeep = farms * dailyUpkeep('farm', RULES);
  const budget = sum(Object.values(budgets));
  const next = nextIndices({ indices: s.indices, ...people, budgets, taxes, rate, cpi: s.cpi, farms, factories: 0, landmarks: {}, budgetBoost: 0, studyHours: s.studyMs / HOUR, war: false, popGrowth: s.popGrowth });
  const parts = { study: studyTD(s.studyMs, RULES), production, facility, tourism: 0, invest: 0 };
  return {
    ...next, parts, gdp: gdpOf({ ...parts, cpi: s.cpi }), cpi: nextCpi(s.cpi, { rate, vat: taxes.vat }), pop: Math.min(capacity(s), s.pop * (1 + popChange(s.indices))),
    money: { tax, income, corp, vat, facility, tourism: 0, upkeep, army: 0, budget }, treasury: s.treasury + tax + facility - upkeep - budget,
  };
}
const capacity = (s) => (s.cells.length ? s.cells.length * CELL_PEOPLE + CAPITAL_PEOPLE - CELL_PEOPLE : 0);

function forecast(s) {
  const p = plan(s);
  return { treasury: round(p.treasury), cpi: round(p.cpi), share: 1, money: roundAll(p.money), indices: roundAll(p.indices), why: Object.fromEntries(INDICES.map((k) => [k, p.why[k].map(([name, v]) => [name, round(v)])])) };
}

// api.js의 api와 똑같이 쓰는 함수를 돌려준다. clock은 지금 시각(ms)을 알려 주는 함수
export function practiceServer(land, clock = Date.now) {
  const s = { capital: null, pop: 0, popGrowth: 0, treasury: RULES.startMoney, cpi: 100, indices: START_INDICES, policy: DEFAULT_POLICY, studyMs: 0, cells: [], gdp: [], skipped: 0, version: 1 };
  const now = () => clock() + s.skipped;
  const priceOf = (cell) => landPrice({ base: land.basePrice(cell), factor: 1, bonus: 0, mark: false });
  const addCell = (cell) => { s.cells = [...s.cells, { cell, farms: 0, factories: 0, houses: 0, forts: 0, ports: 0, sale: null, pledged: 0, occupier: null }].sort((a, b) => (a.cell < b.cell ? -1 : 1)); };

  const me = () => ({
    now: now(),
    nation: {
      id: ID, nick: '연습 나라', hue: 200, capital: s.capital, restart: false, pop: round(s.pop, 1), capacity: capacity(s), soldiers: 0, treasury: round(s.treasury), deposit: 0, cpi: round(s.cpi, 1),
      indices: Object.fromEntries(INDICES.map((k) => [k, round(s.indices[k], 1)])), policy: s.policy, printed: false, weekGdp: round(sum(s.gdp.map((d) => d.real))), studyMs: s.studyMs, lastSync: now(), seenAlert: 0,
      forecast: s.capital ? forecast(s) : null,
    },
    cells: s.cells, gdp: s.gdp, alerts: [], ledger: [], badges: [], loans: { offers: [] }, treaties: { offers: [], list: [] }, ports: { offers: [], borrowed: [] }, wars: [], clan: { mine: null }, attend: { from: null, day: dayKey(now()), today: false, todayMs: 0, streak: 0, days: [] }, invite: { code: null, waiting: false, friends: [] }, event: null,
  });

  const READS = {
    me,
    world: () => ({
      version: s.version, now: now(), cells: s.cells.map((c) => [c.cell, ID, c.farms, c.factories, c.houses, c.forts, c.sale, c.occupier, c.ports]),
      owners: s.capital ? { [ID]: { nick: '연습 나라', hue: 200, capital: s.capital, protectedUntil: now() + 7 * DAY, resting: false, clan: null } } : {},
    }),
    cell: ({ cell }) => {
      const c = s.cells.find((x) => x.cell === cell);
      return { cell, price: priceOf(cell), basePrice: priceOf(cell), history: [], row: c ? { ...c, owner: ID } : null };
    },
    preview: ({ policy }) => ({ forecast: forecast({ ...s, policy: cleanPolicy(policy) }) }),
  };
  const ACTS = {
    capital: ({ cell }) => { s.capital = cell; s.pop = START_POP; addCell(cell); },
    sync: () => {
      s.studyMs += HOUR;
      s.treasury += studyTD(HOUR, RULES);
      return { synced: { td: studyTD(HOUR, RULES), ms: HOUR, missedMs: 0 } };
    },
    buyLand: ({ cell }) => { s.treasury -= priceOf(cell); addCell(cell); },
    build: ({ cell }) => { s.treasury -= RULES.farmCost; s.cells = s.cells.map((c) => (c.cell === cell ? { ...c, farms: c.farms + 1 } : c)); },
    policy: ({ policy }) => { s.policy = cleanPolicy(policy); },
    // 다음 새벽 5시로 가서 정산한다
    nextDay: () => {
      const p = plan(s);
      const day = dayKey(now());
      s.skipped += dayStart(now()) + DAY - now();
      s.gdp = [...s.gdp, { day, real: round(p.gdp.real), ...roundAll({ ...p.parts, nominal: p.gdp.nominal, cpi: s.cpi }) }];
      Object.assign(s, { popGrowth: p.pop / s.pop - 1, pop: p.pop, treasury: p.treasury, cpi: p.cpi, indices: p.indices, studyMs: 0 });
    },
  };

  return async (op, body = {}) => {
    if (READS[op]) return READS[op](body);
    if (!ACTS[op]) throw new Error('튜토리얼에서는 쓸 수 없는 기능이에요.');
    const extra = ACTS[op](body);
    s.version += 1;
    return { ...me(), ...extra };
  };
}
