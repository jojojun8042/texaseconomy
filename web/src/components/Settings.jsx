import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase.js';
import { useGame } from '../game.js';
import { api } from '../api.js';
import { useInstall } from '../install.js';
import { AskButton, Section } from './Ui.jsx';
import Help from './Help.jsx';
import Legal from './Legal.jsx';

export default function Settings() {
  const { me, act, toast, startTutorial } = useGame();
  const app = useInstall();
  const [nick, setNick] = useState(me.nation.nick);
  const [sure, setSure] = useState('');
  const remove = () => api('deleteAccount').then(() => window.location.reload()).catch((e) => toast(e.message, true));
  return (
    <>
      <Section title="나라 이름">
        <div className="inline"><label className="num"><span>한글, 영어, 숫자, _로 2~12자</span><span className="num-box"><input value={nick} maxLength={12} onChange={(e) => setNick(e.target.value)} /></span></label><button className="btn" disabled={nick.trim() === me.nation.nick || nick.trim().length < 2} onClick={() => act('rename', { nick }, { done: '나라 이름을 바꿨어요.' })}>바꾸기</button></div>
      </Section>
      <Section title="앱">
        {app.installed
          ? <p className="muted">이 기기에 앱으로 설치했어요. 홈 화면이나 바탕 화면의 아이콘으로 열 수 있어요.</p>
          : <button className="btn" onClick={app.install}>앱으로 설치하기</button>}
        {app.guide && !app.installed && <ol className="steps" role="status">{app.guide.map((t) => <li key={t}>{t}</li>)}</ol>}
      </Section>
      <Section title="게임 방법" side={<button className="link" onClick={startTutorial}>튜토리얼 다시 보기</button>}><Help /></Section>
      {me.play && (
        <Section title="연속 출석과 친구 초대">
          <p>출석과 초대 정보를 저장하는 데 동의했어요.</p>
          <AskButton ask="지금까지 출석한 날과 초대 기록이 지워지고, 친구에게 보낸 초대 링크도 쓸 수 없게 돼요. 이미 받은 보상은 그대로예요." onYes={() => act('playAgree', { on: false }, { done: '동의를 거두고 기록을 지웠어요.' })}>동의 거두기</AskButton>
        </Section>
      )}
      <Section title="계정">
        {auth && <button className="btn" onClick={() => signOut(auth)}>로그아웃</button>}
        <details>
          <summary>게임 기록 삭제</summary>
          <p>나라, 땅, 돈, 주식, 공부 기록이 모두 지워지고 되돌릴 수 없어요. 땅은 빈 땅이 돼요. 텍사스 플래너와 텍사스 랜드의 기록은 그대로예요.</p>
          {me.suspended && <p className="banner warn">이용 정지는 기록을 지우고 다시 가입해도 정지가 끝날 때까지 이어져요. 그래서 회원 식별값과 끝나는 때는 그때까지 남아요. 영구 정지라면 1년 동안 남아요.</p>}
          <label className="num"><span>지우려면 나라 이름을 그대로 적어 주세요</span><span className="num-box"><input value={sure} onChange={(e) => setSure(e.target.value)} /></span></label>
          <AskButton className="btn red" disabled={sure !== me.nation.nick} ask="정말 모두 지워요. 되돌릴 수 없어요." onYes={remove}>게임 기록 삭제하기</AskButton>
        </details>
      </Section>
      <p className="legal"><Legal /></p>
    </>
  );
}
