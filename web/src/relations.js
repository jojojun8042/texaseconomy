// 우리나라와 다른 나라의 관계. 나라 이름이 나오는 화면들이 모두 여기서 받아 쓴다
import { WAR_DAYS } from '../../shared/war.js';
import { ago, timeLeft } from './util.js';

const TREATY_ORDER = ['ally', 'nap', 'trade'];
const ON_MAP = ['war', 'lord', 'vassal', 'ally', 'nap']; // 지도에는 자리가 좁아서 중요한 것만 적는다

// 중요한 관계부터 [{ kind, name: 이름표, note: 기간 같은 설명, tone: 이름표 색 }]
export function relationsOf(me, id, now) {
  if (id === me.nation.id) return [];
  const { treaties, ports, vassal, wars, clan } = me;
  const here = (list) => list.filter((x) => x.with.id === id);
  const left = (at) => `${timeLeft(at, now)} 남았어요`;
  const asks = (t, p) => [...here(t).map((x) => x.name), ...here(p).map(() => '항구 빌리기')].join(', ');
  const out = [];
  const add = (kind, name, note, tone = '') => out.push({ kind, name, note, tone });

  for (const w of here(wars)) {
    if (w.state === 'soon') add('war', '전쟁 준비', `${timeLeft(w.startAt, now)} 뒤에 시작해요`, 'red');
    else add('war', '전쟁 중', `판정 ${WAR_DAYS}번 중 ${w.rounds}번 끝났어요`, 'red');
  }
  if (vassal.lord?.id === id) add('lord', '종주국', left(vassal.lord.until));
  for (const v of vassal.list) if (v.id === id) add('vassal', '속국', left(v.until));
  for (const kind of TREATY_ORDER) {
    for (const t of here(treaties.list)) if (t.kind === kind) add(kind, t.name, t.endsAt ? left(t.endsAt) : `${ago(t.at, now)}부터`, kind === 'ally' ? 'green' : '');
  }
  if (clan.mine?.members.some((m) => m.id === id)) add('clan', '같은 클랜', clan.mine.name);
  for (const p of here(ports.borrowed)) add('borrowed', '빌린 항구', left(p.endsAt));
  for (const p of here(ports.lent)) add('lent', '빌려준 항구', left(p.endsAt));
  const got = asks(treaties.offers, ports.offers);
  const sent = asks(treaties.sent, ports.sent);
  if (got) add('got', '제안 받음', got);
  if (sent) add('sent', '답 기다림', sent);
  return out;
}

// 지도에서 나라 이름 아래에 관계를 한 줄 더 적을 나라들 { 나라: 적을 글자 }
export function mapLabels(me, world, now) {
  const out = {};
  for (const [id, o] of Object.entries(world.owners)) {
    const names = relationsOf(me, id, now).filter((r) => ON_MAP.includes(r.kind)).map((r) => r.name);
    if (names.length) out[id] = `${o.nick}\n${names.join(', ')}`;
  }
  return out;
}
