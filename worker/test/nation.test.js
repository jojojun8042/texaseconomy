import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOME, HOUR, T0, fails, give, join, kst, land, newGame, ring, step } from './helper.js';
import { Game } from '../src/game.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('새 나라는 인구 500명, 1,000 TD, 7일 보호로 시작한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  const me = g.do('a', 'me');
  assert.equal(me.nation.capital, HOME);
  assert.equal(me.nation.pop, 500);
  assert.equal(me.nation.treasury, 1000);
  assert.equal(me.nation.protectedUntil, T0 + 7 * DAY);
  assert.deepEqual(me.nation.indices, { happy: 60, econ: 50, food: 70, health: 60, safety: 60, edu: 50, env: 70 });
  assert.equal(me.nation.capacity, 1000);
});

test('이름과 수도를 확인한다', () => {
  const g = newGame();
  assert.equal(g.do('a', 'me').nation, null);
  fails(() => g.do('a', 'register', { nick: '<b>' }), /이름은/);
  join(g, 'a', HOME, '예준');
  fails(() => g.do('b', 'register', { nick: '예준' }), /이미 쓰는/);
  g.do('b', 'register', { nick: '친구' });
  fails(() => g.do('b', 'capital', { cell: HOME }), /주인이 있는/);
  fails(() => g.do('b', 'capital', { cell: '0_9999' }), /육지/);
  fails(() => g.do('c', 'capital', { cell: step(1) }), /먼저 이름/);
  fails(() => g.do('b', 'buyLand', { cell: step(1) }), /수도/);
});

test('텍사스 랜드에서 온 사람은 포인트 값을 TD로 바꿔 한 번 받는다', () => {
  const g = newGame();
  g.do('a', 'register', { nick: '가나', legacy: { points: 40, cells: [{ pop: 100, farms: 1, wall: true, castle: false }, { pop: 20, farms: 0, wall: false, castle: true }] } });
  g.do('a', 'capital', { cell: HOME });
  // 40 + 땅 20 + 인구 120 + 농장 50 + 벽 30 + 성 100 = 360포인트 → 600 TD
  near(g.nation('a').treasury, 1600);
});

test('다시 가입해도 랜드 보너스를 또 받지 않는다', () => {
  const g = newGame();
  const legacy = { points: 600, cells: [] };
  g.do('a', 'register', { nick: '가나', legacy });
  g.do('a', 'capital', { cell: HOME });
  g.do('a', 'deleteAccount');
  assert.equal(g.do('a', 'me').nation, null);
  assert.equal(g.one('SELECT * FROM cells WHERE cell = ?', HOME), null);
  g.do('a', 'register', { nick: '가나', legacy });
  g.do('a', 'capital', { cell: HOME });
  near(g.nation('a').treasury, 1000);
});

const log = (id, s, e) => ({ id, end: e, segs: [['s', s, e]] });

test('공부한 만큼 국고에 들어오고 같은 기록은 한 번만 센다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.now = T0 + 3 * HOUR;
  const logs = [log('x', T0 + HOUR, T0 + 3 * HOUR)];
  const r = g.do('a', 'sync', { logs });
  near(r.synced.td, 200);
  near(g.nation('a').treasury, 1200);
  near(g.do('a', 'sync', { logs }).synced.td, 0);
  near(g.nation('a').treasury, 1200);
});

test('가입 전 공부와 아직 끝나지 않은 공부는 주지 않는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  near(g.do('a', 'sync', { logs: [log('old', T0 - 2 * HOUR, T0 - HOUR), log('future', T0 + HOUR, T0 + 2 * HOUR)] }).synced.td, 0);
  g.now = T0 + 2 * HOUR;
  near(g.do('a', 'sync', { logs: [log('future', T0 + HOUR, T0 + 2 * HOUR)] }).synced.td, 100);
});

test('공부 확인을 켜면 서버가 들은 시간만 인정한다', () => {
  const g = newGame({ verifyFrom: T0 });
  join(g, 'a', HOME);
  g.now = T0 + HOUR;
  g.do('a', 'study', { on: true });
  g.now = T0 + 2 * HOUR;
  g.do('a', 'study', { on: false });
  g.now = T0 + 5 * HOUR;
  const r = g.do('a', 'sync', { logs: [log('ok', T0 + HOUR, T0 + 2 * HOUR), log('fake', T0 + 3 * HOUR, T0 + 5 * HOUR)] });
  assert.ok(r.synced.td >= 100 && r.synced.td < 106, String(r.synced.td));
  assert.ok(r.synced.missedMs > 1.8 * HOUR);
});

