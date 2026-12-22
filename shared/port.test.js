import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeLand } from './land.js';
import { gridDistance, latLngToCell } from './hex.js';
import { PORT_REACH, seaway } from './port.js';

const land = decodeLand(fs.readFileSync(new URL('./land.bin', import.meta.url)));
// 가장 가까운 바닷가 칸
const shore = (lat, lng) => { const at = latLngToCell(lat, lng); return land.coasts().map((c) => [gridDistance(c, at), c]).sort((a, b) => a[0] - b[0])[0][1]; };
const samcheok = shore(37.2767, 129.326);
const ulleung = shore(37.4771, 130.8104);
const uljin = shore(36.7, 129.47); // 삼척과 이어진 바닷가
const jeju = shore(33.562, 126.7662);
const haenam = shore(34.3, 126.53);
const inland = latLngToCell(36.75, 128.35);
const way = (o) => seaway({ land, mine: [], own: [], lent: [], ...o });

test('항구가 없으면 바다를 못 건넌다', () => {
  assert.equal(way({ mine: [samcheok] })(ulleung), false);
});

test('내 항구에서 300칸 안의 다른 땅 바닷가로 건넌다', () => {
  const go = way({ mine: [samcheok], own: [samcheok] });
  assert.equal(go(ulleung), true, '울릉도');
  assert.equal(go(latLngToCell(37.5, 130.86)), false, '섬 안쪽');
  assert.equal(go(uljin), false, '이어진 땅은 걸어서 간다');
  assert.equal(go(jeju), false, '너무 멀다');
  assert.equal(go(latLngToCell(36.5, 130.0)), false, '바다');
  assert.equal(way({ mine: [ulleung], own: [ulleung] })(samcheok), true, '섬에서 육지로도 간다');
  assert.equal(way({ mine: [haenam], own: [haenam] })(jeju), true, '제주도');
});

test('빌린 항구가 내 땅 쪽에 있으면 거기서 떠난다', () => {
  assert.equal(way({ mine: [inland], lent: [samcheok] })(ulleung), true);
  assert.equal(way({ mine: [jeju], lent: [samcheok] })(ulleung), false, '그 땅에 내 칸이 없다');
});

test('빌린 항구가 가려는 섬에 있으면 거기로 들어간다', () => {
  assert.equal(way({ mine: [samcheok], lent: [ulleung] })(ulleung), true);
  assert.equal(way({ mine: [jeju], lent: [ulleung] })(ulleung), false, '내 땅이 300칸보다 멀다');
  assert.equal(way({ mine: [samcheok], lent: [ulleung] })(jeju), false, '다른 섬으로는 못 간다');
});

// 섬에서 섬으로 건너는 것까지 치면 갇히는 땅이 하나도 없어야 한다
test('항구로 모든 섬이 육지와 이어진다', () => {
  const groups = new Map();
  for (const c of land.coasts()) { const m = land.mass(c); if (!groups.has(m)) groups.set(m, []); groups.get(m).push(c.split('_').map(Number)); }
  const dist = (a, b) => { const q = a[0] - b[0]; const r = a[1] - b[1]; return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); };
  const start = land.mass(inland);
  const left = new Set([...groups.keys()].filter((m) => m !== start));
  assert.equal(left.size, 738);
  const queue = [start];
  for (const m of queue) for (const n of left) if (groups.get(n).some((a) => groups.get(m).some((b) => dist(a, b) <= PORT_REACH))) { left.delete(n); queue.push(n); }
  assert.equal(left.size, 0);
});
