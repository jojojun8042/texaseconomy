import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPrices } from '../src/prices.js';
import { kst } from './helper.js';

const NOW = kst('2026-12-23T13:00:00');
const answer = (code) => Response.json({ response: { header: { resultCode: '00' }, body: { items: { item: [{ basDt: '20261222', srtnCd: code, clpr: '1000', vs: '0' }] } } } });

test('16종목을 하나씩 물어보고 모은다', async () => {
  const asked = [];
  const rows = await fetchPrices('key', NOW, async (url) => { const u = new URL(url); asked.push(u.pathname); return answer(u.searchParams.get('srtnCd')); });
  assert.equal(rows.length, 16);
  assert.equal(asked.filter((p) => p.includes('getETFPriceInfo_V3')).length, 1);
});

test('한 종목이 실패해도 나머지는 받고, 인증키는 기록에 남기지 않는다', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...a) => logged.push(a.join(' ')));
  const rows = await fetchPrices('비밀키', NOW, async (url) => {
    const u = new URL(url);
    if (u.pathname.includes('ETF')) return new Response('Forbidden', { status: 403 });
    if (u.searchParams.get('srtnCd') === '005930') throw new Error(`연결 실패 ${url}`);
    return answer(u.searchParams.get('srtnCd'));
  });
  assert.equal(rows.length, 14);
  assert.equal(logged.length, 2);
  assert.ok(logged.every((l) => !l.includes('비밀키') && !l.includes(encodeURIComponent('비밀키'))));
  assert.ok(logged.some((l) => /KODEX 200.*403/.test(l)));
});
