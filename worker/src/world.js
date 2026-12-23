// 게임 세계를 맡는 Durable Object. 규칙은 모두 game.js에 있고, 여기서는 Cloudflare의 저장소만 이어 준다.
import { DurableObject } from 'cloudflare:workers';
import landFile from '../../shared/land.bin';
import { decodeLand } from '../../shared/land.js';
import { Game } from './game.js';
import { applyQuotes, priceStatus, pricesDue } from './stocks.js';

// 약관의 회수와 정지는 공지하고 꽉 찬 30일 뒤, 기록에 나라를 남기는 것은 꽉 찬 7일 뒤부터 (공지일 2026년 12월 22일)
const LIMITS_FROM = Date.parse('2027-01-22T00:00:00+09:00');
const NAMES_FROM = Date.parse('2026-12-30T00:00:00+09:00');
// 조약과 전쟁 등의 조정(약관 제15조)과, 관련된 나라까지 기록하는 것도 같은 방법으로 센다 (공지일 2026년 12월 23일)
const DEALS_FROM = Date.parse('2027-01-23T00:00:00+09:00');
const OTHERS_FROM = Date.parse('2026-12-31T00:00:00+09:00');
// 이때부터 타이머로 확인된 공부만 돈으로 친다. 저장소 Variables에 VERIFY_FROM을 적으면 그 시각이 앞선다
const VERIFY_FROM = Date.parse('2026-12-30T05:00:00+09:00');

// 연속 출석과 친구 초대에 쓰는 정보를 처리방침에 넣는 것 (공지일 2026년 12월 23일). 새벽 5시에 날이 바뀌므로 출석은 31일 새벽 5시부터 센다
const PLAY_FROM = Date.parse('2026-12-31T00:00:00+09:00');

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const store = ctx.storage;
    this.game = new Game({
      sql: (query, ...args) => store.sql.exec(query, ...args).toArray(),
      exec: (statements) => store.sql.exec(statements),
      atomic: (fn) => store.transactionSync(fn),
      land: decodeLand(landFile),
      verifyFrom: Date.parse(env.VERIFY_FROM) || VERIFY_FROM, // 비어 있거나 잘못 적었으면 위의 시각을 쓴다
      limitsFrom: LIMITS_FROM, namesFrom: NAMES_FROM, dealsFrom: DEALS_FROM, othersFrom: OTHERS_FROM, playFrom: PLAY_FROM,
    }, Date.now());
  }

  // 플레이어의 요청 하나. 규칙에 어긋나면 { error, status }를 돌려준다
  play(body, now = Date.now()) {
    try {
      return { body: this.game.handle(body, now) };
    } catch (err) {
      if (err.status) return { error: err.message, status: err.status };
      console.error(body.op, err);
      return { error: '서버에서 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.', status: 500 };
    }
  }

  // 20분마다: 밀린 정산을 하고, 종가를 새로 물어볼 때인지 알려준다
  settle(now = Date.now()) {
    this.game.atomic(() => this.game.catchUp(now));
    return pricesDue(this.game, now);
  }

  quotes(rows, now = Date.now()) {
    this.game.atomic(() => applyQuotes(this.game, rows, now));
  }

  prices() { return priceStatus(this.game); }

  site() { return this.game.site(Date.now()); }
}
