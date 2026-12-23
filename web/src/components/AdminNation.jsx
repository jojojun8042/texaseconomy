// 관리자 화면의 나라 하나: 보기, 값 고치기, 땅과 건물, 이용 정지. 바꾸는 일은 모두 확인 창(Confirm)을 거친다
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BUILDINGS } from '../../../shared/economy.js';
import { INDEX_NAMES, INDICES } from '../../../shared/indices.js';
import { josa } from '../../../shared/josa.js';
import { decodeLand } from '../../../shared/land.js';
import landUrl from '../../../shared/land.bin?url';
import { cellBonus } from '../../../shared/landmarks.js';
import { GRADES } from '../../../shared/market.js';
import { api } from '../api.js';
import { editOf, INDEX, MONEY, PEOPLE, startForm, studyText } from '../adminForm.js';
import { ago, amount, cellTitle, count, dateText, dayText, percent, signed, td, timeText } from '../util.js';
import { LogList } from './Admin.jsx';
import { spreadHues } from '../hues.js';
import { Empty, IndexBar, Num, Rows, Section, Swatch, Tabs } from './Ui.jsx';

const MapView = lazy(() => import('./MapView.jsx'));
export const FLAGS = { day: '하루 11시간 이상', streak: '연속 5시간 30분 이상' };
const HOUR = 3600000;

