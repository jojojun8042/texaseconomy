// 은행: 예금, 중앙은행 대출, 나라끼리 대출
import { useState } from 'react';
import { useGame } from '../game.js';
import { amount, percent, td, timeText } from '../util.js';
import { DEPOSIT_CAP, DEPOSIT_RATE } from '../../../shared/economy.js';
import { BANK, SEIZE_AFTER } from '../../../shared/market.js';
import { nationEffects } from '../../../shared/landmarks.js';
import { AskButton, Empty, Num, Rows, Section } from './Ui.jsx';

const Loan = ({ l, who }) => (
  <li>
    <p><b>{who} {td(l.amount)}</b>{l.late > 0 && <span className="tag red">연체 {l.late}일</span>}</p>
    <p className="muted small">하루 이자 {percent(l.rate, 2)}, {l.days}일. {l.dueAt > 0 && `${timeText(l.dueAt)}에 ${td(l.owed)}를 갚아요.`}{l.cells.length > 0 && ` 담보 ${l.cells.length}칸.`}</p>
  </li>
);

export default function Bank() {
  const { me, act, openNation } = useGame();
  const { nation, loans } = me;
  const [money, setMoney] = useState(null);
  const [loan, setLoan] = useState({ amount: null, days: 7 });
  const grade = BANK[nation.credit];
  const rate = grade.rate * (1 - nationEffects(me.cells.filter((c) => !c.occupier).map((c) => c.cell)).loan);
  const back = loan.amount && loan.days ? loan.amount * (1 + rate * loan.days) : 0;
  return (
    <>
      <Section title="예금" side={<b>{td(nation.deposit)}</b>}>
        <p className="muted small">매일 새벽 5시에 이자 {percent(DEPOSIT_RATE)}가 붙어요. 이자는 {amount(DEPOSIT_CAP)} TD까지만 받아요. 예금한 돈은 전쟁에 져도 뺏기지 않아요.</p>
        <Num label="금액" value={money} onChange={setMoney} step={0.01} unit="TD" />
        <div className="btns">
          <button className="btn" disabled={!money || money > nation.treasury} onClick={() => act('deposit', { amount: money }, { done: `${td(money)}를 예금했어요.` }).then(() => setMoney(null))}>예금하기</button>
          <button className="btn" disabled={!money || money > nation.deposit} onClick={() => act('withdraw', { amount: money }, { done: `${td(money)}를 찾았어요.` }).then(() => setMoney(null))}>찾기</button>
        </div>
      </Section>
      <Section title="중앙은행 대출" side={<span className={`grade g${nation.credit}`}>신용 {nation.credit}</span>}>
        <Rows list={[['빌릴 수 있는 돈', td(loans.limit)], ['하루 이자', nation.credit === 'D' ? 'D등급은 빌릴 수 없어요' : percent(rate, 2)]]} />
        {nation.credit !== 'D' && loans.limit > 0 && (
          <>
            <div className="inline"><Num label="빌릴 돈" value={loan.amount} max={loans.limit} onChange={(v) => setLoan({ ...loan, amount: v })} unit="TD" /><Num label="기간 (1~14일)" value={loan.days} min={1} max={14} onChange={(v) => setLoan({ ...loan, days: v })} unit="일" /></div>
            <AskButton disabled={!back || loan.amount > loans.limit} ask={`${loan.days}일째 새벽 5시에 이자까지 ${td(back)}를 국고에서 갚아요. 못 갚으면 이자가 두 배가 되고 신용등급이 떨어져요.`} onYes={() => act('borrow', loan, { done: `${td(loan.amount)}를 빌렸어요.` })}>빌리기</AskButton>
          </>
        )}
        {loans.limit === 0 && nation.credit !== 'D' && <p className="muted">한도는 최근 7일 실질 GDP의 {grade.times}배예요. 하루 정산을 받으면 한도가 생겨요.</p>}
        <p className="muted small">연체가 {SEIZE_AFTER}일이 되면 은행이 빚만큼 땅을 가져가요.</p>
        {loans.bank.length > 0 && <ul className="list">{loans.bank.map((l) => <Loan key={l.id} l={l} who="중앙은행" />)}</ul>}
      </Section>
      <Section title="나라끼리 대출">
        {loans.offers.map((l) => (
          <div key={l.id} className="offer">
            <p><button className="link" onClick={() => openNation(l.from.id)}>{l.from.nick}</button>에서 {td(l.amount)}를 빌려주겠다고 했어요.</p>
            <p className="small">하루 이자 {percent(l.rate, 2)}, {l.days}일, 담보 {l.cells.length}칸. {td(l.owed)}를 갚아야 하고, 못 갚으면 담보로 잡힌 땅을 잃어요.</p>
            <div className="btns"><button className="btn" onClick={() => act('answerLoan', { id: l.id, accept: false }, { done: '제안을 거절했어요.' })}>거절하기</button><AskButton className="btn" ask={`담보 ${l.cells.length}칸을 맡기고 ${td(l.amount)}를 빌려요.`} onYes={() => act('answerLoan', { id: l.id, accept: true }, { done: `${td(l.amount)}를 빌렸어요.` })}>받아들이기</AskButton></div>
          </div>
        ))}
        <ul className="list">
          {loans.owe.map((l) => <Loan key={l.id} l={l} who={`${l.from.nick}에서 빌린 돈`} />)}
          {loans.lent.map((l) => <Loan key={l.id} l={l} who={`${l.to.nick}에 빌려준 돈`} />)}
          {loans.sent.map((l) => <Loan key={l.id} l={l} who={`${l.to.nick}에 보낸 제안`} />)}
        </ul>
        {!loans.offers.length && !loans.owe.length && !loans.lent.length && !loans.sent.length && <Empty>외교에서 나라를 고르면 담보를 잡고 돈을 빌려줄 수 있어요.</Empty>}
      </Section>
    </>
  );
}
