import { useEffect, useState } from 'react';
import { useGame, useRules } from '../game.js';
import { clanHue } from '../hues.js';
import { td, timeLeft } from '../util.js';
import { AskButton, Empty, Num, Rows, Section, Swatch } from './Ui.jsx';

// 클랜 목록의 줄들. 누르면 클랜원과 가입 신청 버튼이 펼쳐진다. list: 서버의 clans가 준 목록
export function ClanRows({ list, onJoin }) {
  const { me, now, openNation } = useGame();
  const { clanSize } = useRules();
  const { mine, asked, waitUntil } = me.clan;
  const paused = me.pause && now >= me.pause.from && now < me.pause.until;
  const canAsk = !mine && !asked && !waitUntil && !me.suspended && !paused;
  if (!list.length) return <Empty>아직 클랜이 없어요.</Empty>;
  return (
    <ul className="list clans">{list.map((c) => (
      <li key={c.id}>
        <details name="clan">
          <summary>
            <span><Swatch hue={clanHue(c.id)} />{c.name}{c.id === mine?.id && <span className="tag">내 클랜</span>}{c.name === asked && <span className="tag">신청함</span>}</span>
            <span className="muted small">{c.members.length}/{clanSize}명</span>
          </summary>
          <p className="clan-people">{c.members.map((m) => <span key={m.id}><button className="link" onClick={() => openNation(m.id)}>{m.nick}</button>{m.id === c.leader && <span className="tag">클랜장</span>}</span>)}</p>
          {canAsk && (c.stop ? <p className="muted small">{c.stop === 'full' ? '자리가 없어요.' : '나와 전쟁 중인 나라가 있어서 들어갈 수 없어요.'}</p>
            : <button className="btn solid" onClick={() => onJoin(c)}>가입 신청</button>)}
        </details>
      </li>
    ))}</ul>
  );
}

function ClanList() {
  const { me, act, api } = useGame();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [turn, setTurn] = useState(0); // 신청한 뒤에 목록을 새로 받는다
  const size = me.clan.mine?.members.length;
  useEffect(() => { let live = true; setError(''); api('clans').then((r) => live && setList(r.list)).catch((e) => live && setError(e.message)); return () => { live = false; }; }, [api, turn, size]);
  const join = (c) => act('clanJoin', { id: c.id }, { done: `${c.name} 클랜에 가입을 신청했어요. 클랜장이 받아들이면 들어가요.` }).then(() => setTurn((n) => n + 1));
  return (
    <Section title="클랜 목록">
      {error && <p className="banner warn">{error}</p>}
      {list?.length > 0 && <p className="muted small">클랜을 누르면 클랜원이 보이고, 들어갈 수 있는 클랜에는 가입을 신청할 수 있어요.</p>}
      {list ? <ClanRows list={list} onJoin={join} /> : !error && <p className="muted small">클랜을 불러오는 중이에요.</p>}
    </Section>
  );
}

function Join() {
  const { me, now, act } = useGame();
  const { clanSize } = useRules();
  const { asked, waitUntil } = me.clan;
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  if (waitUntil) return <><p className="banner warn">클랜에서 나온 뒤 24시간 동안은 다른 클랜에 들어갈 수 없어요. {timeLeft(waitUntil, now)} 남았어요.</p><ClanList /></>;
  return (
    <>
      {asked && <div className="offer"><p>{asked} 클랜의 답을 기다리고 있어요. 한 번에 한 클랜에만 신청할 수 있어요.</p><div className="btns"><button className="btn" onClick={() => act('clanCancel', {}, { done: '신청을 취소했어요.' })}>신청 취소</button></div></div>}
      <ClanList />
      {!asked && <Section title="초대 코드로 들어가기">
        <div className="inline"><label className="num"><span>클랜장에게 받은 6글자</span><span className="num-box"><input value={code} maxLength={6} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} /></span></label><button className="btn" disabled={code.length !== 6} onClick={() => act('clanJoin', { code }, { done: '가입을 신청했어요. 클랜장이 받아들이면 들어가요.' })}>신청하기</button></div>
      </Section>}
      <Section title="새 클랜 만들기">
        <p className="muted small">클랜은 {clanSize}명까지 함께해요. 같은 클랜끼리는 선전포고할 수 없고, 클랜 순위로 겨뤄요.</p>
        <div className="inline"><label className="num"><span>클랜 이름 (2~12자)</span><span className="num-box"><input value={name} maxLength={12} onChange={(e) => setName(e.target.value)} /></span></label><button className="btn" disabled={name.trim().length < 2} onClick={() => act('clanCreate', { name }, { done: '클랜을 만들었어요. 초대 코드를 친구에게 알려 주세요.' })}>만들기</button></div>
      </Section>
    </>
  );
}

