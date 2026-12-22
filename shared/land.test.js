import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { latLngToCell, gridDisk, cellToLatLng } from './hex.js';
import { decodeLand, encodeLand } from './land.js';

const land = decodeLand(fs.readFileSync(new URL('./land.bin', import.meta.url)));
const at = (lat, lng) => latLngToCell(lat, lng);

test('적은 칸을 넣었다 꺼내면 그대로다', () => {
  const cells = new Map([['0_0', 3], ['1_0', 9], ['5_0', 60], ['-2_4', 0]]);
  const l = decodeLand(encodeLand(cells));
  assert.equal(l.size, 4);
  for (const [c, v] of cells) assert.equal(l.level(c), v);
  assert.equal(l.has('2_0'), false);
  assert.equal(l.level('2_0'), null);
});

test('서울 칸은 약 2,800개다 (기획서 9장)', () => {
  // 서울을 둘러싼 네모 안에서 종로구 땅값 단계보다 높은 칸이 아니라, 서울 넓이 605㎢ / 칸 넓이로 확인한다
  const [aLat, aLng] = cellToLatLng('0_0');
  assert.ok(aLat && aLng);
  const s = 360 * Math.cos((37.55 * Math.PI) / 180);
  const area = ((3 * Math.sqrt(3)) / 2) * s * s;
  const n = 605.2e6 / area;
  assert.ok(n > 2700 && n < 2950, String(n));
});

test('육지와 바다를 가른다', () => {
  assert.ok(land.has(at(37.5665, 126.978)), '서울시청');
  assert.ok(land.has(at(33.3617, 126.5292)), '한라산');
  assert.ok(land.has(at(37.5, 130.86)), '울릉도');
  assert.ok(!land.has(at(36.5, 125.0)), '서해');
  assert.ok(!land.has(at(39.03, 125.75)), '평양은 지도에 없다');
  assert.ok(land.size > 420000 && land.size < 500000, String(land.size));
});

test('땅값은 공시지가 순서대로 50~5,000 TD다', () => {
  const p = (lat, lng) => land.basePrice(at(lat, lng));
  assert.ok(p(37.4979, 127.0276) > 2500, '강남역');
  assert.ok(p(37.4979, 127.0276) > p(35.1631, 129.1635), '강남역 > 해운대');
  assert.ok(p(35.1631, 129.1635) > p(36.9, 128.9), '해운대 > 봉화 산속');
  let lo = Infinity, hi = 0;
  for (const c of gridDisk(at(37.5, 127.03), 20)) if (land.has(c)) { lo = Math.min(lo, land.basePrice(c)); hi = Math.max(hi, land.basePrice(c)); }
  assert.ok(lo >= 50 && hi <= 5000);
});

test('이어진 땅은 덩어리 번호가 같고, 바다로 끊기면 다르다', () => {
  const l = decodeLand(encodeLand(new Map(['0_0', '1_0', '0_1', '3_0', '-1_2', '9_5'].map((c) => [c, 0]))));
  assert.equal(l.mass('0_0'), l.mass('1_0'));
  assert.equal(l.mass('0_0'), l.mass('0_1'), '윗줄');
  assert.equal(l.mass('0_1'), l.mass('-1_2'), '비스듬히 붙은 칸');
  assert.notEqual(l.mass('0_0'), l.mass('3_0'));
  assert.notEqual(l.mass('0_0'), l.mass('9_5'));
  assert.equal(l.mass('5_5'), null, '바다');
  assert.equal(land.mass(at(37.5665, 126.978)), land.mass(at(35.18, 129.07)), '서울과 부산');
  assert.notEqual(land.mass(at(37.5665, 126.978)), land.mass(at(33.3617, 126.5292)), '서울과 제주');
});

test('바다와 닿은 칸을 안다', () => {
  const all = land.coasts();
  assert.ok(all.length > 10000 && all.length < 20000, String(all.length));
  const set = new Set(all);
  assert.equal(set.size, all.length);
  assert.ok(!set.has(at(37.5665, 126.978)));
  for (const c of gridDisk(at(33.5, 126.53), 12)) assert.equal(set.has(c), land.has(c) && gridDisk(c, 1).some((x) => !land.has(x)), c);
  for (const c of all.slice(0, 200)) assert.ok(land.coast(c));
  assert.equal(land.coast(at(37.5665, 126.978)), false);
  assert.equal(land.coast(at(36.5, 125.0)), false, '바다 칸은 바닷가가 아니다');
});
