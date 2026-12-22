import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, give, HOUR, join, land, newGame, step } from '../../worker/test/helper.js';
import { HOME as PRACTICE, practiceServer } from './practice.js';
import { mapLabels, relationsOf } from './relations.js';

const start = (...uids) => {
  const g = newGame();
  uids.forEach((u, i) => { join(g, u, step(i * 2)); g.set(u, { treasury: 9000 }); });
  g.nextDay(8); // 새 나라 보호 기간을 넘긴다
  return g;
};
const seen = (g, uid, id) => relationsOf(g.do(uid, 'me'), id, g.now).map((r) => [r.name, r.note, r.tone]);
const sign = (g, a, b, kind, days) => {
  g.do(a, 'propose', { kind, to: b, days });
  g.do(b, 'answerTreaty', { id: g.do(b, 'me').treaties.offers.find((o) => o.kind === kind).id, accept: true });
};

test('아무 약속도 없는 나라와 내 나라에는 관계가 없다', () => {
  const g = start('a', 'b');
  assert.deepEqual(seen(g, 'a', 'b'), []);
  assert.deepEqual(seen(g, 'a', 'a'), []);
});

test('맺은 조약은 두 나라 모두에 보이고, 제3의 나라에는 안 보인다', () => {
  const g = start('a', 'b', 'c');
  sign(g, 'a', 'b', 'trade'); sign(g, 'a', 'b', 'nap', 5); sign(g, 'a', 'b', 'ally');
  g.now += 3 * HOUR;
  const want = [['동맹', '3시간 전부터', 'green'], ['불가침', '4일 21시간 남았어요', ''], ['무역 협정', '3시간 전부터', '']];
  assert.deepEqual(seen(g, 'a', 'b'), want);
  assert.deepEqual(seen(g, 'b', 'a'), want);
  assert.deepEqual(seen(g, 'c', 'a'), []);
  assert.deepEqual(seen(g, 'a', 'c'), []);
});

test('파기한 조약은 끝날 때까지 남은 시간이 보인다', () => {
  const g = start('a', 'b');
  sign(g, 'a', 'b', 'ally');
  g.do('b', 'breakTreaty', { id: g.do('b', 'me').treaties.list[0].id });
  g.now += HOUR;
  assert.deepEqual(seen(g, 'a', 'b'), [['동맹', '23시간 남았어요', 'green']]);
  g.now += DAY;
  assert.deepEqual(seen(g, 'a', 'b'), []);
});

test('제안은 보낸 쪽과 받은 쪽에 다르게 보이고, 여러 개면 한 줄로 모은다', () => {
  const g = start('a', 'b');
  give(g, 'b', step(3));
  g.run('UPDATE cells SET ports = 1 WHERE cell = ?', step(3));
  g.do('a', 'propose', { kind: 'ally', to: 'b' });
  g.do('a', 'propose', { kind: 'trade', to: 'b' });
  g.do('a', 'portAsk', { to: 'b', days: 3, fee: 0 });
  assert.deepEqual(seen(g, 'a', 'b'), [['답 기다림', '동맹, 무역 협정, 항구 빌리기', '']]);
  assert.deepEqual(seen(g, 'b', 'a'), [['제안 받음', '동맹, 무역 협정, 항구 빌리기', '']]);
});

test('항구를 빌리면 빌린 쪽과 빌려준 쪽이 구분된다', () => {
  const g = start('a', 'b');
  give(g, 'b', step(3));
  g.run('UPDATE cells SET ports = 1 WHERE cell = ?', step(3));
  g.do('a', 'portAsk', { to: 'b', days: 3, fee: 0 });
  g.do('b', 'portAnswer', { id: g.do('b', 'me').ports.offers[0].id, accept: true });
  assert.deepEqual(seen(g, 'a', 'b'), [['빌린 항구', '3일 남았어요', '']]);
  assert.deepEqual(seen(g, 'b', 'a'), [['빌려준 항구', '3일 남았어요', '']]);
});

test('전쟁은 준비할 때와 시작한 뒤가 다르고, 맨 앞에 온다', () => {
  const g = start('a', 'b');
  give(g, 'a', step(1));
  g.do('a', 'declare', { to: 'b' });
  const [soon] = seen(g, 'b', 'a');
  assert.equal(soon[0], '전쟁 준비');
  assert.match(soon[1], /뒤에 시작해요$/);
  assert.equal(soon[2], 'red');
  g.nextDay();
  assert.deepEqual(seen(g, 'a', 'b')[0], ['전쟁 중', '판정 7번 중 0번 끝났어요', 'red']);
});

test('종주국과 속국은 서로 반대로 보인다', () => {
  const g = start('a', 'b');
  g.run('INSERT INTO vassals (uid, lord, until, paid) VALUES (?, ?, ?, 0)', 'b', 'a', g.now + 2 * DAY);
  assert.deepEqual(seen(g, 'b', 'a'), [['종주국', '2일 남았어요', '']]);
  assert.deepEqual(seen(g, 'a', 'b'), [['속국', '2일 남았어요', '']]);
});

test('같은 클랜이면 클랜 이름이 보인다', () => {
  const g = start('a', 'b', 'c');
  g.do('a', 'clanCreate', { name: '텍사스' });
  g.do('b', 'clanJoin', { code: g.do('a', 'me').clan.mine.code });
  assert.deepEqual(seen(g, 'a', 'b'), [], '신청만 했을 때는 아직 같은 클랜이 아니다');
  g.do('a', 'clanAnswer', { id: 'b', accept: true });
  assert.deepEqual(seen(g, 'b', 'a'), [['같은 클랜', '텍사스', '']]);
  assert.deepEqual(seen(g, 'a', 'a'), []);
  assert.deepEqual(seen(g, 'a', 'c'), []);
});

test('지도 이름표에는 전쟁, 종주국, 속국, 동맹, 불가침만 적는다', () => {
  const g = start('a', 'b', 'c', 'd');
  sign(g, 'a', 'b', 'ally'); sign(g, 'a', 'b', 'nap', 5); sign(g, 'a', 'b', 'trade');
  sign(g, 'a', 'c', 'trade');
  assert.deepEqual(mapLabels(g.do('a', 'me'), g.do('a', 'world'), g.now), { b: 'b_나라\n동맹, 불가침' });
});

test('내 나라뿐인 튜토리얼의 연습 나라에서도 멈추지 않는다', async () => {
  const api = practiceServer(land, () => Date.parse('2026-12-22T10:00:00+09:00'));
  await api('capital', { cell: PRACTICE });
  const [me, world] = [await api('me'), await api('world')];
  assert.deepEqual(mapLabels(me, world, me.now), {});
});