// ask: { title, lines [[이름, 전, 뒤]], notes, quote, button, confirm(적어야 하는 나라나 클랜 이름), op, body, done }
export function Confirm({ ask, onYes, onClose }) {
  const box = useRef(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!box.current.open) box.current.showModal(); }, []);
  const yes = async () => {
    setBusy(true);
    setError('');
    try {
      await onYes(ask.confirm ? { ...ask.body, confirm: typed } : ask.body);
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <dialog ref={box} className="notice confirm" onClose={onClose} aria-labelledby="confirm-title">
      <h2 id="confirm-title">{ask.title}</h2>
      {ask.lines.length > 0 && <table><thead><tr><th scope="col">값</th><th scope="col">바꾸기 전</th><th scope="col">바꾼 뒤</th></tr></thead><tbody>{ask.lines.map(([name, a, b]) => <tr key={name}><th scope="row">{name}</th><td>{a}</td><td><b>{b}</b></td></tr>)}</tbody></table>}
      {ask.quote && <blockquote>{ask.quote}</blockquote>}
      <ul className="plain">{ask.notes.map((x) => <li key={x}>{x}</li>)}</ul>
      {ask.confirm && <label className="num"><span>계속하려면 이름을 그대로 적어 주세요: <b>{ask.confirm}</b></span><span className="num-box"><input id="confirm-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></span></label>}
      {error && <p className="banner crisis" role="alert">{error}</p>}
      <div className="btns"><button className="btn" disabled={busy} onClick={() => box.current.close()}>그만두기</button><button className={`btn solid ${ask.confirm ? 'red' : ''}`} disabled={busy || (!!ask.confirm && typed !== ask.confirm)} onClick={yes}>{ask.button}</button></div>
    </dialog>
  );
}

const Reason = ({ value, onChange }) => <label className="num"><span>이유 (그 나라의 알림에도 보여요)</span><span className="num-box"><input id="admin-reason" value={value} maxLength={100} onChange={(e) => onChange(e.target.value)} /></span></label>;
const Limited = () => <p className="banner warn">이용약관에 회수와 정지 조항이 생기기 전이에요. 지금은 그 나라에 이로운 쪽으로만 고칠 수 있고, 잘못 준 것은 준 만큼 되돌릴 수 있어요.</p>;

// ---------- 보기 ----------

function Info({ d }) {
  const { info, row, study, now } = d;
  const { nation: n, loans, stocks, treaties, wars, clan, vassal } = info;
  const debt = [...loans.bank, ...loans.owe].reduce((s, l) => s + l.owed, 0);
  const most = Math.max(1, ...study.days.map((x) => x.ms));
  const sum = (k) => info.cells.reduce((s, c) => s + c[k], 0);
  return (
    <div className="admin-cols">
      <Section title="나라">
        <Rows list={[
          ['국고', td(n.treasury), 'strong'], ['예금', td(n.deposit)], ['갚을 돈', td(debt), debt ? 'bad' : ''], ['가진 주식', td(stocks.value)], ['신용등급', n.credit], ['물가', amount(n.cpi)], ['최근 7일 실질 GDP', td(n.weekGdp)],
          ['인구', `${count(n.pop)}명 / ${count(n.capacity)}명`], ['군인', `${count(n.soldiers)}명`], ['땅', `${count(info.cells.length)}칸`], ['건물', `농장 ${sum('farms')}, 공장 ${sum('factories')}, 주택 ${sum('houses')}, 요새 ${sum('forts')}, 항구 ${sum('ports')}`],
          ['세금', `소득 ${n.policy.taxes.income}%, 법인 ${n.policy.taxes.corp}%, 부가 ${n.policy.taxes.vat}%, 관세 ${n.policy.taxes.tariff}%`],
          ['보호 기간', n.protectedUntil > now ? `${timeText(n.protectedUntil)}까지` : '없음'], ['가입', timeText(n.joinedAt)], ['마지막 접속', ago(row.lastSeen, now)],
        ]} />
      </Section>
      <Section title="인구 지수">
        <ul className="admin-ix">{INDICES.map((k) => <li key={k}><span>{INDEX_NAMES[k]}</span><IndexBar value={n.indices[k]} /><b>{amount(n.indices[k])}</b></li>)}</ul>
      </Section>
      <Section title="관계">
        <Rows list={[
          ['클랜', clan.mine ? clan.mine.name : '없음'], ['조약', treaties.list.map((t) => `${t.with.nick}(${t.name})`).join(', ') || '없음'], ['전쟁', wars.map((w) => `${w.with.nick}(${w.state === 'on' ? '전쟁 중' : '준비 중'})`).join(', ') || '없음'],
          ['종주국', vassal.lord ? vassal.lord.nick : '없음'], ['속국', vassal.list.map((v) => v.nick).join(', ') || '없음'],
        ]} />
      </Section>
      <Section title="대출과 주식">
        <Rows list={[...loans.bank.map((l) => [`은행 대출 ${td(l.amount)}`, `${dateText(l.dueAt)}까지${l.late ? `, 연체 ${l.late}일` : ''}`]), ...loans.owe.map((l) => [`${l.from.nick}에서 빌린 ${td(l.amount)}`, `${dateText(l.dueAt)}까지`]), ...loans.lent.map((l) => [`${l.to.nick}에 빌려준 ${td(l.amount)}`, `${dateText(l.dueAt)}까지`]), ['주식', stocks.holdings.length ? `${stocks.holdings.length}종목` : '없음'], ['기다리는 주문', `${stocks.orders.filter((o) => o.state === 'wait').length}개`]]} />
      </Section>
      <Section title="날마다 공부한 시간" side={<span className="muted small">최근 40일</span>}>
        {study.days.length ? <ul className="admin-days">{study.days.slice(0, 14).map((x) => <li key={x.day}><span>{dayText(x.day)}</span><i><i className={x.ms >= 11 * HOUR ? 'hot' : ''} style={{ width: percent(x.ms / most) }} /></i><b>{studyText(x.ms)}</b></li>)}</ul> : <Empty>돈으로 바꾼 공부 기록이 없어요.</Empty>}
      </Section>
      <Section title="공부 기록" side={<span className="muted small">최근 40개</span>}>
        {study.sessions.length ? <ul className="list admin-long">{study.sessions.map((x) => <li key={x.s} className="ledger"><span>{timeText(x.s)}부터 {timeText(x.e)}까지</span><b className={x.e - x.s >= 5.5 * HOUR ? 'bad' : ''}>{studyText(x.e - x.s)}</b></li>)}</ul> : <Empty>기록이 없어요.</Empty>}
      </Section>
      <Section title="국고 내역" side={<span className="muted small">최근 60개</span>}>
        <ul className="list admin-long">{info.ledger.map((l, i) => <li key={i} className="ledger"><span>{l.reason}<small>{timeText(l.at)}</small></span><b className={l.delta < 0 ? 'bad' : 'good'}>{signed(l.delta)}<small>{td(l.balance)}</small></b></li>)}</ul>
      </Section>
      <Section title="받은 알림" side={<span className="muted small">최근 60개</span>}>
        {info.alerts.length ? <ul className="list admin-long">{info.alerts.map((a) => <li key={a.id}><p>{a.text}</p><small className="muted">{timeText(a.at)}</small></li>)}</ul> : <Empty>받은 알림이 없어요.</Empty>}
      </Section>
      <Section title="이 나라에 한 일">
        {d.namesFrom === null || now < d.namesFrom ? <Empty>개인정보처리방침이 바뀌기 전에는 나라마다 따로 모으지 않아요. 전체 기록에서 봐 주세요.</Empty> : <LogList list={d.log} />}
      </Section>
    </div>
  );
}

// ---------- 값 고치기 ----------

function Edit({ d, ask }) {
  const [form, setForm] = useState(() => startForm(d.values, d.now));
  const [reason, setReason] = useState('');
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const edit = editOf(d.values, form, d.now);
  const field = ([k, name, , unit, step]) => <Num key={k} id={`v-${k}`} label={name} value={form[k]} onChange={set(k)} step={step} unit={unit} />;
  const check = () => ask({
    title: `${d.row.nick}의 값 바꾸기`, lines: edit.lines, notes: ['바로 적용되고, 이유와 함께 그 나라에 알림이 가요.'], button: '바꾸기', done: '값을 바꿨어요.', op: 'adminEdit', body: { id: d.row.id, changes: edit.changes, reason },
  });
  return (
    <>
      {d.limited && <Limited />}
      <Section title="이름과 등급"><div className="admin-grid">
        <label className="num"><span>나라 이름</span><span className="num-box"><input id="v-nick" value={form.nick} maxLength={12} onChange={(e) => set('nick')(e.target.value)} /></span></label>
        <label className="num"><span>신용등급</span><select id="v-credit" value={form.credit} onChange={(e) => set('credit')(e.target.value)}>{GRADES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <Num id="v-protect" label="보호 기간 (오늘부터 0~30일)" value={form.protect} onChange={set('protect')} max={30} unit="일" />
      </div></Section>
      <Section title="돈과 물가"><div className="admin-grid">{MONEY.map(field)}</div></Section>
      <Section title="사람" side={<span className="muted small">살 수 있는 인구 {count(d.info.nation.capacity)}명</span>}><div className="admin-grid">{PEOPLE.map(field)}</div></Section>
      <Section title="지수" side={<span className="muted small">0~100</span>}><div className="admin-grid">{INDEX.map(field)}</div></Section>
      <Section title="바꾸는 이유"><Reason value={reason} onChange={setReason} />
        <button className="btn solid" disabled={!edit.ok || !edit.lines.length || !reason.trim()} onClick={check}>{edit.lines.length ? `바꿀 값 ${edit.lines.length}개 확인하기` : '바꿀 값을 고쳐 주세요'}</button>
      </Section>
    </>
  );
}

// ---------- 땅과 건물 ----------

const WORKS = [['give', '칸 주기'], ['free', '칸 비우기'], ['build', '건물'], ['capital', '수도 옮기기']];
const KINDS = [['farm', 'farms'], ['factory', 'factories'], ['house', 'houses'], ['fort', 'forts'], ['port', 'ports']];
const GUIDE = { give: '지도를 확대해서 줄 빈 칸을 눌러 주세요. 50칸까지 한 번에 고를 수 있어요.', free: '비울 칸을 눌러 주세요. 건물도 함께 없어져요.', build: '건물을 더하거나 뺄 칸 하나를 눌러 주세요.', capital: '새 수도로 삼을 칸 하나를 눌러 주세요.' };

function Land({ d, ask }) {
  const [work, setWork] = useState('give');
  const [chosen, setChosen] = useState([]);
  const [reason, setReason] = useState('');
  const [map, setMap] = useState({ land: null, world: null });
  const [note, setNote] = useState('');
  const mapRef = useRef(null);
  const { nation: n, cells } = d.info;
  const own = new Map(cells.map((c) => [c.cell, c]));
  const { id, nick } = d.row;

  useEffect(() => {
    let live = true;
    Promise.all([fetch(landUrl).then((r) => r.arrayBuffer()), api('world'), import('./MapView.jsx')]).then(([b, world, { flyTo }]) => {
      if (!live) return;
      setMap({ land: decodeLand(b), world: spreadHues(world, id) });
      setTimeout(() => flyTo(mapRef.current, n.capital, 12), 300);
    }).catch(() => live && setNote('지도를 불러오지 못했어요. 새로고침해 주세요.'));
    return () => { live = false; };
  }, [d]); // eslint-disable-line

  const many = work === 'give' || work === 'free';
  const pick = (cell) => {
    if (!cell) return;
    setNote('');
    if (chosen.includes(cell)) return setChosen(chosen.filter((c) => c !== cell));
    const taken = map.world?.cells.some(([c]) => c === cell);
    if (work === 'give' && taken) return setNote('이미 주인이 있는 칸이에요. 빈 칸을 골라 주세요.');
    if (work !== 'give' && !own.has(cell)) return setNote('이 나라의 땅을 골라 주세요.');
    if (work === 'free' && cell === n.capital) return setNote('수도는 비울 수 없어요. 먼저 다른 칸으로 옮겨 주세요.');
    if (many && chosen.length >= 50) return setNote('한 번에 50칸까지 고를 수 있어요.');
    return setChosen(many ? [...chosen, cell] : [cell]);
  };
  const change = (w) => { setWork(w); setChosen([]); setNote(''); };
  const name = (c) => cellTitle(c, n.capital, cellBonus(c).mark);
  const built = (c) => KINDS.filter(([, k]) => c[k]).map(([kind, k]) => `${BUILDINGS[kind].name} ${c[k]}`).join(', ');
  const go = (kind, title, notes, more = {}) => ask({ title, lines: [], notes: [...notes, '이유와 함께 그 나라에 알림이 가요.'], button: '하기', done: '땅을 고쳤어요.', op: 'adminLand', body: { id, kind, cells: chosen, reason, ...more }, ...(kind === 'free' && { confirm: nick, button: '비우기' }) });
  const ready = chosen.length > 0 && reason.trim();
  const one = own.get(chosen[0]);

  if (!n.capital) return <Empty>아직 수도를 정하지 않은 나라라서 고칠 땅이 없어요.</Empty>;
  return (
    <div className="admin-land">
      <div className="admin-map">{map.land && <Suspense><MapView land={map.land} world={map.world} uid={id} pick={{ allowed: work === 'give' ? null : [...own.keys()], chosen }} onSelect={pick} mapRef={mapRef} /></Suspense>}</div>
      <div className="admin-side">
        <Tabs list={WORKS} value={work} onChange={change} />
        {d.limited && work !== 'give' && work !== 'capital' && <Limited />}
        <p>{GUIDE[work]}</p>
        {note && <p className="banner warn" role="status">{note}</p>}
        <Section title={`고른 칸 ${count(chosen.length)}개`} side={chosen.length > 0 && <button className="link" onClick={() => setChosen([])}>모두 풀기</button>}>
          {chosen.length > 0 && <ul className="list admin-picked">{chosen.map((c) => <li key={c} className="ledger"><span>{name(c)}<small>{own.has(c) ? built(own.get(c)) || '건물 없음' : '빈 칸'}</small></span><button className="link" onClick={() => pick(c)}>빼기</button></li>)}</ul>}
        </Section>
        <Reason value={reason} onChange={setReason} />
        {work === 'give' && <button className="btn solid" disabled={!ready} onClick={() => go('give', `${nick}에 땅 ${chosen.length}칸 주기`, ['빈 칸이 바로 이 나라의 땅이 돼요. 값은 받지 않아요.'])}>칸 주기</button>}
        {work === 'free' && <button className="btn red" disabled={!ready} onClick={() => go('free', `${nick}의 땅 ${chosen.length}칸 비우기`, ['건물까지 없어지고 되돌릴 수 없어요.', '살 곳이 모자라면 인구도 줄어요.'])}>칸 비우기</button>}
        {work === 'capital' && <button className="btn solid" disabled={!ready} onClick={() => go('capital', `${nick}의 수도 옮기기`, [`${josa(name(chosen[0]), '이', '가')} 새 수도가 돼요.`])}>수도 옮기기</button>}
        {work === 'build' && KINDS.map(([kind, k]) => (
          <div className="inline" key={kind}><p>{BUILDINGS[kind].name} <b>{one ? one[k] : '-'}</b></p>
            <button className="btn mini-btn" disabled={!ready} onClick={() => go('build', `${nick}에 ${BUILDINGS[kind].name} 더하기`, [`${name(chosen[0])} 칸에 돈을 받지 않고 지어요.`], { building: kind })}>더하기</button>
            <button className="btn mini-btn" disabled={!ready || !one?.[k]} onClick={() => go('demolish', `${nick}의 ${BUILDINGS[kind].name} 빼기`, [`${name(chosen[0])} 칸에서 하나를 없애요. 돈은 돌려주지 않아요.`], { building: kind })}>빼기</button></div>
        ))}
      </div>
    </div>
  );
}

// ---------- 이용 정지 ----------

const LENGTHS = [[1, '1일'], [3, '3일'], [7, '7일'], [30, '30일'], [0, '영구']];

function Stop({ d, ask }) {
  const [days, setDays] = useState(3);
  const [reason, setReason] = useState('');
  const { suspended } = d.info;
  const { id, nick } = d.row;
  const long = LENGTHS.find(([x]) => x === days)[1];
  if (suspended) {
    return (
      <Section title="정지 중이에요">
        <Rows list={[['언제까지', suspended.forever ? '영구' : timeText(suspended.until)], ['이유', suspended.reason]]} />
        <button className="btn solid" onClick={() => ask({ title: `${nick}의 정지 풀기`, lines: [], notes: ['바로 다시 게임을 할 수 있고, 그 나라에 알림이 가요.'], button: '풀기', done: '정지를 풀었어요.', op: 'adminUnsuspend', body: { id } })}>정지 풀기</button>
      </Section>
    );
  }
  if (d.limitsFrom === null || d.now < d.limitsFrom) return <p className="banner warn">이용약관에 이용 정지 조항이 생긴 뒤에 쓸 수 있어요.{d.limitsFrom !== null && ` ${dateText(d.limitsFrom)}부터예요.`}</p>;
  return (
    <Section title="이용 정지">
      <p className="muted">정지하면 보기와 게임 기록 삭제만 할 수 있어요. 그동안 공부한 시간은 돈이 되지 않고, 새벽 5시 정산과 전쟁은 그대로 이어져요.</p>
      <div className="btns" role="group" aria-label="정지 기간">{LENGTHS.map(([x, name]) => <button key={x} className={`btn ${x === days ? 'solid' : ''}`} aria-pressed={x === days} onClick={() => setDays(x)}>{name}</button>)}</div>
      <Reason value={reason} onChange={setReason} />
      <button className="btn red" disabled={!reason.trim()} onClick={() => ask({ title: `${nick} ${long} 정지`, lines: [], notes: ['바로 정지돼요. 언제든 풀 수 있어요.', '이유가 그 사람의 게임 화면과 알림에 보여요.'], button: '정지하기', done: '정지했어요.', op: 'adminSuspend', body: { id, days, reason }, confirm: nick })}>{long} 정지하기</button>
    </Section>
  );
}

const TABS = [['info', '보기', Info], ['edit', '값 고치기', Edit], ['land', '땅과 건물', Land], ['stop', '이용 정지', Stop]];

export default function AdminNation({ d, first = 'info', act, onBack }) {
  const [tab, setTab] = useState(first);
  const [ask, setAsk] = useState(null);
  const [turn, setTurn] = useState(0); // 고친 뒤에는 칸들을 새 값으로 다시 채운다
  const Body = TABS.find(([k]) => k === tab)[2];
  return (
    <>
      <button className="link back" onClick={onBack}>나라 목록으로</button>
      <h2 className="admin-name"><Swatch hue={d.row.hue} />{d.row.nick}{d.info.suspended && <span className="tag red">정지</span>}{d.row.flags.map((f) => <span className="tag amber" key={f}>{FLAGS[f]}</span>)}</h2>
      <Tabs list={TABS} value={tab} onChange={setTab} />
      <Body key={`${tab}-${turn}`} d={d} ask={setAsk} />
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} onYes={async (body) => { await act(ask.op, body, ask.done); setTurn(turn + 1); }} />}
    </>
  );
}
