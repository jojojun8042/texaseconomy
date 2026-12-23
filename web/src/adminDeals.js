// 관리자 화면의 "관계와 거래": 종류마다 할 수 있는 일과, 확인 창에 보여 줄 말을 정한다.
// 여기서 잠그는 것은 안내일 뿐이고, 진짜 규칙은 서버(worker/src/adminDeals.js)가 지킨다
import { josa } from '../../shared/josa.js';
import { DAY, dayStart } from '../../shared/time.js';
import { amount, dateText, td } from './util.js';

const both = (x) => [x.a, x.b].filter(Boolean);
const rate = (r) => `${amount(r * 100)}%`;
export const isLocked = (data) => data.dealsFrom === null || data.now < data.dealsFrom;
export const lockedText = (data) => (data.dealsFrom === null ? '이용약관에 적힌 뒤에 쓸 수 있어요.' : `${dateText(data.dealsFrom)}부터 쓸 수 있어요.`);

// 일 하나: name 버튼, hurts 누군가 손해 볼 수 있는지, ask 이름을 적어야 하는지, field 고칠 칸 { k, label, start },
// only 이 줄에 맞는 일인지, stop 지금 못 하는 까닭, lines [[이름, 전, 뒤]], notes 확인 창의 말
export const DEALS = {
  treaties: { name: '조약', empty: '맺은 조약이 없어요.', of: both, works: {
    treatyEnd: { name: '조약 끝내기', hurts: true, ask: true, notes: (t) => [`${josa(t.a.nick, '과', '와')} ${t.b.nick}의 ${josa(t.name, '이', '가')} 바로 끝나요.`] },
  } },
  wars: { name: '전쟁', empty: '전쟁이 없어요.', of: (w) => [...both(w), ...w.help.map((h) => h.from)], works: {
    warVoid: { name: '무효로 끝내기', hurts: true, ask: true, notes: () => ['점령한 땅은 원래 주인에게 돌아가고 배상금은 없어요.', '잃은 군인은 돌아오지 않아요.'] },
  } },
  vassals: { name: '속국', empty: '속국이 없어요.', of: both, works: {
    vassalFree: { name: '속국 풀기', hurts: true, ask: true, notes: (v) => [`${josa(v.a.nick, '이', '가')} ${v.b.nick}의 속국에서 바로 풀려요.`] },
  } },
  ports: { name: '항구', empty: '빌려 쓰는 항구가 없어요.', of: both, works: {
    portEnd: { name: '빌린 기간 끝내기', hurts: true, ask: true, notes: (p) => [`${josa(p.a.nick, '은', '는')} ${p.b.nick}의 항구로 더는 건너갈 수 없어요. 이미 산 땅은 그대로예요.`] },
  } },
  clans: { name: '클랜', empty: '클랜이 없어요.', of: (c) => c.members, works: {
    clanName: { name: '이름 바꾸기', field: { k: 'name', label: '새 이름 (2~12자)', start: (c) => c.name }, lines: (c, v) => [['클랜 이름', c.name, v.name.trim()]], same: (c, v) => v.name.trim() === c.name },
    clanMoney: { name: '금고 고치기', field: { k: 'money', label: '금고에 있을 돈', unit: 'TD', step: 0.01, start: (c) => c.money }, from: (c) => c.money, same: (c, v) => v.money === c.money,
      hurts: (c, v) => c.given + v.money - c.money < -1e-6, hint: (c) => (c.given > 0 ? `지금은 돈을 더해 주거나, 전에 준 ${td(c.given)}까지만 되돌릴 수 있어요.` : '지금은 돈을 더해 주기만 할 수 있어요.'), lines: (c, v) => [['클랜 금고', td(c.money), td(v.money)]] },
    clanLeader: { name: '클랜장 바꾸기', hurts: true, ask: true, field: { k: 'member', label: '새 클랜장', people: (c) => c.members.filter((m) => m.id !== c.leader) }, stop: (c) => c.members.length < 2 && '다른 클랜원이 없어요.',
      lines: (c, v) => [['클랜장', nick(c, c.leader), nick(c, v.member)]] },
    clanKick: { name: '클랜원 내보내기', hurts: true, ask: true, field: { k: 'member', label: '내보낼 나라', people: (c) => c.members }, stop: (c) => c.members.length < 2 && '한 명뿐인 클랜은 해산해 주세요.',
      notes: (c, v) => [`${josa(nick(c, v.member), '이', '가')} 클랜에서 나가고, 24시간 뒤에 다른 클랜에 들어갈 수 있어요.`] },
    clanEnd: { name: '해산하기', hurts: true, ask: true, notes: (c) => [`클랜이 없어지고, 금고의 ${josa(td(c.money), '을', '를')} ${c.members.length}명에게 똑같이 나눠요.`] },
  } },
  loans: { name: '대출', empty: '갚는 중인 대출이 없어요.', of: both, works: {
    loanForgive: { name: '대출 없애기', hurts: (l) => !!l.b, ask: true, notes: (l) => (l.b ? [`${josa(l.b.nick, '은', '는')} 빌려준 돈을 돌려받지 못해요. 담보로 잡힌 땅은 풀려요.`] : [`${josa(l.a.nick, '이', '가')} ${josa(td(l.owed), '을', '를')} 갚지 않아도 돼요. 제때 갚은 것으로 쳐요.`]) },
    loanDelay: { name: '갚는 날 늦추기', hurts: (l) => !!l.b, field: { k: 'days', label: '늦출 날 (1~30일)', unit: '일', min: 1, max: 30, start: () => 3 }, from: (l) => l.dueAt, stop: (l) => !l.b && !l.short && '갚을 돈이 있는 나라라서, 늦추면 새로 빌릴 한도만 줄어요.',
      lines: (l, v, now) => [['갚는 날', dateText(l.dueAt), dateText(Math.max(l.dueAt, dayStart(now)) + v.days * DAY)]], notes: () => ['갚을 돈은 늘지 않아요.'] },
    loanRate: { name: '이자 낮추기', only: (l) => !l.b && l.rate > 0, field: { k: 'rate', label: '새 하루 이자', unit: '%', step: 0.1, start: (l) => Math.round(l.rate * 1e6) / 1e4 }, from: (l) => l.rate, same: (l, v) => v.rate / 100 >= l.rate - 1e-9, lines: (l, v) => [['하루 이자', rate(l.rate), `${amount(v.rate)}%`]] },
    loanPay: { name: '대신 갚기', only: (l) => !!l.b, ask: true, notes: (l) => [`${josa(l.b.nick, '이', '가')} ${josa(td(l.owed), '을', '를')} 바로 받고, 담보로 잡힌 땅은 풀려요.`, `${l.a.nick}의 돈은 줄지 않아요. 게임 안에 새로 생기는 돈이에요.`] },
  } },
  orders: { name: '주식 주문', empty: '기다리는 주문이 없어요.', of: (o) => [o.nation], works: {
    orderCancel: { name: '주문 취소하기', hurts: true, ask: true, stop: (o) => !o.open && '체결될 종가가 이미 정해졌어요.', notes: (o) => [o.hold ? `맡긴 ${josa(td(o.hold), '을', '를')} 돌려줘요.` : '팔려던 주식은 그대로 남아요.'] },
  } },
};
const nick = (c, id) => c.members.find((m) => m.id === id).nick;

