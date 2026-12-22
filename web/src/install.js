// 앱으로 설치: 브라우저가 설치 창을 띄울 수 있으면 띄우고, 아니면 그 브라우저에서 설치하는 방법을 알려 준다.
// 설치할 수 있다는 신호(beforeinstallprompt)는 화면 코드보다 먼저 올 수 있어서 index.html에서 받아 둔다.
import { useEffect, useState } from 'react';
import { isInApp } from './inApp.js';

export function installGuide(ua, touchPoints = 0) {
  if (isInApp(ua)) {
    return ['카카오톡 같은 앱 안에서는 설치할 수 없어요.', '메뉴에서 [다른 브라우저로 열기]를 눌러요.', '열린 크롬이나 사파리에서 이 버튼을 다시 눌러요.'];
  }
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) {
    return ['사파리의 공유 버튼을 눌러요. 안 보이면 점 세 개 버튼 안에 있어요.', '[홈 화면에 추가]를 눌러요.', '[웹 앱으로 열기]가 보이면 켜 둔 채로 [추가]를 눌러요.'];
  }
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Firefox/.test(ua)) {
    return ['화면 맨 위 메뉴에서 [파일]을 눌러요.', '[Dock에 추가]를 눌러요.'];
  }
  if (/Firefox/.test(ua) && !/Android/.test(ua)) return ['파이어폭스에서는 앱으로 설치할 수 없어요.', '크롬이나 엣지로 열어서 이 버튼을 다시 눌러요.'];
  return ['이미 설치했다면 홈 화면이나 바탕 화면의 아이콘으로 열 수 있어요.', '아직이라면 브라우저 메뉴를 열어요.', '[앱 설치] 또는 [홈 화면에 추가]를 눌러요.'];
}

// 지금 설치한 앱으로 열었는지
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function useInstall() {
  const [installed, setInstalled] = useState(standalone);
  const [guide, setGuide] = useState(null);
  useEffect(() => {
    const on = () => setInstalled(true);
    window.addEventListener('appinstalled', on);
    return () => window.removeEventListener('appinstalled', on);
  }, []);
  async function install() {
    const e = window.__install;
    if (!e) {
      setGuide(installGuide(navigator.userAgent, navigator.maxTouchPoints));
      return;
    }
    window.__install = null; // 설치 창은 한 번만 띄울 수 있다
    setGuide(null);
    e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === 'accepted') setInstalled(true);
  }
  return { installed, guide, install };
}
