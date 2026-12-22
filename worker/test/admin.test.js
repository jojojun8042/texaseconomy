// 관리자 화면이 부르는 요청들. 누가 할 수 있는지, 무엇이 바뀌고 무엇이 남는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { isAdmin } from '../src/auth.js';
import { Game } from '../src/game.js';
import { SCHEMA } from '../src/schema.js';
import { DEFAULT_POLICY } from '../../shared/economy.js';
import { START_INDICES } from '../../shared/indices.js';
import { MINUTE } from '../../shared/time.js';
import { DAY, HOME, HOUR, fails, give, join, land, newGame, ring, step, T0 } from './helper.js';

const OPEN = { limitsFrom: 0, namesFrom: 0 }; // 약관과 방침이 바뀐 뒤
function setup(opts = OPEN) {
  const g = newGame(opts);
  join(g, 'a', HOME, '가나라');
  join(g, 'b', step(8), '나나라');
  g.boss = (op, body = {}) => g.do('boss', op, { admin: true, ...body });
  // 화면처럼 지금 값을 읽어서 바꾼다
  g.edit = (id, to, reason = '시험') => {
    const now = g.boss('adminNation', { id }).values;
    return g.boss('adminEdit', { id, reason, changes: Object.fromEntries(Object.entries(to).map(([k, v]) => [k, { from: now[k], to: v }])) });
  };
  return g;
}
const lastAlert = (g, uid) => ({ ...g.one('SELECT kind, text FROM alerts WHERE uid = ? ORDER BY id DESC', uid) });
// 화면에 보이는 대로 이어 붙인 기록
const logs = (g) => g.all('SELECT * FROM admin_log ORDER BY id').map(({ extra, ...l }) => ({ ...l, detail: l.detail + extra }));

// ---------- 누가 ----------

test('목록에 적힌, 구글이 확인한 이메일만 관리자다', () => {
  assert.equal(isAdmin('boss@dev.test', ' Boss@dev.test , two@dev.test'), true);
  assert.equal(isAdmin('two@dev.test', 'boss@dev.test,two@dev.test'), true);
  assert.equal(isAdmin('x@dev.test', 'boss@dev.test'), false);
  for (const list of [undefined, '', ' , ']) for (const email of [null, undefined, '', 'boss@dev.test']) assert.equal(isAdmin(email, list), false);
});

test('관리자가 아니면 모든 관리자 요청이 막힌다', () => {
  const g = setup();
  for (const op of ['adminHome', 'adminNation', 'adminEdit', 'adminLand', 'adminAlert', 'adminSuspend', 'adminUnsuspend']) {
    for (const admin of [undefined, false, 'true', 1]) assert.throws(() => g.do('a', op, { id: 'b', admin }), (e) => e.status === 403 && /관리자만/.test(e.message), op);
  }
  assert.equal(logs(g).length, 0);
});

test('나라가 없는 계정도 관리자면 볼 수 있다', () => {
  const g = setup();
  assert.equal(g.boss('adminHome').nations.length, 2);
  assert.equal(g.nation('boss'), null);
});

// ---------- 보기 ----------

test('한눈에 보기는 모든 나라를 더해서 보여 준다', () => {
  const g = setup();
  g.do('a', 'deposit', { amount: 300 });
  give(g, 'a', step(1));
  const h = g.boss('adminHome');
  assert.deepEqual([h.totals.nations, h.totals.active, h.totals.suspended, h.totals.treasury, h.totals.deposit, h.totals.pop, h.totals.cells], [2, 2, 0, 1700, 300, 1000, 3]);
  assert.equal(h.settled, Number(g.meta('settled')));
  assert.equal(h.prices.of, 16);
  const a = h.nations.find((n) => n.id === 'a');
  assert.deepEqual([a.nick, a.treasury, a.deposit, a.cells, a.credit, a.suspendedUntil, a.flags], ['가나라', 700, 300, 2, 'B', 0, []]);
});

test('나라를 들여다봐도 그 나라가 접속한 것으로 치지 않는다', () => {
  const g = setup();
  g.now += 3 * DAY;
  const seen = g.nation('a').last_seen;
  const d = g.boss('adminNation', { id: 'a' });
  assert.equal(g.nation('a').last_seen, seen);
  assert.equal(d.info.nation.nick, '가나라');
  assert.ok(d.info.loans && d.info.stocks && d.info.ledger.length);
  fails(() => g.boss('adminNation', { id: '없음' }), /없는 나라/);
});

