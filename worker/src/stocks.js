// 주식: 시세 받기, 주문 받기, 체결하기
import { fail } from './game.js';
import { buyCost, feeRate, marketOpen, MAX_SHARE, ORDERS_PER_DAY, sellValue, splitRatio, stockOf, STOCKS, tdPrice } from '../../shared/stocks.js';
import { DAY, dayKey } from '../../shared/time.js';
import { josa } from '../../shared/josa.js';

const KEEP_LOG = 35 * DAY;
const r2 = (v) => Math.round(v * 100) / 100;
const quoteOf = (g, id) => g.one('SELECT * FROM quotes WHERE id = ?', id);
const holdingOf = (g, uid, id) => g.one('SELECT * FROM holdings WHERE uid = ? AND id = ?', uid, id) || { uid, id, qty: 0, cost: 0 };
const waiting = (g, uid, id, side) => g.one("SELECT COALESCE(SUM(qty), 0) AS n FROM stock_orders WHERE uid = ? AND id = ? AND side = ? AND state = 'wait'", uid, id, side).n;

// 원·달러 환율은 게임 하루에 한 번만 바꾼다
function todayFx(g, fx, now) {
  const day = dayKey(now);
  if (fx > 0 && g.meta('fxDay') !== day) {
    g.setMeta('fx', fx);
    g.setMeta('fxDay', day);
  }
  return Number(g.meta('fx') || 0);
}

// 시트에서 읽은 시세를 넣고, 기다리던 주문을 체결한다
export function applyQuotes(g, { fx, rows }, now) {
  fx = todayFx(g, fx, now);
  for (const { id, raw, time, prev } of rows) {
    const { market } = stockOf(id);
    const price = tdPrice(market, raw, fx);
    const old = quoteOf(g, id);
    if (!price || time > now || (old && time <= old.time)) continue; // 새로 거래된 게 없으면 그대로 둔다
    if (old && dayKey(old.time) !== dayKey(time)) split(g, id, splitRatio(old.raw, prev));
    g.run('INSERT OR REPLACE INTO quotes (id, price, raw, time, prev) VALUES (?, ?, ?, ?, ?)', id, price, raw, time, prev);
    g.run('INSERT OR REPLACE INTO quote_log (id, time, price) VALUES (?, ?, ?)', id, time, price);
    for (const o of g.all("SELECT * FROM stock_orders WHERE id = ? AND state = 'wait' AND at < ? ORDER BY no", id, time)) fill(g, o, price, now);
  }
  g.run('DELETE FROM quote_log WHERE time < ?', now - KEEP_LOG);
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
  const fee = feeRate(g.effects(o.uid, now).fee);
  const h = holdingOf(g, o.uid, o.id);
  const finish = (state, note = '') => g.run('UPDATE stock_orders SET state = ?, price = ?, done_at = ?, note = ? WHERE no = ?', state, price, now, note, o.no);
  if (o.side === 'buy') {
    const cost = buyCost(price, o.qty, fee);
    if (cost > n.treasury) {
      finish('fail', '국고가 부족했어요.');
      g.alert(o.uid, 'stock', `국고가 부족해서 ${josa(name, '을', '를')} 사지 못했어요. 주문은 취소됐어요.`, now);
      return;
    }
    g.pay(o.uid, -cost, `${name} 사기`, now);
    g.run('INSERT OR REPLACE INTO holdings (uid, id, qty, cost) VALUES (?, ?, ?, ?)', o.uid, o.id, h.qty + o.qty, h.cost + cost);
    g.alert(o.uid, 'stock', `${name} ${o.qty}주를 샀어요. 한 주에 ${r2(price)} TD예요.`, now);
  } else {
    const qty = Math.min(o.qty, h.qty);
    const got = sellValue(price, qty, fee);
    const paid = h.cost * (qty / h.qty);
    g.pay(o.uid, got, `${name} 팔기`, now);
    g.run('UPDATE nations SET invest = invest + ? WHERE uid = ?', got - paid, o.uid);
    if (h.qty - qty < 1e-6) g.run('DELETE FROM holdings WHERE uid = ? AND id = ?', o.uid, o.id);
    else g.run('UPDATE holdings SET qty = ?, cost = ? WHERE uid = ? AND id = ?', h.qty - qty, h.cost - paid, o.uid, o.id);
    g.alert(o.uid, 'stock', `${name} ${qty}주를 팔았어요. 한 주에 ${r2(price)} TD예요.`, now);
  }
  finish('done');
}

