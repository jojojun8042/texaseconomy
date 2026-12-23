// 나라 돈(기획서 3장): 세금, 시설, 관광, 물가, GDP.
import { CRISIS, GOOD, WARN } from './indices.js';

export const BUILDINGS = {
  farm: { name: '농장', cost: 200, income: 10 },
  factory: { name: '공장', cost: 500, income: 30 },
  house: { name: '주택', cost: 300, people: 250 },
  fort: { name: '요새', cost: 400 },
  port: { name: '항구', cost: 400 },
};
export const UPKEEP = 0.01; // 매일 짓는 값의 1%
export const dailyUpkeep = (kind) => BUILDINGS[kind].cost * UPKEEP; // 건물 하나의 하루 유지비
export const DEPOSIT_RATE = 0.005;
export const DEPOSIT_CAP = 10000; // 이자를 받는 예금의 한도
export const START_MONEY = 1000;
export const START_POP = 500;
export const CELL_PEOPLE = 500;
export const CAPITAL_PEOPLE = 1000;

export const TAXES = {
  income: { name: '소득세', max: 50 }, corp: { name: '법인세', max: 40 }, vat: { name: '부가세', max: 20 }, tariff: { name: '관세', max: 30 },
};
export const BUDGETS = {
  welfare: '복지', farm: '농업', health: '보건', safety: '치안', edu: '교육', env: '환경', industry: '산업', defense: '국방', tourism: '관광',
};
export const MAX_RATE = 10;
export const WORK = 0.5; // 국민 한 명이 하루에 만드는 생산
export const PRINT_SHARE = 0.05; // 한 번에 찍을 수 있는 돈: 국고의 5%
export const PRINT_DAYS = 7; // 화폐 발행은 7일에 한 번

// 처음 시작하는 나라의 설정. 지수 7개를 대략 지키는 예산이다
export const DEFAULT_POLICY = {
  taxes: { income: 20, corp: 15, vat: 10, tariff: 5 },
  rate: 3,
  budgets: { welfare: 5, farm: 10, health: 3, safety: 3, edu: 2, env: 2, industry: 3, defense: 0, tourism: 0 },
};

// 화면이 보낸 설정을 확인한다. 하나라도 범위를 벗어나면 null
export function cleanPolicy(p) {
  if (!p || !p.taxes || !p.budgets) return null;
  const ok = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
  const out = { taxes: {}, rate: p.rate, budgets: {} };
  if (!ok(p.rate, MAX_RATE)) return null;
  for (const k of Object.keys(TAXES)) {
    if (!ok(p.taxes[k], TAXES[k].max)) return null;
    out.taxes[k] = p.taxes[k];
  }
  for (const k of Object.keys(BUDGETS)) {
    if (!ok(p.budgets[k], 1e7)) return null;
    out.budgets[k] = p.budgets[k];
  }
  return out;
}

// 국민 생산과 하루 세금
export function dailyMoney({ pop, soldiers, indices, taxes, taxBoost }) {
  const production = (pop - soldiers) * WORK * (indices.econ / 50);
  const home = production * 0.6; // 가계 소득
  const firm = production * 0.4; // 기업 이익
  let mult = 1 + taxBoost;
  if (indices.happy >= GOOD) mult *= 1.05;
  if (indices.happy < WARN) mult *= 0.8; // 시위
  if (indices.safety < WARN) mult *= 0.9; // 새어 나가는 세금
  const income = home * (taxes.income / 100) * mult;
  const corp = firm * (taxes.corp / 100) * mult;
  const vat = home * (1 - taxes.income / 100) * 0.8 * (taxes.vat / 100) * mult;
  return { production, income, corp, vat, tax: income + corp + vat };
}

// 농장과 공장이 버는 돈. cells: { farms, factories, prod(시설 배율), factory(공장 배율) }
export function facilityIncome(cells, ix) {
  let mult = 1;
  if (ix.health >= GOOD) mult *= 1.05;
  if (ix.health < WARN) mult *= 0.8;
  if (ix.edu >= GOOD) mult *= 1.1;
  if (ix.edu < WARN) mult *= 0.9;
  const farm = BUILDINGS.farm.income * (ix.env < CRISIS ? 0.5 : 1);
  return cells.reduce((sum, c) => sum + farm * c.farms * (1 + c.prod) + BUILDINGS.factory.income * c.factories * (1 + c.prod + c.factory), 0) * mult;
}

// 국방(최대 30%), 관광(최대 50%) 예산이 주는 보너스
export function softBonus(budget, pop, max) {
  if (!(pop > 0) || !(budget > 0)) return 0;
  return max * (1 - Math.exp(-budget / (pop * 0.05)));
}

export function tourismIncome({ base, budget, pop, airport, safety }) {
  const calm = safety >= GOOD ? 1.2 : safety < WARN ? 0.5 : 1;
  return base * (1 + softBonus(budget, pop, 0.5)) * (1 + airport) * calm;
}

export function nextCpi(cpi, { rate, vat }) {
  const next = cpi - (cpi - 100) * 0.1 + (3 - rate) * 0.3 + Math.max(0, Math.floor((vat - 10) / 5));
  return Math.min(200, Math.max(90, next));
}

// 국고의 5%까지 돈을 새로 찍는다. 찍을 수 없는 양이면 null
export function printMoney(treasury, cpi, amount) {
  if (!(amount > 0) || amount > treasury * PRINT_SHARE + 1e-9) return null;
  return { amount, cpi: Math.min(200, cpi + (amount / treasury) * 100) };
}

export function gdpOf({ study, production, facility, tourism, invest, cpi }) {
  const nominal = Math.max(0, study + production + facility + tourism + 0.5 * invest);
  return { nominal, real: nominal / (cpi / 100) };
}
