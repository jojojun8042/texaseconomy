// 나라 만들기, 공부 기록 받기, 정책, 내 정보
import { fail, integer, money } from './game.js';
import { cleanPolicy, DEFAULT_POLICY, PRINT_DAYS, printMoney, START_POP } from '../../shared/economy.js';
import { INDICES, START_INDICES } from '../../shared/indices.js';
import { legacyTD } from '../../shared/legacy.js';
import { STUDY_STREAK_LIMIT, acceptStudy, logIntervals, studyTD, verifiedParts } from '../../shared/study.js';
import { boostAt, eventAt, EVENTS } from '../../shared/events.js';
import { changedRules, rulesAt } from '../../shared/rules.js';
import { addDays, DAY, dayKey, dayStart, HOUR } from '../../shared/time.js';
import { MAX_CONSCRIPT } from '../../shared/war.js';
import { capacity, freeCell, ownCell } from './lands.js';
import { forecast, studyPaid } from './settle.js';
import { loansOf } from './bank.js';
import { treatiesOf, vassalInfo } from './diplomacy.js';
import { allyWars, endWar, warsOf } from './wars.js';
import { stockInfo } from './stocks.js';
import { clanInfo, leaveClan } from './clans.js';
import { weekGdp } from './ranking.js';
import { portInfo } from './ports.js';
import { attendInfo, countStudy, forgetPlay, inviteInfo, joinByInvite } from './play.js';
import { forgetNation, keepBar, resumeBar, suspension } from './admin.js';

export const RESTING = 7 * DAY;
export const DORMANT = 30 * DAY;
const MOVE_CAPITAL = 500;
const RESTART = { pop: 200, money: 300 };

export function freeNick(g, uid, nick) {
  nick = String(nick || '').trim();
  if (!/^[0-9A-Za-z가-힣_]{2,12}$/.test(nick)) fail('이름은 한글, 영어, 숫자, _로 2~12자까지 쓸 수 있어요.');
  if (g.one('SELECT uid FROM nations WHERE nick = ? AND uid != ?', nick, uid)) fail('이미 쓰는 이름이에요. 다른 이름을 골라 주세요.');
  return nick;
}

// n번째 나라의 색(20~340). 가까운 순번끼리 색이 겹치지 않게 황금각으로 돌린다. 빨강은 전쟁 표시에만 쓴다
const hueOf = (n) => 20 + Math.round((((200 + n * 137.508) % 360) / 360) * 320);

