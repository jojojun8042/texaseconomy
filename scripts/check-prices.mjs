// 인증키로 16종목의 종가가 다 나오는지 본다: DATA_GO_KR_KEY=... node scripts/check-prices.mjs
import { fetchPrices } from '../worker/src/prices.js';
import { STOCKS } from '../shared/stocks.js';

const rows = await fetchPrices(process.env.DATA_GO_KR_KEY.trim(), Date.now());
for (const s of STOCKS) {
  const mine = rows.filter((r) => r.id === s.id).sort((a, b) => b.time - a.time);
  console.log(`${s.name}: ${mine.length ? `${mine.length}일치, 가장 새 종가 ${new Date(mine[0].time).toISOString().slice(0, 10)}` : '없음'}`);
}
