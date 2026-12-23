// 주식: 실제 한국 16종목. 주문은 바로 체결되지 않고, 다음에 정해지는 종가로 체결된다
import { useEffect, useState } from 'react';
import { useGame, useRules } from '../game.js';
import { api } from '../api.js';
import { amount, dateText, percent, signed, td, timeText } from '../util.js';
import { arrival, buyCost, nextClose, sellValue, stockOf, STOCKS } from '../../../shared/stocks.js';
import { Chart, Empty, Num, Rows, Section, Tabs } from './Ui.jsx';
import Icon from './Icon.jsx';

const Change = ({ v }) => (v === null || v === undefined ? null : <span className={v < 0 ? 'fall' : v > 0 ? 'rise' : 'muted'}>{v > 0 ? '+' : ''}{percent(v, 2)}</span>);

function Trade({ id, back }) {
  const { me, now, act } = useGame();
  const { maxShare } = useRules();
  const s = me.stocks;
  const stock = stockOf(id);
  const q = s.quotes.find((x) => x.id === id);
  const h = s.holdings.find((x) => x.id === id);
  const [side, setSide] = useState('buy');
  const [qty, setQty] = useState(1);
  const [history, setHistory] = useState([]);
  useEffect(() => { let live = true; api('stock', { id }).then((r) => live && setHistory(r.history)).catch(() => {}); return () => { live = false; }; }, [id, q?.time]);
  if (!q) return null;
  const total = me.nation.treasury + me.nation.deposit + s.value + s.held;
  const waiting = (which) => s.orders.filter((o) => o.id === id && o.state === 'wait' && o.side === which).reduce((n, o) => n + o.qty, 0);
  const room = Math.max(0, Math.floor(((total * maxShare) / q.price - (h?.qty || 0) - waiting('buy')) * 100 + 1e-6) / 100);
  const max = side === 'buy' ? Math.min(room, Math.floor((me.nation.treasury / buyCost(q.price, 1, s.fee)) * 100) / 100) : Math.floor(((h?.qty || 0) - waiting('sell')) * 100 + 1e-6) / 100;
  const close = nextClose(now);
  const send = () => act('order', { id, side, qty }, { done: `주문을 넣었어요. ${dateText(close)} 종가로 체결돼요.` });
  return (
    <>
      <button className="link back" onClick={back}><Icon name="back" size={18} />종목 목록</button>
      <Section title={stock.name} side={<Change v={q.change} />}>
        <Chart points={history.map((p) => ({ x: dateText(p.time), y: p.price }))} label={`${stock.name} 가격`} />
        {history.length < 2 && <p className="big">{td(q.price)}</p>}
        <p className="muted small">{dateText(q.time)} 종가예요. 옆의 숫자는 그 전날과 비교한 거예요.</p>
        {h && <Rows list={[['가진 주식', `${amount(h.qty)}주`], ['평가 금액', td(h.qty * q.price)], ['평가 손익', td(h.qty * q.price - h.cost), h.qty * q.price < h.cost ? 'fall' : 'rise']]} />}
      </Section>
      <Section title="주문하기">
        <Tabs value={side} onChange={(v) => { setSide(v); setQty(1); }} list={[['buy', '사기'], ['sell', '팔기']]} />
        <div className="inline"><Num label={`주식 수 (최대 ${amount(Math.max(0, max))}주)`} value={qty} onChange={setQty} step={0.01} unit="주" /><button className="btn" onClick={() => setQty(Math.max(0, max))}>최대</button></div>
        <Rows list={[[side === 'buy' ? '예상 금액' : '예상 받을 돈', td(side === 'buy' ? buyCost(q.price, qty || 0, s.fee) : sellValue(q.price, qty || 0, s.fee)), 'strong'], ['수수료', percent(s.fee, 2)], ['오늘 남은 주문', `${s.ordersLeft}번`]]} />
        <button className="btn solid" disabled={!qty || qty > max + 1e-9 || !s.ordersLeft} onClick={send}>{side === 'buy' ? '사기 주문' : '팔기 주문'}</button>
        <p className="muted small">지금 주문하면 {dateText(close)} 종가로 체결하고, 결과는 {timeText(arrival(close))}부터 나와요. 공휴일이 끼면 그만큼 늦어져요.</p>
        <p className="muted small">{side === 'buy' ? '예상 금액은 주문할 때 맡아 두고, 체결한 뒤에 남으면 돌려주고 모자라면 국고에서 더 내요. ' : ''}주문은 취소할 수 없어요. 한 종목에는 국고 총액의 {percent(maxShare, 0)}까지 넣을 수 있어요.</p>
      </Section>
    </>
  );
}

