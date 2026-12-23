// 관리자 화면의 "관계와 거래": 조약, 전쟁, 속국, 항구, 클랜, 대출, 주식 주문을 보고 고친다
import { useState } from 'react';
import { askOf, DEALS, hurtsOf, isLocked, keyOf, lockedText, stopOf, worksOf } from '../adminDeals.js';
import { amount, count, dateText, dayText, td, timeText } from '../util.js';
import { Confirm } from './AdminNation.jsx';
import { Empty, Num, Section, Swatch, Tabs } from './Ui.jsx';

const pair = (x, word) => <b>{x.a.nick}{word}{x.b.nick}</b>;
// 종류마다 [제목, 자세한 말들]
const VIEW = {
  treaties: (t) => [<>{pair(t, ', ')} {t.name}</>, `${dateText(t.at)}부터${t.endsAt ? `, ${dateText(t.endsAt)}까지` : ''}`],
  wars: (w) => [<>{pair(w, ' 대 ')} {w.on ? '전쟁 중' : '준비 중'}</>, `${timeText(w.startAt)}${w.on ? '에 시작' : '에 시작해요'}, 전투 ${w.rounds}번, 점령한 땅 ${w.a.nick} ${count(w.heldA)}칸, ${w.b.nick} ${count(w.heldB)}칸`,
    ...w.help.map((h) => `${h.from.nick}: ${h.side.nick}에 지원군 ${count(h.n)}명`),
    ...w.battles.slice(0, 5).map((b) => `${dayText(b.day)} ${b.attacker.nick} 공격, ${b.win ? `이겨서 ${count(b.taken)}칸 점령` : '막힘'}`)],
  vassals: (v) => [<><b>{v.a.nick}</b>: {v.b.nick}의 속국</>, `${timeText(v.until)}까지`],
  ports: (p) => [<><b>{p.a.nick}</b>: {p.b.nick}의 항구를 빌림</>, `빌린 값 ${td(p.fee)}${p.endsAt ? `, ${timeText(p.endsAt)}까지` : ''}`],
  clans: (c) => [<><Swatch hue={c.hue} /><b>{c.name}</b></>, `금고 ${td(c.money)}, 클랜원 ${count(c.members.length)}명`, c.members.map((m) => (m.id === c.leader ? `${m.nick}(클랜장)` : m.nick)).join(', ')],
  loans: (l) => [<><b>{l.a.nick}</b>: {l.b ? `${l.b.nick}에서` : '은행에서'} 빌린 {td(l.amount)}</>, `갚을 돈 ${td(l.owed)}, 하루 이자 ${amount(l.rate * 100)}%, ${dateText(l.dueAt)}까지${l.late ? `, 연체 ${l.late}일` : ''}${l.cells ? `, 담보 땅 ${count(l.cells)}칸` : ''}`],
  orders: (o) => [<><b>{o.nation.nick}</b>: {o.stock} {amount(o.qty)}주 {o.side === 'buy' ? '사기' : '팔기'}</>, `${timeText(o.at)}에 주문${o.hold ? `, 맡긴 돈 ${td(o.hold)}` : ''}${o.open ? '' : ', 종가가 정해져서 체결을 기다려요'}`],
};
const CAUSES = [['error', '오류 바로잡기'], ['rule', '약관을 어긴 일']];