test('공부 기록은 날마다 더해 보여 주고, 한도에 가까우면 표시한다', () => {
  const g = setup();
  const study = (uid, id, s, ms) => { g.now = Math.max(g.now, s + ms); g.do(uid, 'sync', { logs: [{ id, end: s + ms, segs: [['s', s, s + ms]] }] }); };
  study('b', 'y1', T0, 5 * HOUR);
  study('a', 'x1', T0, 5.6 * HOUR);
  study('a', 'x2', T0 + 6 * HOUR, 5.5 * HOUR);
  const row = (id) => g.boss('adminHome').nations.find((n) => n.id === id);
  assert.deepEqual(row('b').flags, []);
  assert.deepEqual(row('a').flags, ['day', 'streak']);
  assert.equal(row('a').weekMs, 666 * MINUTE);
  const { study: s } = g.boss('adminNation', { id: 'a' });
  assert.equal(s.days.reduce((x, d) => x + d.ms, 0), 666 * MINUTE);
  assert.equal(s.sessions.length, 2);
});

// ---------- 값 고치기 ----------

test('국고를 고치면 국고 내역과 알림과 기록에 이유가 남는다', () => {
  const g = setup();
  const d = g.edit('a', { treasury: 1500 }, '오류 보상');
  assert.equal(d.values.treasury, 1500);
  assert.equal(g.nation('a').treasury, 1500);
  const l = g.one("SELECT * FROM ledger WHERE uid = 'a' ORDER BY id DESC");
  assert.deepEqual([l.delta, l.reason, l.balance], [500, '운영자 조정: 오류 보상', 1500]);
  assert.deepEqual(lastAlert(g, 'a'), { kind: 'admin', text: '운영자가 국고를 1,000 TD에서 1,500 TD로 바꿨어요. 이유: 오류 보상' });
  const [x] = logs(g);
  assert.deepEqual([x.at, x.admin, x.action, x.target, x.detail, x.reason], [g.now, 'boss', 'edit', 'a', '국고 1,000 TD → 1,500 TD', '오류 보상']);
  assert.equal(g.nation('b').treasury, 1000);
});

test('여러 값을 한꺼번에 고친다', () => {
  const g = setup();
  give(g, 'a', step(1));
  g.edit('a', { nick: '새나라', deposit: 20.5, pop: 900, soldiers: 100, happy: 80, env: 12.5, cpi: 120, credit: 'A', protect: 0 });
  const n = g.nation('a');
  const ix = JSON.parse(n.ix);
  assert.deepEqual([n.nick, n.deposit, n.pop, n.soldiers, ix.happy, ix.env, ix.econ, n.cpi, n.credit, n.protected_until], ['새나라', 20.5, 900, 100, 80, 12.5, 50, 120, 'A', g.now]);
  assert.equal(logs(g).length, 1);
  assert.match(lastAlert(g, 'a').text, /나라 이름.*예금.*인구.*군인.*행복.*환경.*물가.*신용등급.*보호 기간/);
  g.edit('a', { protect: 5 });
  assert.match(lastAlert(g, 'a').text, /보호 기간을 없음에서 5일로 바꿨어요/);
  assert.equal(g.nation('a').protected_until, g.now + 5 * DAY);
});

test('규칙에 어긋나는 값은 아무것도 바꾸지 않고 막는다', () => {
  const g = setup();
  const before = JSON.stringify(g.nation('a'));
  for (const [to, why] of [
    [{ treasury: -1 }, /국고/], [{ treasury: 1e10 }, /국고/], [{ treasury: '100' }, /국고/], [{ happy: 101 }, /행복/], [{ cpi: 80 }, /물가/], [{ credit: 'S' }, /신용등급/],
    [{ pop: 99999 }, /살 수 있는/], [{ soldiers: 501 }, /군인/], [{ soldiers: 1.5 }, /군인/], [{ protect: 31 }, /보호/], [{ nick: '나나라' }, /이미 쓰는/], [{ nick: '!' }, /이름/], [{ 이상한것: 1 }, /고칠 수 없는/], [{ constructor: 1 }, /고칠 수 없는/],
    [{ treasury: 2000, happy: 500 }, /행복/],
  ]) fails(() => g.edit('a', to), why);
  fails(() => g.edit('a', { treasury: 2000 }, ''), /이유/);
  fails(() => g.edit('a', { treasury: 2000 }, 'ㄱ'.repeat(101)), /이유/);
  fails(() => g.edit('a', {}), /바꿀 값/);
  fails(() => g.edit('a', { treasury: 1000 }), /바꿀 값/);
  assert.equal(JSON.stringify(g.nation('a')), before);
  assert.equal(logs(g).length, 0);
});

