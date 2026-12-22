// 실제 한국 주식 16종목(기획서 5장). 가격은 공공데이터포털의 전날 종가를 하루에 한 번 받는다.
import { DAY, HOUR, MINUTE } from './time.js';

export const STOCKS = [
  ['005930', '삼성전자'], ['000660', 'SK하이닉스'], ['373220', 'LG에너지솔루션'], ['207940', '삼성바이오로직스'],
  ['005380', '현대차'], ['000270', '기아'], ['068270', '셀트리온'], ['035420', 'NAVER'],
  ['035720', '카카오'], ['005490', 'POSCO홀딩스'], ['105560', 'KB금융'], ['066570', 'LG전자'],
  ['012450', '한화에어로스페이스'], ['352820', '하이브'], ['259960', '크래프톤'], ['069500', 'KODEX 200', true],
].map(([code, name, etf = false]) => ({ id: `KRX:${code}`, code, name, etf }));
const BY_ID = new Map(STOCKS.map((s) => [s.id, s]));
export const stockOf = (id) => BY_ID.get(id);

export const FEE = 0.003;
export const MAX_SHARE = 0.3; // 한 종목에 넣을 수 있는 돈: 국고 총액의 30%
export const ORDERS_PER_DAY = 20;

export const feeRate = (discount) => FEE * (1 - discount);
export const buyCost = (price, qty, fee) => price * qty * (1 + fee);
export const sellValue = (price, qty, fee) => price * qty * (1 - fee);
export const tdPrice = (won) => won / 1000; // 1 TD = 1,000원

// ---------- 종가가 정해지는 때와 들어오는 때 (한국 시간, 공휴일은 모른다) ----------

const KST = 9 * HOUR;
const CLOSE = 15 * HOUR + 30 * MINUTE; // 오후 3시 30분에 종가가 정해진다
const ARRIVE = 13 * HOUR; // 다음 평일 오후 1시가 지나면 공공데이터에 올라온다
const midnight = (ms) => Math.floor((ms + KST) / DAY) * DAY - KST;
const weekend = (ms) => [0, 6].includes(new Date(ms + KST).getUTCDay());

function weekday(ms, step) {
  let day = midnight(ms) + step * DAY;
  while (weekend(day)) day += step * DAY;
  return day;
}

// '20261222' → 그날 종가가 정해진 시각(ms)
export function closeTime(text) {
  const m = /^(\d{4})(\d\d)(\d\d)$/.exec(String(text ?? ''));
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) - KST + CLOSE : null;
}

// now에 주문하면 체결되는 종가
export function nextClose(now) {
  const today = midnight(now) + CLOSE;
  return !weekend(now) && now < today ? today : weekday(now, 1) + CLOSE;
}
// 그 종가가 우리에게 들어오는 시각
export const arrival = (close) => weekday(close, 1) + ARRIVE;

// now까지 들어와 있어야 하는 가장 새 종가
export function latestClose(now) {
  let close = weekday(now, -1) + CLOSE;
  while (arrival(close) > now) close = weekday(close, -1) + CLOSE;
  return close;
}

// ---------- 공공데이터포털 ----------

const API = 'https://apis.data.go.kr/1160100';
const MONTH = 35 * DAY; // 그래프에 그릴 만큼 한 번에 받는다

// 금융위원회 주식시세정보와 증권상품시세정보(ETF). 포털이 주는 인증키는 두 모양(Encoding, Decoding)이라 둘 다 받는다
export function priceUrl({ code, etf }, key, now) {
  const from = new Date(now + KST - MONTH).toISOString().slice(0, 10).replaceAll('-', '');
  const path = etf ? 'GetSecuritiesProductInfoService_V3/getETFPriceInfo_V3' : 'GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3';
  return `${API}/${path}?serviceKey=${key.includes('%') ? key : encodeURIComponent(key)}&resultType=json&numOfRows=100&pageNo=1&srtnCd=${code}&beginBasDt=${from}`;
}

const number = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

// 답 하나 → [{ id, raw: 종가(원), time, prev: 전날 종가(원) }]
export function parsePrices(answer) {
  const refused = answer.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (refused) throw new Error(`시세를 거절당했어요 (${refused.returnReasonCode} ${refused.errMsg})`);
  const { header, body } = answer.response || {};
  if (!header) throw new Error('시세 답의 모양이 달라요');
  if (header.resultCode !== '00') throw new Error(`시세 오류 (${header.resultCode} ${header.resultMsg})`);
  return [body?.items?.item || []].flat().flatMap((x) => {
    const id = `KRX:${x.srtnCd}`;
    const raw = number(x.clpr);
    const time = closeTime(x.basDt);
    const change = number(x.vs); // 전날 종가와의 차이
    return stockOf(id) && raw > 0 && time ? [{ id, raw, time, prev: change === null ? null : raw - change }] : [];
  });
}

// 우리가 저장해 둔 전날 종가(before)와 거래소가 말하는 전날 종가(now)가 크게 다르면 그 사이에 주식이 나뉜 것이다.
// 돌려주는 값만큼 가진 주식 수를 곱한다. 하루에 이만큼 움직이는 일은 없어서(하루 최대 30%) 1.5배를 기준으로 한다
export function splitRatio(before, now) {
  if (!(before > 0) || !(now > 0)) return 1;
  const r = before / now;
  if (r < 1.5 && r > 1 / 1.5) return 1;
  return r > 1 ? Math.round(r * 2) / 2 : 1 / (Math.round((1 / r) * 2) / 2);
}
