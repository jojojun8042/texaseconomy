// 관리자 화면의 "값 고치기" 칸들과, 고친 것만 골라내는 일
import { INDEX_NAMES, INDICES } from '../../shared/indices.js';
import { DAY } from '../../shared/time.js';
import { amount, td } from './util.js';

const people = (v) => `${amount(v)}명`;
export const daysLeft = (until, now) => Math.max(0, Math.ceil((until - now) / DAY));
export const protectText = (days) => (days ? `${days}일` : '없음');

// [값 이름, 화면에 보일 이름, 보여 주는 법, 단위, 칸의 step]
export const MONEY = [['treasury', '국고', td, 'TD', 0.01], ['deposit', '예금', td, 'TD', 0.01], ['cpi', '물가', amount, '', 0.1]];
export const PEOPLE = [['pop', '인구', people, '명', 0.1], ['soldiers', '군인', people, '명', 1]];
export const INDEX = INDICES.map((k) => [k, `${INDEX_NAMES[k]} 지수`, amount, '', 0.1]);
const FIELDS = [['nick', '나라 이름', String], ...MONEY, ...PEOPLE, ...INDEX, ['credit', '신용등급', String], ['protect', '보호 기간', protectText]];

// 보호 기간은 끝나는 시각 대신 남은 날로 고친다
export const startForm = (values, now) => ({ ...values, protect: daysLeft(values.protect, now) });

// 서버에 보낼 changes와, 확인 창에 보여 줄 [이름, 바꾸기 전, 바꾼 뒤]
export function editOf(values, form, now) {
  const start = startForm(values, now);
  const next = { ...form, nick: form.nick.trim() };
  const changed = FIELDS.filter(([k]) => next[k] !== start[k]);
  return {
    ok: Object.values(next).every((v) => v !== null && v !== ''),
    changes: Object.fromEntries(changed.map(([k]) => [k, { from: values[k], to: next[k] }])),
    lines: changed.map(([k, name, text]) => [name, text(start[k]), text(next[k])]),
  };
}

// 공부한 시간. 날로 바꾸지 않고 시간과 분으로 적는다
export function studyText(ms) {
  const m = Math.round(ms / 60000);
  return [m >= 60 && `${Math.floor(m / 60)}시간`, (m % 60 > 0 || !m) && `${m % 60}분`].filter(Boolean).join(' ');
}
