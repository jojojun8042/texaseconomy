// 친구 초대: 링크 복사와 초대한 친구 목록
import { useGame } from '../game.js';
import { inviteLink } from '../invite.js';
import { Empty, Section } from './Ui.jsx';

export default function Invite() {
  const { me, act, toast } = useGame();
  const { code, friends, waiting } = me.invite;
  const { from } = me.attend;
  const link = code && inviteLink(location.origin, code);
  const share = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: '텍사스 이코노미', text: '공부한 시간으로 나라를 키우는 게임이에요. 이 링크로 들어와서 3시간 공부하면 둘 다 500 TD를 받아요.', url: link });
      else { await navigator.clipboard.writeText(link); toast('초대 링크를 복사했어요.'); }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('복사하지 못했어요. 링크를 길게 눌러서 복사해 주세요.', true);
    }
  };
  return (
    <>
      <Section>
        <p>친구가 내 링크로 가입해서 3시간을 공부하면 <b>둘 다 500 TD</b>를 받아요. 몇 명을 초대해도 모두 받아요.</p>
        {from ? <p className="banner warn">{Number(from.slice(5, 7))}월 {Number(from.slice(8))}일부터 초대할 수 있어요.</p>
          : link ? <><p className="invite-link">{link}</p><button className="btn solid" onClick={share}>초대 링크 보내기</button></>
            : <button className="btn solid" onClick={() => act('inviteCode')}>초대 링크 만들기</button>}
        <p className="muted small">처음 가입하는 친구만 쳐요. 이미 하고 있는 친구는 받을 수 없어요.</p>
      </Section>
      {waiting && <Section title="초대받은 보상"><p>나도 친구의 초대로 왔어요. 3시간을 공부하면 500 TD를 받아요.</p></Section>}
      <Section title={friends.length ? `초대한 친구 ${friends.length}명` : '초대한 친구'}>
        {friends.length ? <ul className="list">{friends.map((f) => <li key={f.nick} className="ledger"><b>{f.nick}</b> <span className={f.done ? 'good' : 'muted'}>{f.done ? '500 TD 받음' : '아직 3시간이 안 됐어요'}</span></li>)}</ul> : <Empty>아직 초대한 친구가 없어요.</Empty>}
      </Section>
    </>
  );
}
