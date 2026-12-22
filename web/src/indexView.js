// 경제 화면 맨 위에 적는 지수 하나. now는 서버가 이미 소수 첫째 자리로 맞춰 준다
import { WARN } from '../../shared/indices.js';

export function aheadOf(now, tomorrow) {
  const next = Math.round(tomorrow * 10) / 10;
  return { next, tone: next > now ? 'good' : next < now ? 'bad' : undefined, danger: tomorrow < WARN };
}
