import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, amount, builtText, cellTitle, dateText, pauseText, shortCount, timeLeft, unseen } from './util.js';
import { RULES } from '../../shared/rules.js';

test('돈은 천 단위로 끊고 소수는 둘째 자리까지', () => {
  assert.equal(amount(1234.5), '1,234.5');
  assert.equal(amount(1234.567), '1,234.57');
  assert.equal(amount(-0.001), '0');
  assert.equal(amount(12345.67), '12,346', '만이 넘으면 소수를 뺀다');
});

test('남은 시간과 지난 시간', () => {
  assert.equal(timeLeft(90 * 60000, 0), '1시간 30분');
  assert.equal(timeLeft(50 * 3600000, 0), '2일 2시간');
  assert.equal(timeLeft(-5, 0), '1분');
  assert.equal(ago(0, 30000), '방금');
  assert.equal(ago(0, 20 * 60000), '20분 전');
  assert.equal(ago(0, 3 * 3600000), '3시간 전');
  assert.equal(ago(0, 49 * 3600000), '2일 전');
});

test('날짜는 한국 날짜와 요일로 적는다', () => {
  assert.equal(dateText(Date.parse('2026-12-22T15:30:00+09:00')), '12월 22일(화)');
  assert.equal(dateText(Date.parse('2026-12-22T03:00:00+09:00')), '12월 22일(화)');
});

test('칸 이름은 랜드마크, 수도, 수도에서 본 방향 순서다', () => {
  assert.equal(cellTitle('5_0', '0_0', { name: '경복궁' }), '경복궁');
  assert.equal(cellTitle('0_0', '0_0'), '수도');
  assert.equal(cellTitle('3_0', '0_0'), '수도 동쪽 3칸');
  assert.match(cellTitle('3_0', null), /북위/);
});

test('안 읽은 알림만 고른다', () => {
  assert.deepEqual(unseen([{ id: 3 }, { id: 2 }], 2).map((a) => a.id), [3]);
});

test('숫자가 크면 줄여 적는다', () => {
  assert.equal(shortCount(9999), '9,999');
  assert.equal(shortCount(12345), '1.2만');
  assert.equal(shortCount(120000), '12만');
});

test('건물을 지으면 하루 유지비도 함께 알려 준다', () => {
  assert.equal(builtText('farm', RULES), '농장 하나를 지었어요. 유지비는 하루 2 TD예요.');
  assert.equal(builtText('factory', { ...RULES, factoryCost: 700 }), '공장 하나를 지었어요. 유지비는 하루 7 TD예요.');
});

test('점검 안내: 하기 전과 하는 동안의 말이 다르다', () => {
  const at = (s) => Date.parse(`2026-12-22T${s}:00+09:00`);
  const p = { from: at('13:00'), until: at('14:30'), reason: '서버 점검' };
  assert.equal(pauseText(p, at('12:00')), '12월 22일 오후 1시부터 오후 2시 30분까지 점검해요. 그동안은 보기만 할 수 있어요. 이유: 서버 점검');
  assert.equal(pauseText(p, at('13:00')), '점검 중이라 보기만 할 수 있어요. 12월 22일 오후 2시 30분에 끝날 예정이에요. 이유: 서버 점검');
  assert.equal(pauseText(p, at('14:30')), '', '끝났으면 적지 않는다');
  assert.equal(pauseText(null, 0), '');
  assert.match(pauseText({ ...p, until: p.from + 86400000 }, at('12:00')), /12월 22일 오후 1시부터 12월 23일 오후 1시까지/);
});
