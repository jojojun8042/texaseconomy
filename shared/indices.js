// 인구 지수 7가지(기획서 2장). 매일 새벽 5시 정산 때 한 번씩 움직인다.

export const INDICES = ['happy', 'econ', 'food', 'health', 'safety', 'edu', 'env'];
export const INDEX_NAMES = { happy: '행복', econ: '경제', food: '식량', health: '건강', safety: '치안', edu: '교육', env: '환경' };
export const START_INDICES = { happy: 60, econ: 50, food: 70, health: 60, safety: 60, edu: 50, env: 70 };

export const GOOD = 70;
export const WARN = 30;
export const CRISIS = 15;
const FLOOR = 10; // 오래 쉬어도 이 아래로는 안 떨어진다
const MAX_RISE = 10; // 지수 하나가 하루에 오를 수 있는 양
const MAX_LANDMARK_RISE = 6;
const WAR_DROP = 2;

// 지수를 올리는 예산: [예산 이름, 화면에 보일 말]
const BUDGET_OF = {
  happy: ['welfare', '복지 예산'], econ: ['industry', '산업 예산'], food: ['farm', '농업 예산'], health: ['health', '보건 예산'],
  safety: ['safety', '치안 예산'], edu: ['edu', '교육 예산'], env: ['env', '환경 예산'],
};

// 예산을 쓴 만큼 오르는 양. 많이 쓸수록 효과가 줄어든다
export function budgetEffect(budget, pop) {
  if (!(pop > 0) || !(budget > 0)) return 0;
  return 8 * (1 - Math.exp(-budget / (pop * 0.02)));
}

const over = (rate, line) => Math.max(0, Math.floor((rate - line) / 5)); // 기준을 넘는 5%p마다 1

// 하루가 지난 뒤의 지수. why에는 지수마다 [이유, 변화량] 목록이 담긴다
export function nextIndices(s) {
  const ix = s.indices;
  const { income, corp, vat } = s.taxes;
  const war = s.war ? [['전쟁', -WAR_DROP]] : [];
  const factors = {
    happy: [
      ['하루 감소', -3],
      ['낮은 소득세', income < 10 ? 1 : 0], ['높은 소득세', -over(income, 20)],
      ['낮은 부가세', vat <= 5 ? 1 : 0], ['높은 부가세', -over(vat, 10)],
      ['높은 물가', -Math.max(0, Math.ceil((s.cpi - 110) / 10))],
      ['징병', -Math.floor((s.soldiers / Math.max(1, s.pop)) * 10 + 1e-9)],
      ...war,
    ],
    econ: [
      ['하루 감소', ix.edu >= GOOD ? -1 : -2],
      ['낮은 법인세', corp <= 5 ? 1 : 0], ['높은 법인세', -over(corp, 15)],
      ['기준금리', 3 - s.rate],
      ...war,
    ],
    food: [
      ['하루 감소', -5],
      ['농장', Math.min(3, s.farms * 0.5)],
      ['인구 증가', -Math.max(0, s.popGrowth * 100)], // 어제 인구가 1% 늘었으면 1
      ...war,
    ],
    health: [
      ['하루 감소', ix.env >= GOOD ? -1 : -2],
      ['배고픔', ix.food < 40 ? -1 : 0], ['기근', ix.food < CRISIS ? -3 : 0], ['나쁜 환경', ix.env < WARN ? -2 : 0],
    ],
    safety: [['하루 감소', -2], ['낮은 행복', ix.happy < WARN ? -2 : 0], ...war],
    edu: [['하루 감소', -1], ['교육 예산 없음', s.budgets.edu > 0 ? 0 : -1], ['공부', Math.min(6, s.studyHours)]],
    env: [['하루 감소', -1], ['공장', -0.5 * s.factories]],
  };
  const indices = {};
  const why = {};
  for (const k of INDICES) {
    const [budget, label] = BUDGET_OF[k];
    const mark = s.landmarks[k] || 0;
    const list = [
      ...factors[k],
      [label, budgetEffect(s.budgets[budget], s.pop) * (1 + s.budgetBoost)],
      ['랜드마크', Math.min(MAX_LANDMARK_RISE, mark)],
    ].filter(([, v]) => v);
    const up = list.reduce((sum, [, v]) => sum + Math.max(0, v), 0);
    const down = list.reduce((sum, [, v]) => sum + Math.min(0, v), 0);
    if (up > MAX_RISE) list.push(['하루에 오르는 한도', MAX_RISE - up]);
    const wanted = ix[k] + Math.min(MAX_RISE, up) + down;
    indices[k] = Math.min(100, Math.max(FLOOR, wanted));
    if (indices[k] !== wanted) list.push([wanted > 100 ? '가장 높은 값' : '가장 낮은 값', indices[k] - wanted]);
    why[k] = list;
  }
  return { indices, why };
}

const HOUSE_GROWTH = 0.001; // 주택 하나가 더해 주는 하루 인구 증가율
const MAX_HOUSES = 5; // 증가율에 쳐 주는 주택 수

// 하루 인구 변화율. 0.005면 0.5% 늘어난다. 인구가 늘고 있을 때만 주택이 더 늘려 준다
export function popChange(ix, houses = 0) {
  const mean = (ix.happy + ix.food + ix.health) / 3;
  let rate = Math.min(0.015, Math.max(-0.02, (0.005 * (mean - 40)) / 30));
  if (ix.food < WARN) rate = Math.min(0, rate);
  if (rate > 0) rate += Math.min(houses, MAX_HOUSES) * HOUSE_GROWTH;
  if (ix.food < CRISIS) rate -= 0.01; // 기근
  if (ix.econ < CRISIS) rate -= 0.01; // 실업 사태
  if (ix.health < CRISIS) rate -= 0.02; // 전염병
  return rate;
}
