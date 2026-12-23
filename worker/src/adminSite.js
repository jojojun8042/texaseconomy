// 관리자 화면의 "규칙과 공지": 규칙 숫자 바꾸기, 공지 올리기, 점검할 때 게임 멈추기.
// 모든 나라에 한 번에 영향을 준다. 관리자인지는 game.js가 요청마다 확인한다
import { josa } from '../../shared/josa.js';
import { fail } from './game.js';
import { cleanRule, isBad, ruleOf, rulesAt, ruleText } from '../../shared/rules.js';
import { DAY, dayStart, koreanTime, MINUTE } from '../../shared/time.js';
import { log, reasonOf, text } from './admin.js';

const TOLD = 7 * DAY; // 나라에 불리한 변경은 이만큼 미리 알린다
const SHOWN = 30 * DAY; // 공지를 띄워 두는 기간

// ---------- 공지 ----------

const notice = (n) => ({ id: n.id, at: n.at, title: n.title, lines: JSON.parse(n.lines) });
// 모두에게 띄울 공지. 먼저 올린 것부터
export const posted = (g, now) => g.all('SELECT * FROM notices WHERE live = 1 AND at >= ? ORDER BY id', now - SHOWN).map(notice);

const post = (g, title, lines, now, rule = 0) => g.run('INSERT INTO notices (at, title, lines, rule) VALUES (?, ?, ?, ?)', now, title, JSON.stringify(lines), rule);

function mine(g, id) {
  const n = g.one('SELECT * FROM notices WHERE id = ?', Number(id)) || fail('없는 공지예요.', 404);
  if (n.rule) fail('저절로 올라간 규칙 공지는 고치거나 내릴 수 없어요. 규칙 바꾸기를 취소하면 내려가요.');
  if (!n.live) fail('이미 내린 공지예요.');
  return n;
}

// id가 null이면 새로 올리고, 있으면 그 공지를 고친다
function adminNotice(g, uid, { id, title, text: said }, now) {
  title = text(title, 40, '제목을 40자 안으로 적어 주세요.');
  const lines = text(said, 1000, '내용을 1,000자 안으로 적어 주세요.').split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.length > 12) fail('내용은 12줄까지 적을 수 있어요.');
  if (id === null) post(g, title, lines, now);
  else g.run('UPDATE notices SET title = ?, lines = ? WHERE id = ?', title, JSON.stringify(lines), mine(g, id).id);
  log(g, uid, id === null ? 'notice' : 'noticeEdit', null, `공지 ${id === null ? '올리기' : '고치기'}: ${title}`, '', '', now);
  return adminSite(g, uid, {}, now);
}

function adminNoticeDown(g, uid, { id }, now) {
  const n = mine(g, id);
  g.run('UPDATE notices SET live = 0 WHERE id = ?', n.id);
  log(g, uid, 'noticeDown', null, `공지 내리기: ${n.title}`, '', '', now);
  return adminSite(g, uid, {}, now);
}

// ---------- 규칙 숫자 ----------

const list = (items) => items.map(({ key, was, to }) => `${ruleOf(key).name} ${ruleText(key, was)} → ${ruleText(key, to)}`).join(', ');

function adminRules(g, uid, { changes, reason }, now) {
  reason = reasonOf(reason);
  const all = g.changes();
  const coming = new Set(all.filter((c) => c.from > now).flatMap((c) => Object.keys(c.set)));
  const items = Object.entries(changes && typeof changes === 'object' ? changes : {}).map(([key, c]) => {
    const r = ruleOf(key);
    if (!r || !c) fail('바꿀 수 없는 숫자가 있어요.');
    if (coming.has(key)) fail(`${josa(r.name, '은', '는')} 이미 바뀔 예정이에요. 다시 정하려면 먼저 취소해 주세요.`);
    const was = g.rules[key];
    if (c.from !== was) fail('그 사이에 값이 바뀌었어요. 새로 불러온 값을 보고 다시 고쳐 주세요.', 409);
    const to = cleanRule(key, c.to);
    const unit = r.unit === 'TD' ? ' TD' : r.unit;
    if (to === null) fail(`${josa(r.name, '은', '는')} ${r.min.toLocaleString('en-US')}${unit}~${r.max.toLocaleString('en-US')}${unit} 사이에서 ${r.step}${unit} 단위로 적어 주세요.`);
    return { key, was, to };
  }).filter((x) => x.to !== x.was);
  if (!items.length) fail('바꿀 숫자가 없어요.');

  const from = dayStart(now) + DAY + (items.some((x) => isBad(x.key, x.was, x.to)) ? TOLD : 0);
  const id = Number(g.meta('rule_no') || 0) + 1; // 취소한 번호도 다시 쓰지 않는다
  g.setMeta('rule_no', id);
  g.setMeta('rules', JSON.stringify([...all, { id, from, set: Object.fromEntries(items.map((x) => [x.key, x.to])) }]));
  const has = (re) => items.some((x) => re.test(x.key));
  post(g, `${day(from)} 새벽 5시부터 규칙 숫자가 바뀌어요`, [
    ...items.map(({ key, was, to }) => `${ruleOf(key).name}: 지금 ${ruleText(key, was)}, 바뀐 뒤 ${ruleText(key, to)}`),
    ...(has(/^study/) ? ['그 전에 공부한 시간은 지금 숫자로 계산해요.'] : []),
    ...(has(/^rate/) ? ['이미 빌린 대출의 이자는 바뀌지 않아요.'] : []),
    `바꾸는 이유: ${reason}`,
  ], now, id);
  log(g, uid, 'rules', null, `${day(from)}부터 규칙 바꾸기: ${list(items)}`, '', reason, now);
  return adminSite(g, uid, {}, now);
}
const day = (at) => koreanTime(at).split(' ').slice(0, 2).join(' ');

