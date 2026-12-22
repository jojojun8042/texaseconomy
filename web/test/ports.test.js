// 항구 화면: 배로 갈 수 있는 칸을 서버와 똑같이 고르는지, 짓기와 빌리기 화면이 맞게 나오는지 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { HOME, give, join, land, newGame } from '../../worker/test/helper.js';
import { gridDisk, gridDistance, latLngToCell } from '../../shared/hex.js';
import { LANDMARKS } from '../../shared/landmarks.js';

let vite;
before(async () => {
  globalThis.location = { search: '?dev=a' };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

const shore = (lat, lng) => { const at = latLngToCell(lat, lng); return land.coasts().map((c) => [gridDistance(c, at), c]).sort((a, b) => a[0] - b[0])[0][1]; };
const EAST = shore(37.2767, 129.326);
const ISLE = shore(37.4771, 130.8104);
const HARBOR = LANDMARKS.find((l) => l.name === '인천항').cell;

async function draw(file, name, g, uid, props) {
  const { [name]: Part } = await vite.ssrLoadModule(`/src/components/${file}.jsx`);
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const { seawayFor } = await vite.ssrLoadModule('/src/sea.js');
  const [me, world] = [g.do(uid, 'me'), g.do(uid, 'world')];
  const game = { me, world, land, way: seawayFor(land, me, world), now: g.now, act() {}, go() {}, show() {}, openNation() {}, choose() {}, toast() {}, setSea() {} };
  const html = renderToString(React.createElement(Game.Provider, { value: game }, React.createElement(Part, props)));
  assert.doesNotMatch(html, /NaN|undefined|Infinity|\[object/, name);
  return html.replaceAll('<!-- -->', '');
}
const cellProps = (g, uid, cell) => { const info = g.do(uid, 'cell', { cell }); return { cell, info, row: info.row }; };
function nations() {
  const g = newGame();
  join(g, 'a', HOME); join(g, 'b', EAST); join(g, 'c', HARBOR);
  for (const u of 'abc') g.set(u, { treasury: 5000 });
  return g;
}

test('화면이 고른 배로 갈 수 있는 칸을 서버도 받아 준다', async () => {
  const { seawayFor, seaTargets } = await vite.ssrLoadModule('/src/sea.js');
  const g = nations();
  const look = (uid) => { const [me, world] = [g.do(uid, 'me'), g.do(uid, 'world')]; return [seawayFor(land, me, world), seaTargets(land, me, world)]; };
  assert.deepEqual(look('b')[1], []);
  g.do('b', 'build', { cell: EAST, kind: 'port' });
  const [way, targets] = look('b');
  assert.ok(way(ISLE) && targets.includes(ISLE));
  assert.ok(targets.every((c) => land.mass(c) !== land.mass(EAST)));
  assert.equal(look('a')[0](ISLE), false);
  g.do('a', 'portAsk', { to: 'b', days: 3, fee: 0 });
  g.do('b', 'portAnswer', { id: g.do('b', 'me').ports.offers[0].id, accept: true });
  assert.equal(look('a')[0](ISLE), true);
  g.do('a', 'buyLand', { cell: ISLE });
  assert.ok(!look('b')[1].includes(ISLE), '팔지 않는 남의 땅은 표시하지 않는다');
  g.do('a', 'sell', { cell: ISLE, price: land.basePrice(ISLE) });
  assert.ok(look('b')[1].includes(ISLE), '팔려고 내놓은 땅은 표시한다');
});

test('항구는 바닷가 칸에서만 짓기 목록에 나온다', async () => {
  const g = nations();
  assert.doesNotMatch(await draw('Cell', 'Mine', g, 'a', cellProps(g, 'a', HOME)), /항구/);
  assert.match(await draw('Cell', 'Mine', g, 'b', cellProps(g, 'b', EAST)), /<b>항구<\/b>.*400 TD에 짓기/s);
  const harbor = await draw('Cell', 'Mine', g, 'c', cellProps(g, 'c', HARBOR));
  assert.match(harbor, /항구만 지을 수 있어요/);
  assert.doesNotMatch(harbor, /농장/);
  g.do('b', 'build', { cell: EAST, kind: 'port' });
  assert.match(await draw('Cell', 'Mine', g, 'b', cellProps(g, 'b', EAST)), /배로 갈 수 있는 곳 보기/);
});

test('건물마다 짓기 전에 하루 유지비가 보인다', async () => {
  const g = nations();
  const upkeeps = (html) => [...html.matchAll(/<b>([^<]+)<\/b><small>.*?하루 유지비 ([^<]+)</g)].map((m) => [m[1], m[2]]);
  const html = await draw('Cell', 'Mine', g, 'b', cellProps(g, 'b', EAST));
  assert.deepEqual(upkeeps(html), [['농장', '2 TD'], ['공장', '5 TD'], ['주택', '3 TD'], ['요새', '4 TD'], ['항구', '4 TD']]);
  assert.match(html, /유지비는 매일 새벽 5시 정산 때 국고에서 나가요/);
});

test('빈 칸은 왜 못 사는지, 배로 건너가는 칸인지 알려 준다', async () => {
  const g = nations();
  const buy = (uid, cell) => draw('Cell', 'Buy', g, uid, { info: g.do(uid, 'cell', { cell }) });
  const inside = gridDisk(ISLE, 6).find((x) => land.has(x) && !land.coast(x));
  assert.match(await buy('b', ISLE), /항구가 있어야/);
  assert.match(await buy('b', shore(36.7, 129.47)), /붙은 칸만/);
  g.do('b', 'build', { cell: EAST, kind: 'port' });
  assert.match(await buy('b', ISLE), /배로 건너가서/);
  assert.match(await buy('b', inside), /바닷가 칸부터/);
  assert.match(await buy('b', shore(33.562, 126.7662)), /300칸/);
});

test('다른 나라 항구를 부탁하고, 받은 부탁과 빌린 항구를 본다', async () => {
  const g = nations();
  const card = () => draw('Diplomacy', 'PortAsk', g, 'a', { n: g.do('a', 'nation', { id: 'b' }) });
  assert.equal(await card(), '', '항구가 없는 나라에는 나오지 않는다');
  g.do('b', 'build', { cell: EAST, kind: 'port' });
  assert.match(await card(), /부탁하기/);
  g.do('a', 'portAsk', { to: 'b', days: 3, fee: 20 });
  assert.match(await card(), /답을 기다리는/);
  assert.match(await draw('Diplomacy', 'Treaties', g, 'b', {}), /항구를 3일 동안 빌려 달라고 했어요.*20 TD.*빌려주기/s);
  g.do('b', 'portAnswer', { id: g.do('b', 'me').ports.offers[0].id, accept: true });
  assert.match(await card(), /빌려 쓰고 있어요/);
  assert.match(await draw('Diplomacy', 'Treaties', g, 'a', {}), /빌린 항구/);
  assert.match(await draw('Diplomacy', 'Treaties', g, 'b', {}), /빌려준 항구/);
});

test('지도와 게임 방법에 항구가 있다', async () => {
  const { SHAPES } = await vite.ssrLoadModule('/src/components/Icon.jsx');
  const { BUILDING_ICONS } = await vite.ssrLoadModule('/src/mapStyle.js');
  assert.ok(SHAPES.port);
  assert.ok(BUILDING_ICONS.includes('port'));
  assert.match(await draw('Help', 'default', nations(), 'a', {}), /항구/);
});
