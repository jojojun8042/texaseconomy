// 랜드마크 효과 계산. 가까울수록 효과가 크다.
import { gridDisk, gridDistance } from './hex.js';
import { LIST } from './landmark-list.js';
import CELLS from './landmark-cells.json' with { type: 'json' };
import { INDEX_NAMES } from './indices.js';

export const REACH = 6; // 효과가 닿는 칸 수
export const LANDMARKS = LIST.map(([region, name, lat, lng, effect], i) => ({ id: i + 1, region, name, lat, lng, effect, cell: CELLS[i] }));

export const landmarkFactor = (d) => (d <= REACH ? 0.7 ** d : 0);

// 칸 → 효과가 닿는 랜드마크들 [랜드마크, 거리]
const NEAR = new Map();
for (const l of LANDMARKS) {
  for (const c of gridDisk(l.cell, REACH)) {
    if (!NEAR.has(c)) NEAR.set(c, []);
    NEAR.get(c).push([l, gridDistance(c, l.cell)]);
  }
}
export const landmarksNear = (cell) => NEAR.get(cell) || [];

const NATION = ['tour', 'tax', 'loan', 'budget', 'airport', 'tariff', 'defense', 'fee'];

// 나라가 받는 효과. 랜드마크마다 내 칸 중 가장 가까운 칸 하나의 배율만 쓴다
// scale(랜드마크): 효과에 곱할 값 (막 빼앗은 곳은 0.5), noTour(랜드마크): 전쟁 중이라 관광 수입이 없는 곳
export function nationEffects(cells, { scale = () => 1, noTour = () => false } = {}) {
  const best = new Map();
  for (const c of cells) for (const [l, d] of landmarksNear(c)) if (!best.has(l) || d < best.get(l)) best.set(l, d);
  const out = { index: {}, ...Object.fromEntries(NATION.map((k) => [k, 0])), marks: [] };
  for (const [l, d] of best) {
    const f = landmarkFactor(d) * scale(l);
    out.marks.push({ id: l.id, distance: d, factor: f });
    for (const [k, v] of Object.entries(l.effect.index || {})) out.index[k] = (out.index[k] || 0) + v * f;
    for (const k of NATION) if (l.effect[k] && !(k === 'tour' && noTour(l))) out[k] += l.effect[k] * f;
  }
  return out;
}

// 칸 하나가 받는 효과. mark는 그 칸에 있는 랜드마크
export function cellBonus(cell) {
  const out = { price: 0, prod: 0, factory: 0, mark: null };
  for (const [l, d] of landmarksNear(cell)) {
    if (d === 0) out.mark = l;
    for (const k of ['price', 'prod', 'factory']) out[k] += (l.effect[k] || 0) * landmarkFactor(d);
  }
  return out;
}

const pct = (v) => `${Math.round(v * 100)}%`;
const signed = (v) => (v > 0 ? `+${v}` : String(v));
const WORDS = {
  index: (v) => Object.entries(v).map(([k, n]) => `${INDEX_NAMES[k]} 하루 ${signed(n)}`).join(', '),
  tour: (v) => `관광 하루 +${v} TD`,
  tax: (v) => `세금 수입 +${pct(v)}`,
  loan: (v) => `중앙은행 대출 이자 -${pct(v)}`,
  budget: (v) => `모든 예산 효과 +${pct(v)}`,
  airport: (v) => `나라 전체 관광 수입 +${pct(v)}`,
  tariff: (v) => `관세 수입 +${pct(v)}`,
  defense: (v) => `지킬 때 전투력 +${pct(v)}`,
  fee: (v) => `주식 수수료 -${pct(v)}`,
  price: (v) => `가까운 칸 땅값 +${pct(v)}`,
  prod: (v) => `가까운 칸 시설 생산 +${pct(v)}`,
  factory: (v) => `가까운 칸 공장 생산 +${pct(v)}`,
};
export const effectText = (l) => Object.entries(l.effect).map(([k, v]) => WORDS[k](v)).join(', ');