function register(g, uid, { nick, legacy, invite, play }, now) {
  if (g.nation(uid)) fail('이미 나라 이름을 정했어요.');
  nick = freeNick(g, uid, nick);
  const count = Number(g.meta('joined') || 0);
  g.setMeta('joined', count + 1);
  g.run('INSERT INTO nations (uid, nick, hue, joined_at, ix, policy, last_sync, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    uid, nick, hueOf(count), now, JSON.stringify(START_INDICES), JSON.stringify(DEFAULT_POLICY), now, now);
  resumeBar(g, uid, now);
  if (play === true) {
    g.run('UPDATE nations SET play_at = ? WHERE uid = ?', now, uid);
    joinByInvite(g, uid, invite, now);
  }
  g.pay(uid, g.rules.startMoney, '시작 예산', now);
  const bonus = legacyTD(legacy);
  if (bonus > 0 && !g.one('SELECT uid FROM legacy WHERE uid = ?', uid)) {
    g.run('INSERT INTO legacy (uid) VALUES (?)', uid);
    g.pay(uid, bonus, '텍사스 랜드에서 가져온 것', now);
  }
}

function rename(g, uid, { nick }) {
  g.named(uid);
  g.run('UPDATE nations SET nick = ? WHERE uid = ?', freeNick(g, uid, nick), uid);
  g.bump();
}

// 처음 시작하거나, 칸을 모두 잃고 다시 시작할 때 빈 칸 하나를 수도로 고른다
function capital(g, uid, { cell }, now) {
  const n = g.named(uid);
  if (n.capital) fail('이미 수도가 있어요.');
  cell = String(cell || '');
  if (!g.land.has(cell)) fail('지도 안의 육지 칸을 골라 주세요.');
  if (g.one('SELECT cell FROM cells WHERE cell = ?', cell)) fail('이미 주인이 있는 칸이에요. 빈 칸을 골라 주세요.');
  g.run('INSERT INTO cells (cell, owner) VALUES (?, ?)', cell, uid);
  g.run('UPDATE nations SET capital = ?, pop = ?, protected_until = ? WHERE uid = ?', cell, n.restart ? RESTART.pop : START_POP, now + g.rules.protectDays * DAY, uid);
  if (n.restart) {
    g.pay(uid, RESTART.money - n.treasury, '다시 시작', now);
    g.run('UPDATE nations SET restart = 0, soldiers = 0, ix = ? WHERE uid = ?', JSON.stringify(START_INDICES), uid);
  }
  g.bump();
}

function moveCapital(g, uid, { cell }, now) {
  const n = g.started(uid);
  const c = ownCell(g, uid, cell);
  if (c.cell === n.capital) fail('이미 수도인 칸이에요.');
  if (now < n.capital_moved_at + 7 * DAY) fail('수도를 옮긴 뒤 7일 동안은 다시 옮길 수 없어요.');
  if (c.pledged) fail('대출 담보로 잡힌 칸은 수도로 삼을 수 없어요.');
  g.spend(uid, MOVE_CAPITAL, '수도 옮기기', now);
  g.run('UPDATE nations SET capital = ?, capital_moved_at = ? WHERE uid = ?', c.cell, now, uid);
  g.run('UPDATE cells SET sale = NULL WHERE cell = ?', c.cell);
  g.bump();
}

const checkPolicy = (p) => cleanPolicy(p) || fail('정해진 범위를 벗어난 값이 있어요. 다시 확인해 주세요.');

function policy(g, uid, body) {
  g.started(uid);
  const p = checkPolicy(body.policy);
  g.run('UPDATE nations SET policy = ? WHERE uid = ?', JSON.stringify(p), uid);
}

// 저장하지 않고, 이 설정이면 다음 정산이 어떻게 되는지만 알려 준다
function preview(g, uid, body, now) {
  const n = g.started(uid);
  return { forecast: forecast(g, { ...n, policy: JSON.stringify(checkPolicy(body.policy)) }, now) };
}

// 마지막으로 찍은 날부터 7일이 안 지났는지
const printedLately = (n, now) => !!n.printed_day && dayKey(now) < addDays(n.printed_day, PRINT_DAYS);

function print(g, uid, { amount }, now) {
  const n = g.started(uid);
  amount = money(amount);
  if (printedLately(n, now)) fail(`화폐 발행은 7일에 한 번만 할 수 있어요. ${addDays(n.printed_day, PRINT_DAYS)}부터 다시 찍을 수 있어요.`);
  const r = printMoney(n.treasury, n.cpi, amount) || fail('국고의 5%까지만 찍을 수 있어요.');
  g.run('UPDATE nations SET cpi = ?, printed_day = ? WHERE uid = ?', r.cpi, dayKey(now), uid);
  g.pay(uid, amount, '화폐 발행', now);
}

function soldiers(g, uid, { n }) {
  const me = g.started(uid);
  const max = Math.floor(me.pop * MAX_CONSCRIPT);
  n = integer(n, '군인 수', 0, 1e9);
  if (n > max && n > me.soldiers) fail('인구의 20%까지만 군인으로 뽑을 수 있어요.');
  const busy = g.one("SELECT 1 AS x FROM wars WHERE state != 'over' AND (a = ? OR b = ?)", uid, uid) || g.one('SELECT 1 AS x FROM war_help WHERE uid = ?', uid);
  if (n < me.soldiers && busy) fail('전쟁이 끝난 뒤에 군인을 해산할 수 있어요.');
  g.run('UPDATE nations SET soldiers = ? WHERE uid = ?', n, uid);
}

// ---------- 공부 ----------

// 플래너가 타이머를 켜고 끌 때 알려 준다. 서버 시계로 적어 두고 나중에 기록과 맞춰 본다
function study(g, uid, { on }, now) {
  if (!g.nation(uid)) return { ok: true };
  const open = g.one('SELECT rowid AS id, s FROM study WHERE uid = ? AND e IS NULL', uid);
  // 새 알림이 오면 적던 공부를 닫고, 시작 알림이면 새로 적는다. 끝 알림이 빠졌어도 시작한 뒤 6시간까지만 공부한 것으로 본다
  if (open) g.run('UPDATE study SET e = ? WHERE rowid = ?', Math.min(now, open.s + STUDY_STREAK_LIMIT), open.id);
  if (on === true) g.run('INSERT INTO study (uid, s) VALUES (?, ?)', uid, now);
  g.run('DELETE FROM study WHERE uid = ? AND s < ?', uid, now - 40 * DAY);
  touch(g, uid, now);
  return { ok: true };
}

function sync(g, uid, { logs }, now) {
  const n = g.named(uid);
  const seen = new Set(g.all('SELECT log_id FROM seen WHERE uid = ?', uid).map((r) => r.log_id));
  const watched = g.all('SELECT s, e FROM study WHERE uid = ?', uid).map((r) => [r.s, r.e ?? Math.min(now, r.s + STUDY_STREAK_LIMIT)]);
  const fresh = [];
  let missedMs = 0;
  const length = (list) => list.reduce((sum, [s, e]) => sum + e - s, 0);
  for (const log of (Array.isArray(logs) ? logs : []).slice(0, 5000)) {
    if (!log || typeof log.id !== 'string' || !log.id || log.id.length > 80 || seen.has(log.id)) continue;
    const end = Number(log.end);
    if (!(end >= now - 35 * DAY) || end > now + 5 * 60000) continue; // 너무 옛날 것과 아직 끝나지 않은 것은 두고 다음에 본다
    seen.add(log.id);
    g.run('INSERT INTO seen (uid, log_id, end_at) VALUES (?, ?, ?)', uid, log.id, end);
    // 가입 전 공부와, 끝난 지 하루가 넘어서 새로 끼워 넣은 기록은 돈을 주지 않는다
    if (end < n.joined_at || end < n.last_sync - DAY) continue;
    const raw = logIntervals(log).map(([s, e]) => [Math.max(s, n.joined_at, end - 2 * DAY), Math.min(e, end, now)])
      .flatMap(([s, e]) => [[s, Math.min(e, n.suspended_from)], [Math.max(s, n.suspended_until), e]]) // 정지된 동안의 공부는 뺀다
      .filter(([s, e]) => e > s);
    const ok = verifiedParts(raw, watched, g.verifyFrom);
    missedMs += length(raw) - length(ok);
    fresh.push(...ok);
  }
  const from = fresh.length ? dayStart(Math.min(...fresh.map((x) => x[0]))) : now;
  // 공부한 날의 숫자로 센다. 숫자가 바뀐 뒤에 가져와도 그 전에 공부한 시간은 옛 숫자다
  const changes = g.changes();
  const events = g.events();
  const rulesOn = (at) => rulesAt(changes, at);
  const accepted = acceptStudy(g.all('SELECT s, e FROM accepted WHERE uid = ? AND e > ?', uid, from).map((r) => [r.s, r.e]), fresh, rulesOn);
  for (const [s, e] of accepted) g.run('INSERT INTO accepted (uid, s, e) VALUES (?, ?, ?)', uid, s, e);
  const ms = length(accepted);
  const pay = accepted.reduce((sum, [s, e]) => sum + studyTD(e - s, rulesOn(s)) * boostAt(events, s).study, 0);
  const td = Math.round(pay * 100) / 100;
  if (td > 0) g.pay(uid, td, `공부 ${Math.round(ms / 60000)}분`, now);
  g.run('UPDATE nations SET study_ms = study_ms + ?, study_td = ?, last_sync = ? WHERE uid = ?', ms, studyPaid(n) + pay, now, uid);
  countStudy(g, uid, accepted, now);
  g.run('DELETE FROM seen WHERE uid = ? AND end_at < ?', uid, now - 40 * DAY);
  g.run('DELETE FROM accepted WHERE uid = ? AND e < ?', uid, now - 40 * DAY);
  touch(g, uid, now);
  return { synced: { td, ms, missedMs } };
}

// 마지막으로 다녀간 때. 저장을 아끼려고 한 시간에 한 번만 적는다
function touch(g, uid, now) {
  const n = g.nation(uid);
  if (n && now - n.last_seen > HOUR) {
    g.run('UPDATE nations SET last_seen = ? WHERE uid = ?', now, uid);
    if (now - n.last_seen > RESTING) g.bump();
  }
}

// ---------- 내 정보 ----------

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

function me(g, uid, _, now) {
  const e = eventAt(g.events(), now);
  const site = { rules: changedRules(g.rules), pause: g.pause(now), event: e && { kind: e.kind, name: EVENTS[e.kind].name, text: EVENTS[e.kind].text, until: e.until } };
  if (!g.nation(uid)) return { now, nation: null, ...site };
  touch(g, uid, now);
  return { ...nationInfo(g, uid, now), ...site };
}

// 한 나라의 모든 것. 관리자 화면도 같이 쓴다
export function nationInfo(g, uid, now) {
  const n = g.nation(uid);
  const cells = g.all('SELECT * FROM cells WHERE owner = ? ORDER BY cell', uid);
  const ix = JSON.parse(n.ix);
  return {
    now, suspended: suspension(n, now),
    nation: {
      id: uid, nick: n.nick, hue: n.hue, joinedAt: n.joined_at, capital: n.capital, capitalMovedAt: n.capital_moved_at, protectedUntil: n.protected_until, restart: !!n.restart,
      pop: round(n.pop, 1), capacity: capacity(g, uid), soldiers: n.soldiers, treasury: round(n.treasury), deposit: round(n.deposit), cpi: round(n.cpi, 1),
      indices: Object.fromEntries(INDICES.map((k) => [k, round(ix[k], 1)])), policy: JSON.parse(n.policy), printed: printedLately(n, now), printAgain: n.printed_day ? addDays(n.printed_day, PRINT_DAYS) : null,
      credit: n.credit, goodLoans: n.good_loans, weekGdp: round(weekGdp(g, uid)), studyMs: n.study_ms, lastSync: n.last_sync, seenAlert: n.seen_alert, tutorialDone: !!n.tutorial_done,
      report: n.report ? JSON.parse(n.report) : null, forecast: n.capital ? forecast(g, n, now) : null,
    },
    cells: cells.map((c) => ({ cell: c.cell, farms: c.farms, factories: c.factories, houses: c.houses, forts: c.forts, ports: c.ports, sale: c.sale, pledged: c.pledged, occupier: c.occupier })),
    gdp: g.all('SELECT day, real, parts FROM gdp WHERE uid = ? ORDER BY day DESC LIMIT 30', uid).map((r) => ({ day: r.day, real: round(r.real), ...JSON.parse(r.parts) })).reverse(),
    alerts: g.all('SELECT id, at, kind, text, cell FROM alerts WHERE uid = ? ORDER BY id DESC LIMIT 60', uid),
    ledger: g.all('SELECT at, delta, reason, balance FROM ledger WHERE uid = ? ORDER BY id DESC LIMIT 60', uid).map((r) => ({ ...r, delta: round(r.delta), balance: round(r.balance) })),
    badges: g.all('SELECT label, at FROM badges WHERE uid = ? ORDER BY id DESC', uid),
    loans: loansOf(g, uid, now), treaties: treatiesOf(g, uid, now), ports: portInfo(g, uid, now), vassal: vassalInfo(g, uid, now), wars: warsOf(g, uid, now), allyWars: allyWars(g, uid, now), stocks: stockInfo(g, uid, now), clan: clanInfo(g, uid, now), play: !!g.nation(uid).play_at, attend: attendInfo(g, uid, now), invite: inviteInfo(g, uid),
  };
}

function seenAlerts(g, uid, { id }) {
  g.named(uid);
  const max = g.one('SELECT COALESCE(MAX(id), 0) AS n FROM alerts WHERE uid = ?', uid).n;
  g.run('UPDATE nations SET seen_alert = MAX(seen_alert, ?) WHERE uid = ?', Math.min(integer(id, '알림 번호', 0, 1e12), max), uid);
}

// 튜토리얼을 끝까지 봤다. 그 뒤로는 저절로 뜨지 않는다
function tutorialDone(g, uid) {
  g.named(uid);
  g.run('UPDATE nations SET tutorial_done = 1 WHERE uid = ?', uid);
}

function deleteAccount(g, uid, _, now) {
  const n = g.nation(uid);
  if (!n) return { ok: true };
  keepBar(g, n, now);
  for (const w of g.all("SELECT * FROM wars WHERE state != 'over' AND (a = ? OR b = ?)", uid, uid)) endWar(g, w, 'gone', null, now);
  if (g.one('SELECT clan FROM clan_members WHERE uid = ?', uid)) leaveClan(g, uid, now);
  for (const l of g.all("SELECT * FROM loans WHERE uid = ? OR lender = ?", uid, uid)) for (const c of JSON.parse(l.cells)) g.run('UPDATE cells SET pledged = 0 WHERE cell = ? AND pledged = ?', c, l.id);
  for (const c of g.all('SELECT cell FROM cells WHERE owner = ?', uid)) freeCell(g, c.cell);
  for (const t of ['nations', 'gdp', 'badges', 'alerts', 'ledger', 'seen', 'accepted', 'study', 'holdings', 'stock_orders', 'clan_requests', 'clan_left', 'war_help', 'war_plans', 'peace']) g.run(`DELETE FROM ${t} WHERE uid = ?`, uid);
  g.run('DELETE FROM loans WHERE uid = ? OR lender = ?', uid, uid);
  g.run('DELETE FROM treaties WHERE a = ? OR b = ?', uid, uid);
  g.run('DELETE FROM vassals WHERE uid = ? OR lord = ?', uid, uid);
  g.run('DELETE FROM port_passes WHERE uid = ? OR owner = ?', uid, uid);
  forgetPlay(g, uid);
  forgetNation(g, uid);
  g.bump();
  return { ok: true };
}

export const ops = { register, rename, capital, moveCapital, policy, preview, print, soldiers, study, sync, me, seenAlerts, tutorialDone, deleteAccount };
