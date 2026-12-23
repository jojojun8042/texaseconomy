// 클랜: 목록, 만들기, 목록이나 초대 코드로 신청하기, 승인, 강퇴, 금고
import { fail, integer, money } from './game.js';
import { DAY, dayKey } from '../../shared/time.js';
import { josa } from '../../shared/josa.js';

const WAIT = DAY;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 I, O, 0, 1은 뺐다

const membership = (g, uid) => g.one('SELECT * FROM clan_members WHERE uid = ?', uid);
const clanOf = (g, uid) => {
  const m = membership(g, uid);
  return m && g.one('SELECT * FROM clans WHERE id = ?', m.clan);
};
export const membersOf = (g, id) => g.all('SELECT uid, joined_at FROM clan_members WHERE clan = ? ORDER BY joined_at, rowid', id);
const mustLead = (g, uid) => {
  g.named(uid);
  const c = clanOf(g, uid);
  return c && c.leader === uid ? c : fail('클랜장만 할 수 있어요.');
};
export const sameClan = (g, a, b) => {
  const [x, y] = [membership(g, a), membership(g, b)];
  return !!x && !!y && x.clan === y.clan;
};

const atWar = (g, a, b) => !!g.one("SELECT 1 AS x FROM wars WHERE state != 'over' AND ((a = ? AND b = ?) OR (a = ? AND b = ?))", a, b, b, a);

function checkFree(g, uid, now) {
  g.started(uid);
  if (membership(g, uid)) fail('이미 클랜에 들어가 있어요.');
  const left = g.one('SELECT until FROM clan_left WHERE uid = ?', uid);
  if (left && now < left.until) fail('클랜에서 나온 뒤 24시간 동안은 다른 클랜에 들어갈 수 없어요.');
}

function newCode(g) {
  for (;;) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
    if (!g.one('SELECT id FROM clans WHERE code = ?', code)) return code;
  }
}

export function checkClanName(g, name) {
  name = String(name || '').trim();
  if (!/^[0-9A-Za-z가-힣_ ]{2,12}$/.test(name)) fail('클랜 이름은 한글, 영어, 숫자로 2~12자까지 쓸 수 있어요.');
  if (g.one('SELECT id FROM clans WHERE name = ?', name)) fail('이미 쓰는 클랜 이름이에요. 다른 이름을 골라 주세요.');
  return name;
}

function clanCreate(g, uid, { name }, now) {
  checkFree(g, uid, now);
  name = checkClanName(g, name);
  g.run('INSERT INTO clans (name, code, hue, leader) VALUES (?, ?, ?, ?)', name, newCode(g), g.nation(uid).hue, uid);
  g.run('INSERT INTO clan_members (uid, clan, joined_at) VALUES (?, (SELECT id FROM clans WHERE name = ?), ?)', uid, name, now);
  g.run('DELETE FROM clan_requests WHERE uid = ?', uid);
}

// 이 나라가 들어갈 수 없는 이유. 'full': 꽉 찼다, 'war': 클랜원과 전쟁 중이다, '': 들어갈 수 있다
const stopOf = (g, uid, members) => (members.length >= g.rules.clanSize ? 'full' : members.some((m) => atWar(g, m.uid, uid)) ? 'war' : '');

// 모두에게 보여 주는 클랜 목록. 초대 코드와 금고는 넣지 않는다. 자리가 있는 클랜, 사람이 많은 클랜이 위로 온다
function clans(g, uid) {
  g.named(uid);
  const list = g.all('SELECT id, name, leader FROM clans ORDER BY id').map((c) => {
    const members = membersOf(g, c.id);
    return { ...c, members: members.map((m) => ({ id: m.uid, nick: g.nick(m.uid) })), stop: stopOf(g, uid, members) };
  });
  return { list: list.sort((a, b) => (a.stop === 'full') - (b.stop === 'full') || b.members.length - a.members.length) };
}

// 목록에서 골랐을 때
function pickClan(g, uid, id) {
  const c = (Number.isInteger(id) && g.one('SELECT * FROM clans WHERE id = ?', id)) || fail('없어진 클랜이에요. 목록을 다시 열어 주세요.');
  const stop = stopOf(g, uid, membersOf(g, c.id));
  if (stop === 'full') fail(`클랜은 ${g.rules.clanSize}명까지 들어올 수 있어요.`);
  if (stop === 'war') fail('클랜원과 전쟁 중이라 들어갈 수 없어요.');
  return c;
}

// 목록에서 고르면 id, 초대 코드를 적으면 code가 온다
function clanJoin(g, uid, { id, code }, now) {
  checkFree(g, uid, now);
  const c = id !== undefined ? pickClan(g, uid, id) : g.one('SELECT * FROM clans WHERE code = ?', String(code || '').trim().toUpperCase()) || fail('초대 코드가 맞지 않아요.');
  g.run('INSERT OR REPLACE INTO clan_requests (uid, clan, at) VALUES (?, ?, ?)', uid, c.id, now);
  g.alert(c.leader, 'clan', `${josa(g.nick(uid), '이', '가')} 클랜에 들어오고 싶어 해요.`, now);
}

