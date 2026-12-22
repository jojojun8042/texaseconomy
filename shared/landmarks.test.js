import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cellToLatLng, gridDisk, gridDistance } from './hex.js';
import { decodeLand } from './land.js';
import { LANDMARKS, REACH, cellBonus, landmarkFactor, nationEffects, effectText } from './landmarks.js';

const land = decodeLand(fs.readFileSync(new URL('./land.bin', import.meta.url)));
const by = (name) => LANDMARKS.find((l) => l.name === name);
const away = (l, d) => gridDisk(l.cell, d).find((c) => gridDistance(c, l.cell) === d);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('랜드마크는 50개이고 권역별 개수가 기획서와 같다', () => {
  assert.equal(LANDMARKS.length, 50);
  const count = {};
  for (const l of LANDMARKS) count[l.region] = (count[l.region] || 0) + 1;
  assert.deepEqual(Object.values(count), [10, 7, 5, 6, 7, 11, 4]);
  assert.equal(new Set(LANDMARKS.map((l) => l.name)).size, 50);
});

test('모두 육지 위에 있고 서로 3칸 넘게 떨어져 있다', () => {
  LANDMARKS.forEach((a, i) => {
    assert.ok(land.has(a.cell), a.name);
    for (const b of LANDMARKS.slice(i + 1)) assert.ok(gridDistance(a.cell, b.cell) >= 3, `${a.name}-${b.name}`);
  });
});

test('실제 위치에서 3km 안에 있다', () => {
  for (const l of LANDMARKS) {
    const [lat, lng] = cellToLatLng(l.cell);
    const km = Math.hypot((lat - l.lat) * 111, (lng - l.lng) * 111 * Math.cos((lat * Math.PI) / 180));
    assert.ok(km < 3, `${l.name} ${km.toFixed(1)}km`);
  }
});

test('한 칸 멀어질 때마다 0.7배, 6칸을 넘으면 0이다', () => {
  assert.equal(landmarkFactor(0), 1);
  near(landmarkFactor(1), 0.7);
  near(landmarkFactor(6), 0.7 ** 6);
  assert.equal(landmarkFactor(7), 0);
  assert.equal(REACH, 6);
});

test('나라 효과는 가장 가까운 칸 하나만 쓴다', () => {
  const g = by('경복궁');
  near(nationEffects([g.cell]).index.happy, 2);
  near(nationEffects([g.cell]).tour, 30);
  const two = nationEffects([away(g, 1), away(g, 2)]);
  near(two.index.happy, 2 * 0.7);
  assert.deepEqual(nationEffects([]).index, {});
});

test('서로 다른 랜드마크 효과는 더해진다', () => {
  const e = nationEffects([by('한라산').cell, by('지리산').cell]);
  near(e.index.env, 4);
  near(e.index.health, 3);
});

test('특수 효과', () => {
  const e = nationEffects(['국회의사당', '여의도 금융가', '인천국제공항', '인천항', '판문점', '정부세종청사', '한국거래소 본사'].map((n) => by(n).cell));
  near(e.tax, 0.05 + 0);
  near(e.loan, 0.2);
  near(e.airport, 0.2);
  near(e.tariff, 0.5);
  near(e.defense, 0.2);
  near(e.budget, 0.1);
  near(e.fee, 0.5);
});

test('막 빼앗은 랜드마크는 절반, 전쟁 중인 곳은 관광이 0', () => {
  const g = by('경복궁');
  const half = nationEffects([g.cell], { scale: (l) => (l === g ? 0.5 : 1) });
  near(half.index.happy, 1);
  near(half.tour, 15);
  const war = nationEffects([g.cell], { noTour: (l) => l === g });
  near(war.index.happy, 2);
  assert.equal(war.tour, 0);
});

test('칸 효과는 칸마다 거리만큼 받는다', () => {
  const l = by('롯데월드타워');
  near(cellBonus(l.cell).price, 0.2);
  near(cellBonus(away(l, 2)).price, 0.2 * 0.49);
  near(cellBonus(by('포항제철소').cell).factory, 0.3);
  near(cellBonus(by('부산항').cell).prod, 0.2);
  assert.equal(cellBonus('0_0').price, 0);
  assert.equal(cellBonus(l.cell).mark, l);
  assert.equal(cellBonus(away(l, 1)).mark, null);
});

test('효과를 사람이 읽을 말로 바꾼다', () => {
  assert.equal(effectText(by('경복궁')), '행복 하루 +2, 관광 하루 +30 TD');
  assert.equal(effectText(by('포항제철소')), '가까운 칸 공장 생산 +30%, 환경 하루 -1');
});
