// 전쟁: 선전포고, 군대 나누기, 매일 판정, 종전 협상, 끝난 뒤 처리
import { josa } from '../../shared/josa.js';
import { cellList, fail, integer } from './game.js';
import { gridDisk } from '../../shared/hex.js';
import { borderCells, WAR_REACH } from '../../shared/market.js';
import { DAY, dayKey, dayStart, HOUR } from '../../shared/time.js';
import { battle, DECLARE_HAPPY, MAX_WARS, pickTargets, supply, WAR_DAYS } from '../../shared/war.js';
import { ruleText } from '../../shared/rules.js';
import { fitPeople, heldCells, priceOf, transfer } from './lands.js';
import { emergencyLoan, grade } from './bank.js';
import { hasTreaty, lordOf, makeVassal, sign } from './diplomacy.js';
import { sameClan } from './clans.js';
import { cancelPasses, seawayOf } from './ports.js';

const PEACE_ANSWER = 12 * HOUR;
const PEACE_PER_DAY = 3;
const FALL_VASSAL_DAYS = 14;

const openWars = (g, uid) => g.all("SELECT * FROM wars WHERE state != 'over' AND (a = ? OR b = ?) ORDER BY id", uid, uid);
const enemyOf = (w, uid) => (w.a === uid ? w.b : w.a);
const landOf = (g, uid) => g.all('SELECT cell FROM cells WHERE owner = ?', uid).map((c) => c.cell);
export const occupied = (g, w, uid) => g.all('SELECT cell FROM cells WHERE war = ? AND occupier = ?', w.id, uid).map((c) => c.cell);

// 공격할 수 있는 상대 칸: 붙은 칸과, 내 항구에서 배로 갈 수 있는 칸
function frontier(g, uid, mine, theirs, now) {
  const sea = seawayOf(g, uid, now, { war: true });
  return [...new Set([...borderCells(mine, theirs), ...[...theirs].filter(sea)])];
}

// 전쟁 중인 국경에서 2칸 이내의 칸들
export function warZone(g) {
  const zone = new Set();
  for (const w of g.all("SELECT * FROM wars WHERE state = 'on'")) {
    const [a, b] = [w.a, w.b].map((u) => new Set([...heldCells(g, u).map((c) => c.cell), ...occupied(g, w, u)]));
    for (const c of [...borderCells(a, b), ...borderCells(b, a)]) for (const x of gridDisk(c, WAR_REACH)) zone.add(x);
  }
  return zone;
}

function declare(g, uid, { to }, now) {
  const n = g.started(uid);
  const b = g.other(uid, to);
  if (now < n.protected_until) fail('새 나라 보호 기간에는 선전포고할 수 없어요.');
  if (now < b.protected_until) fail('상대 나라가 아직 보호 기간이에요.');
  if (openWars(g, uid).some((w) => enemyOf(w, uid) === b.uid)) fail('이미 이 나라와 전쟁 중이에요.');
  if (hasTreaty(g, 'ally', uid, b.uid, now)) fail('동맹에는 선전포고할 수 없어요.');
  if (sameClan(g, uid, b.uid)) fail('같은 클랜에는 선전포고할 수 없어요.');
  if (lordOf(g, uid, now)) fail('속국은 선전포고할 수 없어요.');
  const lord = lordOf(g, b.uid, now);
  if (lord && lord.lord === uid) fail('내 속국에는 선전포고할 수 없어요.');
  if (!frontier(g, uid, new Set(landOf(g, uid)), new Set(landOf(g, b.uid)), now).length) fail('내 칸과 붙은 나라나, 내 항구에서 배로 갈 수 있는 나라에만 선전포고할 수 있어요.');
  if (n.treasury < g.rules.declareMoney) fail(`국고에 ${ruleText('declareMoney', g.rules.declareMoney)} 이상 있어야 선전포고할 수 있어요.`);
  if (openWars(g, uid).length >= MAX_WARS) fail('전쟁은 한 번에 2개까지만 할 수 있어요.');
  if (openWars(g, b.uid).length >= MAX_WARS) fail('상대 나라가 이미 전쟁을 2개 하고 있어요.');
  const nap = hasTreaty(g, 'nap', uid, b.uid, now);
  if (nap) {
    g.run('DELETE FROM treaties WHERE id = ?', nap.id);
    grade(g, uid, -1, now);
  }
  const trade = hasTreaty(g, 'trade', uid, b.uid, now);
  if (trade) g.run('DELETE FROM treaties WHERE id = ?', trade.id);
  cancelPasses(g, uid, b.uid);
  const ix = JSON.parse(n.ix);
  ix.happy = Math.max(10, ix.happy - DECLARE_HAPPY);
  g.run('UPDATE nations SET ix = ? WHERE uid = ?', JSON.stringify(ix), uid);
  // 준비할 시간을 꽉 채운 하루 넘게 주고, 그다음 새벽 5시에 시작한다
  const start = dayStart(now + DAY - 1) + DAY;
  g.run("INSERT INTO wars (a, b, at, start_at, state) VALUES (?, ?, ?, ?, 'soon')", uid, b.uid, now, start);
  g.alert(b.uid, 'war', `${josa(n.nick, '이', '가')} 선전포고했어요. ${nap ? '불가침 약속을 어겼어요. ' : ''}군대를 준비해 주세요.`, now, b.capital);
  g.bump();
}

