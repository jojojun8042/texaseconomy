// 관리자 화면 2차: 여러 나라가 함께 하는 일(조약, 전쟁, 속국, 항구, 클랜, 대출, 주식 주문) 보기와 고치기.
// 아무도 손해 보지 않는 일만 바로 할 수 있다. 나머지는 이용약관 제15조가 적용되는 때(dealsFrom)까지 잠겨 있다.
import { josa, toward } from '../../shared/josa.js';
import { loanOwed } from '../../shared/market.js';
import { nextClose, stockOf } from '../../shared/stocks.js';
import { DAY, dayStart } from '../../shared/time.js';
import { date, log, reasonOf, r2, show } from './admin.js';
import { closeLoan, repaid } from './bank.js';
import { checkClanName, leaveClan, membersOf } from './clans.js';
import { KINDS } from './diplomacy.js';
import { fail, integer } from './game.js';
import { endWar, occupied } from './wars.js';

const CAUSES = { error: '오류 바로잡기', rule: '약관 위반' };
const td = (v) => `${show(r2(v))} TD`;
const rateText = (rate) => `${show(rate * 100)}%`;
const same = (now, from) => { if (now !== from) fail('그 사이에 값이 바뀌었어요. 새로 불러온 값을 보고 다시 해 주세요.', 409); };

// ---------- 보기 ----------

// 관리자도 게임을 하므로, 다른 나라의 군대 계획과 종전 조건, 클랜 초대 코드는 보내지 않는다
function adminDeals(g, uid, _, now) {
  const who = (id) => ({ id, nick: g.nick(id) });
  const on = (table) => g.all(`SELECT * FROM ${table} WHERE state = 'on' AND (ends_at IS NULL OR ends_at > ?) ORDER BY id DESC`, now);
  return {
    now, me: uid, dealsFrom: date(g.dealsFrom),
    treaties: on('treaties').map((t) => ({ id: t.id, name: KINDS[t.kind], a: who(t.a), b: who(t.b), at: t.at, endsAt: t.ends_at })),
    wars: g.all("SELECT * FROM wars WHERE state != 'over' ORDER BY id DESC").map((w) => ({
      id: w.id, a: who(w.a), b: who(w.b), on: w.state === 'on', startAt: w.start_at, rounds: w.rounds, heldA: occupied(g, w, w.a).length, heldB: occupied(g, w, w.b).length,
      help: g.all('SELECT side, uid, n FROM war_help WHERE war = ?', w.id).map((h) => ({ side: who(h.side), from: who(h.uid), n: h.n })),
      battles: g.all('SELECT day, attacker, win, info FROM battles WHERE war = ? ORDER BY id DESC', w.id).map((b) => ({ day: b.day, attacker: who(b.attacker), win: !!b.win, taken: JSON.parse(b.info).taken.length })),
    })),
    vassals: g.all('SELECT * FROM vassals WHERE until > ? ORDER BY until', now).map((v) => ({ id: v.uid, a: who(v.uid), b: who(v.lord), until: v.until })),
    ports: on('port_passes').map((p) => ({ id: p.id, a: who(p.uid), b: who(p.owner), fee: p.fee, endsAt: p.ends_at })),
    clans: g.all('SELECT * FROM clans ORDER BY id DESC').map((c) => ({ id: c.id, name: c.name, hue: c.hue, leader: c.leader, money: r2(c.money), given: r2(c.given), members: membersOf(g, c.id).map((m) => who(m.uid)) })),
    loans: g.all("SELECT * FROM loans WHERE state = 'on' ORDER BY due_at, id").map((l) => ({ id: l.id, a: who(l.uid), b: l.lender ? who(l.lender) : null, amount: l.amount, rate: l.rate, owed: r2(loanOwed(l)), dueAt: l.due_at, late: l.late, cells: JSON.parse(l.cells).length, short: short(g, l) })),
    orders: g.all("SELECT * FROM stock_orders WHERE state = 'wait' ORDER BY no DESC").map((o) => ({ no: o.no, nation: who(o.uid), stock: stockOf(o.id).name, side: o.side, qty: o.qty, at: o.at, hold: r2(o.hold), open: now < nextClose(o.at) })),
  };
}

// 갚는 날이 와도 다 갚지 못할 만큼 돈이 모자란지
const short = (g, l) => { const n = g.nation(l.uid); return n.treasury + n.deposit < loanOwed(l); };

// ---------- 고치기 ----------

