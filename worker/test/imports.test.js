import test from 'node:test';
import assert from 'node:assert/strict';
// 파일들이 서로를 불러오기 때문에, 어느 파일부터 읽어도 모든 요청이 살아 있는지 본다 (배포할 때는 stocks.js가 먼저 읽힌다)
import { applyQuotes } from '../src/stocks.js';
import { fails, HOME, join, newGame } from './helper.js';

test('주식 파일을 먼저 불러와도 주문할 수 있다', () => {
  assert.equal(typeof applyQuotes, 'function');
  const g = newGame();
  join(g, 'a', HOME);
  fails(() => g.do('a', 'order', { id: 'KRX:005930', side: 'buy', qty: 1 }), /시세/);
});
