// 실제 주식 32종목(기획서 5장). 시세는 구글 시트를 CSV로 받아서 읽는다.
import { HOUR, MINUTE } from './time.js';

const KR = [
  ['KRX:005930', '삼성전자'], ['KRX:000660', 'SK하이닉스'], ['KRX:373220', 'LG에너지솔루션'], ['KRX:207940', '삼성바이오로직스'],
  ['KRX:005380', '현대차'], ['KRX:000270', '기아'], ['KRX:068270', '셀트리온'], ['KRX:035420', 'NAVER'],
  ['KRX:035720', '카카오'], ['KRX:005490', 'POSCO홀딩스'], ['KRX:105560', 'KB금융'], ['KRX:066570', 'LG전자'],
  ['KRX:012450', '한화에어로스페이스'], ['KRX:352820', '하이브'], ['KRX:259960', '크래프톤'], ['KRX:069500', 'KODEX 200'],
];
const US = [
  ['NASDAQ:AAPL', '애플'], ['NASDAQ:MSFT', '마이크로소프트'], ['NASDAQ:NVDA', '엔비디아'], ['NASDAQ:GOOGL', '알파벳(구글)'],
  ['NASDAQ:AMZN', '아마존'], ['NASDAQ:META', '메타'], ['NASDAQ:TSLA', '테슬라'], ['NASDAQ:NFLX', '넷플릭스'],
  ['NASDAQ:AMD', 'AMD'], ['NYSE:KO', '코카콜라'], ['NYSE:NKE', '나이키'], ['NYSE:DIS', '디즈니'],
  ['NYSE:MCD', '맥도날드'], ['NASDAQ:SBUX', '스타벅스'], ['NYSE:JPM', 'JP모건'], ['NYSEARCA:SPY', 'SPY'],
];
export const STOCKS = [
  ...KR.map(([id, name]) => ({ id, name, market: 'KR' })),
  ...US.map(([id, name]) => ({ id, name, market: 'US' })),
];
const BY_ID = new Map(STOCKS.map((s) => [s.id, s]));
export const stockOf = (id) => BY_ID.get(id);

export const FEE = 0.003;
export const MAX_SHARE = 0.3; // 한 종목에 넣을 수 있는 돈: 국고 총액의 30%
export const ORDERS_PER_DAY = 20;

export const feeRate = (discount) => FEE * (1 - discount);
export const buyCost = (price, qty, fee) => price * qty * (1 + fee);
export const sellValue = (price, qty, fee) => price * qty * (1 - fee);

// 실제 가격 → TD (1 TD = 1,000원)
export function tdPrice(market, raw, fx) {
  if (market === 'KR') return raw / 1000;
  return fx > 0 ? (raw * fx) / 1000 : null;
}

// ---------- 거래소 시각 ----------

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});
const parts = (ms) => Object.fromEntries(NY.formatToParts(ms).map((p) => [p.type, p.value]));

// 그 순간 거래소의 시계가 세계 표준시보다 얼마나 앞서 있는지(ms)
function offsetOf(market, ms) {
  if (market === 'KR') return 9 * HOUR;
  const p = parts(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// 시트의 '2026-12-22 15:30:09'(거래소 현지 시각) → ms
export function parseTradeTime(market, text) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(String(text || '').trim());
  if (!m) return null;
  const local = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return local - offsetOf(market, local - offsetOf(market, local));
}

const HOURS = { KR: [9 * 60, 15 * 60 + 30], US: [9 * 60 + 30, 16 * 60] };

// extra: 장이 닫힌 뒤에도 늦게 오는 마지막 시세를 받으려고 더 기다리는 시간
export function marketOpen(market, ms, extra = 0) {
  const local = new Date(ms + offsetOf(market, ms));
  const dow = local.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minutes >= HOURS[market][0] && minutes <= HOURS[market][1] + extra / MINUTE;
}

export const nextOpenText = (market) => (market === 'KR' ? '평일 09:00~15:30' : '평일 23:30~06:00 (서머타임에는 22:30~05:00)');

// ---------- 시트 읽기 ----------

function csvLine(line) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { out.push(cell); cell = ''; } else cell += ch;
  }
  return [...out, cell];
}
const number = (s) => {
  const n = Number(String(s ?? '').replace(/,/g, ''));
  return s && n > 0 ? n : null;
};

// 열 순서: ticker, name, price, tradetime, datadelay, closeyest
export function parseQuotes(csv) {
  const out = { fx: null, rows: [] };
  for (const line of String(csv).split(/\r?\n/)) {
    const [id, , price, time, , prev] = csvLine(line);
    if (id === 'CURRENCY:USDKRW') out.fx = number(price);
    const stock = stockOf(id);
    if (!stock) continue;
    const raw = number(price);
    const at = parseTradeTime(stock.market, time);
    if (raw && at) out.rows.push({ id, raw, time: at, prev: number(prev) });
  }
  return out;
}

// 우리가 저장해 둔 전날 종가(before)와 시트가 말하는 전날 종가(now)가 크게 다르면 그 사이에 주식이 나뉜 것이다.
// 돌려주는 값만큼 가진 주식 수를 곱한다. 하루에 이만큼 움직이는 일은 거의 없어서 1.5배를 기준으로 한다
export function splitRatio(before, now) {
  if (!(before > 0) || !(now > 0)) return 1;
  const r = before / now;
  if (r < 1.5 && r > 1 / 1.5) return 1;
  return r > 1 ? Math.round(r * 2) / 2 : 1 / (Math.round((1 / r) * 2) / 2);
}
