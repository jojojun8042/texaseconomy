import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import landUrl from '../../shared/land.bin?url';
import { decodeLand } from '../../shared/land.js';
import { cellBonus } from '../../shared/landmarks.js';
import { INDEX_NAMES, INDICES } from '../../shared/indices.js';
import { api as server } from './api.js';
import { useSite } from './site.js';
import { seaTargets, seawayFor } from './sea.js';
import { auth, DEV_UID } from './firebase.js';
import { Game } from './game.js';
import { syncText } from './money.js';
import { practiceServer } from './practice.js';
import { cellAllowed, STEPS, wantsTutorial } from './tutorial.js';
import { mapLabels } from './relations.js';
import { spreadHues } from './hues.js';
import { watchSheet } from './sheet.js';
import { amount, cellTitle, haltText, pauseText, shortCount, timeLeft, unseen } from './util.js';
import Icon from './components/Icon.jsx';
import MapView, { flyTo } from './components/MapView.jsx';
import { IndexBar, tone } from './components/Ui.jsx';
import Login from './components/Login.jsx';
import Register from './components/Register.jsx';
import Notice from './components/Notice.jsx';
import PlayConsent from './components/PlayConsent.jsx';
import PriceLegend from './components/PriceLegend.jsx';
import Nation from './components/Nation.jsx';
import Economy from './components/Economy.jsx';
import Cell from './components/Cell.jsx';
import Land from './components/Land.jsx';
import Stock from './components/Stock.jsx';
import Bank from './components/Bank.jsx';
import Diplomacy from './components/Diplomacy.jsx';
import War from './components/War.jsx';
import Clan from './components/Clan.jsx';
import Ranking from './components/Ranking.jsx';
import Settings from './components/Settings.jsx';
import Attend from './components/Attend.jsx';
import Invite from './components/Invite.jsx';
import { keepInvite } from './invite.js';
import Tutorial from './components/Tutorial.jsx';

const MENU = [
  ['nation', '나라', Nation], ['economy', '경제', Economy], ['land', '땅', Land], ['stock', '주식', Stock], ['bank', '은행', Bank],
  ['diplomacy', '외교', Diplomacy], ['war', '전쟁', War], ['clan', '클랜', Clan], ['rank', '순위', Ranking], ['settings', '설정', Settings],
];
// 메뉴가 아니라 위쪽 단추로 여는 화면
const EXTRA = [['attend', '연속 출석', Attend], ['invite', '친구 초대', Invite]];
const NEEDS_CAPITAL = ['nation', 'economy', 'land', 'stock', 'bank', 'diplomacy', 'war', 'clan'];
const wide = () => window.innerWidth >= 900;
const POLL = 60000;
const SYNC_EVERY = 10 * 60000;

keepInvite(globalThis.localStorage, globalThis.location?.search || '');

export default function App() {
  const [user, setUser] = useState(DEV_UID ? { uid: DEV_UID } : undefined);
  const [land, setLand] = useState(null);
  const [error, setError] = useState('');
  const [practice, setPractice] = useState(null); // 튜토리얼을 하는 동안의 { api, started }
  const [seen, setSeen] = useState(null); // 방금 튜토리얼을 끝낸 사람. 저장이 늦거나 안 돼도 같은 자리에서 또 뜨지 않게 한다
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), []);
  useEffect(() => {
    fetch(landUrl).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => setLand(decodeLand(b))).catch(() => setError('지도를 불러오지 못했어요. 새로고침해 주세요.'));
  }, []);
  if (error) return <main className="center"><p className="banner warn">{error}</p></main>;
  if (user === undefined || (user && !land)) return <main className="center"><p className="muted">지도를 펼치는 중이에요.</p></main>;
  if (!user) return <Login land={land} />;
  // 튜토리얼은 같은 화면에 서버 대신 연습 나라를 이어서 보여 준다. 진짜 화면은 그동안 닫혀 있다
  const endTutorial = () => {
    server('tutorialDone').catch(() => {}); // 저장하지 못했으면 다음에 들어올 때 다시 뜬다
    setSeen(user.uid);
    setPractice(null);
  };
  if (practice) return <Play key="practice" land={land} api={practice.api} tutorial={{ started: practice.started, changed: practice.changed, onEnd: endTutorial }} />;
  return <Play key={user.uid} land={land} api={server} seen={seen === user.uid} onTutorial={(started, changed) => setPractice({ api: practiceServer(land), started, changed })} />;
}