const find = (g, query, id, message) => g.one(query, id ?? null) || fail(message, 404);
const two = (find) => ({ find, parties: (x) => [x.a, x.b] });
const treaty = two((g, id) => find(g, "SELECT * FROM treaties WHERE id = ? AND state = 'on'", id, '없는 조약이에요. 이미 끝났을 수 있어요.'));
const war = {
  find: (g, id) => find(g, "SELECT * FROM wars WHERE id = ? AND state != 'over'", id, '없는 전쟁이에요. 이미 끝났을 수 있어요.'),
  parties: (w, g) => [w.a, w.b, ...g.all('SELECT DISTINCT uid FROM war_help WHERE war = ?', w.id).map((h) => h.uid)],
};
const vassal = { find: (g, id) => find(g, 'SELECT * FROM vassals WHERE uid = ?', id, '속국이 아니에요. 이미 풀렸을 수 있어요.'), parties: (v) => [v.uid, v.lord] };
const port = { find: (g, id) => find(g, "SELECT * FROM port_passes WHERE id = ? AND state = 'on'", id, '없는 약속이에요. 이미 끝났을 수 있어요.'), parties: (p) => [p.uid, p.owner] };
const clan = {
  find: (g, id) => find(g, 'SELECT * FROM clans WHERE id = ?', id, '없는 클랜이에요.'), title: (c) => c.name, hide: (c) => [c.name],
  parties: (c, g) => [c.leader, ...membersOf(g, c.id).map((m) => m.uid)],
};
const loan = { find: (g, id) => find(g, "SELECT * FROM loans WHERE id = ? AND state = 'on'", id, '없는 대출이에요. 이미 갚았을 수 있어요.'), parties: (l) => [l.uid, ...(l.lender ? [l.lender] : [])] };
const order = { find: (g, no) => find(g, "SELECT * FROM stock_orders WHERE no = ? AND state = 'wait'", no, '없는 주문이에요. 이미 체결됐을 수 있어요.'), parties: (o) => [o.uid] };
const between = (l) => !!l.lender;
const bankOnly = (l) => { if (l.lender) fail('은행 대출에만 할 수 있어요.'); };
const member = (g, c, id) => membersOf(g, c.id).some((m) => m.uid === id) || fail('이 클랜의 클랜원이 아니에요.');

