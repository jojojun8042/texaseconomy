// 항구: 바다 건너 다른 땅덩어리로 가는 규칙. 서버와 화면이 같이 쓴다.
import { gridDistance } from './hex.js';

export const PORT_REACH = 300; // 항구에서 배로 갈 수 있는 거리(칸). 약 150km
export const PORT_DAYS = 30; // 항구를 한 번에 빌릴 수 있는 가장 긴 기간

// 어떤 칸에 배로 갈 수 있는지 알려 주는 함수를 만든다. mine: 내 칸, own: 내 항구 칸, lent: 빌린 항구 칸
export function seaway({ land, mine, own, lent }) {
  const near = (a, b) => gridDistance(a, b) <= PORT_REACH;
  const apart = (a, b) => land.mass(a) !== land.mass(b);
  const home = new Set(lent.length ? mine.map(land.mass) : []);
  // 떠나는 항구: 내 항구와, 내 칸이 있는 땅덩어리에서 빌린 항구
  const from = [...own, ...lent.filter((p) => home.has(land.mass(p)))];
  // 들어가는 항구: 바다 건너에서 빌린 항구. 내 칸이 닿는 거리에 있어야 한다
  const into = lent.filter((p) => mine.some((c) => apart(c, p) && near(c, p)));
  if (!from.length && !into.length) return () => false;
  return (cell) => land.coast(cell) && (from.some((p) => apart(p, cell) && near(p, cell)) || into.some((p) => !apart(p, cell) && near(p, cell)));
}
