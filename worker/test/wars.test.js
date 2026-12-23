import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOME, HOUR, fails, give, join, kst, newGame, step } from './helper.js';
import { LANDMARKS } from '../../shared/landmarks.js';
import { gridDisk } from '../../shared/hex.js';
import { land } from './helper.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

// a: 0~2번 칸(수도 0), b: 3~9번 칸(수도 9). 2번과 3번이 국경이다
const front = (over = {}) => {
  const g = newGame(over);
  join(g, 'a', HOME);
  join(g, 'b', step(9));
  give(g, 'a', step(1), step(2));
  give(g, 'b', ...[3, 4, 5, 6, 7, 8].map((i) => step(i)));
  g.now += 8 * DAY;
  g.do('a', 'me'); g.do('b', 'me');
  for (const u of ['a', 'b']) g.set(u, { treasury: 5000, pop: 1000 });
  return g;
};
const start = (g) => { g.do('a', 'declare', { to: 'b' }); while (!g.one("SELECT 1 AS x FROM wars WHERE state = 'on'")) g.nextDay(); return g.one('SELECT * FROM wars').id; };
const owner = (g, i) => { const c = g.one('SELECT owner, occupier FROM cells WHERE cell = ?', step(i)); return c && (c.occupier ? `${c.owner}>${c.occupier}` : c.owner); };

test('선전포고 조건을 확인한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(1));
  join(g, 'c', step(6));
  fails(() => g.do('a', 'declare', { to: 'b' }), /보호/);
  g.now += 8 * DAY;
  g.do('a', 'me');
  g.set('a', { treasury: 499 });
  fails(() => g.do('a', 'declare', { to: 'b' }), /500 TD/);
  g.set('a', { treasury: 5000 });
  fails(() => g.do('a', 'declare', { to: 'c' }), /붙은/);
  fails(() => g.do('a', 'declare', { to: 'a' }), /내 나라/);
  const happy = JSON.parse(g.nation('a').ix).happy;
  g.do('a', 'declare', { to: 'b' });
  near(JSON.parse(g.nation('a').ix).happy, happy - 5);
  assert.equal(g.nation('a').treasury, 5000, '선전포고 자체에는 돈이 들지 않는다');
  fails(() => g.do('b', 'declare', { to: 'a' }), /이미/);
  assert.ok(g.do('b', 'me').alerts.some((x) => /선전포고/.test(x.text)));
});

test('동맹, 같은 클랜, 종주국과 속국은 공격할 수 없다', () => {
  const g = front();
  g.run("INSERT INTO treaties (kind, a, b, state, at) VALUES ('ally', 'b', 'a', 'on', 0)");
  fails(() => g.do('a', 'declare', { to: 'b' }), /동맹/);
  g.run('DELETE FROM treaties');
  g.do('a', 'clanCreate', { name: '우리' });
  g.do('b', 'clanJoin', { code: g.do('a', 'me').clan.mine.code });
  g.do('a', 'clanAnswer', { id: 'b', accept: true });
  fails(() => g.do('a', 'declare', { to: 'b' }), /클랜/);
  g.do('b', 'clanLeave');
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('b', 'a', ?)", g.now + DAY);
  fails(() => g.do('a', 'declare', { to: 'b' }), /속국/);
  fails(() => g.do('b', 'declare', { to: 'a' }), /속국/);
});

test('불가침을 어기고 선전포고하면 신용등급이 떨어진다', () => {
  const g = front();
  g.run("INSERT INTO treaties (kind, a, b, state, at, ends_at) VALUES ('nap', 'b', 'a', 'on', 0, ?)", g.now + DAY);
  g.do('a', 'declare', { to: 'b' });
  assert.equal(g.nation('a').credit, 'C');
  assert.equal(g.do('a', 'me').treaties.list.length, 0);
});

test('적어도 하루 뒤 새벽 5시에 시작하고, 그다음 날부터 7번 판정한 뒤 끝난다', () => {
  const g = front();
  g.now = kst('2027-01-04T16:00:00');
  g.do('a', 'me');
  g.do('a', 'declare', { to: 'b' });
  const w = g.do('a', 'me').wars[0];
  assert.equal(w.startAt, kst('2027-01-06T05:00:00'));
  while (g.now < kst('2027-01-06T05:00:00')) g.nextDay();
  assert.equal(g.do('a', 'me').wars[0].state, 'on');
  assert.equal(g.one('SELECT rounds FROM wars').rounds, 0);
  g.nextDay(6);
  assert.equal(g.one('SELECT rounds, state FROM wars').state, 'on');
  g.nextDay();
  assert.equal(g.one('SELECT state FROM wars').state, 'over');
});