// 일 하나: 무엇을 찾는지, hurts 누군가 손해 볼 수 있어서 잠글 일인지, ask 되돌릴 수 없어서 이름을 적어야 하는지,
// run 하고 나서 [기록에 남길 말, 나라마다 알릴 말, 누구인지 알 수 있는 말]을 돌려준다
const DEALS = {
  treatyEnd: { ...treaty, hurts: true, ask: true, run(g, t) {
    g.run('DELETE FROM treaties WHERE id = ?', t.id);
    return [`${KINDS[t.kind]} 끝내기`, (u) => `${josa(g.nick(u === t.a ? t.b : t.a), '과', '와')}의 ${josa(KINDS[t.kind], '을', '를')} 끝냈어요.`];
  } },
  warVoid: { ...war, hurts: true, ask: true, run(g, w, _, now) {
    endWar(g, w, 'void', null, now);
    return ['전쟁을 무효로 끝내기', () => `${josa(g.nick(w.a), '과', '와')} ${g.nick(w.b)}의 전쟁을 무효로 끝냈어요. 점령한 땅은 원래 주인에게 돌아갔고 배상금은 없어요.`];
  } },
  vassalFree: { ...vassal, hurts: true, ask: true, run(g, v) {
    g.run('DELETE FROM vassals WHERE uid = ?', v.uid);
    return ['속국 풀기', () => `${josa(g.nick(v.uid), '을', '를')} ${g.nick(v.lord)}의 속국에서 풀었어요.`];
  } },
  portEnd: { ...port, hurts: true, ask: true, run(g, p) {
    g.run('DELETE FROM port_passes WHERE id = ?', p.id);
    return ['항구 빌리기 끝내기', () => `${josa(g.nick(p.uid), '이', '가')} ${g.nick(p.owner)}의 항구를 빌린 기간을 끝냈어요. 건너가서 산 땅은 그대로예요.`];
  } },

  clanName: { ...clan, run(g, c, { name }) {
    const next = checkClanName(g, name);
    g.run('UPDATE clans SET name = ? WHERE id = ?', next, c.id);
    return ['클랜 이름 바꾸기', () => `클랜 이름을 ${c.name}에서 ${toward(next)} 바꿨어요.`, ` ${c.name} → ${next}`, [next]];
  } },
  // 준 만큼은 잘못 준 것으로 보고 언제든 되돌릴 수 있다
  clanMoney: { ...clan, hurts: (c, { money }) => c.given + money - r2(c.money) < -1e-6,
    check: ({ money, from }, c) => { same(r2(c.money), from); if (typeof money !== 'number' || !(money >= 0 && money <= 1e9) || r2(money) !== money) fail('금고의 돈은 0~1,000,000,000 TD 사이에서 소수점 아래 2자리까지 적어 주세요.'); },
    locked: (c) => (c.given > 0 ? ` 지금은 전에 준 ${td(c.given)}까지만 되돌릴 수 있어요.` : ''),
    run(g, c, { money, from }) {
      if (money === from) fail('바꿀 값이 없어요.');
      g.run('UPDATE clans SET money = ?, given = MAX(0, given + ?) WHERE id = ?', money, money - from, c.id);
      return [`클랜 금고 ${td(from)} → ${td(money)}`, () => `클랜 금고를 ${td(from)}에서 ${td(money)}로 바꿨어요.`];
    } },
  clanLeader: { ...clan, hurts: true, ask: true, run(g, c, { member: id }) {
    member(g, c, id);
    if (id === c.leader) fail('이미 클랜장이에요.');
    g.run('UPDATE clans SET leader = ? WHERE id = ?', id, c.id);
    return ['클랜장 바꾸기', () => `클랜장을 ${g.nick(c.leader)}에서 ${toward(g.nick(id))} 바꿨어요.`];
  } },
  clanKick: { ...clan, hurts: true, ask: true, run(g, c, { member: id }, now) {
    member(g, c, id);
    if (membersOf(g, c.id).length === 1) fail('한 명뿐인 클랜은 해산해 주세요.');
    leaveClan(g, id, now);
    return ['클랜원 내보내기', () => `${josa(g.nick(id), '을', '를')} ${c.name} 클랜에서 내보냈어요. 24시간 뒤에 다른 클랜에 들어갈 수 있어요.`];
  } },
  clanEnd: { ...clan, hurts: true, ask: true, run(g, c, _, now) {
    const list = membersOf(g, c.id);
    const share = Math.floor((c.money / list.length) * 100 + 1e-6) / 100;
    for (const m of list) g.pay(m.uid, share, '클랜 해산, 금고 나누기', now);
    for (const t of ['clan_members', 'clan_requests']) g.run(`DELETE FROM ${t} WHERE clan = ?`, c.id);
    g.run('DELETE FROM clans WHERE id = ?', c.id);
    return ['클랜 해산하기', () => `${c.name} 클랜을 해산했어요. 금고에 있던 돈은 ${td(share)}씩 똑같이 나눴어요.`];
  } },

  loanForgive: { ...loan, hurts: between, ask: true, run(g, l, _, now) {
    if (l.lender) closeLoan(g, l); else repaid(g, l, now);
    return l.lender ? [`나라끼리 대출 ${td(l.amount)} 없애기`, (u) => `${u === l.uid ? `${g.nick(l.lender)}에서 빌린` : `${g.nick(l.uid)}에 빌려준`} ${td(l.amount)} 대출을 없앴어요. 담보로 잡힌 땅도 풀렸어요.`]
      : [`은행 대출 ${td(l.amount)} 없애기`, () => `은행 대출 ${josa(td(l.amount), '을', '를')} 없애 줬어요.`];
  } },
  // 갚을 돈은 약속한 기간(days)으로 정해지므로 늦춰도 늘지 않는다. 다만 갚을 수 있는 나라는 빌릴 한도만 묶이니 하지 않는다
  loanDelay: { ...loan, hurts: between, run(g, l, { days, from }, now) {
    same(l.due_at, from);
    days = integer(days, '늦출 날', 1, 30);
    if (!l.lender && !short(g, l)) fail('지금 갚을 돈이 있는 나라예요. 늦추면 새로 빌릴 한도만 줄어요.');
    g.run('UPDATE loans SET due_at = ?, late = 0 WHERE id = ?', Math.max(l.due_at, dayStart(now)) + days * DAY, l.id);
    return [`대출 갚는 날 ${days}일 늦추기`, () => `${l.lender ? `${josa(g.nick(l.uid), '이', '가')} ${g.nick(l.lender)}에서 빌린` : '은행 대출'} ${td(l.amount)}의 갚는 날을 ${days}일 늦춰 줬어요.`];
  } },
  loanRate: { ...loan, run(g, l, { rate, from }) {
    bankOnly(l);
    same(l.rate, from);
    if (typeof rate !== 'number' || !(rate >= 0) || !(rate / 100 < l.rate - 1e-9)) fail(`하루 이자는 0%보다 크거나 같고 지금(${rateText(l.rate)})보다 낮게 적어 주세요.`);
    g.run('UPDATE loans SET rate = ? WHERE id = ?', rate / 100, l.id);
    return [`은행 대출 이자 ${rateText(l.rate)} → ${rateText(rate / 100)}`, () => `은행 대출 ${td(l.amount)}의 하루 이자를 ${rateText(l.rate)}에서 ${rateText(rate / 100)}로 낮춰 줬어요.`];
  } },
  loanPay: { ...loan, ask: true, run(g, l, _, now) {
    if (!l.lender) fail('나라끼리 대출에만 할 수 있어요.');
    const owed = loanOwed(l);
    g.pay(l.lender, owed, `운영자가 ${g.nick(l.uid)}의 빚을 대신 갚음`, now);
    repaid(g, l, now);
    return [`나라끼리 대출 ${td(owed)} 대신 갚기`, (u) => `${u === l.uid ? `${g.nick(l.lender)}에 갚을` : `${josa(g.nick(l.uid), '이', '가')} 갚을`} ${josa(td(owed), '을', '를')} 대신 갚아 줬어요. 담보로 잡힌 땅은 풀렸어요.`];
  } },

  // 종가를 먼저 알고 손해 보는 주문만 없애는 일이 없게, 체결될 종가가 정해지기 전에만 된다
  orderCancel: { ...order, hurts: true, ask: true, run(g, o, _, now) {
    if (now >= nextClose(o.at)) fail('이미 체결될 종가가 정해진 주문이라 취소할 수 없어요.');
    const { name } = stockOf(o.id);
    g.pay(o.uid, o.hold, `${name} 주문 취소`, now);
    g.run("UPDATE stock_orders SET state = 'fail', done_at = ?, note = '운영자가 취소했어요.' WHERE no = ?", now, o.no);
    return [`${name} 주문 취소`, () => `${name} ${show(o.qty)}주 ${o.side === 'buy' ? '사기' : '팔기'} 주문을 취소했어요.${o.hold ? ` 맡긴 ${josa(td(o.hold), '은', '는')} 돌려줬어요.` : ''}`];
  } },
};

