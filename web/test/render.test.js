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
  globalThis.location = { search: '?dev=a', origin: 'https://economy.texaschess.kr' };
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

test('나라 화면의 하루 인구 변화는 다스리는 칸의 주택까지 쳐서 정산과 같다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  const growth = async () => Number((await draw('Nation', view(g, 'a'))).replace(/<[^>]*>/g, '').match(/하루 변화\s*\+([\d.]+)%/)[1]);
  const before = await growth();
  g.run("UPDATE cells SET houses = 2 WHERE owner = 'a'");
  assert.ok(Math.abs((await growth()) - before - 0.2) < 0.02, `${before} -> ${await growth()}`);
});

test('정지된 사람이 기록을 지우려 하면 정지가 이어진다고 먼저 알려 준다', async () => {
  const g = newGame({ limitsFrom: 0, namesFrom: 0 });
  join(g, 'a', HOME);
  assert.doesNotMatch(await draw('Settings', view(g, 'a')), /정지/);
  g.do('boss', 'adminSuspend', { admin: true, id: 'a', days: 3, reason: '시험' });
  assert.match(await draw('Settings', view(g, 'a')), /다시 가입해도 정지가 끝날 때까지 이어져요/);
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

test('경제 화면은 지수마다 지금 점수와 내일 점수를 보여 주고, 내일 30점 아래면 위험이라고 적는다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  const { indices: start, policy } = g.do('a', 'me').nation;
  g.set('a', { ix: { ...start, food: 31 }, policy: { ...policy, budgets: { ...policy.budgets, farm: 0 } } });
  const game = view(g, 'a');
  const { indices, forecast } = game.me.nation;
  assert.ok(forecast.indices.food < 30, '농업 예산이 없어서 식량만 내일 30 아래로 떨어진다');
  const html = (await draw('Economy', game)).replaceAll('<!-- -->', '');
  assert.match(html, new RegExp(`행복</span><b class="good">${indices.happy} → ${Math.round(forecast.indices.happy * 10) / 10}</b>`));
  assert.match(html, /<li class="danger"><span>식량 <em>위험<\/em><\/span><b class="bad">31 → /);
  assert.equal(html.match(/<em>위험<\/em>/g).length, 1);
});

test('세금 설명 옆에 그 세금이 움직이는 지수의 지금 점수가 나온다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  const game = view(g, 'a');
  const { happy, econ } = game.me.nation.indices;
  const html = (await draw('Economy', game)).replaceAll('<!-- -->', '');
  assert.match(html, new RegExp(`20%를 넘으면 행복이 떨어져요. 지금 행복 ${happy}점이에요.`));
  assert.match(html, new RegExp(`15%를 넘으면 경제가 떨어져요. 지금 경제 ${econ}점이에요.`));
  assert.match(html, new RegExp(`행복이 떨어지고 물가가 올라요. 지금 행복 ${happy}점이에요.`));
  assert.match(html, /내 땅을 살 때 받아요<\/small>/, '관세는 지수를 움직이지 않는다');
});

// 동맹과 무역 협정을 맺고, 불가침은 답을 기다리는 두 나라. c는 땅이 가장 넓지만 관계가 없다
function friends() {
  const g = newGame();
  join(g, 'a', HOME); join(g, 'b', step(2)); join(g, 'c', step(8));
  give(g, 'c', step(9), step(10)); give(g, 'b', step(3));
  for (const kind of ['ally', 'trade']) {
    g.do('a', 'propose', { kind, to: 'b' });
    g.do('b', 'answerTreaty', { id: g.do('b', 'me').treaties.offers[0].id, accept: true });
  }
  g.do('a', 'propose', { kind: 'nap', to: 'b', days: 5 });
  return g;
}
const tags = (html) => [...html.matchAll(/<span class="tag( \w+)?">([^<]+)<\/span>/g)].map((m) => m[2]);

test('나라 목록은 관계가 있는 나라를 먼저, 이름표와 함께 보여 준다', async () => {
  const html = await draw('Diplomacy', view(friends(), 'a'));
  assert.ok(html.indexOf('b_나라') < html.indexOf('c_나라'), '땅이 좁아도 관계가 있으면 위에 온다');
  assert.deepEqual(tags(html), ['동맹', '무역 협정', '답 기다림']);
});

