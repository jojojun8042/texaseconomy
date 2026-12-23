// 관리자 화면의 "규칙과 공지"에서 칸에 적은 것을 서버에 보낼 값과 확인 창의 글로 바꾼다
import { cleanRule, isBad, RULE_LIST, ruleOf, ruleText, shown, stored } from '../../shared/rules.js';
import { DAY, dayStart, MINUTE } from '../../shared/time.js';

// 칸에 보일 숫자. %는 100을 곱해서 보여 준다
export const rulesForm = (rules) => Object.fromEntries(RULE_LIST.map((r) => [r.key, shown(r.key, rules[r.key])]));

// 고친 것만 골라낸다. bad: 불리해지는 것의 이름들, mixed: 이로운 것도 섞였는지, from: 바뀌는 때
export function rulesOf({ rules, nextDay, told }, form) {
  const values = RULE_LIST.map(({ key }) => [key, rules[key], form[key] === null ? null : cleanRule(key, stored(key, form[key]))]);
  const changed = values.filter(([, was, to]) => to !== null && to !== was);
  const bad = changed.filter(([key, was, to]) => isBad(key, was, to)).map(([key]) => ruleOf(key).name);
  return {
    ok: values.every(([, , to]) => to !== null),
    changes: Object.fromEntries(changed.map(([key, from, to]) => [key, { from, to }])),
    lines: changed.map(([key, was, to]) => [ruleOf(key).name, ruleText(key, was), ruleText(key, to)]),
    bad, mixed: bad.length > 0 && bad.length < changed.length, from: nextDay + (bad.length ? told : 0),
  };
}

// 날짜와 시각을 적는 칸의 글자('2026-12-22T10:00')를 한국 시각으로 읽는다
export const fromLocal = (text) => { const at = Date.parse(`${text}:00+09:00`); return Number.isNaN(at) ? null : at; };

// 점검이 새벽 5시에 걸치는지. 걸치면 정산이 점검 뒤로 밀린다
export const passesSettle = (from, minutes) => dayStart(from) === from || from + minutes * MINUTE >= dayStart(from) + DAY;
