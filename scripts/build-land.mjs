// 땅 칸 목록과 기본 땅값(shared/land.bin)을 만든다.
// 사용: node scripts/build-land.mjs <시군구.geojson> <읍면동.geojson>
//   경계: southkorea/southkorea-maps 저장소의 KOSTAT 2018 시군구, 읍면동 (자유 이용)
//   땅값: scripts/land-price-2026.txt (국토교통부 표준지공시지가 2026)
//
// 1. 칸 가운데가 어느 시군구 안인지 찾는다.
// 2. 시군구 안에서 읍면동이 좁은 곳(사람이 모여 사는 곳)부터 줄을 세워, 그 시군구의 실제 공시지가 분포를 차례로 나눠 준다.
// 3. 공시지가가 싼 칸부터 비싼 칸까지 순서를 지켜 50~5,000 TD로 바꾼다.
import fs from 'node:fs';
import { R, SIZE, X0, Y0, latLngToCell } from '../shared/hex.js';
import { LEVELS, encodeLand } from '../shared/land.js';

const W = Math.sqrt(3) * SIZE;
const [sggFile, dongFile] = process.argv.slice(2);
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).features;

const toX = (lng) => ((lng * Math.PI) / 180) * R - X0;
const toY = (lat) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) - Y0;

// 칸을 담는 넓은 표. 열 q, 줄 r
const R0 = -1100, ROWS = 2200, Q0 = -1800, COLS = 3600;
const slot = (q, r) => (r - R0) * COLS + (q - Q0);

// 도형 안에 가운데가 들어가는 칸마다 visit을 부른다 (가로줄로 훑기)
function fill(geometry, visit) {
  const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  const cross = new Map();
  for (const ring of polys.flat()) {
    for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = [toX(ring[i - 1][0]), toY(ring[i - 1][1])];
      const [x2, y2] = [toX(ring[i][0]), toY(ring[i][1])];
      const [lo, hi] = y1 < y2 ? [y1, y2] : [y2, y1];
      for (let r = Math.ceil(lo / (1.5 * SIZE)); r * 1.5 * SIZE < hi; r++) {
        const y = r * 1.5 * SIZE;
        if (!cross.has(r)) cross.set(r, []);
        cross.get(r).push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
  }
  let n = 0;
  for (const [r, xs] of cross) {
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let q = Math.ceil(xs[i] / W - r / 2); q + r / 2 < xs[i + 1] / W; q++) { visit(q, r); n++; }
    }
  }
  return n;
}

// 공시지가 요약: '시도코드+시군구명' → 다섯 지점 값
const POINTS = [0.05, 0.2, 0.4, 0.6, 0.8, 0.95];
const prices = new Map();
for (const word of fs.readFileSync(new URL('./land-price-2026.txt', import.meta.url), 'utf8').replace(/^#.*$/gm, '').split(/\s+/)) {
  const m = /^(\d\d)\d{3}([^:]+):(.+)$/.exec(word);
  if (m) prices.set(m[1] + m[2], m[3].split('_').map(Number));
}
// 경계 파일(2018)과 공시지가(2026)의 이름이 다른 곳
const SIDO = { 11: '11', 21: '26', 22: '27', 23: '28', 24: '29', 25: '30', 26: '31', 29: '36', 31: '41', 32: '51', 33: '43', 34: '44', 35: '52', 36: '46', 37: '47', 38: '48', 39: '50' };
const bucheon = ['41부천원미구', '41부천소사구', '41부천오정구'].map((k) => prices.get(k));
prices.set('41부천시', POINTS.map((_, i) => bucheon.reduce((s, v) => s + v[i], 0) / 3));
prices.set('28남구', prices.get('28미추홀구'));
prices.set('47군위군', prices.get('27군위군'));

const owner = new Int16Array(ROWS * COLS).fill(-1);
const cellsOf = [];
const sgg = load(sggFile);
const table = sgg.map((f, i) => {
  const sido = SIDO[f.properties.code.slice(0, 2)];
  const v = prices.get(sido + f.properties.name) || prices.get(sido + f.properties.name.replace('시', ''));
  if (!v) throw new Error(`공시지가 없음: ${f.properties.name}`);
  cellsOf.push([]);
  fill(f.geometry, (q, r) => {
    if (owner[slot(q, r)] < 0) { owner[slot(q, r)] = i; cellsOf[i].push([q, r]); }
  });
  return v;
});
const ulleung = sgg.findIndex((f) => f.properties.name === '울릉군');
const [dq, dr] = latLngToCell(37.2414, 131.8644).split('_').map(Number); // 독도
if (owner[slot(dq, dr)] < 0) { owner[slot(dq, dr)] = ulleung; cellsOf[ulleung].push([dq, dr]); }

// 읍면동이 좁을수록 큰 값
const dense = new Float32Array(ROWS * COLS);
for (const f of load(dongFile)) {
  const list = [];
  const n = fill(f.geometry, (q, r) => list.push(slot(q, r)));
  for (const i of list) dense[i] = 10 - Math.log(n);
}
// 둘레 3칸 평균. 경계에서 땅값이 뚝 끊기지 않게 한다
const smooth = (q, r) => {
  let sum = 0, n = 0;
  for (let i = -3; i <= 3; i++) for (let j = Math.max(-3, -i - 3); j <= Math.min(3, -i + 3); j++) {
    const s = slot(q + i, r + j);
    if (owner[s] >= 0) { sum += dense[s]; n++; }
  }
  return sum / n;
};

// p(0~1) 지점의 공시지가 (로그로 잇는다)
function quantile(v, p) {
  if (p <= POINTS[0]) return v[0];
  for (let i = 1; i < POINTS.length; i++) {
    if (p <= POINTS[i]) {
      const t = (p - POINTS[i - 1]) / (POINTS[i] - POINTS[i - 1]);
      return Math.exp(Math.log(v[i - 1]) * (1 - t) + Math.log(v[i]) * t);
    }
  }
  return v[v.length - 1];
}

const all = [];
cellsOf.forEach((cells, i) => {
  cells.map((c) => [c, smooth(...c)]).sort((a, b) => a[1] - b[1]).forEach(([c], k) => {
    // 표준지는 마을 쪽에 더 많이 뽑혀서, 넓이로 보면 싼 땅이 더 많다. 그래서 제곱해서 싼 쪽을 늘린다
    all.push([`${c[0]}_${c[1]}`, quantile(table[i], ((k + 0.5) / cells.length) ** 2)]);
  });
});
// 1㎡에 1천 원 이하는 50 TD, 가장 비싼 곳은 5,000 TD. 그 사이는 공시지가가 몇 배인지에 맞춰 같은 비율로 올린다
const LOW = 1;
const HIGH = all.reduce((m, x) => Math.max(m, x[1]), 0);
const levels = new Map(all.map(([c, won]) => [c, Math.round((Math.log(Math.max(LOW, won) / LOW) / Math.log(HIGH / LOW)) * (LEVELS - 1))]));
const out = encodeLand(levels);
fs.writeFileSync(new URL('../shared/land.bin', import.meta.url), out);
console.log('칸', levels.size, '바이트', out.length);
