// 튜토리얼: 연습 나라가 진짜 규칙과 똑같이 움직이는지, 서버를 부르지 않는지, 정해진 곳만 눌리는지 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { join, land, newGame, T0, HOUR } from '../../worker/test/helper.js';
import { HOME, SIDE, practiceServer } from '../src/practice.js';
import { cardOf, cellAllowed, mayPress, STEPS, targetsOf, wantsTutorial } from '../src/tutorial.js';

let vite;
before(async () => {
  globalThis.location = { search: '?dev=a' };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

const HIGH_TAX = (policy) => ({ ...policy, taxes: { ...policy.taxes, income: 25 } });
const start = () => practiceServer(land, () => T0);

// 화면이 쓰는 값만 견준다. 진짜 서버의 답에는 연습에 필요 없는 것이 더 들어 있다
const facts = ({ nation: n, cells, gdp }) => ({
  ...Object.fromEntries(['capital', 'pop', 'capacity', 'treasury', 'cpi', 'indices', 'policy', 'weekGdp', 'studyMs'].map((k) => [k, n[k]])),
  forecast: n.forecast && Object.fromEntries(['treasury', 'cpi', 'share', 'money', 'indices', 'why'].map((k) => [k, n.forecast[k]])),
  cells, gdp,
});

test('연습 나라의 숫자는 모든 단계에서 진짜 게임과 같다', async () => {
  const g = newGame();
  join(g, 'a', null);
  const api = start();
  const same = async (name, real) => assert.deepEqual(facts(await api('me')), facts(real), name);
  await same('시작', g.do('a', 'me'));
  await api('capital', { cell: HOME });
  await same('수도', g.do('a', 'capital', { cell: HOME }));
  // 진짜 게임에서는 플래너로 1시간 공부한다
  g.now += 2 * HOUR;
  const { synced } = await api('sync');
  const real = g.do('a', 'sync', { logs: [{ id: 'x', end: g.now, segs: [['s', g.now - HOUR, g.now]] }] });
  assert.deepEqual(synced, real.synced);
  await same('공부', real);
  assert.equal((await api('cell', { cell: SIDE })).price, g.do('a', 'cell', { cell: SIDE }).price);
  await api('buyLand', { cell: SIDE });
  await same('땅', g.do('a', 'buyLand', { cell: SIDE }));
  await api('build', { cell: SIDE, kind: 'farm' });
  await same('농장', g.do('a', 'build', { cell: SIDE, kind: 'farm' }));
  const policy = HIGH_TAX(g.do('a', 'me').nation.policy);
  const ahead = (await api('preview', { policy })).forecast;
  const realAhead = g.do('a', 'preview', { policy }).forecast;
  assert.deepEqual([ahead.treasury, ahead.indices], [realAhead.treasury, realAhead.indices]);
  await api('policy', { policy });
  await same('세금', g.do('a', 'policy', { policy }));
  await api('nextDay');
  g.nextDay();
  await same('정산', g.do('a', 'me'));
});

test('안내 문구에 적은 숫자가 규칙과 맞는다', async () => {
  const text = (id) => STEPS.find((s) => s.id === id).text;
  const api = start();
  await api('capital', { cell: HOME });
  assert.equal((await api('sync')).synced.td, 100);
  assert.match(text('study'), /1시간 공부하면 100 TD/);
  await api('buyLand', { cell: SIDE });
  const { nation } = await api('build', { cell: SIDE, kind: 'farm' });
  assert.equal(nation.forecast.money.facility, 10);
  assert.equal(nation.forecast.money.upkeep, 2);
  assert.match(text('farm'), /10 TD.*2 TD/);
  const taxed = (await api('preview', { policy: HIGH_TAX(nation.policy) })).forecast;
  assert.ok(taxed.treasury > nation.forecast.treasury, '세금을 올리면 내일 국고는 는다');
  assert.ok(taxed.indices.happy < nation.indices.happy, '행복은 떨어진다');
});

test('연습 서버는 인터넷을 쓰지 않고, 튜토리얼에 없는 일은 거절한다', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('서버를 불렀다'));
  const api = start();
  await api('capital', { cell: HOME });
  await api('sync');
  await api('nextDay');
  for (const op of ['deleteAccount', 'rename', 'order', 'declare', 'print']) await assert.rejects(api(op), /튜토리얼/, op);
});