function mustJoin(g, uid, id) {
  const w = g.one("SELECT * FROM wars WHERE id = ? AND state != 'over' AND (a = ? OR b = ?)", Number(id), uid, uid);
  return w || fail('그런 전쟁이 없어요. 이미 끝났을 수 있어요.');
}

// 이 전쟁 말고 다른 곳에 나가 있는 군인 수
function busyElsewhere(g, uid, war) {
  const plans = g.one('SELECT COALESCE(SUM(attack + defend), 0) AS n FROM war_plans WHERE uid = ? AND war != ?', uid, war).n;
  return plans + g.one('SELECT COALESCE(SUM(n), 0) AS n FROM war_help WHERE uid = ?', uid).n;
}

function warPlan(g, uid, { war, attack, defend, budget, wish }) {
  const n = g.started(uid);
  const w = mustJoin(g, uid, war);
  attack = integer(attack, '공격 군대', 0, 1e9);
  defend = integer(defend, '방어 군대', 0, 1e9);
  if (typeof budget !== 'number' || !(budget >= 0 && budget <= 1e7)) fail('전쟁 예산을 0 이상으로 적어 주세요.');
  const free = n.soldiers - busyElsewhere(g, uid, w.id);
  if (attack + defend > free) fail(`지금 쓸 수 있는 군인은 ${Math.max(0, free)}명이에요.`);
  g.run('INSERT OR REPLACE INTO war_plans (war, uid, attack, defend, budget, wish) VALUES (?, ?, ?, ?, ?, ?)', w.id, uid, attack, defend, budget, JSON.stringify(cellList(wish, 10)));
}

function warHelp(g, uid, { war, side, n }, now) {
  const me = g.started(uid);
  const w = g.one("SELECT * FROM wars WHERE id = ? AND state != 'over'", Number(war)) || fail('그런 전쟁이 없어요. 이미 끝났을 수 있어요.');
  side = String(side || '');
  if ((side !== w.a && side !== w.b) || !hasTreaty(g, 'ally', uid, side, now)) fail('동맹을 맺은 나라에만 지원군을 보낼 수 있어요.');
  n = integer(n, '지원군', 0, 1e9);
  const now1 = g.one('SELECT n FROM war_help WHERE war = ? AND side = ? AND uid = ?', w.id, side, uid);
  const sent = g.one('SELECT COALESCE(SUM(n), 0) AS n FROM war_help WHERE uid = ?', uid).n - (now1 ? now1.n : 0);
  if (sent + n > Math.floor(me.soldiers / 2)) fail('내 군대의 절반까지만 지원군으로 보낼 수 있어요.');
  if (n > me.soldiers - busyElsewhere(g, uid, -1) + (now1 ? now1.n : 0)) fail('쓸 수 있는 군인이 모자라요.');
  if (n) g.run('INSERT OR REPLACE INTO war_help (war, side, uid, n) VALUES (?, ?, ?, ?)', w.id, side, uid, n);
  else g.run('DELETE FROM war_help WHERE war = ? AND side = ? AND uid = ?', w.id, side, uid);
  if (n) g.alert(side, 'war', `${josa(me.nick, '이', '가')} 지원군 ${n}명을 보냈어요.`, now);
}

