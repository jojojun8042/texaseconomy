// 진짜 규칙으로 만든 나라들을 관리자 화면에 넣어 그려 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { DAY, give, HOME, HOUR, join, newGame, step, T0 } from '../../worker/test/helper.js';

let vite;
before(async () => {
  globalThis.location = { search: '?dev=boss' };
  globalThis.window = { matchMedia: () => ({ matches: false }), location: { search: '' } };
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

async function draw(file, name, props) {
  const html = renderToString(React.createElement((await vite.ssrLoadModule(`/src/components/${file}.jsx`))[name], props)).replaceAll('<!-- -->', '');
  assert.doesNotMatch(html, /NaN|undefined|Infinity|\[object/, name);
  return html;
}
function world(opts) {
  const g = newGame(opts);
  join(g, 'a', HOME, '가나라'); join(g, 'b', step(8), '나나라'); g.do('c', 'register', { nick: '아직없음' });
  give(g, 'a', step(1));
  g.now = T0 + 6 * HOUR;
  g.do('a', 'sync', { logs: [{ id: 'x', end: g.now, segs: [['s', T0, g.now]] }] });
  g.boss = (op, body = {}) => g.do('boss', op, { admin: true, ...body });
  return g;
}

test('한눈에 보기: 모든 나라와 수상한 기록이 보인다', async () => {
  const g = world({ limitsFrom: 0, namesFrom: 0 });
  g.boss('adminSuspend', { id: 'b', days: 3, reason: '시험' });
  const html = await draw('Admin', 'Home', { data: g.boss('adminHome'), onOpen() {} });
  for (const t of ['가나라', '나나라', '아직없음', '연속 5시간 30분', '정지', '마지막 정산']) assert.ok(html.includes(t), t);
});

test('나라 하나의 모든 탭이 그려진다. 막 가입한 나라와 전쟁 중인 나라도', async () => {
  const g = world({ limitsFrom: 0, namesFrom: 0 });
  g.nextDay(8);
  g.do('a', 'deposit', { amount: 10 });
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('a', 'b', 0, 0, 'on')");
  g.boss('adminEdit', { id: 'a', reason: '보상', changes: { treasury: { from: g.boss('adminNation', { id: 'a' }).values.treasury, to: 5000 } } });
  for (const id of 'abc') for (const tab of ['info', 'edit', 'land', 'stop']) await draw('AdminNation', 'default', { d: g.boss('adminNation', { id }), first: tab, act() {}, onBack() {} });
  const html = await draw('AdminNation', 'default', { d: g.boss('adminNation', { id: 'a' }), act() {}, onBack() {} });
  assert.match(html, /나나라/); assert.match(html, /운영자 조정: 보상/); assert.match(html, /6시간/);
});

test('약관이 바뀌기 전에는 왜 줄일 수 없는지 알려 주고, 정지는 누를 수 없다', async () => {
  const g = world({});
  const d = g.boss('adminNation', { id: 'a' });
  assert.match(await draw('AdminNation', 'default', { d, first: 'edit', act() {}, onBack() {} }), /이로운 쪽으로만/);
  const stop = await draw('AdminNation', 'default', { d, first: 'stop', act() {}, onBack() {} });
  assert.match(stop, /이용약관/);
  assert.doesNotMatch(stop, /정지하기/);
  const own = g.do('a', 'adminNation', { admin: true, id: 'a' });
  assert.doesNotMatch(await draw('AdminNation', 'default', { d: own, first: 'edit', act() {}, onBack() {} }), /이로운 쪽으로만/);
});

test('확인 창은 바꾸기 전과 뒤를 보여 주고, 되돌릴 수 없으면 이름을 적게 한다', async () => {
  const ask = { title: '값 바꾸기', lines: [['국고', '1,000 TD', '1,500 TD']], notes: ['알림이 가요.'], button: '바꾸기', op: 'adminEdit', body: {} };
  const html = await draw('AdminNation', 'Confirm', { ask, onYes() {}, onClose() {} });
  assert.match(html, /1,000 TD.*1,500 TD/); assert.doesNotMatch(html, /그대로 적어/);
  const hard = await draw('AdminNation', 'Confirm', { ask: { ...ask, confirm: '가나라' }, onYes() {}, onClose() {} });
  assert.match(hard, /그대로 적어/); assert.match(hard, /disabled/);
});

test('기록과 알림 화면', async () => {
  const g = world({ limitsFrom: 0, namesFrom: 0 });
  assert.match(await draw('Admin', 'Log', { data: g.boss('adminHome'), onOpen() {} }), /아직/);
  g.boss('adminAlert', { id: null, text: '점검해요.' });
  g.boss('adminLand', { id: 'a', kind: 'give', cells: [step(2)], reason: '보상' });
  const html = await draw('Admin', 'Log', { data: g.boss('adminHome'), onOpen() {} });
  assert.match(html, /모두에게 알림: 점검해요/); assert.match(html, /가나라/); assert.match(html, /보상/);
  await draw('Admin', 'Send', { data: g.boss('adminHome'), act() {} });
});

test('정지된 사람에게 언제까지인지와 이유를 알려 준다', async () => {
  const { haltText } = await vite.ssrLoadModule('/src/util.js');
  assert.match(haltText({ until: T0 + 3 * DAY, reason: '꾸민 기록', forever: false }), /^이용이 정지됐어요\. 12\. 25\. 오전 10:00까지예요\. 이유: 꾸민 기록/);
  assert.match(haltText({ until: 9e15, reason: 'x', forever: true }), /영구 정지예요/);
});

// ---------- 2차: 관계와 거래 ----------

const KINDS = ['treaties', 'wars', 'vassals', 'ports', 'clans', 'loans', 'orders'];
function deals(opts) {
  const g = world({ namesFrom: 0, ...opts });
  g.do('a', 'propose', { kind: 'ally', to: 'b' });
  g.do('b', 'answerTreaty', { id: 1, accept: true });
  g.do('a', 'clanCreate', { name: '첫클랜' });
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('a', 'b', 0, 0, 'on')");
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('b', 'a', ?)", g.now + 9 * DAY);
  g.run("INSERT INTO port_passes (uid, owner, days, fee, state, at, ends_at) VALUES ('b', 'a', 7, 50, 'on', 0, ?)", g.now + DAY);
  g.run("INSERT INTO loans (uid, amount, rate, days, state, at, due_at) VALUES ('a', 1e6, 0.01, 7, 'on', 0, ?), ('b', 100, 0.01, 7, 'on', 0, ?)", g.now + DAY, g.now + DAY);
  g.run("INSERT INTO loans (uid, lender, amount, rate, days, state, at, due_at) VALUES ('b', 'a', 200, 0.01, 7, 'on', 0, ?)", g.now + DAY);
  g.run("INSERT INTO stock_orders (uid, id, side, qty, at, day, hold, state) VALUES ('a', 'KRX:005930', 'buy', 2, ?, '2026-12-22', 300, 'wait')", g.now);
  return g;
}
const dealsHtml = (g, kind, more = {}) => draw('AdminDeals', 'default', { data: g.boss('adminDeals'), first: kind, act() {}, ...more });

test('관계와 거래: 일곱 가지가 모두 그려지고, 비어 있어도 괜찮다', async () => {
  const g = deals();
  const text = { treaties: '동맹', wars: '전쟁 중', vassals: '속국', ports: '항구', clans: '첫클랜', loans: '은행', orders: '삼성전자' };
  for (const kind of KINDS) {
    const html = await dealsHtml(g, kind);
    assert.ok(html.includes(text[kind]), kind);
    assert.ok(html.includes('가나라'), kind);
    await dealsHtml(world(), kind);
  }
});

test('약관에 적히기 전에는 손해 볼 수 있는 일을 누를 수 없고, 까닭이 보인다', async () => {
  const button = (html, name) => html.match(new RegExp(`<button[^>]*>${name}</button>`))?.[0] || assert.fail(`${name} 버튼이 없어요`);
  for (const [kind, name] of [['treaties', '조약 끝내기'], ['wars', '무효로 끝내기'], ['vassals', '속국 풀기'], ['ports', '빌린 기간 끝내기'], ['clans', '해산하기'], ['orders', '주문 취소하기']]) {
    const html = await dealsHtml(deals(), kind);
    assert.match(button(html, name), /disabled/, name);
    assert.match(html, /이용약관에 적힌 뒤/, name);
    assert.doesNotMatch(button(await dealsHtml(deals({ dealsFrom: 0 }), kind), name), /disabled/, name);
  }
  assert.doesNotMatch(button(await dealsHtml(deals(), 'clans'), '이름 바꾸기'), /disabled/);
});

test('은행 대출은 갚을 돈이 모자랄 때만 늦출 수 있다', async () => {
  const html = await dealsHtml(deals(), 'loans');
  const delay = html.match(/<button[^>]*>갚는 날 늦추기<\/button>/g);
  assert.deepEqual(delay.map((b) => /disabled/.test(b)), [false, true, true], '모자란 나라, 넉넉한 나라, 나라끼리(잠김)');
});

test('확인 창에 바꾸기 전과 뒤가 보이고, 내 나라가 끼면 한 번 더 알려 준다', async () => {
  const { askOf } = await vite.ssrLoadModule('/src/adminDeals.js');
  const g = deals();
  const v = g.boss('adminDeals');
  const loan = v.loans.find((l) => l.short);
  const delay = askOf('loans', 'loanDelay', loan, { days: 3 }, { reason: '보상' }, v);
  assert.deepEqual(delay.lines[0].slice(0, 1), ['갚는 날']);
  assert.notEqual(delay.lines[0][1], delay.lines[0][2]);
  assert.deepEqual(delay.body, { what: 'loanDelay', id: loan.id, reason: '보상', days: 3, from: loan.dueAt });
  assert.equal(delay.confirm, undefined);
  assert.doesNotMatch(delay.notes.join(), /내 나라/);
  const end = askOf('treaties', 'treatyEnd', v.treaties[0], {}, { reason: 'x', cause: 'rule' }, { ...v, me: 'b' });
  assert.equal(end.confirm, '가나라');
  assert.equal(end.body.cause, 'rule');
  assert.match(end.notes.join(), /내 나라/);
  // 화면이 만든 요청을 서버가 그대로 받아들인다
  assert.ok(g.boss('adminDeal', delay.body).loans);
  const clan = v.clans[0];
  g.boss('adminDeal', askOf('clans', 'clanMoney', clan, { money: 100 }, { reason: 'x' }, v).body);
  g.boss('adminDeal', askOf('clans', 'clanName', clan, { name: '새이름' }, { reason: 'x' }, v).body);
  assert.deepEqual(g.boss('adminDeals').clans.map((c) => [c.name, c.money]), [['새이름', 100]]);
});

test('여러 나라가 낀 기록에는 모두의 이름이 보인다', async () => {
  const g = deals({ dealsFrom: 0 });
  g.boss('adminDeal', { what: 'treatyEnd', id: g.boss('adminDeals').treaties[0].id, reason: '시험', cause: 'error', confirm: '가나라' });
  const html = await draw('Admin', 'Log', { data: g.boss('adminHome'), onOpen() {} });
  assert.match(html, /가나라/); assert.match(html, /나나라/); assert.match(html, /동맹 끝내기/);
  assert.match(html.replace(/<[^>]+>/g, ''), /가나라, 나나라 동맹 끝내기/, '이름이 붙어 보이지 않는다');
});

test('클랜에 준 돈이 없으면 더해 주기만 할 수 있다고 알려 준다', async () => {
  const { DEALS } = await vite.ssrLoadModule('/src/adminDeals.js');
  const { hint } = DEALS.clans.works.clanMoney;
  assert.equal(hint({ given: 0 }), '지금은 돈을 더해 주기만 할 수 있어요.');
  assert.match(hint({ given: 100 }), /전에 준 100 TD까지만/);
});

test('켜지는 날이 정해졌으면 잠긴 버튼 옆에 그날을 보여 준다', async () => {
  const html = await dealsHtml(deals({ dealsFrom: Date.parse('2027-01-23T00:00:00+09:00') }), 'treaties');
  assert.match(html, /조약 끝내기: 1월 23일\(토\)부터 쓸 수 있어요/);
  assert.match(html.match(/<button[^>]*>조약 끝내기<\/button>/)[0], /disabled/);
});

test('규칙과 공지: 숫자, 예정, 공지, 점검이 그려지고 불리한 변경은 언제부터인지 보인다', async () => {
  const g = world({});
  const empty = await draw('AdminSite', 'default', { data: g.boss('adminSite'), act() {} });
  for (const t of ['1시간 공부하면 받는 돈', '클랜 금고에서 한 번에 지원할 수 있는 돈', '지금 100 TD', '올린 공지가 없어요']) assert.ok(empty.includes(t), t);
  g.boss('adminRules', { reason: '균형 맞추기', changes: { fee: { from: 0.003, to: 0.005 } } });
  g.boss('adminNotice', { id: null, title: '새 소식', text: '글이에요' });
  g.boss('adminPause', { from: null, minutes: 60, reason: '서버 점검' });
  const html = await draw('AdminSite', 'default', { data: g.boss('adminSite'), act() {} });
  for (const t of ['지금 0.3%, 바뀐 뒤 0.5%', '취소하기', '새 소식', '내리기', '저절로 올라간 공지', '점검 중이라', '점검 끝내기']) assert.ok(html.includes(t), t);
});

test('이벤트를 고르고 열 수 있고, 연 이벤트에는 끝내기가 있다', async () => {
  const g = world();
  g.boss('adminEvent', { kind: 'harvest', from: null, days: 3 });
  const html = await draw('AdminSite', 'default', { data: g.boss('adminSite'), act() {} });
  for (const t of ['이벤트 열기', '풍년', '경기 호황', '관광 주간', '시험 기간', '지금 하고 있어요', '끝내기']) assert.ok(html.includes(t), t);
});
