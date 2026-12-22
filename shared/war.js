// 전투 판정(기획서 6장). 매일 새벽 5시에 공격하는 쪽마다 한 번씩 계산한다.
import { borderCells } from './market.js';
import { gridDisk } from './hex.js';

export const WAR_DAYS = 7;
export const MAX_CONSCRIPT = 0.2;
export const SOLDIER_UPKEEP = 0.1; // 군인 1명 하루 유지비
export const SUPPLY_COST = 0.5; // 군인 1명 하루 보급비
export const FORT_RATIO = 1.5;
export const DECLARE_MONEY = 500;
export const DECLARE_HAPPY = 5;
export const MAX_WARS = 2;

export function supply(budget, soldiers) {
  if (!(soldiers > 0)) return 1;
  return Math.min(1.5, Math.max(0.5, budget / (soldiers * SUPPLY_COST)));
}

export function cellsTaken(attackPower, defendPower) {
  if (!(attackPower > defendPower)) return 0;
  return defendPower > 0 ? Math.min(3, Math.floor(attackPower / defendPower)) : 3;
}

// help: 동맹이 보낸 지원군 [{ from, n, supply }]
export function battle({ attack, attackSupply, attackBonus, defend, defendSupply, defendBonus, help }) {
  const attackPower = attack * attackSupply * (1 + attackBonus);
  const defendPower = (defend * defendSupply + help.reduce((s, h) => s + h.n * h.supply, 0)) * (1 + defendBonus);
  const cells = cellsTaken(attackPower, defendPower);
  const win = cells > 0;
  const lose = (n, lost) => (attack > 0 ? Math.round(n * (lost ? 0.2 : 0.1)) : 0);
  return {
    win,
    cells,
    attackPower,
    defendPower,
    ratio: defendPower > 0 ? attackPower / defendPower : Infinity,
    attackLost: lose(attack, !win),
    defendLost: lose(defend, win),
    helpLost: help.map((h) => ({ from: h.from, lost: lose(h.n, win) })),
  };
}

// 점령할 칸을 고른다. mine: 내 칸, held: 이 전쟁에서 이미 점령한 칸, enemy: 아직 점령하지 않은 상대 칸,
// capital: 상대 수도, forts: 요새가 있는 칸, wish: 먼저 점령하고 싶은 칸, value: 칸의 땅값,
// sea: 배로 상륙할 수 있는 칸인지
export function pickTargets({ mine, held, enemy, capital, forts, wish, ratio, count, value, sea = () => false }) {
  const base = new Set([...mine, ...held]);
  const taken = new Set(held);
  const left = new Set(enemy);
  const picked = [];
  while (picked.length < count) {
    const can = [...new Set([...borderCells(base, left), ...[...left].filter(sea)])].filter((c) => {
      if (forts.has(c) && ratio < FORT_RATIO) return false;
      return c !== capital || gridDisk(c, 1).some((x) => taken.has(x));
    });
    if (!can.length) break;
    const next = wish.find((c) => can.includes(c)) || can.sort((a, b) => value(b) - value(a))[0];
    picked.push(next);
    base.add(next);
    taken.add(next);
    left.delete(next);
  }
  return picked;
}
