// 항구: 바다 건너기와, 다른 나라 항구를 주인의 동의를 받아 빌리기
import { josa } from '../../shared/josa.js';
import { fail, integer } from './game.js';
import { PORT_DAYS, seaway } from '../../shared/port.js';
import { DAY, HOUR } from '../../shared/time.js';

const ANSWER = 48 * HOUR;

const portsOf = (g, uid) => g.all('SELECT cell FROM cells WHERE owner = ? AND ports > 0 AND occupier IS NULL', uid).map((c) => c.cell);
const passes = (g, where, uid, now) => g.all(`SELECT * FROM port_passes WHERE ${where} = ? AND state = 'on' AND ends_at > ? ORDER BY id`, uid, now);
export const lending = (g, uid, now) => passes(g, 'owner', uid, now).length > 0;

// 지금 배로 갈 수 있는 칸인지 알려 주는 함수. war면 빌린 항구는 빼고 내 항구만 쓴다
export function seawayOf(g, uid, now, { war = false } = {}) {
  const own = portsOf(g, uid);
  const lent = war ? [] : passes(g, 'uid', uid, now).flatMap((p) => portsOf(g, p.owner));
  if (!own.length && !lent.length) return () => false;
  return seaway({ land: g.land, mine: g.all('SELECT cell FROM cells WHERE owner = ? AND occupier IS NULL', uid).map((c) => c.cell), own, lent });
}

const atWar = (g, x, y) => g.one("SELECT id FROM wars WHERE state != 'over' AND ((a = ? AND b = ?) OR (a = ? AND b = ?))", x, y, y, x);
const feeText = (fee) => (fee ? `사용료는 ${fee} TD예요.` : '사용료는 없어요.');

// 다른 나라에 항구를 빌려 달라고 부탁한다
function portAsk(g, uid, { to, days, fee }, now) {
  g.started(uid);
  const b = g.other(uid, to);
  days = integer(days, '빌리는 기간', 1, PORT_DAYS);
  fee = typeof fee === 'number' ? Math.round(fee * 100) / 100 : NaN;
  if (!(fee >= 0 && fee <= 1e9)) fail('사용료를 0 이상의 숫자로 적어 주세요.');
  if (atWar(g, uid, b.uid)) fail('전쟁 중인 나라의 항구는 빌릴 수 없어요.');
  if (!portsOf(g, b.uid).length) fail('이 나라에는 항구가 없어요.');
  if (g.one("SELECT id FROM port_passes WHERE uid = ? AND owner = ? AND ((state = 'on' AND ends_at > ?) OR (state = 'offer' AND at > ?))", uid, b.uid, now, now - ANSWER)) fail('이미 빌렸거나 답을 기다리는 중이에요.');
  if (g.nation(uid).treasury < fee) fail('국고가 부족해요.');
  g.run("INSERT INTO port_passes (uid, owner, days, fee, state, at) VALUES (?, ?, ?, ?, 'offer', ?)", uid, b.uid, days, fee, now);
  g.alert(b.uid, 'treaty', `${josa(g.nick(uid), '이', '가')} 항구를 ${days}일 동안 빌려 달라고 했어요. ${feeText(fee)} 48시간 안에 답해 주세요.`, now);
}

function portAnswer(g, uid, { id, accept }, now) {
  g.started(uid);
  const p = g.one("SELECT * FROM port_passes WHERE id = ? AND owner = ? AND state = 'offer' AND at > ?", Number(id), uid, now - ANSWER);
  if (!p) fail('그런 부탁이 없어요. 시간이 지났을 수 있어요.');
  if (accept !== true) {
    g.run('DELETE FROM port_passes WHERE id = ?', p.id);
    g.alert(p.uid, 'treaty', `${josa(g.nick(uid), '이', '가')} 항구를 빌려주지 않기로 했어요.`, now);
    return;
  }
  if (!portsOf(g, uid).length) fail('지금은 빌려줄 수 있는 항구가 없어요.');
  if (g.nation(p.uid).treasury < p.fee) fail('빌리는 나라의 국고가 모자라서 지금은 받아들일 수 없어요.');
  g.pay(p.uid, -p.fee, `${g.nick(uid)} 항구 사용료`, now);
  g.pay(uid, p.fee, `${g.nick(p.uid)}에 항구 빌려주기`, now);
  g.run("UPDATE port_passes SET state = 'on', at = ?, ends_at = ? WHERE id = ?", now, now + p.days * DAY, p.id);
  g.alert(p.uid, 'treaty', `${josa(g.nick(uid), '이', '가')} 항구를 ${p.days}일 동안 빌려줬어요.`, now);
}

// 두 나라가 전쟁을 시작하면 서로 빌린 항구와 부탁이 없어진다
export const cancelPasses = (g, x, y) => g.run('DELETE FROM port_passes WHERE (uid = ? AND owner = ?) OR (uid = ? AND owner = ?)', x, y, y, x);

export function settlePorts(g, T) {
  for (const p of g.all("SELECT * FROM port_passes WHERE state = 'on' AND ends_at <= ?", T)) g.alert(p.uid, 'treaty', `${g.nick(p.owner)}에서 항구를 빌린 기간이 끝났어요. 건너가서 산 땅은 그대로예요.`, T);
  g.run("DELETE FROM port_passes WHERE (state = 'on' AND ends_at <= ?) OR (state = 'offer' AND at <= ?)", T, T - ANSWER);
}

export function portInfo(g, uid, now) {
  const view = (other) => (p) => ({ id: p.id, days: p.days, fee: p.fee, at: p.at, endsAt: p.ends_at, with: { id: p[other], nick: g.nick(p[other]) } });
  const offers = (where) => g.all(`SELECT * FROM port_passes WHERE ${where} = ? AND state = 'offer' AND at > ? ORDER BY id`, uid, now - ANSWER);
  return { borrowed: passes(g, 'uid', uid, now).map(view('owner')), lent: passes(g, 'owner', uid, now).map(view('uid')), offers: offers('owner').map(view('uid')), sent: offers('uid').map(view('owner')) };
}

export const ops = { portAsk, portAnswer };
