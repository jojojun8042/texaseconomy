// 게임 세계 하나. 모든 행동이 여기를 차례로 지나가서, 두 사람이 같은 땅을 동시에 사도 꼬이지 않는다.
// 저장소는 밖에서 받는다. 운영에서는 Cloudflare Durable Object, 시험에서는 node의 SQLite다.
import { josa } from '../../shared/josa.js';
import { ADDED, SCHEMA } from './schema.js';
import { rulesAt } from '../../shared/rules.js';
import { boostAt } from '../../shared/events.js';
import { DAY, dayStart, koreanTime } from '../../shared/time.js';
import * as nation from './nation.js';
import * as lands from './lands.js';
import * as bank from './bank.js';
import * as diplomacy from './diplomacy.js';
import * as wars from './wars.js';
import * as stocks from './stocks.js';
import * as clans from './clans.js';
import * as ranking from './ranking.js';
import * as ports from './ports.js';
import * as admin from './admin.js';
import * as adminDeals from './adminDeals.js';
import * as adminSite from './adminSite.js';
import * as play from './play.js';
import { effectsOf, settleDay } from './settle.js';

// 플레이어에게 그대로 보여 줘도 되는 오류
export class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const fail = (message, status) => { throw new GameError(message, status); };

// 파일들이 서로를 불러와서, 모두 읽힌 다음인 첫 요청 때 모은다
let OPS = null;
const allOps = () => (OPS ||= { ...nation.ops, ...lands.ops, ...bank.ops, ...diplomacy.ops, ...wars.ops, ...stocks.ops, ...clans.ops, ...ranking.ops, ...ports.ops, ...admin.ops, ...adminDeals.ops, ...adminSite.ops, ...play.ops });
const isAdminOp = (op) => [admin, adminDeals, adminSite].some((m) => Object.hasOwn(m.ops, op));
// 내 정보를 통째로 다시 돌려주지 않아도 되는 요청
const READS = new Set(['me', 'world', 'cell', 'nation', 'ranking', 'stock', 'preview', 'study', 'deleteAccount']);

export class Game {
  // store: { sql(질의, ...값) → 줄 목록, exec(여러 문장), atomic(함수) }
  // limitsFrom: 이용약관에 회수와 정지가 들어가는 때, namesFrom: 개인정보처리방침에 관리자 기록이 들어가는 때,
  // dealsFrom: 이용약관에 조약과 전쟁 등을 고치는 일이 들어가는 때, othersFrom: 처리방침에 관련된 다른 나라의 기록이 들어가는 때,
  // playFrom: 처리방침에 연속 출석과 친구 초대가 들어가는 때
  constructor({ sql, exec, atomic, land, rand = Math.random, verifyFrom = Infinity, limitsFrom = Infinity, namesFrom = Infinity, dealsFrom = Infinity, othersFrom = namesFrom, playFrom = Infinity }, now) {
    Object.assign(this, { sql, atomic, land, rand, verifyFrom, limitsFrom, namesFrom, dealsFrom, othersFrom, playFrom });
    exec(SCHEMA);
    for (const [table, column, type] of ADDED) if (!this.all(`PRAGMA table_info(${table})`).some((c) => c.name === column)) exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    if (!this.meta('settled')) this.setMeta('settled', dayStart(now));
    this.useRules(now);
  }

  all(query, ...args) { return this.sql(query, ...args); }
  one(query, ...args) { return this.sql(query, ...args)[0] || null; }
  run(query, ...args) { this.sql(query, ...args); }

