import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME, fails, join, kst, newGame } from './helper.js';
import { applyQuotes } from '../src/stocks.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const SAM = 'KRX:005930';
const quote = (g, raw, time, o = {}) => applyQuotes(g, { fx: 1300, rows: [{ id: SAM, raw, time: kst(time), prev: null, ...o }] }, g.now);
const setup = () => {
  const g = newGame();
  join(g, 'a', HOME);
  g.now = kst('2026-12-22T10:20:00');
  quote(g, 100000, '2026-12-22T10:00:00');
  return g;
};

test('주문은 바로 체결되지 않고, 주문보다 뒤에 거래된 시세로 체결된다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  assert.equal(g.nation('a').treasury, 1000);
  g.now = kst('2026-12-22T10:40:00');
  quote(g, 105000, '2026-12-22T10:20:00');
  assert.equal(g.do('a', 'me').stocks.orders[0].state, 'wait', '주문과 같은 때의 시세로는 체결하지 않는다');
  g.now = kst('2026-12-22T11:00:00');
  quote(g, 110000, '2026-12-22T10:40:00');
  const s = g.do('a', 'me').stocks;
  assert.equal(s.orders[0].state, 'done');
  assert.equal(s.orders[0].price, 110);
  near(g.nation('a').treasury, 1000 - 110 * 1.003);
  assert.deepEqual(s.holdings.map((h) => [h.id, h.qty]), [[SAM, 1]]);
});

test('팔면 차익이 투자 수익에 들어간다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 2 });
  g.now = kst('2026-12-22T11:00:00'); quote(g, 100000, '2026-12-22T10:40:00');
  fails(() => g.do('a', 'order', { id: SAM, side: 'sell', qty: 2.01 }), /가진 주식/);
  g.do('a', 'order', { id: SAM, side: 'sell', qty: 2 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'sell', qty: 0.01 }), /가진 주식/, '이미 내놓은 주식');
  g.now = kst('2026-12-22T12:00:00'); quote(g, 120000, '2026-12-22T11:40:00');
  const cost = 200 * 1.003;
  const got = 240 * 0.997;
  near(g.nation('a').treasury, 1000 - cost + got);
  near(g.nation('a').invest, got - cost);
  assert.equal(g.do('a', 'me').stocks.holdings.length, 0);
});

test('한 종목은 국고 총액의 30%까지, 0.01주 단위, 하루 20번까지다', () => {
  const g = setup();
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 3.1 }), /30%/);
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.001 }), /0.01/);
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: -1 }), /0.01/);
  fails(() => g.do('a', 'order', { id: 'KRX:999999', side: 'buy', qty: 1 }), /종목/);
  fails(() => g.do('a', 'order', { id: 'NYSE:KO', side: 'buy', qty: 1 }), /시세/);
  for (let i = 0; i < 20; i++) g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.01 });
  fails(() => g.do('a', 'order', { id: SAM, side: 'buy', qty: 0.01 }), /20번/);
});

test('체결할 때 돈이 모자라면 취소하고 알려준다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  g.set('a', { treasury: 50 });
  g.now = kst('2026-12-22T11:00:00'); quote(g, 100000, '2026-12-22T10:40:00');
  assert.equal(g.do('a', 'me').stocks.orders[0].state, 'fail');
  assert.equal(g.nation('a').treasury, 50);
  assert.ok(g.do('a', 'me').alerts.some((x) => /삼성전자/.test(x.text)));
});

test('거래 시각이 그대로면(휴장) 아무 일도 하지 않는다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  quote(g, 100000, '2026-12-22T10:00:00');
  assert.equal(g.do('a', 'me').stocks.orders[0].state, 'wait');
  assert.equal(g.do('a', 'stock', { id: SAM }).history.length, 1);
});

test('주식이 나뉘면 가진 주식 수를 맞춘다', () => {
  const g = setup();
  g.do('a', 'order', { id: SAM, side: 'buy', qty: 1 });
  g.now = kst('2026-12-22T16:00:00'); quote(g, 100000, '2026-12-22T15:30:00');
  g.now = kst('2026-12-23T09:40:00'); quote(g, 20500, '2026-12-23T09:20:00', { prev: 20000 });
  const h = g.do('a', 'me').stocks.holdings[0];
  near(h.qty, 5);
  near(h.price, 20.5);
  near(g.do('a', 'stock', { id: SAM }).history[0].price, 20);
});

test('환율은 하루 한 번만 바뀐다', () => {
  const g = setup();
  const ko = (raw, time, fx) => applyQuotes(g, { fx, rows: [{ id: 'NYSE:KO', raw, time: kst(time), prev: null }] }, g.now);
  ko(100, '2026-12-22T10:10:00', 1400);
  near(g.do('a', 'stock', { id: 'NYSE:KO' }).price, 130);
  g.nextDay();
  ko(100, '2026-12-23T01:00:00', 1400);
  near(g.do('a', 'stock', { id: 'NYSE:KO' }).price, 140);
});
