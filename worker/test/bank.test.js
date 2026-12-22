import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOME, HOUR, fails, give, join, newGame, step } from './helper.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const gdp = (g, uid, real) => g.run("INSERT INTO gdp (uid, day, real, parts) VALUES (?, '2026-12-21', ?, '{}')", uid, real);
const calm = (g, uid) => { // 하루 정산이 국고를 바꾸지 않는 나라
  g.set(uid, { policy: { taxes: { income: 0, corp: 0, vat: 0, tariff: 5 }, rate: 3, budgets: Object.fromEntries(['welfare', 'farm', 'health', 'safety', 'edu', 'env', 'industry', 'defense', 'tourism'].map((k) => [k, 0])) } });
};

test('예금은 하루 0.5% 이자를 받고 10,000 TD까지만 이자가 붙는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  calm(g, 'a');
  g.set('a', { treasury: 30000 });
  g.do('a', 'deposit', { amount: 20000 });
  near(g.nation('a').treasury, 10000);
  g.nextDay();
  near(g.nation('a').deposit, 20050);
  near(g.nation('a').treasury, 10000);
  g.do('a', 'withdraw', { amount: 20050 });
  near(g.nation('a').treasury, 30050);
  fails(() => g.do('a', 'withdraw', { amount: 1 }), /예금/);
});

test('은행 대출은 주간 GDP에 따라 한도가 있고 기한에 자동으로 갚는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  calm(g, 'a');
  fails(() => g.do('a', 'borrow', { amount: 100, days: 3 }), /한도/);
  gdp(g, 'a', 500);
  fails(() => g.do('a', 'borrow', { amount: 1001, days: 3 }), /한도/);
  fails(() => g.do('a', 'borrow', { amount: 100, days: 15 }), /1~14/);
  g.do('a', 'borrow', { amount: 1000, days: 3 });
  near(g.nation('a').treasury, 2000);
  assert.equal(g.do('a', 'me').loans.bank.length, 1);
  fails(() => g.do('a', 'borrow', { amount: 900, days: 3 }), /한도/);
  g.nextDay(2);
  near(g.nation('a').treasury, 2000);
  g.nextDay();
  near(g.nation('a').treasury, 2000 - 1030);
  assert.equal(g.nation('a').good_loans, 1);
  assert.equal(g.do('a', 'me').loans.bank.length, 0);
});

test('기한 안에 3번 갚으면 등급이 오른다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  calm(g, 'a');
  gdp(g, 'a', 500);
  for (let i = 0; i < 3; i++) { g.do('a', 'borrow', { amount: 100, days: 1 }); g.nextDay(); }
  assert.equal(g.nation('a').credit, 'A');
});

test('못 갚으면 등급이 내려가고, 7일이 되면 은행이 비싼 땅부터 가져간다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  calm(g, 'a');
  gdp(g, 'a', 5000);
  give(g, 'a', step(1), step(2));
  g.do('a', 'borrow', { amount: 100, days: 1 });
  g.set('a', { treasury: 0 });
  g.nextDay();
  assert.equal(g.nation('a').credit, 'C');
  assert.equal(g.do('a', 'me').loans.bank[0].late, 1);
  near(g.do('a', 'me').loans.bank[0].owed, 100 * (1 + 0.01 * 3), 0.01);
  g.nextDay(5);
  assert.equal(g.all('SELECT * FROM cells WHERE owner = ?', 'a').length, 3);
  assert.equal(g.nation('a').credit, 'C', '연체는 한 번만 깎인다');
  g.nextDay();
  const left = g.all('SELECT cell FROM cells WHERE owner = ?', 'a').map((x) => x.cell);
  assert.ok(left.includes(HOME) && left.length < 3);
  assert.equal(g.do('a', 'me').loans.bank.length, 0);
});

test('나라끼리 대출: 제안, 수락, 자동 상환', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  calm(g, 'a'); calm(g, 'b');
  give(g, 'b', step(7));
  fails(() => g.do('a', 'offerLoan', { to: 'b', amount: 500, rate: 4, days: 2, cells: [step(7)] }), /3%/);
  fails(() => g.do('a', 'offerLoan', { to: 'b', amount: 500, rate: 2, days: 2, cells: [step(6)] }), /수도/);
  fails(() => g.do('a', 'offerLoan', { to: 'b', amount: 500, rate: 2, days: 2, cells: [] }), /담보/);
  g.do('a', 'offerLoan', { to: 'b', amount: 500, rate: 2, days: 2, cells: [step(7)] });
  const id = g.do('b', 'me').loans.offers[0].id;
  fails(() => g.do('a', 'answerLoan', { id, accept: true }), /제안/);
  g.do('b', 'answerLoan', { id, accept: true });
  near(g.nation('a').treasury, 500);
  near(g.nation('b').treasury, 1500);
  fails(() => g.do('b', 'sellBack', { cell: step(7) }), /담보/);
  g.nextDay(2);
  near(g.nation('a').treasury, 1020);
  near(g.nation('b').treasury, 980);
  g.do('b', 'sellBack', { cell: step(7) });
});

test('나라끼리 대출을 못 갚으면 담보가 넘어가고 빚은 없어진다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  calm(g, 'a'); calm(g, 'b');
  give(g, 'b', step(7));
  g.do('a', 'offerLoan', { to: 'b', amount: 500, rate: 0, days: 1, cells: [step(7)] });
  g.do('b', 'answerLoan', { id: g.do('b', 'me').loans.offers[0].id, accept: true });
  g.set('b', { treasury: 10 });
  g.nextDay();
  assert.equal(g.one('SELECT owner FROM cells WHERE cell = ?', step(7)).owner, 'a');
  assert.equal(g.nation('b').credit, 'C');
  near(g.nation('b').treasury, 10);
  assert.equal(g.all("SELECT * FROM loans WHERE state = 'on'").length, 0);
});

test('48시간이 지난 제안은 받을 수 없다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  give(g, 'b', step(7));
  g.do('a', 'offerLoan', { to: 'b', amount: 100, rate: 0, days: 1, cells: [step(7)] });
  const id = g.do('b', 'me').loans.offers[0].id;
  g.now += 48 * HOUR + 1;
  assert.equal(g.do('b', 'me').loans.offers.length, 0);
  fails(() => g.do('b', 'answerLoan', { id, accept: true }), /제안/);
});

test('D등급에서 30일 동안 문제가 없으면 C가 된다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.set('a', { credit: 'D', credit_at: g.now });
  g.now += 29 * DAY; g.do('a', 'me');
  assert.equal(g.nation('a').credit, 'D');
  g.now += 2 * DAY; g.do('a', 'me');
  assert.equal(g.nation('a').credit, 'C');
});

test('갚을 날에 국고가 모자라면 예금에서 꺼내서 갚는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.run("INSERT INTO loans (uid, amount, rate, days, state, at, due_at) VALUES ('a', 100, 0.01, 1, 'on', ?, ?)", g.now, g.now + 3600000);
  g.set('a', { treasury: 0, deposit: 5000 });
  g.nextDay();
  assert.equal(g.do('a', 'me').loans.bank.length, 0);
  assert.equal(g.nation('a').credit, 'B');
  assert.ok(g.nation('a').deposit < 5000);
});
