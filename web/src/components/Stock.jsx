// 주식: 실제 32종목. 주문은 바로 체결되지 않고 다음 시세로 체결된다
import { useEffect, useState } from 'react';
import { useGame } from '../game.js';
import { api } from '../api.js';
import { ago, amount, percent, signed, td, timeText } from '../util.js';
import { buyCost, marketOpen, MAX_SHARE, nextOpenText, sellValue, stockOf, STOCKS } from '../../../shared/stocks.js';
import { Chart, Empty, Num, Rows, Section, Tabs } from './Ui.jsx';
import Icon from './Icon.jsx';

const Change = ({ v }) => (v === null || v === undefined ? null : <span className={v < 0 ? 'fall' : v > 0 ? 'rise' : 'muted'}>{v > 0 ? '+' : ''}{percent(v, 2)}</span>);

function Trade({ id, back }) {
  const { me, now, act } = useGame();
  const s = me.stocks;
  const stock = stockOf(id);
  const q = s.quotes.find((x) => x.id === id);
  const h = s.holdings.find((x) => x.id === id);
  const [side, setSide] = useState('buy');
  const [qty, setQty] = useState(1);
  const [history, setHistory] = useState([]);
  useEffect(() => { let live = true; api('stock', { id }).then((r) => live && setHistory(r.history)).catch(() => {}); return () => { live = false; }; }, [id, q?.time]);
  if (!q) return null;
  const total = me.nation.treasury + me.nation.deposit + s.value;
  const waiting = (which) => s.orders.filter((o) => o.id === id && o.state === 'wait' && o.side === which).reduce((n, o) => n + o.qty, 0);
  const room = Math.max(0, Math.floor(((total * MAX_SHARE) / q.price - (h?.qty || 0) - waiting('buy')) * 100 + 1e-6) / 100);
  const max = side === 'buy' ? Math.min(room, Math.floor((me.nation.treasury / buyCost(q.price, 1, s.fee)) * 100) / 100) : Math.floor(((h?.qty || 0) - waiting('sell')) * 100 + 1e-6) / 100;
  const open = marketOpen(stock.market, now);
  const send = () => act('order', { id, side, qty }, { done: `주문을 넣었어요. ${open ? '다음 시세가 들어오면' : '다음 장이 열리면'} 체결돼요.` });
  return (
    <>
      <button className="link back" onClick={back}><Icon name="back" size={18} />종목 목록</button>
      <Section title={stock.name} side={<Change v={q.change} />}>
        <Chart points={history.map((p) => ({ x: timeText(p.time), y: p.price }))} label={`${stock.name} 가격`} />
        {history.length < 2 && <p className="big">{td(q.price)}</p>}
        <p className="muted small">{timeText(q.time)}에 거래된 가격이에요({ago(q.time, now)}). {open ? '지금 장이 열려 있어요.' : `장이 닫혀 있어요. 여는 시간은 ${nextOpenText(stock.market)}이에요.`}</p>
        {h && <Rows list={[['가진 주식', `${amount(h.qty)}주`], ['평가 금액', td(h.qty * q.price)], ['평가 손익', td(h.qty * q.price - h.cost), h.qty * q.price < h.cost ? 'fall' : 'rise']]} />}
      </Section>
      <Section title="주문하기">
        <Tabs value={side} onChange={(v) => { setSide(v); setQty(1); }} list={[['buy', '사기'], ['sell', '팔기']]} />
        <div className="inline"><Num label={`주식 수 (최대 ${amount(Math.max(0, max))}주)`} value={qty} onChange={setQty} step={0.01} unit="주" /><button className="btn" onClick={() => setQty(Math.max(0, max))}>최대</button></div>
        <Rows list={[[side === 'buy' ? '예상 금액' : '예상 받을 돈', td(side === 'buy' ? buyCost(q.price, qty || 0, s.fee) : sellValue(q.price, qty || 0, s.fee)), 'strong'], ['수수료', percent(s.fee, 2)], ['오늘 남은 주문', `${s.ordersLeft}번`]]} />
        <button className="btn solid" disabled={!qty || qty > max + 1e-9 || !s.ordersLeft} onClick={send}>{side === 'buy' ? '사기 주문' : '팔기 주문'}</button>
        <p className="muted small">시세가 최대 20분 늦어서, 주문한 뒤에 거래된 가격으로 체결해요. 금액이 조금 달라질 수 있고 주문은 취소할 수 없어요. 한 종목에는 국고 총액의 30%까지 넣을 수 있어요.</p>
      </Section>
    </>
  );
}

