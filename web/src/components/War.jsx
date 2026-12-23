// 전쟁: 군대 나누기, 판정 결과, 종전 협상, 동맹 지원군
import { useState } from 'react';
import { useGame, useRules } from '../game.js';
import { amount, count, dayText, percent, td, timeLeft, timeText } from '../util.js';
import { supply, WAR_DAYS } from '../../../shared/war.js';
import { AskButton, Empty, Num, Rows, Section } from './Ui.jsx';

function Plan({ w }) {
  const { act, choose } = useGame();
  const rules = useRules();
  const [p, setP] = useState(w.plan || { attack: 0, defend: w.free, budget: Math.round(w.free * rules.supplyCost), wish: [] });
  const set = (k) => (v) => setP({ ...p, [k]: v });
  const n = (p.attack || 0) + (p.defend || 0);
  const need = n * rules.supplyCost;
  return (
    <>
      <p className="muted small">쓸 수 있는 군인은 {count(w.free)}명이에요. 군인은 나라 메뉴에서 더 뽑을 수 있어요. {!w.plan && '정하지 않으면 모두 방어해요.'}</p>
      <div className="inline three"><Num label="공격 군대" value={p.attack} onChange={set('attack')} max={w.free} unit="명" /><Num label="방어 군대" value={p.defend} onChange={set('defend')} max={w.free} unit="명" /><Num label="하루 전쟁 예산" value={p.budget} onChange={set('budget')} unit="TD" /></div>
      <Rows list={[['보급', `${amount(supply(p.budget || 0, n, rules))}배`, n && p.budget < need ? 'bad' : ''], ['1배에 필요한 예산', td(need)]]} />
      <div className="btns">
        <button className="btn" onClick={() => choose({ title: '먼저 점령하고 싶은 칸을 골라 주세요', allowed: [...w.border, ...w.lost], chosen: p.wish, max: 10 }).then((wish) => wish && setP((x) => ({ ...x, wish })))}>목표 고르기{p.wish.length > 0 && ` (${p.wish.length}칸)`}</button>
        <button className="btn solid" disabled={p.attack === null || p.defend === null || p.budget === null || n > w.free} onClick={() => act('warPlan', { war: w.id, ...p }, { done: '군대를 나눴어요. 새벽 5시 판정에 쓰여요.' })}>저장하기</button>
      </div>
    </>
  );
}

const termText = (t, mine, foe) => {
  const [me, you] = mine ? ['우리나라', foe] : [foe, '우리나라'];
  return [
    t.take.length > 0 && `${you} 땅 ${t.take.length}칸을 ${me}에 넘겨요`, t.give.length > 0 && `${me} 땅 ${t.give.length}칸을 ${you}에 넘겨요`,
    t.money > 0 && `${you}에서 ${me}에 ${td(t.money)}를 줘요`, t.money < 0 && `${me}에서 ${you}에 ${td(-t.money)}를 줘요`,
    t.vassal && `${t.vassal === 'me' ? me : you} 쪽이 ${t.vassalDays}일 동안 속국이 돼요`, t.nap > 0 ? `${t.nap}일 동안 서로 공격하지 않아요` : '불가침 기간은 없어요',
    !t.take.length && !t.give.length && '점령한 칸은 모두 원래 주인에게 돌아가요',
  ].filter(Boolean);
};

function Peace({ w }) {
  const { me, act, choose } = useGame();
  const [t, setT] = useState({ take: w.held, give: [], who: 'get', money: 0, vassal: '', vassalDays: 14, nap: 0 });
  const set = (k) => (v) => setT((x) => ({ ...x, [k]: v }));
  const pick = (k, title, allowed) => choose({ title, allowed, chosen: t[k], max: 500 }).then((cells) => cells && set(k)(cells));
  const canGive = me.cells.filter((c) => c.cell !== me.nation.capital && !c.pledged && (!c.occupier || c.occupier === w.with.id)).map((c) => c.cell);
  const send = () => act('peaceOffer', { war: w.id, terms: { take: t.take, give: t.give, money: t.who === 'get' ? t.money : -t.money, vassal: t.vassal || null, vassalDays: t.vassalDays, nap: t.nap } }, { done: '종전안을 보냈어요. 12시간 안에 답이 와요.' });
  const offer = w.offers[0];
  return (
    <>
      {offer && (
        <div className="offer">
          <p><b>{offer.mine ? '보낸 종전안' : '받은 종전안'}</b> <span className="muted small">{timeText(offer.until)}까지</span></p>
          <ul className="plain">{termText(offer.terms, offer.mine, w.with.nick).map((x) => <li key={x}>{x}.</li>)}</ul>
          {!offer.mine && <div className="btns"><button className="btn" onClick={() => act('peaceAnswer', { id: offer.id, accept: false }, { done: '종전안을 거절했어요.' })}>거절하기</button><AskButton className="btn" ask="받아들이면 바로 전쟁이 끝나고 땅과 돈이 넘어가요." onYes={() => act('peaceAnswer', { id: offer.id, accept: true }, { done: '전쟁이 끝났어요.' })}>받아들이기</AskButton></div>}
        </div>
      )}
      <details>
        <summary>{offer && !offer.mine ? '조건을 바꿔서 다시 제안하기' : '종전안 보내기'} (오늘 {w.offersLeft}번 남음)</summary>
        <div className="btns">
          <button className="btn" disabled={!w.held.length} onClick={() => pick('take', '받을 칸을 골라 주세요', w.held)}>받을 땅 {t.take.length}칸</button>
          <button className="btn" disabled={!canGive.length} onClick={() => pick('give', '넘길 칸을 골라 주세요', canGive)}>넘길 땅 {t.give.length}칸</button>
        </div>
        <div className="inline"><label className="num"><span>배상금</span><select value={t.who} onChange={(e) => set('who')(e.target.value)}><option value="get">내가 받아요</option><option value="pay">내가 줘요</option></select></label><Num label="금액" value={t.money} onChange={(v) => set('money')(v ?? 0)} unit="TD" /></div>
        <div className="inline"><label className="num"><span>속국</span><select value={t.vassal} onChange={(e) => set('vassal')(e.target.value)}><option value="">없음</option>{w.losing && <option value={w.losing}>{w.losing === 'me' ? '우리나라가 속국이 돼요' : `${w.with.nick} 쪽이 속국이 돼요`}</option>}</select></label>{t.vassal && <Num label="속국 기간 (7~30일)" value={t.vassalDays} min={7} max={30} onChange={set('vassalDays')} unit="일" />}<Num label="불가침 기간 (0~30일)" value={t.nap} max={30} onChange={(v) => set('nap')(v ?? 0)} unit="일" /></div>
        <button className="btn solid" disabled={!w.offersLeft} onClick={send}>종전안 보내기</button>
      </details>
    </>
  );
}