test('공부 끝 알림이 오지 않았어도 다음 날 공부는 인정한다', () => {
  const g = newGame({ verifyFrom: T0 });
  join(g, 'a', HOME);
  g.now = T0 + HOUR;
  g.do('a', 'study', { on: true }); // 끝 알림이 오지 않았다
  g.now = T0 + 25 * HOUR;
  g.do('a', 'study', { on: true });
  g.now = T0 + 27 * HOUR;
  near(g.do('a', 'sync', { logs: [log('next', T0 + 25 * HOUR, T0 + 27 * HOUR)] }).synced.td, 200);
});

test('공부 끝 알림이 오지 않은 채 6시간 안에 다시 시작해도 새 공부를 모두 인정한다', () => {
  const g = newGame({ verifyFrom: T0 });
  join(g, 'a', HOME);
  g.now = T0 + HOUR;
  g.do('a', 'study', { on: true }); // 1시간 공부했지만 끝 알림이 오지 않았다
  g.now = T0 + 5 * HOUR;
  g.do('a', 'study', { on: true });
  g.now = T0 + 8 * HOUR;
  g.do('a', 'study', { on: false });
  const r = g.do('a', 'sync', { logs: [log('first', T0 + HOUR, T0 + 2 * HOUR), log('again', T0 + 5 * HOUR, T0 + 8 * HOUR)] });
  near(r.synced.td, 400);
  near(r.synced.missedMs, 0);
});

test('끝 알림이 없으면 시작한 뒤 6시간까지만 공부한 것으로 본다', () => {
  const g = newGame({ verifyFrom: T0 });
  join(g, 'a', HOME);
  g.now = T0;
  g.do('a', 'study', { on: true });
  g.now = T0 + 11 * HOUR;
  const r = g.do('a', 'sync', { logs: [log('x', T0, T0 + 11 * HOUR)] });
  assert.ok(r.synced.td >= 600 && r.synced.td < 606, String(r.synced.td));
});

test('끝 알림이 늦게 와도 시작한 뒤 6시간까지만 공부한 것으로 본다', () => {
  const g = newGame({ verifyFrom: T0 });
  join(g, 'a', HOME);
  g.now = T0;
  g.do('a', 'study', { on: true });
  g.now = T0 + 11 * HOUR;
  g.do('a', 'study', { on: false });
  const r = g.do('a', 'sync', { logs: [log('x', T0, T0 + 11 * HOUR)] });
  assert.ok(r.synced.td >= 600 && r.synced.td < 606, String(r.synced.td));
});

test('새벽 5시 정산: 세금이 들어오고 예산이 나가고 GDP가 적힌다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.now = T0 + 2 * HOUR;
  g.do('a', 'sync', { logs: [log('x', T0, T0 + 2 * HOUR)] });
  g.nextDay();
  const n = g.nation('a');
  near(n.treasury, 1200 + 54.6 - 28);
  const gdp = g.one('SELECT * FROM gdp WHERE uid = ?', 'a');
  assert.equal(gdp.day, '2026-12-22');
  near(gdp.real, 450);
  near(n.pop, 500 * (1 + (0.005 * (190 / 3 - 40)) / 30));
  assert.equal(n.study_ms, 0, '다음 날 공부는 0부터 센다');
  const report = g.do('a', 'me').nation.report;
  assert.equal(report.day, '2026-12-22');
  near(report.money.tax, 54.6);
});

test('같은 날을 두 번 정산하지 않고, 오래 비워도 하루씩 모두 정산한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.now = T0 + 3 * DAY;
  g.do('a', 'me');
  g.do('a', 'me');
  assert.deepEqual(g.all('SELECT day FROM gdp WHERE uid = ? ORDER BY day', 'a').map((r) => r.day), ['2026-12-22', '2026-12-23', '2026-12-24']);
});

test('국고가 모자라면 예산이 줄어들고 국고는 0 아래로 가지 않는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.set('a', { treasury: 0 });
  const p = g.do('a', 'me').nation.policy;
  p.budgets.welfare = 5000;
  g.do('a', 'policy', { policy: p });
  g.nextDay();
  const n = g.nation('a');
  assert.ok(n.treasury >= 0 && n.treasury < 0.01);
  assert.ok(JSON.parse(n.ix).happy > 60, '있는 만큼은 쓴다');
});

test('다음 정산 예상은 실제 정산과 같다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  give(g, 'a', step(1), step(2));
  g.run('UPDATE cells SET farms = 1, factories = 1 WHERE cell = ?', step(1));
  const f = g.do('a', 'me').nation.forecast;
  g.nextDay();
  const n = g.nation('a');
  near(f.treasury, n.treasury, 0.02);
  near(f.indices.happy, JSON.parse(n.ix).happy, 0.01);
  near(f.pop, n.pop, 0.01);
});

