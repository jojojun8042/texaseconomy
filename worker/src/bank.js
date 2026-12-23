// 중앙은행 예금과 대출, 나라끼리 대출
import { josa } from '../../shared/josa.js';
import { cellList, fail, integer, money } from './game.js';
import { bankLimit, bankRate, credit, loanOwed, SEIZE_AFTER } from '../../shared/market.js';
import { DAY, dayStart, HOUR } from '../../shared/time.js';
import { fitPeople, freeCell, heldCells, priceOf, transfer } from './lands.js';
import { weekGdp } from './ranking.js';

const ANSWER = 48 * HOUR;
const REPARATION_DAYS = 14;

// 등급을 바꾸고 언제 바꿨는지 적는다
export function grade(g, uid, step, now) {
  const was = g.nation(uid).credit;
  const next = credit(was, step);
  g.run('UPDATE nations SET credit = ?, credit_at = ?, good_loans = 0 WHERE uid = ?', next, now, uid);
  if (next !== was) g.alert(uid, 'credit', `신용등급이 ${was}에서 ${next}로 ${step > 0 ? '올랐어요' : '떨어졌어요'}.`, now);
}

function deposit(g, uid, { amount }, now) {
  g.started(uid);
  amount = money(amount);
  g.spend(uid, amount, '예금하기', now);
  g.run('UPDATE nations SET deposit = deposit + ? WHERE uid = ?', amount, uid);
}

function withdraw(g, uid, { amount }, now) {
  const n = g.started(uid);
  amount = money(amount);
  if (amount > n.deposit + 0.005) fail('예금한 돈보다 많이 찾을 수 없어요.');
  g.run('UPDATE nations SET deposit = MAX(0, deposit - ?) WHERE uid = ?', amount, uid);
  g.pay(uid, Math.min(amount, n.deposit), '예금 찾기', now);
}

const bankDebt = (g, uid) => g.one("SELECT COALESCE(SUM(amount), 0) AS n FROM loans WHERE uid = ? AND lender = '' AND state = 'on'", uid).n;
const limitOf = (g, n) => Math.max(0, bankLimit(n.credit, weekGdp(g, n.uid), g.rules) - bankDebt(g, n.uid));
const dueAt = (now, days) => dayStart(now) + days * DAY;

function lend(g, uid, amount, rate, days, now, reason) {
  g.run("INSERT INTO loans (uid, amount, rate, days, state, at, due_at) VALUES (?, ?, ?, ?, 'on', ?, ?)", uid, amount, rate, days, now, dueAt(now, days));
  g.pay(uid, amount, reason, now);
}

function borrow(g, uid, { amount, days }, now) {
  const n = g.started(uid);
  amount = money(amount);
  days = integer(days, '대출 기간', 1, 14);
  if (n.credit === 'D') fail('신용등급이 D라서 은행에서 빌릴 수 없어요.');
  const limit = limitOf(g, n);
  if (amount > limit) fail(`지금은 ${Math.floor(limit).toLocaleString('en-US')} TD까지 빌릴 수 있어요. 한도는 최근 7일 실질 GDP로 정해져요.`);
  lend(g, uid, amount, bankRate(n.credit, g.rules) * (1 - g.effects(uid, now).loan), days, now, '은행 대출');
}

// 종전 배상금이 모자랄 때: 등급과 한도에 상관없이 B등급 이자로 빌려준다
export const emergencyLoan = (g, uid, amount, now) => lend(g, uid, amount, bankRate('B', g.rules), REPARATION_DAYS, now, '배상금 대출');

