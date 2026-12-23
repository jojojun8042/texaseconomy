// 관리자 화면의 "규칙과 공지": 규칙 숫자 바꾸기, 공지 올리기, 점검할 때 멈추기
import test from 'node:test';
import assert from 'node:assert/strict';
import { MINUTE } from '../../shared/time.js';
import { applyQuotes, pricesDue } from '../src/stocks.js';
import { STOCKS } from '../../shared/stocks.js';
import { DAY, fails, give, HOME, HOUR, join, kst, newGame, step, T0 } from './helper.js';

function setup() {
  const g = newGame({ limitsFrom: 0, namesFrom: 0 });
  join(g, 'a', HOME, '가나라');
  join(g, 'b', step(8), '나나라');
  g.boss = (op, body = {}) => g.do('boss', op, { admin: true, ...body });
  g.rule = (to, reason = '시험') => {
    const { rules } = g.boss('adminSite');
    return g.boss('adminRules', { reason, changes: Object.fromEntries(Object.entries(to).map(([k, v]) => [k, { from: rules[k], to: v }])) });
  };
  g.pub = () => g.site(g.now);
  return g;
}
const near = (a, b, d = 0.02) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);
const NEXT = kst('2026-12-23T05:00:00'); // T0 다음 새벽 5시
const LATER = NEXT + 7 * DAY;
const study = (g, uid, from, hours, id = `${from}`) => { g.now = from + hours * HOUR; return g.do(uid, 'sync', { logs: [{ id, end: g.now, segs: [['s', from, g.now]] }] }).synced; };

// ---------- 누가 ----------

test('관리자가 아니면 모두 막힌다', () => {
  const g = setup();
  for (const op of ['adminSite', 'adminRules', 'adminRulesCancel', 'adminNotice', 'adminNoticeDown', 'adminPause', 'adminResume']) {
    for (const admin of [undefined, false, 'true', 1]) assert.throws(() => g.do('a', op, { admin }), (e) => e.status === 403 && /관리자만/.test(e.message), op);
  }
});

// ---------- 규칙 숫자 ----------

test('나라에 이로운 변경은 다음 새벽 5시부터, 불리한 변경은 꽉 찬 7일 뒤 새벽 5시부터 바뀐다', () => {
  const g = setup();
  g.rule({ studyPay: 120 });
  g.rule({ fee: 0.005 });
  const s = g.boss('adminSite');
  assert.deepEqual(s.changes.map((c) => [c.from, c.items]), [[LATER, [{ key: 'fee', was: 0.003, to: 0.005 }]], [NEXT, [{ key: 'studyPay', was: 100, to: 120 }]]]);
  assert.equal(s.rules.studyPay, 100, '아직 그대로다');
  assert.deepEqual(g.do('a', 'me').rules, {});
  g.nextDay();
  assert.deepEqual(g.do('a', 'me').rules, { studyPay: 120 });
  g.nextDay(6);
  assert.deepEqual(g.do('a', 'me').rules, { studyPay: 120 });
  g.nextDay();
  assert.deepEqual(g.do('a', 'me').rules, { studyPay: 120, fee: 0.005 });
  assert.equal(g.do('a', 'me').stocks.fee, 0.005);
});

test('이로운 것과 불리한 것을 함께 바꾸면 모두 7일을 기다린다', () => {
  const g = setup();
  assert.equal(g.rule({ studyPay: 120, fee: 0.005 }).changes[0].from, LATER);
});

test('바꾸면 전과 뒤를 적은 공지가 저절로 올라가고 기록이 남는다', () => {
  const g = setup();
  g.rule({ studyPay: 90, rateB: 0.012 }, '균형 맞추기');
  const [n] = g.pub().notices;
  assert.match(n.title, /12월 30일 새벽 5시/);
  assert.ok(n.lines.includes('1시간 공부하면 받는 돈: 지금 100 TD, 바뀐 뒤 90 TD'));
  assert.ok(n.lines.includes('B등급 대출의 하루 이자: 지금 1%, 바뀐 뒤 1.2%'));
  assert.ok(n.lines.some((x) => /균형 맞추기/.test(x)));
  assert.ok(n.lines.some((x) => /그 전에 공부한 시간/.test(x)) && n.lines.some((x) => /이미 빌린 대출/.test(x)));
  const log = g.one('SELECT * FROM admin_log ORDER BY id DESC');
  assert.deepEqual([log.action, log.target, log.reason], ['rules', '', '균형 맞추기']);
  assert.match(log.detail, /100 TD → 90 TD/);
});