function Battle({ b, foe }) {
  const good = b.mine === b.win;
  return (
    <li>
      <p><b className={good ? 'good' : 'bad'}>{b.mine ? (b.win ? `공격 성공, ${b.taken.length}칸 점령` : '공격 실패') : (b.win ? `방어 실패, ${b.taken.length}칸 빼앗김` : '방어 성공')}</b> <span className="muted small">{dayText(b.day)}</span></p>
      <p className="muted small">전투력 {count(b.attackPower)} 대 {count(b.defendPower)}. {b.mine ? `우리 군인 ${b.attackLost}명, ${foe} 군인 ${b.defendLost}명` : `우리 군인 ${b.defendLost}명, ${foe} 군인 ${b.attackLost}명`}을 잃었어요.</p>
    </li>
  );
}

function Aid({ a }) {
  const { act } = useGame();
  const { supplyCost } = useRules();
  const [n, setN] = useState(a.sent);
  return (
    <li><p><b>{a.side.nick}</b> 대 {a.against}</p><p className="muted small">지원군은 동맹의 방어를 도와요. 내 군대의 절반까지 보낼 수 있고 하루 1명에 {supplyCost} TD가 들어요.</p>
      <div className="inline"><Num label="지원군" value={n} onChange={setN} unit="명" /><button className="btn" disabled={n === null || n === a.sent} onClick={() => act('warHelp', { war: a.war, side: a.side.id, n }, { done: n ? `지원군 ${count(n)}명을 보냈어요.` : '지원군을 불러들였어요.' })}>보내기</button></div></li>
  );
}

export default function War() {
  const { me, now, openNation, go } = useGame();
  return (
    <>
      {!me.wars.length && <Section><Empty>지금은 전쟁이 없어요. 우리나라와 붙은 나라나, 우리 항구에서 배로 갈 수 있는 나라에만 선전포고할 수 있어요.</Empty><button className="btn" onClick={() => go('diplomacy')}>나라 목록 보기</button></Section>}
      {me.wars.map((w) => (
        <div key={w.id} className="war">
          <Section title={<>{w.with.nick}{w.attacker ? '에 선전포고했어요' : '에서 선전포고했어요'}</>} side={<button className="link" onClick={() => openNation(w.with.id)}>나라 보기</button>}>
            {w.state === 'soon' ? <p className="banner warn">{timeLeft(w.startAt, now)} 뒤에 전쟁이 시작돼요. 첫 판정은 그다음 날 새벽 5시예요.</p>
              : <ol className="days" aria-label={`판정 ${WAR_DAYS}번 중 ${w.rounds}번 끝남`}>{Array.from({ length: WAR_DAYS }, (_, i) => <li key={i} className={i < w.rounds ? 'past' : ''}>{i + 1}</li>)}</ol>}
            <Rows list={[['점령한 칸', `${w.held.length}칸`, 'good'], ['점령당한 칸', `${w.lost.length}칸`, w.lost.length ? 'bad' : ''], w.help.length > 0 && ['받은 지원군', w.help.map((h) => `${h.nick} ${count(h.n)}명`).join(', ')], ['국방 보너스', `+${percent(me.nation.forecast.defense, 0)}`]]} />
          </Section>
          <Section title="군대 나누기"><Plan key={`${w.id}-${w.rounds}-${w.free}`} w={w} /></Section>
          {w.state === 'on' && <Section title="종전 협상"><Peace key={`${w.id}-${w.rounds}`} w={w} /></Section>}
          {w.battles.length > 0 && <Section title="판정 결과"><ul className="list">{w.battles.map((b, i) => <Battle key={i} b={b} foe={w.with.nick} />)}</ul></Section>}
        </div>
      ))}
      {me.allyWars.length > 0 && <Section title="동맹의 전쟁"><ul className="list">{me.allyWars.map((a) => <Aid key={`${a.war}-${a.side.id}-${a.sent}`} a={a} />)}</ul></Section>}
    </>
  );
}
