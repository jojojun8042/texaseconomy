// 텍사스 플래너와 같은 Firebase 프로젝트를 쓴다 (같은 구글 계정 = 같은 공부 기록)
// 이 값들은 웹사이트에 공개되어도 괜찮은 값이다.
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const config = {
  apiKey: 'AIzaSyCKFP7u81U99wEBpuaPlTKVwafmOUcP4LE',
  authDomain: 'study-planner-57356.firebaseapp.com',
  projectId: 'study-planner-57356',
  storageBucket: 'study-planner-57356.firebasestorage.app',
  messagingSenderId: '455124768262',
  appId: '1:455124768262:web:d7e3728b5c6da623c3d587',
};

// 내 컴퓨터에서 시험할 때: 주소에 ?dev=이름을 붙이면 로그인 없이 그 사용자로 들어간다 (개발 서버에서만 된다)
export const DEV_UID = import.meta.env.DEV ? new URLSearchParams(location.search).get('dev') || '' : '';
export const auth = DEV_UID ? null : getAuth(initializeApp(config));
// 주소에 &skip=8을 더 붙이면 8일 뒤인 것처럼 시험할 수 있다
export const DEV_SKIP = DEV_UID ? Number(new URLSearchParams(location.search).get('skip') || 0) * 86400000 : 0;