export const keyOf = (x) => x.no ?? x.id;
export const worksOf = (kind, x) => Object.entries(DEALS[kind].works).filter(([, w]) => !w.only || w.only(x));
export const hurtsOf = (w, x, values) => (typeof w.hurts === 'function' ? w.hurts(x, values) : !!w.hurts);
// 지금 이 일을 할 수 없는 까닭. 할 수 있으면 빈 글자. 값에 따라 달라지는 일(클랜 금고)은 값을 적은 뒤에 본다
export const stopOf = (w, x, data) => w.stop?.(x) || (!w.hint && isLocked(data) && hurtsOf(w, x) ? lockedText(data) : '');

// 확인 창(Confirm)에 넘길 것
export function askOf(kind, what, x, values, { reason, cause }, data) {
  const { of, works } = DEALS[kind];
  const w = works[what];
  const mine = of(x).some((n) => n.id === data.me);
  const title = kind === 'clans' ? x.name : of(x)[0].nick;
  return {
    title: `${kind === 'clans' ? `${x.name} 클랜` : title} ${w.name}`, lines: w.lines?.(x, values, data.now) || [], button: w.name, done: '바꿨어요.', op: 'adminDeal',
    notes: [...(w.notes?.(x, values) || []), ...(w.ask ? ['되돌릴 수 없어요.'] : []), ...(mine ? ['내 나라가 끼어 있는 일이에요. 기록에도 그렇게 남아요.'] : []), '이유와 함께 관련된 나라 모두에 알림이 가요.'],
    body: { what, id: keyOf(x), reason, ...(cause && { cause }), ...values, ...(w.from && { from: w.from(x) }) },
    ...(w.ask && { confirm: title }),
  };
}