test('공격이 이기면 국경 칸을 점령하고, 끝나면 그 칸을 가진다', () => {
  const g = front();
  g.do('a', 'soldiers', { n: 200 });
  const war = start(g);
  fails(() => g.do('a', 'warPlan', { war, attack: 150, defend: 100, budget: 100, wish: [] }), /군인/);
  g.do('a', 'warPlan', { war, attack: 200, defend: 0, budget: 100, wish: [step(3)] });
  g.set('a', { treasury: 5000 });
  const pop = g.nation('a').pop;
  g.nextDay();
  // 방어 군대가 없으니 3칸
  assert.deepEqual([3, 4, 5, 6].map((i) => owner(g, i)), ['b>a', 'b>a', 'b>a', 'b']);
  assert.equal(g.nation('a').soldiers, 180);
  assert.ok(g.nation('a').pop < pop + 20);
  assert.ok(g.do('a', 'me').ledger.some((l) => l.reason === '전쟁 예산' && l.delta === -100));
  g.do('a', 'warPlan', { war, attack: 0, defend: 180, budget: 90, wish: [] });
  while (g.one('SELECT state FROM wars').state !== 'over') g.nextDay();
  assert.deepEqual([3, 4, 5, 6].map((i) => owner(g, i)), ['a', 'a', 'a', 'b']);
});

test('방어 군대가 더 세면 막아 낸다', () => {
  const g = front();
  g.do('a', 'soldiers', { n: 100 });
  g.do('b', 'soldiers', { n: 200 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 100, defend: 0, budget: 50, wish: [] });
  g.nextDay();
  assert.equal(owner(g, 3), 'b');
  assert.equal(g.nation('a').soldiers, 80);
  assert.equal(g.nation('b').soldiers, 180, '계획을 안 세우면 모두 방어한다');
  const b = g.do('b', 'me').wars[0].battles[0];
  assert.deepEqual([b.win, b.attack, b.defend, b.attackLost, b.defendLost], [false, 100, 200, 20, 20]);
});

test('요새가 있는 칸은 1.5배가 안 되면 점령하지 못하고, 점령되면 부서진다', () => {
  const g = front();
  g.run('UPDATE cells SET forts = 1 WHERE cell = ?', step(3));
  g.do('a', 'soldiers', { n: 130 });
  g.do('b', 'soldiers', { n: 100 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 130, defend: 0, budget: 65, wish: [] });
  g.nextDay();
  assert.equal(owner(g, 3), 'b');
  g.do('a', 'warPlan', { war, attack: 117, defend: 0, budget: 1000, wish: [] });
  g.nextDay();
  assert.equal(owner(g, 3), 'b>a');
  assert.equal(g.one('SELECT forts FROM cells WHERE cell = ?', step(3)).forts, 0);
});

test('수도가 함락되면 바로 끝나고, 배상금과 속국이 자동으로 정해진다', () => {
  const g = front();
  for (const i of [5, 6, 7, 8]) g.run('DELETE FROM cells WHERE cell = ?', step(i));
  g.run('DELETE FROM cells WHERE cell = ?', step(9));
  give(g, 'b', step(5), step(4, step(0)).replace(/_.*/, (m) => `_${Number(m.slice(1)) + 1}`));
  g.set('b', { capital: step(4) });
  g.do('a', 'soldiers', { n: 200 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 200, defend: 0, budget: 100, wish: [step(3), step(4)] });
  g.set('a', { treasury: 1000 });
  g.set('b', { treasury: 1000 });
  g.nextDay();
  assert.equal(g.one('SELECT state FROM wars').state, 'over');
  assert.deepEqual([owner(g, 3), owner(g, 4)], ['a', 'a']);
  const b = g.do('b', 'me');
  assert.notEqual(b.nation.capital, step(4));
  assert.ok(b.nation.capital);
  assert.equal(b.vassal.lord.id, 'a');
  assert.equal(Math.round((b.vassal.lord.until - g.now) / DAY), 14);
  assert.ok(b.ledger.some((l) => l.reason === '수도 함락 배상금' && l.delta < -250));
});