  meta(k) {
    const r = this.one('SELECT v FROM meta WHERE k = ?', k);
    return r ? r.v : null;
  }
  setMeta(k, v) { this.run('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, String(v)); }

  // 지도에 보이는 것이 바뀌면 번호를 올린다. 화면은 이 번호가 그대로면 지도를 다시 받지 않는다
  bump() { this.setMeta('version', Number(this.meta('version') || 0) + 1); }

  // ---------- 관리자가 정하는 것 ----------

  // 규칙 숫자를 바꾼 목록 [{ id, from, set }]. rules는 지금 쓰는 숫자들이다
  changes() { return JSON.parse(this.meta('rules') || '[]'); }
  useRules(at) {
    this.rules = rulesAt(this.changes(), at);
    this.boost = boostAt(this.events(), at);
  }

  // 관리자가 연 이벤트 [{ id, kind, from, until }]. boost는 지금 하고 있는 이벤트가 수입에 곱하는 값들이다
  events() { return JSON.parse(this.meta('events') || '[]'); }

  // 하고 있거나 하기로 한 점검 { from, until, reason }. 끝나는 시각이 지나면 없는 것으로 친다
  pause(now) {
    const p = JSON.parse(this.meta('pause') || 'null');
    return p && now < p.until ? p : null;
  }
  paused(now) {
    const p = this.pause(now);
    return p && now >= p.from ? p : null;
  }

  // 로그인하지 않아도 볼 수 있는 것
  site(now) { return { notices: adminSite.posted(this, now), pause: this.pause(now) }; }

  // 밀린 새벽 5시 정산을 하루씩 모두 한다. 끝난 날의 일이라 그날의 숫자를 쓴다. 점검하는 동안에는 기다린다
  catchUp(now) {
    if (this.paused(now)) { this.useRules(now); return; }
    for (let next = Number(this.meta('settled')) + DAY; next <= now; next += DAY) {
      this.useRules(next - 1);
      settleDay(this, next);
      this.setMeta('settled', next);
    }
    this.useRules(now);
    admin.dropBars(this, now);
  }

  handle(body, now) {
    const op = Object.hasOwn(allOps(), body.op) ? OPS[body.op] : fail('알 수 없는 요청이에요.');
    if (typeof body.uid !== 'string' || !body.uid) fail('로그인이 필요해요.', 401);
    if (isAdminOp(body.op)) {
      if (body.admin !== true) fail('관리자만 할 수 있어요.', 403);
    } else if (!READS.has(body.op) && !['seenAlerts', 'tutorialDone'].includes(body.op)) { // 정지되거나 점검 중이어도 보기와 기록 삭제는 할 수 있다
      admin.checkSuspended(this, body.uid, now);
      const p = this.paused(now);
      if (p) fail(`점검 중이라 지금은 할 수 없어요. ${koreanTime(p.until)}에 끝날 예정이에요. 이유: ${p.reason}`, 503);
    }
    return this.atomic(() => {
      this.catchUp(now);
      const extra = op(this, body.uid, body, now);
      return READS.has(body.op) || isAdminOp(body.op) ? extra : { ...nation.ops.me(this, body.uid, body, now), ...extra };
    });
  }

  // ---------- 나라 ----------

  nation(uid) { return this.one('SELECT * FROM nations WHERE uid = ?', uid); }

  // 이름을 정한 나라
  named(uid) { return this.nation(uid) || fail('먼저 이름을 정해 주세요.', 403); }

  // 수도까지 정해서 게임 중인 나라
  started(uid) {
    const n = this.named(uid);
    return n.capital ? n : fail('먼저 지도에서 수도를 정해 주세요.', 403);
  }

  // 상대 나라
  other(uid, id) {
    const n = this.nation(String(id || ''));
    if (!n || !n.capital) fail('그런 나라가 없어요.');
    if (n.uid === uid) fail('내 나라에는 할 수 없어요.');
    return n;
  }

  // 지금 받는 랜드마크 효과
  effects(uid, now) { return effectsOf(this, uid, now); }

  // 국고에 돈을 넣는다(+), 뺀다(-)
  pay(uid, delta, reason, now) {
    if (!delta) return;
    const balance = Math.max(0, this.nation(uid).treasury + delta);
    this.run('UPDATE nations SET treasury = ? WHERE uid = ?', balance, uid);
    this.run('INSERT INTO ledger (uid, at, delta, reason, balance) VALUES (?, ?, ?, ?, ?)', uid, now, delta, reason, balance);
  }

  // 돈이 있는지 확인하고 쓴다
  spend(uid, cost, reason, now) {
    if (this.nation(uid).treasury < cost - 1e-6) fail(`국고가 부족해요. ${Math.ceil(cost).toLocaleString('en-US')} TD가 필요해요.`);
    this.pay(uid, -cost, reason, now);
  }

  alert(uid, kind, text, now, cell = null) {
    this.run('INSERT INTO alerts (uid, at, kind, text, cell) VALUES (?, ?, ?, ?, ?)', uid, now, kind, text, cell);
  }

  nick(uid) {
    const n = this.nation(uid);
    return n ? n.nick : '사라진 나라';
  }
}

// ---------- 요청 값 확인 ----------

export const integer = (v, name, min, max) => {
  const n = typeof v === 'number' ? v : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : fail(`${josa(name, '은', '는')} ${min.toLocaleString('en-US')}~${max.toLocaleString('en-US')} 사이의 정수로 적어 주세요.`);
};
// 돈은 소수점 둘째 자리까지
export const money = (v, name = '금액', max = 1e9) => {
  const n = typeof v === 'number' ? Math.round(v * 100) / 100 : NaN;
  return n > 0 && n <= max ? n : fail(`${name}을 0보다 큰 숫자로 적어 주세요.`);
};
export const cellList = (v, max = 50) => (Array.isArray(v) && v.length <= max ? [...new Set(v.map(String))] : fail('칸 목록이 올바르지 않아요.'));
