import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { fetchVersion, isBusy, orRetry, watchVersion } from './update.js';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';

if (import.meta.env.PROD) {
  // 앱 설치 창과 인터넷이 끊겼을 때의 안내
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  watchVersion({ version: __APP_VERSION__, doc: document, fetchVersion, isBusy, reload: () => window.location.reload() });
}

// 관리자 화면은 주소가 /admin일 때만 따로 불러온다. 볼 수 있는지는 서버가 정한다
const Retry = () => <main className="center"><div className="register"><p>관리자 화면을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.</p><button className="btn solid" onClick={() => window.location.reload()}>다시 열기</button></div></main>;
const Admin = lazy(orRetry(() => import('./components/Admin.jsx'), Retry));
const isAdminPage = /^\/admin\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')).render(<StrictMode>{isAdminPage ? <Suspense fallback={<main className="center"><p className="muted">불러오는 중이에요.</p></main>}><Admin /></Suspense> : <App />}</StrictMode>);
