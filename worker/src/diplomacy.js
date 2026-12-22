// 조약(동맹, 불가침, 무역 협정)과 속국
import { josa } from '../../shared/josa.js';
import { fail, integer } from './game.js';
import { DAY, HOUR } from '../../shared/time.js';
import { weekGdp } from './ranking.js';

export const KINDS = { ally: '동맹', nap: '불가침', trade: '무역 협정' };
const ANSWER = 48 * HOUR;
const MAX_ALLIES = 3;
export const TRIBUTE = 0.1;

const between = "((a = ? AND b = ?) OR (a = ? AND b = ?))";
export const hasTreaty = (g, kind, x, y, now) => g.one(`SELECT * FROM treaties WHERE kind = ? AND state = 'on' AND ${between} AND (ends_at IS NULL OR ends_at > ?)`, kind, x, y, y, x, now);
const allies = (g, uid, now) => g.one("SELECT COUNT(*) AS n FROM treaties WHERE kind = 'ally' AND state = 'on' AND (a = ? OR b = ?) AND (ends_at IS NULL OR ends_at > ?)", uid, uid, now).n;
export const lordOf = (g, uid, now) => g.one('SELECT * FROM vassals WHERE uid = ? AND until > ?', uid, now);
export const makeVassal = (g, uid, lord, days, now) => g.run('INSERT OR REPLACE INTO vassals (uid, lord, until, paid) VALUES (?, ?, ?, 0)', uid, lord, now + days * DAY);

function propose(g, uid, { kind, to, days }, now) {
  g.started(uid);
  const b = g.other(uid, to);
  if (!Object.hasOwn(KINDS, kind)) fail('그런 조약은 없어요.');
  days = kind === 'nap' ? integer(days, '불가침 기간', 1, 30) : 0;
  if (hasTreaty(g, kind, uid, b.uid, now)) fail('이미 맺은 조약이에요.');
  if (g.one(`SELECT id FROM treaties WHERE kind = ? AND state = 'offer' AND ${between} AND at > ?`, kind, uid, b.uid, b.uid, uid, now - ANSWER)) fail('이미 제안한 조약이에요. 답을 기다려 주세요.');
  if (kind === 'ally' && allies(g, uid, now) >= MAX_ALLIES) fail('동맹은 3개까지 맺을 수 있어요.');
  if (atWar(g, uid, b.uid)) fail('전쟁 중인 나라와는 종전 협상으로만 약속할 수 있어요.');
  g.run("INSERT INTO treaties (kind, a, b, state, days, at) VALUES (?, ?, ?, 'offer', ?, ?)", kind, uid, b.uid, days, now);
  g.alert(b.uid, 'treaty', `${josa(g.nick(uid), '이', '가')} ${days ? `불가침 ${days}일을` : josa(KINDS[kind], '을', '를')} 제안했어요. 48시간 안에 답해 주세요.`, now);
}

const atWar = (g, x, y) => g.one(`SELECT id FROM wars WHERE state != 'over' AND ${between}`, x, y, y, x);

function answerTreaty(g, uid, { id, accept }, now) {
  g.started(uid);
  const t = g.one("SELECT * FROM treaties WHERE id = ? AND b = ? AND state = 'offer' AND at > ?", Number(id), uid, now - ANSWER);
  if (!t) fail('그런 조약 제안이 없어요. 시간이 지났을 수 있어요.');
  if (accept !== true) {
    g.run('DELETE FROM treaties WHERE id = ?', t.id);
    g.alert(t.a, 'treaty', `${josa(g.nick(uid), '이', '가')} ${KINDS[t.kind]} 제안을 거절했어요.`, now);
    return;
  }
  if (atWar(g, uid, t.a)) fail('전쟁 중인 나라와는 조약을 맺을 수 없어요.');
  if (t.kind === 'ally' && Math.max(allies(g, uid, now), allies(g, t.a, now)) >= MAX_ALLIES) fail('두 나라 중 한 곳이 이미 동맹을 3개 맺었어요.');
  sign(g, t.kind, t.a, t.b, t.days, now, t.id);
  g.alert(t.a, 'treaty', `${josa(g.nick(uid), '과', '와')} ${josa(KINDS[t.kind], '을', '를')} 맺었어요.`, now);
}

export function sign(g, kind, a, b, days, now, offer = null) {
  if (offer) g.run('DELETE FROM treaties WHERE id = ?', offer);
  g.run("INSERT INTO treaties (kind, a, b, state, days, at, ends_at) VALUES (?, ?, ?, 'on', ?, ?, ?)", kind, a, b, days, now, days ? now + days * DAY : null);
}

function breakTreaty(g, uid, { id }, now) {
  const t = g.one("SELECT * FROM treaties WHERE id = ? AND (a = ? OR b = ?) AND state = 'on'", Number(id), uid, uid);
  if (!t) fail('그런 조약이 없어요.');
  if (t.kind === 'nap') fail('불가침은 정한 기간이 끝나야 없어져요.');
  if (t.ends_at) fail('이미 파기하기로 한 조약이에요.');
  g.run('UPDATE treaties SET ends_at = ? WHERE id = ?', now + DAY, t.id);
  g.alert(t.a === uid ? t.b : t.a, 'treaty', `${josa(g.nick(uid), '이', '가')} ${josa(KINDS[t.kind], '을', '를')} 파기했어요. 24시간 뒤에 끝나요.`, now);
}

