import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteLink, keepInvite, keptInvite } from './invite.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

test('초대 링크로 들어오면 로그인하고 와도 코드를 기억한다', () => {
  const s = store();
  assert.equal(inviteLink('https://economy.texaschess.kr', 'ABCD2345'), 'https://economy.texaschess.kr/?invite=ABCD2345');
  keepInvite(s, '?invite=abcd2345');
  keepInvite(s, ''); // 로그인 화면에서 돌아올 때는 주소에 코드가 없다
  assert.equal(keptInvite(s), 'ABCD2345');
});

test('이상한 코드는 기억하지 않고, 저장소를 못 써도 멈추지 않는다', () => {
  const s = store();
  keepInvite(s, '?invite=<script>');
  assert.equal(keptInvite(s), '');
  const broken = { getItem() { throw new Error(); }, setItem() { throw new Error(); } };
  keepInvite(broken, '?invite=ABCD2345');
  assert.equal(keptInvite(broken), '');
});
