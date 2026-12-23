import test from 'node:test';
import assert from 'node:assert/strict';
import { fails, HOME, join, kst, newGame } from './helper.js';
import { applyQuotes, priceStatus, pricesDue } from '../src/stocks.js';
import { STOCKS } from '../../shared/stocks.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const SAM = 'KRX:005930';
const HYNIX = 'KRX:000660';
// day의 종가. 실제로는 다음 평일 오후 1시가 지나야 들어온다
const close = (day, raw, o = {}) => ({ id: SAM, raw, time: kst(`${day}T15:30:00`), prev: null, ...o });
const at = (g, when, ...rows) => { g.now = kst(when); if (rows.length) applyQuotes(g, rows, g.now); };
const setup = () => {
  const g = newGame();
  join(g, 'a', HOME);
  at(g, '2026-12-22T13:20:00', close('2026-12-21', 100000));
  return g;
};
// 새벽 정산을 빼고 주식으로 오간 돈만 더한다
const stockMoney = (g) => g.one("SELECT SUM(delta) AS n FROM ledger WHERE uid = 'a' AND (reason LIKE '%사기 주문' OR reason LIKE '%주문 차액' OR reason LIKE '%팔기')").n;
const orders = (g) => g.do('a', 'me').stocks.orders;

test('주문은 그 뒤에 처음 정해지는 종가로 체결된다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-22T17:00:00', close('2026-12-21', 100000));
  assert.equal(orders(g)[0].state, 'wait', '주문보다 먼저 정해진 종가로는 체결하지 않는다');
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 110000));
  const s = g.do('a', 'me').stocks;
  assert.equal(s.orders[0].state, 'done');
  assert.equal(s.orders[0].price, 110);
  near(stockMoney(g), -110 * 1.003);
  assert.deepEqual(s.holdings.map((h) => [h.id, h.qty]), [[SAM, 1]]);
});

test('종가를 이미 아는 저녁에 주문하면 그 종가가 아니라 다음 날 종가로 산다', () => {
  const g = setup();
  at(g, '2026-12-22T15:30:00'); // 실제 뉴스로는 22일 종가가 크게 오른 걸 이미 안다
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 130000));
  assert.equal(orders(g)[0].state, 'wait');
  at(g, '2026-12-24T13:00:00', close('2026-12-23', 131000));
  assert.equal(orders(g)[0].price, 131);
});

test('시세가 며칠 밀려도 날짜 순서대로 넣어서, 주문 바로 다음 종가로 체결한다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-28T13:00:00', close('2026-12-24', 150000), close('2026-12-22', 105000), close('2026-12-23', 140000));
  assert.equal(orders(g)[0].price, 105);
  assert.equal(g.do('a', 'stock', { id: SAM }).price, 150);
  assert.deepEqual(g.do('a', 'stock', { id: SAM }).history.map((h) => h.price), [100, 105, 140, 150]);
});

test('사기 주문을 넣으면 예상 금액을 맡아 두고, 체결할 때 남으면 돌려준다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2 });
  near(g.nation('a').treasury, 1000 - 200.6);
  near(g.do('a', 'me').stocks.held, 200.6);
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 90000));
  near(g.nation('a').treasury, 1000 - 180 * 1.003);
  assert.equal(g.do('a', 'me').stocks.held, 0);
});

test('국고보다 많이 드는 주문은 넣을 수 없다', () => {
  const g = setup();
  g.set('a', { treasury: 100, deposit: 5000 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 }), /국고/);
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.99 });
});

test('비싸게 체결될 걸 알고 국고를 비워도 주문을 없던 일로 만들 수 없다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2 });
  g.set('a', { treasury: 0 });
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 125000));
  assert.ok(g.nation('a').treasury >= 0 && g.nation('a').treasury < 1.3, '체결하고 남은 돈만 있다 (아래 me가 새벽 정산을 하기 전)');
  const s = g.do('a', 'me').stocks;
  assert.equal(s.orders[0].state, 'done');
  near(s.holdings[0].qty, 1.6, 0.011); // 맡아 둔 200.6 TD로 살 수 있는 만큼
  assert.ok(s.holdings[0].cost <= 200.6 && s.holdings[0].cost > 199);
  assert.ok(g.do('a', 'me').alerts.some((x) => /삼성전자.*국고가 모자라/.test(x.text)));
});

