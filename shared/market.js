// 땅값과 땅 거래, 은행 대출 규칙(기획서 7장).
import { gridDisk } from './hex.js';

export const SELL_BACK = 0.7; // 게임에 되팔 때 받는 비율
export const SALE_MIN = 0.5;
export const SALE_MAX = 3;
export const DEMOLISH_BACK = 0.3;
export const MAX_BUILDINGS = 3;
export const MARK_PRICE = 3; // 랜드마크 칸은 기본 땅값의 3배
export const TRADE_REACH = 3;
export const BUILD_REACH = 2;
export const WAR_REACH = 2;

// base 기본 땅값, factor 지금까지의 변동 배율, bonus 랜드마크 칸 효과, mark 랜드마크가 있는 칸인지
export const landPrice = ({ base, factor, bonus, mark }) => Math.round(base * factor * (1 + bonus) * (mark ? MARK_PRICE : 1));

// 하루가 지난 뒤의 변동 배율
export function dailyPriceFactor(factor, { trades, builds, war, unsafe }) {
  const rate = Math.min(5, trades) * 0.01 + Math.min(3, builds) * 0.01 - (war ? 0.05 : 0) - (unsafe ? 0.02 : 0);
  const next = factor * (1 + rate) + (1 - factor) * 0.02;
  return Math.min(factor * 1.1, Math.max(factor * 0.9, next));
}

const neighbors = (c) => gridDisk(c, 1).filter((x) => x !== c);

function reach(start, cells) {
  const seen = new Set([start]);
  for (const c of seen) for (const x of neighbors(c)) if (cells.has(x)) seen.add(x); // 도는 동안 넣은 칸도 이어서 돈다
  return seen;
}

// sold를 팔아도 지금 수도와 이어진 칸들이 모두 그대로 이어져 있는지
export function connected(capital, cells, sold) {
  const before = reach(capital, new Set(cells));
  before.delete(sold);
  return reach(capital, before).size === before.size;
}

// mine과 붙어 있는 theirs의 칸들
export const borderCells = (mine, theirs) => [...theirs].filter((c) => neighbors(c).some((x) => mine.has(x)));

// ---------- 은행 ----------

export const GRADES = ['A', 'B', 'C', 'D'];
export const BANK = { A: { rate: 0.008, times: 3 }, B: { rate: 0.01, times: 2 }, C: { rate: 0.015, times: 1 }, D: { rate: 0, times: 0 } };
export const SEIZE_AFTER = 7; // 연체 7일이면 은행이 땅을 가져간다
export const bankLimit = (grade, weekGdp) => BANK[grade].times * weekGdp;

// 등급을 step만큼 올리거나(+) 내린다(-)
export const credit = (grade, step) => GRADES[Math.min(3, Math.max(0, GRADES.indexOf(grade) - step))];

// days: 약속한 기간, late: 연체한 날 수
export const loanOwed = ({ amount, rate, days, late }) => amount * (1 + rate * (days + 2 * late));
