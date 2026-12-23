// 초대 링크. 구글 로그인을 하러 다른 화면에 다녀오면 주소가 바뀌므로, 코드를 이 브라우저에 잠깐 적어 둔다
const KEY = 'economy-invite';
const OK = /^[A-Z2-9]{8}$/;

export const inviteLink = (origin, code) => `${origin}/?invite=${code}`;
export function keepInvite(store, search) {
  const code = (new URLSearchParams(search).get('invite') || '').toUpperCase();
  try { if (OK.test(code)) store.setItem(KEY, code); } catch { /* 저장소를 못 쓰면 초대 없이 가입한다 */ }
}
export function keptInvite(store) {
  try { return store.getItem(KEY) || ''; } catch { return ''; }
}
export function dropInvite(store) {
  try { store.removeItem(KEY); } catch { /* 없던 것과 같다 */ }
}