test('설정이 범위를 벗어나면 받지 않는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  const p = g.do('a', 'me').nation.policy;
  p.taxes.income = 99;
  fails(() => g.do('a', 'policy', { policy: p }), /범위/);
});

test('화폐 발행은 7일에 한 번, 국고의 5%까지다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  fails(() => g.do('a', 'print', { amount: 51 }), /5%/);
  g.do('a', 'print', { amount: 50 });
  near(g.nation('a').treasury, 1050);
  near(g.nation('a').cpi, 105);
  assert.equal(g.do('a', 'me').nation.printed, true);
  fails(() => g.do('a', 'print', { amount: 1 }), /7일에 한 번/);
  g.nextDay(6);
  fails(() => g.do('a', 'print', { amount: 1 }), /7일에 한 번/);
  g.nextDay();
  assert.equal(g.do('a', 'me').nation.printed, false);
  g.do('a', 'print', { amount: 1 });
});

test('징병은 인구의 20%까지, 전쟁이 없을 때만 해산한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  fails(() => g.do('a', 'soldiers', { n: 101 }), /20%/);
  g.do('a', 'soldiers', { n: 100 });
  assert.equal(g.nation('a').soldiers, 100);
  const before = g.nation('a').treasury;
  g.nextDay();
  near(g.nation('a').treasury, before + 54.6 * 0.8 - 28 - 10);
  g.do('a', 'soldiers', { n: 0 });
});

test('수도는 500 TD로 옮기고 7일 동안 다시 못 옮긴다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  give(g, 'a', step(1), step(2));
  g.do('a', 'moveCapital', { cell: step(1) });
  near(g.nation('a').treasury, 500);
  fails(() => g.do('a', 'moveCapital', { cell: step(2) }), /7일/);
  fails(() => g.do('a', 'moveCapital', { cell: step(5) }), /내 땅/);
});

test('위기: 반란이 나면 수도가 아닌 칸 하나가 빈 땅이 된다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  give(g, 'a', step(1));
  g.set('a', { ix: { happy: 60, econ: 50, food: 70, health: 60, safety: 12, edu: 50, env: 70 } });
  g.nextDay();
  assert.equal(g.one('SELECT * FROM cells WHERE cell = ?', step(1)), null);
  assert.ok(g.one('SELECT * FROM cells WHERE cell = ?', HOME));
  assert.ok(g.do('a', 'me').alerts.some((a) => /반란/.test(a.text)));
});

test('지수가 30 아래로 내려가기 하루 전에 알려준다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  const p = g.do('a', 'me').nation.policy;
  for (const k of Object.keys(p.budgets)) p.budgets[k] = 0;
  g.do('a', 'policy', { policy: p });
  g.set('a', { ix: { happy: 60, econ: 50, food: 38, health: 60, safety: 60, edu: 50, env: 70 } });
  g.nextDay(); // 식량 33 → 내일 28
  assert.ok(g.do('a', 'me').alerts.some((a) => /식량/.test(a.text) && /내일/.test(a.text)));
});

test('30일 넘게 안 들어오면 수도만 남고 순위에서 빠진다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  give(g, 'a', step(1));
  for (let i = 0; i < 31; i++) { g.nextDay(); g.do('b', 'me'); }
  assert.equal(g.all('SELECT * FROM cells WHERE owner = ?', 'a').length, 1);
  assert.ok(!g.do('b', 'ranking', { kind: 'total' }).list.some((r) => r.id === 'a'));
  assert.equal(g.do('b', 'world').owners.a.resting, true);
  g.do('a', 'me');
  assert.equal(g.do('b', 'world').owners.a.resting, false);
});

test('30일 넘게 쉬어도 대출 담보로 잡힌 칸은 빈 땅이 되지 않는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'c', step(-30));
  give(g, 'a', step(1), step(2));
  g.set('c', { treasury: 5000 });
  g.do('c', 'offerLoan', { to: 'a', amount: 500, rate: 1, days: 30, cells: [step(2)] });
  g.do('a', 'answerLoan', { id: g.do('a', 'me').loans.offers[0].id, accept: true });
  g.set('a', { last_seen: g.now - 10 * DAY }); // 갚는 날보다 먼저 30일이 차게
  for (let i = 0; i < 22; i++) { g.nextDay(); g.do('c', 'me'); }
  assert.ok(g.one("SELECT 1 AS x FROM loans WHERE state = 'on'"), '대출은 아직 갚기 전이다');
  assert.equal(g.one('SELECT owner FROM cells WHERE cell = ?', step(1)), null, '담보가 아닌 칸은 빈 땅이 된다');
  assert.equal(g.one('SELECT owner FROM cells WHERE cell = ?', step(2))?.owner, 'a');
});

