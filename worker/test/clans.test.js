import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOME, HOUR, fails, join, newGame, step } from './helper.js';

const group = (n) => {
  const g = newGame();
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  ids.forEach((u, i) => join(g, u, step(i * 2)));
  g.do('p0', 'clanCreate', { name: '텍사스' });
  const code = g.do('p0', 'me').clan.mine.code;
  return { g, ids, code, add: (u) => { g.do(u, 'clanJoin', { code }); g.do('p0', 'clanAnswer', { id: u, accept: true }); } };
};

test('초대 코드로 신청하고 클랜장이 승인한다', () => {
  const { g, code } = group(3);
  g.do('p1', 'clanJoin', { code: code.toLowerCase() });
  assert.equal(g.do('p1', 'me').clan.asked, '텍사스');
  fails(() => g.do('p1', 'clanAnswer', { id: 'p1', accept: true }), /클랜장/);
  g.do('p0', 'clanAnswer', { id: 'p1', accept: true });
  assert.equal(g.do('p1', 'me').clan.mine.members.length, 2);
  g.do('p2', 'clanJoin', { code });
  g.do('p0', 'clanAnswer', { id: 'p2', accept: false });
  assert.equal(g.do('p2', 'me').clan.mine, null);
});

test('인원은 8명까지다', () => {
  const { g, ids, add, code } = group(9);
  ids.slice(1, 8).forEach(add);
  fails(() => { g.do('p8', 'clanJoin', { code }); g.do('p0', 'clanAnswer', { id: 'p8', accept: true }); }, /8명/);
});

test('금고에 기부하고 클랜장이 하루 한 번 500 TD까지 지원한다', () => {
  const { g, add } = group(3);
  add('p1');
  g.do('p1', 'clanDonate', { amount: 700 });
  assert.equal(g.nation('p1').treasury, 300);
  fails(() => g.do('p1', 'clanGrant', { id: 'p1', amount: 100 }), /클랜장/);
  fails(() => g.do('p0', 'clanGrant', { id: 'p1', amount: 501 }), /500/);
  fails(() => g.do('p0', 'clanGrant', { id: 'p2', amount: 100 }), /클랜/);
  g.do('p0', 'clanGrant', { id: 'p1', amount: 500 });
  assert.equal(g.nation('p1').treasury, 800);
  fails(() => g.do('p0', 'clanGrant', { id: 'p1', amount: 100 }), /하루에 한 번/);
  g.nextDay();
  fails(() => g.do('p0', 'clanGrant', { id: 'p1', amount: 300 }), /금고/);
  g.do('p0', 'clanGrant', { id: 'p1', amount: 200 });
});

test('강퇴되면 24시간 동안 다른 클랜에 못 들어간다', () => {
  const { g, add, code } = group(3);
  add('p1');
  g.do('p0', 'clanKick', { id: 'p1' });
  fails(() => g.do('p1', 'clanJoin', { code }), /24시간/);
  g.now += DAY + HOUR;
  g.do('p1', 'clanJoin', { code });
});

test('클랜장이 나가면 가장 오래 있던 사람이 이어받고, 모두 나가면 없어진다', () => {
  const { g, add } = group(3);
  add('p1'); g.now += 1000; add('p2');
  g.do('p0', 'clanLeave');
  assert.equal(g.do('p1', 'me').clan.mine.leader, 'p1');
  g.do('p1', 'clanLeave'); g.do('p2', 'clanLeave');
  assert.equal(g.all('SELECT * FROM clans').length, 0);
});

test('클랜 순위는 클랜원의 GDP를 더한다', () => {
  const { g, add } = group(3);
  add('p1');
  g.nextDay();
  const r = g.do('p0', 'ranking', { kind: 'clanWeek' });
  const each = g.do('p0', 'ranking', { kind: 'week' }).list;
  assert.equal(r.list.length, 1);
  assert.ok(Math.abs(r.list[0].value - each.filter((x) => x.id !== 'p2').reduce((s, x) => s + x.value, 0)) < 0.05);
  assert.equal(HOME, step(0));
});

