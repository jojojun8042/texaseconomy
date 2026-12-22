// 게임 세계를 맡는 Durable Object. 규칙은 모두 game.js에 있고, 여기서는 Cloudflare의 저장소만 이어 준다.
import { DurableObject } from 'cloudflare:workers';
import landFile from '../../shared/land.bin';
import { decodeLand } from '../../shared/land.js';
import { Game } from './game.js';
import { applyQuotes, priceStatus, pricesDue } from './stocks.js';

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const store = ctx.storage;
    this.game = new Game({
      sql: (query, ...args) => store.sql.exec(query, ...args).toArray(),
      exec: (statements) => store.sql.exec(statements),
      atomic: (fn) => store.transactionSync(fn),
      land: decodeLand(landFile),
      verifyFrom: env.VERIFY_FROM ? Date.parse(env.VERIFY_FROM) : Infinity,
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
}