test('보고 있던 값이 그 사이에 바뀌었으면 덮어쓰지 않는다', () => {
  const g = setup();
  g.do('a', 'deposit', { amount: 100 });
  fails(() => g.boss('adminEdit', { id: 'a', reason: '시험', changes: { treasury: { from: 1000, to: 2000 } } }), /그 사이에/);
  assert.equal(g.nation('a').treasury, 900);
});

test('군인은 전쟁 중에 줄일 수 없고, 인구는 군인보다 적게 할 수 없다', () => {
  const g = setup();
  g.set('a', { soldiers: 50 });
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES ('a', 'b', 0, 0, 'on')");
  fails(() => g.edit('a', { soldiers: 10 }), /전쟁/);
  g.edit('a', { soldiers: 60 });
  fails(() => g.edit('a', { pop: 40 }), /군인/);
});

// ---------- 땅 ----------

const landDo = (g, id, kind, more) => g.boss('adminLand', { id, kind, reason: '시험', ...more });

test('빈 칸을 주고, 비운다', () => {
  const g = setup();
  const d = landDo(g, 'a', 'give', { cells: [step(1), step(3)] });
  assert.equal(d.info.cells.length, 3);
  assert.equal(logs(g)[0].detail, `땅 2칸 주기 (${step(1)}, ${step(3)})`);
  assert.match(lastAlert(g, 'a').text, /운영자가 땅 2칸을 줬어요. 이유: 시험/);
  fails(() => landDo(g, 'a', 'give', { cells: [step(8)] }), /주인이 있는/);
  fails(() => landDo(g, 'a', 'give', { cells: ['999_999'] }), /육지/);
  fails(() => landDo(g, 'a', 'give', { cells: [] }), /골라/);
  const v = g.meta('version');
  fails(() => landDo(g, 'a', 'free', { cells: [step(1)], confirm: '나나라' }), /나라 이름/);
  landDo(g, 'a', 'free', { cells: [step(1), step(3)], confirm: '가나라' });
  assert.equal(g.all("SELECT * FROM cells WHERE owner = 'a'").length, 1);
  assert.notEqual(g.meta('version'), v, '지도를 다시 받게 한다');
});

test('비울 수 없는 칸은 막고, 하나라도 안 되면 모두 그대로 둔다', () => {
  const g = setup();
  give(g, 'a', step(1), step(2));
  const free = (...cells) => () => landDo(g, 'a', 'free', { cells, confirm: '가나라' });
  fails(free(step(1), HOME), /수도/);
  fails(free(step(1), step(8)), /이 나라의 땅/);
  g.run('UPDATE cells SET pledged = 3 WHERE cell = ?', step(2));
  fails(free(step(1), step(2)), /담보/);
  g.run("UPDATE cells SET pledged = 0, occupier = 'b', war = 1 WHERE cell = ?", step(2));
  fails(free(step(1), step(2)), /점령/);
  g.run("UPDATE cells SET occupier = NULL, war = 0, ports = 1 WHERE cell = ?", step(2));
  g.run("INSERT INTO port_passes (uid, owner, days, fee, state, at, ends_at) VALUES ('b', 'a', 5, 0, 'on', ?, ?)", g.now, g.now + DAY);
  fails(free(step(1), step(2)), /항구/);
  assert.equal(g.all("SELECT * FROM cells WHERE owner = 'a'").length, 3);
});

test('땅을 비우면 살 곳이 없는 인구가 준다', () => {
  const g = setup();
  give(g, 'a', step(1));
  g.set('a', { pop: 1500 });
  landDo(g, 'a', 'free', { cells: [step(1)], confirm: '가나라' });
  assert.equal(g.nation('a').pop, 1000);
});