test('범위를 벗어난 값, 모르는 이름, 바뀌지 않은 값, 이유 없는 변경은 받지 않는다', () => {
  const g = setup();
  fails(() => g.rule({ studyPay: 1000 }), /50 TD~200 TD/);
  fails(() => g.rule({ upkeep: 0.0105 }), /0%~3%.*0.1%/);
  fails(() => g.boss('adminRules', { reason: 'x', changes: { constructor: { from: 1, to: 2 } } }), /바꿀 수 없는/);
  fails(() => g.rule({ studyPay: 100 }), /바꿀 숫자가 없/);
  fails(() => g.boss('adminRules', { reason: 'x' }), /바꿀 숫자가 없/);
  fails(() => g.rule({ studyPay: 110 }, ' '), /이유/);
  fails(() => g.boss('adminRules', { reason: 'x', changes: { studyPay: { from: 90, to: 110 } } }), /그 사이에/);
  g.rule({ studyPay: 110 });
  fails(() => g.rule({ studyPay: 120 }), /이미 바뀔 예정/);
  assert.equal(g.pub().notices.length, 1);
});

test('바뀌기 전에는 취소할 수 있고, 예고한 공지는 내려가고 취소했다는 공지가 올라간다', () => {
  const g = setup();
  const { changes: [c] } = g.rule({ studyPay: 90 });
  g.now += HOUR;
  g.boss('adminRulesCancel', { id: c.id, reason: '의견을 듣고' });
  const { notices } = g.pub();
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /바꾸지 않/);
  assert.match(notices[0].lines.join(), /1시간 공부하면 받는 돈.*의견을 듣고/);
  g.nextDay(9);
  assert.deepEqual(g.do('a', 'me').rules, {});
  const { changes: [d] } = g.rule({ studyPay: 110 });
  g.nextDay();
  fails(() => g.boss('adminRulesCancel', { id: d.id, reason: 'x' }), /이미 바뀐/);
  fails(() => g.boss('adminRulesCancel', { id: 99, reason: 'x' }), /없/);
});

test('취소한 뒤에 새로 정해도 앞의 취소 공지는 그대로 있다', () => {
  const g = setup();
  const { changes: [c] } = g.rule({ studyPay: 90 });
  g.boss('adminRulesCancel', { id: c.id, reason: '하나' });
  const { changes: [d] } = g.rule({ studyPay: 80 });
  g.boss('adminRulesCancel', { id: d.id, reason: '둘' });
  assert.deepEqual(g.pub().notices.map((n) => n.lines.at(-1)), ['이유: 하나', '이유: 둘']);
});

test('바뀌기 전에 공부한 시간은 늦게 가져와도 옛 숫자로 받고, GDP에도 받은 만큼 들어간다', () => {
  const g = setup();
  g.rule({ studyPay: 200 });
  const s = NEXT - 2 * HOUR;
  assert.equal(study(g, 'a', s, 3).td, 400, '새벽 3~5시는 100 TD씩, 5~6시는 200 TD');
  near(g.nation('a').study_td, 400);
  g.nextDay();
  near(JSON.parse(g.one('SELECT parts FROM gdp WHERE uid = ? ORDER BY day DESC', 'a').parts).study, 400);
  assert.deepEqual([g.nation('a').study_ms, g.nation('a').study_td], [0, 0]);
});

test('배포하기 전에 들어와 있던 공부도 GDP에 빠지지 않는다', () => {
  const g = setup();
  g.set('a', { study_ms: 2 * HOUR });
  g.run('UPDATE nations SET study_td = NULL WHERE uid = ?', 'a');
  study(g, 'a', T0, 1);
  near(g.nation('a').study_td, 300);
  g.set('b', { study_ms: 2 * HOUR });
  g.run('UPDATE nations SET study_td = NULL WHERE uid = ?', 'b');
  g.nextDay();
  for (const [u, v] of [['a', 300], ['b', 200]]) near(JSON.parse(g.one('SELECT parts FROM gdp WHERE uid = ? ORDER BY day DESC', u).parts).study, v);
});