function offerLoan(g, uid, { to, amount, rate, days, cells }, now) {
  g.started(uid);
  const b = g.other(uid, to);
  amount = money(amount);
  if (typeof rate !== 'number' || !(rate >= 0 && rate <= 3)) fail('하루 이자는 0~3% 사이로 정해 주세요.');
  days = integer(days, '기간', 1, 30);
  cells = cellList(cells);
  if (!cells.length) fail('담보로 잡을 칸을 골라 주세요.');
  checkPledge(g, b, cells);
  if (g.nation(uid).treasury < amount) fail('국고가 부족해요.');
  g.run("INSERT INTO loans (uid, lender, amount, rate, days, state, at, cells) VALUES (?, ?, ?, ?, ?, 'offer', ?, ?)", b.uid, uid, amount, rate / 100, days, now, JSON.stringify(cells));
  g.alert(b.uid, 'loan', `${josa(g.nick(uid), '이', '가')} ${amount} TD를 빌려주겠다고 제안했어요. 48시간 안에 답해 주세요.`, now);
}

function checkPledge(g, borrower, cells) {
  for (const id of cells) {
    const c = g.one('SELECT * FROM cells WHERE cell = ?', id);
    if (!c || c.owner !== borrower.uid || c.occupier) fail('담보로 잡을 칸이 빌리는 나라의 땅이 아니에요.');
    if (c.cell === borrower.capital) fail('수도는 담보로 잡을 수 없어요.');
    if (c.pledged) fail('이미 다른 대출의 담보로 잡힌 칸이 있어요.');
  }
}

function answerLoan(g, uid, { id, accept }, now) {
  const n = g.started(uid);
  const l = g.one("SELECT * FROM loans WHERE id = ? AND uid = ? AND state = 'offer' AND at > ?", Number(id), uid, now - ANSWER);
  if (!l) fail('그런 대출 제안이 없어요. 시간이 지났을 수 있어요.');
  if (accept !== true) {
    g.run('DELETE FROM loans WHERE id = ?', l.id);
    g.alert(l.lender, 'loan', `${josa(n.nick, '이', '가')} 대출 제안을 거절했어요.`, now);
    return;
  }
  const cells = JSON.parse(l.cells);
  checkPledge(g, n, cells);
  if (g.nation(l.lender).treasury < l.amount) fail('빌려주는 나라의 국고가 모자라서 지금은 받을 수 없어요.');
  g.pay(l.lender, -l.amount, `${n.nick}에 빌려주기`, now);
  g.pay(uid, l.amount, `${g.nick(l.lender)}에서 빌리기`, now);
  for (const c of cells) g.run('UPDATE cells SET pledged = ?, sale = NULL WHERE cell = ?', l.id, c);
  g.run("UPDATE loans SET state = 'on', at = ?, due_at = ? WHERE id = ?", now, dueAt(now, l.days), l.id);
  g.alert(l.lender, 'loan', `${josa(n.nick, '이', '가')} 대출 제안을 받아들였어요.`, now);
  g.bump();
}

export function settleLoans(g, T) {
  g.run("DELETE FROM loans WHERE state = 'offer' AND at <= ?", T - ANSWER);
  for (const l of g.all("SELECT * FROM loans WHERE state = 'on' AND due_at <= ? ORDER BY due_at, id", T)) {
    const owed = loanOwed(l);
    useDeposit(g, l.uid, owed, T);
    const n = g.nation(l.uid);
    if (n.treasury >= owed) {
      g.pay(l.uid, -owed, l.lender ? `${g.nick(l.lender)}에 갚기` : '은행 대출 갚기', T);
      if (l.lender) g.pay(l.lender, owed, `${josa(n.nick, '이', '가')} 갚음`, T);
      repaid(g, l, T);
    } else if (l.lender) defaulted(g, l, T);
    else late(g, l, T);
  }
  for (const n of g.all("SELECT uid FROM nations WHERE credit = 'D' AND credit_at <= ?", T - 30 * DAY)) grade(g, n.uid, 1, T);
}

// 갚을 돈이 국고에 모자라면 예금에서 모자란 만큼 꺼낸다
function useDeposit(g, uid, owed, T) {
  const n = g.nation(uid);
  const take = Math.min(n.deposit, owed - n.treasury);
  if (take <= 0) return;
  g.run('UPDATE nations SET deposit = deposit - ? WHERE uid = ?', take, uid);
  g.pay(uid, take, '빚을 갚으려고 예금 찾기', T);
}