// ---------- 매일 판정 ----------

// 오늘 쓸 군대와 보급. 계획을 안 세웠으면 남은 군인이 모두 방어한다
function muster(g, w, uid, T) {
  const n = g.nation(uid);
  const plan = g.one('SELECT * FROM war_plans WHERE war = ? AND uid = ?', w.id, uid);
  const free = Math.max(0, n.soldiers - busyElsewhere(g, uid, w.id));
  let { attack, defend, budget } = plan || { attack: 0, defend: free, budget: free * g.rules.supplyCost };
  if (attack + defend > free) { // 군인이 줄었으면 같은 비율로 줄인다
    const k = free / (attack + defend);
    attack = Math.floor(attack * k);
    defend = Math.floor(defend * k);
  }
  if (attack + defend === 0) budget = 0;
  budget = Math.min(budget, n.treasury);
  g.pay(uid, -budget, '전쟁 예산', T);
  const help = g.all('SELECT * FROM war_help WHERE war = ? AND side = ?', w.id, uid).map((h) => {
    const cost = Math.min(g.nation(h.uid).treasury, h.n * g.rules.supplyCost);
    g.pay(h.uid, -cost, '지원군 보급비', T);
    return { from: h.uid, n: h.n, supply: Math.min(1, supply(cost, h.n, g.rules)) };
  });
  return { uid, attack, defend, supply: supply(budget, attack + defend, g.rules), bonus: n.defense, guard: g.effects(uid, T).defense, help, wish: plan ? JSON.parse(plan.wish) : [], planned: !!plan };
}

function die(g, uid, lost) {
  if (lost > 0) g.run('UPDATE nations SET soldiers = MAX(0, soldiers - ?), pop = MAX(0, pop - ?) WHERE uid = ?', lost, lost, uid);
}

// at가 df를 공격한 결과를 반영한다. 수도를 점령하면 true
function strike(g, w, at, df, r, day, T) {
  let taken = [];
  if (r.cells) {
    const loser = g.nation(df.uid);
    const mine = new Set(heldCells(g, at.uid).map((c) => c.cell));
    const held = new Set(occupied(g, w, at.uid));
    const lost = new Set(occupied(g, w, df.uid)); // 빼앗겼던 내 칸은 되찾을 수 있다
    const theirs = heldCells(g, df.uid);
    taken = pickTargets({
      mine, held, enemy: new Set([...theirs.map((c) => c.cell), ...lost]), capital: loser.capital, forts: new Set(theirs.filter((c) => c.forts).map((c) => c.cell)),
      wish: at.wish, ratio: r.ratio, count: r.cells, value: (c) => priceOf(g, c) + (lost.has(c) ? 1e9 : 0), sea: seawayOf(g, at.uid, T, { war: true }),
    });
    for (const c of taken) {
      if (lost.has(c)) g.run('UPDATE cells SET occupier = NULL, war = 0 WHERE cell = ?', c);
      else g.run('UPDATE cells SET occupier = ?, war = ?, forts = 0, sale = NULL WHERE cell = ?', at.uid, w.id, c);
    }
  }
  const info = { attack: at.attack, defend: df.defend, help: df.help.reduce((s, h) => s + h.n, 0), attackPower: Math.round(r.attackPower), defendPower: Math.round(r.defendPower), attackLost: r.attackLost, defendLost: r.defendLost, taken };
  g.run('INSERT INTO battles (war, day, attacker, defender, win, info) VALUES (?, ?, ?, ?, ?, ?)', w.id, day, at.uid, df.uid, r.win ? 1 : 0, JSON.stringify(info));
  const nick = (u) => g.nick(u);
  if (r.win) {
    g.alert(at.uid, 'war', `${nick(df.uid)} 공격에 이겨서 땅 ${taken.length}칸을 점령했어요.`, T, taken[0]);
    g.alert(df.uid, 'war', `${nick(at.uid)}의 공격에 져서 땅 ${taken.length}칸을 점령당했어요.`, T, taken[0]);
  } else {
    g.alert(at.uid, 'war', `${nick(df.uid)} 공격이 막혔어요.`, T);
    g.alert(df.uid, 'war', `${nick(at.uid)}의 공격을 막아 냈어요.`, T);
  }
  return taken.includes(g.nation(df.uid).capital);
}

