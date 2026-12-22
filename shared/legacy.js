// 텍사스 랜드에서 온 사람의 시작 보너스(개편 기획안 8장).
// 랜드에서는 공부 1분이 1포인트, 여기서는 공부 1시간이 100 TD다. 그래서 1포인트 = 100 ÷ 60 TD로 바꾼다.
const COST = { land: 10, farm: 50, wall: 30, castle: 100 }; // 랜드에서 살 때 드는 포인트. 인구는 1명에 1포인트

export function legacyTD(old) {
  if (!old) return 0;
  const n = (v) => Math.max(0, Number(v) || 0);
  const cells = Array.isArray(old.cells) ? old.cells : [];
  const points = cells.reduce((s, c) => s + COST.land + n(c.pop) + n(c.farms) * COST.farm + (c.wall ? COST.wall : 0) + (c.castle ? COST.castle : 0), n(old.points));
  return Math.round((points * 100) / 60);
}
