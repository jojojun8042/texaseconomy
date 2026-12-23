// 연속 출석. 하루(새벽 5시부터)에 30분 이상 공부하면 출석이다. 서버와 화면이 같이 쓴다
import { addDays, MINUTE } from './time.js';

export const ATTEND_MIN = 30 * MINUTE;
export const REWARDS = [
  { td: 100, text: '3일 연속', when: (n) => n === 3 },
  { td: 300, text: '7일마다', when: (n) => n > 0 && n % 7 === 0 },
  { td: 500, text: '30일마다', when: (n) => n > 0 && n % 30 === 0 },
];
export const rewardAt = (streak) => REWARDS.reduce((sum, r) => sum + (r.when(streak) ? r.td : 0), 0);
export const rewardText = (streak) => `${streak}일 연속`;

// days(출석한 날들의 Set)에서 day까지 이어진 날의 수
export function streakAt(days, day) {
  let n = 0;
  while (days.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

// 달력 한 장. 일요일부터 7칸씩이고, 그 달이 아닌 칸은 null
export function monthDays(month) {
  const first = `${month}-01`;
  const out = Array(new Date(`${first}T00:00:00Z`).getUTCDay()).fill(null);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) out.push(d);
  while (out.length % 7) out.push(null);
  return out;
}