function fight(g, w, T, day) {
  const sides = [w.a, w.b].map((u) => muster(g, w, u, T));
  const rounds = [[sides[0], sides[1]], [sides[1], sides[0]]].filter(([at]) => at.attack > 0).map(([at, df]) => [at, df, battle({
    attack: at.attack, attackSupply: at.supply, attackBonus: at.bonus, defend: df.defend, defendSupply: df.supply, defendBonus: df.bonus + df.guard, help: df.help,
  })]);
  // 두 싸움은 같은 때 일어나므로 군인 수는 한꺼번에 줄인다
  for (const [at, df, r] of rounds) {
    die(g, at.uid, r.attackLost);
    die(g, df.uid, r.defendLost);
    if (at.planned) g.run('UPDATE war_plans SET attack = MAX(0, ? - ?) WHERE war = ? AND uid = ?', at.attack, r.attackLost, w.id, at.uid);
    if (df.planned) g.run('UPDATE war_plans SET defend = MAX(0, ? - ?) WHERE war = ? AND uid = ?', df.defend, r.defendLost, w.id, df.uid);
    for (const h of r.helpLost) {
      die(g, h.from, h.lost);
      g.run('UPDATE war_help SET n = MAX(0, n - ?) WHERE war = ? AND side = ? AND uid = ?', h.lost, w.id, df.uid, h.from);
    }
  }
  g.run('UPDATE wars SET rounds = rounds + 1 WHERE id = ?', w.id);
  for (const [at, df, r] of rounds) if (strike(g, w, at, df, r, day, T)) return endWar(g, w, 'capital', at.uid, T);
  if (w.rounds + 1 >= WAR_DAYS) endWar(g, w, 'time', null, T);
  return g.bump();
}

export function settleWars(g, T, day) {
  for (const { id } of g.all("SELECT id FROM wars WHERE state = 'on' ORDER BY id")) {
    const w = g.one("SELECT * FROM wars WHERE id = ? AND state = 'on'", id); // 앞의 전쟁에서 이미 끝났을 수 있다
    if (w) fight(g, w, T, day);
  }
  for (const w of g.all("SELECT * FROM wars WHERE state = 'soon' AND start_at <= ?", T)) {
    g.run("UPDATE wars SET state = 'on' WHERE id = ?", w.id);
    for (const u of [w.a, w.b]) g.alert(u, 'war', `${josa(g.nick(enemyOf(w, u)), '과', '와')}의 전쟁이 시작됐어요. 내일 새벽 5시에 첫 판정을 해요.`, T);
  }
}

// ---------- 끝내기 ----------

// 밀리고 있는 쪽: 점령한 칸이 적은 쪽, 같으면 이긴 싸움이 적은 쪽. 비겼으면 null
function weaker(g, w) {
  const score = (u) => [occupied(g, w, u).length, g.one('SELECT COALESCE(SUM(win), 0) AS n FROM battles WHERE war = ? AND attacker = ?', w.id, u).n
    + g.one('SELECT COUNT(*) AS n FROM battles WHERE war = ? AND defender = ? AND win = 0', w.id, u).n];
  const [a, b] = [score(w.a), score(w.b)];
  const diff = a[0] - b[0] || a[1] - b[1];
  return diff ? (diff < 0 ? w.a : w.b) : null;
}

