// 사이트 첫 화면에 띄울 소식. 업데이트할 때마다 맨 앞에 하나씩 더하고, id는 겹치지 않게 적는다
export const NOTICE_KEY = 'economy-notice';
export const NOTICES = [
  {
    id: '2026-12-open', date: '2026년 12월', title: '텍사스 이코노미가 열렸어요',
    lines: ['공부해서 번 예산으로 나라를 키우는 경제 게임이에요.', '인구 지수 7개, 세금 4가지, 예산 9가지를 직접 정해요.', '전국 랜드마크 50곳과 실제 한국 주식 16종목이 있어요.', '텍사스 랜드에서 가지고 있던 포인트와 땅은 처음 한 번 예산으로 바꿔 드려요.'],
  },
];
// 마지막으로 닫은 소식보다 새 소식이 있으면 돌려준다
export const latestNotice = (closed) => (NOTICES[0] && NOTICES[0].id !== closed ? NOTICES[0] : null);