// 다 갚은 대출을 닫는다. 연체 없이 3번 갚으면 등급이 오른다
export function repaid(g, l, T) {
  closeLoan(g, l);
  if (l.late) return;
  g.run('UPDATE nations SET good_loans = good_loans + 1 WHERE uid = ?', l.uid);
  const n = g.nation(l.uid);
  if (n.good_loans >= 3 && n.credit !== 'A') grade(g, l.uid, 1, T);
}

export function closeLoan(g, l) {
  g.run('DELETE FROM loans WHERE id = ?', l.id);
  g.run('UPDATE cells SET pledged = 0 WHERE pledged = ?', l.id);
}

// 나라끼리 대출 부도: 담보가 넘어가고 남은 빚은 없어진다
function defaulted(g, l, T) {
  for (const c of g.all('SELECT cell FROM cells WHERE pledged = ? AND owner = ? AND occupier IS NULL', l.id, l.uid)) transfer(g, c.cell, l.lender);
  closeLoan(g, l);
  fitPeople(g, l.uid);
  grade(g, l.uid, -1, T);
  g.alert(l.uid, 'loan', `${g.nick(l.lender)}에서 빌린 돈을 갚지 못해서 담보로 잡힌 땅이 넘어갔어요.`, T);
  g.alert(l.lender, 'loan', `${josa(g.nick(l.uid), '이', '가')} 돈을 갚지 못해서 담보로 잡은 땅을 받았어요.`, T);
}

function late(g, l, T) {
  if (!l.late) {
    grade(g, l.uid, -1, T);
    g.alert(l.uid, 'loan', '은행 대출을 갚지 못해서 연체가 시작됐어요. 이자가 2배가 되고, 7일이 지나면 은행이 땅을 가져가요.', T);
  }
  g.run('UPDATE loans SET late = late + 1 WHERE id = ?', l.id);
  if (l.late + 1 < SEIZE_AFTER) return;
  const n = g.nation(l.uid);
  let left = loanOwed(l) - n.treasury;
  g.pay(l.uid, -n.treasury, '은행 대출 갚기', T);
  const cells = heldCells(g, l.uid).filter((c) => c.cell !== n.capital && !c.pledged).map((c) => [c.cell, priceOf(g, c.cell)]).sort((a, b) => b[1] - a[1]);
  let count = 0;
  for (const [cell, price] of cells) {
    if (left <= 0) break;
    freeCell(g, cell);
    left -= price;
    count++;
  }
  closeLoan(g, l);
  fitPeople(g, l.uid);
  g.alert(l.uid, 'loan', `연체가 7일이 돼서 은행이 땅 ${count}칸을 가져갔어요.`, T);
}

export function loansOf(g, uid, now) {
  const n = g.nation(uid);
  const view = (l) => ({ id: l.id, amount: l.amount, rate: l.rate, days: l.days, dueAt: l.due_at, late: l.late, owed: Math.round(loanOwed(l) * 100) / 100, cells: JSON.parse(l.cells), at: l.at, from: l.lender && { id: l.lender, nick: g.nick(l.lender) }, to: { id: l.uid, nick: g.nick(l.uid) } });
  const list = (where, ...a) => g.all(`SELECT * FROM loans WHERE ${where} ORDER BY id`, ...a).map(view);
  return {
    limit: Math.floor(limitOf(g, n)),
    bank: list("uid = ? AND lender = '' AND state = 'on'", uid),
    owe: list("uid = ? AND lender != '' AND state = 'on'", uid),
    lent: list("lender = ? AND state = 'on'", uid),
    offers: list("uid = ? AND state = 'offer' AND at > ?", uid, now - ANSWER),
    sent: list("lender = ? AND state = 'offer' AND at > ?", uid, now - ANSWER),
  };
}

export const ops = { deposit, withdraw, borrow, offerLoan, answerLoan };
