// 주식: 종가 받기, 주문 받기, 체결하기
import { fail } from './game.js';
import { buyCost, feeRate, latestClose, sellValue, splitRatio, stockOf, STOCKS, tdPrice } from '../../shared/stocks.js';
import { ruleText } from '../../shared/rules.js';
import { DAY, dayKey, HOUR, MINUTE } from '../../shared/time.js';

const KEEP_LOG = 35 * DAY;
const r2 = (v) => Math.round(v * 100) / 100;
const quoteOf = (g, id) => g.one('SELECT * FROM quotes WHERE id = ?', id);
const holdingOf = (g, uid, id) => g.one('SELECT * FROM holdings WHERE uid = ? AND id = ?', uid, id) || { uid, id, qty: 0, cost: 0 };
const waiting = (g, uid, id, side) => g.one("SELECT COALESCE(SUM(qty), 0) AS n FROM stock_orders WHERE uid = ? AND id = ? AND side = ? AND state = 'wait'", uid, id, side).n;
// 사기 주문을 넣고 맡겨 둔 돈
const heldMoney = (g, uid) => g.one("SELECT COALESCE(SUM(hold), 0) AS n FROM stock_orders WHERE uid = ? AND state = 'wait'", uid).n;

// 받은 종가를 날짜 순서대로 넣고, 그 종가가 정해지기 전에 들어온 주문을 체결한다
export function applyQuotes(g, rows, now) {
  for (const { id, raw, time, prev } of [...rows].sort((a, b) => a.time - b.time)) {
    const price = tdPrice(raw);
    const old = quoteOf(g, id);
    if (time > now || (old && time <= old.time)) continue; // 이미 넣은 날이다
    if (old) split(g, id, splitRatio(old.raw, prev));
    g.run('INSERT OR REPLACE INTO quotes (id, price, raw, time, prev) VALUES (?, ?, ?, ?, ?)', id, price, raw, time, prev);
    g.run('INSERT OR REPLACE INTO quote_log (id, time, price) VALUES (?, ?, ?)', id, time, price);
    for (const o of g.all("SELECT * FROM stock_orders WHERE id = ? AND state = 'wait' AND at < ? ORDER BY no", id, time)) fill(g, o, price, now);
  }
  g.run('DELETE FROM quote_log WHERE time < ?', now - KEEP_LOG);
}

// 지금 종가를 물어볼 때인지. 받아야 할 종가가 빠져 있으면 한 시간에 한 번 묻는다(공휴일에는 새 종가가 없으므로 너무 자주 묻지 않는다)
export function pricesDue(g, now) {
  if (g.paused(now)) return false; // 점검하는 동안에는 체결도 하지 않는다. 끝나면 빠진 종가를 다시 묻는다
  const times = new Map(g.all('SELECT id, time FROM quotes').map((q) => [q.id, q.time]));
  if (!times.size) return true;
  return now % HOUR < 20 * MINUTE && STOCKS.some((s) => !(times.get(s.id) >= latestClose(now)));
}

// 주식이 나뉘면(또는 합쳐지면) 가진 주식 수와 지난 가격을 새 기준에 맞춘다
function split(g, id, ratio) {
  if (ratio === 1) return;
  g.run('UPDATE holdings SET qty = qty * ? WHERE id = ?', ratio, id);
  g.run("UPDATE stock_orders SET qty = qty * ? WHERE id = ? AND state = 'wait'", ratio, id);
  g.run('UPDATE quote_log SET price = price / ? WHERE id = ?', ratio, id);
}

function fill(g, o, price, now) {
  const { name } = stockOf(o.id);
  const n = g.nation(o.uid);
  const fee = feeRate(g.effects(o.uid, now).fee, g.rules);
  const h = holdingOf(g, o.uid, o.id);
  const finish = (state, note = '') => g.run('UPDATE stock_orders SET state = ?, price = ?, done_at = ?, note = ? WHERE no = ?', state, price, now, note, o.no);
  if (o.side === 'buy') {
    // 맡아 둔 돈으로 사고, 모자라면 국고에서 더 낸다. 국고도 모자라면 살 수 있는 만큼만 산다.
    // 주문을 취소해 주지 않는 까닭: 종가를 먼저 알고 국고를 비워서 손해 보는 주문만 없애는 걸 막는다
    const can = Math.floor(((o.hold + Math.max(0, n.treasury)) / buyCost(price, 1, fee)) * 100 + 1e-6) / 100;
    const qty = Math.min(o.qty, can);
    const cost = buyCost(price, qty, fee);
    g.pay(o.uid, o.hold - cost, `${name} 주문 차액`, now);
    if (!qty) {
      finish('fail', '국고가 모자라서 사지 못했어요.');
      g.alert(o.uid, 'stock', `${name} 주문은 국고가 모자라서 취소됐어요.`, now);
      return;
    }
    const short = qty < o.qty ? `국고가 모자라서 ${r2(o.qty)}주 중에 이만큼만 샀어요.` : '';
    g.run('INSERT OR REPLACE INTO holdings (uid, id, qty, cost) VALUES (?, ?, ?, ?)', o.uid, o.id, h.qty + qty, h.cost + cost);
    g.run('UPDATE stock_orders SET qty = ? WHERE no = ?', qty, o.no);
    g.alert(o.uid, 'stock', `${name} ${r2(qty)}주를 샀어요. 한 주에 ${r2(price)} TD예요. ${short}`.trim(), now);
    finish('done', short);
    return;
  }
  const qty = Math.min(o.qty, h.qty);
  const got = sellValue(price, qty, fee);
  const paid = h.cost * (qty / h.qty);
  g.pay(o.uid, got, `${name} 팔기`, now);
  g.run('UPDATE nations SET invest = invest + ? WHERE uid = ?', got - paid, o.uid);
  if (h.qty - qty < 1e-6) g.run('DELETE FROM holdings WHERE uid = ? AND id = ?', o.uid, o.id);
  else g.run('UPDATE holdings SET qty = ?, cost = ? WHERE uid = ? AND id = ?', h.qty - qty, h.cost - paid, o.uid, o.id);
  g.alert(o.uid, 'stock', `${name} ${r2(qty)}주를 팔았어요. 한 주에 ${r2(price)} TD예요.`, now);
  finish('done');
}

