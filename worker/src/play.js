// 연속 출석과 친구 초대. 따로 동의한 사람(nations.play_at이 동의한 때)의 것만 저장한다
import { ATTEND_MIN, rewardAt, rewardText, streakAt } from '../../shared/attend.js';
import { addDays, DAY, dayKey, dayKeyStart, HOUR } from '../../shared/time.js';
import { fail } from './game.js';

const INVITE_MS = 3 * HOUR; // 초대받은 사람이 이만큼 공부하면 둘 다 받는다
const INVITE_TD = 500;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 I, O, 0, 1은 뺐다

const daysOf = (g, uid) => new Set(g.all('SELECT day FROM attend WHERE uid = ?', uid).map((r) => r.day));
const studied = (g, uid, day) => {
  const from = dayKeyStart(day);
  return g.one('SELECT COALESCE(SUM(MIN(e, ?) - MAX(s, ?)), 0) AS ms FROM accepted WHERE uid = ? AND e > ? AND s < ?', from + DAY, from, uid, from, from + DAY).ms;
};

// 새로 인정한 공부(accepted: [시작, 끝])를 출석과 초대에 더한다
export function countStudy(g, uid, accepted, now) {
  if (!accepted.length) return;
  attend(g, uid, accepted.map(([s]) => dayKey(s)), now);
  invited(g, uid, accepted.reduce((sum, [s, e]) => sum + e - s, 0), now);
}

// list: 공부가 들어온 날들
function attend(g, uid, list, now) {
  const at = g.nation(uid).play_at;
  if (!at) return;
  const days = daysOf(g, uid);
  const fresh = [...new Set(list)].filter((d) => !days.has(d) && d >= dayKey(at) && studied(g, uid, d) >= ATTEND_MIN).sort();
  if (!fresh.length) return;
  for (const d of fresh) { days.add(d); g.run('INSERT INTO attend (uid, day) VALUES (?, ?)', uid, d); }
  // 늦게 온 기록이 빈 날을 메우면 그 뒤 날들의 연속 일수도 늘어난다. 이미 준 보상은 빼고 준다
  for (let d = fresh[0]; d <= dayKey(now); d = addDays(d, 1)) {
    if (!days.has(d)) continue;
    const streak = streakAt(days, d);
    const more = rewardAt(streak) - g.one('SELECT paid FROM attend WHERE uid = ? AND day = ?', uid, d).paid;
    if (more <= 0) continue;
    g.run('UPDATE attend SET paid = paid + ? WHERE uid = ? AND day = ?', more, uid, d);
    g.pay(uid, more, `연속 출석 ${streak}일`, now);
    g.alert(uid, 'attend', `${rewardText(streak)} 출석해서 ${more} TD를 받았어요.`, now);
  }
}

export function attendInfo(g, uid, now) {
  const days = daysOf(g, uid);
  const today = dayKey(now);
  const here = days.has(today);
  return {
    day: today, today: here, todayMs: studied(g, uid, today), streak: streakAt(days, here ? today : addDays(today, -1)),
    days: g.all('SELECT day, paid FROM attend WHERE uid = ? ORDER BY day DESC LIMIT 400', uid).map((r) => ({ ...r, streak: streakAt(days, r.day) })).reverse(),
  };
}

// ---------- 친구 초대 ----------

function inviteCode(g, uid) {
  const n = g.named(uid);
  if (!n.play_at) fail('먼저 출석과 초대에 쓰는 정보를 저장하는 데 동의해 주세요.');
  if (n.invite) return;
  let code;
  do code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => LETTERS[b % LETTERS.length]).join('');
  while (g.one('SELECT uid FROM nations WHERE invite = ?', code));
  g.run('UPDATE nations SET invite = ? WHERE uid = ?', code, uid);
}

// 초대 링크로 가입했다. 코드가 틀려도 가입은 막지 않는다. 한 번 보상을 받은 계정은 다시 치지 않는다
export function joinByInvite(g, uid, code, now) {
  if (typeof code !== 'string' || !code) return;
  const by = g.one('SELECT uid FROM nations WHERE invite = ? AND uid != ?', code.trim().toUpperCase(), uid);
  if (by) g.run('INSERT OR IGNORE INTO invited (uid, inviter, at) VALUES (?, ?, ?)', uid, by.uid, now);
}

function invited(g, uid, ms, now) {
  const i = g.one('SELECT * FROM invited WHERE uid = ? AND done = 0', uid);
  if (!i) return;
  const done = i.ms + ms >= INVITE_MS;
  g.run('UPDATE invited SET ms = ms + ?, done = ? WHERE uid = ?', ms, done ? 1 : 0, uid);
  if (!done) return;
  g.pay(uid, INVITE_TD, '초대받은 보상', now);
  g.alert(uid, 'invite', `초대받고 3시간을 공부해서 ${INVITE_TD} TD를 받았어요.`, now);
  if (!i.inviter) return;
  g.pay(i.inviter, INVITE_TD, '친구 초대 보상', now);
  g.alert(i.inviter, 'invite', `초대한 ${g.nick(uid)}의 공부가 3시간을 넘어서 ${INVITE_TD} TD를 받았어요.`, now);
}

export function inviteInfo(g, uid) {
  return {
    code: g.nation(uid).invite, waiting: !!g.one('SELECT 1 AS x FROM invited WHERE uid = ? AND done = 0', uid),
    friends: g.all('SELECT n.nick, i.done FROM invited i JOIN nations n ON n.uid = i.uid WHERE i.inviter = ? ORDER BY i.at DESC, i.uid LIMIT 100', uid).map((f) => ({ nick: f.nick, done: !!f.done })),
  };
}

// 탈퇴: 보상을 받았다는 표시만 남겨서 다시 가입해 또 받는 것을 막는다
export function forgetPlay(g, uid) {
  g.run('DELETE FROM attend WHERE uid = ?', uid);
  g.run("UPDATE invited SET inviter = '' WHERE inviter = ?", uid);
  g.run("UPDATE invited SET inviter = '', at = 0, ms = 0 WHERE uid = ?", uid);
  g.run('DELETE FROM invited WHERE uid = ? AND done = 0', uid);
}

// 동의하거나 거둔다. 동의하면 오늘 이미 한 공부부터 치고, 거두면 출석과 초대 기록을 지운다
function playAgree(g, uid, { on }, now) {
  const n = g.named(uid);
  if (typeof on !== 'boolean') fail('동의할지 골라 주세요.');
  if (on === !!n.play_at) return;
  g.run('UPDATE nations SET play_at = ?, invite = NULL WHERE uid = ?', on ? now : 0, uid);
  if (on) attend(g, uid, [dayKey(now)], now);
  else forgetPlay(g, uid);
}

export const ops = { inviteCode, playAgree };
