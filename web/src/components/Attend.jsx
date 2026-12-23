// 연속 출석 달력: 출석한 날, 받은 보상, 이어 가면 받을 보상
import { useState } from 'react';
import { ATTEND_MIN, monthDays, REWARDS, rewardAt } from '../../../shared/attend.js';
import { addDays, DAY, monthKey } from '../../../shared/time.js';
import { useGame } from '../game.js';
import { amount, td } from '../util.js';
import Icon from './Icon.jsx';
import { Section } from './Ui.jsx';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dayText = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const move = (month, n) => monthKey(addDays(`${month}-15`, n * 30));

export default function Attend() {
  const { from, day: today, today: here, todayMs, streak, days } = useGame().me.attend;
  const [month, setMonth] = useState(monthKey(today));
  const came = new Map(days.map((d) => [d.day, d]));
  // 오늘부터 하루도 안 빠지면 그날 받을 보상
  const coming = (d) => (d < today || (from && d < from) || came.has(d) ? 0 : rewardAt((from && from > today ? 1 : streak + (here ? 0 : 1)) + gap(from && from > today ? from : today, d)));
  const left = Math.ceil((ATTEND_MIN - todayMs) / 60000);
  const cell = (d) => {
    const c = came.get(d);
    const next = coming(d);
    const says = [dayText(d), c && '출석', c?.paid > 0 && `${td(c.paid)} 받음`, next > 0 && `이어 가면 ${td(next)}`].filter(Boolean).join(', ');
    return (
      <li key={d} className={`day ${c ? 'came' : ''} ${d === today ? 'now' : ''}`} aria-label={says}>
        <span>{Number(d.slice(8))}</span>{(c?.paid > 0 || next > 0) && <b className={c ? '' : 'next'}>{amount(c?.paid || next)}</b>}
      </li>
    );
  };
  return (
    <>
      <div className="streak"><p><b>{streak}일 연속</b></p>
        <p className="muted">{from ? `${dayText(from)} 새벽 5시부터 출석을 세요.` : here ? '오늘 출석했어요.' : `오늘 ${left}분 더 공부하면 출석이에요.`}</p></div>
      <div className="cal">
        <div className="cal-head"><button className="icon-btn" aria-label="지난달" onClick={() => setMonth(move(month, -1))}><Icon name="back" /></button><h2>{month.slice(0, 4)}년 {Number(month.slice(5))}월</h2><button className="icon-btn flip" aria-label="다음 달" onClick={() => setMonth(move(month, 1))}><Icon name="back" /></button></div>
        <ol className="cal-days">{WEEK.map((w) => <li key={w} className="cal-week" aria-hidden="true">{w}</li>)}{monthDays(month).map((d, i) => (d ? cell(d) : <li key={i} aria-hidden="true" />))}</ol>
        <p className="muted small cal-key"><span className="key-came" />출석한 날 <b>100</b>받은 보상(TD) <b className="next">100</b>이어 가면 받을 보상</p>
      </div>
      <Section title="보상">
        <dl className="rows">{REWARDS.map((r) => <div key={r.text}><dt>{r.text}</dt><dd>{td(r.td)}</dd></div>)}</dl>
        <p className="muted small">새벽 5시부터 다음 새벽 5시까지 플래너로 30분 이상 공부하면 출석이에요. 나눠서 공부해도 더해 줘요. 하루 빠지면 1일부터 다시 세요.</p>
      </Section>
    </>
  );
}