test('하루에 인정하는 공부 시간도 그날의 숫자로 센다', () => {
  const g = setup();
  g.rule({ studyHours: 14 });
  assert.equal(study(g, 'a', T0, 13).ms, 12 * HOUR);
  g.nextDay();
  assert.equal(study(g, 'b', NEXT, 14).ms, 14 * HOUR);
});

test('바뀌는 날의 정산은 끝난 날의 일이라 옛 숫자로, 그다음 정산부터 새 숫자로 한다', () => {
  const g = setup();
  g.run('UPDATE cells SET farms = 1 WHERE owner = ?', 'a');
  g.do('a', 'deposit', { amount: 100 });
  g.do('a', 'soldiers', { n: 10 });
  const first = g.do('a', 'me').nation.forecast.money;
  g.rule({ upkeep: 0, depositRate: 0.007, farmIncome: 20 });
  g.rule({ soldierUpkeep: 0.05 });
  g.nextDay();
  const r1 = g.do('a', 'me').nation;
  assert.deepEqual([r1.report.money.upkeep, r1.report.money.army, r1.report.interest], [first.upkeep, 1, 0.5]);
  assert.deepEqual([r1.forecast.money.upkeep, r1.forecast.money.army], [0, 0.5], '예상은 새 숫자로 보여 준다');
  g.nextDay();
  const r2 = g.do('a', 'me').nation.report;
  assert.deepEqual([r2.money.upkeep, r2.money.army, r2.interest], [0, 0.5, 0.7]);
  near(r2.money.facility, r1.report.money.facility * 2, r1.report.money.facility * 0.5);
});

test('사고팔고 빌리는 일은 바뀐 숫자를 쓰고, 이미 빌린 대출은 그대로다', () => {
  const g = setup();
  give(g, 'a', step(1));
  g.set('a', { treasury: 5000 });
  g.now = LATER - HOUR; g.catchUp(g.now);
  g.run("UPDATE gdp SET real = 500 WHERE uid = 'a'");
  const limit = g.do('a', 'me').loans.limit;
  g.do('a', 'borrow', { amount: 10, days: 14 });
  g.now = T0; // 숫자를 바꾸기로 한 때
  const changes = { farmCost: 250, demolishBack: 0.2, sellBack: 0.5, rateB: 0.02, timesB: 1, startMoney: 1500, protectDays: 3, clanSize: 4, clanGrant: 100, declareMoney: 1000, ordersPerDay: 5, maxShare: 0.1 };
  g.rule(changes);
  g.now = LATER; g.catchUp(g.now);
  assert.deepEqual(g.do('a', 'me').rules, changes);
  assert.deepEqual(g.do('a', 'me').loans.bank.map((l) => l.rate), [0.01], '이미 빌린 대출');
  const cash = () => g.nation('a').treasury;
  let was = cash();
  g.do('a', 'build', { cell: HOME, kind: 'farm' }); near(cash(), was - 250); was = cash();
  g.do('a', 'demolish', { cell: HOME, kind: 'farm' }); near(cash(), was + 50); was = cash();
  const { price } = g.do('a', 'cell', { cell: step(1) });
  g.do('a', 'sellBack', { cell: step(1) }); near(cash(), was + price * 0.5);
  assert.ok(g.do('a', 'me').loans.limit <= limit / 2 + 1);
  g.do('a', 'borrow', { amount: 10, days: 1 });
  assert.equal(g.do('a', 'me').loans.bank[1].rate, 0.02);
  join(g, 'n', step(20), '새나라');
  assert.deepEqual([g.nation('n').treasury, g.nation('n').protected_until - g.now], [1500, 3 * DAY]);
  g.do('a', 'clanCreate', { name: '텍사스' });
  fails(() => g.do('a', 'clanGrant', { id: 'a', amount: 101 }), /1~100/);
  assert.equal(g.do('a', 'me').stocks.ordersLeft, 5);
});