// 가진 주식을 지금 시세로 친 값
export const stockValue = (g, uid) => g.one('SELECT COALESCE(SUM(h.qty * q.price), 0) AS n FROM holdings h JOIN quotes q ON q.id = h.id WHERE h.uid = ?', uid).n;

function order(g, uid, { id, side, qty }, now) {
  const n = g.started(uid);
  if (!stockOf(id)) fail('그런 종목이 없어요.');
  if (side !== 'buy' && side !== 'sell') fail('사기와 팔기 중에 골라 주세요.');
  const steps = typeof qty === 'number' ? Math.round(qty * 100) : NaN;
  if (!(steps > 0) || Math.abs(qty * 100 - steps) > 1e-6 || steps > 1e9) fail('주식 수는 0.01주 단위로 적어 주세요.');
  qty = steps / 100;
  const quote = quoteOf(g, id) || fail('아직 시세를 받지 못한 종목이에요. 조금 뒤에 다시 해 주세요.');
  const day = dayKey(now);
  if (g.one('SELECT COUNT(*) AS n FROM stock_orders WHERE uid = ? AND day = ?', uid, day).n >= ORDERS_PER_DAY) fail('주문은 하루에 20번까지 할 수 있어요.');
  const have = holdingOf(g, uid, id).qty;
  if (side === 'sell' && qty > have - waiting(g, uid, id, 'sell') + 1e-6) fail('가진 주식보다 많이 팔 수 없어요. 팔려고 내놓은 주식도 빼고 세요.');
  if (side === 'buy') {
    const total = n.treasury + n.deposit + stockValue(g, uid);
    const after = (have + waiting(g, uid, id, 'buy') + qty) * quote.price;
    if (after > total * MAX_SHARE + 1e-6) fail('한 종목에는 국고 총액의 30%까지만 넣을 수 있어요.');
  }
  g.run("INSERT INTO stock_orders (uid, id, side, qty, at, day, state) VALUES (?, ?, ?, ?, ?, ?, 'wait')", uid, id, side, qty, now, day);
}

function stock(g, uid, { id }) {
  if (!stockOf(id)) fail('그런 종목이 없어요.');
  const q = quoteOf(g, id);
  return { id, price: q && q.price, time: q && q.time, history: g.all('SELECT time, price FROM quote_log WHERE id = ? ORDER BY time', id) };
}

export function stockInfo(g, uid, now) {
  const quotes = new Map(g.all('SELECT * FROM quotes').map((q) => [q.id, q]));
  return {
    value: r2(stockValue(g, uid)), fee: feeRate(g.effects(uid, now).fee), fx: Number(g.meta('fx') || 0),
    ordersLeft: ORDERS_PER_DAY - g.one('SELECT COUNT(*) AS n FROM stock_orders WHERE uid = ? AND day = ?', uid, dayKey(now)).n,
    quotes: STOCKS.filter((s) => quotes.has(s.id)).map(({ id }) => {
      const q = quotes.get(id);
      return { id, price: q.price, time: q.time, change: q.prev ? q.raw / q.prev - 1 : null };
    }),
    holdings: g.all('SELECT id, qty, cost FROM holdings WHERE uid = ? ORDER BY id', uid).map((h) => ({ ...h, price: quotes.get(h.id).price })),
    orders: g.all('SELECT no, id, side, qty, at, state, price, done_at AS doneAt, note FROM stock_orders WHERE uid = ? ORDER BY no DESC LIMIT 40', uid),
  };
}

// 지금 시트를 읽을 때인지. 마지막 거래가 20분 늦게 오므로 장이 닫힌 뒤에도 조금 더 읽는다
export const quoteTime = (now, extra) => marketOpen('KR', now, extra) || marketOpen('US', now, extra);

export const ops = { order, stock };
