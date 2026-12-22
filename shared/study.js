// 텍사스 플래너의 공부 기록을 게임 돈(TD)으로 바꾼다.
import { DAY, HOUR, MINUTE, dayStart } from './time.js';

export const STUDY_TD_PER_HOUR = 100;
export const STUDY_DAY_LIMIT = 12 * HOUR; // 하루에 인정하는 공부 시간
export const STUDY_STREAK_LIMIT = 6 * HOUR; // 플래너 타이머가 쉬지 않고 돌 수 있는 시간
const SLACK = 3 * MINUTE; // 플래너와 서버의 시각 차이를 봐주는 시간

export const studyTD = (ms) => (ms / HOUR) * STUDY_TD_PER_HOUR;

// 플래너 timeLogs 하나에서 공부한 구간 [시작, 끝]을 꺼낸다. 이상한 값은 버린다
export function logIntervals(log) {
  if (!log || !Array.isArray(log.segs)) return [];
  return log.segs
    .filter((x) => Array.isArray(x) && x[0] === 's')
    .map((x) => [Number(x[1]), Number(x[2])])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
}

// [s, e)에서 이미 있는 구간들(list)과 겹치는 부분을 뺀다
function subtract(s, e, list) {
  let pieces = [[s, e]];
  for (const [a, b] of list) {
    pieces = pieces.flatMap(([x, y]) => {
      if (b <= x || a >= y) return [[x, y]];
      return [[x, a], [b, y]].filter(([p, q]) => q > p);
    });
  }
  return pieces;
}

// 서버가 "공부 중"이라고 들은 시간(seen)과 겹치는 부분만 남긴다. from 이전 기록은 확인 없이 인정한다
export function verifiedParts(intervals, seen, from) {
  const ok = [[-Infinity, from]];
  for (const [s, e] of [...seen].sort((a, b) => a[0] - b[0])) {
    const last = ok[ok.length - 1];
    if (s - SLACK <= last[1]) last[1] = Math.max(last[1], e + SLACK);
    else ok.push([s - SLACK, e + SLACK]);
  }
  return intervals.flatMap(([s, e]) => ok.map(([a, b]) => [Math.max(s, a), Math.min(e, b)]).filter(([x, y]) => y > x));
}

// 새 구간들 가운데 인정할 부분. history: 이미 인정한 구간들
export function acceptStudy(history, fresh) {
  const done = [...history];
  const accepted = [];
  for (const [s0, e0] of [...fresh].sort((a, b) => a[0] - b[0])) {
    for (const [s, e] of subtract(s0, e0, done)) {
      for (let cur = s; cur < e;) {
        const from = dayStart(cur);
        const end = Math.min(e, from + DAY);
        const used = done.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, from + DAY) - Math.max(a, from)), 0);
        const allow = Math.min(end - cur, STUDY_DAY_LIMIT - used);
        if (allow > 0) {
          done.push([cur, cur + allow]);
          accepted.push([cur, cur + allow]);
        }
        cur = end;
      }
    }
  }
  return accepted;
}
