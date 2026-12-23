// 외교: 다른 나라 보기, 조약, 대출 제안, 속국
import { useEffect, useState } from 'react';
import { useGame } from '../game.js';
import { api } from '../api.js';
import { ago, count, td, timeLeft } from '../util.js';
import { cellBonus } from '../../../shared/landmarks.js';
import { PORT_DAYS } from '../../../shared/port.js';
import { josa } from '../../../shared/josa.js';
import { relationsOf } from '../relations.js';
import { AskButton, Empty, Num, Rows, Section, Swatch, Tabs } from './Ui.jsx';
import Icon from './Icon.jsx';
import SeaButton from './SeaButton.jsx';
import RelationTags from './RelationTags.jsx';

const KINDS = { ally: ['동맹', '서로 지원군을 보낼 수 있고 선전포고할 수 없어요. 3개까지 맺어요.'], nap: ['불가침', '정한 기간 동안 서로 공격하지 않아요. 어기면 신용등급이 떨어져요.'], trade: ['무역 협정', '서로 땅을 살 때 관세가 없고, 붙어 있지 않은 땅도 살 수 있어요.'] };

export function Relations({ n }) {
  const { me, now } = useGame();
  const list = relationsOf(me, n.id, now);
  return (
    <Section title="우리나라와의 관계">
      {list.length ? <Rows list={list.map((r) => [r.name, r.note, r.kind === 'war' && 'bad'])} /> : <Empty>아직 맺은 관계가 없어요.</Empty>}
    </Section>
  );
}

export function Propose({ n }) {
  const { me, act } = useGame();
  const [days, setDays] = useState(7);
  const { list, sent, offers } = me.treaties;
  // 이미 맺었거나 답을 기다리는 조약은 또 제안할 수 없어서, 버튼 대신 지금 상태를 보여 준다
  const state = (kind) => {
    const has = (treaties) => treaties.some((t) => t.kind === kind && t.with.id === n.id);
    return has(list) ? '맺었어요' : has(sent) ? '답을 기다려요' : has(offers) ? '제안을 받았어요' : null;
  };
  return (
    <Section title="조약 제안">
      <ul className="builds">{Object.entries(KINDS).map(([kind, [name, help]]) => (
        <li key={kind}><span><b>{name}</b><small>{help}</small></span>
          {state(kind) ? <em className="small">{state(kind)}</em> : <>{kind === 'nap' && <Num label="기간" value={days} min={1} max={30} onChange={setDays} unit="일" />}
          <button className="btn mini-btn" disabled={kind === 'nap' && !days} onClick={() => act('propose', { kind, to: n.id, days }, { done: `${n.nick}에 ${josa(name, '을', '를')} 제안했어요. 48시간 안에 답이 와요.` })}>제안하기</button></>}</li>
      ))}</ul>
    </Section>
  );
}

export function PortAsk({ n }) {
  const { me, now, act } = useGame();
  const [days, setDays] = useState(7);
  const [fee, setFee] = useState(0);
  if (!n.ports) return null;
  const using = me.ports.borrowed.find((p) => p.with.id === n.id);
  const asked = me.ports.sent.some((p) => p.with.id === n.id);
  return (
    <Section title="항구 빌리기" side={<span className="muted small">항구 {n.ports}곳</span>}>
      {using ? <><p>이 나라 항구를 빌려 쓰고 있어요. {timeLeft(using.endsAt, now)} 남았어요.</p><SeaButton /></> : asked ? <p className="muted">항구를 빌려 달라고 부탁하고 답을 기다리는 중이에요.</p> : (
        <>
          <p className="muted small">주인이 받아들이면 기간 동안 이 나라 항구로 바다를 건너 땅을 살 수 있어요. 사용료는 받아들일 때 한 번 내고, 48시간 안에 답이 없으면 거절로 쳐요.</p>
          <div className="inline"><Num label={`기간 (1~${PORT_DAYS}일)`} value={days} min={1} max={PORT_DAYS} onChange={setDays} unit="일" /><Num label="사용료" value={fee} max={me.nation.treasury} onChange={setFee} unit="TD" /></div>
          <button className="btn solid" disabled={!days || fee === null} onClick={() => act('portAsk', { to: n.id, days, fee }, { done: `${n.nick}에 항구를 빌려 달라고 부탁했어요.` })}>부탁하기</button>
        </>
      )}
    </Section>
  );
}