// how: 'capital' 수도 함락(winner가 이김), 'time' 7번 판정 끝, 'peace' 합의(keep에 넘길 칸 [칸, 새 주인]), 'gone' 상대가 사라짐, 'void' 관리자가 무효로 함
export function endWar(g, w, how, winner, now, keep = []) {
  const loser = how === 'capital' ? enemyOf(w, winner) : weaker(g, w);
  const best = how === 'capital' ? winner : loser && enemyOf(w, loser);
  let moves = keep;
  if (how === 'capital') moves = occupied(g, w, winner).map((c) => [c, winner]);
  if (how === 'time') moves = [w.a, w.b].flatMap((u) => occupied(g, w, u).map((c) => [c, u]));
  const oldCapital = how === 'capital' ? g.nation(loser).capital : null;
  for (const [c, to] of moves) transfer(g, c, to, { takenAt: now });
  g.run('UPDATE cells SET occupier = NULL, war = 0 WHERE war = ?', w.id); // 나머지는 원래 주인에게 돌아간다
  g.run("UPDATE wars SET state = 'over', ended_at = ?, note = ? WHERE id = ?", now, how, w.id);
  for (const t of ['war_plans', 'war_help', 'peace']) g.run(`DELETE FROM ${t} WHERE war = ?`, w.id);
  g.bump();
  if (how === 'gone' || how === 'void') return;

  if (how === 'capital') capitalFell(g, winner, loser, oldCapital, now);
  for (const u of [w.a, w.b]) {
    fitPeople(g, u);
    const text = { capital: u === winner ? '상대 수도를 함락해서 이겼어요.' : '수도가 함락돼서 졌어요.', time: '7번의 판정이 모두 끝났어요. 점령한 땅은 점령한 나라가 가져요.', peace: '종전 협상에 합의했어요.' }[how];
    g.alert(u, 'war', `${josa(g.nick(enemyOf(w, u)), '과', '와')}의 전쟁이 끝났어요. ${text}`, now);
  }
  // 이긴 나라와 동맹인, 진 나라의 속국은 독립한다 (이긴 나라가 종주국과 같은 클랜이면 빼고)
  if (best && !sameClan(g, best, loser)) {
    for (const v of g.all('SELECT uid FROM vassals WHERE lord = ?', loser)) {
      if (!hasTreaty(g, 'ally', v.uid, best, now)) continue;
      g.run('DELETE FROM vassals WHERE uid = ?', v.uid);
      g.alert(v.uid, 'vassal', `동맹인 ${josa(g.nick(best), '이', '가')} 종주국을 이겨서 독립했어요.`, now);
    }
  }
}

function capitalFell(g, winner, loser, oldCapital, now) {
  const n = g.nation(loser);
  const money = n.treasury * 0.3;
  g.pay(loser, -money, '수도 함락 배상금', now);
  g.pay(winner, money, '수도 함락 배상금', now);
  const left = g.all('SELECT cell, occupier FROM cells WHERE owner = ? AND cell != ?', loser, oldCapital).map((c) => [c.cell, priceOf(g, c.cell) - (c.occupier ? 1e9 : 0)]).sort((a, b) => b[1] - a[1]);
  if (left.length) {
    g.run('UPDATE nations SET capital = ? WHERE uid = ?', left[0][0], loser);
    g.run('UPDATE cells SET sale = NULL WHERE cell = ?', left[0][0]);
    makeVassal(g, loser, winner, FALL_VASSAL_DAYS, now);
    g.run('DELETE FROM vassals WHERE uid = ? AND lord = ?', winner, loser); // 이긴 속국은 더는 속국이 아니다
    return;
  }
  // 칸을 모두 잃었다. 빈 칸을 골라 다시 시작한다
  for (const w of openWars(g, loser)) endWar(g, w, 'gone', null, now);
  g.run('DELETE FROM war_help WHERE uid = ?', loser);
  g.run('DELETE FROM vassals WHERE uid = ?', loser);
  g.run('UPDATE nations SET capital = NULL, restart = 1, pop = 0, soldiers = 0 WHERE uid = ?', loser);
  g.alert(loser, 'war', '땅을 모두 잃었어요. 지도에서 빈 칸을 골라 다시 시작해 주세요.', now);
}

// ---------- 종전 협상 ----------

