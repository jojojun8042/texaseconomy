import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY } from '../../shared/time.js';
import { editOf, startForm, studyText } from './adminForm.js';

const now = 1000 * DAY;
const values = { nick: '가나라', treasury: 1000, deposit: 0, pop: 500, soldiers: 0, happy: 60, econ: 50, food: 70, health: 60, safety: 60, edu: 50, env: 70, cpi: 100, credit: 'B', protect: now + 2.5 * DAY };

test('아무것도 안 고치면 보낼 것이 없다', () => {
  assert.deepEqual(editOf(values, startForm(values, now), now), { changes: {}, lines: [], ok: true });
});

test('고친 것만, 보고 있던 값과 함께 보낸다', () => {
  const form = { ...startForm(values, now), nick: ' 새나라 ', treasury: 1500, happy: 80, credit: 'A', protect: 0 };
  assert.deepEqual(editOf(values, form, now), {
    ok: true,
    changes: { nick: { from: '가나라', to: '새나라' }, treasury: { from: 1000, to: 1500 }, happy: { from: 60, to: 80 }, credit: { from: 'B', to: 'A' }, protect: { from: values.protect, to: 0 } },
    lines: [['나라 이름', '가나라', '새나라'], ['국고', '1,000 TD', '1,500 TD'], ['행복 지수', '60', '80'], ['신용등급', 'B', 'A'], ['보호 기간', '3일', '없음']],
  });
});

test('비워 둔 칸이 있으면 보낼 수 없다', () => {
  assert.equal(editOf(values, { ...startForm(values, now), treasury: null }, now).ok, false);
  assert.equal(editOf(values, { ...startForm(values, now), nick: '  ' }, now).ok, false);
});

test('공부한 시간은 하루가 넘어도 시간으로 적는다', () => {
  assert.deepEqual([26, 1.5, 0.25, 3].map((h) => studyText(h * 3600000)), ['26시간', '1시간 30분', '15분', '3시간']);
});
