import test from 'node:test';
import assert from 'node:assert/strict';
import { FEE, STOCKS, buyCost, marketOpen, parseQuotes, parseTradeTime, sellValue, splitRatio, tdPrice, feeRate, nextOpenText } from './stocks.js';

const kst = (s) => Date.parse(`${s}+09:00`);
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('한국 16종목, 미국 16종목이다', () => {
  assert.equal(STOCKS.filter((s) => s.market === 'KR').length, 16);
  assert.equal(STOCKS.filter((s) => s.market === 'US').length, 16);
  assert.equal(new Set(STOCKS.map((s) => s.id)).size, 32);
});

test('원 ÷ 1,000, 달러는 환율을 곱해 TD로 바꾼다', () => {
  near(tdPrice('KR', 178900, 1342), 178.9);
  near(tdPrice('US', 342.01, 1341.955), (342.01 * 1341.955) / 1000);
  assert.equal(tdPrice('US', 342.01, 0), null, '환율이 없으면 값을 모른다');
});

test('거래 시각은 거래소가 있는 곳의 시각으로 읽는다', () => {
  assert.equal(parseTradeTime('KR', '2026-12-22 15:30:09'), kst('2026-12-22T15:30:09'));
  assert.equal(parseTradeTime('US', '2026-12-21 16:00:01'), kst('2026-12-22T06:00:01'), '겨울은 14시간 차이');
  assert.equal(parseTradeTime('US', '2026-07-21 16:00:00'), kst('2026-07-22T05:00:00'), '여름은 13시간 차이');
  assert.equal(parseTradeTime('KR', ''), null);
  assert.equal(parseTradeTime('KR', '#N/A'), null);
});

test('장이 열린 시간을 안다', () => {
  assert.equal(marketOpen('KR', kst('2026-12-22T09:00:00')), true);
  assert.equal(marketOpen('KR', kst('2026-12-22T15:29:00')), true);
  assert.equal(marketOpen('KR', kst('2026-12-22T15:31:00')), false);
  assert.equal(marketOpen('KR', kst('2026-12-26T10:00:00')), false, '토요일');
  assert.equal(marketOpen('US', kst('2026-12-22T23:30:00')), true);
  assert.equal(marketOpen('US', kst('2026-12-22T23:00:00')), false);
  assert.equal(marketOpen('US', kst('2026-12-26T05:00:00')), true, '미국은 아직 금요일');
  assert.equal(marketOpen('US', kst('2026-12-27T00:00:00')), false, '미국 토요일');
  assert.equal(marketOpen('US', kst('2026-07-21T22:30:00')), true, '서머타임');
});

test('구글 시트 CSV를 읽는다', () => {
  const csv = 'ticker,name,price,tradetime,datadelay,closeyest\r\nKRX:005930,삼성전자,178900,2026-12-22 15:30:09,20,177000\r\n"NYSE:KO","코카콜라","1,092.78",2026-12-21 16:00:03,0,92\r\nKRX:000660,SK하이닉스,,,,\r\nNASDAQ:XXXX,모름,3,2026-12-21 16:00:03,0,3\r\nCURRENCY:USDKRW,원달러 환율,1341.955,,,\r\n';
  const q = parseQuotes(csv);
  assert.equal(q.fx, 1341.955);
  assert.equal(q.rows.length, 2, '값이 없거나 모르는 종목은 뺀다');
  assert.deepEqual(q.rows[0], { id: 'KRX:005930', raw: 178900, time: kst('2026-12-22T15:30:09'), prev: 177000 });
  assert.equal(q.rows[1].raw, 1092.78);
  assert.deepEqual(parseQuotes('<html>로그인</html>'), { fx: null, rows: [] });
});

test('수수료는 0.3%이고 한국거래소 가까이면 깎인다', () => {
  assert.equal(FEE, 0.003);
  near(feeRate(0), 0.003);
  near(feeRate(0.5), 0.0015);
  near(buyCost(100, 2, 0.003), 200.6);
  near(sellValue(100, 2, 0.003), 199.4);
});

test('전날 종가가 갑자기 몇 분의 일이 됐으면 주식 분할로 본다', () => {
  near(splitRatio(500000, 100000), 5);
  near(splitRatio(1000, 501), 2, 0.01);
  near(splitRatio(100, 1000), 0.1);
  assert.equal(splitRatio(100, 80), 1);
  assert.equal(splitRatio(100, 100), 1);
  assert.equal(splitRatio(100, null), 1);
});

test('장이 닫혀 있으면 언제 열리는지 알려준다', () => {
  assert.equal(nextOpenText('KR'), '평일 09:00~15:30');
});
