// 관리자 화면(/admin)이 부르는 일들: 모든 나라 보기, 값과 땅 고치기, 알림 보내기, 이용 정지.
// 관리자인지는 index.js가 정하고 game.js가 여기 있는 요청마다 확인한다. 한 일은 admin_log에 남긴다.
import { josa, toward } from '../../shared/josa.js';
import { cellList, fail } from './game.js';
import { BUILDINGS } from '../../shared/economy.js';
import { INDEX_NAMES, INDICES } from '../../shared/indices.js';
import { GRADES } from '../../shared/market.js';
import { DAY, dayKey, HOUR, MINUTE } from '../../shared/time.js';
import { capacity, cellRow, checkBuild, COLUMN, fitPeople, freeCell, LENDING } from './lands.js';
import { freeNick, nationInfo, RESTING } from './nation.js';
import { lending } from './ports.js';
import { priceStatus } from './stocks.js';
import { weekGdp } from './ranking.js';

const FOREVER = 36500 * DAY;
const LOCKED = '이용약관에 관련 조항이 생긴 뒤에 할 수 있어요.';
export const text = (v, max, message) => { v = typeof v === 'string' ? v.trim() : ''; return v && v.length <= max ? v : fail(message); };
export const reasonOf = (v) => text(v, 100, '이유를 100자 안으로 적어 주세요.');
export const show = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const target = (g, id) => g.nation(String(id ?? '')) || fail('없는 나라예요. 기록을 지웠을 수 있어요.', 404);

// ---------- 정지 ----------

export const suspension = (n, now) => (n.suspended_until > now ? { until: n.suspended_until, reason: n.suspend_reason, forever: n.suspended_until - now > FOREVER / 2 } : null);

export function checkSuspended(g, uid, now) {
  const n = g.nation(uid);
  const s = n && suspension(n, now);
  if (s) fail(`이용이 정지돼서 지금은 할 수 없어요. 이유: ${s.reason}`, 403);
}

function adminSuspend(g, uid, { id, days, reason }, now) {
  const n = target(g, id);
  if (n.uid === uid) fail('내 나라는 정지할 수 없어요.');
  if (!Number.isInteger(days) || days < 0 || days > 365) fail('정지 기간은 1~365일이나 영구로 정해 주세요.');
  reason = reasonOf(reason);
  if (now < g.limitsFrom) fail(`이용 정지는 ${LOCKED}`);
  g.run('UPDATE nations SET suspended_from = ?, suspended_until = ?, suspend_reason = ? WHERE uid = ?', now, now + (days ? days * DAY : FOREVER), reason, n.uid);
  const long = days ? `${days}일 정지` : '영구 정지';
  g.alert(n.uid, 'admin', `운영자가 이용을 ${long}했어요. 이유: ${reason}`, now);
  log(g, uid, 'suspend', n, long, '', reason, now);
  return adminNation(g, uid, { id: n.uid }, now);
}

function adminUnsuspend(g, uid, { id }, now) {
  const n = target(g, id);
  if (!suspension(n, now)) fail('정지된 나라가 아니에요.');
  g.run('UPDATE nations SET suspended_until = ? WHERE uid = ?', now, n.uid);
  g.alert(n.uid, 'admin', '운영자가 이용 정지를 풀었어요.', now);
  log(g, uid, 'unsuspend', n, '정지 풀기', '', '', now);
  return adminNation(g, uid, { id: n.uid }, now);
}

// 정지 중에 게임 기록을 지우면 회원 식별값과 끝나는 때만 남긴다. 영구 정지는 지운 날부터 1년이다
export function keepBar(g, n, now) {
  if (n.suspended_until > now) g.run('INSERT OR REPLACE INTO barred (uid, until) VALUES (?, ?)', n.uid, Math.min(n.suspended_until, now + 365 * DAY));
}