test('주택이 있으면 정산 때 인구가 더 빨리 는다', () => {
  const grow = (houses) => {
    const g = newGame();
    join(g, 'a', HOME);
    if (houses) g.run('UPDATE cells SET houses = ? WHERE owner = ?', houses, 'a');
    g.nextDay();
    return g.nation('a').pop;
  };
  assert.ok(Math.abs(grow(2) - grow(0) - 500 * 0.002) < 1e-6);
});

test('주간 순위는 월요일부터, 1위에게 배지를 준다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  join(g, 'b', step(6));
  give(g, 'b', step(7));
  g.run('UPDATE cells SET factories = 3 WHERE cell = ?', step(7));
  g.nextDay();
  const r = g.do('a', 'ranking', { kind: 'week' });
  assert.deepEqual(r.list.map((x) => x.id), ['b', 'a']);
  assert.equal(r.from, '2026-12-21');
  while (g.now < kst('2026-12-28T05:00:00')) g.nextDay();
  assert.equal(g.do('a', 'ranking', { kind: 'week' }).list.length, 0, '새 주가 시작됐다');
  assert.equal(g.do('a', 'ranking', { kind: 'total' }).list.length, 2);
  assert.ok(g.do('b', 'me').badges.some((x) => /주간 1위/.test(x.label)));
  while (g.now < kst('2027-01-01T05:00:00')) g.nextDay();
  assert.ok(g.do('b', 'me').badges.some((x) => /12월 월간 1위/.test(x.label)));
  assert.ok(g.do('a', 'me').badges.some((x) => /12월 월간 2위/.test(x.label)));
});

test('알림을 읽었다고 적는다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.alert('a', 'test', '시험이에요', g.now);
  const me = g.do('a', 'me');
  assert.equal(me.nation.seenAlert, 0);
  assert.equal(g.do('a', 'seenAlerts', { id: me.alerts[0].id }).nation.seenAlert, me.alerts[0].id);
});

test('지도는 바뀐 것이 없으면 짧게 답한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  const w = g.do('a', 'world');
  assert.equal(w.cells.length, 1);
  assert.equal(g.do('a', 'world', { v: w.version }).same, true);
  give(g, 'a', step(1));
  assert.equal(ring(HOME, 1).length, 6);
});

test('저장하기 전에 바뀐 설정으로 미리 계산해 본다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  const p = g.do('a', 'me').nation.policy;
  p.taxes.income = 50;
  const before = g.do('a', 'me').nation.forecast;
  const r = g.do('a', 'preview', { policy: p });
  assert.ok(r.forecast.money.income > before.money.income);
  assert.ok(r.forecast.indices.happy < before.indices.happy);
  assert.equal(g.do('a', 'me').nation.policy.taxes.income, 20, '저장되지 않는다');
  p.taxes.income = 51;
  fails(() => g.do('a', 'preview', { policy: p }), /범위/);
});

test('튜토리얼을 봤다는 표시는 계정에 남고, 나라의 다른 것은 건드리지 않는다', () => {
  const g = newGame();
  join(g, 'a', HOME); join(g, 'b');
  assert.equal(g.do('a', 'me').nation.tutorialDone, false);
  const before = g.do('a', 'me');
  const after = g.do('a', 'tutorialDone');
  assert.equal(after.nation.tutorialDone, true);
  assert.deepEqual({ ...after, nation: { ...after.nation, tutorialDone: false } }, before);
  g.nextDay();
  assert.equal(g.do('a', 'me').nation.tutorialDone, true, '다른 기기나 다음 날에도 그대로다');
  assert.equal(g.do('b', 'me').nation.tutorialDone, false, '다른 사람에게는 영향이 없다');
  fails(() => g.do('c', 'tutorialDone'), /먼저 이름을/);
});

test('튜토리얼 표시가 없던 때의 저장소를 켜도 나라는 그대로고, 모두 아직 안 본 것으로 시작한다', () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.set('a', { treasury: 4321.5 });
  g.sql('ALTER TABLE nations DROP COLUMN tutorial_done');
  const old = g.nation('a');
  const exec = (s) => s.split(';').filter((x) => x.trim()).forEach((x) => g.sql(x));
  const now = new Game({ sql: g.sql, exec, atomic: g.atomic, land, rand: () => 0 }, g.now);
  assert.deepEqual({ ...now.nation('a') }, { ...old, tutorial_done: 0 });
  assert.equal(now.handle({ uid: 'a', op: 'me' }, g.now).nation.tutorialDone, false);
});