export default function Stock() {
  const { me } = useGame();
  const [tab, setTab] = useState('all');
  const [id, setId] = useState(null);
  const s = me.stocks;
  if (id) return <Trade key={id} id={id} back={() => setId(null)} />;
  const quote = new Map(s.quotes.map((q) => [q.id, q]));
  const last = Math.max(0, ...s.quotes.map((q) => q.time));
  const STATE = { wait: '체결 대기', done: '체결', fail: '취소' };
  return (
    <>
      <Tabs value={tab} onChange={setTab} list={[['all', '종목'], ['mine', '내 주식'], ['orders', '주문']]} />
      {tab === 'all' && (
        <Section title="한국 주식" side={last > 0 && <span className="muted small">{dateText(last)} 종가</span>}>
          {!last && <Empty>아직 시세를 받지 못했어요. 평일 오후 1시가 지나면 전날 종가를 받아요.</Empty>}
          <ul className="quotes">{STOCKS.map((x) => { const q = quote.get(x.id); return <li key={x.id}><button disabled={!q} onClick={() => setId(x.id)}><b>{x.name}</b><span>{q ? td(q.price) : '시세 없음'}<Change v={q?.change} /></span></button></li>; })}</ul>
          <p className="muted small">1 TD는 1,000원이에요. 가격은 평일 오후 1시가 지나면 하루에 한 번 바뀌어요. 정보를 보여 주는 용도이고, 실제 투자에 쓰는 값이 아니에요.</p>
          <p className="muted small">자료: 금융위원회, <a href="https://www.data.go.kr/data/15094808/openapi.do" target="_blank" rel="noreferrer">공공데이터포털</a>. 자세한 이용 조건은 <a href="/licenses" target="_blank">라이선스</a>에 있어요.</p>
        </Section>
      )}
      {tab === 'mine' && (
        <Section title="내 주식" side={<b>{td(s.value)}</b>}>
          {s.holdings.length ? <ul className="quotes">{s.holdings.map((h) => { const gain = h.qty * h.price - h.cost; return <li key={h.id}><button onClick={() => setId(h.id)}><b>{stockOf(h.id).name}<small>{amount(h.qty)}주</small></b><span>{td(h.qty * h.price)}<span className={gain < 0 ? 'fall' : 'rise'}>{signed(gain)}</span></span></button></li>; })}</ul> : <Empty>가진 주식이 없어요. 종목 탭에서 하나 골라 주세요.</Empty>}
        </Section>
      )}
      {tab === 'orders' && (
        <Section title="주문 내역" side={<span className="muted small">오늘 {s.ordersLeft}번 남았어요</span>}>
          {s.held > 0 && <p className="muted small">기다리는 주문에 맡겨 둔 돈은 {td(s.held)}예요.</p>}
          {s.orders.length ? <ul className="list">{s.orders.map((o) => <li key={o.no} className="ledger"><span>{stockOf(o.id).name} {amount(o.qty)}주 {o.side === 'buy' ? '사기' : '팔기'}<small>{timeText(o.at)}{o.note && ` ${o.note}`}</small></span><b className={o.state === 'wait' ? '' : o.state === 'done' ? 'good' : 'bad'}>{STATE[o.state]}{o.state === 'done' && <small>{td(o.price)}</small>}</b></li>)}</ul> : <Empty>아직 주문이 없어요.</Empty>}
        </Section>
      )}
    </>
  );
}