test('값이 내린 걸 알고 국고를 비워도 산 가격은 그날 종가다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2 });
  g.set('a', { treasury: 0 });
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 70000));
  const s = g.do('a', 'me').stocks;
  assert.equal(s.holdings[0].qty, 2, '손해 보는 주문도 그대로 체결된다');
  assert.equal(s.orders[0].price, 70);
});

test('맡겨 둔 돈도 국고 총액에 넣어서 30%를 센다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2.9 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.11 }), /30%/);
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.1 });
});

test('팔면 차익이 투자 수익에 들어간다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2 });
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 100000));
  fails(() => g.do('a', 'order', { id: SAM, side: 'sell', qty: 2.01 }), /가진 주식/);
  g.do('a', 'order', { id: SAM, side: 'sell', qty: 2 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'sell', qty: 0.01 }), /가진 주식/, '이미 내놓은 주식');
  at(g, '2026-12-24T13:00:00', close('2026-12-23', 120000));
  const cost = 200 * 1.003;
  const got = 240 * 0.997;
  near(stockMoney(g), got - cost);
  near(g.nation('a').invest, got - cost);
  assert.equal(g.do('a', 'me').stocks.holdings.length, 0);
});

test('한 종목은 국고 총액의 30%까지, 0.01주 단위, 하루 20번까지다', () => {
  const g = setup();
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 3.1 }), /30%/);
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.001 }), /0.01/);
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: -1 }), /0.01/);
  fails(() => g.do('a', 'order', { id: 'NYSE:KO', side: 'buy', qty: 1 }), /종목/, '미국 주식은 없다');
  fails(() => g.do('a', 'order', { id: HYNIX, side: 'buy', qty: 1 }), /시세/);
  for (let i = 0; i < 20; i++) g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.01 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.01 }), /20번/);
});

test('같은 날의 종가가 다시 와도 한 번만 넣는다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-23T13:00:00', close('2026-12-21', 100000), close('2026-12-22', 100000));
  const t = g.nation('a').treasury;
  at(g, '2026-12-23T14:00:00', close('2026-12-21', 100000), close('2026-12-22', 100000));
  assert.equal(g.nation('a').treasury, t);
  assert.equal(g.do('a', 'stock', { id: SAM }).history.length, 2);
});

test('주식이 나뉘면 가진 주식과 기다리는 주문의 주식 수를 맞춘다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-23T13:00:00', close('2026-12-22', 100000));
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  at(g, '2026-12-24T13:00:00', close('2026-12-23', 20500, { prev: 20000 }));
  const s = g.do('a', 'me').stocks;
  near(s.holdings[0].qty, 10);
  near(s.holdings[0].price, 20.5);
  near(stockMoney(g), -100 * 1.003 - 5 * 20.5 * 1.003);
  near(g.do('a', 'stock', { id: SAM }).history[0].price, 20);
});

test('시세는 새 종가가 나왔을 때만, 한 시간에 한 번 물어본다', () => {
  const g = newGame();
  const all = (day) => STOCKS.map((s) => close(day, 1000, { id: s.id }));
  assert.equal(pricesDue(g, kst('2026-12-22T09:20:00')), true, '하나도 없으면 바로 받는다');
  at(g, '2026-12-22T13:00:00', ...all('2026-12-21'));
  assert.equal(pricesDue(g, kst('2026-12-22T14:00:00')), false, '이미 받았다');
  assert.equal(pricesDue(g, kst('2026-12-23T12:40:00')), false, '아직 나올 때가 아니다');
  assert.equal(pricesDue(g, kst('2026-12-23T13:00:00')), true);
  assert.equal(pricesDue(g, kst('2026-12-23T13:20:00')), false, '늦어지면 한 시간 뒤에 다시');
  assert.equal(pricesDue(g, kst('2026-12-23T14:00:00')), true);
  at(g, '2026-12-23T14:00:00', ...all('2026-12-22').slice(1));
  assert.equal(pricesDue(g, kst('2026-12-23T15:00:00')), true, '한 종목이라도 빠졌으면 다시 받는다');
});

test('시세가 몇 종목이나 들어왔고 가장 새 종가가 언제인지 알려준다', () => {
  const g = newGame();
  assert.deepEqual(priceStatus(g), { stocks: 0, of: 16, latest: null, oldest: null });
  at(g, '2026-12-23T13:00:00', close('2026-12-21', 1000), close('2026-12-22', 1000, { id: HYNIX }));
  assert.deepEqual(priceStatus(g), { stocks: 2, of: 16, latest: '2026-12-22', oldest: '2026-12-21' });
});