function Lend({ n }) {
  const { me, act, choose } = useGame();
  const [o, setO] = useState({ amount: null, rate: 1, days: 7, cells: [] });
  const set = (k) => (v) => setO({ ...o, [k]: v });
  const ready = o.amount && o.rate !== null && o.days && o.cells.length;
  if (!n.land.length) return null;
  return (
    <Section title="돈 빌려주기">
      <p className="muted small">상대가 받아들이면 바로 돈이 건너가요. 기간 안에 못 갚으면 담보로 잡은 땅이 내 것이 돼요.</p>
      <div className="inline three"><Num label="금액" value={o.amount} max={me.nation.treasury} onChange={set('amount')} unit="TD" /><Num label="하루 이자" value={o.rate} max={3} step={0.1} onChange={set('rate')} unit="%" /><Num label="기간" value={o.days} min={1} max={30} onChange={set('days')} unit="일" /></div>
      <div className="btns"><button className="btn" onClick={() => choose({ title: '담보로 잡을 칸을 골라 주세요', allowed: n.land, chosen: o.cells, max: 50 }).then((cells) => cells && setO((x) => ({ ...x, cells })))}>담보 고르기{o.cells.length > 0 && ` (${o.cells.length}칸)`}</button>
        <button className="btn solid" disabled={!ready} onClick={() => act('offerLoan', { ...o, to: n.id }, { done: `${n.nick}에 대출을 제안했어요.` })}>제안하기</button></div>
    </Section>
  );
}

function NationCard({ id, back }) {
  const { me, world, now, act, show } = useGame();
  const [n, setN] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; api('nation', { id }).then((r) => live && setN(r)).catch((e) => live && setError(e.message)); return () => { live = false; }; }, [id, me]);
  const top = <button className="link back" onClick={back}><Icon name="back" size={18} />나라 목록</button>;
  if (error) return <>{top}<p className="banner warn">{error}</p></>;
  if (!n) return <>{top}<p className="muted">나라 정보를 가져오는 중이에요.</p></>;
  const mine = n.id === me.nation.id;
  const safe = n.protectedUntil > now;
  return (
    <>
      {top}
      <Section title={<><Swatch hue={world.owners[n.id]?.hue ?? n.hue} /> {n.nick}</>} side={<span className={`grade g${n.credit}`}>신용 {n.credit}</span>}>
        <Rows list={[['인구', `${count(n.pop)}명`], ['땅', `${n.cells}칸`], ['최근 7일 실질 GDP', td(n.weekGdp)], n.clan && ['클랜', n.clan], n.lord && ['종주국', n.lord.nick], ['관세', `${n.tariff}%`], ['상태', n.resting ? '7일 넘게 쉬는 나라' : safe ? `보호 기간 ${timeLeft(n.protectedUntil, now)} 남음` : '활동 중']]} />
        {n.badges.length > 0 && <ul className="chips">{n.badges.map((b, i) => <li key={i}>{b.label}</li>)}</ul>}
        {n.capital && <button className="btn" onClick={() => show(n.capital)}>지도에서 보기</button>}
      </Section>
      {!mine && n.capital && me.nation.capital && (
        <>
          <Relations n={n} />
          <Propose n={n} />
          <PortAsk n={n} />
          <Lend n={n} />
          <Section title="선전포고">
            <p className="muted small">내 땅과 붙은 나라나, 내 항구에서 배로 갈 수 있는 나라에만 할 수 있어요. 하루 넘게 준비한 뒤 새벽 5시에 시작하고, 우리나라 행복이 바로 5 떨어져요.</p>
            <AskButton className="btn red" disabled={safe || me.nation.protectedUntil > now} ask={`${n.nick}에 선전포고해요. 되돌릴 수 없고, 상대에게 바로 알려져요.`} onYes={() => act('declare', { to: n.id }, { done: `${n.nick}에 선전포고했어요. 전쟁 메뉴에서 군대를 준비해 주세요.` })}>{me.nation.protectedUntil > now ? '우리나라가 보호 기간이에요' : safe ? '상대가 보호 기간이에요' : '선전포고하기'}</AskButton>
          </Section>
        </>
      )}
    </>
  );
}

function List() {
  const { me, world, openNation, now } = useGame();
  const [q, setQ] = useState('');
  const cells = new Map();
  for (const [, owner] of world.cells) cells.set(owner, (cells.get(owner) || 0) + 1);
  const related = (id) => (relationsOf(me, id, now).length ? 1 : 0); // 관계가 있는 나라를 먼저 보여 준다
  const list = Object.entries(world.owners).filter(([id, o]) => id !== me.nation.id && o.nick.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => related(b[0]) - related(a[0]) || cells.get(b[0]) - cells.get(a[0]));
  return (
    <Section>
      <label className="num"><span>나라 이름으로 찾기</span><span className="num-box"><input value={q} onChange={(e) => setQ(e.target.value)} /></span></label>
      {list.length ? <ul className="list tap">{list.slice(0, 100).map(([id, o]) => <li key={id}><button onClick={() => openNation(id)}><b><Swatch hue={o.hue} />{o.nick}<RelationTags id={id} /></b><span className="muted small">{cells.get(id)}칸{o.clan && `, ${o.clan.name}`}{o.resting ? ', 쉬는 나라' : o.protectedUntil > now ? ', 보호 기간' : ''}</span></button></li>)}</ul> : <Empty>{q ? '그런 이름의 나라가 없어요.' : '아직 다른 나라가 없어요. 친구에게 사이트 주소를 알려 주세요.'}</Empty>}
    </Section>
  );
}