test('나라 보기는 우리나라와의 관계를 기간과 함께 보여 주고, 맺은 조약에는 제안하기 버튼이 없다', async () => {
  const g = friends();
  const { Relations, Propose } = await vite.ssrLoadModule('/src/components/Diplomacy.jsx');
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const part = (C, id) => renderToString(React.createElement(Game.Provider, { value: view(g, 'a') }, React.createElement(C, { n: g.do('a', 'nation', { id }) })));
  const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text(part(Relations, 'b')), /우리나라와의 관계 동맹 방금부터 무역 협정 방금부터 답 기다림 불가침/);
  assert.match(part(Relations, 'c'), /아직 맺은 관계가 없어요/);
  const b = part(Propose, 'b');
  assert.equal(b.match(/맺었어요/g).length, 2);
  assert.match(b, /답을 기다려요/);
  assert.doesNotMatch(b, /제안하기|<input/);
  assert.equal(part(Propose, 'c').match(/제안하기/g).length, 3);
});

test('다른 나라 칸을 누르면 주인 이름 옆에 관계 이름표가 붙는다', async () => {
  const g = friends();
  const { Theirs } = await vite.ssrLoadModule('/src/components/Cell.jsx');
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const cell = (at) => { const info = g.do('a', 'cell', { cell: at }); return renderToString(React.createElement(Game.Provider, { value: view(g, 'a') }, React.createElement(Theirs, { info, row: info.row }))); };
  assert.deepEqual(tags(cell(step(3))), ['동맹', '무역 협정', '답 기다림']);
  assert.deepEqual(tags(cell(step(9))), []);
});

test('규칙 숫자를 바꾸면 화면에 적힌 숫자도 모두 따라 바뀐다', async () => {
  const g = newGame();
  join(g, 'a', HOME); join(g, 'b', step(2));
  give(g, 'a', step(1));
  g.nextDay(8);
  const to = { studyPay: 130, studyHours: 9, farmCost: 250, portCost: 450, farmIncome: 13, factoryIncome: 37, upkeep: 0.02, depositRate: 0.006, depositCap: 20000, sellBack: 0.55, demolishBack: 0.1, soldierUpkeep: 0.35, supplyCost: 0.7, maxShare: 0.45, clanSize: 13, clanGrant: 700, timesB: 4, rateB: 0.013 };
  g.setMeta('rules', JSON.stringify([{ id: 1, from: 0, set: to }]));
  applyQuotes(g, STOCKS.map((s) => ({ id: s.id, raw: 100, time: g.now - HOUR, prev: 90 })), g.now);
  g.do('a', 'declare', { to: 'b' });
  const has = async (name, ...list) => { const html = (await draw(name, view(g, 'a'))).replaceAll('<!-- -->', ''); for (const t of list) assert.match(html, t, name); };
  await has('Nation', /1시간 공부하면 130 TD/, /하루 9시간까지/, /하루 0\.35 TD/);
  await has('Bank', /이자 0\.6%/, /20,000 TD까지만/, /1\.30%/);
  await has('Clan', /클랜은 13명까지/);
  await has('Help', /1시간 공부하면 130 TD/, /하루 9시간까지/, /450 TD로 항구/);
  g.do('a', 'clanCreate', { name: '텍사스' });
  await has('Clan', /1 \/ 13/, /700 TD까지/);
  await has('War', /1배에 필요한 예산/);
  const { Mine } = await vite.ssrLoadModule('/src/components/Cell.jsx');
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const game = view(g, 'a');
  const info = g.do('a', 'cell', { cell: step(1) });
  const html = renderToString(React.createElement(Game.Provider, { value: game }, React.createElement(Mine, { info, row: game.me.cells.find((c) => c.cell === step(1)) }))).replaceAll('<!-- -->', '');
  for (const t of [/하루 13 TD/, /하루 37 TD/, /250 TD에 짓기/, /하루 유지비 5 TD/]) assert.match(html, t);
});

// ---------- 출석, 초대, 이벤트 ----------

