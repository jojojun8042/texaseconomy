// 튜토리얼의 순서와, 언제 띄우고 어디를 누르게 할지 정하는 규칙. 화면은 components/Tutorial.jsx
import { HOME, SIDE } from './practice.js';

export const HIGH_TAX = 25;

// 끝까지 본 적이 없는 사람에게 한 번 띄운다. 봤다는 표시는 서버가 계정마다 적어 둔다
export const wantsTutorial = (nation) => nation?.tutorialDone === false;

// targets: 누를 곳의 이름표(data-tut). 화면에 보이는 것 가운데 앞의 것 하나만 누를 수 있다
// cell: 이름표가 하나도 안 보일 때 지도에서 누를 칸, done: 이 일을 했으면 다음 단계로
// click: 이 이름표를 누르면 다음 단계로, look: 누르지는 않고 밝게만 보여 줄 곳, button: 안내 창의 버튼, act: 그 버튼이 연습 나라에 시킬 일
// started: 이미 나라를 시작한 사람에게 대신 보여 줄 문구와 버튼
export const STEPS = [
  { id: 'start', text: '나라 하나를 직접 키워 볼게요. 여기서 하는 건 모두 연습이라 실제 나라에는 남지 않아요.', button: '시작하기' },
  { id: 'capital', text: '노란 칸을 누르고 수도로 정해 주세요.', targets: ['capital'], cell: HOME, done: (me) => !!me.nation.capital },
  { id: 'study', text: '나라 메뉴에서 공부 기록을 가져와 주세요. 1시간 공부하면 100 TD예요.', targets: ['sync', 'menu-nation'], done: (me) => me.nation.studyMs > 0 },
  { id: 'land', text: '수도와 붙은 노란 칸을 사 주세요.', targets: ['buy'], cell: SIDE, done: (me) => me.cells.length > 1 },
  { id: 'farm', text: '농장을 지어 주세요. 하루에 10 TD를 벌고 유지비는 2 TD예요.', targets: ['build-farm'], done: (me) => me.cells.some((c) => c.farms > 0) },
  { id: 'tax', text: '경제 메뉴에서 소득세를 25%로 올려 주세요. 내일 국고는 늘지만 행복은 떨어져요.', targets: ['tax-income', 'menu-economy'], done: (me) => me.nation.policy.taxes.income >= HIGH_TAX },
  { id: 'day', text: '매일 새벽 5시에 하루를 정산해요. 연습에서는 바로 넘겨 볼게요.', button: '하루 넘기기', act: 'nextDay', done: (me) => me.gdp.length > 0 },
  { id: 'index', text: '나라 메뉴에서 행복을 눌러 왜 바뀌었는지 확인해 주세요. 30 아래면 위험해요.', targets: ['index-happy', 'menu-nation'], click: 'index-happy' },
  { id: 'why', text: '높은 소득세 때문에 행복이 더 떨어지고 있어요. 세금을 낮추거나 복지 예산을 늘리면 지킬 수 있어요.', look: 'index-happy', button: '다음' },
  { id: 'rest', text: '바다는 항구로 건너요. 주식, 외교, 전쟁, 클랜, 순위도 메뉴에 있고, 자세한 건 설정의 게임 방법에 있어요.', look: 'menu', button: '다음' },
  { id: 'end', text: '연습이 끝났어요. 이제 진짜 수도를 골라 주세요.', button: '게임 시작하기', started: { text: '연습이 끝났어요. 이제 내 나라로 돌아갈게요.', button: '내 나라로 돌아가기' } },
];

// 안내 창에 적을 문구와 버튼. changed: 관리자가 규칙 숫자를 바꿔서 연습과 실제 나라가 다른지
export function cardOf(step, started, changed) {
  const card = (started && step.started) || { text: step.text, button: step.button };
  return changed && step.id === 'start' ? { ...card, text: `${card.text} 실제 나라와 숫자가 조금 다를 수 있어요.` } : card;
}

export const find = (page, name) => page.querySelector(`[data-tut="${name}"]`);

// 이 단계에서 누를 곳의 이름표들. 소득세를 충분히 올렸으면 저장하기를 누를 차례다
export function targetsOf(step, page) {
  if (step.id === 'tax' && Number(find(page, 'tax-income')?.value) >= HIGH_TAX) return ['policy-save'];
  return step.targets || [];
}

export const cellAllowed = (step, cell) => !!cell && step.cell === cell;

// 이 요소를 누르거나 키를 눌러도 되는지. target은 지금 밝게 보이는, 눌러야 할 요소
export function mayPress(type, el, target) {
  if (type === 'wheel' || type === 'dblclick') return false;
  return !!el.closest('.tut-card') || !!target?.contains(el);
}
