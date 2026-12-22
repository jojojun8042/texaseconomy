// 카카오톡 같은 앱 안의 브라우저를 알아보고 안내하는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { inAppGuide, isInApp, openExternalUrl } from './inApp.js';

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

const NORMAL = {
  '안드로이드 크롬': ANDROID,
  '삼성 인터넷': 'Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  '아이폰 사파리': `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`,
  '아이폰 크롬': `${IPHONE} CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1`,
  '윈도우 크롬': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  '윈도우 엣지': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  '파이어폭스': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0',
};
const KAKAO = {
  '안드로이드 카카오톡': 'Mozilla/5.0 (Linux; Android 15; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 KAKAOTALK/11.8.0',
  '아이폰 카카오톡': `${IPHONE} Mobile/15E148 KAKAOTALK/11.8.0 (INAPP)`,
};
const OTHERS = {
  '안드로이드 인스타그램': `${ANDROID} Instagram 400.0.0.0 Android`,
  '아이폰 인스타그램': `${IPHONE} Mobile/15E148 Instagram 400.0.0.0 (iPhone15,2; iOS 18_5)`,
  '페이스북': `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/530.0.0.0]`,
  '네이버': `${IPHONE} Mobile/15E148 NAVER(inapp; search; 2000; 12.10.0)`,
  '라인': `${IPHONE} Mobile/15E148 Safari Line/15.10.0`,
  '에브리타임': `${IPHONE} Mobile/15E148 everytimeApp`,
};

test('일반 브라우저에는 안내가 없다', () => {
  for (const [name, ua] of Object.entries(NORMAL)) {
    assert.equal(isInApp(ua), false, name);
    assert.equal(inAppGuide(ua), null, name);
  }
});

test('카카오톡 안에서는 버튼으로 여는 안내를 준다', () => {
  for (const [name, ua] of Object.entries(KAKAO)) {
    assert.equal(isInApp(ua), true, name);
    assert.deepEqual(inAppGuide(ua), { button: true, text: '카카오톡 안에서는 구글 로그인이 막혀 있어요. 아래 버튼을 눌러 다른 브라우저로 열어 주세요.' }, name);
  }
});

test('인스타그램 같은 다른 앱 안에서는 메뉴로 여는 안내를 준다', () => {
  for (const [name, ua] of Object.entries(OTHERS)) {
    assert.equal(isInApp(ua), true, name);
    assert.deepEqual(inAppGuide(ua), { button: false, text: '이 앱 안의 브라우저에서는 구글 로그인이 막혀 있어요. 메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리로 열어 주세요.' }, name);
  }
});

test('다른 브라우저로 넘길 때 주소에 붙은 뒷부분도 그대로 넘긴다', () => {
  const page = 'https://economy.texaschess.kr/?a=1&b=2';
  const link = openExternalUrl(page);
  assert.ok(link.startsWith('kakaotalk://web/openExternal?url='));
  assert.equal(new URL(link).searchParams.get('url'), page);
});
