import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { fetchVersion, isBusy, watchVersion } from './update.js';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';

if (import.meta.env.PROD) {
  // 앱 설치 창과 인터넷이 끊겼을 때의 안내
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  watchVersion({ version: __APP_VERSION__, doc: document, fetchVersion, isBusy, reload: () => window.location.reload() });
}

// 관리자 화면은 주소가 /admin일 때만 따로 불러온다. 볼 수 있는지는 서버가 정한다
const Admin = lazy(() => import('./components/Admin.jsx'));
const isAdminPage = /^\/admin\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')).render(<StrictMode>{isAdminPage ? <Suspense><Admin /></Suspense> : <App />}</StrictMode>);