function Play({ land, api, tutorial, seen, onTutorial }) {
  const [step, setStep] = useState(0); // 튜토리얼 단계
  const [me, setMe] = useState(null);
  const [sent, setWorld] = useState(null); // 서버가 보낸 지도
  const myId = me?.nation?.id;
  const world = useMemo(() => sent && spreadHues(sent, myId), [sent, myId]); // 붙은 나라끼리 색이 비슷하지 않게 칠한다
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(null); // { name, arg }
  const [reach, setReach] = useState(null);
  const [pick, setPick] = useState(null);
  const [sea, setSeaOn] = useState(false); // 배로 갈 수 있는 칸을 지도에 표시하는 중인지
  const [message, setMessage] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const gap = useRef(0); // 서버 시계와 내 시계의 차이
  const version = useRef();
  const lastSync = useRef(0);
  const mapRef = useRef(null);
  const panelRef = useRef(null);
  const site = useSite();

  const toast = useCallback((text, bad = false) => setMessage({ text, bad, at: Date.now() }), []);
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => setMessage(null), Math.max(message.bad ? 6000 : 4000, message.text.length * 100)); // 긴 안내는 더 오래 보여 준다
    return () => clearTimeout(t);
  }, [message]);

  const takeMe = useCallback((r) => {
    gap.current = r.now - Date.now();
    setNow(r.now);
    setMe(r);
  }, []);
  const loadWorld = useCallback(async () => {
    const w = await api('world', version.current === undefined ? {} : { v: version.current });
    if (w.same) return;
    version.current = w.version;
    setWorld(w);
  }, [api]);
  const sync = useCallback(async (quiet) => {
    lastSync.current = Date.now();
    setSyncing(true);
    try {
      const r = await api('sync');
      takeMe(r);
      const text = syncText(r.synced, quiet === true);
      if (text) toast(text);
    } catch (e) {
      if (quiet !== true) toast(e.message, true);
    } finally {
      setSyncing(false);
    }
  }, [api, takeMe, toast]);

  // 처음 한 번, 그 뒤로는 화면을 보고 있을 때만 1분마다 새로 받는다
  useEffect(() => {
    let live = true;
    const refresh = async (first) => {
      if (document.hidden && !first) return;
      try {
        const [r] = await Promise.all([api('me'), loadWorld()]);
        if (!live) return;
        setError('');
        takeMe(r);
        if (first && r.nation?.capital && wide()) setPanel((p) => p || { name: 'nation' });
        if (r.nation && !tutorial && Date.now() - lastSync.current > SYNC_EVERY) sync(true);
      } catch (e) {
        if (live && first) setError(e.message);
      }
    };
    refresh(true);
    const poll = setInterval(refresh, POLL);
    const clock = setInterval(() => setNow(Date.now() + gap.current), 20000);
    const back = () => refresh();
    document.addEventListener('visibilitychange', back);
    return () => { live = false; clearInterval(poll); clearInterval(clock); document.removeEventListener('visibilitychange', back); };
  }, [api, loadWorld, sync, takeMe, !tutorial]); // eslint-disable-line

  const act = useCallback(async (op, body = {}, { done, quiet } = {}) => {
    try {
      takeMe(await api(op, body));
      if (done) toast(done);
      if (!quiet) await loadWorld();
      return true;
    } catch (e) {
      if (!quiet) toast(e.message, true);
      return false;
    }
  }, [api, loadWorld, takeMe, toast]);

  const setSea = useCallback((on) => {
    setSeaOn(on);
    if (!on) return;
    toast('배로 갈 수 있는 칸을 지도에 노란색으로 표시했어요.');
    mapRef.current?.easeTo({ zoom: Math.min(mapRef.current.getZoom(), 8) });
  }, [toast]);
  const go = useCallback((name, arg) => { setReach(null); if (name !== 'cell') setSeaOn(false); setPanel(name && { name, arg }); }, []);
  // 휴대폰에서 창을 쓸어내리면 닫는다. 튜토리얼 중에는 눌러야 할 곳이 사라지지 않게 끈다
  const swipe = !!panel && !tutorial;
  useEffect(() => {
    const el = panelRef.current;
    if (!swipe || !el) return undefined;
    return watchSheet(el, { isSheet: () => getComputedStyle(el).getPropertyValue('--sheet').trim() === '1', onClose: () => go(null) });
  }, [swipe, panel?.name, panel?.arg, go]);
  const show = useCallback((cell, landmark = null) => { setPanel({ name: 'cell', arg: cell }); setReach(landmark); flyTo(mapRef.current, cell); }, []);
  const openNation = useCallback((id) => go('diplomacy', id), [go]);
  // 지도에서 칸 여러 개를 고르게 한다. 고른 칸 목록이나, 그만두면 null을 돌려준다
  const choose = useCallback(({ title, allowed, chosen, max }) => new Promise((resolve) => {
    const can = new Set(allowed);
    setPick({ title, allowed: can, chosen: chosen.filter((c) => can.has(c)), max, resolve });
    if (allowed.length) flyTo(mapRef.current, allowed[0], 12);
  }), []);
  const endPick = (result) => { pick.resolve(result); setPick(null); };

  const task = tutorial ? STEPS[step] : null;
  useEffect(() => { if (me && task?.done?.(me)) setStep(step + 1); }, [me, task, step]);
  const cue = useMemo(() => (task?.cell ? { allowed: [task.cell], chosen: [] } : null), [task]);
  const nextStep = () => {
    if (task.act) act(task.act);
    else if (step < STEPS.length - 1) setStep(step + 1);
    else tutorial.onEnd();
  };
  const startTutorial = () => onTutorial(!!me.nation.capital, Object.keys(me.rules || {}).length > 0);
  const unseenTutorial = !tutorial && !seen && wantsTutorial(me?.nation);
  useEffect(() => { if (unseenTutorial) startTutorial(); }, [unseenTutorial]); // eslint-disable-line

  const onSelect = (cell) => {
    if (task && !cellAllowed(task, cell)) return;
    if (pick) {
      if (!cell || !pick.allowed.has(cell)) return;
      const has = pick.chosen.includes(cell);
      if (!has && pick.chosen.length >= pick.max) toast(`${pick.max}칸까지 고를 수 있어요.`, true);
      else setPick({ ...pick, chosen: has ? pick.chosen.filter((c) => c !== cell) : [...pick.chosen, cell] });
      return;
    }
    if (cell) go('cell', cell);
    else if (panel?.name === 'cell') go(null);
  };

  const way = useMemo(() => (me?.nation && world ? seawayFor(land, me, world) : null), [land, me, world]);
  const seaPick = useMemo(() => (sea && me?.nation && world ? { allowed: seaTargets(land, me, world), chosen: [] } : null), [sea, land, me, world]);
  // 1분마다 새 소식을 받아도 적을 글자가 그대로면 지도를 다시 그리지 않게, 글자로 바꿔서 비교한다
  const labelText = me?.nation && world ? JSON.stringify(mapLabels(me, world, now)) : '{}';
  const labels = useMemo(() => JSON.parse(labelText), [labelText]);
  const game = useMemo(() => ({ api, startTutorial, me, world, land, way, sea, setSea, now, act, go, show, openNation, choose, reach, setReach, sync, syncing, toast }), [api, me, world, land, way, sea, setSea, now, act, go, show, openNation, choose, reach, sync, syncing, toast]); // eslint-disable-line

  if (error && !me) return <main className="center"><div className="register"><p className="banner warn">{error}</p><button className="btn" onClick={() => window.location.reload()}>다시 시도하기</button></div></main>;
  if (!me || !world || unseenTutorial) return <main className="center"><p className="muted">나라 소식을 가져오는 중이에요.</p></main>;
  if (!me.nation) return <><Register me={me} onDone={(r) => { takeMe(r); toast(`국고에 ${amount(r.nation.treasury)} TD가 들어왔어요.`); }} /><Notice posted={site && site.notices} /></>;

  const { nation } = me;
  const started = !!nation.capital;
  const menu = [...MENU, ...EXTRA].find(([k]) => k === panel?.name);
  const blocked = menu && !started && NEEDS_CAPITAL.includes(menu[0]);
  const Body = menu?.[2];
  const fresh = unseen(me.alerts, nation.seenAlert).length;
  const badges = {
    nation: fresh, war: me.wars.filter((w) => w.offers.some((o) => !o.mine)).length, diplomacy: me.treaties.offers.length + me.ports.offers.length, bank: me.loans.offers.length, clan: me.clan.mine?.requests.length || 0,
  };
  const selected = panel?.name === 'cell' ? panel.arg : null;
  return (
    <Game.Provider value={game}>
      <div className={`app ${panel ? 'with-panel' : ''} ${pick ? 'picking' : ''}`}>
        <header className="top">
          <div className="top-line">
            <h1>{nation.nick}</h1>
            <dl>
              <div><dt>국고</dt><dd>{shortCount(nation.treasury)} TD</dd></div>
              <div><dt>인구</dt><dd>{shortCount(nation.pop)}명</dd></div>
              <div className="roomy"><dt>7일 GDP</dt><dd>{shortCount(nation.weekGdp)} TD</dd></div>
              <div className="roomy"><dt>물가</dt><dd>{amount(nation.cpi)}</dd></div>
            </dl>
            <div className="top-btns">{EXTRA.map(([k, name]) => (
              <button key={k} aria-current={panel?.name === k ? 'page' : undefined} aria-label={k === 'attend' ? `${name} ${me.attend.streak}일` : name} title={name} onClick={() => go(panel?.name === k ? null : k)}><Icon name={k} />{k === 'attend' && me.attend.streak > 0 && <b>{me.attend.streak}</b>}</button>
            ))}</div>
          </div>
          {started && (
            <button className="gauges" onClick={() => go('nation')} aria-label="인구 지수 자세히 보기">
              {INDICES.map((k) => <span key={k} className={tone(nation.indices[k])}><em>{INDEX_NAMES[k]}</em><b>{Math.round(nation.indices[k])}</b><IndexBar value={nation.indices[k]} next={nation.forecast.indices[k]} /></span>)}
            </button>
          )}
        </header>
        <nav className="menu" aria-label="메뉴" data-tut="menu">
          {MENU.map(([k, name]) => (
            <button key={k} data-tut={`menu-${k}`} aria-current={panel?.name === k ? 'page' : undefined} onClick={() => go(panel?.name === k && !panel.arg ? null : k)}>
              <Icon name={k} /><span>{name}</span>{badges[k] > 0 && <i>{badges[k]}</i>}
            </button>
          ))}
        </nav>
        <div className="stage"><MapView land={land} world={world} uid={nation.id} labels={labels} selected={selected} reach={reach} pick={cue || pick || seaPick} onSelect={onSelect} mapRef={mapRef} /><PriceLegend />{me.event && started && !panel && <p className="event" role="status"><b>{me.event.name}</b> {me.event.text} {timeLeft(me.event.until, now)} 남았어요.</p>}{!me.suspended && pauseText(me.pause, now) && <p className="banner warn halt" role="status">{pauseText(me.pause, now)}</p>}{me.suspended && <p className="banner crisis halt" role="status">{haltText(me.suspended)} 보기와 게임 기록 삭제만 할 수 있어요. 이의는 이용약관에 적힌 이메일로 보내 주세요.</p>}</div>
        {!started && !panel && !tutorial && <p className="guide">지도를 확대해서 수도로 삼을 빈 칸을 골라 주세요. 색이 옅을수록 땅값이 싸서 넓히기 쉽고, 랜드마크 근처는 효과를 받아요. 섬에서 시작하면 바닷가에 항구를 지어야 다른 땅으로 갈 수 있어요.</p>}
        {panel && (
          <aside ref={panelRef} className="panel" aria-label={menu ? menu[1] : '칸'}>
            <div className="panel-head"><h2>{menu ? menu[1] : cellTitle(panel.arg, nation.capital, cellBonus(panel.arg).mark)}</h2><button className="icon-btn" onClick={() => go(null)} aria-label="닫기"><Icon name="close" /></button></div>
            <div className="panel-body" key={`${panel.name}-${panel.arg || ''}`}>
              {panel.name === 'cell' && <Cell cell={panel.arg} />}
              {blocked ? <p className="muted">먼저 지도에서 수도를 정해 주세요. 그다음부터 이 메뉴를 쓸 수 있어요.</p> : Body && <Body first={panel.arg} />}
            </div>
          </aside>
        )}
        {pick && <div className="pickbar"><p><b>{pick.title}</b><span>{pick.chosen.length}칸 골랐어요</span></p><div className="btns"><button className="btn" onClick={() => endPick(null)}>그만두기</button><button className="btn solid" onClick={() => endPick(pick.chosen)}>다 골랐어요</button></div></div>}
        {message && !task && <p key={message.at} className={`toast ${message.bad ? 'bad-toast' : ''}`} role="status">{message.text}</p>}
        {task ? <Tutorial key={task.id} step={task} started={tutorial.started} changed={tutorial.changed} note={message?.text} mapRef={mapRef} onNext={nextStep} onCell={onSelect} /> : <Notice posted={site && site.notices}><PlayConsent /></Notice>}
      </div>
    </Game.Provider>
  );
}