export function treatiesOf(g, uid, now) {
  const view = (t) => {
    const other = t.a === uid ? t.b : t.a;
    return { id: t.id, kind: t.kind, name: KINDS[t.kind], days: t.days, at: t.at, endsAt: t.ends_at, with: { id: other, nick: g.nick(other) } };
  };
  return {
    list: g.all("SELECT * FROM treaties WHERE state = 'on' AND (a = ? OR b = ?) AND (ends_at IS NULL OR ends_at > ?) ORDER BY id", uid, uid, now).map(view),
    offers: g.all("SELECT * FROM treaties WHERE state = 'offer' AND b = ? AND at > ? ORDER BY id", uid, now - ANSWER).map(view),
    sent: g.all("SELECT * FROM treaties WHERE state = 'offer' AND a = ? AND at > ? ORDER BY id", uid, now - ANSWER).map(view),
  };
}

// ---------- 속국 ----------

const daysLeft = (v, now) => Math.ceil((v.until - now) / DAY);
const freedom = (v, now) => Math.ceil(daysLeft(v, now) * v.paid * 100) / 100;

export function vassalInfo(g, uid, now) {
  const v = lordOf(g, uid, now);
  return {
    lord: v && { id: v.lord, nick: g.nick(v.lord), until: v.until, paid: v.paid, price: freedom(v, now) },
    list: g.all('SELECT * FROM vassals WHERE lord = ? AND until > ?', uid, now).map((x) => ({ id: x.uid, nick: g.nick(x.uid), until: x.until, paid: x.paid })),
  };
}

function independence(g, uid, _, now) {
  g.started(uid);
  const v = lordOf(g, uid, now) || fail('지금은 속국이 아니에요.');
  if (!(v.paid > 0)) fail('바친 금액이 정해지려면 하루가 지나야 해요.');
  const price = freedom(v, now);
  g.spend(uid, price, '독립하기', now);
  g.pay(v.lord, price, `${g.nick(uid)}의 독립 비용`, now);
  g.run('DELETE FROM vassals WHERE uid = ?', uid);
  g.alert(v.lord, 'vassal', `${josa(g.nick(uid), '이', '가')} 돈을 내고 독립했어요.`, now);
}

// 매일 실질 GDP의 10%를 종주국에 바친다. 순위에 쓰는 GDP도 함께 옮긴다
export function settleVassals(g, T, day) {
  for (const v of g.all('SELECT * FROM vassals WHERE until <= ?', T)) {
    g.run('DELETE FROM vassals WHERE uid = ?', v.uid);
    g.alert(v.uid, 'vassal', '속국 기간이 끝나서 독립했어요.', T);
    g.alert(v.lord, 'vassal', `${g.nick(v.uid)}의 속국 기간이 끝났어요.`, T);
  }
  const pays = g.all('SELECT v.*, d.real FROM vassals v JOIN gdp d ON d.uid = v.uid AND d.day = ?', day).map((v) => ({ ...v, pay: Math.min(g.nation(v.uid).treasury, v.real * TRIBUTE) }));
  for (const v of pays) {
    g.pay(v.uid, -v.pay, `${g.nick(v.lord)}에 바치기`, T);
    g.pay(v.lord, v.pay, `${josa(g.nick(v.uid), '이', '가')} 바침`, T);
    g.run('UPDATE vassals SET paid = ? WHERE uid = ?', v.pay, v.uid);
    g.run('UPDATE gdp SET real = real - ? WHERE uid = ? AND day = ?', v.pay, v.uid, day);
    g.run('UPDATE gdp SET real = real + ? WHERE uid = ? AND day = ?', v.pay, v.lord, day);
  }
  g.run("DELETE FROM treaties WHERE (state = 'offer' AND at <= ?) OR ends_at <= ?", T - ANSWER, T);
}

// 다른 나라 정보
function nation(g, uid, { id }, now) {
  const n = g.nation(String(id || '')) || fail('그런 나라가 없어요.');
  const v = lordOf(g, n.uid, now);
  const clan = g.one('SELECT c.name FROM clans c JOIN clan_members m ON m.clan = c.id WHERE m.uid = ?', n.uid);
  return {
    id: n.uid, nick: n.nick, hue: n.hue, capital: n.capital, pop: Math.floor(n.pop), credit: n.credit, joinedAt: n.joined_at, protectedUntil: n.protected_until,
    cells: g.one('SELECT COUNT(*) AS n FROM cells WHERE owner = ?', n.uid).n, ports: g.one('SELECT COUNT(*) AS n FROM cells WHERE owner = ? AND ports > 0', n.uid).n, weekGdp: Math.round(weekGdp(g, n.uid)), clan: clan && clan.name, lord: v && { id: v.lord, nick: g.nick(v.lord) },
    badges: g.all('SELECT label, at FROM badges WHERE uid = ? ORDER BY id DESC', n.uid), resting: now - n.last_seen > 7 * DAY, tariff: JSON.parse(n.policy).taxes.tariff,
    land: g.all('SELECT cell, pledged FROM cells WHERE owner = ? AND occupier IS NULL', n.uid).filter((c) => c.cell !== n.capital && !c.pledged).map((c) => c.cell),
  };
}

export const ops = { propose, answerTreaty, breakTreaty, independence, nation };
