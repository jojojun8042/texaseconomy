import { useState } from 'react';
import { api } from '../api.js';
import { RULES } from '../../../shared/rules.js';
import { pauseText, td } from '../util.js';
import { dropInvite, keptInvite } from '../invite.js';
import Legal from './Legal.jsx';

// 처음 온 사람이 나라 이름을 정하는 화면
export default function Register({ me, onDone }) {
  const [nick, setNick] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [invite] = useState(() => keptInvite(globalThis.localStorage));
  const halt = pauseText(me.pause, me.now);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('register', { nick, invite });
      dropInvite(localStorage);
      onDone(r);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <main className="center">
      <form className="register" onSubmit={send}>
        <h1>나라 이름을 정해 주세요</h1>
        <p>지도와 순위에서 모두에게 보이는 이름이에요. 설정에서 언제든 바꿀 수 있어요.</p>
        <label className="num"><span>한글, 영어, 숫자, _로 2~12자</span><span className="num-box"><input value={nick} maxLength={12} autoFocus onChange={(e) => setNick(e.target.value)} /></span></label>
        {invite && <p className="banner">친구의 초대로 왔어요. 가입하고 3시간을 공부하면 친구와 나 모두 500 TD를 받아요.</p>}
        {halt && <p className="banner warn" role="status">{halt}</p>}
        {error && <p className="banner warn">{error}</p>}
        <button className="btn solid big-btn" disabled={busy || nick.trim().length < 2}>{busy ? '나라를 만드는 중' : '나라 만들기'}</button>
        <p className="small muted">시작 예산 {td({ ...RULES, ...me.rules }.startMoney)}를 받아요. 텍사스 랜드를 했다면 가지고 있던 포인트와 땅, 건물, 인구도 예산으로 바꿔서 더해 드려요.</p>
        <p className="legal"><Legal /></p>
      </form>
    </main>
  );
}
