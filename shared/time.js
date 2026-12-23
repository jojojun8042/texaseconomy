// 날짜 계산. 게임의 하루는 텍사스 플래너와 같이 한국 시간 새벽 5시에 바뀐다.
export const MINUTE = 60000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const KST = 9 * HOUR;
const DAY_BEGINS = 5 * HOUR;

// 시각(ms) → 게임 날짜 'YYYY-MM-DD'
export const dayKey = (ms) => new Date(ms + KST - DAY_BEGINS).toISOString().slice(0, 10);

// 게임 날짜가 시작하는 시각(그날 새벽 5시)
export const dayKeyStart = (key) => Date.parse(`${key}T00:00:00Z`) - KST + DAY_BEGINS;
export const dayStart = (ms) => dayKeyStart(dayKey(ms));

export const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// 그 날짜가 들어 있는 주의 월요일
export function weekKey(key) {
  const dow = (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(key, -dow);
}

export const monthKey = (key) => key.slice(0, 7);

// 사람이 읽는 한국 시각: '12월 22일 오후 1시 5분'
export function koreanTime(ms) {
  const d = new Date(ms + KST);
  const [h, m] = [d.getUTCHours(), d.getUTCMinutes()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
}
