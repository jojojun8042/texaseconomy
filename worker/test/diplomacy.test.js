import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOME, HOUR, fails, give, join, newGame, step } from './helper.js';

const pair = (n = 2) => {
  const g = newGame();
  const ids = ['a', 'b', 'c', 'd', 'e'].slice(0, n);
  ids.forEach((u, i) => join(g, u, step(i * 4)));
  g.now += 8 * DAY; // 새 나라 보호가 끝난 뒤
  return g;
};
const treaty = (g, a, b, kind, days) => {
  g.do(a, 'propose', { kind, to: b, days });
  g.do(b, 'answerTreaty', { id: g.do(b, 'me').treaties.offers.at(-1).id, accept: true });
};

test('조약은 제안하고 수락하면 맺어진다', () => {
  const g = pair();
  g.do('a', 'propose', { kind: 'ally', to: 'b' });
  fails(() => g.do('a', 'propose', { kind: 'ally', to: 'b' }), /이미/);
  assert.equal(g.do('a', 'me').treaties.sent.length, 1);
  g.do('b', 'answerTreaty', { id: g.do('b', 'me').treaties.offers[0].id, accept: true });
  assert.equal(g.do('a', 'me').treaties.list[0].kind, 'ally');
  fails(() => g.do('b', 'propose', { kind: 'ally', to: 'a' }), /이미/);
});

test('거절하거나 48시간이 지나면 없던 일이 된다', () => {
  const g = pair();
  g.do('a', 'propose', { kind: 'trade', to: 'b' });
  g.do('b', 'answerTreaty', { id: g.do('b', 'me').treaties.offers[0].id, accept: false });
  assert.equal(g.do('a', 'me').treaties.list.length, 0);
  g.do('a', 'propose', { kind: 'trade', to: 'b' });
  g.now += 48 * HOUR + 1;
  assert.equal(g.do('b', 'me').treaties.offers.length, 0);
});

test('동맹은 3개까지다', () => {
  const g = pair(5);
  for (const b of ['b', 'c', 'd']) treaty(g, 'a', b, 'ally');
  fails(() => g.do('a', 'propose', { kind: 'ally', to: 'e' }), /3개/);
});

test('불가침은 정한 기간이 지나면 끝난다', () => {
  const g = pair();
  fails(() => g.do('a', 'propose', { kind: 'nap', to: 'b', days: 31 }), /1~30/);
  treaty(g, 'a', 'b', 'nap', 2);
  g.now += 2 * DAY - 1000;
  assert.equal(g.do('a', 'me').treaties.list.length, 1);
  g.now += 2000;
  assert.equal(g.do('a', 'me').treaties.list.length, 0);
});

test('동맹과 무역 협정은 파기하고 24시간 뒤에 끝난다', () => {
  const g = pair();
  treaty(g, 'a', 'b', 'ally');
  g.do('b', 'breakTreaty', { id: g.do('b', 'me').treaties.list[0].id });
  g.now += 23 * HOUR;
  assert.equal(g.do('a', 'me').treaties.list.length, 1);
  g.now += 2 * HOUR;
  assert.equal(g.do('a', 'me').treaties.list.length, 0);
});

test('불가침은 일방적으로 파기할 수 없다', () => {
  const g = pair();
  treaty(g, 'a', 'b', 'nap', 5);
  fails(() => g.do('a', 'breakTreaty', { id: g.do('a', 'me').treaties.list[0].id }), /불가침/);
});

test('속국은 매일 실질 GDP의 10%를 바치고 순위에도 반영된다', () => {
  const g = pair();
  g.do('a', 'me');
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('b', 'a', ?)", g.now + 14 * DAY);
  const before = g.nation('a').treasury;
  const alone = g.do('a', 'me').nation.forecast.treasury;
  const real = g.do('b', 'me').nation.forecast.gdp;
  g.nextDay();
  const got = g.nation('a').treasury - alone;
  assert.ok(Math.abs(got - real * 0.1) < 0.05, `${got} ${real} ${before}`);
  const row = (u) => g.one('SELECT real FROM gdp WHERE uid = ? ORDER BY day DESC LIMIT 1', u).real;
  assert.ok(Math.abs(row('b') - real * 0.9) < 0.05);
  assert.ok(row('a') > real);
});

test('속국은 남은 기간 × 어제 바친 돈을 내면 독립한다', () => {
  const g = pair();
  g.do('a', 'me');
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('b', 'a', ?)", g.now + 14 * DAY);
  fails(() => g.do('b', 'independence'), /하루/);
  g.nextDay();
  const v = g.do('b', 'me').vassal.lord;
  assert.ok(v.price > 0);
  g.set('b', { treasury: v.price });
  g.do('b', 'independence');
  assert.equal(g.do('b', 'me').vassal.lord, null);
  assert.ok(g.nation('b').treasury < 0.02);
});

test('기간이 끝나면 자동으로 독립한다', () => {
  const g = pair();
  g.do('a', 'me');
  g.run("INSERT INTO vassals (uid, lord, until) VALUES ('b', 'a', ?)", g.now + 2 * DAY);
  g.nextDay(3);
  assert.equal(g.do('b', 'me').vassal.lord, null);
  give(g, 'a', step(1));
});
