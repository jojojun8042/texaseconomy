// 지도에 칠할 나라 색. 가입 순서로 정한 색이 붙어 있는 나라와 비슷하면, 화면에서만 멀리 떨어진 색으로 바꿔 칠한다
import { gridDisk } from '../../shared/hex.js';

export const MIN_GAP = 60; // 붙은 나라끼리 이만큼은 색이 달라야 한다
const LOW = 20; // 20~340만 쓴다. 빨강은 전쟁 표시에만 쓴다
const HIGH = 340;

// 색상환에서 두 색의 거리 (0~180)
export function gap(a, b) {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

// 나라마다 붙어 있는 다른 나라들
function neighbors(cells) {
  const owner = new Map(cells.map(([cell, who]) => [cell, who]));
  const out = new Map();
  for (const [cell, who] of cells) {
    if (!out.has(who)) out.set(who, new Set());
    for (const x of gridDisk(cell, 1)) {
      const other = owner.get(x);
      if (other && other !== who) out.get(who).add(other);
    }
  }
  return out;
}

// world.owners의 hue를 바꾼 새 world. mine(내 나라)의 색은 바꾸지 않는다
export function spreadHues(world, mine) {
  const near = neighbors(world.cells);
  const size = new Map();
  for (const [, who] of world.cells) size.set(who, (size.get(who) || 0) + 1);
  // 내 나라부터, 그다음은 큰 나라부터 색을 정한다. 큰 나라일수록 원래 색을 지킨다
  const order = Object.keys(world.owners).sort((a, b) => (b === mine) - (a === mine) || (size.get(b) || 0) - (size.get(a) || 0) || (a < b ? -1 : 1));
  const hue = new Map();
  for (const id of order) {
    const own = world.owners[id].hue;
    const taken = [...(near.get(id) || [])].filter((x) => hue.has(x)).map((x) => hue.get(x));
    const worst = (h) => Math.min(180, ...taken.map((t) => gap(h, t)));
    if (id === mine || worst(own) >= MIN_GAP) { hue.set(id, own); continue; }
    // 붙은 나라들과 가장 멀고, 그중에서 원래 색과 가장 가까운 색
    let best = own;
    for (let h = LOW; h <= HIGH; h += 5) {
      if (worst(h) > worst(best) || (worst(h) === worst(best) && gap(h, own) < gap(best, own))) best = h;
    }
    hue.set(id, best);
  }
  return { ...world, owners: Object.fromEntries(Object.entries(world.owners).map(([id, o]) => [id, { ...o, hue: hue.get(id) }])) };
}

// 서로 붙어 있는 같은 클랜 땅의 덩어리들. 주인이 둘 이상인 덩어리만 돌려줘서, 혼자 떨어진 땅에는 클랜 테두리를 그리지 않는다
export function clanCells(world) {
  const owner = new Map(world.cells.map(([cell, who]) => [cell, who]));
  const clanAt = (cell) => world.owners[owner.get(cell)]?.clan?.id;
  const seen = new Set();
  const out = [];
  for (const start of owner.keys()) {
    const clan = clanAt(start);
    if (clan === undefined || seen.has(start)) continue;
    const group = new Set([start]);
    for (const c of group) for (const x of gridDisk(c, 1)) if (clanAt(x) === clan) group.add(x); // 도는 동안 넣은 칸도 이어서 돈다
    for (const c of group) seen.add(c);
    if (new Set([...group].map((c) => owner.get(c))).size > 1) out.push([...group]);
  }
  return out;
}
