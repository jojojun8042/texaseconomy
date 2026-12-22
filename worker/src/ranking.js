// 순위와 배지. 모두 하루치 실질 GDP를 더해서 매긴다
import { fail } from './game.js';
import { addDays, DAY, dayKey, monthKey, weekKey } from '../../shared/time.js';

const DORMANT = 30 * DAY;
const r2 = (v) => Math.round(v * 100) / 100;

// 최근 7일 실질 GDP. 은행 대출 한도에 쓴다
export const weekGdp = (g, uid) => g.one('SELECT COALESCE(SUM(real), 0) AS n FROM (SELECT real FROM gdp WHERE uid = ? ORDER BY day DESC LIMIT 7)', uid).n;

// from일부터 to일까지 나라별 합
const nations = (g, from, to, now) => g.all(`SELECT d.uid AS id, n.nick, n.hue, SUM(d.real) AS value FROM gdp d JOIN nations n ON n.uid = d.uid
  WHERE d.day >= ? AND d.day <= ? AND n.last_seen >= ? GROUP BY d.uid ORDER BY value DESC, n.joined_at`, from, to, now - DORMANT);

// 클랜은 지금 클랜원들의 합
const clans = (g, from, to, now) => g.all(`SELECT c.id, c.name AS nick, c.hue, SUM(d.real) AS value, COUNT(DISTINCT m.uid) AS members FROM gdp d JOIN clan_members m ON m.uid = d.uid JOIN clans c ON c.id = m.clan JOIN nations n ON n.uid = d.uid
  WHERE d.day >= ? AND d.day <= ? AND n.last_seen >= ? GROUP BY c.id ORDER BY value DESC, c.id`, from, to, now - DORMANT);

function ranking(g, uid, { kind }, now) {
  g.named(uid);
  const read = { week: nations, total: nations, clanWeek: clans, clanTotal: clans }[kind] || fail('그런 순위가 없어요.');
  const from = /week/i.test(kind) ? weekKey(dayKey(now)) : '0000-00-00';
  return { kind, from, list: read(g, from, '9999-99-99', now).map((r) => ({ ...r, value: r2(r.value) })) };
}

// T: 방금 지난 새벽 5시, day: 그때 끝난 날
export function awardBadges(g, T, day) {
  const today = addDays(day, 1);
  const give = (uid, label) => {
    g.run('INSERT INTO badges (uid, label, at) VALUES (?, ?, ?)', uid, label, T);
    g.alert(uid, 'badge', `${label} 배지를 받았어요.`, T);
  };
  const week = weekKey(day);
  if (weekKey(today) !== week) {
    const [first] = nations(g, week, day, T);
    if (first && first.value > 0) give(first.id, `${Number(week.slice(5, 7))}월 ${Number(week.slice(8))}일 주 주간 1위`);
  }
  if (monthKey(today) === monthKey(day)) return;
  const from = `${monthKey(day)}-01`;
  const month = `${Number(day.slice(5, 7))}월`;
  nations(g, from, day, T).slice(0, 3).filter((r) => r.value > 0).forEach((r, i) => give(r.id, `${month} 월간 ${i + 1}위`));
  const [clan] = clans(g, from, day, T);
  if (clan && clan.value > 0) for (const m of g.all('SELECT uid FROM clan_members WHERE clan = ?', clan.id)) give(m.uid, `${month} 클랜 월간 1위`);
}

export const ops = { ranking };
