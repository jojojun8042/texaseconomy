// 랜드마크 50개를 놓을 칸(shared/landmark-cells.json)을 정한다. 사용: node scripts/build-landmarks.mjs
// 실제 위치에서 가장 가까운 육지 칸에 놓되, 먼저 놓은 랜드마크와 3칸 넘게 떨어진 칸을 고른다.
import fs from 'node:fs';
import { gridDisk, gridDistance, latLngToCell } from '../shared/hex.js';
import { decodeLand } from '../shared/land.js';
import { LIST } from '../shared/landmark-list.js';

const land = decodeLand(fs.readFileSync(new URL('../shared/land.bin', import.meta.url)));
const taken = [];
for (const [, name, lat, lng] of LIST) {
  const want = latLngToCell(lat, lng);
  const cell = gridDisk(want, 6)
    .sort((a, b) => gridDistance(a, want) - gridDistance(b, want))
    .find((c) => land.has(c) && taken.every((t) => gridDistance(t, c) >= 3));
  if (!cell) throw new Error(`놓을 칸이 없어요: ${name}`);
  if (cell !== want) console.log(name, gridDistance(cell, want), '칸 옮김');
  taken.push(cell);
}
fs.writeFileSync(new URL('../shared/landmark-cells.json', import.meta.url), JSON.stringify(taken));
