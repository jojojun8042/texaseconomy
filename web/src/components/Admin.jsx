// 관리자 화면 (/admin): 로그인, 한눈에 보기, 알림 보내기, 기록. 나라 하나는 AdminNation.jsx, 여러 나라 사이의 일은 AdminDeals.jsx, 모두에게 영향을 주는 규칙과 공지와 점검은 AdminSite.jsx가 맡는다.
// 여기서 숨기는 것은 보호가 아니다. 관리자인지는 요청마다 서버가 로그인한 구글 계정으로 확인한다
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { api } from '../api.js';
import { auth, DEV_UID } from '../firebase.js';
import { studyText } from '../adminForm.js';
import { ago, amount, count, dayText, shortCount, timeText } from '../util.js';
import AdminDeals from './AdminDeals.jsx';
import AdminSite from './AdminSite.jsx';
import AdminNation, { Confirm, FLAGS } from './AdminNation.jsx';
import { Empty, Section, Swatch, Tabs } from './Ui.jsx';

const SORTS = { joinedAt: '가입한 순서', treasury: '국고', cells: '땅', weekGdp: '7일 GDP', weekMs: '7일 공부', lastSeen: '마지막 접속' };

export function Home({ data, onOpen }) {
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState(false);
  const [sort, setSort] = useState('joinedAt');
  const { totals: t, now, prices } = data;
  const shown = useMemo(() => data.nations
    .filter((n) => n.nick.toLowerCase().includes(query.trim().toLowerCase()) && (!only || n.flags.length || n.suspendedUntil))
    .sort((a, b) => b[sort] - a[sort]), [data, query, only, sort]);
  const flagged = data.nations.filter((n) => n.flags.length).length;
  return (
    <>
      <dl className="admin-sum">
        {[['나라', `${count(t.nations)}곳`, `최근 7일 접속 ${count(t.active)}곳`], ['게임 안의 돈', `${shortCount(t.treasury + t.deposit)} TD`, `국고 ${shortCount(t.treasury)}, 예금 ${shortCount(t.deposit)}`], ['인구', `${shortCount(t.pop)}명`, `땅 ${count(t.cells)}칸`],
          ['전쟁', `${count(t.wars)}개`, `클랜 ${count(t.clans)}개`], ['마지막 정산', timeText(data.settled), '매일 새벽 5시'], ['주식 시세', `${prices.stocks}/${prices.of}종목`, prices.latest ? `가장 새 종가 ${dayText(prices.latest)}` : '아직 없어요']]
          .map(([name, value, more]) => <div key={name}><dt>{name}</dt><dd>{value}<small>{more}</small></dd></div>)}
      </dl>
      <Section title={`나라 ${count(shown.length)}곳`} side={<span className="muted small">수상한 공부 {count(flagged)}곳, 정지 {count(t.suspended)}곳</span>}>
        <div className="admin-filter">
          <label className="num"><span>나라 이름으로 찾기</span><span className="num-box"><input id="admin-query" value={query} onChange={(e) => setQuery(e.target.value)} /></span></label>
          <label className="num"><span>순서</span><select id="admin-sort" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <label className="check"><input id="admin-only" type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />수상하거나 정지된 나라만</label>
        </div>
        {shown.length ? (
          <div className="admin-scroll"><table className="admin-table">
            <thead><tr><th scope="col">나라</th><th scope="col">국고</th><th scope="col">인구</th><th scope="col">땅</th><th scope="col">7일 GDP</th><th scope="col">7일 공부</th><th scope="col">접속</th></tr></thead>
            <tbody>{shown.map((n) => (
              <tr key={n.id} onClick={() => onOpen(n.id)}>
                <th scope="row"><button className="link" onClick={() => onOpen(n.id)}><Swatch hue={n.hue} />{n.nick}</button><Marks n={n} /></th>
                <td>{amount(Math.round(n.treasury))}</td><td>{count(n.pop)}</td><td>{count(n.cells)}</td><td>{amount(Math.round(n.weekGdp))}</td><td>{n.weekMs ? studyText(n.weekMs) : '-'}</td><td>{ago(n.lastSeen, now)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty>맞는 나라가 없어요.</Empty>}
      </Section>
    </>
  );
}

const Marks = ({ n }) => (
  <>
    {!n.started && <span className="tag">수도 정하기 전</span>}
    {n.suspendedUntil > 0 && <span className="tag red">정지</span>}
    {n.flags.map((f) => <span className="tag amber" key={f}>{FLAGS[f]}</span>)}
  </>
);

export function Send({ data, act }) {
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [ask, setAsk] = useState(null);
  const n = data.nations.find((x) => x.id === to);
  const all = to === 'all';
  const send = () => setAsk({
    title: '알림 보내기', lines: [], quote: `운영자가 보낸 알림이에요. ${text.trim()}`, button: '보내기', done: '알림을 보냈어요.', op: 'adminAlert', body: { id: all ? null : to, text },
    notes: [`${all ? `모든 나라 ${count(data.nations.length)}곳` : n.nick}에 보내요.`, '보낸 알림은 되돌릴 수 없어요.'],
  });
  return (
    <Section title="알림 보내기">
      <p className="muted">받는 사람은 게임의 나라 메뉴 알림에서 봐요. 경고할 때도 여기서 보내면 돼요.</p>
      <label className="num"><span>받을 나라</span><select id="admin-to" value={to} onChange={(e) => setTo(e.target.value)}><option value="">골라 주세요</option><option value="all">모든 나라</option>{data.nations.map((x) => <option key={x.id} value={x.id}>{x.nick}</option>)}</select></label>
      <label className="num"><span>내용 ({text.trim().length}/300자)</span><textarea id="admin-text" rows={5} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <button className="btn solid" disabled={!to || !text.trim()} onClick={send}>보낼 내용 확인하기</button>
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} onYes={async (body) => { await act(ask.op, body, ask.done); setText(''); }} />}
    </Section>
  );
}

export function Log({ data, onOpen }) {
  return (
    <Section title="관리자 기록" side={<span className="muted small">최근 100개</span>}>
      {data.namesFrom === null || data.now < data.namesFrom ? <p className="banner warn">개인정보처리방침이 바뀌기 전이라, 기록에 어느 나라인지는 남지 않아요.</p> : null}
      <LogList list={data.log} onOpen={onOpen} />
    </Section>
  );
}

export const LogList = ({ list, onOpen }) => (list.length ? (
  <ul className="list">{list.map((l) => (
    <li key={l.id}>
      <p>{[l.nation, ...l.others].filter(Boolean).map((n, i) => <Fragment key={n.id}>{i > 0 && ', '}{onOpen ? <button className="link name" onClick={() => onOpen(n.id)}>{n.nick}</button> : <b>{n.nick}</b>}</Fragment>)} {l.detail}</p>
      <small className="muted">{timeText(l.at)}, {l.by}{l.reason && `, 이유: ${l.reason}`}</small>
    </li>
  ))}</ul>
) : <Empty>아직 한 일이 없어요.</Empty>);

const TABS = [['home', '한눈에 보기'], ['deals', '관계와 거래'], ['send', '알림 보내기'], ['site', '규칙과 공지'], ['log', '기록']];

function Desk() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('home');
  const [open, setOpen] = useState(null); // 보고 있는 나라의 id
  const [d, setD] = useState(null);
  const [deals, setDeals] = useState(null);
  const [site, setSite] = useState(null);
  const [done, setDone] = useState('');

  const load = useCallback(() => api('adminHome').then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  // 볼 때마다 새로 불러온다. 그 사이에 게임에서 끝난 일이 있을 수 있다
  const loadDeals = useCallback(() => { setDeals(null); api('adminDeals').then((r) => { setDeals(r); setError(''); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => { if (tab === 'deals') loadDeals(); }, [tab, loadDeals]);
  useEffect(() => { if (tab === 'site') { setSite(null); api('adminSite').then((r) => { setSite(r); setError(''); }).catch((e) => setError(e.message)); } }, [tab]);
  const show = (id) => {
    setOpen(id);
    setD(null);
    setDone('');
    setError('');
    if (id) api('adminNation', { id }).then(setD).catch((e) => setError(e.message));
    window.scrollTo(0, 0);
  };
  // 한 일이 잘 됐으면 새로 받은 나라를 보여 준다. 안 됐으면 확인 창이 까닭을 보여 준다
  const act = async (op, body, said) => {
    setDone('');
    const r = await api(op, body);
    if (r.info) setD(r);
    if (r.treaties) setDeals(r);
    if (r.rules) setSite(r);
    setDone(said);
    load();
  };
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(''), 5000); return () => clearTimeout(t); }, [done]);

  return (
    <div className="admin">
      <header className="admin-top"><h1>텍사스 이코노미 관리자</h1><nav>{auth && <button onClick={() => signOut(auth)}>로그아웃</button>}<a href="/">게임으로</a></nav></header>
      <main>
        {error && <p className="banner warn" role="alert">{error}{auth && !data && <button className="link" onClick={() => signOut(auth)}>다른 계정으로 로그인</button>}</p>}
        {open ? (d ? <AdminNation key={d.row.id} d={d} act={act} onBack={() => show(null)} /> : !error && <p className="muted">불러오는 중이에요.</p>)
          : data ? (
            <>
              <Tabs list={TABS} value={tab} onChange={setTab} />
              {tab === 'home' && <Home data={data} onOpen={show} />}
              {tab === 'deals' && (deals ? <AdminDeals data={deals} act={act} onReload={loadDeals} /> : !error && <p className="muted">불러오는 중이에요.</p>)}
              {tab === 'send' && <Send data={data} act={act} />}
              {tab === 'site' && (site ? <AdminSite data={site} act={act} /> : !error && <p className="muted">불러오는 중이에요.</p>)}
              {tab === 'log' && <Log data={data} onOpen={show} />}
            </>
          ) : !error && <p className="muted">불러오는 중이에요.</p>}
      </main>
      {done && <p className="toast" role="status">{done}</p>}
    </div>
  );
}

export default function Admin() {
  const [user, setUser] = useState(DEV_UID ? { uid: DEV_UID } : undefined);
  const [error, setError] = useState('');
  useEffect(() => { document.title = '텍사스 이코노미 관리자'; return auth ? onAuthStateChanged(auth, setUser) : undefined; }, []);
  if (user === undefined) return <main className="center"><p className="muted">불러오는 중이에요.</p></main>;
  if (user) return <Desk key={user.uid} />;
  const login = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    signInWithPopup(auth, provider).catch(() => setError('로그인하지 못했어요. 다시 해 주세요.'));
  };
  return (
    <main className="center"><div className="register">
      <h1>텍사스 이코노미 관리자</h1>
      <p>관리자로 정해 둔 구글 계정으로 로그인해 주세요.</p>
      <button className="btn solid big-btn" onClick={login}>구글 계정으로 로그인</button>
      {error && <p className="banner warn">{error}</p>}
    </div></main>
  );
}