// 버튼을 누르면 줄 아래에 열리는 칸들
function Work({ kind, what, x, data, ask, onClose }) {
  const w = DEALS[kind].works[what];
  const { field: f } = w;
  const [value, setValue] = useState(() => (f ? f.start?.(x) ?? '' : null));
  const [reason, setReason] = useState('');
  const [cause, setCause] = useState('');
  const values = f ? { [f.k]: value } : {};
  const filled = !f || (value !== null && String(value).trim() !== '' && !w.same?.(x, values));
  const hurts = filled && hurtsOf(w, x, values);
  const locked = hurts && isLocked(data);
  const id = `deal-${what}`;
  return (
    <div className="deal-work">
      {f && (f.people ? <label className="num"><span>{f.label}</span><select id={id} value={value} onChange={(e) => setValue(e.target.value)}><option value="">골라 주세요</option>{f.people(x).map((m) => <option key={m.id} value={m.id}>{m.nick}</option>)}</select></label>
        : f.k === 'name' ? <label className="num"><span>{f.label}</span><span className="num-box"><input id={id} value={value} maxLength={12} onChange={(e) => setValue(e.target.value)} /></span></label>
          : <Num id={id} label={f.label} value={value} onChange={setValue} step={f.step} min={f.min} max={f.max} unit={f.unit} />)}
      {locked && w.hint && <p className="banner warn">{w.hint(x)}</p>}
      {hurts && !locked && <label className="num"><span>왜 하는 일인가요</span><select id="deal-cause" value={cause} onChange={(e) => setCause(e.target.value)}><option value="">골라 주세요</option>{CAUSES.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>}
      <label className="num"><span>이유 (관련된 나라의 알림에도 보여요)</span><span className="num-box"><input id="deal-reason" value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} /></span></label>
      <div className="btns"><button className="btn" onClick={onClose}>그만두기</button><button className="btn solid" disabled={!filled || locked || !reason.trim() || (hurts && !cause)} onClick={() => ask(askOf(kind, what, x, values, { reason, cause: hurts ? cause : '' }, data))}>확인하기</button></div>
    </div>
  );
}

export default function AdminDeals({ data, first = 'treaties', act, onReload }) {
  const [kind, setKind] = useState(first);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null); // 열어 둔 일 [줄, 일]
  const [ask, setAsk] = useState(null);
  const { name, empty, of, works } = DEALS[kind];
  const q = query.trim().toLowerCase();
  const list = data[kind].filter((x) => [x.name || '', ...of(x).map((n) => n.nick)].some((s) => s.toLowerCase().includes(q)));
  const shut = isLocked(data) && Object.values(works).filter((w) => w.hurts === true).map((w) => w.name);
  return (
    <>
      <div className="deal-kinds"><Tabs list={Object.entries(DEALS).map(([k, d]) => [k, `${d.name} ${count(data[k].length)}`])} value={kind} onChange={(k) => { setKind(k); setOpen(null); }} /></div>
      <Section title={`${name} ${count(list.length)}개`} side={<button className="link" onClick={onReload}>새로 불러오기</button>}>
        <label className="num deal-find"><span>{kind === 'clans' ? '클랜이나 나라 이름으로 찾기' : '나라 이름으로 찾기'}</span><span className="num-box"><input id="deal-query" value={query} onChange={(e) => setQuery(e.target.value)} /></span></label>
        {shut && shut.length > 0 && list.length > 0 && <p className="banner warn">{shut.join(', ')}: {lockedText(data)}</p>}
        {list.length ? <ul className="list deals">{list.map((x) => {
          const key = keyOf(x);
          const [title, ...more] = VIEW[kind](x);
          const here = open?.[0] === key;
          const stops = worksOf(kind, x).map(([what, w]) => [what, w, stopOf(w, x, data)]);
          const why = [...new Set(stops.filter(([, w, s]) => s && !(s === lockedText(data) && w.hurts === true)).map(([, w, s]) => `${w.name}: ${s}`))];
          return (
            <li key={key}>
              <p>{title}</p>
              {more.map((s, i) => <small key={i} className="muted">{s}</small>)}
              <div className="deal-btns">{stops.map(([what, w, stop]) => <button key={what} className="btn mini-btn" disabled={!!stop} aria-expanded={here && open[1] === what} onClick={() => setOpen([key, what])}>{w.name}</button>)}</div>
              {why.map((s) => <small key={s} className="muted">{s}</small>)}
              {here && <Work key={open[1]} kind={kind} what={open[1]} x={x} data={data} ask={setAsk} onClose={() => setOpen(null)} />}
            </li>
          );
        })}</ul> : <Empty>{data[kind].length ? '맞는 것이 없어요.' : empty}</Empty>}
      </Section>
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} onYes={async (body) => { await act(ask.op, body, ask.done); setOpen(null); }} />}
    </>
  );
}