test('새로 시작할 때마다 연습 나라는 처음부터다', async () => {
  await start()('capital', { cell: HOME });
  assert.equal((await start()('me')).nation.capital, null);
});

test('튜토리얼에서 여는 화면은 api.js를 직접 부르지 않는다', () => {
  for (const f of ['Cell', 'Economy', 'Nation', 'MapView', 'Ui', 'Tutorial']) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/components/${f}.jsx`, import.meta.url), 'utf8'), /from '\.\.\/api\.js'/, f);
  }
});

test('아직 안 본 사람 모두에게 저절로 뜨고, 본 사람에게는 안 뜬다', () => {
  assert.equal(wantsTutorial({ capital: null, tutorialDone: false }), true, '이름만 정한 사람');
  assert.equal(wantsTutorial({ capital: HOME, tutorialDone: false }), true, '이미 하던 사람');
  assert.equal(wantsTutorial({ capital: HOME, tutorialDone: true }), false, '본 사람');
  assert.equal(wantsTutorial(null), false, '아직 나라 이름을 안 정했다');
  assert.equal(wantsTutorial({ capital: HOME }), false, '서버가 표시를 모르면 띄우지 않는다');
});

test('마지막 카드는 하던 사람에게 내 나라로 돌아가자고 한다', () => {
  const end = STEPS.at(-1);
  assert.deepEqual(cardOf(end, false), { text: '연습이 끝났어요. 이제 진짜 수도를 골라 주세요.', button: '게임 시작하기' });
  assert.deepEqual(cardOf(end, true), { text: '연습이 끝났어요. 이제 내 나라로 돌아갈게요.', button: '내 나라로 돌아가기' });
  assert.equal(cardOf(STEPS[0], true).text, STEPS[0].text);
  assert.match(cardOf(STEPS[0], true, true).text, /실제 나라와 숫자가 조금 다를 수 있어요/, '관리자가 숫자를 바꿨으면 알려 준다');
  assert.equal(cardOf(end, true, true).text, cardOf(end, true).text);
});

// 화면 요소 흉내: names는 자기와 부모에 붙은 이름표
const el = (...names) => ({ closest: (q) => names.some((n) => q.split(', ').includes(n)) || null });

test('밝은 곳과 안내 창만 눌리고 나머지는 막힌다', () => {
  const target = { contains: (x) => x === inside };
  const inside = el('.menu');
  assert.equal(mayPress('click', inside, target), true);
  assert.equal(mayPress('click', el('.menu'), target), false, '다른 메뉴');
  assert.equal(mayPress('click', el('.panel'), null), false, '누를 곳이 없는 단계');
  assert.equal(mayPress('click', el('.tut-card'), null), true);
  assert.equal(mayPress('wheel', inside, target), false, '확대와 화면 밀기');
  assert.equal(mayPress('dblclick', inside, target), false);
});

test('지도에서는 노란 칸 하나만 고를 수 있다', () => {
  const step = (id) => STEPS.find((s) => s.id === id);
  assert.equal(cellAllowed(step('capital'), HOME), true);
  assert.equal(cellAllowed(step('capital'), SIDE), false);
  assert.equal(cellAllowed(step('land'), SIDE), true);
  assert.equal(cellAllowed(step('farm'), HOME), false);
  assert.equal(cellAllowed(step('capital'), null), false);
});

test('단계마다 해야 할 일을 하면 끝난 것으로 본다', async () => {
  const api = start();
  const done = async (id) => STEPS.find((s) => s.id === id).done(await api('me'));
  const todo = [
    ['capital', () => api('capital', { cell: HOME })], ['study', () => api('sync')], ['land', () => api('buyLand', { cell: SIDE })], ['farm', () => api('build', { cell: SIDE, kind: 'farm' })],
    ['tax', async () => api('policy', { policy: HIGH_TAX((await api('me')).nation.policy) })], ['day', () => api('nextDay')],
  ];
  for (const [id, run] of todo) {
    assert.equal(await done(id), false, `${id} 하기 전`);
    await run();
    assert.equal(await done(id), true, `${id} 한 뒤`);
  }
});

test('소득세는 25%가 되기 전까지 슬라이더를, 그 뒤에는 저장하기를 가리킨다', () => {
  const step = STEPS.find((s) => s.id === 'tax');
  const page = (income) => ({ querySelector: (q) => (q.includes('tax-income') ? { value: String(income) } : null) });
  assert.equal(targetsOf(step, page(20))[0], 'tax-income');
  assert.equal(targetsOf(step, page(24))[0], 'tax-income');
  assert.equal(targetsOf(step, page(25))[0], 'policy-save');
});

test('가리킬 곳의 이름표가 실제 화면에 모두 있다', async () => {
  const api = start();
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const draw = async (file, name, props) => {
    const { [name]: Part } = await vite.ssrLoadModule(`/src/components/${file}.jsx`);
    const me = await api('me');
    const game = { me, world: await api('world'), land, api, way: () => false, setSea() {}, now: me.now, act() {}, go() {}, show() {}, sync() {}, toast() {} };
    return renderToString(React.createElement(Game.Provider, { value: game }, React.createElement(Part, props)));
  };
  const { AskButton } = await vite.ssrLoadModule('/src/components/Ui.jsx');
  assert.match(renderToString(React.createElement(AskButton, { tut: 'capital' }, '여기를 수도로 정하기')), /data-tut="capital"/);
  assert.match(fs.readFileSync(new URL('../src/components/Cell.jsx', import.meta.url), 'utf8'), /tut="capital"/);
  await api('capital', { cell: HOME });
  await api('sync');
  const nation = await draw('Nation', 'default');
  for (const k of ['sync', 'index-happy']) assert.match(nation, new RegExp(`data-tut="${k}"`));
  assert.match(await draw('Cell', 'Buy', { info: await api('cell', { cell: SIDE }) }), /data-tut="buy"[^>]*>139 TD에 사기/);
  await api('buyLand', { cell: SIDE });
  const info = await api('cell', { cell: SIDE });
  assert.match(await draw('Cell', 'Mine', { info, row: info.row }), /data-tut="build-farm"[^>]*>200(<!-- -->)? TD에 짓기/);
  assert.match(await draw('Economy', 'default'), /data-tut="tax-income"/);
});

test('튜토리얼 문구는 존댓말이고 이모티콘이 없다', () => {
  for (const s of STEPS) {
    for (const t of [cardOf(s, false).text, cardOf(s, true).text]) {
      assert.match(t, /요\.$/, s.id);
      assert.doesNotMatch(t, /\p{Extended_Pictographic}/u, s.id);
    }
  }
});

test('설정에서 튜토리얼을 다시 볼 수 있다', async () => {
  const g = newGame();
  join(g, 'a', HOME);
  const { default: Settings } = await vite.ssrLoadModule('/src/components/Settings.jsx');
  const { Game } = await vite.ssrLoadModule('/src/game.js');
  const html = renderToString(React.createElement(Game.Provider, { value: { me: g.do('a', 'me'), act() {}, toast() {}, startTutorial() {} } }, React.createElement(Settings)));
  assert.match(html, />튜토리얼 다시 보기</);
});

test('튜토리얼 중의 알림은 누를 버튼을 가리지 않게 안내 창 안에 나온다', async () => {
  const { default: Tutorial } = await vite.ssrLoadModule('/src/components/Tutorial.jsx');
  const html = renderToString(React.createElement(Tutorial, { step: STEPS[0], started: false, note: '139 TD에 땅을 샀어요.', mapRef: { current: null } }));
  assert.match(html, /<div class="tut-card[^>]*><p class="[^"]*"[^>]*>139 TD에 땅을 샀어요\.<\/p>/);
  assert.match(fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8'), /\{message && !task && <p/);
});
