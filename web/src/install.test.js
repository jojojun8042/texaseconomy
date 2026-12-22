// 브라우저마다 맞는 설치 방법을 알려 주는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { installGuide } from './install.js';

const guide = (ua, touch) => installGuide(ua, touch).join(' ');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

test('카카오톡 같은 앱 안에서는 다른 브라우저로 열라고 한다', () => {
  assert.match(guide(`${IPHONE} Mobile/15E148 KAKAOTALK/11.8.0 (INAPP)`), /다른 브라우저로 열기/);
  assert.match(guide(`${ANDROID} Instagram 400.0.0.0 Android`), /다른 브라우저로 열기/);
});

test('아이폰과 아이패드는 공유 버튼에서 홈 화면에 추가한다', () => {
  assert.match(guide(`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`), /공유.*홈 화면에 추가/);
  assert.match(guide(`${MAC} Version/18.5 Safari/605.1.15`, 5), /공유.*홈 화면에 추가/, '아이패드는 맥이라고 소개하지만 손가락으로 만지는 화면이다');
});

test('맥 사파리는 Dock에 추가한다', () => {
  assert.match(guide(`${MAC} Version/18.5 Safari/605.1.15`), /파일.*Dock에 추가/);
  assert.doesNotMatch(guide('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'), /Dock/);
});

test('컴퓨터 파이어폭스는 크롬이나 엣지로 열라고 한다', () => {
  assert.match(guide('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0'), /크롬이나 엣지/);
  assert.match(guide('Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0'), /브라우저 메뉴/);
});

test('그 밖에는 브라우저 메뉴에서 설치한다', () => {
  assert.match(guide(ANDROID), /브라우저 메뉴.*앱 설치/);
});
