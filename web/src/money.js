// 들어오고 나간 돈을 소수점 아래 없이 적는다. 보여줄 때만 버리고, 저장된 돈은 소수까지 그대로다
// 먼저 둘째 자리로 맞추는 건 99.9999999처럼 계산 오차로 1이 모자라 보이는 일을 막으려는 것이다
const whole = (n) => Math.trunc(Math.round(n * 100) / 100);
const text = (n) => n.toLocaleString('ko-KR');

export const balanceText = (n) => text(whole(n));

export function changeText(n) {
  const v = whole(n);
  if (!v) return '1 TD 미만';
  return `${v > 0 ? '+' : ''}${text(v)}`;
}

// 공부 기록을 가져온 뒤의 안내. quiet(저절로 가져왔을 때)이면 1 TD 이상 들어왔거나 빠진 공부가 있을 때만 알리고, 알릴 게 없으면 빈 글자다
export function syncText({ td, missedMs }, quiet) {
  const minutes = Math.floor(missedMs / 60000);
  const got = whole(td) > 0 ? `공부한 만큼 ${text(whole(td))} TD가 들어왔어요.` : '';
  const missed = minutes > 0 ? `타이머로 확인되지 않은 공부 ${minutes}분은 돈이 되지 않았어요. 플래너 설정에서 공부 시각을 텍사스 이코노미에 보내는 데 동의했는지 확인해 주세요.` : '';
  if (got || missed || quiet) return [got, missed].filter(Boolean).join(' ');
  return td > 0 ? '1 TD보다 적은 돈이 들어왔어요. 국고에는 그대로 쌓여요.' : '새로 들어온 공부 기록이 없어요.';
}