export default function Clan() {
  const { me, act, openNation, toast } = useGame();
  const { clanSize, clanGrant } = useRules();
  const c = me.clan.mine;
  const [gift, setGift] = useState(null);
  const [grant, setGrant] = useState({ id: '', amount: 100 });
  if (!c) return <Join />;
  const lead = c.leader === me.nation.id;
  const copy = () => navigator.clipboard.writeText(c.code).then(() => toast('초대 코드를 복사했어요.'), () => toast(`초대 코드는 ${c.code}예요.`));
  return (
    <>
      <Section title={c.name}>
        <Rows list={[['초대 코드', <button key="c" className="link code" onClick={copy}>{c.code} 복사</button>], ['금고', td(c.money), 'strong']]} />
      </Section>
      {c.requests.length > 0 && <Section title="가입 신청">{c.requests.map((r) => <div key={r.id} className="offer"><p><button className="link" onClick={() => openNation(r.id)}>{r.nick}</button></p><div className="btns"><button className="btn" onClick={() => act('clanAnswer', { id: r.id, accept: false }, { done: '신청을 거절했어요.' })}>거절하기</button><button className="btn solid" onClick={() => act('clanAnswer', { id: r.id, accept: true }, { done: `${r.nick} 나라가 클랜에 들어왔어요.` })}>받아들이기</button></div></div>)}</Section>}
      <Section title={`클랜원 ${c.members.length} / ${clanSize}`}>
        <ul className="list">{c.members.map((m) => <li key={m.id} className="ledger"><span><button className="link" onClick={() => openNation(m.id)}>{m.nick}</button>{m.id === c.leader && <span className="tag">클랜장</span>}</span>{lead && m.id !== me.nation.id && <AskButton className="btn mini-btn" ask={`${m.nick} 나라를 내보내요. 24시간 동안 다른 클랜에 못 들어가요.`} onYes={() => act('clanKick', { id: m.id }, { done: `${m.nick} 나라를 내보냈어요.` })}>내보내기</AskButton>}</li>)}</ul>
      </Section>
      <Section title="금고">
        <div className="inline"><Num label="기부할 돈" value={gift} onChange={setGift} unit="TD" /><button className="btn" disabled={!gift || gift > me.nation.treasury} onClick={() => act('clanDonate', { amount: gift }, { done: `${td(gift)}를 기부했어요.` }).then(() => setGift(null))}>기부하기</button></div>
        {lead && <><p className="muted small">하루에 한 번, 클랜원 한 명에게 {td(clanGrant)}까지 지원할 수 있어요.</p>
          <div className="inline"><label className="num"><span>받을 나라</span><select value={grant.id} onChange={(e) => setGrant({ ...grant, id: e.target.value })}><option value="">골라 주세요</option>{c.members.map((m) => <option key={m.id} value={m.id}>{m.nick}</option>)}</select></label><Num label="지원할 돈" value={grant.amount} max={clanGrant} onChange={(v) => setGrant({ ...grant, amount: v })} unit="TD" /><button className="btn" disabled={c.granted || !grant.id || !grant.amount || grant.amount > c.money} onClick={() => act('clanGrant', grant, { done: `${td(grant.amount)}를 지원했어요.` })}>{c.granted ? '오늘은 이미 했어요' : '지원하기'}</button></div></>}
      </Section>
      <ClanList />
      <AskButton className="btn red" ask="클랜에서 나가요. 24시간 동안 다른 클랜에 들어갈 수 없어요." onYes={() => act('clanLeave', {}, { done: '클랜에서 나왔어요.' })}>클랜에서 나가기</AskButton>
    </>
  );
}
