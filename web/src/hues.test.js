import test from 'node:test';
import assert from 'node:assert/strict';
import { clanCells, gap, spreadHues, MIN_GAP } from './hues.js';
import { HOME, step } from '../../worker/test/helper.js';

// HOME과 step(1) 둘 다와 붙은 칸
const up = (cell) => { const [q, r] = cell.split('_').map(Number); return `${q}_${r + 1}`; };
// 칸 목록과 주인 색으로 지도 자료를 만든다
const worldOf = (owners, cells) => ({ owners: Object.fromEntries(Object.entries(owners).map(([id, hue]) => [id, { nick: id, hue, capital: null, clan: null }])), cells: cells.map(([cell, owner]) => [cell, owner, 0, 0, 0, 0, null, null, 0]) });

test('색 차이는 색상환을 한 바퀴 돌아서도 잰다', () => {
  assert.equal(gap(30, 330), 60);
  assert.equal(gap(100, 140), 40);
});

test('붙어 있는 나라끼리 색이 비슷하면 지도에서는 멀리 떨어진 색으로 바꾼다', () => {
  const w = worldOf({ a: 100, b: 110 }, [[HOME, 'a'], [step(1), 'b']]);
  const out = spreadHues(w, 'a');
  assert.equal(out.owners.a.hue, 100, '내 나라 색은 그대로다');
  assert.ok(gap(out.owners.a.hue, out.owners.b.hue) >= MIN_GAP, `${out.owners.b.hue}`);
  assert.equal(w.owners.b.hue, 110, '받은 자료는 건드리지 않는다');
});

test('떨어져 있는 나라는 색이 비슷해도 그대로 둔다', () => {
  const w = worldOf({ a: 100, b: 110 }, [[HOME, 'a'], [step(5), 'b']]);
  assert.deepEqual(spreadHues(w, 'a').owners, w.owners);
});

test('셋이 서로 붙어 있어도 모두 구분되는 색이 되고, 빨강(전쟁 표시)은 쓰지 않는다', () => {
  const w = worldOf({ a: 200, b: 205, c: 210 }, [[HOME, 'a'], [step(1), 'b'], [up(HOME), 'c']]);
  const h = spreadHues(w, 'a').owners;
  for (const [x, y] of [['a', 'b'], ['a', 'c'], ['b', 'c']]) assert.ok(gap(h[x].hue, h[y].hue) >= MIN_GAP, `${x}:${h[x].hue} ${y}:${h[y].hue}`);
  for (const k of ['a', 'b', 'c']) assert.ok(h[k].hue >= 20 && h[k].hue <= 340);
});

const clanWorld = (cells) => {
  const w = worldOf({ a: 100, b: 200, c: 300 }, cells);
  for (const k of ['a', 'b']) w.owners[k].clan = { id: 7, name: '별' };
  return w;
};

test('같은 클랜끼리 붙어 있으면 그 땅을 한 덩어리로 묶는다', () => {
  const w = clanWorld([[HOME, 'a'], [step(1), 'b'], [step(2), 'c']]);
  assert.deepEqual(clanCells(w).map((x) => x.sort()), [[HOME, step(1)].sort()]);
});

test('같은 클랜이어도 서로 떨어져 있으면 테두리를 그리지 않는다', () => {
  assert.deepEqual(clanCells(clanWorld([[HOME, 'a'], [step(8), 'b']])), []);
});

test('클랜원과 붙은 덩어리만 묶고, 떨어진 땅은 뺀다', () => {
  const w = clanWorld([[HOME, 'a'], [step(1), 'b'], [step(8), 'a'], [step(9), 'a']]);
  assert.deepEqual(clanCells(w).map((x) => x.sort()), [[HOME, step(1)].sort()]);
});
