// 나라: 알림, 지수, 다음 정산 예상, GDP, 군대, 공부
import { useEffect, useState } from 'react';
import { useGame, useRules } from '../game.js';
import { balanceText, changeText } from '../money.js';
import { ago, amount, count, dayText, duration, percent, signed, td, timeText, unseen } from '../util.js';
import { CRISIS, INDEX_NAMES, INDICES, popChange, WARN } from '../../../shared/indices.js';
import { MAX_CONSCRIPT } from '../../../shared/war.js';
import { Chart, dayPoints, Empty, IndexBar, Num, Rows, Section, Tabs, tone } from './Ui.jsx';
import Icon from './Icon.jsx';

const HELPS = {
  happy: ['복지 예산을 늘리고 소득세와 부가세를 낮춰요.', '70 이상이면 세금 수입 +5%, 30 아래면 -20%예요. 15 아래면 폭동으로 시설이 멈춰요.'],
  econ: ['산업 예산을 늘리고 법인세와 기준금리를 낮춰요.', '생산량이 이 지수만큼 바로 늘고 줄어요. 15 아래면 인구가 하루 1% 더 줄어요.'],
  food: ['농업 예산을 늘리고 농장을 지어요.', '하루 5씩 가장 빨리 떨어져요. 30 아래면 인구가 늘지 않고, 15 아래면 기근이 와요.'],
  health: ['보건 예산을 늘리고 식량과 환경을 지켜요.', '70 이상이면 시설 수입 +5%, 30 아래면 -20%예요. 15 아래면 전염병으로 인구가 하루 2% 줄어요.'],
  safety: ['치안 예산을 늘리고 행복을 지켜요.', '70 이상이면 관광 수입 +20%예요. 30 아래면 땅값이 떨어지고, 15 아래면 반란으로 땅을 잃어요.'],
  edu: ['교육 예산을 늘리고 플래너로 공부해요.', '공부 1시간에 1씩, 하루 6까지 올라요. 15 아래면 새 건물을 지을 수 없어요.'],
  env: ['환경 예산을 늘리고 공장을 줄여요.', '공장 하나에 하루 0.5씩 떨어져요. 15 아래면 농장 생산이 절반이 돼요.'],
};

function IndexRow({ k, value, next, why }) {
  const [open, setOpen] = useState(false);
  const diff = Math.round((next - value) * 10) / 10;
  return (
    <div className={`index ${open ? 'open' : ''}`} data-tut={`index-${k}`}>
      <button onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="index-name"><Icon name={k} size={18} />{INDEX_NAMES[k]}</span>
        <IndexBar value={value} next={next} />
        <b className={tone(value)}>{Math.round(value)}</b>
        <span className={`index-diff ${diff < 0 ? 'bad' : diff > 0 ? 'good' : 'muted'}`}>{signed(diff)}</span>
      </button>
      {open && (
        <div className="index-more">
          <Rows list={why.map(([name, v]) => [name, signed(Math.round(v * 10) / 10), v < 0 ? 'bad' : 'good'])} />
          <p>{HELPS[k][0]}</p>
          <p className="muted">{HELPS[k][1]}</p>
        </div>
      )}
    </div>
  );
}

function Alerts() {
  const { me, now, act, show } = useGame();
  const [since] = useState(me.nation.seenAlert); // 창을 연 동안에는 새 알림 표시를 남겨 둔다
  const last = me.alerts[0]?.id || 0;
  useEffect(() => { if (last > me.nation.seenAlert) act('seenAlerts', { id: last }, { quiet: true }); }, [last]); // eslint-disable-line
  if (!me.alerts.length) return <Empty>아직 알림이 없어요. 전쟁, 대출, 조약, 지수 경고가 여기에 모여요.</Empty>;
  return (
    <ul className="list">
      {me.alerts.map((a) => (
        <li key={a.id} className={a.id > since ? 'new' : ''}>
          <p>{a.text}</p>
          <span className="muted small">{ago(a.at, now)}{a.cell && <button className="link" onClick={() => show(a.cell)}>지도에서 보기</button>}</span>
        </li>
      ))}
    </ul>
  );
}

function Soldiers() {
  const { me, act } = useGame();
  const { soldiers, pop } = me.nation;
  const { soldierUpkeep } = useRules();
  const [n, setN] = useState(soldiers);
  const max = Math.floor(pop * MAX_CONSCRIPT);
  return (
    <Section title="군대">
      <p className="muted small">인구의 20%인 {count(max)}명까지 뽑을 수 있어요. 군인 1명에 하루 {soldierUpkeep} TD가 들고, 군인은 생산을 하지 않아요.</p>
      <div className="inline">
        <Num label="군인 수" value={n} onChange={setN} max={max} unit="명" />
        <button className="btn" disabled={n === null || n === soldiers} onClick={() => act('soldiers', { n }, { done: `군인을 ${count(n)}명으로 정했어요.` })}>바꾸기</button>
      </div>
      {n > 0 && <p className="small">하루 유지비 {td(n * soldierUpkeep)}</p>}
    </Section>
  );
}