export function Treaties() {
  const { me, now, act, openNation } = useGame();
  const { treaties: t, vassal: v, ports } = me;
  const Name = ({ x }) => <button className="link" onClick={() => openNation(x.id)}>{x.nick}</button>;
  return (
    <>
      {t.offers.map((o) => (
        <div key={o.id} className="offer">
          <p><Name x={o.with} />에서 {o.name}{o.days > 0 && ` ${o.days}일`} 조약을 제안했어요.</p><p className="small">{KINDS[o.kind][1]}</p>
          <div className="btns"><button className="btn" onClick={() => act('answerTreaty', { id: o.id, accept: false }, { done: '제안을 거절했어요.' })}>거절하기</button><button className="btn solid" onClick={() => act('answerTreaty', { id: o.id, accept: true }, { done: `${josa(o.name, '을', '를')} 맺었어요.` })}>받아들이기</button></div>
        </div>
      ))}
      {ports.offers.map((p) => (
        <div key={p.id} className="offer">
          <p><Name x={p.with} />에서 항구를 {p.days}일 동안 빌려 달라고 했어요.</p>
          <p className="small">{p.fee ? `사용료로 ${td(p.fee)}를 받아요.` : '사용료는 없어요.'} 빌려주는 동안에는 항구를 허물거나 그 칸을 팔 수 없고, 중간에 끊을 수 없어요. 두 나라가 전쟁하면 바로 끝나요.</p>
          <div className="btns"><button className="btn" onClick={() => act('portAnswer', { id: p.id, accept: false }, { done: '부탁을 거절했어요.' })}>거절하기</button><button className="btn solid" onClick={() => act('portAnswer', { id: p.id, accept: true }, { done: `${p.with.nick}에 항구를 빌려줬어요.` })}>빌려주기</button></div>
        </div>
      ))}
      {ports.borrowed.length + ports.lent.length + ports.sent.length > 0 && (
        <Section title="항구">
          <ul className="list">
            {ports.borrowed.map((p) => <li key={p.id}><p><b>빌린 항구</b> <Name x={p.with} /></p><span className="muted small">{timeLeft(p.endsAt, now)} 뒤 끝나요</span></li>)}
            {ports.lent.map((p) => <li key={p.id}><p><b>빌려준 항구</b> <Name x={p.with} /></p><span className="muted small">{timeLeft(p.endsAt, now)} 뒤 끝나요</span></li>)}
          </ul>
          {ports.sent.length > 0 && <p className="muted small">답을 기다리는 부탁: {ports.sent.map((p) => `${p.with.nick} ${p.days}일`).join(', ')}</p>}
          {ports.borrowed.length > 0 && <SeaButton />}
        </Section>
      )}
      <Section title="맺은 조약">
        {t.list.length ? <ul className="list">{t.list.map((o) => (
          <li key={o.id}><p><b>{o.name}</b> <Name x={o.with} /></p><span className="muted small">{o.endsAt ? `${timeLeft(o.endsAt, now)} 뒤 끝나요` : `${ago(o.at, now)}부터`}</span>
            {o.kind !== 'nap' && !o.endsAt && <AskButton className="btn mini-btn" ask={`${o.with.nick}에 바로 알려지고, 24시간 뒤에 끝나요.`} onYes={() => act('breakTreaty', { id: o.id }, { done: '조약을 파기했어요. 24시간 뒤에 끝나요.' })}>파기하기</AskButton>}</li>
        ))}</ul> : <Empty>아직 맺은 조약이 없어요. 나라 목록에서 나라를 골라 제안해 주세요.</Empty>}
        {t.sent.length > 0 && <p className="muted small">답을 기다리는 제안: {t.sent.map((o) => `${o.with.nick} ${o.name}`).join(', ')}</p>}
      </Section>
      {(v.lord || v.list.length > 0) && (
        <Section title="속국">
          {v.lord && <><p><Name x={v.lord} />의 속국이에요. 매일 실질 GDP의 10%를 바치고, {timeLeft(v.lord.until, now)} 뒤에 독립해요.</p>
            <AskButton disabled={!(v.lord.price > 0)} ask={`${td(v.lord.price)}를 내고 바로 독립해요.`} onYes={() => act('independence', {}, { done: '독립했어요.' })}>돈을 내고 독립하기</AskButton>{!(v.lord.price > 0) && <p className="muted small">하루 정산을 한 번 받으면 독립하는 데 드는 돈이 정해져요.</p>}</>}
          <ul className="list">{v.list.map((x) => <li key={x.id}><p><Name x={x} /></p><span className="muted small">어제 {td(x.paid)}를 받았어요. {timeLeft(x.until, now)} 남았어요.</span></li>)}</ul>
        </Section>
      )}
    </>
  );
}

export default function Diplomacy({ first: id }) {
  const { me, openNation } = useGame();
  const waiting = me.treaties.offers.length + me.ports.offers.length;
  const [tab, setTab] = useState(waiting ? 'treaty' : 'list');
  if (id) return <NationCard key={id} id={id} back={() => openNation(null)} />;
  return <><Tabs value={tab} onChange={setTab} list={[['list', '나라 목록'], ['treaty', `조약${waiting ? ` ${waiting}` : ''}`]]} />{tab === 'list' ? <List /> : <Treaties />}</>;
}
