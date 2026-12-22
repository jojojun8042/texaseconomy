import test from 'node:test';
import assert from 'node:assert/strict';
import { josa, toward } from './josa.js';

test('앞말에 맞는 조사를 붙인다', () => {
  assert.equal(josa('예준', '이', '가'), '예준이');
  assert.equal(josa('친구', '이', '가'), '친구가');
  assert.equal(josa('나라1', '과', '와'), '나라1과');
  assert.equal(josa('나라2', '을', '를'), '나라2를');
  assert.equal(josa('texas', '이', '가'), 'texas가');
  assert.equal(josa('Kim', '이', '가'), 'Kim이');
});

test('으로/로는 ㄹ 받침 뒤에서 로를 쓴다', () => {
  assert.deepEqual(['5일', '서울', '없음', '새나라', '1,500 TD', 'A', '80', '7', '12.5', '61', '13'].map(toward), ['5일로', '서울로', '없음으로', '새나라로', '1,500 TD로', 'A로', '80으로', '7로', '12.5로', '61로', '13으로']);
});
