import { StrictMode } from 'react';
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

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
