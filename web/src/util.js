import { useEffect, useState } from 'react';
import { cellToLatLng, gridDistance } from '../../shared/hex.js';
import { BUILDINGS, dailyUpkeep } from '../../shared/economy.js';
import { koreanTime } from '../../shared/time.js';

export const count = (n) => Math.floor(Number(n) || 0).toLocaleString('ko-KR');
export function amount(n) {
  const digits = Math.abs(n) >= 10000 ? 0 : 2;
  const v = Math.round(Number(n || 0) * 10 ** digits) / 10 ** digits;
  return (v || 0).toLocaleString('ko-KR', { maximumFractionDigits: digits });
}
export const td = (n) => `${amount(n)} TD`;
export const builtText = (kind, rules) => `${BUILDINGS[kind].name} 하나를 지었어요. 유지비는 하루 ${td(dailyUpkeep(kind, rules))}예요.`;
export const signed = (n) => `${n > 0 ? '+' : ''}${amount(n)}`;
export const percent = (r, digits = 1) => `${(r * 100).toFixed(digits).replace(/\.0+$/, '')}%`;
export function shortCount(n) {
  if (n < 10000) return count(n);
  const v = n / 10000;
  return `${v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v).toLocaleString('ko-KR')}만`;
}

export const hueColor = (hue, light = 44) => `hsl(${hue}, 62%, ${light}%)`;

const MIN = 60000;
export function duration(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  if (m >= 1440) return `${Math.floor(m / 1440)}일${Math.floor((m % 1440) / 60) ? ` ${Math.floor((m % 1440) / 60)}시간` : ''}`;
  if (m >= 60) return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`;
  return `${m}분`;
}
export const timeLeft = (at, now) => duration(at - now);
export function ago(at, now) {
  const m = Math.floor((now - at) / MIN);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.floor(m / 60)}시간 전`;
  return `${Math.floor(m / 1440)}일 전`;
}
export const timeText = (at) => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });
export const dateText = (at) => new Date(at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' }).replace(' (', '(');
export const dayText = (key) => `${Number(key.slice(5, 7))}/${Number(key.slice(8))}`;

const DIRECTIONS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
// 칸을 부르는 이름
export function cellTitle(cell, capital, mark) {
  if (mark) return mark.name;
  if (cell === capital) return '수도';
  const [lat, lng] = cellToLatLng(cell);
  if (!capital) return `북위 ${lat.toFixed(2)}, 동경 ${lng.toFixed(2)}`;
  const [lat0, lng0] = cellToLatLng(capital);
  const angle = (Math.atan2((lng - lng0) * Math.cos((lat0 * Math.PI) / 180), lat - lat0) * 180) / Math.PI;
  return `수도 ${DIRECTIONS[(Math.round(angle / 45) + 8) % 8]}쪽 ${count(gridDistance(capital, cell))}칸`;
}

// 이용이 정지된 사람에게 보여 줄 말
export const haltText = ({ until, reason, forever }) => `이용이 정지됐어요. ${forever ? '영구 정지예요.' : `${timeText(until)}까지예요.`} 이유: ${reason}`;

// 점검을 하기 전이나 하는 동안 모두에게 보여 줄 말. 점검이 없거나 끝났으면 빈 글자다
export function pauseText(p, now) {
  if (!p || now >= p.until) return '';
  const [from, until] = [koreanTime(p.from), koreanTime(p.until)];
  if (now >= p.from) return `점검 중이라 보기만 할 수 있어요. ${until}에 끝날 예정이에요. 이유: ${p.reason}`;
  const day = (t) => t.split(' ').slice(0, 2).join(' ');
  return `${from}부터 ${day(from) === day(until) ? until.slice(day(until).length + 1) : until}까지 점검해요. 그동안은 보기만 할 수 있어요. 이유: ${p.reason}`;
}

export const unseen = (alerts, seen) => alerts.filter((a) => a.id > seen);

const DARK = '(prefers-color-scheme: dark)';
export function useDark() {
  const [dark, setDark] = useState(() => window.matchMedia(DARK).matches);
  useEffect(() => {
    const mq = window.matchMedia(DARK);
    const on = () => setDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark;
}
