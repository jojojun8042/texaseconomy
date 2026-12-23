// 관리자 화면에서 바꿀 수 있는 규칙 숫자. 서버와 화면이 같이 쓴다.
// 숫자마다 범위(min, max)와 눈금(step)이 있고, bad는 어느 쪽으로 바꾸면 불리한지다 (up: 늘면, down: 줄면, any: 어느 쪽이든).
// %인 숫자는 0.01처럼 비율로 두고, 범위와 눈금만 %로 적는다

const COST = (key, name, value) => [`${key}Cost`, `${name} 짓는 값`, 'TD', value, value / 2, value * 1.5, 10, 'any'];

const GROUPS = {
  공부: [
    ['studyPay', '1시간 공부하면 받는 돈', 'TD', 100, 50, 200, 1, 'down'],
    ['studyHours', '하루에 인정하는 공부', '시간', 12, 6, 14, 1, 'down'],
  ],
  건물: [
    COST('farm', '농장', 200), COST('factory', '공장', 500), COST('house', '주택', 300), COST('fort', '요새', 400), COST('port', '항구', 400),
    ['farmIncome', '농장의 하루 수입', 'TD', 10, 5, 20, 1, 'down'],
    ['factoryIncome', '공장의 하루 수입', 'TD', 30, 15, 60, 1, 'down'],
    ['upkeep', '짓는 값 대비 하루 유지비', '%', 0.01, 0, 3, 0.1, 'up'],
  ],
  은행: [
    ['depositRate', '예금의 하루 이자', '%', 0.005, 0, 0.7, 0.1, 'down'],
    ['depositCap', '이자를 받는 예금 한도', 'TD', 10000, 1000, 50000, 1000, 'down'],
    ['rateA', 'A등급 대출의 하루 이자', '%', 0.008, 0.7, 4, 0.1, 'up'],
    ['rateB', 'B등급 대출의 하루 이자', '%', 0.01, 0.7, 4, 0.1, 'up'],
    ['rateC', 'C등급 대출의 하루 이자', '%', 0.015, 0.7, 4, 0.1, 'up'],
    ['timesA', '7일 GDP 대비 A등급 대출 한도', '배', 3, 0.5, 5, 0.5, 'down'],
    ['timesB', '7일 GDP 대비 B등급 대출 한도', '배', 2, 0.5, 5, 0.5, 'down'],
    ['timesC', '7일 GDP 대비 C등급 대출 한도', '배', 1, 0.5, 5, 0.5, 'down'],
  ],
  땅: [
    ['sellBack', '땅을 되팔 때 받는 비율', '%', 0.7, 50, 80, 5, 'down'],
    ['demolishBack', '건물을 허물 때 받는 비율', '%', 0.3, 0, 30, 5, 'down'],
  ],
  전쟁: [
    ['declareMoney', '선전포고할 때 있어야 하는 국고', 'TD', 500, 100, 2000, 50, 'any'],
    ['soldierUpkeep', '군인 1명의 하루 유지비', 'TD', 0.1, 0.05, 0.5, 0.05, 'up'],
    ['supplyCost', '군인 1명의 하루 보급비', 'TD', 0.5, 0.1, 2, 0.1, 'up'],
  ],
  주식: [
    ['fee', '주식 수수료', '%', 0.003, 0, 1, 0.1, 'up'],
    ['maxShare', '국고 총액 대비 한 종목에 넣을 수 있는 돈', '%', 0.3, 10, 50, 5, 'down'],
    ['ordersPerDay', '하루에 넣을 수 있는 주문', '번', 20, 5, 50, 1, 'down'],
  ],
  '시작과 클랜': [
    ['startMoney', '시작 예산', 'TD', 1000, 500, 3000, 100, 'down'],
    ['protectDays', '새 나라 보호 기간', '일', 7, 3, 14, 1, 'any'],
    ['clanSize', '클랜에 들어올 수 있는 인원', '명', 8, 4, 20, 1, 'down'],
    ['clanGrant', '클랜 금고에서 한 번에 지원할 수 있는 돈', 'TD', 500, 100, 2000, 100, 'down'],
  ],
};

export const RULE_LIST = Object.entries(GROUPS).flatMap(([group, rows]) => rows.map(([key, name, unit, value, min, max, step, bad]) => ({ key, group, name, unit, value, min, max, step, bad })));
const BY_KEY = new Map(RULE_LIST.map((r) => [r.key, r]));
export const ruleOf = (key) => BY_KEY.get(key);

// 처음에 정한 숫자
export const RULES = Object.freeze(Object.fromEntries(RULE_LIST.map((r) => [r.key, r.value])));

// 화면에 적는 수(%면 100을 곱한 수)와 계산에 쓰는 수를 서로 바꾼다. 소수 계산의 작은 오차는 여기서 없앤다
const tidy = (v) => Number(v.toFixed(6));
export const shown = (key, v) => tidy(ruleOf(key).unit === '%' ? v * 100 : v);
export const stored = (key, v) => tidy(ruleOf(key).unit === '%' ? v / 100 : v);

// 범위와 눈금에 맞으면 다듬은 숫자를, 아니면 null을 돌려준다
export function cleanRule(key, v) {
  const r = ruleOf(key);
  if (!r || typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = shown(key, v);
  const steps = n / r.step;
  return n >= r.min && n <= r.max && Math.abs(steps - Math.round(steps)) < 1e-6 ? stored(key, n) : null;
}

// changes: [{ id, from(이때부터), set: { 이름: 숫자 } }]. at에 쓰는 숫자를 모두 돌려준다
export const rulesAt = (changes, at) => Object.assign({ ...RULES }, ...changes.filter((c) => c.from <= at).sort((a, b) => a.from - b.from || a.id - b.id).map((c) => c.set));

// 처음 숫자와 다른 것만
export const changedRules = (rules) => Object.fromEntries(Object.entries(rules).filter(([k, v]) => v !== RULES[k]));

export const isBad = (key, was, to) => { const { bad } = ruleOf(key); return bad === 'any' ? to !== was : bad === 'up' ? to > was : to < was; };

export function ruleText(key, v) {
  const { unit } = ruleOf(key);
  return `${shown(key, v).toLocaleString('en-US', { maximumFractionDigits: 2 })}${unit === 'TD' ? ' TD' : unit}`;
}
