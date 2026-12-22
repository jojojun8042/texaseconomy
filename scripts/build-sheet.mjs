// 시세 시트(구글 스프레드시트에 올릴 CSV)를 만든다: node scripts/build-sheet.mjs
import fs from 'node:fs';
import { STOCKS } from '../shared/stocks.js';

const q = (s) => `"${s.replace(/"/g, '""')}"`;
const lines = [['ticker', 'name', 'price', 'tradetime', 'datadelay', 'closeyest']];
STOCKS.forEach((s, i) => {
  const get = (what) => `GOOGLEFINANCE(A${i + 2},"${what}")`;
  lines.push([s.id, s.name, `=IFERROR(${get('price')},"")`, `=IFERROR(TEXT(${get('tradetime')},"yyyy-mm-dd hh:mm:ss"),"")`, `=IFERROR(${get('datadelay')},"")`, `=IFERROR(${get('closeyest')},"")`]);
});
lines.push(['CURRENCY:USDKRW', '원달러 환율', `=IFERROR(GOOGLEFINANCE(A${lines.length + 1}),"")`, '', '', '']);
fs.writeFileSync(new URL('../sheet/quotes.csv', import.meta.url), `${lines.map((l) => l.map(q).join(',')).join('\n')}\n`);
