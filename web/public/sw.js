// 텍사스 이코노미 서비스 워커: 앱 설치 창을 띄울 수 있게 하고, 인터넷이 끊겼을 때 안내를 보여 준다.
// 옛 화면이나 옛 시세가 남지 않도록 아무것도 저장하지 않는다. 화면을 여는 요청 말고는 손대지 않는다.
const OFFLINE = `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#17394d">
<title>텍사스 이코노미</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 24px; box-sizing: border-box; text-align: center; word-break: keep-all; background: #e8eff2; color: #1c2b36; font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif; }
  h1 { font-size: 1.375rem; margin: 0; } p { margin: 0; line-height: 1.6; }
  button { font: inherit; font-weight: 600; min-height: 48px; padding: 8px 20px; border: 0; border-radius: 6px; background: #165a78; color: #fff; }
</style>
<h1>인터넷에 연결되지 않았어요</h1>
<p>텍사스 이코노미는 인터넷이 있어야 할 수 있어요. 연결을 확인하고 다시 열어 주세요.</p>
<button onclick="location.reload()">다시 시도하기</button>
</html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