test('막는 말에도 바뀐 숫자가 나온다', () => {
  const g = setup();
  g.rule({ clanSize: 4, declareMoney: 1000, ordersPerDay: 5, maxShare: 0.1 });
  g.now = LATER; g.catchUp(g.now);
  applyQuotes(g, STOCKS.map((s) => ({ id: s.id, raw: 10000, time: g.now - HOUR, prev: 10000 })), g.now);
  fails(() => g.do('a', 'order', { id: STOCKS[0].id, side: 'buy', qty: 15 }), /10%까지만/);
  for (let i = 0; i < 5; i++) g.do('a', 'order', { id: STOCKS[0].id, side: 'buy', qty: 0.1 });
  fails(() => g.do('a', 'order', { id: STOCKS[0].id, side: 'buy', qty: 0.1 }), /하루에 5번/);
  const { code } = g.do('a', 'clanCreate', { name: '텍사스' }).clan.mine;
  for (const [i, u] of ['c', 'd', 'e', 'f'].entries()) { join(g, u, step(20 + 3 * i)); g.do(u, 'clanJoin', { code }); if (u !== 'f') g.do('a', 'clanAnswer', { id: u, accept: true }); }
  fails(() => g.do('a', 'clanAnswer', { id: 'f', accept: true }), /4명까지/);
  give(g, 'a', step(7)); g.set('a', { treasury: 900, protected_until: 0 }); g.set('b', { protected_until: 0 });
  fails(() => g.do('a', 'declare', { to: 'b' }), /1,000 TD 이상/);
});

// ---------- 공지 ----------

test('공지는 로그인하지 않아도 보이고, 고치거나 내릴 수 있다', () => {
  const g = setup();
  assert.deepEqual(g.pub(), { notices: [], pause: null });
  const s = g.boss('adminNotice', { id: null, title: ' 새 랜드마크 ', text: '첫 줄이에요.\n\n 둘째 줄이에요. \n' });
  assert.deepEqual(g.pub().notices, [{ id: s.notices[0].id, at: T0, title: '새 랜드마크', lines: ['첫 줄이에요.', '둘째 줄이에요.'] }]);
  g.now += HOUR;
  g.boss('adminNotice', { id: s.notices[0].id, title: '랜드마크', text: '고쳤어요.' });
  assert.deepEqual(g.pub().notices, [{ id: s.notices[0].id, at: T0, title: '랜드마크', lines: ['고쳤어요.'] }]);
  const after = g.boss('adminNoticeDown', { id: s.notices[0].id });
  assert.deepEqual(g.pub().notices, []);
  assert.equal(after.notices[0].live, false, '관리자는 내린 공지도 본다');
  fails(() => g.boss('adminNoticeDown', { id: s.notices[0].id }), /이미 내린/);
  assert.deepEqual(g.all('SELECT action FROM admin_log ORDER BY id').map((l) => l.action), ['notice', 'noticeEdit', 'noticeDown']);
});

test('빈 공지, 너무 긴 공지, 없는 공지는 받지 않는다', () => {
  const g = setup();
  const post = (title, text, id = null) => () => g.boss('adminNotice', { id, title, text });
  fails(post('', '글'), /제목/); fails(post('가'.repeat(41), '글'), /40자/);
  fails(post('제목', ' \n '), /내용/); fails(post('제목', '가'.repeat(1001)), /1,000자/); fails(post('제목', 'a\n'.repeat(13)), /12줄/);
  fails(post('제목', '글', 7), /없는 공지/); fails(post('제목', { a: 1 }), /내용/);
});

test('저절로 올라간 규칙 공지는 고치거나 내릴 수 없다', () => {
  const g = setup();
  const { notices: [n] } = g.rule({ fee: 0.005 });
  assert.equal(n.auto, true);
  fails(() => g.boss('adminNotice', { id: n.id, title: '제목', text: '글' }), /규칙 공지/);
  fails(() => g.boss('adminNoticeDown', { id: n.id }), /규칙 공지/);
});

test('공지는 올린 순서로 30일 동안 보인다', () => {
  const g = setup();
  for (const t of ['하나', '둘']) { g.boss('adminNotice', { id: null, title: t, text: '글' }); g.now += DAY; }
  assert.deepEqual(g.pub().notices.map((n) => n.title), ['하나', '둘']);
  g.now = T0 + 30 * DAY + 1;
  assert.deepEqual(g.pub().notices.map((n) => n.title), ['둘']);
});

// ---------- 점검 ----------