// 가진 주식을 가장 새 종가로 친 값
export const stockValue = (g, uid) => g.one('SELECT COALESCE(SUM(h.qty * q.price), 0) AS n FROM holdings h JOIN quotes q ON q.id = h.id WHERE h.uid = ?', uid).n;

function order(g, uid, { id, side, qty }, now) {
  const n = g.started(uid);
  if (!stockOf(id)) fail('그런 종목이 없어요.');
  if (side !== 'buy' && side !== 'sell') fail('사기와 팔기 중에 골라 주세요.');
  const steps = typeof qty === 'number' ? Math.round(qty * 100) : NaN;
  if (!(steps > 0) || Math.abs(qty * 100 - steps) > 1e-6 || steps > 1e9) fail('주식 수는 0.01주 단위로 적어 주세요.');
  qty = steps / 100;
  const quote = quoteOf(g, id) || fail('아직 시세를 받지 못한 종목이에요. 나중에 다시 해 주세요.');
  const day = dayKey(now);
  if (g.one('SELECT COUNT(*) AS n FROM stock_orders WHERE uid = ? AND day = ?', uid, day).n >= g.rules.ordersPerDay) fail(`주문은 하루에 ${g.rules.ordersPerDay}번까지 할 수 있어요.`);
  const have = holdingOf(g, uid, id).qty;
  if (side === 'sell' && qty > have - waiting(g, uid, id, 'sell') + 1e-6) fail('가진 주식보다 많이 팔 수 없어요. 팔려고 내놓은 주식도 빼고 세요.');
  let hold = 0;
  if (side === 'buy') {
    const total = n.treasury + n.deposit + stockValue(g, uid) + heldMoney(g, uid);
    const after = (have + waiting(g, uid, id, 'buy') + qty) * quote.price;
    if (after > total * g.rules.maxShare + 1e-6) fail(`한 종목에는 국고 총액의 ${ruleText('maxShare', g.rules.maxShare)}까지만 넣을 수 있어요.`);
    hold = buyCost(quote.price, qty, feeRate(g.effects(uid, now).fee, g.rules));
    g.spend(uid, hold, `${stockOf(id).name} 사기 주문`, now);
  }
  g.run("INSERT INTO stock_orders (uid, id, side, qty, at, day, state, hold) VALUES (?, ?, ?, ?, ?, ?, 'wait', ?)", uid, id, side, qty, now, day, hold);
}

function stock(g, uid, { id }) {
  if (!stockOf(id)) fail('그런 종목이 없어요.');
  const q = quoteOf(g, id);
  return { id, price: q && q.price, time: q && q.time, history: g.all('SELECT time, price FROM quote_log WHERE id = ? ORDER BY time', id) };
}

export function stockInfo(g, uid, now) {
  const quotes = new Map(g.all('SELECT * FROM quotes').map((q) => [q.id, q]));
  return {
    value: r2(stockValue(g, uid)), held: r2(heldMoney(g, uid)), fee: feeRate(g.effects(uid, now).fee, g.rules),
    ordersLeft: Math.max(0, g.rules.ordersPerDay - g.one('SELECT COUNT(*) AS n FROM stock_orders WHERE uid = ? AND day = ?', uid, dayKey(now)).n),
    quotes: STOCKS.filter((s) => quotes.has(s.id)).map(({ id }) => {
      const q = quotes.get(id);
      return { id, price: q.price, time: q.time, change: q.prev ? q.raw / q.prev - 1 : null };
    }),
    holdings: g.all('SELECT id, qty, cost FROM holdings WHERE uid = ? ORDER BY id', uid).map((h) => ({ ...h, price: quotes.get(h.id).price })),
    orders: g.all('SELECT no, id, side, qty, at, state, price, done_at AS doneAt, note FROM stock_orders WHERE uid = ? ORDER BY no DESC LIMIT 40', uid),
  };
}

// 시세가 잘 들어오는지 밖에서 확인할 때 쓴다. 가격과 플레이어 정보는 담지 않는다
export function priceStatus(g) {
  const q = g.one('SELECT COUNT(*) AS n, MAX(time) AS latest, MIN(time) AS oldest FROM quotes');
  const day = (time) => (time ? dayKey(time) : null);
  return { stocks: q.n, of: STOCKS.length, latest: day(q.latest), oldest: day(q.oldest) };
}

export const ops = { order, stock };