test('칸을 모두 잃으면 빈 칸에서 인구 200명, 300 TD로 다시 시작한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(2));
  give(g, 'b', step(1));
  g.now += 8 * DAY;
  g.do('a', 'me');
  g.set('a', { treasury: 5000, pop: 1000 });
  g.do('a', 'soldiers', { n: 200 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 200, defend: 0, budget: 100, wish: [] });
  g.nextDay();
  const me = g.do('b', 'me').nation;
  assert.deepEqual([me.capital, me.restart], [null, true]);
  fails(() => g.do('b', 'buyLand', { cell: step(5) }), /수도/);
  g.do('b', 'capital', { cell: step(6) });
  const n = g.nation('b');
  assert.deepEqual([n.pop, n.treasury, n.protected_until], [200, 300, g.now + 7 * DAY]);
});

test('종전 협상: 점령한 칸과 배상금, 불가침을 주고받는다', () => {
  const g = front();
  g.do('a', 'soldiers', { n: 200 });
  const war = start(g);
  const none = { take: [], give: [], money: 0, vassal: null, vassalDays: 0, nap: 0 };
  g.do('a', 'warPlan', { war, attack: 200, defend: 0, budget: 100, wish: [] });
  g.nextDay();
  g.set('a', { treasury: 1000 }); g.set('b', { treasury: 1000 });
  fails(() => g.do('a', 'peaceOffer', { war, terms: { ...none, take: [step(6)] } }), /점령/);
  fails(() => g.do('a', 'peaceOffer', { war, terms: { ...none, money: 501 } }), /50%/);
  fails(() => g.do('b', 'peaceOffer', { war, terms: { ...none, vassal: 'you', vassalDays: 7 } }), /진 쪽/);
  fails(() => g.do('a', 'peaceOffer', { war, terms: { ...none, nap: 31 } }), /30/);
  g.do('a', 'peaceOffer', { war, terms: { take: [step(3)], give: [], money: 400, vassal: null, vassalDays: 0, nap: 5 } });
  const offer = g.do('b', 'me').wars[0].offers[0];
  fails(() => g.do('a', 'peaceAnswer', { id: offer.id, accept: true }), /제안/);
  g.do('b', 'peaceAnswer', { id: offer.id, accept: true });
  assert.deepEqual([3, 4, 5].map((i) => owner(g, i)), ['a', 'b', 'b'], '조건에 없는 칸은 돌려준다');
  near(g.nation('a').treasury, 1400);
  near(g.nation('b').treasury, 600);
  assert.equal(g.do('a', 'me').treaties.list[0].kind, 'nap');
  assert.equal(g.do('a', 'me').wars.length, 0);
});

test('불가침을 넣지 않으면 바로 다시 선전포고할 수 있다', () => {
  const g = front();
  const war = start(g);
  g.do('a', 'peaceOffer', { war, terms: { take: [], give: [], money: 0, vassal: null, vassalDays: 0, nap: 0 } });
  g.do('b', 'peaceAnswer', { id: g.do('b', 'me').wars[0].offers[0].id, accept: true });
  g.set('a', { treasury: 1000 });
  g.do('a', 'declare', { to: 'b' });
});

test('종전안은 하루 3번까지, 12시간이 지나면 거절이다', () => {
  const g = front();
  const war = start(g);
  const terms = { take: [], give: [], money: 0, vassal: null, vassalDays: 0, nap: 1 };
  for (let i = 0; i < 3; i++) g.do('a', 'peaceOffer', { war, terms });
  fails(() => g.do('a', 'peaceOffer', { war, terms }), /3번/);
  g.now += 12 * HOUR + 1;
  assert.equal(g.do('b', 'me').wars[0].offers.length, 0);
});

test('배상금이 모자라면 은행이 자동으로 빌려준다', () => {
  const g = front();
  const war = start(g);
  g.set('a', { treasury: 1000 }); g.set('b', { treasury: 1000, credit: 'D' });
  g.do('a', 'peaceOffer', { war, terms: { take: [], give: [], money: 500, vassal: null, vassalDays: 0, nap: 0 } });
  g.set('b', { treasury: 100 });
  g.do('b', 'peaceAnswer', { id: g.do('b', 'me').wars[0].offers[0].id, accept: true });
  near(g.nation('a').treasury, 1500);
  near(g.nation('b').treasury, 0);
  const l = g.do('b', 'me').loans.bank[0];
  near(l.amount, 400);
  assert.equal(l.rate, 0.01);
});

