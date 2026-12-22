// 로그인 확인. 텍사스 플래너와 같은 Firebase 구글 로그인을 쓰고, 화면이 보낸 ID 토큰을 여기서 검증한다.
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cache = { keys: null, until: 0 };

const toBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toJson = (s) => JSON.parse(new TextDecoder().decode(toBytes(s)));

async function googleKeys() {
  if (cache.keys && Date.now() < cache.until) return cache.keys;
  const res = await fetch(JWK_URL);
  if (!res.ok) throw new Error('구글 공개 키를 가져오지 못했어요');
  const age = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
  cache = { keys: (await res.json()).keys, until: Date.now() + (age ? Number(age[1]) : 3600) * 1000 };
  return cache.keys;
}

// 토큰의 내용만 본다. 서명은 verifyIdToken이 따로 확인한다. 맞으면 { kid, uid, email }, 아니면 null. email은 구글이 확인한 주소만 준다
export function readToken(token, projectId, now) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let head;
  let body;
  try {
    [head, body] = [toJson(parts[0]), toJson(parts[1])];
  } catch {
    return null;
  }
  const sec = Math.floor(now / 1000);
  const good = head.alg === 'RS256' && head.kid && body.aud === projectId && body.iss === `https://securetoken.google.com/${projectId}`
    && typeof body.sub === 'string' && body.sub && body.sub.length <= 128 && body.exp > sec && body.iat <= sec + 300;
  return good ? { kid: head.kid, uid: body.sub, email: body.email_verified === true && typeof body.email === 'string' ? body.email.toLowerCase() : null } : null;
}

// 관리자 이메일 목록(쉼표로 여러 개)에 있는지. 목록이 비어 있으면 아무도 관리자가 아니다
export const isAdmin = (email, list) => !!email && String(list || '').split(',').some((x) => x.trim().toLowerCase() === email);

// 서명까지 맞으면 { uid, email }, 아니면 null
export async function verifyIdToken(token, projectId) {
  const info = readToken(token, projectId, Date.now());
  const jwk = info && (await googleKeys()).find((k) => k.kid === info.kid);
  if (!jwk) return null;
  const [head, body, sign] = token.split('.');
  const kind = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, kind, false, ['verify']);
  return (await crypto.subtle.verify(kind.name, key, toBytes(sign), new TextEncoder().encode(`${head}.${body}`))) ? { uid: info.uid, email: info.email } : null;
}
