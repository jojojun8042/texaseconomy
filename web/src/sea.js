// 지금 배로 갈 수 있는 칸. 규칙은 서버와 같은 shared/port.js를 쓴다
import { seaway } from '../../shared/port.js';

export function seawayFor(land, me, world) {
  const held = me.cells.filter((c) => !c.occupier);
  const lenders = new Set(me.ports.borrowed.map((p) => p.with.id));
  return seaway({
    land, mine: held.map((c) => c.cell), own: held.filter((c) => c.ports).map((c) => c.cell),
    lent: world.cells.filter(([, owner, , , , , , occupier, ports]) => ports && !occupier && lenders.has(owner)).map(([cell]) => cell),
  });
}

// 그중 살 수 있는 칸: 빈 칸과, 다른 나라가 팔려고 내놓은 칸
export function seaTargets(land, me, world) {
  const way = seawayFor(land, me, world);
  const closed = new Set(world.cells.filter(([, owner, , , , , sale]) => owner === me.nation.id || !sale).map(([cell]) => cell));
  return land.coasts().filter((c) => !closed.has(c) && way(c));
}