test('건물을 돈 없이 더하고 뺀다. 한 칸 규칙은 그대로 지킨다', () => {
  const g = setup();
  g.set('a', { treasury: 0 });
  landDo(g, 'a', 'build', { cells: [HOME], building: 'factory' });
  landDo(g, 'a', 'build', { cells: [HOME], building: 'fort' });
  fails(() => landDo(g, 'a', 'build', { cells: [HOME], building: 'fort' }), /1개만/);
  fails(() => landDo(g, 'a', 'build', { cells: [HOME], building: 'port' }), /바다/);
  fails(() => landDo(g, 'a', 'build', { cells: [HOME], building: 'constructor' }), /건물/);
  landDo(g, 'a', 'build', { cells: [HOME], building: 'house' });
  fails(() => landDo(g, 'a', 'build', { cells: [HOME], building: 'farm' }), /3개까지/);
  landDo(g, 'a', 'demolish', { cells: [HOME], building: 'factory' });
  fails(() => landDo(g, 'a', 'demolish', { cells: [HOME], building: 'factory' }), /없는 건물/);
  const c = g.one('SELECT * FROM cells WHERE cell = ?', HOME);
  assert.deepEqual([c.factories, c.forts, c.houses], [0, 1, 1]);
  assert.equal(g.nation('a').treasury, 0);
  assert.equal(logs(g).at(-1).detail, `공장 빼기 (${HOME})`);
});

test('수도를 기다리지 않고 옮긴다', () => {
  const g = setup();
  give(g, 'a', step(1));
  g.run('UPDATE cells SET sale = 100 WHERE cell = ?', step(1));
  landDo(g, 'a', 'capital', { cells: [step(1)] });
  assert.equal(g.nation('a').capital, step(1));
  assert.equal(g.one('SELECT sale FROM cells WHERE cell = ?', step(1)).sale, null);
  fails(() => landDo(g, 'a', 'capital', { cells: [step(1)] }), /이미 수도/);
  fails(() => landDo(g, 'a', 'capital', { cells: [step(8)] }), /이 나라의 땅/);
});

// ---------- 알림 ----------

test('한 나라나 모두에게 알림을 보낸다', () => {
  const g = setup();
  assert.equal(g.boss('adminAlert', { id: 'a', text: ' 이름을 바꿔 주세요. ' }).sent, 1);
  assert.deepEqual(lastAlert(g, 'a'), { kind: 'admin', text: '운영자가 보낸 알림이에요. 이름을 바꿔 주세요.' });
  assert.equal(g.all("SELECT * FROM alerts WHERE uid = 'b'").length, 0);
  assert.equal(g.boss('adminAlert', { id: null, text: '내일 점검해요.' }).sent, 2);
  assert.match(lastAlert(g, 'b').text, /내일 점검해요/);
  assert.deepEqual(logs(g).map((l) => [l.target, l.detail]), [['a', '알림: 이름을 바꿔 주세요.'], ['', '모두에게 알림: 내일 점검해요.']]);
  for (const text of ['', '  ', 'ㄱ'.repeat(301), 5]) fails(() => g.boss('adminAlert', { id: 'a', text }), /300자/);
  fails(() => g.boss('adminAlert', { text: '받을 나라를 빠뜨림' }), /없는 나라/);
});

// ---------- 정지 ----------

test('정지된 사람은 보기와 기록 삭제만 할 수 있고, 풀리면 다시 할 수 있다', () => {
  const g = setup();
  g.boss('adminSuspend', { id: 'a', days: 3, reason: '꾸민 공부 기록' });
  const me = g.do('a', 'me');
  assert.deepEqual(me.suspended, { until: g.now + 3 * DAY, reason: '꾸민 공부 기록', forever: false });
  assert.match(lastAlert(g, 'a').text, /3일.*정지.*꾸민 공부 기록/);
  for (const [op, body] of [['deposit', { amount: 1 }], ['buyLand', { cell: step(1) }], ['rename', { nick: '몰래' }], ['sync', { logs: [] }]]) assert.throws(() => g.do('a', op, body), (e) => e.status === 403 && /정지/.test(e.message), op);
  g.do('a', 'world'); g.do('a', 'study', { on: true }); g.do('a', 'seenAlerts', { id: 1 }); g.do('a', 'tutorialDone'); g.do('a', 'ranking', { kind: 'week' });
  g.do('b', 'deposit', { amount: 1 });
  assert.equal(g.boss('adminHome').totals.suspended, 1);
  g.now += 3 * DAY + 1;
  g.do('a', 'deposit', { amount: 1 });
  assert.equal(g.do('a', 'me').suspended, null);
});

