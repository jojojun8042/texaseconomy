// 지도 화면에서 똑바로 선 정육각형 칸 (위아래가 꼭짓점). 칸 이름은 '열_행'이다.
// 웹 지도의 좌표(웹 메르카토르) 위에 격자를 그려서, 어디서나 기울지 않고 크기가 같게 보인다.
// 서버 데이터와 화면 코드에서 칸 이름을 담는 자리는 h3라고 부른다.

export const R = 6378137;
export const SIZE = 360; // 가운데에서 꼭짓점까지 (지도 좌표 m). 실제 폭은 한 칸에 약 500m
export const X0 = (127.5 * Math.PI / 180) * R; // 격자의 가운데: 동경 127.5도, 북위 36도
export const Y0 = R * Math.log(Math.tan(Math.PI / 4 + (36 * Math.PI) / 360));
const W = Math.sqrt(3) * SIZE;
export const STEPS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

const parse = (cell) => cell.split('_').map(Number);
const name = (q, r) => `${q}_${r}`;
const toLng = (x) => (x / R) * (180 / Math.PI);
const toLat = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI);

function center(cell) {
  const [q, r] = parse(cell);
  return [X0 + W * (q + r / 2), Y0 + SIZE * 1.5 * r];
}

export function latLngToCell(lat, lng) {
  const x = ((lng * Math.PI) / 180) * R - X0;
  const y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) - Y0;
  const fr = y / (SIZE * 1.5);
  const fq = x / W - fr / 2;
  // 가장 가까운 칸으로 맞춘다 (q + r + s = 0)
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(-fq - fr);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s + fq + fr);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return name(q + 0, r + 0);
}

export function cellToLatLng(cell) {
  const [x, y] = center(cell);
  return [toLat(y), toLng(x)];
}

// 꼭짓점 여섯 개 [경도, 위도]. 이웃한 칸과 좌표가 정확히 같도록 정수 격자에서 계산한다.
function corners(cell) {
  const [q, r] = parse(cell);
  const a = 2 * q + r;
  const b = 3 * r;
  return [[a, b + 2], [a + 1, b + 1], [a + 1, b - 1], [a, b - 2], [a - 1, b - 1], [a - 1, b + 1]];
}
const cornerToLngLat = ([a, b]) => [toLng(X0 + (W / 2) * a), toLat(Y0 + (SIZE / 2) * b)];

// 닫힌 고리 (처음과 끝이 같은 점)
export function cellToBoundary(cell) {
  const ring = corners(cell).map(cornerToLngLat);
  return [...ring, ring[0]];
}

export function gridDistance(a, b) {
  const [q1, r1] = parse(a);
  const [q2, r2] = parse(b);
  const q = q1 - q2;
  const r = r1 - r2;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

export const areNeighborCells = (a, b) => gridDistance(a, b) === 1;

// 거리 k 안의 모든 칸 (자기 자신 포함)
export function gridDisk(cell, k) {
  const [q, r] = parse(cell);
  const out = [];
  for (let i = -k; i <= k; i++) {
    for (let j = Math.max(-k, -i - k); j <= Math.min(k, -i + k); j++) out.push(name(q + i, r + j));
  }
  return out;
}

export const gridRing = (cell, k) => gridDisk(cell, k).filter((c) => gridDistance(cell, c) === k);

// 칸 묶음의 바깥 변들 [[점, 점], ...]
export function cellBorders(cells) {
  const set = new Set(cells);
  const out = [];
  for (const cell of set) {
    const [q, r] = parse(cell);
    const c = corners(cell);
    STEPS.forEach(([i, j], side) => {
      if (set.has(name(q + i, r + j))) return;
      const [from, to] = SIDES[side];
      out.push([cornerToLngLat(c[from]), cornerToLngLat(c[to])]);
    });
  }
  return out;
}
// STEPS 방향마다 맞닿는 변의 꼭짓점 번호
const SIDES = [[1, 2], [0, 1], [5, 0], [4, 5], [3, 4], [2, 3]];