const plain = (html) => html.replaceAll('<!-- -->', '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('출석 달력에 출석한 날과 받은 보상, 이어 가면 받을 보상이 보인다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.do('a', 'playAgree', { on: true });
  for (let i = 0; i < 3; i++) { const s = g.now; g.now += HOUR; g.do('a', 'sync', { logs: [{ id: `c${i}`, end: g.now, segs: [['s', s, g.now]] }] }); if (i < 2) { g.nextDay(); g.now += 5 * HOUR; } }
  const html = await draw('Attend', view(g, 'a'));
  assert.match(plain(html), /3일 연속/);
  assert.match(plain(html), /2026년 12월/);
  assert.equal(html.match(/class="day came/g).length, 3);
  assert.match(html, /12월 24일, 출석, 100 TD 받음/);
  assert.match(html, /12월 28일, 이어 가면 300 TD/);
});

test('동의하기 전에는 무엇을 왜 저장하는지 알려 주고 동의를 받는다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  for (const name of ['Attend', 'Invite']) {
    const html = plain(await draw(name, view(g, 'a')));
    for (const t of [/출석한 날/, /누구의 초대로/, /동의하지 않아도/, /동의하고 시작하기/]) assert.match(html, t);
    assert.doesNotMatch(html, /초대 링크 만들기/);
  }
  assert.doesNotMatch(plain(await draw('Settings', view(g, 'a'))), /동의 거두기/);
  g.do('a', 'playAgree', { on: true });
  assert.match(plain(await draw('Settings', view(g, 'a'))), /동의 거두기/);
});

test('친구 초대에 링크와 초대한 친구가 보인다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.do('a', 'playAgree', { on: true });
  g.do('a', 'inviteCode');
  g.do('b', 'register', { nick: '친구나라', invite: g.nation('a').invite, play: true });
  const html = plain(await draw('Invite', view(g, 'a')));
  assert.match(html, /500 TD/);
  assert.match(html, /친구나라 아직 3시간이 안 됐어요/);
});

test('클랜 목록에서 인원과 클랜원이 보이고, 신청할 수 있을 때만 가입 신청 버튼이 나온다', async () => {
  const g = newGame();
  const ids = Array.from({ length: 11 }, (_, i) => `p${i}`);
  ids.forEach((u, i) => join(g, u, step(i * 2)));
  g.do('p0', 'clanCreate', { name: '큰별' });
  g.do('p8', 'clanCreate', { name: '작은별' });
  const { ClanRows } = await vite.ssrLoadModule('/src/components/Clan.jsx');
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const rows = (uid, more = {}) => {
    const game = view(g, uid);
    Object.assign(game.me, more);
    const html = renderToString(React.createElement(Game.Provider, { value: game }, React.createElement(ClanRows, { list: g.do(uid, 'clans').list, onJoin() {} })));
    assert.doesNotMatch(html, /NaN|undefined|\[object/);
    return html.replace(/<!-- -->/g, '');
  };
  const joins = (html) => html.split('가입 신청</button>').length - 1;

  const free = rows('p9');
  assert.equal(joins(free), 2);
  assert.match(free, /큰별/);
  assert.match(free, /1\/8명/);
  assert.match(free, /p0_나라/);

  assert.equal(joins(rows('p0')), 0, '이미 클랜이 있으면 보기만 한다');
  assert.match(rows('p0'), /내 클랜/);
  g.do('p9', 'clanJoin', { id: g.do('p9', 'clans').list[0].id });
  assert.equal(joins(rows('p9')), 0, '한 번에 한 곳만 신청한다');
  assert.match(rows('p9'), /신청함/);
  assert.equal(joins(rows('p10', { suspended: { until: g.now + DAY } })), 0, '정지 중에는 보기만 한다');
  assert.equal(joins(rows('p10', { pause: { from: g.now - 1, until: g.now + DAY, reason: '시험' } })), 0, '점검 중에는 보기만 한다');
  assert.equal(joins(rows('p10', { pause: { from: g.now + 1, until: g.now + DAY, reason: '시험' } })), 2, '점검 전에는 신청할 수 있다');

  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('p10', 'p8', 0, 0, 'on')");
  const { code } = g.do('p0', 'me').clan.mine;
  for (const u of ids.slice(1, 8)) { g.do(u, 'clanJoin', { code }); g.do('p0', 'clanAnswer', { id: u, accept: true }); }
  const none = rows('p10');
  assert.equal(joins(none), 0);
  assert.match(none, /8\/8명/);
  assert.match(none, /자리가 없어요/);
  assert.match(none, /전쟁 중인 나라가 있어서/);

  g.do('p7', 'clanLeave');
  assert.equal(joins(rows('p7')), 0, '나온 지 24시간이 안 되면 보기만 한다');
  const left = await draw('Clan', view(g, 'p7'));
  assert.match(left, /24시간/);
  assert.match(left, /클랜 목록/);
});
