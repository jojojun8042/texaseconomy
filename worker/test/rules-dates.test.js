// 약관과 방침에 적은 날과 서버에서 실제로 켜지는 날이 같은지, 알리기로 한 기간을 다 채우는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTICES } from '../../web/src/notices.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const DAY = 86400000;
const parse = (ko) => { const [y, m, d] = ko.match(/\d+/g).map(Number); return Date.UTC(y, m - 1, d); };
const korean = (day) => { const d = new Date(day); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
const starts = (name) => { const [, day] = read('worker/src/world.js').match(new RegExp(`${name} = Date\\.parse\\('(\\d{4}-\\d\\d-\\d\\d)T00:00:00\\+09:00'\\)`)); return Date.parse(day); };

test('회수와 정지는 공지하고 꽉 찬 30일, 관리자 기록은 꽉 찬 7일이 지나야 켜진다', () => {
  const notice = NOTICES.find((n) => n.id.endsWith('-rules'));
  const told = parse(notice.date);
  const limits = starts('LIMITS_FROM');
  const names = starts('NAMES_FROM');
  assert.ok(limits - told > 30 * DAY && names - told > 7 * DAY);
  const terms = read('web/public/terms.html');
  const privacy = read('web/public/privacy.html');
  assert.match(terms, new RegExp(`공지일: ${notice.date}`));
  assert.match(privacy, new RegExp(`공지일: ${notice.date}`));
  assert.match(terms, new RegExp(`제13조 \\(이용 제한\\)</h2><p>\\(${korean(limits)}부터\\)`));
  assert.match(terms, new RegExp(`제14조 \\(게임 기록의 조정\\)</h2><p>\\(${korean(limits)}부터\\)`));
  assert.match(privacy, new RegExp(`관리자 기록</b> \\(${korean(names)}부터\\)`));
  assert.match(privacy, new RegExp(`이용 정지 표시\\(${korean(limits)}부터\\)`));
  assert.ok(notice.lines[0].startsWith(korean(limits)) && notice.lines.some((x) => x.startsWith(korean(names))));
});
