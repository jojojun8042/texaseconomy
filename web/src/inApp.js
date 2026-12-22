// 카카오톡이나 인스타그램 같은 앱 안의 브라우저에서는 구글이 로그인을 막는다. 플래너와 같은 앱 목록과 문구를 쓴다
const IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\/|DaumApps|everytimeApp|; wv\)/i;

// ua: 브라우저가 스스로를 소개하는 글(navigator.userAgent)
export const isInApp = (ua) => IN_APP.test(ua);

// 로그인 화면에 보여 줄 안내. 크롬이나 사파리 같은 일반 브라우저면 null
export function inAppGuide(ua) {
  if (/KAKAOTALK/i.test(ua)) return { button: true, text: '카카오톡 안에서는 구글 로그인이 막혀 있어요. 아래 버튼을 눌러 다른 브라우저로 열어 주세요.' };
  if (isInApp(ua)) return { button: false, text: '이 앱 안의 브라우저에서는 구글 로그인이 막혀 있어요. 메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리로 열어 주세요.' };
  return null;
}

// 카카오톡에게 이 주소를 휴대폰의 기본 브라우저로 열어 달라고 하는 주소
export const openExternalUrl = (href) => `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`;