// 바뀌기 전이면 없던 일로 한다. 예고한 공지를 내리고, 취소했다는 공지를 올린다
function adminRulesCancel(g, uid, { id, reason }, now) {
  reason = reasonOf(reason);
  const all = g.changes();
  const c = all.find((x) => x.id === id) || fail('그런 예정이 없어요.', 404);
  if (c.from <= now) fail('이미 바뀐 숫자예요. 새로 바꿔 주세요.');
  g.setMeta('rules', JSON.stringify(all.filter((x) => x !== c)));
  g.run('UPDATE notices SET live = 0 WHERE rule = ? AND live = 1', id);
  const names = Object.keys(c.set).map((k) => ruleOf(k).name).join(', ');
  post(g, '예고한 규칙 숫자를 바꾸지 않기로 했어요', [`${day(c.from)} 새벽 5시부터 바꾸려던 숫자를 지금 그대로 둬요: ${names}`, `이유: ${reason}`], now, id);
  log(g, uid, 'rulesCancel', null, `${day(c.from)} 규칙 바꾸기 취소: ${names}`, '', reason, now);
  return adminSite(g, uid, {}, now);
}

// ---------- 점검 ----------

// from이 null이면 지금부터. 이미 멈춰 있으면 끝나는 시각과 이유만 바꾼다
function adminPause(g, uid, { from, minutes, reason }, now) {
  reason = reasonOf(reason);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 1440) fail('점검은 10분에서 24시간까지 할 수 있어요.');
  const on = g.paused(now);
  if (from !== null) {
    if (on) fail('지금 점검 중이에요. 먼저 점검을 끝내 주세요.');
    if (!Number.isInteger(from) || from <= now) fail('시작할 때를 지금보다 뒤로 정해 주세요.');
    if (from > now + 14 * DAY) fail('시작할 때는 14일 안으로 정해 주세요.');
  }
  const p = { from: on ? on.from : from ?? now, until: (from ?? now) + minutes * MINUTE, reason };
  g.setMeta('pause', JSON.stringify(p));
  log(g, uid, 'pause', null, `점검 ${koreanTime(p.from)}부터 ${koreanTime(p.until)}까지`, '', reason, now);
  return adminSite(g, uid, {}, now);
}

function adminResume(g, uid, _, now) {
  const p = g.pause(now) || fail('하고 있거나 예정된 점검이 없어요.');
  g.setMeta('pause', 'null');
  g.catchUp(now); // 밀린 정산을 바로 한다
  log(g, uid, 'resume', null, now < p.from ? '예정된 점검 취소' : '점검 끝내기', '', '', now);
  return adminSite(g, uid, {}, now);
}

// ---------- 보기 ----------

function adminSite(g, _uid, _, now) {
  const all = g.changes();
  return {
    now, rules: g.rules, nextDay: dayStart(now) + DAY, told: TOLD, pause: g.pause(now), wars: g.one("SELECT COUNT(*) AS n FROM wars WHERE state = 'on'").n,
    // 바꾸기로 한 목록. 늦게 정한 것부터
    changes: all.map((c) => ({ id: c.id, from: c.from, items: Object.entries(c.set).map(([key, to]) => ({ key, was: rulesAt(all, c.from - 1)[key], to })) })).reverse(),
    notices: g.all('SELECT * FROM notices ORDER BY id DESC LIMIT 50').map((n) => ({ ...notice(n), live: !!n.live && n.at >= now - SHOWN, auto: !!n.rule })),
  };
}

export const ops = { adminSite, adminRules, adminRulesCancel, adminNotice, adminNoticeDown, adminPause, adminResume };
