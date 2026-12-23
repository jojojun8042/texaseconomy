// 연속 출석, 친구 초대, 관리자가 여는 이벤트
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, fails, HOME, HOUR, join, kst, newGame, step, T0 } from './helper.js';

const MIN = 60000;
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const open = (o = {}) => { const g = newGame({ playFrom: 0, ...o }); g.boss = (op, body = {}) => g.do('boss', op, { admin: true, ...body }); return g; };
let no = 0;
// 지금부터 ms만큼 공부하고 기록을 보낸다
const study = (g, uid, ms) => { const s = g.now; g.now += ms; return g.do(uid, 'sync', { logs: [{ id: `p${no++}`, end: g.now, segs: [['s', s, g.now]] }] }); };
const nextMorning = (g, uid) => { g.nextDay(); g.now += 5 * HOUR; if (uid) g.do(uid, 'me'); };
const got = (g, uid, re) => g.all('SELECT delta, reason FROM ledger WHERE uid = ? ORDER BY id', uid).filter((r) => re.test(r.reason)).map((r) => r.delta);

// ---------- 연속 출석 ----------

test('하루에 30분을 채워야 출석이고, 나눠서 공부해도 더한다', () => {
  const g = open();
  join(g, 'a', HOME);
  assert.equal(study(g, 'a', 20 * MIN).attend.streak, 0);
  const a = study(g, 'a', 10 * MIN).attend;
  assert.deepEqual([a.streak, a.today, a.days.length], [1, true, 1]);
});

test('3일, 7일, 30일째에 보상을 한 번씩만 준다', () => {
  const g = open();
  join(g, 'a', HOME);
  for (let i = 0; i < 30; i++) { study(g, 'a', 30 * MIN); study(g, 'a', 30 * MIN); nextMorning(g); }
  assert.deepEqual(got(g, 'a', /연속 출석/), [100, 300, 300, 300, 300, 500]);
  const { attend, alerts } = g.do('a', 'me');
  assert.equal(attend.streak, 30, '오늘 아직 안 했어도 어제까지 이어진 날을 보여 준다');
  assert.equal(attend.today, false);
  assert.equal(attend.days.find((d) => d.paid === 500).streak, 30);
  assert.ok(alerts.some((x) => /30일 연속.*500 TD/.test(x.text)));
});

test('하루 빠지면 1일부터 다시 센다', () => {
  const g = open();
  join(g, 'a', HOME);
  for (let i = 0; i < 2; i++) { study(g, 'a', HOUR); nextMorning(g); }
  nextMorning(g);
  assert.equal(g.do('a', 'me').attend.streak, 0);
  assert.equal(study(g, 'a', HOUR).attend.streak, 1);
  assert.deepEqual(got(g, 'a', /연속 출석/), []);
});

test('새벽 5시를 넘긴 공부는 두 날로 나눠서 센다', () => {
  const g = open();
  join(g, 'a', HOME);
  g.now = kst('2026-12-23T04:30:00');
  assert.deepEqual(study(g, 'a', HOUR).attend.days.map((d) => d.day), ['2026-12-22', '2026-12-23']);
});

test('출석 보상은 공부로 번 돈이 아니라서 GDP에 들어가지 않는다', () => {
  const g = open();
  join(g, 'a', HOME);
  for (let i = 0; i < 3; i++) { study(g, 'a', HOUR); if (i < 2) nextMorning(g); }
  assert.deepEqual(got(g, 'a', /연속 출석/), [100]);
  near(g.nation('a').study_td, 100);
});

test('켜지는 날 전의 공부는 출석으로 치지 않는다', () => {
  const g = open({ playFrom: kst('2026-12-24T00:00:00') });
  join(g, 'a', HOME);
  assert.equal(study(g, 'a', HOUR).attend.days.length, 0);
  g.now = kst('2026-12-24T04:00:00');
  assert.equal(study(g, 'a', 30 * MIN).attend.days.length, 0, '24일 새벽 5시 전은 23일이다');
  g.now = kst('2026-12-24T10:00:00');
  assert.deepEqual(study(g, 'a', HOUR).attend.days.map((d) => d.day), ['2026-12-24']);
});