test('동맹은 군대의 절반까지 방어 지원군을 보내고 보급비를 낸다', () => {
  const g = front();
  join(g, 'c', step(20));
  g.run("INSERT INTO treaties (kind, a, b, state, at) VALUES ('ally', 'b', 'c', 'on', 0)");
  g.set('c', { pop: 500, treasury: 3000 });
  g.do('c', 'soldiers', { n: 100 });
  g.do('a', 'soldiers', { n: 40 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 40, defend: 0, budget: 20, wish: [] });
  fails(() => g.do('c', 'warHelp', { war, side: 'b', n: 51 }), /절반/);
  fails(() => g.do('c', 'warHelp', { war, side: 'a', n: 10 }), /동맹/);
  g.do('c', 'warHelp', { war, side: 'b', n: 50 });
  g.nextDay();
  assert.equal(owner(g, 3), 'b', '지원군 덕분에 막았다');
  assert.equal(g.nation('c').soldiers, 95);
  assert.ok(g.do('c', 'me').ledger.some((l) => l.reason === '지원군 보급비' && l.delta === -25));
});

test('종주국을 이긴 나라와 동맹이면 속국이 독립한다', () => {
  const g = front();
  join(g, 'v', step(20));
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('v', 'b', ?)", g.now + 100 * DAY);
  g.run("INSERT INTO treaties (kind, a, b, state, at) VALUES ('ally', 'v', 'a', 'on', 0)");
  g.do('a', 'soldiers', { n: 200 });
  const war = start(g);
  g.do('a', 'warPlan', { war, attack: 200, defend: 0, budget: 100, wish: [] });
  g.nextDay();
  g.do('a', 'warPlan', { war, attack: 0, defend: 100, budget: 0, wish: [] });
  while (g.one('SELECT state FROM wars').state !== 'over') g.nextDay();
  assert.equal(g.do('v', 'me').vassal.lord, null);
});

test('전쟁터 둘레 땅값이 떨어지고, 전쟁 중인 랜드마크는 관광 수입이 없다', () => {
  const g = newGame();
  const l = LANDMARKS.find((x) => x.name === '경복궁');
  const [q, r] = l.cell.split('_').map(Number);
  join(g, 'a', l.cell);
  join(g, 'b', `${q + 2}_${r}`);
  give(g, 'b', `${q + 1}_${r}`);
  assert.ok(gridDisk(l.cell, 2).every((c) => land.has(c)));
  g.now += 8 * DAY;
  assert.ok(g.do('a', 'me').nation.forecast.money.tourism > 20);
  g.set('a', { treasury: 5000 });
  start(g);
  assert.equal(g.do('a', 'me').nation.forecast.money.tourism, 0);
  g.nextDay();
  assert.ok(g.one('SELECT f FROM prices WHERE cell = ?', l.cell).f < 0.96);
});

test('탈퇴하면 전쟁이 끝나고 땅은 빈 땅이 된다', () => {
  const g = front();
  start(g);
  g.do('b', 'deleteAccount');
  assert.equal(g.one("SELECT COUNT(*) AS n FROM wars WHERE state != 'over'").n, 0);
  assert.equal(owner(g, 3), null);
  g.nextDay();
});

test('종전안에 넣은 칸으로 수도를 옮겼으면, 상대가 받아도 그 조건으로는 끝낼 수 없다', () => {
  const g = front();
  const war = start(g);
  const none = { take: [], give: [], money: 0, vassal: null, vassalDays: 0, nap: 0 };
  g.do('b', 'peaceOffer', { war, terms: { ...none, give: [step(8)] } });
  g.do('b', 'moveCapital', { cell: step(8) });
  const offer = g.do('a', 'me').wars[0].offers[0];
  fails(() => g.do('a', 'peaceAnswer', { id: offer.id, accept: true }), /새로 제안/);
  assert.equal(owner(g, 8), 'b');
  assert.equal(g.do('a', 'me').wars.length, 1, '전쟁은 그대로다');
});

test('종전안에 넣은 칸이 그 뒤 담보로 잡혔으면, 상대가 받아도 그 조건으로는 끝낼 수 없다', () => {
  const g = front();
  join(g, 'c', step(-30));
  g.set('c', { treasury: 5000 });
  const war = start(g);
  const none = { take: [], give: [], money: 0, vassal: null, vassalDays: 0, nap: 0 };
  g.do('b', 'peaceOffer', { war, terms: { ...none, give: [step(7)] } });
  g.do('c', 'offerLoan', { to: 'b', amount: 500, rate: 1, days: 2, cells: [step(7)] });
  g.do('b', 'answerLoan', { id: g.do('b', 'me').loans.offers[0].id, accept: true });
  const offer = g.do('a', 'me').wars[0].offers[0];
  fails(() => g.do('a', 'peaceAnswer', { id: offer.id, accept: true }), /새로 제안/);
  assert.ok(g.one('SELECT pledged FROM cells WHERE cell = ?', step(7)).pledged, '담보는 그대로다');
});
