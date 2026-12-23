// 연속 출석과 친구 초대에 쓰는 정보를 저장해도 되는지 묻는다
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../game.js';
import { openAtTop } from '../notices.js';

const KEY = 'economy-play-later'; // 창을 한 번 닫았는지
const wasAsked = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };

export function PlayFacts() {
  return (
    <ul className="plain">
      <li><b>저장하는 것</b>: 출석한 날과 받은 보상, 초대 코드, 누구의 초대로 가입했는지, 초대 보상을 받을 때까지 더한 공부 시간</li>
      <li><b>쓰는 곳</b>: 연속 출석과 친구 초대 보상을 주는 데만 써요. 나를 초대한 친구에게는 내 나라 이름과 3시간을 채웠는지가 보여요.</li>
      <li><b>지우는 때</b>: 동의를 거두거나 게임 기록을 삭제하면 지워요. 초대 보상을 이미 받았다는 표시만 남아요.</li>
      <li>동의하지 않아도 게임의 다른 기능은 그대로 쓸 수 있어요. 마음이 바뀌면 설정에서 동의를 거둘 수 있어요.</li>
    </ul>
  );
}

const useAgree = () => { const { act } = useGame(); return () => act('playAgree', { on: true }, { done: '이제 출석과 초대를 쓸 수 있어요.' }); };
const Policy = () => <p className="small muted">자세한 내용은 <a href="/privacy" target="_blank" rel="noreferrer">개인정보처리방침</a>에 있어요.</p>;

// 출석과 초대 화면에서 묻는 것
export function PlayAsk() {
  const agree = useAgree();
  return <div className="play-ask"><p>하루 30분씩 이어서 공부하거나 친구를 초대하면 보상을 받아요. 시작하려면 아래 정보를 저장하는 데 동의해 주세요.</p><PlayFacts /><Policy /><button className="btn solid" onClick={agree}>동의하고 시작하기</button></div>;
}

// 처음 한 번 저절로 뜨는 창
export default function PlayConsent() {
  const { me } = useGame();
  const [open, setOpen] = useState(() => !wasAsked());
  const box = useRef(null);
  const agree = useAgree();
  const show = open && !me.play && !!me.nation.capital;
  useEffect(() => { if (show) openAtTop(box.current); }, [show]);
  if (!show) return null;
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* 다음에 한 번 더 묻는다 */ } setOpen(false); };
  return (
    <dialog ref={box} className="notice" onClose={close} aria-labelledby="play-title">
      <h2 id="play-title">연속 출석과 친구 초대를 시작할까요?</h2>
      <p>3일 연속 출석하면 100 TD, 초대한 친구가 3시간을 공부하면 둘 다 500 TD를 받아요. 동의하면 오늘부터 바로 쓸 수 있어요.</p>
      <PlayFacts /><Policy />
      <div className="two-btns"><button className="btn" autoFocus onClick={() => box.current.close()}>나중에</button><button className="btn solid" onClick={async () => { if (await agree()) box.current?.close(); }}>동의하고 시작하기</button></div>
    </dialog>
  );
}
