// 텍사스 이코노미 API 서버 (Cloudflare Workers)
// 요청이 누구 것인지 확인하고, 밖에서 읽어 올 것(플래너 기록, 시세)을 읽어서 게임 세계(World)에 넘긴다.
import { isAdmin, verifyIdToken } from './auth.js';
import { fetchPrices } from './prices.js';
import { DAY } from '../../shared/time.js';

export { World } from './world.js';

const READS = ['me', 'world', 'cell', 'nation', 'ranking', 'clans', 'stock'];
// 플래너 사이트에서는 공부 시작과 끝 알리기, 계정 삭제만 부를 수 있게 열어 준다
const PLANNER_ORIGIN = 'https://planner.texaschess.kr';
const PLANNER_OPS = ['study', 'deleteAccount'];

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const worldOf = (env) => env.WORLD.get(env.WORLD.idFromName('korea'));

// 사용자 본인의 토큰으로 플래너 문서에서 최근 공부 기록만 꺼낸다 (플래너의 보안 규칙이 본인만 허용한다)
async function plannerLogs(uid, token, project) {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/planners/${encodeURIComponent(uid)}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`플래너 기록 ${res.status}`);
  const text = (await res.json()).fields?.data?.stringValue;
  const logs = text ? JSON.parse(text).timeLogs : [];
  return (Array.isArray(logs) ? logs : []).filter((l) => l && Number(l.end) >= Date.now() - 35 * DAY)
    .map((l) => ({ id: String(l.id), end: Number(l.end), segs: Array.isArray(l.segs) ? l.segs : [] }));
}

// 텍사스 랜드에서 가지고 있던 것. 본인 토큰으로 읽기만 한다. 랜드를 안 했으면 null
async function oldLand(env, token) {
  if (!env.LAND) return null;
  const res = await env.LAND.fetch('https://land.texaschess.kr/api/me', { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`랜드 기록 ${res.status}`);
  const me = await res.json();
  return { points: me.points, cells: me.cells };
}

async function handle(request, env, url, op) {
  if (!op || (request.method === 'GET' ? !READS.includes(op) : request.method !== 'POST' || READS.includes(op))) return json({ error: '없는 주소예요.' }, 404);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return json({ error: '로그인이 필요해요.' }, 401);

  // 내 컴퓨터에서 시험할 때만 로그인 없이 'dev:이름'이나 'dev:이름:이메일'로 들어올 수 있다
  const dev = env.DEV_AUTH === '1' && ['localhost', '127.0.0.1'].includes(url.hostname);
  let who;
  try {
    if (dev && token.startsWith('dev:')) { const [uid, email] = token.slice(4).split(':'); who = { uid, email }; } else who = await verifyIdToken(token, env.FIREBASE_PROJECT_ID);
  } catch (err) {
    console.error(err);
    return json({ error: '로그인을 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.' }, 503);
  }
  const { uid, email } = who || {};
  if (!uid) return json({ error: '로그인이 만료됐어요. 다시 로그인해 주세요.' }, 401);

  const sent = request.method === 'GET' ? Object.fromEntries(url.searchParams) : await request.json().catch(() => null);
  // 관리자인지는 구글이 확인한 이메일로만 정한다. 화면이 admin이라고 적어 보내도 여기서 덮어쓴다
  const body = { ...(sent && typeof sent === 'object' ? sent : {}), op, uid, admin: isAdmin(email, env.ADMIN_EMAILS) };
  if (!dev) {
    // 이 두 가지는 화면이 보낸 값을 믿지 않고 서버가 직접 읽는다
    delete body.logs;
    delete body.legacy;
    try {
      if (op === 'sync') body.logs = await plannerLogs(uid, token, env.FIREBASE_PROJECT_ID);
      if (op === 'register') body.legacy = await oldLand(env, token);
    } catch (err) {
      console.error(err);
      return json({ error: op === 'sync' ? '플래너 기록을 읽지 못했어요. 잠시 뒤에 다시 해 주세요.' : '텍사스 랜드 기록을 읽지 못했어요. 잠시 뒤에 다시 해 주세요.' }, 502);
    }
  }
  const r = await worldOf(env).play(body, dev && body.now ? Number(body.now) : undefined);
  return r.error ? json({ error: r.error }, r.status) : json(r.body);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const op = (/^\/api\/([A-Za-z]+)$/.exec(url.pathname) || [])[1];
    if (op === 'prices' && request.method === 'GET') return json(await worldOf(env).prices());
    if (op === 'notices' && request.method === 'GET') return json(await worldOf(env).site());
    if (!PLANNER_OPS.includes(op)) return handle(request, env, url, op);
    const res = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await handle(request, env, url, op);
    for (const [k, v] of Object.entries({ origin: PLANNER_ORIGIN, methods: 'POST', headers: 'authorization, content-type' })) res.headers.set(`access-control-allow-${k}`, v);
    return res;
  },

  // wrangler.toml에 적은 대로 20분마다 돈다. 정산을 먼저 끝내서, 시세를 못 받아도 게임은 멈추지 않는다
  async scheduled(event, env) {
    const now = event.scheduledTime;
    const due = await worldOf(env).settle(now);
    if (!due || !env.DATA_GO_KR_KEY) return;
    const rows = await fetchPrices(env.DATA_GO_KR_KEY.trim(), now);
    if (rows.length) await worldOf(env).quotes(rows, now);
  },
};