// 다시 가입하면 남은 정지를 새 나라에 옮겨 적는다
export function resumeBar(g, uid, now) {
  const bar = g.one('SELECT until FROM barred WHERE uid = ?', uid);
  if (!bar) return;
  g.run('UPDATE nations SET suspended_from = ?, suspended_until = ?, suspend_reason = ? WHERE uid = ?', now, bar.until, '정지 중에 게임 기록을 지우고 다시 가입했어요', uid);
  g.run('DELETE FROM barred WHERE uid = ?', uid);
}

export const dropBars = (g, now) => g.run('DELETE FROM barred WHERE until <= ?', now);

// ---------- 기록 ----------

// extra에는 누구인지 알 수 있는 것(칸, 이름, 보낸 글)을 따로 담는다. 개인정보처리방침이 바뀌기 전에는 어느 나라인지 남기지 않는다
// others는 함께 낀 다른 나라들, hide는 이유에 적혀 있으면 가릴 이름들, from은 이름까지 모두 남기는 때
export function log(g, admin, action, n, detail, extra, reason, now, { others = [], hide = n ? [n.nick] : [], from = g.namesFrom } = {}) {
  const named = now >= g.namesFrom;
  const all = named && now >= from;
  g.run('INSERT INTO admin_log (at, admin, action, target, others, detail, extra, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    now, admin, action, n && named ? n.uid : '', JSON.stringify(all ? others : []), detail, all ? extra : '', all ? reason : hide.reduce((s, name) => s.replaceAll(name, '(이름)'), reason));
}

// 게임 기록을 지우면 한 일만 남기고 누구였는지는 지운다
export function forgetNation(g, uid) {
  g.run("UPDATE admin_log SET target = '', extra = '', reason = '' WHERE target = ?", uid);
  g.run("UPDATE admin_log SET admin = '' WHERE admin = ?", uid);
  for (const l of g.all('SELECT id, others FROM admin_log WHERE instr(others, ?)', JSON.stringify(uid))) {
    g.run("UPDATE admin_log SET others = ?, reason = '' WHERE id = ?", JSON.stringify(JSON.parse(l.others).filter((x) => x !== uid)), l.id);
  }
}

const logView = (g) => (l) => {
  const n = l.target && g.nation(l.target);
  const by = l.admin && g.nation(l.admin);
  return { id: l.id, at: l.at, action: l.action, detail: l.detail + l.extra, reason: l.reason, by: by ? by.nick : '관리자', nation: n ? { id: n.uid, nick: n.nick } : null, others: JSON.parse(l.others).map((id) => ({ id, nick: g.nick(id) })) };
};

// ---------- 보기 ----------

// 하루 12시간, 연속 6시간 한도에 가까운 공부가 있으면 표시한다
function flagsOf(g, uid) {
  const days = new Map();
  let run = null;
  let long = false;
  for (const { s, e } of g.all('SELECT s, e FROM accepted WHERE uid = ? ORDER BY s', uid)) {
    days.set(dayKey(s), (days.get(dayKey(s)) || 0) + e - s);
    run = run && s - run.e <= MINUTE ? { s: run.s, e: Math.max(run.e, e) } : { s, e }; // 새벽 5시에서 나뉜 기록은 이어서 본다
    if (run.e - run.s >= 5.5 * HOUR) long = true;
  }
  return [...([...days.values()].some((ms) => ms >= 11 * HOUR) ? ['day'] : []), ...(long ? ['streak'] : [])];
}

const row = (g, n, now) => ({
  id: n.uid, nick: n.nick, hue: n.hue, started: !!n.capital, treasury: r2(n.treasury), deposit: r2(n.deposit), pop: Math.floor(n.pop), credit: n.credit, joinedAt: n.joined_at, lastSeen: n.last_seen,
  cells: g.one('SELECT COUNT(*) AS n FROM cells WHERE owner = ?', n.uid).n, weekGdp: r2(weekGdp(g, n.uid)),
  weekMs: g.one('SELECT COALESCE(SUM(e - s), 0) AS ms FROM accepted WHERE uid = ? AND e > ?', n.uid, now - 7 * DAY).ms,
  suspendedUntil: n.suspended_until > now ? n.suspended_until : 0, flags: flagsOf(g, n.uid),
});
export const r2 = (v) => Math.round(v * 100) / 100;
export const date = (v) => (Number.isFinite(v) ? v : null);

function adminHome(g, uid, _, now) {
  const nations = g.all('SELECT * FROM nations ORDER BY joined_at DESC').map((n) => row(g, n, now));
  const sum = (k) => r2(nations.reduce((s, n) => s + n[k], 0));
  const countOf = (query) => g.one(query).n;
  return {
    now, limitsFrom: date(g.limitsFrom), namesFrom: date(g.namesFrom), settled: Number(g.meta('settled')), prices: priceStatus(g), nations,
    totals: {
      nations: nations.length, active: nations.filter((n) => now - n.lastSeen < RESTING).length, suspended: nations.filter((n) => n.suspendedUntil).length,
      treasury: sum('treasury'), deposit: sum('deposit'), pop: sum('pop'), cells: sum('cells'),
      wars: countOf("SELECT COUNT(*) AS n FROM wars WHERE state != 'over'"), clans: countOf('SELECT COUNT(*) AS n FROM clans'),
    },
    log: g.all('SELECT * FROM admin_log ORDER BY id DESC LIMIT 100').map(logView(g)),
  };
}

function adminNation(g, uid, { id }, now) {
  const n = target(g, id);
  const days = new Map();
  const list = g.all('SELECT s, e FROM accepted WHERE uid = ? ORDER BY s DESC', n.uid);
  for (const { s, e } of list) days.set(dayKey(s), (days.get(dayKey(s)) || 0) + e - s);
  return {
    now, limited: locked(g, uid, n, now), limitsFrom: date(g.limitsFrom), namesFrom: date(g.namesFrom), row: row(g, n, now), values: valuesOf(n), given: JSON.parse(n.given),
    info: nationInfo(g, n.uid, now),
    study: { days: [...days].map(([day, ms]) => ({ day, ms })), sessions: list.slice(0, 40) },
    log: g.all('SELECT * FROM admin_log WHERE target = ? OR instr(others, ?) ORDER BY id DESC LIMIT 50', n.uid, JSON.stringify(n.uid)).map(logView(g)),
  };
}

// ---------- 줄이거나 빼앗기 ----------

// 이용약관에 회수가 들어가기 전인지. 관리자 자기 나라는 언제나 고칠 수 있다
const locked = (g, uid, n, now) => now < g.limitsFrom && n.uid !== uid;

// change만큼 좋아지거나(+) 나빠지게(-) 해도 되는지 보고, 관리자가 지금까지 준 양을 적어 둔다.
// 약관이 바뀌기 전에도, 잘못 준 것은 준 만큼 되돌릴 수 있다
function allow(g, uid, n, key, change, unit, now) {
  const given = JSON.parse(g.nation(n.uid).given);
  const had = given[key] || 0;
  if (change < 0 && locked(g, uid, n, now) && had + change < -1e-6) {
    fail(`줄이거나 빼앗는 것은 ${LOCKED}${had > 0 && unit ? ` 지금은 전에 준 ${show(had)}${unit}까지만 되돌릴 수 있어요.` : ''}`);
  }
  given[key] = r2(Math.max(0, had + change));
  if (!given[key]) delete given[key];
  g.run('UPDATE nations SET given = ? WHERE uid = ?', JSON.stringify(given), n.uid);
}

// ---------- 값 고치기 ----------

// 숫자 값: 이름, 단위, 가장 작은 값과 큰 값, 소수점 아래 자리, 커지면 나쁜 값인지
const NUMBERS = {
  treasury: { name: '국고', unit: ' TD', max: 1e9, digits: 2 }, deposit: { name: '예금', unit: ' TD', max: 1e9, digits: 2 },
  pop: { name: '인구', unit: '명', max: 1e9, digits: 1 }, soldiers: { name: '군인', unit: '명', max: 1e9, digits: 0 },
  ...Object.fromEntries(INDICES.map((k) => [k, { name: `${INDEX_NAMES[k]} 지수`, unit: '', max: 100, digits: 1, index: true }])),
  cpi: { name: '물가', unit: '', min: 90, max: 200, digits: 1, bad: true },
};
const PROTECT_MAX = 30;
const roundTo = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

// 화면에 보여 주고, 고칠 때 그대로인지 견줄 지금 값
function valuesOf(n) {
  const ix = JSON.parse(n.ix);
  const numbers = Object.entries(NUMBERS).map(([k, f]) => [k, roundTo(f.index ? ix[k] : n[k], f.digits)]);
  return { nick: n.nick, ...Object.fromEntries(numbers), credit: n.credit, protect: n.protected_until };
}

// changes: { 값 이름: { from 보고 있던 값, to 바꿀 값 } }
function adminEdit(g, uid, { id, changes, reason }, now) {
  const n = target(g, id);
  reason = reasonOf(reason);
  const was = valuesOf(n);
  const list = Object.entries(changes && typeof changes === 'object' ? changes : {});
  const next = { ...was };
  for (const [k, c] of list) {
    if (!Object.hasOwn(was, k) || !c) fail('고칠 수 없는 값이 있어요.');
    if (c.from !== was[k]) fail('그 사이에 값이 바뀌었어요. 새로 불러온 값을 보고 다시 고쳐 주세요.', 409);
    next[k] = k === 'protect' ? protectUntil(c.to, now) : c.to;
  }
  const changed = Object.keys(was).filter((k) => next[k] !== was[k]);
  if (!changed.length) fail('바꿀 값이 없어요.');

  for (const k of changed) if (NUMBERS[k]) checkNumber(k, next[k]);
  if (changed.includes('nick')) next.nick = freeNick(g, n.uid, next.nick);
  if (!GRADES.includes(next.credit)) fail('신용등급은 A, B, C, D 중에서 골라 주세요.');
  if (changed.includes('pop') && next.pop > capacity(g, n.uid)) fail(`이 나라에 살 수 있는 인구는 ${show(capacity(g, n.uid))}명까지예요.`);
  if ((changed.includes('pop') || changed.includes('soldiers')) && next.soldiers > next.pop) fail('군인은 인구보다 많을 수 없어요.');
  if (next.soldiers < was.soldiers && g.one("SELECT 1 AS x FROM wars WHERE state != 'over' AND (a = ? OR b = ?) UNION SELECT 1 FROM war_help WHERE uid = ?", n.uid, n.uid, n.uid)) fail('전쟁이 끝난 뒤에 군인을 줄일 수 있어요.');

  const parts = [];
  for (const k of changed) {
    const f = NUMBERS[k];
    if (f) {
      allow(g, uid, n, k, r2(next[k] - was[k]) * (f.bad ? -1 : 1), f.unit, now);
      parts.push([f.name, `${show(was[k])}${f.unit}`, `${show(next[k])}${f.unit}`]);
    } else if (k === 'credit') {
      allow(g, uid, n, k, GRADES.indexOf(was.credit) - GRADES.indexOf(next.credit), '', now);
      parts.push(['신용등급', was.credit, next.credit]);
    } else if (k === 'protect') {
      // 이미 끝난 보호는 '없음'으로 친다
      allow(g, uid, n, k, next.protect - Math.max(now, was.protect), '', now);
      parts.push(['보호 기간', leftText(was.protect, now), leftText(next.protect, now)]);
    }
  }
  apply(g, n, was, next, changed, reason, now);
  const renamed = changed.includes('nick');
  const said = [...(renamed ? [['나라 이름', was.nick, next.nick]] : []), ...parts];
  const change = ([name, a, b]) => `${josa(name, '을', '를')} ${a}에서 ${toward(b)}`;
  g.alert(n.uid, 'admin', `운영자가 ${said.map(change).join(', ')} 바꿨어요. 이유: ${reason}`, now);
  log(g, uid, 'edit', n, [...parts.map(([name, a, b]) => `${name} ${a} → ${b}`), ...(renamed ? ['나라 이름'] : [])].join(', '), renamed ? ` ${was.nick} → ${next.nick}` : '', reason, now);
  return adminNation(g, uid, { id: n.uid }, now);
}

function checkNumber(k, v) {
  const { name, unit, min = 0, max, digits } = NUMBERS[k];
  if (typeof v !== 'number' || !(v >= min && v <= max) || roundTo(v, digits) !== v) fail(`${josa(name, '은', '는')} ${show(min)}~${show(max)}${unit} 사이에서 ${digits ? `소수점 아래 ${digits}자리까지` : '정수로'} 적어 주세요.`);
}

function protectUntil(days, now) {
  if (!Number.isInteger(days) || days < 0 || days > PROTECT_MAX) fail(`보호 기간은 오늘부터 0~${PROTECT_MAX}일로 적어 주세요.`);
  return now + days * DAY;
}
const leftText = (until, now) => (until > now ? `${Math.ceil((until - now) / DAY)}일` : '없음');

function apply(g, n, was, next, changed, reason, now) {
  const set = (column, v) => g.run(`UPDATE nations SET ${column} = ? WHERE uid = ?`, v, n.uid);
  const ix = JSON.parse(n.ix);
  for (const k of changed) {
    if (k === 'treasury') g.pay(n.uid, next.treasury - n.treasury, `운영자 조정: ${reason}`, now);
    else if (NUMBERS[k]?.index) ix[k] = next[k];
    else if (k === 'protect') set('protected_until', next.protect);
    else if (k === 'credit') g.run('UPDATE nations SET credit = ?, credit_at = ?, good_loans = 0 WHERE uid = ?', next.credit, now, n.uid);
    else set(k, next[k]);
  }
  if (changed.some((k) => NUMBERS[k]?.index)) set('ix', JSON.stringify(ix));
  if (changed.includes('nick') || changed.includes('protect')) g.bump();
}

// ---------- 땅 고치기 ----------

function mustHold(g, n, cell) {
  const c = cellRow(g, cell);
  if (!c || c.owner !== n.uid) fail('이 나라의 땅이 아닌 칸이 있어요.');
  if (c.occupier) fail('전쟁에서 점령당한 칸은 전쟁이 끝난 뒤에 고칠 수 있어요.');
  return c;
}

const LAND = {
  give(g, uid, n, cells, _, now) {
    if (!n.capital) fail('아직 수도를 정하지 않은 나라예요.');
    for (const c of cells) {
      if (!g.land.has(c)) fail('지도 안의 육지 칸만 줄 수 있어요.');
      if (cellRow(g, c)) fail('이미 주인이 있는 칸이 있어요. 빈 칸만 줄 수 있어요.');
      g.run('INSERT INTO cells (cell, owner) VALUES (?, ?)', c, n.uid);
      allow(g, uid, n, `cell:${c}`, 1, '', now);
    }
    return [`땅 ${cells.length}칸 주기`, `땅 ${cells.length}칸을 줬어요.`];
  },
  free(g, uid, n, cells, { confirm }, now) {
    if (confirm !== n.nick) fail('나라 이름을 그대로 적어 주세요.');
    for (const id of cells) {
      const c = mustHold(g, n, id);
      if (c.cell === n.capital) fail('수도는 비울 수 없어요. 먼저 다른 칸으로 옮겨 주세요.');
      if (c.pledged) fail('대출 담보로 잡힌 칸은 비울 수 없어요.');
      if (c.ports && lending(g, n.uid, now)) fail(LENDING);
      for (const [kind, column] of Object.entries(COLUMN)) if (c[column]) allow(g, uid, n, `cell:${id}:${kind}`, -c[column], '', now);
      allow(g, uid, n, `cell:${id}`, -1, '', now);
      freeCell(g, id);
    }
    fitPeople(g, n.uid);
    return [`땅 ${cells.length}칸 비우기`, `땅 ${cells.length}칸을 빈 땅으로 만들었어요.`];
  },
  build(g, uid, n, [cell], { building }, now) {
    const c = mustHold(g, n, cell);
    checkBuild(g, c, building);
    allow(g, uid, n, `cell:${cell}:${building}`, 1, '', now);
    g.run(`UPDATE cells SET ${COLUMN[building]} = ${COLUMN[building]} + 1 WHERE cell = ?`, cell);
    const { name } = BUILDINGS[building];
    return [`${name} 더하기`, `${name} 하나를 지어 줬어요.`];
  },
  demolish(g, uid, n, [cell], { building }, now) {
    const c = mustHold(g, n, cell);
    if (!Object.hasOwn(COLUMN, String(building)) || !c[COLUMN[building]]) fail('이 칸에 없는 건물이에요.');
    if (building === 'port' && lending(g, n.uid, now)) fail(LENDING);
    allow(g, uid, n, `cell:${cell}:${building}`, -1, '', now);
    g.run(`UPDATE cells SET ${COLUMN[building]} = ${COLUMN[building]} - 1 WHERE cell = ?`, cell);
    fitPeople(g, n.uid);
    const { name } = BUILDINGS[building];
    return [`${name} 빼기`, `${name} 하나를 없앴어요.`];
  },
  capital(g, uid, n, [cell]) {
    const c = mustHold(g, n, cell);
    if (cell === n.capital) fail('이미 수도인 칸이에요.');
    if (c.pledged) fail('대출 담보로 잡힌 칸은 수도로 삼을 수 없어요.');
    g.run('UPDATE nations SET capital = ? WHERE uid = ?', cell, n.uid);
    g.run('UPDATE cells SET sale = NULL WHERE cell = ?', cell);
    return ['수도 옮기기', '수도를 다른 칸으로 옮겼어요.'];
  },
};

function adminLand(g, uid, { id, kind, cells, reason, ...rest }, now) {
  const n = target(g, id);
  const work = Object.hasOwn(LAND, String(kind)) ? LAND[kind] : fail('할 수 없는 일이에요.');
  cells = cellList(cells);
  if (!cells.length) fail('칸을 골라 주세요.');
  if (cells.length > 1 && !['give', 'free'].includes(kind)) fail('한 칸만 골라 주세요.');
  reason = reasonOf(reason);
  const [detail, said] = work(g, uid, n, cells, rest, now);
  g.alert(n.uid, 'admin', `운영자가 ${said} 이유: ${reason}`, now, cells[0]);
  log(g, uid, 'land', n, detail, ` (${cells.join(', ')})`, reason, now);
  g.bump();
  return adminNation(g, uid, { id: n.uid }, now);
}

// ---------- 알림 ----------

// id가 null이면 모두에게 보낸다
function adminAlert(g, uid, { id, text: said }, now) {
  said = text(said, 300, '알림을 300자 안으로 적어 주세요.');
  const n = id === null ? null : target(g, id);
  const to = n ? [n.uid] : g.all('SELECT uid FROM nations').map((x) => x.uid);
  for (const u of to) g.alert(u, 'admin', `운영자가 보낸 알림이에요. ${said}`, now);
  log(g, uid, 'alert', n, n ? '알림' : `모두에게 알림: ${said}`, n ? `: ${said}` : '', '', now);
  return { sent: to.length };
}

export const ops = { adminHome, adminNation, adminEdit, adminLand, adminAlert, adminSuspend, adminUnsuspend };