// terms는 제안하는 쪽에서 본 조건: take 받을 칸, give 줄 칸, money 받을 돈(음수면 줄 돈), vassal 'me'|'you'|null, nap 불가침 일수
function checkTerms(g, w, uid, t) {
  if (!t || typeof t !== 'object') fail('종전 조건이 올바르지 않아요.');
  const foe = enemyOf(w, uid);
  const take = cellList(t.take, 500);
  const give = cellList(t.give, 500);
  const held = new Set(occupied(g, w, uid));
  if (take.some((c) => !held.has(c))) fail('지금 내가 점령하고 있는 칸만 달라고 할 수 있어요.');
  const theirs = new Set(occupied(g, w, foe));
  const mine = new Set(landOf(g, uid));
  if (give.some((c) => !mine.has(c) || c === g.nation(uid).capital)) fail('넘길 칸은 수도를 뺀 내 땅에서 골라 주세요.');
  if (give.some((c) => { const r = g.one('SELECT pledged, occupier FROM cells WHERE cell = ?', c); return r.pledged || (r.occupier && !theirs.has(c)); })) fail('담보로 잡혔거나 다른 전쟁에서 점령당한 칸은 넘길 수 없어요.');
  const money = Math.round(Number(t.money) * 100) / 100;
  if (typeof t.money !== 'number' || !Number.isFinite(money)) fail('배상금을 숫자로 적어 주세요.');
  if (money > g.nation(foe).treasury * 0.5) fail('배상금은 상대 국고의 50%까지만 달라고 할 수 있어요.');
  if (-money > g.nation(uid).treasury) fail('내 국고보다 많은 돈을 주겠다고 할 수 없어요.');
  const vassal = t.vassal === 'me' || t.vassal === 'you' ? t.vassal : null;
  const vassalDays = vassal ? integer(t.vassalDays, '속국 기간', 7, 30) : 0;
  if (vassal && weaker(g, w) !== (vassal === 'me' ? uid : foe)) fail('속국은 전투에서 진 쪽만 될 수 있어요.');
  return { take, give, money, vassal, vassalDays, nap: integer(t.nap, '불가침 기간', 0, 30) };
}

function peaceOffer(g, uid, { war, terms }, now) {
  g.started(uid);
  const w = mustJoin(g, uid, war);
  if (w.state !== 'on') fail('전쟁이 시작된 뒤에 협상할 수 있어요.');
  const day = dayKey(now);
  if (g.one('SELECT COUNT(*) AS n FROM peace WHERE uid = ? AND day = ?', uid, day).n >= PEACE_PER_DAY) fail('종전안은 하루에 3번까지 보낼 수 있어요.');
  const t = checkTerms(g, w, uid, terms);
  // 새로 보내면 앞서 오간 제안은 끝난 것으로 친다
  g.run("UPDATE peace SET state = 'old' WHERE war = ? AND state = 'offer'", w.id);
  g.run("INSERT INTO peace (war, uid, at, day, terms, state) VALUES (?, ?, ?, ?, ?, 'offer')", w.id, uid, now, day, JSON.stringify(t));
  g.alert(enemyOf(w, uid), 'war', `${josa(g.nick(uid), '이', '가')} 종전안을 보냈어요. 12시간 안에 답이 없으면 거절로 쳐요.`, now);
}

function peaceAnswer(g, uid, { id, accept }, now) {
  g.started(uid);
  const o = g.one("SELECT * FROM peace WHERE id = ? AND state = 'offer' AND at > ?", Number(id), now - PEACE_ANSWER);
  const w = o && o.uid !== uid && g.one("SELECT * FROM wars WHERE id = ? AND state = 'on' AND (a = ? OR b = ?)", o.war, uid, uid);
  if (!w) fail('그런 종전 제안이 없어요. 시간이 지났을 수 있어요.');
  if (accept !== true) {
    g.run("UPDATE peace SET state = 'no' WHERE id = ?", o.id);
    g.alert(o.uid, 'war', `${josa(g.nick(uid), '이', '가')} 종전안을 거절했어요.`, now);
    return;
  }
  const t = JSON.parse(o.terms);
  const held = new Set(occupied(g, w, o.uid));
  const mine = new Set(landOf(g, o.uid));
  const capital = g.nation(o.uid).capital;
  const stuck = (c) => c === capital || g.one('SELECT pledged FROM cells WHERE cell = ?', c).pledged; // 제안한 뒤에 수도가 됐거나 담보로 잡힌 칸
  if (t.take.some((c) => !held.has(c)) || t.give.some((c) => !mine.has(c) || stuck(c))) fail('그 사이에 땅 주인이 바뀌어서 이 조건으로는 끝낼 수 없어요. 새로 제안해 주세요.');
  endWar(g, w, 'peace', null, now, [...t.take.map((c) => [c, o.uid]), ...t.give.map((c) => [c, uid])]);
  if (t.money) {
    const [from, to] = t.money > 0 ? [uid, o.uid] : [o.uid, uid];
    const sum = Math.abs(t.money);
    const short = Math.round((sum - g.nation(from).treasury) * 100) / 100;
    if (short > 0) emergencyLoan(g, from, short, now);
    g.pay(from, -sum, '종전 배상금', now);
    g.pay(to, sum, '종전 배상금', now);
  }
  if (t.vassal) {
    const [v, lord] = t.vassal === 'me' ? [o.uid, uid] : [uid, o.uid];
    makeVassal(g, v, lord, t.vassalDays, now);
    g.run('DELETE FROM vassals WHERE uid = ? AND lord = ?', lord, v);
  }
  if (t.nap) sign(g, 'nap', w.a, w.b, t.nap, now);
}

