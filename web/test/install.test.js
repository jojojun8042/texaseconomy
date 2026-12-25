// 앱 정보, 아이콘, 서비스 워커가 설치 조건에 맞는지, 옛 화면이나 게임 데이터를 붙잡아 두지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const web = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, web), 'utf8');
const pngSize = (path) => { const b = readFileSync(new URL(path, web)); assert.equal(b.toString('latin1', 1, 4), 'PNG', path); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

test('앱 정보에 설치에 필요한 것이 다 있고 아이콘 크기가 적힌 그대로다', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.name, '텍사스 이코노미');
  assert.equal(m.start_url, '/');
  assert.equal(m.display, 'standalone');
  for (const icon of m.icons) assert.equal(pngSize(`public${icon.src}`), icon.sizes, icon.src);
  const any = m.icons.filter((i) => i.purpose === 'any').map((i) => i.sizes);
  assert.deepEqual(any, ['192x192', '512x512']);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});

test('첫 페이지가 앱 정보와 아이폰 아이콘을 가리키고 설치 신호를 받아 둔다', () => {
  const html = read('index.html');
  for (const [, path] of html.matchAll(/<link rel="(?:manifest|icon|apple-touch-icon)" href="([^"]+)"/g)) assert.ok(existsSync(new URL(`public${path}`, web)), path);
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
  assert.equal(pngSize('public/apple-touch-icon.png'), '180x180');

  const on = {};
  const window = {};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { window, addEventListener: (name, f) => { on[name] = f; } });
  let stopped = false;
  const e = { preventDefault: () => { stopped = true; } };
  on.beforeinstallprompt(e);
  assert.ok(stopped);
  assert.equal(window.__install, e);
  on.appinstalled();
  assert.equal(window.__install, null);
});

// 카카오톡 같은 앱은 이 줄들을 읽어서 링크 미리보기를 만든다. 그림 주소는 https부터 다 적어야 한다
test('링크를 보내면 뜨는 그림이 있고 적힌 크기 그대로다', () => {
  const html = read('index.html');
  const meta = (name) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];
  const image = meta('og:image');
  assert.ok(image, 'og:image');
  const { origin, pathname } = new URL(image);
  assert.equal(origin, 'https://economy.texaschess.kr');
  assert.equal(pngSize(`public${pathname}`), `${meta('og:image:width')}x${meta('og:image:height')}`);
  assert.match(meta('og:image:alt'), /Texas Economy/);
  assert.match(meta('og:description'), /공부로 국가 운영하기/);
  assert.equal(meta('twitter:card'), 'summary_large_image');
});

// 서비스 워커를 가짜 브라우저에서 돌린다. caches는 일부러 주지 않아서, 무엇이든 저장하려 하면 시험이 실패한다
function worker(fetch) {
  const on = {};
  const self = { addEventListener: (name, f) => { on[name] = f; }, skipWaiting() {}, clients: { claim: async () => {} } };
  vm.runInNewContext(read('public/sw.js'), { self, fetch, Response });
  return (request) => { let answer = null; on.fetch({ request, respondWith: (r) => { answer = r; } }); return answer; };
}
const PAGE = { mode: 'navigate', method: 'GET', url: 'https://economy.texaschess.kr/' };

test('화면은 늘 인터넷에서 새로 받는다', async () => {
  let n = 0;
  const open = worker(async () => new Response(`화면 ${++n}`));
  assert.equal(await (await open(PAGE)).text(), '화면 1');
  assert.equal(await (await open(PAGE)).text(), '화면 2');
});

test('게임 서버와 다른 파일 요청에는 손대지 않는다', () => {
  const open = worker(async () => new Response('x'));
  assert.equal(open({ mode: 'cors', method: 'GET', url: 'https://economy.texaschess.kr/api/me' }), null);
  assert.equal(open({ mode: 'cors', method: 'POST', url: 'https://economy.texaschess.kr/api/order' }), null);
  assert.equal(open({ mode: 'no-cors', method: 'GET', url: 'https://economy.texaschess.kr/assets/index.js' }), null);
});

test('인터넷이 끊기면 안내 화면을 보여 준다', async () => {
  const open = worker(async () => { throw new TypeError('Failed to fetch'); });
  const res = await open(PAGE);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /인터넷에 연결되지 않았어요/);
});
