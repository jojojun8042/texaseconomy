// 진짜 규칙으로 만든 나라들을 모든 메뉴 화면에 넣어 그려 본다. 화면이 멈추거나 'NaN', 'undefined'가 보이면 안 된다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { DAY, give, HOME, HOUR, join, kst, land, newGame, step } from '../../worker/test/helper.js';
import { applyQuotes } from '../../worker/src/stocks.js';
import { STOCKS } from '../../shared/stocks.js';

let vite;
before(async () => {
  globalThis.location = { search: '?dev=a' };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

async function draw(name, game, props = {}) {
  const { default: Panel } = await vite.ssrLoadModule(`/src/components/${name}.jsx`);
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const html = renderToString(React.createElement(Game.Provider, { value: game }, React.createElement(Panel, props)));
  assert.ok(html.length > 50, `${name}이 비어 있다`);
  assert.doesNotMatch(html, /NaN|undefined|Infinity|\[object/, name);
  return html;
}
const view = (g, uid) => ({ me: g.do(uid, 'me'), world: g.do(uid, 'world'), land, way: () => false, setSea() {}, now: g.now, act() {}, go() {}, show() {}, openNation() {}, choose() {}, sync() {}, toast() {} });
const PANELS = ['Nation', 'Economy', 'Land', 'Stock', 'Bank', 'Diplomacy', 'War', 'Clan', 'Ranking', 'Settings'];

test('막 시작한 나라의 모든 화면', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  for (const name of PANELS) await draw(name, view(g, 'a'));
});

test('전쟁, 대출, 조약, 주식, 클랜이 다 있는 나라의 모든 화면', async () => {
  const g = newGame();
  join(g, 'a', HOME); join(g, 'b', step(2)); join(g, 'c', step(8));
  give(g, 'a', step(1), step(-1)); give(g, 'b', step(3));
  for (const u of 'abc') g.set(u, { treasury: 9000 });
  g.nextDay(8);
  applyQuotes(g, STOCKS.map((s) => ({ id: s.id, raw: 100, time: g.now - HOUR, prev: 90 })), g.now);
  g.do('a', 'order', { id: 'KRX:005930', side: 'buy', qty: 2 });
  g.now += HOUR;
  applyQuotes(g, STOCKS.map((s) => ({ id: s.id, raw: 101, time: g.now - 1, prev: 100 })), g.now);
  g.do('a', 'order', { id: 'KRX:069500', side: 'buy', qty: 2 });
  g.do('a', 'borrow', { amount: 50, days: 14 });
  g.do('a', 'clanCreate', { name: '텍사스' });
  g.do('c', 'clanJoin', { code: g.do('a', 'me').clan.mine.code });
  g.do('a', 'propose', { kind: 'nap', to: 'c', days: 5 });
  g.do('c', 'answerTreaty', { id: g.do('c', 'me').treaties.offers[0].id, accept: true });
  g.do('c', 'propose', { kind: 'trade', to: 'a' });
  g.do('c', 'offerLoan', { to: 'a', amount: 100, rate: 1, days: 5, cells: [step(-1)] });
  g.do('a', 'soldiers', { n: 50 }); g.do('b', 'soldiers', { n: 90 });
  g.do('b', 'declare', { to: 'a' });
  const soon = view(g, 'a');
  for (const name of PANELS) await draw(name, soon);
  const stock = await draw('Stock', soon);
  assert.match(stock, /종가/);
  assert.match(stock, /금융위원회/, '자료를 준 곳을 적는다');
  assert.doesNotMatch(stock, /미국|Google|환율/);
  g.nextDay(2);
  g.do('b', 'warPlan', { war: soon.me.wars[0].id, attack: 90, defend: 0, budget: 45, wish: [] });
  g.do('a', 'warPlan', { war: soon.me.wars[0].id, attack: 0, defend: 50, budget: 25, wish: [] });
  g.nextDay();
  const war = g.do('b', 'me').wars[0];
  assert.ok(war.held.length);
  g.do('b', 'peaceOffer', { war: war.id, terms: { take: war.held, give: [], money: 100, vassal: 'you', vassalDays: 7, nap: 3 } });
  for (const u of 'abc') for (const name of PANELS) await draw(name, view(g, u));
  assert.match(await draw('War', view(g, 'a')), /받은 종전안/);
  assert.match(await draw('Nation', view(g, 'a'), { first: 'alerts' }), /점령당했어요/);
  await draw('Nation', view(g, 'a'), { first: 'records' });
  g.do('a', 'peaceAnswer', { id: g.do('a', 'me').wars[0].offers[0].id, accept: true });
  assert.match(await draw('Diplomacy', { ...view(g, 'a') }), /나라 목록/);
  assert.equal(g.now > kst('2026-12-22T00:00:00') + 8 * DAY, true);
});

test('국고 내역은 소수점 아래 없이 보이고, 저장된 돈은 그대로다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.pay('a', 1.67, '공부 1분', g.now);
  g.pay('a', -0.5, '유지비', g.now);
  const html = await draw('Nation', view(g, 'a'), { first: 'records' });
  assert.match(html, />\+1<small>1,001</);
  assert.match(html, />1 TD 미만<small>1,001</);
  assert.doesNotMatch(html, /\d\.\d/);
  assert.equal(g.nation('a').treasury.toFixed(2), '1001.17');
});

test('설정 화면에 앱 설치 버튼이 있고, 앱으로 열면 버튼 대신 안내가 나온다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  const site = await draw('Settings', view(g, 'a'));
  assert.match(site, /앱으로 설치하기/);
  const { matchMedia } = window;
  window.matchMedia = (q) => ({ matches: q === '(display-mode: standalone)' });
  try {
    const app = await draw('Settings', view(g, 'a'));
    assert.doesNotMatch(app, /앱으로 설치하기/);
    assert.match(app, /앱으로 설치했어요/);
  } finally {
    window.matchMedia = matchMedia;
  }
});
