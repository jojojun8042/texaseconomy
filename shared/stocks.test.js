import test from 'node:test';
import assert from 'node:assert/strict';
import { arrival, buyCost, closeTime, feeRate, latestClose, nextClose, parsePrices, priceUrl, sellValue, splitRatio, STOCKS, tdPrice } from './stocks.js';
import { RULES } from './rules.js';

const kst = (s) => Date.parse(`${s}+09:00`);
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('한국 16종목이고 그중 하나는 ETF다', () => {
  assert.equal(STOCKS.length, 16);
  assert.equal(new Set(STOCKS.map((s) => s.id)).size, 16);
  assert.ok(STOCKS.every((s) => /^KRX:\d{6}$/.test(s.id)));
  assert.deepEqual(STOCKS.filter((s) => s.etf).map((s) => s.name), ['KODEX 200']);
});

test('1,000원이 1 TD다', () => near(tdPrice(178900), 178.9));

test('종가는 그날 오후 3시 30분의 값이다', () => {
  assert.equal(closeTime('20261222'), kst('2026-12-22T15:30:00'));
  assert.equal(closeTime('2026-12-22'), null);
  assert.equal(closeTime(undefined), null);
});

test('지금 주문하면 어느 날 종가로 체결되는지 안다', () => {
  assert.equal(nextClose(kst('2026-12-22T10:00:00')), kst('2026-12-22T15:30:00'));
  assert.equal(nextClose(kst('2026-12-22T15:29:59')), kst('2026-12-22T15:30:00'));
  assert.equal(nextClose(kst('2026-12-22T15:30:00')), kst('2026-12-23T15:30:00'), '종가가 정해진 뒤에는 다음 날 종가');
  assert.equal(nextClose(kst('2026-12-25T18:00:00')), kst('2026-12-28T15:30:00'), '금요일 저녁은 월요일');
  assert.equal(nextClose(kst('2026-12-27T01:00:00')), kst('2026-12-28T15:30:00'), '일요일');
});

test('종가는 다음 평일 오후 1시부터 들어온다', () => {
  assert.equal(arrival(kst('2026-12-22T15:30:00')), kst('2026-12-23T13:00:00'));
  assert.equal(arrival(kst('2026-12-25T15:30:00')), kst('2026-12-28T13:00:00'), '금요일 종가는 월요일');
});

test('지금 들어와 있어야 할 가장 새 종가를 안다', () => {
  assert.equal(latestClose(kst('2026-12-23T12:59:00')), kst('2026-12-21T15:30:00'));
  assert.equal(latestClose(kst('2026-12-23T13:00:00')), kst('2026-12-22T15:30:00'));
  assert.equal(latestClose(kst('2026-12-27T20:00:00')), kst('2026-12-24T15:30:00'), '일요일에는 아직 목요일 종가');
  assert.equal(latestClose(kst('2026-12-28T13:00:00')), kst('2026-12-25T15:30:00'));
});

const reply = (item, code = '00') => ({ response: { header: { resultCode: code, resultMsg: code === '00' ? 'NORMAL SERVICE.' : '점검 중' }, body: { numOfRows: 100, pageNo: 1, totalCount: 1, items: item === null ? '' : { item } } } });

test('공공데이터의 답에서 날짜, 종가, 전날 종가를 읽는다', () => {
  const rows = parsePrices(reply([
    { basDt: '20261222', srtnCd: '005930', itmsNm: '삼성전자', clpr: '111500', vs: '1500', fltRt: '1.36' },
    { basDt: '20261221', srtnCd: '005930', itmsNm: '삼성전자', clpr: '110000', vs: '-500', fltRt: '-.45' },
    { basDt: '20261222', srtnCd: '999999', itmsNm: '모르는 회사', clpr: '10', vs: '0' },
    { basDt: '20261222', srtnCd: '000660', clpr: '0', vs: '0' },
    { basDt: '', srtnCd: '000660', clpr: '500', vs: '0' },
  ]));
  assert.deepEqual(rows, [
    { id: 'KRX:005930', raw: 111500, time: kst('2026-12-22T15:30:00'), prev: 110000 },
    { id: 'KRX:005930', raw: 110000, time: kst('2026-12-21T15:30:00'), prev: 110500 },
  ]);
  assert.equal(parsePrices(reply({ basDt: '20261222', srtnCd: '069500', clpr: 41000, vs: 0 })).length, 1, '하나뿐이면 목록이 아닐 수 있다');
  assert.deepEqual(parsePrices(reply(null)), []);
  assert.equal(parsePrices(reply({ basDt: '20261222', srtnCd: '069500', clpr: 41000 }))[0].prev, null, '대비가 없으면 전날 종가를 모른다');
});

test('오류 답이면 이유를 알리고 멈춘다', () => {
  assert.throws(() => parsePrices(reply(null, '99')), /99/);
  assert.throws(() => parsePrices({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE_KEY_IS_NULL', returnReasonCode: '20' } } }), /20/);
  assert.throws(() => parsePrices({}), /답/);
});

test('주식과 ETF는 다른 주소에 묻고, 인증키는 어느 쪽 모양이든 한 번만 바꿔 적는다', () => {
  const now = kst('2026-12-23T13:00:00');
  const sam = new URL(priceUrl(STOCKS[0], 'a+b/c==', now));
  assert.match(sam.pathname, /GetStockSecuritiesInfoService_V3\/getStockPriceInfo_V3$/);
  assert.equal(sam.searchParams.get('serviceKey'), 'a+b/c==');
  assert.equal(sam.searchParams.get('srtnCd'), '005930');
  assert.equal(sam.searchParams.get('beginBasDt'), '20261118');
  assert.equal(sam.searchParams.get('resultType'), 'json');
  const etf = new URL(priceUrl(STOCKS.find((s) => s.etf), 'a%2Bb%2Fc%3D%3D', now));
  assert.match(etf.pathname, /GetSecuritiesProductInfoService_V3\/getETFPriceInfo_V3$/);
  assert.equal(etf.searchParams.get('serviceKey'), 'a+b/c==');
});

test('수수료는 0.3%이고 한국거래소 가까이면 깎인다', () => {
  near(feeRate(0, RULES), 0.003);
  near(feeRate(0.5, RULES), 0.0015);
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
