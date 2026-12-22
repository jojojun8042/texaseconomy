// 공공데이터포털에서 16종목의 종가를 받아 온다
import { parsePrices, priceUrl, STOCKS } from '../../shared/stocks.js';

export async function fetchPrices(key, now, get = fetch) {
  const rows = [];
  // 포털이 1초에 받아 주는 횟수가 정해져 있어서 한꺼번에 묻지 않고 하나씩 묻는다
  for (const s of STOCKS) {
    try {
      const res = await get(priceUrl(s, key, now));
      if (!res.ok) throw new Error(`응답 ${res.status}`);
      rows.push(...parsePrices(await res.json()));
    } catch (err) {
      // 한 종목이 실패해도 나머지는 쓴다. 오류 문구에 주소가 들어 있을 수 있어서 인증키는 지우고 남긴다
      console.error(`${s.name} 시세:`, String(err.message).replaceAll(encodeURIComponent(key), '***').replaceAll(key, '***'));
    }
  }
  return rows;
}
