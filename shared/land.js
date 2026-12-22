// 남한 땅 칸 목록과 칸마다의 기본 땅값 단계를 담은 파일(land.bin)을 읽고 쓴다.
// 칸이 45만 개쯤이라 이름을 하나씩 적으면 너무 커서, 가로줄마다 "어디서부터 몇 칸"으로 줄여 적는다.
//
// 파일 모양 (모두 2바이트 정수): [첫 줄 번호, 줄 수] 줄마다 [구간 수, (시작 열, 칸 수)...]
// 그 뒤에 칸마다 1바이트씩 땅값 단계(0~63)가 같은 순서로 이어진다.

import { STEPS } from './hex.js';

export const LEVELS = 64;
const MIN_PRICE = 50;
const MAX_PRICE = 5000;

// 땅값 단계 → TD. 단계가 한 칸 오를 때마다 같은 비율로 비싸진다
export const levelPrice = (level) => Math.round(MIN_PRICE * (MAX_PRICE / MIN_PRICE) ** (level / (LEVELS - 1)));

export function encodeLand(levels) {
  const rows = new Map();
  for (const [cell, level] of levels) {
    const [q, r] = cell.split('_').map(Number);
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r).push([q, level]);
  }
  const rs = [...rows.keys()];
  const first = Math.min(...rs);
  const count = Math.max(...rs) - first + 1;
  const head = [first, count];
  const bytes = [];
  for (let r = first; r < first + count; r++) {
    const row = (rows.get(r) || []).sort((a, b) => a[0] - b[0]);
    const runs = [];
    for (const [q, level] of row) {
      const last = runs[runs.length - 1];
      if (last && last[0] + last[1] === q) last[1]++;
      else runs.push([q, 1]);
      bytes.push(level);
    }
    head.push(runs.length, ...runs.flat());
  }
  const out = new Uint8Array(head.length * 2 + bytes.length);
  const view = new DataView(out.buffer);
  head.forEach((v, i) => view.setInt16(i * 2, v, true));
  out.set(bytes, head.length * 2);
  return out;
}

export function decodeLand(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  const next = () => view.getInt16((at += 2) - 2, true);
  const first = next();
  const count = next();
  const rows = [];
  let size = 0;
  for (let i = 0; i < count; i++) {
    const runs = [];
    for (let n = next(); n > 0; n--) {
      const q = next();
      const len = next();
      runs.push([q, len, size]);
      size += len;
    }
    rows.push(runs);
  }
  const base = at;
  // 칸의 순번. 바다면 -1
  const index = (cell) => {
    const [q, r] = String(cell).split('_').map(Number);
    for (const [from, len, start] of rows[r - first] || []) if (q >= from && q < from + len) return start + q - from;
    return -1;
  };
  // "+3_4"나 "3.0_4"처럼 같은 칸을 다르게 적은 이름은 받지 않는다
  const has = (cell) => /^(0|-?[1-9]\d*)_(0|-?[1-9]\d*)$/.test(cell) && index(cell) >= 0;
  const level = (cell) => (has(cell) ? bytes[base + index(cell)] : null);

  // 이어진 구간끼리 묶어서 땅덩어리(육지, 섬)를 가른다. 바로 윗줄에서는 같은 열과 한 칸 왼쪽 열이 이웃이다
  const runOf = (q, r) => (rows[r - first] || []).find(([from, len]) => q >= from && q < from + len);
  const parent = new Map();
  const root = (run) => {
    let top = run;
    while (parent.has(top)) top = parent.get(top);
    if (top !== run) parent.set(run, top); // 다음에는 바로 찾는다
    return top;
  };
  rows.forEach((row, i) => {
    for (const run of row) {
      for (const up of rows[i + 1] || []) {
        if (up[0] > run[0] + run[1] - 1 || up[0] + up[1] - 1 < run[0] - 1) continue;
        const [a, b] = [root(run), root(up)];
        if (a !== b) parent.set(a, b);
      }
    }
  });
  // 바다와 닿은 칸인지
  const open = (q, r) => STEPS.some(([i, j]) => !runOf(q + i, r + j));
  let shore = null;
  const coasts = () => (shore ||= rows.flatMap((row, i) => row.flatMap(([from, len]) => {
    const out = [];
    for (let q = from; q < from + len; q++) if (open(q, first + i)) out.push(`${q}_${first + i}`);
    return out;
  })));
  return {
    size,
    has,
    level,
    mass: (cell) => (has(cell) ? root(runOf(...cell.split('_').map(Number)))[2] : null), // 같은 땅덩어리면 같은 번호
    coast: (cell) => has(cell) && open(...cell.split('_').map(Number)),
    coasts,
    basePrice: (cell) => (has(cell) ? levelPrice(level(cell)) : null),
    // 화면에 보이는 네모 안의 칸들
    inRow: (r) => (rows[r - first] || []).map(([q, len]) => [q, q + len - 1]),
  };
}
