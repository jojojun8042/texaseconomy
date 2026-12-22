import test from 'node:test';
import assert from 'node:assert/strict';
import { readToken } from '../src/auth.js';

const now = Date.parse('2026-12-22T10:00:00Z');
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const make = (body = {}, head = {}) => `${enc({ alg: 'RS256', kid: 'k', ...head })}.${enc({ aud: 'p', iss: 'https://securetoken.google.com/p', sub: '나', exp: now / 1000 + 60, iat: now / 1000 - 60, ...body })}.xx`;

test('우리 프로젝트의 살아 있는 토큰만 받는다', () => {
  assert.deepEqual(readToken(make(), 'p', now), { kid: 'k', uid: '나' });
  assert.equal(readToken(make({ aud: 'other' }), 'p', now), null);
  assert.equal(readToken(make({ iss: 'https://evil' }), 'p', now), null);
  assert.equal(readToken(make({ exp: now / 1000 - 1 }), 'p', now), null);
  assert.equal(readToken(make({ sub: '' }), 'p', now), null);
  assert.equal(readToken(make({}, { alg: 'none' }), 'p', now), null);
  assert.equal(readToken('아무거나', 'p', now), null);
});
