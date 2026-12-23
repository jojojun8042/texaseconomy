// 관리자 화면 2차: 조약, 전쟁, 속국, 항구, 클랜, 대출, 주식 주문
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyQuotes } from '../src/stocks.js';
import { loanOwed } from '../../shared/market.js';
import { DAY, fails, give, HOME, join, kst, newGame, step } from './helper.js';

const OPEN = { namesFrom: 0, dealsFrom: 0 }; // 약관에 2차 내용이 적힌 뒤
const SAM = 'KRX:005930';
function setup(opts = {}) {
  const g = newGame(opts);
  join(g, 'a', HOME, '가나라'); join(g, 'b', step(1), '나나라'); join(g, 'c', step(9), '다나라');
  g.boss = (op, body = {}) => g.do('boss', op, { admin: true, ...body });
  g.deal = (what, id, more = {}) => g.boss('adminDeal', { what, id, reason: '시험', ...more });
  g.view = () => g.boss('adminDeals');
  return g;
}
const alerts = (g, uid) => g.all("SELECT text FROM alerts WHERE uid = ? AND kind = 'admin' ORDER BY id DESC", uid).map((a) => a.text);
const last = (g) => ({ ...g.one('SELECT * FROM admin_log ORDER BY id DESC') });
const bankLoan = (g, o = {}) => { const l = { amount: 100, rate: 0.01, days: 7, due_at: kst('2026-12-29T05:00:00'), late: 0, ...o }; g.run("INSERT INTO loans (uid, amount, rate, days, state, at, due_at, late) VALUES ('a', ?, ?, ?, 'on', ?, ?, ?)", l.amount, l.rate, l.days, g.now, l.due_at, l.late); return g.one('SELECT MAX(id) AS id FROM loans').id; };
const nationLoan = (g) => { give(g, 'a', step(-1)); g.do('b', 'offerLoan', { to: 'a', amount: 200, rate: 1, days: 5, cells: [step(-1)] }); const { id } = g.one('SELECT MAX(id) AS id FROM loans'); g.do('a', 'answerLoan', { id, accept: true }); return id; };
const clan = (g) => { g.do('a', 'clanCreate', { name: '첫클랜' }); const { id, code } = g.one('SELECT * FROM clans'); g.do('b', 'clanJoin', { code }); g.do('a', 'clanAnswer', { id: 'b', accept: true }); return id; };
const ally = (g, a = 'a', b = 'b') => { g.do(a, 'propose', { kind: 'ally', to: b }); const { id } = g.one('SELECT MAX(id) AS id FROM treaties'); g.do(b, 'answerTreaty', { id, accept: true }); return g.one('SELECT MAX(id) AS id FROM treaties').id; };
const war = (g) => { for (const u of 'ab') g.set(u, { protected_until: 0, treasury: 2000, soldiers: 50 }); g.do('a', 'declare', { to: 'b' }); return g.one('SELECT MAX(id) AS id FROM wars').id; };

// ---------- 보기 ----------

test('관리자만 볼 수 있고, 여러 나라 사이의 일을 한꺼번에 본다', () => {
  const g = setup();
  for (const op of ['adminDeals', 'adminDeal']) assert.throws(() => g.do('a', op), (e) => e.status === 403);
  ally(g, 'a', 'c'); clan(g); bankLoan(g); nationLoan(g);
  const v = g.view();
  assert.deepEqual([v.treaties.length, v.clans.length, v.loans.length, v.wars.length, v.dealsFrom], [1, 1, 2, 0, null]);
  assert.deepEqual([v.treaties[0].a.nick, v.treaties[0].b.nick, v.treaties[0].name], ['가나라', '다나라', '동맹']);
  assert.deepEqual(v.clans[0].members.map((m) => m.nick), ['가나라', '나나라']);
});

