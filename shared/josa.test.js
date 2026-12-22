import test from 'node:test';
import assert from 'node:assert/strict';
import { josa } from './josa.js';

test('앞말에 맞는 조사를 붙인다', () => {
  assert.equal(josa('예준', '이', '가'), '예준이');
  assert.equal(josa('친구', '이', '가'), '친구가');
  assert.equal(josa('나라1', '과', '와'), '나라1과');
  assert.equal(josa('나라2', '을', '를'), '나라2를');
  assert.equal(josa('texas', '이', '가'), 'texas가');
  assert.equal(josa('Kim', '이', '가'), 'Kim이');
});