test('클랜 목록은 자리가 있는 클랜부터 보여 주고 초대 코드는 숨긴다', () => {
  const { g, ids, add, code } = group(11);
  ids.slice(1, 8).forEach(add);
  g.do('p8', 'clanCreate', { name: '작은별' });
  g.do('p9', 'clanCreate', { name: '큰별' });
  g.do('p10', 'clanJoin', { code: g.do('p9', 'me').clan.mine.code });
  g.do('p9', 'clanAnswer', { id: 'p10', accept: true });
  g.do('late', 'register', { nick: '구경꾼' });
  const { list } = g.do('late', 'clans');
  assert.deepEqual(list.map((c) => [c.name, c.members.length, c.stop]), [['큰별', 2, ''], ['작은별', 1, ''], ['텍사스', 8, 'full']]);
  assert.deepEqual([list[0].leader, list[0].members], ['p9', [{ id: 'p9', nick: 'p9_나라' }, { id: 'p10', nick: 'p10_나라' }]]);
  assert.ok(!JSON.stringify(list).includes(code));
  assert.ok(!JSON.stringify(list).includes('money'));
});

test('목록에서 고른 클랜에 신청하고 클랜장이 승인해야 들어간다', () => {
  const { g } = group(2);
  const [{ id }] = g.do('p1', 'clans').list;
  g.do('p1', 'clanJoin', { id });
  const p1 = g.do('p1', 'me').clan;
  assert.deepEqual([p1.mine, p1.asked], [null, '텍사스']);
  assert.deepEqual(g.do('p0', 'me').clan.mine.requests, [{ id: 'p1', nick: 'p1_나라' }]);
  g.do('p0', 'clanAnswer', { id: 'p1', accept: true });
  assert.equal(g.do('p1', 'me').clan.mine.name, '텍사스');
  fails(() => g.do('p1', 'clanJoin', { id }), /이미 클랜/);
});

test('목록에서 꽉 찬 클랜이나 없어진 클랜에는 신청할 수 없다', () => {
  const { g, ids, add } = group(9);
  ids.slice(1, 8).forEach(add);
  const [{ id }] = g.do('p8', 'clans').list;
  fails(() => g.do('p8', 'clanJoin', { id }), /8명/);
  for (const bad of [id + 1, String(id), null, {}]) fails(() => g.do('p8', 'clanJoin', { id: bad }), /없어진 클랜/);
  assert.equal(g.do('p8', 'me').clan.asked, null);
});

test('나와 전쟁 중인 나라가 있는 클랜은 목록에 이유가 보이고 신청할 수 없다', () => {
  const { g } = group(3);
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('p1', 'p0', 0, 0, 'soon')");
  const [{ id, stop }] = g.do('p1', 'clans').list;
  assert.equal(stop, 'war');
  fails(() => g.do('p1', 'clanJoin', { id }), /전쟁 중/);
  assert.equal(g.do('p2', 'clans').list[0].stop, '');
});

test('정지되거나 점검 중이어도 클랜 목록은 보이고 신청은 안 된다', () => {
  const { g } = group(2);
  const [{ id }] = g.do('p1', 'clans').list;
  g.setMeta('pause', JSON.stringify({ from: g.now - 1, until: g.now + HOUR, reason: '시험' }));
  assert.equal(g.do('p1', 'clans').list.length, 1);
  fails(() => g.do('p1', 'clanJoin', { id }), /점검/);
  g.setMeta('pause', 'null');
  g.set('p1', { suspended_from: g.now - 1, suspended_until: g.now + HOUR });
  assert.equal(g.do('p1', 'clans').list.length, 1);
  fails(() => g.do('p1', 'clanJoin', { id }), /정지/);
});