// ---------- 화면에 보여 줄 정보 ----------

export function warsOf(g, uid, now) {
  return openWars(g, uid).map((w) => {
    const foe = enemyOf(w, uid);
    const plan = g.one('SELECT attack, defend, budget, wish FROM war_plans WHERE war = ? AND uid = ?', w.id, uid);
    const mine = new Set([...heldCells(g, uid).map((c) => c.cell), ...occupied(g, w, uid)]);
    const targets = new Set([...heldCells(g, foe).map((c) => c.cell), ...occupied(g, w, foe)]);
    const lose = weaker(g, w);
    return {
      id: w.id, state: w.state, startAt: w.start_at, rounds: w.rounds, attacker: w.a === uid, with: { id: foe, nick: g.nick(foe) },
      plan: plan && { ...plan, wish: JSON.parse(plan.wish) }, free: Math.max(0, g.nation(uid).soldiers - busyElsewhere(g, uid, w.id)),
      border: frontier(g, uid, mine, targets, now), held: occupied(g, w, uid), lost: occupied(g, w, foe), losing: lose === null ? null : lose === uid ? 'me' : 'you',
      help: g.all('SELECT uid, n FROM war_help WHERE war = ? AND side = ?', w.id, uid).map((h) => ({ nick: g.nick(h.uid), n: h.n })),
      battles: g.all('SELECT * FROM battles WHERE war = ? ORDER BY id DESC LIMIT 14', w.id).map((b) => ({ day: b.day, mine: b.attacker === uid, win: !!b.win, ...JSON.parse(b.info) })),
      offers: g.all("SELECT * FROM peace WHERE war = ? AND state = 'offer' AND at > ? ORDER BY id DESC", w.id, now - PEACE_ANSWER).map((o) => ({ id: o.id, mine: o.uid === uid, at: o.at, until: o.at + PEACE_ANSWER, terms: JSON.parse(o.terms) })),
      offersLeft: PEACE_PER_DAY - g.one('SELECT COUNT(*) AS n FROM peace WHERE uid = ? AND day = ?', uid, dayKey(now)).n,
    };
  });
}

// 동맹이 하고 있는 전쟁. 여기에 지원군을 보낼 수 있다
export function allyWars(g, uid, now) {
  const allies = g.all("SELECT a, b FROM treaties WHERE kind = 'ally' AND state = 'on' AND (a = ? OR b = ?) AND (ends_at IS NULL OR ends_at > ?)", uid, uid, now).map((t) => (t.a === uid ? t.b : t.a));
  return allies.flatMap((ally) => openWars(g, ally).filter((w) => enemyOf(w, ally) !== uid).map((w) => {
    const h = g.one('SELECT n FROM war_help WHERE war = ? AND side = ? AND uid = ?', w.id, ally, uid);
    return { war: w.id, side: { id: ally, nick: g.nick(ally) }, against: g.nick(enemyOf(w, ally)), sent: h ? h.n : 0, state: w.state };
  }));
}

export const ops = { declare, warPlan, warHelp, peaceOffer, peaceAnswer };