// ---------- 친구 초대 ----------

const code = (g, uid) => g.do(uid, 'inviteCode').invite.code;

test('초대 링크로 온 친구가 3시간을 공부하면 둘 다 500 TD를 한 번 받는다', () => {
  const g = open();
  join(g, 'a', HOME);
  const c = code(g, 'a');
  assert.match(c, /^[A-Z2-9]{8}$/);
  assert.equal(code(g, 'a'), c, '코드는 늘 같다');
  g.do('b', 'register', { nick: '친구', invite: c.toLowerCase() });
  assert.deepEqual(g.do('a', 'me').invite.friends, [{ nick: '친구', done: false }]);
  assert.equal(g.do('b', 'me').invite.waiting, true);
  study(g, 'b', 2 * HOUR);
  assert.deepEqual([got(g, 'a', /초대/), got(g, 'b', /초대/)], [[], []]);
  study(g, 'b', HOUR);
  study(g, 'b', 4 * HOUR);
  assert.deepEqual([got(g, 'a', /초대/), got(g, 'b', /초대/)], [[500], [500]]);
  assert.deepEqual(g.do('a', 'me').invite.friends, [{ nick: '친구', done: true }]);
});

test('초대 보상은 사람 수에 한정이 없다', () => {
  const g = open();
  join(g, 'a', HOME);
  const c = code(g, 'a');
  for (let i = 0; i < 12; i++) { g.do(`f${i}`, 'register', { nick: `친구${i}`, invite: c }); const t = g.now; study(g, `f${i}`, 3 * HOUR); g.now = t; }
  assert.equal(got(g, 'a', /초대/).length, 12);
});

test('틀린 초대 코드여도 가입은 되고, 이미 가입한 사람은 초대로 치지 않는다', () => {
  const g = open();
  join(g, 'a', HOME);
  g.do('b', 'register', { nick: '친구', invite: 'ZZZZZZZZ' });
  g.do('c', 'register', { nick: '셋째', invite: { x: 1 } });
  assert.deepEqual(g.do('a', 'me').invite.friends, []);
  study(g, 'b', 4 * HOUR);
  assert.deepEqual(got(g, 'b', /초대/), []);
});

test('기록을 지우고 다시 가입해도 초대 보상을 또 받을 수 없다', () => {
  const g = open();
  join(g, 'a', HOME);
  const c = code(g, 'a');
  g.do('b', 'register', { nick: '친구', invite: c });
  study(g, 'b', 3 * HOUR);
  g.do('b', 'deleteAccount');
  assert.deepEqual({ ...g.one('SELECT * FROM invited WHERE uid = ?', 'b') }, { uid: 'b', inviter: '', at: 0, ms: 0, done: 1 }, '받았다는 표시만 남는다');
  g.do('b', 'register', { nick: '친구', invite: c });
  study(g, 'b', 3 * HOUR);
  assert.equal(got(g, 'a', /초대/).length, 1);
});

test('초대한 사람이 탈퇴해도 초대받은 사람은 받는다. 탈퇴하면 출석도 지운다', () => {
  const g = open();
  join(g, 'a', HOME);
  g.do('b', 'register', { nick: '친구', invite: code(g, 'a') });
  study(g, 'a', HOUR);
  g.do('a', 'deleteAccount');
  assert.equal(g.all('SELECT * FROM attend WHERE uid = ?', 'a').length, 0);
  study(g, 'b', 3 * HOUR);
  assert.deepEqual(got(g, 'b', /초대/), [500]);
});

test('켜지는 날 전에는 초대할 수 없다', () => {
  const g = open({ playFrom: T0 + DAY });
  join(g, 'a', HOME);
  fails(() => g.do('a', 'inviteCode'), /12월 23일부터/);
});