function Overview() {
  const { me, now, sync, syncing } = useGame();
  const { studyPay, studyHours } = useRules();
  const { nation, gdp } = me;
  const f = nation.forecast;
  const m = f.money;
  const danger = INDICES.filter((k) => nation.indices[k] < WARN);
  const houses = me.cells.reduce((sum, c) => sum + (c.occupier ? 0 : c.houses), 0);
  const growth = popChange(nation.indices, houses);
  return (
    <>
      {danger.length > 0 && <p className={`banner ${danger.some((k) => nation.indices[k] < CRISIS) ? 'crisis' : 'warn'}`}>{danger.map((k) => INDEX_NAMES[k]).join(', ')} 지수가 위험해요. 지수를 눌러서 올리는 방법을 확인해 주세요.</p>}
      {me.event && <p className="banner good-banner"><b>{me.event.name}</b> {me.event.text} {timeText(me.event.until)}까지예요.</p>}
      <Section title="인구 지수" side={<span className="muted small">세모는 내일 새벽 5시 값이에요</span>}>
        {INDICES.map((k) => <IndexRow key={k} k={k} value={nation.indices[k]} next={f.indices[k]} why={f.why[k]} />)}
      </Section>
      <Section title="내일 새벽 5시 정산 예상">
        <Rows list={[
          ['세금', `+${td(m.tax)}`, 'good'], (m.facility > 0) && ['농장과 공장', `+${td(m.facility)}`, 'good'], (m.tourism > 0) && ['관광', `+${td(m.tourism)}`, 'good'],
          ['예산', `-${td(m.budget)}`, 'bad'], (m.upkeep > 0) && ['건물 유지비', `-${td(m.upkeep)}`, 'bad'], (m.army > 0) && ['군대 유지비', `-${td(m.army)}`, 'bad'],
          ['정산 뒤 국고', td(f.treasury), 'strong'],
        ]} />
        {f.share < 1 && <p className="banner warn">국고가 모자라서 예산이 {percent(f.share, 0)}만 쓰여요.</p>}
      </Section>
      <Section title="실질 GDP" side={<span className="muted small">최근 7일 {td(nation.weekGdp)}</span>}>
        <Chart points={dayPoints(gdp, 'real')} label="날마다의 실질 GDP" />
        {gdp.length > 0 && (() => {
          const d = gdp[gdp.length - 1];
          return <Rows list={[[`${dayText(d.day)} 공부`, td(d.study)], ['국민 생산', td(d.production)], ['농장과 공장', td(d.facility)], ['관광', td(d.tourism)], ['투자 수익의 절반', td(d.invest / 2)], ['물가', amount(d.cpi)]]} />;
        })()}
      </Section>
      <Section title="인구">
        <Rows list={[['지금', `${count(nation.pop)}명`], ['살 수 있는 인구', `${count(nation.capacity)}명`], ['하루 변화', nation.pop >= nation.capacity && growth > 0 ? '자리가 없어서 늘지 않아요' : `${growth > 0 ? '+' : ''}${percent(growth, 2)}`, growth < 0 ? 'bad' : '']]} />
        <p className="muted small">칸을 사면 500명, 주택을 지으면 250명이 더 살 수 있어요. 인구가 늘고 있을 때는 주택 하나마다 하루에 0.1%p 더 늘어요(5채까지).</p>
      </Section>
      <Soldiers key={nation.soldiers} />
      <Section title="공부">
        <p>플래너로 1시간 공부하면 {studyPay} TD가 들어와요. 하루 {studyHours}시간까지 인정해요.</p>
        <Rows list={[['오늘 들어온 공부', nation.studyMs ? duration(nation.studyMs) : '아직 없어요'], ['마지막으로 가져온 때', ago(nation.lastSync, now)]]} />
        <div className="btns"><button className="btn" data-tut="sync" onClick={sync} disabled={syncing}><Icon name="sync" size={18} />{syncing ? '가져오는 중' : '공부 기록 가져오기'}</button><a className="btn" href="https://planner.texaschess.kr/" target="_blank" rel="noreferrer">플래너 열기</a></div>
      </Section>
    </>
  );
}

function Records() {
  const { me } = useGame();
  return (
    <>
      <Section title="배지">
        {me.badges.length ? <ul className="chips">{me.badges.map((b, i) => <li key={i}>{b.label}</li>)}</ul> : <Empty>주간 순위 1위나 월간 순위 3위 안에 들면 배지를 받아요.</Empty>}
      </Section>
      <Section title="국고 내역">
        <ul className="list">{me.ledger.map((l, i) => <li key={i} className="ledger"><span>{l.reason}<small>{timeText(l.at)}</small></span><b className={l.delta < 0 ? 'bad' : 'good'}>{changeText(l.delta)}<small>{balanceText(l.balance)}</small></b></li>)}</ul>
      </Section>
    </>
  );
}

export default function Nation({ first }) {
  const { me } = useGame();
  const [tab, setTab] = useState(first || 'now');
  const fresh = unseen(me.alerts, me.nation.seenAlert).length;
  return (
    <>
      <Tabs value={tab} onChange={setTab} list={[['now', '상태'], ['alerts', fresh ? `알림 ${fresh}` : '알림'], ['records', '기록']]} />
      {tab === 'now' && <Overview />}
      {tab === 'alerts' && <Alerts />}
      {tab === 'records' && <Records />}
    </>
  );
}