test('정지를 바로 풀 수 있고, 영구 정지도 된다', () => {
  const g = setup();
  const d = g.boss('adminSuspend', { id: 'a', days: 0, reason: '여러 계정' });
  assert.equal(d.info.suspended.forever, true);
  g.boss('adminUnsuspend', { id: 'a' });
  g.do('a', 'deposit', { amount: 1 });
  fails(() => g.boss('adminUnsuspend', { id: 'a' }), /정지된 나라가 아니에요/);
  for (const days of [-1, 1.5, 366, '3', undefined]) fails(() => g.boss('adminSuspend', { id: 'a', days, reason: 'x' }), /정지 기간/);
  fails(() => g.boss('adminSuspend', { id: 'a', days: 1 }), /이유/);
  fails(() => g.do('a', 'adminSuspend', { admin: true, id: 'a', days: 1, reason: 'x' }), /내 나라/);
  assert.deepEqual(logs(g).map((l) => [l.action, l.detail]), [['suspend', '영구 정지'], ['unsuspend', '정지 풀기']]);
});

test('정지된 동안 공부한 시간은 풀린 뒤에도 돈이 되지 않는다', () => {
  const g = setup();
  g.now += HOUR;
  const from = g.now;
  g.boss('adminSuspend', { id: 'a', days: 1, reason: 'x' });
  g.now = from + DAY + 2 * HOUR;
  const log = (id, s, e) => ({ id, end: e, segs: [['s', s, e]] });
  const r = g.do('a', 'sync', { logs: [log('전', from - HOUR / 2, from + HOUR / 2), log('중', from + 3 * HOUR, from + 5 * HOUR), log('후', from + DAY - HOUR, from + DAY + HOUR)] });
  assert.equal(r.synced.ms, 1.5 * HOUR);
});

test('정지 중에 기록을 지우고 다시 가입해도 남은 기간 동안 정지가 이어진다', () => {
  const g = setup();
  g.boss('adminSuspend', { id: 'a', days: 3, reason: '꾸민 공부 기록' });
  const until = g.now + 3 * DAY;
  g.now += DAY;
  g.do('a', 'deleteAccount');
  assert.deepEqual(g.all('SELECT * FROM barred').map((r) => ({ ...r })), [{ uid: 'a', until }], '식별값과 끝나는 때만 남긴다');
  g.now += HOUR;
  const { suspended } = g.do('a', 'register', { nick: '새나라' });
  assert.equal(suspended.until, until);
  assert.match(suspended.reason, /다시 가입/);
  assert.equal(g.all('SELECT * FROM barred').length, 0, '나라에 옮겨 적었으니 표시는 지운다');
  assert.throws(() => g.do('a', 'capital', { cell: HOME }), (e) => e.status === 403);
  g.do('a', 'deleteAccount');
  assert.equal(g.do('a', 'register', { nick: '또나라' }).suspended.until, until, '여러 번 지워도 같다');
  g.now = until + 1;
  g.do('a', 'capital', { cell: HOME });
});

test('영구 정지의 표시는 지운 날부터 1년만 남고, 끝난 표시는 저절로 지워진다', () => {
  const g = setup();
  g.boss('adminSuspend', { id: 'a', days: 0, reason: '여러 계정' });
  g.boss('adminSuspend', { id: 'b', days: 1, reason: 'x' });
  g.do('a', 'deleteAccount');
  g.do('b', 'deleteAccount');
  const at = g.now;
  assert.equal(g.one("SELECT until FROM barred WHERE uid = 'a'").until, at + 365 * DAY);
  g.now = at + DAY + 1;
  g.do('boss', 'me');
  assert.deepEqual(g.all('SELECT uid FROM barred').map((r) => r.uid), ['a']);
  g.now = at + 365 * DAY + 1;
  g.do('boss', 'me');
  assert.equal(g.all('SELECT * FROM barred').length, 0);
  assert.equal(g.do('a', 'register', { nick: '새나라' }).suspended, null);
});

