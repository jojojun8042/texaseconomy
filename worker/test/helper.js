// 서버 규칙을 진짜 SQLite로 시험하기 위한 도우미. Cloudflare의 저장소 대신 node의 SQLite를 쓴다.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { Game } from '../src/game.js';
import { decodeLand } from '../../shared/land.js';
import { gridDisk, gridDistance, latLngToCell } from '../../shared/hex.js';
import { landmarksNear } from '../../shared/landmarks.js';
import { DAY, HOUR } from '../../shared/time.js';

export { DAY, HOUR };
export const land = decodeLand(fs.readFileSync(new URL('../../shared/land.bin', import.meta.url)));
export const kst = (s) => Date.parse(`${s}+09:00`);
export const T0 = kst('2026-12-22T10:00:00'); // 화요일

export function newGame(opts = {}) {
  const db = new DatabaseSync(':memory:');
  const sql = (query, ...args) => {
    const st = db.prepare(query);
    return /^\s*(select|pragma|with)/i.test(query) ? st.all(...args) : (st.run(...args), []);
  };
  const g = new Game({ sql, exec: (s) => db.exec(s), atomic: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }, land, rand: () => 0, ...opts }, T0);
  g.now = T0;
  // 행동 하나를 한다. 시간은 g.now
  g.do = (uid, op, body = {}) => g.handle({ uid, op, ...body }, g.now);
  g.nation = (uid) => g.one('SELECT * FROM nations WHERE uid = ?', uid);
  g.set = (uid, o) => { for (const [k, v] of Object.entries(o)) g.run(`UPDATE nations SET ${k} = ? WHERE uid = ?`, typeof v === 'object' && v ? JSON.stringify(v) : v, uid); };
  // 다음 새벽 5시로 가서 정산한다
  g.nextDay = (n = 1) => {
    for (let i = 0; i < n; i++) {
      g.now = Math.floor((g.now - 20 * HOUR) / DAY) * DAY + DAY + 20 * HOUR; // 20시(UTC) = 새벽 5시(한국)
      g.catchUp(g.now);
    }
  };
  return g;
}

// 랜드마크 효과가 닿지 않고 둘레가 모두 육지인 곳
export const HOME = (() => {
  const c = latLngToCell(36.75, 128.35);
  return gridDisk(c, 25).find((x) => gridDisk(x, 6).every((y) => land.has(y) && !landmarksNear(y).length));
})();
export const step = (n, from = HOME) => { const [q, r] = from.split('_').map(Number); return `${q + n}_${r}`; };
export const ring = (cell, d) => gridDisk(cell, d).filter((c) => gridDistance(c, cell) === d);

export function join(g, uid, cell, nick = `${uid}_나라`) {
  g.do(uid, 'register', { nick });
  if (cell) g.do(uid, 'capital', { cell });
}
// 칸을 그냥 준다 (돈을 쓰지 않는 시험 준비)
export const give = (g, uid, ...cells) => { for (const c of cells) g.run('INSERT INTO cells (cell, owner) VALUES (?, ?)', c, uid); };
export const fails = (fn, re) => {
  let msg = null;
  try { fn(); } catch (e) { msg = e.message; if (!e.status) throw e; }
  if (msg === null) throw new Error(`막아야 하는데 됐어요 (${re})`);
  if (!re.test(msg)) throw new Error(`다른 이유로 막혔어요: ${msg}`);
};
