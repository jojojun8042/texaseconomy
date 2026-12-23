import { auth, DEV_SKIP, DEV_UID } from './firebase.js';

const READS = ['me', 'world', 'cell', 'nation', 'ranking', 'clans', 'stock'];

async function token() {
  if (DEV_UID) return `dev:${DEV_UID}`;
  if (!auth.currentUser) throw new Error('로그인이 필요해요.');
  return auth.currentUser.getIdToken();
}

// 서버에 요청 하나를 보낸다. api('buyLand', { cell })처럼 쓴다. 안 되면 그대로 보여 줄 수 있는 말로 알려 준다
export async function api(op, body = {}) {
  if (DEV_SKIP) body = { ...body, now: Date.now() + DEV_SKIP };
  const read = READS.includes(op);
  const headers = { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' };
  let res;
  try {
    res = await fetch(`/api/${op}${read ? `?${new URLSearchParams(body)}` : ''}`, read ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(json?.error || `서버에서 문제가 생겼어요 (${res.status}).`);
  return json;
}