test('정지되지 않았거나 풀린 사람이 지우면 아무 표시도 남기지 않는다', () => {
  const g = setup();
  g.boss('adminSuspend', { id: 'a', days: 3, reason: 'x' });
  g.boss('adminUnsuspend', { id: 'a' });
  g.do('a', 'deleteAccount');
  g.do('b', 'deleteAccount');
  assert.equal(g.all('SELECT * FROM barred').length, 0);
});

// ---------- 약관과 방침이 바뀌기 전 ----------

test('약관이 바뀌기 전에는 줄이거나 정지할 수 없고, 주는 것은 된다', () => {
  const g = setup({});
  give(g, 'a', step(1));
  g.edit('a', { treasury: 1500, happy: 70 });
  for (const to of [{ treasury: 999 }, { happy: 59 }, { deposit: 0, econ: 49 }, { cpi: 101 }, { credit: 'C' }, { protect: 0 }]) fails(() => g.edit('a', to), /이용약관/);
  g.edit('a', { cpi: 95, credit: 'A', protect: 30, nick: '바뀐나라' });
  fails(() => landDo(g, 'a', 'free', { cells: [step(1)], confirm: '바뀐나라' }), /이용약관/);
  fails(() => g.boss('adminSuspend', { id: 'a', days: 1, reason: 'x' }), /이용약관/);
  const h = g.boss('adminHome');
  assert.deepEqual([h.limitsFrom, h.namesFrom], [null, null]);
  assert.equal(g.boss('adminNation', { id: 'a' }).limited, true);
});

test('약관이 바뀌기 전에도 잘못 준 것은 준 만큼 되돌릴 수 있다', () => {
  const g = setup({});
  g.edit('a', { treasury: 6000 });
  fails(() => g.edit('a', { treasury: 900 }), /5,000 TD까지/);
  g.edit('a', { treasury: 1500 });
  g.edit('a', { treasury: 1000 });
  fails(() => g.edit('a', { treasury: 999 }), /이용약관/);
  landDo(g, 'a', 'give', { cells: [step(1)] });
  landDo(g, 'a', 'build', { cells: [step(1)], building: 'farm' });
  landDo(g, 'a', 'demolish', { cells: [step(1)], building: 'farm' });
  g.do('a', 'build', { cell: step(1), kind: 'farm' });
  fails(() => landDo(g, 'a', 'demolish', { cells: [step(1)], building: 'farm' }), /이용약관/);
  fails(() => landDo(g, 'a', 'free', { cells: [step(1)], confirm: '가나라' }), /이용약관/, '그 나라가 직접 지은 건물이 있으면 비울 수 없다');
  g.do('a', 'demolish', { cell: step(1), kind: 'farm' });
  landDo(g, 'a', 'free', { cells: [step(1)], confirm: '가나라' });
});

test('관리자 자기 나라는 약관과 상관없이 줄일 수 있다', () => {
  const g = setup({});
  g.do('a', 'adminEdit', { admin: true, id: 'a', reason: '연습', changes: { treasury: { from: 1000, to: 10 } } });
  assert.equal(g.nation('a').treasury, 10);
});

test('방침이 바뀌기 전 기록에는 어느 나라인지 남기지 않는다', () => {
  const g = setup({});
  g.edit('a', { nick: '바뀐나라', treasury: 1200 }, '가나라 오류 보상');
  landDo(g, 'a', 'give', { cells: [step(1)] });
  g.boss('adminAlert', { id: 'a', text: '가나라 님 안녕하세요.' });
  const text = JSON.stringify(logs(g).map(({ admin, ...l }) => l));
  assert.doesNotMatch(text, /가나라|바뀐나라/);
  assert.ok(!text.includes(step(1)));
  assert.deepEqual(logs(g).map((l) => l.target), ['', '', '']);
  assert.equal(logs(g)[0].detail, '국고 1,000 TD → 1,200 TD, 나라 이름');
});

// ---------- 지우기와 옛 저장소 ----------

