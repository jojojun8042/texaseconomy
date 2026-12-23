// 관리자 화면의 "규칙과 공지": 점검할 때 멈추기, 공지 올리기, 규칙 숫자 바꾸기. 모든 나라에 한 번에 영향을 준다
import { useState } from 'react';
import { RULE_LIST, ruleOf, ruleText } from '../../../shared/rules.js';
import { EVENT_DAYS, EVENTS } from '../../../shared/events.js';
import { addDays, DAY, dayKey, dayKeyStart, koreanTime } from '../../../shared/time.js';
import { fromLocal, passesSettle, rulesForm, rulesOf } from '../adminSite.js';
import { count, pauseText, timeText } from '../util.js';
import { Confirm } from './AdminNation.jsx';
import { Empty, Num, Section } from './Ui.jsx';

const GROUPS = [...new Set(RULE_LIST.map((r) => r.group))];
const LENGTHS = [[10, '10분'], [30, '30분'], [60, '1시간'], [120, '2시간'], [240, '4시간'], [480, '8시간'], [720, '12시간'], [1440, '24시간']];
const Text = ({ id, label, value, onChange, max }) => <label className="num"><span>{label}</span><span className="num-box"><input id={id} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} /></span></label>;

function Pause({ data, ask }) {
  const { pause, now, wars } = data;
  const on = pause && now >= pause.from;
  const [when, setWhen] = useState('now');
  const [at, setAt] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [reason, setReason] = useState('');
  const from = when === 'now' ? null : fromLocal(at);
  const ready = reason.trim() && (when === 'now' || from !== null);
  const start = from ?? now;
  const check = () => ask({
    title: on ? '점검 시간 바꾸기' : '점검할 때 멈추기', lines: [], button: on ? '바꾸기' : from ? '정하기' : '지금 멈추기', done: '점검을 정했어요.', op: 'adminPause', body: { from, minutes, reason },
    quote: pauseText({ from: on ? pause.from : start, until: start + minutes * 60000, reason: reason.trim() }, on || !from ? start : start - 1),
    notes: ['위의 글이 모든 사람의 화면에 보여요. 플레이어는 보기와 게임 기록 삭제만 할 수 있어요.', '플래너에서 오는 공부 시각은 계속 받고, 끝나는 시각이 되면 저절로 풀려요.',
      ...(passesSettle(on ? pause.from : start, (start - (on ? pause.from : start)) / 60000 + minutes) ? [`새벽 5시에 걸쳐서 그날 정산은 점검이 끝난 뒤에 해요.${wars ? ` 전쟁 ${count(wars)}개는 점검 전에 정한 군대로 판정해요.` : ''}`] : [])],
  });
  return (
    <Section title="점검할 때 멈추기" side={pause && <button className="link" onClick={() => ask({ title: on ? '점검 끝내기' : '예정된 점검 취소하기', lines: [], notes: [on ? '바로 다시 할 수 있게 되고, 밀린 정산도 바로 해요.' : '정해 둔 점검을 하지 않아요.'], button: on ? '끝내기' : '취소하기', done: on ? '점검을 끝냈어요.' : '점검을 취소했어요.', op: 'adminResume', body: {} })}>{on ? '점검 끝내기' : '예정 취소하기'}</button>}>
      {pause && <p className="banner warn">{pauseText(pause, now)}</p>}
      <p className="muted">{on ? '끝나는 시각과 이유를 바꿀 수 있어요. 길이는 지금부터 세요.' : '멈춘 동안 플레이어는 보기만 할 수 있고, 관리자 화면은 그대로 쓸 수 있어요.'}</p>
      <div className="admin-grid">
        {!on && <label className="num"><span>시작</span><select id="pause-when" value={when} onChange={(e) => setWhen(e.target.value)}><option value="now">지금 바로</option><option value="at">시각 정하기</option></select></label>}
        {!on && when === 'at' && <label className="num"><span>시작할 시각 (한국 시각)</span><span className="num-box"><input id="pause-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></span></label>}
        <label className="num"><span>길이</span><select id="pause-minutes" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{LENGTHS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
      </div>
      <Text id="pause-reason" label="이유 (모두에게 보여요)" value={reason} onChange={setReason} max={100} />
      <button className="btn solid" disabled={!ready} onClick={check}>확인하기</button>
    </Section>
  );
}

function Notices({ data, ask }) {
  const EMPTY = { id: null, title: '', text: '' };
  const [form, setForm] = useState(EMPTY);
  const set = (k) => (v) => setForm({ ...form, [k]: v });
  const { id } = form;
  const lines = form.text.split('\n').map((x) => x.trim()).filter(Boolean);
  const check = () => ask({
    title: id ? '공지 고치기' : '공지 올리기', lines: [], button: id ? '고치기' : '올리기', done: id ? '공지를 고쳤어요.' : '공지를 올렸어요.', op: 'adminNotice', body: form, after: () => setForm(EMPTY),
    quote: <><b>{form.title.trim()}</b>{lines.map((x, i) => <p key={i}>{x}</p>)}</>,
    notes: id ? ['이미 닫은 사람에게는 다시 보이지 않아요.'] : ['로그인하지 않은 사람까지 모두에게 한 번씩 떠요. 30일 동안 보여요.', '올린 뒤에 고치거나 내릴 수 있어요. 이미 본 사람에게서는 지울 수 없어요.'],
  });
  return (
    <Section title={id ? '공지 고치기' : '공지 올리기'} side={id && <button className="link" onClick={() => setForm(EMPTY)}>그만두기</button>}>
      <Text id="notice-title-in" label={`제목 (${form.title.trim().length}/40자)`} value={form.title} onChange={set('title')} max={40} />
      <label className="num"><span>내용. 한 줄이 한 항목이에요 ({form.text.trim().length}/1,000자, {lines.length}/12줄)</span><textarea id="notice-text" rows={6} maxLength={1000} value={form.text} onChange={(e) => set('text')(e.target.value)} /></label>
      <button className="btn solid" disabled={!form.title.trim() || !lines.length || lines.length > 12} onClick={check}>미리 보기</button>
      {data.notices.length ? <ul className="list">{data.notices.map((n) => (
        <li key={n.id}>
          <p><b>{n.title}</b>{!n.live && <span className="tag">안 보임</span>}</p>
          {n.lines.map((x, i) => <small key={i} className="muted line">{x}</small>)}
          <small className="muted">{timeText(n.at)}{n.auto && ', 저절로 올라간 공지'}</small>
          {n.live && !n.auto && <div className="deal-btns"><button className="btn mini-btn" onClick={() => setForm({ id: n.id, title: n.title, text: n.lines.join('\n') })}>고치기</button><button className="btn mini-btn" onClick={() => ask({ title: '공지 내리기', lines: [], quote: n.title, notes: ['아직 못 본 사람에게는 더 뜨지 않아요. 내린 공지는 다시 올릴 수 없어서 새로 적어야 해요.'], button: '내리기', done: '공지를 내렸어요.', op: 'adminNoticeDown', body: { id: n.id } })}>내리기</button></div>}
        </li>
      ))}</ul> : <Empty>올린 공지가 없어요. 약관 공지는 여기에 나오지 않고, 이 화면에서 고치거나 내릴 수 없어요.</Empty>}
    </Section>
  );
}

function Events({ data, ask }) {
  const [kind, setKind] = useState('harvest');
  const [from, setFrom] = useState('');
  const [days, setDays] = useState(7);
  const today = dayKey(data.now);
  const start = from || today;
  const e = EVENTS[kind];
  const span = (x) => `${koreanTime(x.from)}부터 ${koreanTime(x.until)}까지`;
  const check = () => ask({
    title: '이벤트 열기', lines: [], button: '열기', done: '이벤트를 열었어요. 공지도 올라갔어요.', op: 'adminEvent', body: { kind, from: start === today ? null : start, days },
    quote: <><b>{e.name}</b><p>{e.text}</p><p>{span({ from: dayKeyStart(start), until: dayKeyStart(start) + days * DAY })}</p></>,
    notes: ['모든 나라에 적용되고, 공지가 저절로 올라가요.', ...(start === today ? [kind === 'exam' ? '오늘 이미 돈으로 받은 공부는 그대로예요.' : '내일 새벽 5시 정산부터 늘어난 돈이 들어와요.'] : [])],
  });
  return (
    <Section title="이벤트 열기">
      <p className="muted">정한 기간 동안 모든 나라의 수입 하나가 늘어나요. 한 번에 하나씩 열 수 있어요.</p>
      <div className="admin-grid">
        <label className="num"><span>이벤트</span><select id="event-kind" value={kind} onChange={(x) => setKind(x.target.value)}>{Object.entries(EVENTS).map(([k, x]) => <option key={k} value={k}>{x.name}: {x.text}</option>)}</select></label>
        <label className="num"><span>시작하는 날</span><span className="num-box"><input id="event-from" type="date" min={today} max={addDays(today, 365)} value={start} onChange={(x) => setFrom(x.target.value)} /></span></label>
        <Num id="event-days" label="기간" value={days} onChange={setDays} min={1} max={EVENT_DAYS} unit="일" />
      </div>
      <button className="btn solid" disabled={!Number.isInteger(days) || days < 1 || days > EVENT_DAYS || start < today} onClick={check}>확인하기</button>
      {data.events.length > 0 && <ul className="list">{data.events.map((x) => {
        const on = x.from <= data.now && data.now < x.until;
        const over = x.until <= data.now;
        const ending = on && x.until <= dayKeyStart(addDays(today, 1));
        return (
          <li key={x.id}>
            <p><b>{EVENTS[x.kind].name}</b><span className={`tag ${on ? 'green' : ''}`}>{over ? '끝났어요' : on ? '지금 하고 있어요' : '예정'}</span></p>
            <small className="muted line">{span(x)}</small>
            {!over && !ending && <div className="deal-btns"><button className="btn mini-btn" onClick={() => ask({ title: on ? '이벤트 끝내기' : '이벤트 취소하기', lines: [], quote: EVENTS[x.kind].name, notes: [on ? '다음 새벽 5시에 끝나고, 일찍 끝난다는 공지가 올라가요.' : '이벤트를 하지 않고 공지도 내려요. 이미 본 사람에게서는 지울 수 없어요.'], button: on ? '끝내기' : '취소하기', done: on ? '다음 새벽 5시에 끝나요.' : '이벤트를 취소했어요.', op: 'adminEventEnd', body: { id: x.id } })}>{on ? '끝내기' : '취소하기'}</button></div>}
          </li>
        );
      })}</ul>}
    </Section>
  );
}

function Coming({ c, data, ask }) {
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const wait = c.from > data.now;
  const day = `${koreanTime(c.from)}`;
  return (
    <li>
      <p><b>{day}</b>{wait ? '부터 바뀔 예정' : '부터 바뀜'}</p>
      {c.items.map(({ key, was, to }) => <small key={key} className="muted line">{ruleOf(key).name}: {wait ? '지금' : '전에는'} {ruleText(key, was)}, 바뀐 뒤 {ruleText(key, to)}</small>)}
      {wait && !open && <div className="deal-btns"><button className="btn mini-btn" onClick={() => setOpen(true)}>취소하기</button></div>}
      {open && <div className="deal-work"><Text id="cancel-reason" label="취소하는 이유 (공지에 보여요)" value={reason} onChange={setReason} max={100} />
        <div className="btns"><button className="btn" onClick={() => setOpen(false)}>그만두기</button><button className="btn solid" disabled={!reason.trim()} onClick={() => ask({ title: '규칙 바꾸기 취소하기', lines: [], notes: ['숫자를 지금 그대로 두고, 예고한 공지를 내려요.', '바꾸지 않기로 했다는 공지가 바로 올라가요.'], button: '취소하기', done: '바꾸기를 취소했어요.', op: 'adminRulesCancel', body: { id: c.id, reason } })}>확인하기</button></div></div>}
    </li>
  );
}

function Rules({ data, ask }) {
  const [form, setForm] = useState(() => rulesForm(data.rules));
  const [reason, setReason] = useState('');
  const edit = rulesOf(data, form);
  const coming = new Map(data.changes.filter((c) => c.from > data.now).flatMap((c) => c.items.map((x) => [x.key, [c.from, x.to]])));
  const check = () => ask({
    title: '규칙 숫자 바꾸기', lines: edit.lines, button: '바꾸기', done: '바꾸기로 했어요. 공지도 올라갔어요.', op: 'adminRules', body: { changes: edit.changes, reason },
    notes: [`${koreanTime(edit.from)}부터 모든 나라에 적용돼요. 그 전에는 취소할 수 있어요.`,
      ...(edit.bad.length ? [`나라에 불리해질 수 있는 숫자(${edit.bad.join(', ')})가 있어서 7일 먼저 알려요.${edit.mixed ? ' 이로운 숫자를 더 빨리 바꾸려면 따로 정해 주세요.' : ''}`] : []),
      '바꾸기 전과 뒤, 이유를 적은 공지가 바로 모두에게 떠요.'],
  });
  return (
    <>
      {data.changes.length > 0 && <Section title="바꾼 규칙"><ul className="list">{data.changes.map((c) => <Coming key={c.id} c={c} data={data} ask={ask} />)}</ul></Section>}
      <Section title="규칙 숫자">
        <p className="muted">새벽 5시에 바뀌어요. 이로운 변경은 다음 새벽 5시부터, 불리해질 수 있는 변경은 7일 뒤부터예요. 공지는 저절로 올라가요.</p>
        {GROUPS.map((g) => (
          <div key={g} className="rule-group"><h3>{g}</h3><div className="admin-grid">{RULE_LIST.filter((r) => r.group === g).map((r) => {
            const next = coming.get(r.key);
            const now = `지금 ${ruleText(r.key, data.rules[r.key])}`;
            return next ? <div key={r.key} className="num"><span>{r.name}</span><p className="small">{now}, {koreanTime(next[0]).split(' ').slice(0, 2).join(' ')}부터 {ruleText(r.key, next[1])}</p></div>
              : <div key={r.key}><Num id={`r-${r.key}`} label={r.name} value={form[r.key]} onChange={(v) => setForm((f) => ({ ...f, [r.key]: v }))} min={r.min} max={r.max} step={r.step} unit={r.unit} /><small className="muted">{now}. {r.min.toLocaleString('en-US')}~{r.max.toLocaleString('en-US')}, {r.step.toLocaleString('en-US')} 단위</small></div>;
          })}</div></div>
        ))}
        <Text id="rules-reason" label="바꾸는 이유 (공지에 보여요)" value={reason} onChange={setReason} max={100} />
        <button className="btn solid" disabled={!edit.ok || !edit.lines.length || !reason.trim()} onClick={check}>{!edit.ok ? '범위와 단위에 안 맞는 숫자가 있어요' : edit.lines.length ? `바꿀 숫자 ${edit.lines.length}개 확인하기` : '바꿀 숫자를 고쳐 주세요'}</button>
      </Section>
    </>
  );
}

export default function AdminSite({ data, act }) {
  const [ask, setAsk] = useState(null);
  return (
    <>
      <Pause key={data.pause ? `${data.pause.until}` : 'none'} data={data} ask={setAsk} />
      <Events key={`e${data.events.length}`} data={data} ask={setAsk} />
      <Notices data={data} ask={setAsk} />
      <Rules key={data.changes.map((c) => c.id).join()} data={data} ask={setAsk} />
      {ask && <Confirm ask={ask} onClose={() => setAsk(null)} onYes={async (body) => { await act(ask.op, body, ask.done); ask.after?.(); }} />}
    </>
  );
}
