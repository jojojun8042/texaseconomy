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
  const notice = NOTICES.find((n) => n.id === '2026-12-22-rules');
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

test('조약과 전쟁 등의 조정은 새로 공지하고 꽉 찬 30일, 관련된 나라 기록은 꽉 찬 7일이 지나야 켜진다', () => {
  const notice = NOTICES.find((n) => n.id === '2026-12-23-deals');
  const told = parse(notice.date);
  const deals = starts('DEALS_FROM');
  const others = starts('OTHERS_FROM');
  assert.ok(deals - told > 30 * DAY && others - told > 7 * DAY);
  const terms = read('web/public/terms.html');
  const privacy = read('web/public/privacy.html');
  for (const page of [terms, privacy]) assert.match(page, new RegExp(`공지일: ${notice.date}`));
  const rule = terms.slice(terms.indexOf('제15조 (나라 사이의 약속과 거래의 조정)'));
  assert.ok(rule.startsWith(`제15조 (나라 사이의 약속과 거래의 조정)</h2><p>(${korean(deals)}부터)`));
  assert.ok(rule.includes(`${korean(deals)}부터 한 행위에만`));
  assert.equal(privacy.split(`(${korean(others)}부터)`).length, 3, '2번과 4번');
  assert.ok(privacy.includes(`${notice.date}에 알리고 ${korean(others)}부터 적용됩니다`));
  assert.ok(notice.lines[0].startsWith(korean(deals)) && notice.lines.some((x) => x.startsWith(korean(others))));
});

test('가장 새 공지 하나만 뜨므로, 앞 공지에 적은 약속도 모두 담는다', () => {
  const [sheet, play, now, deals, rules] = NOTICES;
  assert.deepEqual(sheet.lines.slice(-play.lines.length), play.lines);
  assert.deepEqual(play.lines.slice(-now.lines.length), now.lines);
  assert.equal(rules.id, '2026-12-22-rules');
  assert.deepEqual(deals.lines.slice(-rules.lines.length), rules.lines);
  assert.deepEqual(now.lines.slice(-deals.lines.length), deals.lines);
});

test('공부 확인은 공지와 도움말에 적은 12월 30일 새벽 5시에 켜진다', () => {
  const [, from] = read('worker/src/world.js').match(/const VERIFY_FROM = Date\.parse\('([^']+)'\)/) || [];
  assert.equal(from, '2026-12-30T05:00:00+09:00');
  const when = '12월 30일 새벽 5시부터';
  assert.ok(NOTICES[0].lines.some((x) => x.startsWith(`${when} 텍사스 플래너의 타이머로 확인된 공부 시간만`)));
  assert.ok(read('web/src/components/Help.jsx').includes(`${when}는 타이머로 확인된 시간만`));
});

test('연속 출석과 친구 초대는 따로 동의한 사람만 쓴다고 공지와 방침에 적혀 있다', () => {
  const notice = NOTICES.find((n) => n.id === '2026-12-23-play');
  assert.match(notice.lines[0], /동의하면 바로/);
  const privacy = read('web/public/privacy.html');
  assert.equal(privacy.split('(따로 동의한 이용자만, 동의한 때부터)').length, 5, '목적, 항목, 보유 기간, 보이는 정보');
  assert.ok(privacy.includes('동의하지 않아도 게임의 다른 기능은 그대로 쓸 수 있습니다'));
  assert.ok(privacy.includes('동의는 설정에서 언제든 철회할 수 있고'));
  assert.ok(!/출석[^<]*12월 31일부터/.test(privacy));
});