test('게임 기록을 지우면 관리자 기록에서도 누구였는지 지운다', () => {
  const g = setup();
  g.edit('a', { nick: '가가가', treasury: 1200 }, '가나라 오류');
  landDo(g, 'a', 'give', { cells: [step(1)] });
  g.boss('adminAlert', { id: 'a', text: '가가가 님 안녕하세요.' });
  g.do('a', 'deleteAccount');
  const text = JSON.stringify(logs(g));
  assert.doesNotMatch(text, /가나라|가가가/);
  assert.ok(!text.includes(step(1)));
  assert.equal(logs(g).length, 3, '무엇을 했는지는 남는다');
  assert.equal(g.boss('adminHome').log.length, 3);
});

test('관리자 기록은 새것부터, 나라 이름과 함께 보인다', () => {
  const g = setup();
  g.edit('a', { treasury: 1200 });
  g.now += HOUR;
  g.edit('b', { treasury: 1300 });
  assert.deepEqual(g.boss('adminHome').log.map((l) => [l.nation?.nick, l.action]), [['나나라', 'edit'], ['가나라', 'edit']]);
  assert.deepEqual(g.boss('adminNation', { id: 'a' }).log.length, 1);
});

test('빈 칸 주위 여섯 칸을 줘도 땅 규칙이 깨지지 않는다', () => {
  const g = setup();
  landDo(g, 'a', 'give', { cells: ring(HOME, 1).filter((c) => land.has(c)) });
  g.nextDay();
  assert.equal(g.do('a', 'me').cells.length, 7);
});

test('관리자 기능이 생기기 전의 저장소도 그대로 이어서 쓴다', () => {
  const db = new DatabaseSync(':memory:');
  const sql = (query, ...args) => { const st = db.prepare(query); return /^\s*(select|pragma)/i.test(query) ? st.all(...args) : (st.run(...args), []); };
  const old = SCHEMA.replace(/,\n {2}suspended_from[^\n]*\n/, '\n').replace(/CREATE TABLE IF NOT EXISTS admin_log[^\n]*\n/, '').replace(', given REAL NOT NULL DEFAULT 0', '');
  assert.doesNotMatch(old, /suspended|given|admin_log/);
  db.exec(old);
  sql("INSERT INTO nations (uid, nick, hue, joined_at, ix, policy, treasury, last_sync, last_seen) VALUES ('a', '옛나라', 20, 1, ?, ?, 123, 1, 1)", JSON.stringify(START_INDICES), JSON.stringify(DEFAULT_POLICY));
  const g = new Game({ sql, exec: (s) => db.exec(s), atomic: (fn) => fn(), land }, T0);
  assert.equal(g.handle({ uid: 'a', op: 'me' }, T0).nation.treasury, 123);
  assert.equal(g.handle({ uid: 'boss', op: 'adminNation', admin: true, id: 'a' }, T0).values.treasury, 123);
  new Game({ sql, exec: (s) => db.exec(s), atomic: (fn) => fn(), land }, T0); // 두 번 켜도 괜찮다
});

test('1차 관리자 화면 때의 저장소도 이어서 쓰고, 그때 기록이 그대로 보인다', () => {
  const db = new DatabaseSync(':memory:');
  const sql = (query, ...args) => { const st = db.prepare(query); return /^\s*(select|pragma)/i.test(query) ? st.all(...args) : (st.run(...args), []); };
  const old = SCHEMA.replace(', given REAL NOT NULL DEFAULT 0', '').replace(", others TEXT NOT NULL DEFAULT '[]'", '');
  assert.notEqual(old, SCHEMA);
  db.exec(old);
  sql("INSERT INTO admin_log (at, admin, action, target, detail, reason) VALUES (1, 'boss', 'adminAlert', '', '옛 기록', '')");
  sql("INSERT INTO clans (name, hue, code, leader, money) VALUES ('옛클랜', 20, 'x', 'a', 5)");
  const g = new Game({ sql, exec: (s) => db.exec(s), atomic: (fn) => fn(), land }, T0);
  assert.deepEqual(g.handle({ uid: 'boss', op: 'adminHome', admin: true }, T0).log.map((l) => [l.detail, l.others]), [['옛 기록', []]]);
  assert.deepEqual(g.handle({ uid: 'boss', op: 'adminDeals', admin: true }, T0).clans.map((c) => [c.name, c.money, c.given]), [['옛클랜', 5, 0]]);
});