export default function Stock() {
  const { me, now } = useGame();
  const [tab, setTab] = useState('KR');
  const [id, setId] = useState(null);
  const s = me.stocks;
  if (id) return <Trade key={id} id={id} back={() => setId(null)} />;
  const quote = new Map(s.quotes.map((q) => [q.id, q]));
  const last = Math.max(0, ...s.quotes.map((q) => q.time));
  const STATE = { wait: '체결 대기', done: '체결', fail: '취소' };
  return (
    <>
      <Tabs value={tab} onChange={setTab} list={[['KR', '한국'], ['US', '미국'], ['mine', '내 주식'], ['orders', '주문']]} />
      {(tab === 'KR' || tab === 'US') && (
        <Section title={marketOpen(tab, now) ? '장이 열려 있어요' : '장이 닫혀 있어요'} side={<span className="muted small">{nextOpenText(tab)}</span>}>
          {!last && <Empty>아직 시세를 받지 못했어요. 장이 열려 있는 동안 20분마다 새 가격을 받아요.</Empty>}
          <ul className="quotes">{STOCKS.filter((x) => x.market === tab).map((x) => { const q = quote.get(x.id); return <li key={x.id}><button disabled={!q} onClick={() => setId(x.id)}><b>{x.name}</b><span>{q ? td(q.price) : '시세 없음'}<Change v={q?.change} /></span></button></li>; })}</ul>
          <p className="muted small">1 TD는 1,000원이에요.{tab === 'US' && s.fx > 0 && ` 오늘 환율은 1달러에 ${amount(s.fx)}원이에요.`} 시세는 Google Finance에서 받고 최대 20분 늦어요. 정보를 보여 주는 용도이고, 실제 투자에 쓰는 값이 아니에요.</p>
        </Section>
      )}
      {tab === 'mine' && (
        <Section title="내 주식" side={<b>{td(s.value)}</b>}>
          {s.holdings.length ? <ul className="quotes">{s.holdings.map((h) => { const gain = h.qty * h.price - h.cost; return <li key={h.id}><button onClick={() => setId(h.id)}><b>{stockOf(h.id).name}<small>{amount(h.qty)}주</small></b><span>{td(h.qty * h.price)}<span className={gain < 0 ? 'fall' : 'rise'}>{signed(gain)}</span></span></button></li>; })}</ul> : <Empty>가진 주식이 없어요. 한국이나 미국 탭에서 종목을 골라 주세요.</Empty>}
        </Section>
      )}
      {tab === 'orders' && (
        <Section title="주문 내역" side={<span className="muted small">오늘 {s.ordersLeft}번 남았어요</span>}>
          {s.orders.length ? <ul className="list">{s.orders.map((o) => <li key={o.no} className="ledger"><span>{stockOf(o.id).name} {amount(o.qty)}주 {o.side === 'buy' ? '사기' : '팔기'}<small>{timeText(o.at)}{o.note && ` ${o.note}`}</small></span><b className={o.state === 'wait' ? '' : o.state === 'done' ? 'good' : 'bad'}>{STATE[o.state]}{o.state === 'done' && <small>{td(o.price)}</small>}</b></li>)}</ul> : <Empty>아직 주문이 없어요.</Empty>}
        </Section>
      )}
    </>
  );
}