function adminDeal(g, uid, { what, id, reason, confirm, cause, ...rest }, now) {
  const deal = Object.hasOwn(DEALS, String(what)) ? DEALS[what] : fail('할 수 없는 일이에요.');
  const x = deal.find(g, id);
  const parties = [...new Set(deal.parties(x, g))];
  reason = reasonOf(reason);
  deal.check?.(rest, x);
  const hurts = typeof deal.hurts === 'function' ? deal.hurts(x, rest) : !!deal.hurts;
  if (hurts) {
    if (now < g.dealsFrom) fail(`누군가 손해 볼 수 있는 일이라 이용약관 제15조가 적용되는 날부터 할 수 있어요.${deal.locked?.(x) || ''}`);
    reason = `${CAUSES[Object.hasOwn(CAUSES, String(cause)) ? cause : fail('오류를 바로잡는 일인지, 약관을 어긴 일인지 골라 주세요.')]}, ${reason}`;
  }
  const title = deal.title?.(x) ?? g.nick(parties[0]);
  if (deal.ask && confirm !== title) fail(`이름을 그대로 적어 주세요: ${title}`);

  const hide = [...parties.map((u) => g.nick(u)), ...(deal.hide?.(x) || [])];
  const [detail, said, extra = '', more = []] = deal.run(g, x, rest, now);
  for (const u of parties) if (g.nation(u)) g.alert(u, 'admin', `운영자가 ${said(u)} 이유: ${reason}`, now);
  log(g, uid, what, g.nation(parties[0]), detail + (parties.includes(uid) ? ' (관리자 나라가 낀 일)' : ''), extra, reason, now, { others: parties.slice(1), hide: [...hide, ...more], from: g.othersFrom });
  g.bump();
  return adminDeals(g, uid, {}, now);
}

export const ops = { adminDeals, adminDeal };