// ---------- 이벤트 ----------

const farm = (g) => g.run("UPDATE cells SET farms = 1 WHERE owner = 'a'");

test('관리자가 오늘부터 연 이벤트는 정산과 예상에 바로 들어가고, 끝나면 돌아온다', () => {
  const g = open();
  join(g, 'a', HOME); farm(g);
  const before = g.do('a', 'me').nation.forecast.money.facility;
  const r = g.boss('adminEvent', { kind: 'harvest', from: null, days: 2 });
  assert.equal(r.events[0].until, kst('2026-12-24T05:00:00'));
  const me = g.do('a', 'me');
  near(me.nation.forecast.money.facility, before * 2);
  assert.deepEqual([me.event.name, me.event.until], ['풍년', kst('2026-12-24T05:00:00')]);
  g.nextDay();
  near(g.do('a', 'me').nation.report.money.facility, before * 2);
  g.nextDay();
  near(g.do('a', 'me').nation.report.money.facility, before * 2, 0.6);
  assert.equal(g.do('a', 'me').event, null);
  assert.ok(g.do('a', 'me').nation.forecast.money.facility < before * 1.2);
});

test('시험 기간에는 그때 공부한 시간만 1.2배로 받는다', () => {
  const g = open();
  join(g, 'a', HOME);
  g.boss('adminEvent', { kind: 'exam', from: '2026-12-23', days: 1 });
  near(study(g, 'a', HOUR).synced.td, 100);
  nextMorning(g);
  near(study(g, 'a', HOUR).synced.td, 120);
  nextMorning(g);
  near(study(g, 'a', HOUR).synced.td, 100);
});

test('이벤트를 열면 공지가 뜨고, 시작 전에 취소하면 공지도 내려간다', () => {
  const g = open();
  g.boss('adminEvent', { kind: 'tour', from: '2026-12-28', days: 7 });
  const [n] = g.site(g.now).notices;
  assert.match(n.title, /관광 주간/);
  assert.match(n.lines.join(), /1.5배/);
  fails(() => g.boss('adminNoticeDown', { id: n.id }), /저절로/);
  g.boss('adminEventEnd', { id: 1 });
  assert.deepEqual([g.site(g.now).notices.length, g.boss('adminSite').events.length], [0, 0]);
});

test('하고 있는 이벤트를 끝내면 다음 새벽 5시에 끝난다', () => {
  const g = open();
  g.boss('adminEvent', { kind: 'boom', from: null, days: 7 });
  g.boss('adminEventEnd', { id: 1 });
  assert.equal(g.boss('adminSite').events[0].until, kst('2026-12-23T05:00:00'));
  fails(() => g.boss('adminEventEnd', { id: 1 }), /이미/);
});

test('이벤트는 겹치게 열 수 없고, 값이 이상하면 받지 않는다. 관리자만 할 수 있다', () => {
  const g = open();
  join(g, 'a', HOME);
  g.boss('adminEvent', { kind: 'harvest', from: '2026-12-25', days: 3 });
  fails(() => g.boss('adminEvent', { kind: 'exam', from: '2026-12-27', days: 3 }), /겹/);
  g.boss('adminEvent', { kind: 'exam', from: '2026-12-28', days: 3 });
  fails(() => g.boss('adminEvent', { kind: 'x', from: null, days: 3 }), /이벤트/);
  fails(() => g.boss('adminEvent', { kind: 'toString', from: null, days: 3 }), /이벤트/);
  fails(() => g.boss('adminEvent', { kind: 'exam', from: null, days: 0 }), /1~28/);
  fails(() => g.boss('adminEvent', { kind: 'exam', from: '2026-12-01', days: 3 }), /오늘/);
  fails(() => g.boss('adminEvent', { kind: 'exam', from: '2027-02-30', days: 3 }), /날짜/);
  assert.throws(() => g.do('a', 'adminEvent', { kind: 'exam', from: null, days: 3 }), (e) => e.status === 403);
});
