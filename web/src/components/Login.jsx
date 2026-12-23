import { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { auth } from '../firebase.js';
import { inAppGuide, openExternalUrl } from '../inApp.js';
import MapView from './MapView.jsx';
import { useSite } from '../site.js';
import { pauseText } from '../util.js';
import Legal from './Legal.jsx';
import Notice from './Notice.jsx';
import PriceLegend from './PriceLegend.jsx';

const guide = inAppGuide(navigator.userAgent);

export default function Login({ land }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const site = useSite();
  const halt = pauseText(site?.pause, Date.now());
  const login = async () => {
    setError('');
    setBusy(true);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(err?.code)) await signInWithRedirect(auth, provider);
      else if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(err?.code)) setError('로그인하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="login">
      <div className="login-map" aria-hidden="true">{land && <MapView land={land} />}</div>
      <div className="login-box">
        <h1>텍사스 이코노미</h1>
        <p>공부한 시간이 나라 예산이 돼요. 실제 땅값 지도 위에 나라를 세우고, 세금과 예산과 주식으로 키워서 GDP를 겨뤄 보세요.</p>
        {halt && <p className="banner warn" role="status">{halt}</p>}
        {guide && <p className="banner warn">{guide.text}</p>}
        {guide?.button && <button className="btn solid big-btn" onClick={() => { window.location.href = openExternalUrl(window.location.href); }}>다른 브라우저로 열기</button>}
        <button className={guide ? 'btn big-btn' : 'btn solid big-btn'} onClick={login} disabled={busy}>구글 계정으로 로그인</button>
        {error && <p className="banner warn">{error}</p>}
        <p className="small muted">텍사스 플래너와 같은 계정으로 로그인하면 공부 기록이 이어져요.</p>
        <p className="small muted">로그인하면 <a href="/terms" target="_blank" rel="noreferrer">이용약관</a>과 <a href="/privacy" target="_blank" rel="noreferrer">개인정보처리방침</a>에 동의하고, 만 14세 이상임을 확인하는 것으로 봐요.</p>
        <p className="legal"><Legal /></p>
      </div>
      <PriceLegend />
      <Notice posted={site && site.notices} />
    </main>
  );
}