test('관리자도 게임을 하므로 군대 계획, 종전 조건, 클랜 초대 코드는 보이지 않는다', () => {
  const g = setup();
  const { code } = (clan(g), g.one('SELECT code FROM clans'));
  g.do('b', 'clanLeave');
  const id = war(g);
  g.do('a', 'warPlan', { war: id, attack: 37, defend: 0, budget: 41, wish: [] });
  const text = JSON.stringify(g.view());
  assert.ok(!text.includes(code));
  assert.doesNotMatch(text, /attack"|budget|wish|terms/);
  assert.equal(g.view().wars[0].a.nick, '가나라');
});

// ---------- 지금 되는 일 ----------

test('은행 대출을 없애 주면 제때 갚은 것으로 치고, 이름을 적어야 한다', () => {
  const g = setup();
  const id = bankLoan(g);
  fails(() => g.deal('loanForgive', id), /이름/);
  g.set('a', { good_loans: 2, credit: 'B' });
  const before = g.nation('a').treasury;
  const v = g.deal('loanForgive', id, { confirm: '가나라' });
  assert.equal(v.loans.length, 0);
  assert.equal(g.nation('a').treasury, before);
  assert.equal(g.nation('a').credit, 'A', '갚은 것보다 손해가 나지 않는다');
  assert.match(alerts(g, 'a')[0], /운영자가 은행 대출 100 TD를 없애 줬어요\. 이유: 시험/);
  fails(() => g.deal('loanForgive', id, { confirm: '가나라' }), /없는 대출/);
});

test('은행 대출의 갚는 날은 갚을 돈이 모자랄 때만 늦추고, 갚을 돈은 늘지 않는다', () => {
  const g = setup();
  const id = bankLoan(g, { late: 2 });
  const loan = () => g.one('SELECT * FROM loans WHERE id = ?', id);
  fails(() => g.deal('loanDelay', id, { days: 3, from: loan().due_at }), /갚을 돈이 있는/);
  g.set('a', { treasury: 10 });
  const was = loan();
  fails(() => g.deal('loanDelay', id, { days: 3, from: 1 }), /그 사이에/);
  for (const days of [0, 31, 1.5]) fails(() => g.deal('loanDelay', id, { days, from: was.due_at }), /늦출 날/);
  g.deal('loanDelay', id, { days: 3, from: was.due_at });
  assert.equal(loan().due_at, was.due_at + 3 * DAY);
  assert.equal(loan().late, 0);
  assert.ok(loanOwed(loan()) <= loanOwed(was));
  assert.match(alerts(g, 'a')[0], /갚는 날을 3일 늦춰/);
});

test('은행 대출 이자는 낮출 수만 있다', () => {
  const g = setup();
  const id = bankLoan(g);
  for (const rate of [1, 1.5, -1, '0.5', null]) fails(() => g.deal('loanRate', id, { rate, from: 0.01 }), /이자/);
  g.deal('loanRate', id, { rate: 0.5, from: 0.01 });
  assert.equal(g.one('SELECT rate FROM loans WHERE id = ?', id).rate, 0.005);
  assert.match(alerts(g, 'a')[0], /1%에서 0\.5%로/);
});

test('나라끼리 대출을 대신 갚으면 빌려준 나라는 다 받고 담보가 풀린다', () => {
  const g = setup();
  const id = nationLoan(g);
  const owed = loanOwed(g.one('SELECT * FROM loans WHERE id = ?', id));
  const [a, b] = ['a', 'b'].map((u) => g.nation(u).treasury);
  g.deal('loanPay', id, { confirm: '가나라' });
  assert.equal(g.nation('a').treasury, a);
  assert.ok(Math.abs(g.nation('b').treasury - b - owed) < 1e-6);
  assert.equal(g.one('SELECT pledged FROM cells WHERE cell = ?', step(-1)).pledged, 0);
  assert.match(alerts(g, 'a')[0], /대신 갚아/); assert.match(alerts(g, 'b')[0], /대신 갚아/);
  fails(() => g.deal('loanPay', bankLoan(g), { confirm: '가나라' }), /나라끼리/);
});

test('클랜 이름을 바꾸면 클랜원 모두에게 알린다', () => {
  const g = setup();
  const id = clan(g);
  fails(() => g.deal('clanName', id, { name: '!' }), /클랜 이름/);
  fails(() => g.deal('clanName', id, { name: '첫클랜' }), /이미 쓰는/);
  g.deal('clanName', id, { name: '새클랜' });
  assert.equal(g.one('SELECT name FROM clans').name, '새클랜');
  for (const u of 'ab') assert.match(alerts(g, u)[0], /첫클랜.*새클랜/);
});

test('클랜 금고는 더해 줄 수 있고, 잠겨 있을 때는 준 만큼만 되돌린다', () => {
  const g = setup();
  const id = clan(g);
  g.do('a', 'clanDonate', { amount: 50 });
  fails(() => g.deal('clanMoney', id, { money: 40, from: 50 }), /약관/);
  g.deal('clanMoney', id, { money: 150, from: 50 });
  fails(() => g.deal('clanMoney', id, { money: 10, from: 50 }), /그 사이에/);
  fails(() => g.deal('clanMoney', id, { money: 49, from: 150 }), /준 100 TD까지/);
  g.deal('clanMoney', id, { money: 50, from: 150 });
  fails(() => g.deal('clanMoney', id, { money: 49, from: 50 }), /약관/);
  for (const money of [-1, 1e10, '5', 0.001]) fails(() => g.deal('clanMoney', id, { money, from: 50 }), /금고/);
});

// ---------- 잠긴 일 ----------

test('약관에 적히기 전에는 손해가 생길 수 있는 일을 하나도 못 하고, 회수가 켜진 뒤에도 그대로 잠겨 있다', () => {
  const g = setup({ limitsFrom: 0, namesFrom: 0 });
  const t = ally(g, 'a', 'c'); const c = clan(g); const n = nationLoan(g);
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('c', 'b', ?)", g.now + 9 * DAY);
  g.run("INSERT INTO port_passes (uid, owner, days, fee, state, at, ends_at) VALUES ('a', 'c', 3, 0, 'on', ?, ?)", g.now, g.now + 3 * DAY);
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('b', 'c', 0, 0, 'on')");
  g.run("INSERT INTO stock_orders (uid, id, side, qty, at, day, state, hold) VALUES ('a', ?, 'buy', 1, ?, '2026-12-22', 'wait', 5)", SAM, g.now);
  const more = { confirm: '가나라', cause: 'error', days: 1, member: 'b', from: g.one('SELECT due_at FROM loans WHERE id = ?', n).due_at };
  for (const [what, id] of [['treatyEnd', t], ['warVoid', 1], ['vassalFree', 'c'], ['portEnd', 1], ['clanLeader', c], ['clanKick', c], ['clanEnd', c], ['loanForgive', n], ['loanDelay', n], ['orderCancel', 1]]) {
    fails(() => g.deal(what, id, more), /약관/);
  }
  assert.equal(g.one('SELECT COUNT(*) AS n FROM admin_log').n, 0);
  assert.equal(alerts(g, 'a').length, 0);
});

test('약관에 적힌 뒤에도 까닭을 골라야 한다', () => {
  const g = setup(OPEN);
  const id = ally(g);
  for (const cause of [undefined, 'x']) fails(() => g.deal('treatyEnd', id, { confirm: '가나라', cause }), /오류를 바로잡/);
  fails(() => g.deal('treatyEnd', id, { cause: 'error' }), /이름/);
  g.deal('treatyEnd', id, { confirm: '가나라', cause: 'rule' });
  assert.equal(g.view().treaties.length, 0);
  assert.match(alerts(g, 'a')[0], /나나라와의 동맹을 끝냈어요\. 이유: 약관 위반, 시험/);
  assert.match(alerts(g, 'b')[0], /가나라와의 동맹을/);
});

test('전쟁을 무효로 끝내면 점령한 땅이 돌아가고, 돈도 속국도 오가지 않는다', () => {
  const g = setup(OPEN);
  const id = war(g);
  g.run("UPDATE wars SET state = 'on' WHERE id = ?", id);
  give(g, 'b', step(2));
  g.run('UPDATE cells SET occupier = ?, war = ? WHERE cell = ?', 'a', id, step(2));
  g.run("INSERT INTO war_help (war, side, uid, n) VALUES (?, 'b', 'c', 5)", id);
  const was = ['a', 'b'].map((u) => [g.nation(u).treasury, g.nation(u).soldiers]);
  g.deal('warVoid', id, { confirm: '가나라', cause: 'error' });
  assert.deepEqual({ ...g.one('SELECT owner, occupier, war FROM cells WHERE cell = ?', step(2)) }, { owner: 'b', occupier: null, war: 0 });
  assert.deepEqual(['a', 'b'].map((u) => [g.nation(u).treasury, g.nation(u).soldiers]), was);
  assert.equal(g.all('SELECT * FROM vassals').length, 0);
  assert.equal(g.all('SELECT * FROM war_help').length, 0);
  assert.equal(g.view().wars.length, 0);
  for (const u of 'abc') assert.match(alerts(g, u)[0], /무효/);
});

test('속국을 풀고, 빌린 항구를 끝낸다', () => {
  const g = setup(OPEN);
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('c', 'b', ?)", g.now + 9 * DAY);
  g.run("INSERT INTO port_passes (uid, owner, days, fee, state, at, ends_at) VALUES ('a', 'c', 3, 0, 'on', ?, ?)", g.now, g.now + 3 * DAY);
  g.deal('vassalFree', 'c', { confirm: '다나라', cause: 'error' });
  g.deal('portEnd', 1, { confirm: '가나라', cause: 'error' });
  const v = g.view();
  assert.deepEqual([v.vassals, v.ports], [[], []]);
  assert.match(alerts(g, 'b')[0], /속국/); assert.match(alerts(g, 'c')[0], /항구/);
});

test('클랜장을 바꾸고, 클랜원을 내보내고, 해산하면 금고를 똑같이 나눈다', () => {
  const g = setup(OPEN);
  const id = clan(g);
  fails(() => g.deal('clanLeader', id, { member: 'c', confirm: '첫클랜', cause: 'rule' }), /클랜원/);
  g.deal('clanLeader', id, { member: 'b', confirm: '첫클랜', cause: 'rule' });
  assert.equal(g.one('SELECT leader FROM clans').leader, 'b');
  g.do('a', 'clanDonate', { amount: 101.01 });
  const was = ['a', 'b'].map((u) => g.nation(u).treasury);
  g.deal('clanEnd', id, { confirm: '첫클랜', cause: 'rule' });
  assert.deepEqual(['a', 'b'].map((u, i) => Math.round((g.nation(u).treasury - was[i]) * 100) / 100), [50.5, 50.5]);
  assert.equal(g.view().clans.length, 0);
  g.do('a', 'clanCreate', { name: '다시클랜' });

  const two = g.one('SELECT * FROM clans');
  fails(() => g.deal('clanKick', two.id, { member: 'a', confirm: '다시클랜', cause: 'rule' }), /해산/);
  g.do('b', 'clanJoin', { code: two.code }); g.do('a', 'clanAnswer', { id: 'b', accept: true });
  g.deal('clanKick', two.id, { member: 'a', confirm: '다시클랜', cause: 'rule' });
  assert.deepEqual(g.view().clans[0].members.map((m) => m.id), ['b']);
  assert.equal(g.one('SELECT leader FROM clans').leader, 'b');
});

test('나라끼리 대출을 없애거나 늦춘다', () => {
  const g = setup(OPEN);
  const id = nationLoan(g);
  const due = g.one('SELECT due_at FROM loans WHERE id = ?', id).due_at;
  g.deal('loanDelay', id, { days: 2, from: due, cause: 'error' });
  assert.equal(g.one('SELECT due_at FROM loans WHERE id = ?', id).due_at, due + 2 * DAY);
  g.deal('loanForgive', id, { confirm: '가나라', cause: 'error' });
  assert.equal(g.view().loans.length, 0);
  assert.equal(g.one('SELECT pledged FROM cells WHERE cell = ?', step(-1)).pledged, 0);
  for (const u of 'ab') assert.match(alerts(g, u)[0], /없앴어요/);
});

test('주식 주문은 체결될 종가가 정해지기 전에만 취소하고 맡긴 돈을 돌려준다', () => {
  const g = setup(OPEN);
  applyQuotes(g, [{ id: SAM, raw: 100000, time: kst('2026-12-21T15:30:00'), prev: null }], g.now);
  const was = g.nation('a').treasury;
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  const [o] = g.view().orders;
  assert.deepEqual([o.nation.nick, o.side, o.qty], ['가나라', 'buy', 1]);
  const at = g.now;
  g.now = kst('2026-12-22T15:30:00');
  fails(() => g.deal('orderCancel', o.no, { confirm: '가나라', cause: 'error' }), /종가/);
  g.now = at;
  g.deal('orderCancel', o.no, { confirm: '가나라', cause: 'error' });
  assert.ok(Math.abs(g.nation('a').treasury - was) < 1e-6);
  assert.equal(g.view().orders.length, 0);
  assert.equal(g.do('a', 'me').stocks.orders[0].state, 'fail');
});

// ---------- 기록 ----------

test('두 나라가 낀 일은 두 나라 기록에 모두 보이고, 지우면 누구였는지 사라진다', () => {
  const g = setup(OPEN);
  const id = nationLoan(g);
  g.deal('loanPay', id, { confirm: '가나라', reason: '나나라가 부탁했어요' });
  for (const u of 'ab') assert.equal(g.boss('adminNation', { id: u }).log.length, 1, u);
  assert.deepEqual(g.boss('adminHome').log[0].others.map((n) => n.nick), ['나나라']);
  g.do('b', 'deleteAccount');
  assert.doesNotMatch(JSON.stringify(last(g)), /나나라|"b"/);
  assert.equal(g.boss('adminNation', { id: 'a' }).log.length, 1);
});

test('방침이 바뀌기 전 기록에는 어느 나라인지, 어느 클랜인지 남지 않는다', () => {
  const g = setup();
  const id = nationLoan(g);
  g.deal('loanPay', id, { confirm: '가나라', reason: '가나라와 나나라 오류' });
  const c = clan(g);
  g.deal('clanName', c, { name: '새클랜', reason: '첫클랜은 나쁜 이름' });
  const text = JSON.stringify(g.all('SELECT target, others, detail, extra, reason FROM admin_log'));
  assert.doesNotMatch(text, /가나라|나나라|첫클랜|새클랜|"a"|"b"/);
});

test('관리자 자기 나라가 낀 일은 기록에 표시한다', () => {
  const g = setup();
  bankLoan(g);
  g.do('a', 'adminDeal', { admin: true, what: 'loanForgive', id: 1, reason: '연습', confirm: '가나라' });
  assert.match(last(g).detail, /관리자 나라/);
  g.deal('clanMoney', clan(g), { money: 5, from: 0 });
  assert.doesNotMatch(last(g).detail, /관리자 나라/);
});

test('이유가 없거나 모르는 일은 하지 않는다', () => {
  const g = setup(OPEN);
  const id = ally(g);
  fails(() => g.deal('treatyEnd', id, { confirm: '가나라', cause: 'error', reason: ' ' }), /이유/);
  for (const what of ['없는일', 'constructor', undefined]) fails(() => g.deal(what, id), /할 수 없는/);
  for (const [what, no] of [['treatyEnd', 99], ['warVoid', 99], ['vassalFree', 'a'], ['portEnd', 99], ['clanName', 99], ['loanPay', 99], ['orderCancel', 99]]) fails(() => g.deal(what, no, { confirm: 'x', cause: 'error', name: '가가' }), /없는|아니/);
});

test('처리방침에 적은 날 전에는 함께 낀 나라와 클랜 이름을 기록에 남기지 않는다', () => {
  const g = setup({ namesFrom: 0, othersFrom: kst('2026-12-31T00:00:00') });
  const pay = () => g.deal('loanPay', nationLoan(g), { confirm: '가나라', reason: '나나라 도움' });
  pay();
  assert.deepEqual([last(g).target, last(g).others, last(g).reason], ['a', '[]', '(이름) 도움']);
  const id = clan(g);
  g.deal('clanName', id, { name: '새이름' });
  assert.deepEqual([last(g).target, last(g).others, last(g).extra], ['a', '[]', '']);
  g.now = kst('2026-12-31T00:00:00');
  g.deal('clanName', id, { name: '또새이름' });
  assert.deepEqual([JSON.parse(last(g).others), last(g).extra], [['b'], ' 새이름 → 또새이름']);
});
