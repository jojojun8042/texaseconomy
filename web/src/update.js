// 휴대폰 앱은 며칠씩 열린 채로 있어서, 다시 볼 때마다 새 버전이 나왔는지 물어보고 나왔으면 새로 연다.

// 배포할 때 함께 올라가는 파일에서 지금 사이트의 버전을 읽는다 (vite.config.js가 만든다)
export const fetchVersion = async () => (await (await fetch('/version.json', { cache: 'no-store' })).json()).version;

// 입력칸이나 창이 열려 있거나, 튜토리얼을 하거나, 지도에서 칸을 고르거나, 로그인하는 중이면 새로 열지 않고 기다린다
export const isBusy = () => !!document.querySelector('input, select, textarea, dialog[open], .picking, .tut, .login button:disabled');

export function watchVersion({ version, doc, fetchVersion, isBusy, reload }) {
  let fresh = false; // 새 버전이 나왔는데 아직 안 열었다
  const tryReload = () => {
    if (!fresh || isBusy()) return;
    fresh = false;
    reload();
  };
  doc.addEventListener('visibilitychange', async () => {
    if (doc.hidden) return;
    try {
      const now = await fetchVersion();
      fresh = !!now && now !== version;
    } catch {
      return; // 인터넷이 끊겼으면 다음에 다시 물어본다
    }
    tryReload();
  });
  setInterval(tryReload, 5000);
}

// 따로 불러오는 화면을 받지 못했을 때(배포 직후나 인터넷 문제) 빈 화면 대신 Retry를 보여 준다
export const orRetry = (load, Retry) => () => load().catch(() => ({ default: Retry }));
