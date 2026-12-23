import test from 'node:test';
import assert from 'node:assert/strict';
import { changedRules, cleanRule, isBad, RULE_LIST, RULES, rulesAt, ruleText, stored } from './rules.js';

const rule = (k) => RULE_LIST.find((r) => r.key === k);

test('처음 숫자는 모두 정해진 범위 안에 있고, 이름이 겹치지 않는다', () => {
  for (const r of RULE_LIST) assert.equal(cleanRule(r.key, r.value), r.value, r.key);
  assert.equal(new Set(RULE_LIST.map((r) => r.name)).size, RULE_LIST.length);
  assert.equal(RULES.studyPay, 100);
  assert.equal(RULES.upkeep, 0.01);
});

test('범위를 벗어나거나 눈금에 안 맞는 숫자는 받지 않는다', () => {
  for (const v of [49, 201, 100.5, NaN, Infinity, '100', null]) assert.equal(cleanRule('studyPay', v), null, String(v));
  assert.equal(cleanRule('없는것', 1), null);
  assert.equal(cleanRule('constructor', 1), null);
  assert.equal(cleanRule('upkeep', 0.02), 0.02);
  assert.equal(cleanRule('fee', 0.1 * 3 / 100), 0.003, '소수 계산의 작은 오차는 바로잡는다');
});

test('어떤 때의 숫자: 정한 날부터 바뀌고, 그 전은 그대로다', () => {
  const changes = [{ id: 1, from: 100, set: { studyPay: 120 } }, { id: 2, from: 200, set: { studyPay: 80, fee: 0.001 } }];
  assert.equal(rulesAt(changes, 99).studyPay, 100);
  assert.equal(rulesAt(changes, 100).studyPay, 120);
  assert.equal(rulesAt(changes, 199).fee, 0.003);
  assert.deepEqual([rulesAt(changes, 200).studyPay, rulesAt(changes, 200).fee], [80, 0.001]);
  assert.equal(RULES.studyPay, 100, '처음 숫자는 바뀌지 않는다');
  assert.deepEqual(changedRules(rulesAt(changes, 200)), { studyPay: 80, fee: 0.001 });
  assert.deepEqual(changedRules(RULES), {});
});

test('불리한 변경인지: 번 돈이 줄거나 낼 돈이 늘면 불리하다', () => {
  assert.equal(isBad('studyPay', 100, 90), true);
  assert.equal(isBad('studyPay', 100, 110), false);
  assert.equal(isBad('fee', 0.003, 0.004), true);
  assert.equal(isBad('fee', 0.003, 0.002), false);
  assert.equal(isBad('farmCost', 200, 250), true);
  assert.equal(isBad('farmCost', 200, 150), true, '값이 내리면 이미 지은 건물을 허물 때 받는 돈이 준다');
});

test('건물 값을 가장 싸게 했다가 가장 비싸게 해도, 허물어서 이득을 볼 수 없다', () => {
  for (const k of ['farm', 'factory', 'house', 'fort', 'port']) assert.ok(rule(`${k}Cost`).max * stored('demolishBack', rule('demolishBack').max) < rule(`${k}Cost`).min, k);
  assert.ok(stored('sellBack', rule('sellBack').max) < 1);
});

test('숫자를 사람이 읽는 글자로 적는다', () => {
  assert.equal(ruleText('studyPay', 1200), '1,200 TD');
  assert.equal(ruleText('upkeep', 0.012), '1.2%');
  assert.equal(ruleText('sellBack', 0.7), '70%');
  assert.equal(ruleText('timesA', 2.5), '2.5배');
});
