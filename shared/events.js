// 관리자가 여는 이벤트. 정한 기간 동안 모든 나라의 수입 하나가 늘어난다
export const EVENTS = {
  harvest: { name: '풍년', text: '농장 수입이 2배예요.', boost: { farm: 2 } },
  boom: { name: '경기 호황', text: '공장 수입이 1.5배예요.', boost: { factory: 1.5 } },
  tour: { name: '관광 주간', text: '관광 수입이 1.5배예요.', boost: { tour: 1.5 } },
  exam: { name: '시험 기간', text: '공부로 버는 돈이 1.2배예요.', boost: { study: 1.2 } },
};
export const EVENT_DAYS = 28; // 가장 긴 이벤트

// list: [{ id, kind, from(이때부터), until(이때 끝남) }]
export const eventAt = (list, at) => list.find((e) => e.from <= at && at < e.until) || null;
export function boostAt(list, at) {
  const e = eventAt(list, at);
  return { farm: 1, factory: 1, tour: 1, study: 1, ...(e && EVENTS[e.kind].boost) };
}