function clanCancel(g, uid) {
  g.run('DELETE FROM clan_requests WHERE uid = ?', uid);
}

function clanAnswer(g, uid, { id, accept }, now) {
  const c = mustLead(g, uid);
  const r = g.one('SELECT * FROM clan_requests WHERE uid = ? AND clan = ?', String(id || ''), c.id) || fail('그런 신청이 없어요.');
  if (accept === true) {
    const members = membersOf(g, c.id);
    if (members.length >= g.rules.clanSize) fail(`클랜은 ${g.rules.clanSize}명까지 들어올 수 있어요.`);
    if (members.some((m) => atWar(g, m.uid, r.uid))) fail('클랜원과 전쟁 중인 나라는 받을 수 없어요.');
    g.run('INSERT INTO clan_members (uid, clan, joined_at) VALUES (?, ?, ?)', r.uid, c.id, now);
  }
  g.run('DELETE FROM clan_requests WHERE uid = ?', r.uid);
  g.alert(r.uid, 'clan', accept === true ? `${c.name} 클랜에 들어왔어요.` : `${c.name} 클랜에서 신청을 거절했어요.`, now);
}

export function leaveClan(g, uid, now) {
  const c = clanOf(g, uid);
  g.run('DELETE FROM clan_members WHERE uid = ?', uid);
  g.run('INSERT OR REPLACE INTO clan_left (uid, until) VALUES (?, ?)', uid, now + WAIT);
  const [next] = membersOf(g, c.id);
  if (!next) {
    g.run('DELETE FROM clans WHERE id = ?', c.id);
    g.run('DELETE FROM clan_requests WHERE clan = ?', c.id);
  } else if (c.leader === uid) {
    g.run('UPDATE clans SET leader = ? WHERE id = ?', next.uid, c.id);
    g.alert(next.uid, 'clan', `${c.name} 클랜의 클랜장이 됐어요.`, now);
  }
}

function clanLeave(g, uid, _, now) {
  g.named(uid);
  if (!membership(g, uid)) fail('들어가 있는 클랜이 없어요.');
  leaveClan(g, uid, now);
}

const memberOf = (g, c, id) => membersOf(g, c.id).find((m) => m.uid === id) || fail('우리 클랜에 없는 나라예요.');

function clanKick(g, uid, { id }, now) {
  const c = mustLead(g, uid);
  if (id === uid) fail('클랜에서 나가기를 눌러 주세요.');
  memberOf(g, c, id);
  leaveClan(g, id, now);
  g.alert(id, 'clan', `${c.name} 클랜에서 나오게 됐어요. 24시간 뒤에 다른 클랜에 들어갈 수 있어요.`, now);
}

function clanDonate(g, uid, { amount }, now) {
  g.started(uid);
  const c = clanOf(g, uid) || fail('먼저 클랜에 들어가 주세요.');
  amount = money(amount);
  g.spend(uid, amount, '클랜 금고에 기부', now);
  g.run('UPDATE clans SET money = money + ? WHERE id = ?', amount, c.id);
}

function clanGrant(g, uid, { id, amount }, now) {
  const c = mustLead(g, uid);
  memberOf(g, c, id);
  amount = integer(amount, '지원 금액', 1, g.rules.clanGrant);
  if (c.granted_day === dayKey(now)) fail('클랜 금고 지원은 하루에 한 번만 할 수 있어요.');
  if (amount > c.money + 1e-6) fail('클랜 금고에 돈이 모자라요.');
  g.run('UPDATE clans SET money = money - ?, granted_day = ? WHERE id = ?', amount, dayKey(now), c.id);
  g.pay(id, amount, '클랜 금고 지원', now);
  if (id !== uid) g.alert(id, 'clan', `클랜 금고에서 ${amount} TD를 받았어요.`, now);
}

export function clanInfo(g, uid, now) {
  const c = clanOf(g, uid);
  const asked = g.one('SELECT c.name FROM clan_requests r JOIN clans c ON c.id = r.clan WHERE r.uid = ?', uid);
  const left = g.one('SELECT until FROM clan_left WHERE uid = ?', uid);
  const nick = (m) => ({ id: m.uid, nick: g.nick(m.uid) });
  return {
    mine: c && {
      id: c.id, name: c.name, code: c.code, leader: c.leader, money: Math.round(c.money * 100) / 100, granted: c.granted_day === dayKey(now),
      members: membersOf(g, c.id).map((m) => ({ ...nick(m), joinedAt: m.joined_at })),
      requests: c.leader === uid ? g.all('SELECT uid, at FROM clan_requests WHERE clan = ? ORDER BY at', c.id).map(nick) : [],
    },
    asked: asked && asked.name, waitUntil: left && left.until > now ? left.until : 0,
  };
}

export const ops = { clans, clanCreate, clanJoin, clanCancel, clanAnswer, clanKick, clanLeave, clanDonate, clanGrant };