test('점검하는 동안 플레이어는 보기만 할 수 있고, 관리자와 공부 시각, 기록 삭제는 그대로 된다', () => {
  const g = setup();
  g.boss('adminPause', { from: null, minutes: 60, reason: '서버 점검' });
  const pause = { from: T0, until: T0 + HOUR, reason: '서버 점검' };
  assert.deepEqual(g.do('a', 'me').pause, pause);
  assert.deepEqual(g.do('new', 'me').pause, pause, '나라가 없는 사람도 안다');
  assert.deepEqual(g.pub().pause, pause);
  for (const [op, body] of [['deposit', { amount: 1 }], ['register', { nick: '새나라' }], ['sync', { logs: [] }], ['rename', { nick: '다른이름' }]]) {
    assert.throws(() => g.do(op === 'register' ? 'n' : 'a', op, body), (e) => e.status === 503 && /점검.*12월 22일 오전 11시.*서버 점검/.test(e.message), op);
  }
  g.do('a', 'study', { on: true });
  assert.equal(g.all('SELECT * FROM study').length, 1);
  g.do('a', 'ranking', { kind: 'week' }); g.do('a', 'world'); g.do('a', 'tutorialDone');
  g.boss('adminAlert', { id: 'a', text: '안내' });
  g.do('b', 'deleteAccount');
  assert.equal(g.nation('b'), null);
  g.now += HOUR;
  g.do('a', 'deposit', { amount: 1 });
  assert.equal(g.do('a', 'me').pause, null, '끝나는 시각이 되면 저절로 풀린다');
});

test('시각을 정해 두면 그때부터 멈추고, 미리 취소하거나 일찍 끝낼 수 있다', () => {
  const g = setup();
  const from = T0 + 3 * HOUR;
  g.boss('adminPause', { from, minutes: 30, reason: '점검' });
  assert.equal(g.do('a', 'me').pause.from, from, '미리 알려 준다');
  g.do('a', 'deposit', { amount: 1 });
  g.now = from;
  fails(() => g.do('a', 'deposit', { amount: 1 }), /점검/);
  g.boss('adminPause', { from: null, minutes: 120, reason: '더 걸려요' });
  assert.deepEqual(g.do('a', 'me').pause, { from, until: from + 2 * HOUR, reason: '더 걸려요' }, '멈춘 동안 끝나는 시각을 바꿀 수 있다');
  g.now += MINUTE;
  g.boss('adminResume');
  g.do('a', 'deposit', { amount: 1 });
  fails(() => g.boss('adminResume'), /점검이 없/);
  g.boss('adminPause', { from: g.now + HOUR, minutes: 30, reason: '점검' });
  g.boss('adminResume');
  assert.equal(g.pub().pause, null);
  assert.deepEqual(g.all('SELECT action FROM admin_log ORDER BY id').map((l) => l.action), ['pause', 'pause', 'resume', 'pause', 'resume']);
});

test('점검 시각과 길이, 이유를 확인한다', () => {
  const g = setup();
  const set = (from, minutes, reason = '점검') => () => g.boss('adminPause', { from, minutes, reason });
  fails(set(null, 5), /10분/); fails(set(null, 1441), /24시간/); fails(set(null, 60.5), /10분/); fails(set(null, 60, ''), /이유/);
  fails(set(T0 - 1, 60), /지금보다/); fails(set(T0 + 15 * DAY, 60), /14일/); fails(set('내일', 60), /지금보다/);
  g.boss('adminPause', { from: null, minutes: 60, reason: '점검' });
  fails(set(T0 + HOUR, 60), /지금 점검 중/);
});

test('점검이 새벽 5시를 넘기면 정산과 주식 체결도 기다렸다가, 끝난 뒤에 밀린 날을 차례로 한다', () => {
  const g = setup();
  g.boss('adminPause', { from: NEXT - HOUR, minutes: 180, reason: '점검' });
  g.now = NEXT + 20 * MINUTE;
  g.catchUp(g.now);
  g.do('a', 'me');
  assert.equal(g.all('SELECT * FROM gdp').length, 0);
  assert.equal(pricesDue(g, g.now), false, '시세도 끝난 뒤에 받는다');
  g.now = NEXT + 2 * HOUR;
  g.catchUp(g.now);
  assert.equal(g.all("SELECT * FROM gdp WHERE uid = 'a'").length, 1);
  assert.equal(Number(g.meta('settled')), NEXT);
  assert.equal(pricesDue(g, g.now), true);
});
