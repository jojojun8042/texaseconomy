// 경제: 세금, 기준금리, 예산 9가지, 화폐 발행. 바꾸면 저장하기 전에 내일 결과를 미리 보여 준다
import { useEffect, useState } from 'react';
import { useGame } from '../game.js';
import { amount, percent, signed, td } from '../util.js';
import { BUDGETS, MAX_RATE, PRINT_SHARE, TAXES } from '../../../shared/economy.js';
import { INDEX_NAMES, INDICES } from '../../../shared/indices.js';
import { aheadOf } from '../indexView.js';
import { AskButton, Num, Rows, Section } from './Ui.jsx';

const TAX_HELP = { income: '20%를 넘으면 행복이 떨어져요', corp: '15%를 넘으면 경제가 떨어져요', vat: '10%를 넘으면 행복이 떨어지고 물가가 올라요', tariff: '다른 나라가 내 땅을 살 때 받아요' };
const TAX_INDEX = { income: 'happy', corp: 'econ', vat: 'happy' }; // 세금이 움직이는 지수. 관세는 없다
const BUDGET_HELP = { welfare: '행복', farm: '식량', health: '건강', safety: '치안', edu: '교육', env: '환경', industry: '경제', defense: '전투력 최대 +30%', tourism: '관광 수입 최대 +50%' };

function Slider({ name, help, value, max, onChange, step = 1, tut }) {
  return (
    <label className="slider">
      <span><b>{name}</b><output>{value}%</output></span>
      <input type="range" data-tut={tut} min="0" max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <small>{help}</small>
    </label>
  );
}

export default function Economy() {
  const { me, act, toast, api } = useGame();
  const { nation } = me;
  const [draft, setDraft] = useState(nation.policy);
  const [ahead, setAhead] = useState(null);
  const [print, setPrint] = useState(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(nation.policy);
  const complete = Object.values(draft.budgets).every((v) => v !== null);

  useEffect(() => {
    if (!changed || !complete) { setAhead(null); return undefined; }
    const wait = setTimeout(() => api('preview', { policy: draft }).then((r) => setAhead(r.forecast)).catch((e) => toast(e.message, true)), 350);
    return () => clearTimeout(wait);
  }, [draft, changed, complete]); // eslint-disable-line

  const f = ahead || nation.forecast;
  const taxHelp = (k) => { const i = TAX_INDEX[k]; return i ? `${TAX_HELP[k]}. 지금 ${INDEX_NAMES[i]} ${nation.indices[i]}점이에요.` : TAX_HELP[k]; };
  const set = (group, k, v) => setDraft({ ...draft, [group]: { ...draft[group], [k]: v } });
  const total = Object.values(draft.budgets).reduce((s, v) => s + (v || 0), 0);
  const maxPrint = Math.floor(nation.treasury * PRINT_SHARE * 100) / 100;
  const income = f.money.tax + f.money.facility + f.money.tourism - f.money.upkeep - f.money.army;
  return (
    <>
      <div className="ahead">
        <Rows list={[['내일 국고', <>{td(f.treasury)} <small className={f.treasury < nation.treasury ? 'bad' : 'good'}>{signed(f.treasury - nation.treasury)}</small></>, 'strong'], ['내일 물가', amount(f.cpi)]]} />
        <ul className="mini" aria-label="인구 지수의 지금 점수와 내일 점수">
          {INDICES.map((k) => {
            const { next, tone, danger } = aheadOf(nation.indices[k], f.indices[k]);
            return <li key={k} className={danger ? 'danger' : undefined}><span>{INDEX_NAMES[k]}{danger && <> <em>위험</em></>}</span><b className={tone}>{nation.indices[k]} → {next}</b></li>;
          })}
          <li className="mini-key">지금 → 내일</li>
        </ul>
        {changed && <div className="btns"><button className="btn" onClick={() => setDraft(nation.policy)}>되돌리기</button><button className="btn solid" data-tut="policy-save" disabled={!complete} onClick={() => act('policy', { policy: draft }, { done: '경제 설정을 저장했어요. 내일 새벽 5시 정산부터 쓰여요.' })}>저장하기</button></div>}
        {!changed && <p className="muted small">값을 바꾸면 내일 어떻게 되는지 여기서 먼저 볼 수 있어요.</p>}
      </div>
      <Section title="세금">
        {Object.entries(TAXES).map(([k, t]) => <Slider key={k} tut={`tax-${k}`} name={t.name} help={taxHelp(k)} max={t.max} value={draft.taxes[k]} onChange={(v) => set('taxes', k, v)} />)}
      </Section>
      <Section title="하루 예산" side={<span className="muted small">합계 {td(total)}, 예산 빼고 남는 돈 {td(income)}</span>}>
        <div className="budget">{Object.entries(BUDGETS).map(([k, name]) => <Num key={k} label={<>{name}<small>{BUDGET_HELP[k]}</small></>} value={draft.budgets[k]} onChange={(v) => set('budgets', k, v)} unit="TD" />)}</div>
        <p className="muted small">많이 쓸수록 1 TD의 효과가 줄어요. 인구가 늘면 같은 효과를 내는 데 돈이 더 들어요.</p>
      </Section>
      <Section title="기준금리와 물가">
        <Slider name="기준금리" step={0.5} max={MAX_RATE} value={draft.rate} onChange={(v) => setDraft({ ...draft, rate: v })} help="3%보다 낮추면 경제가 오르고 물가도 올라요. 높이면 둘 다 내려가요." />
        <Rows list={[['지금 물가', amount(nation.cpi)], ['GDP에 주는 영향', nation.cpi === 100 ? '없어요' : `실질 GDP가 명목 GDP의 ${percent(100 / nation.cpi)}예요`]]} />
      </Section>
      <Section title="화폐 발행">
        <p className="muted small">7일에 한 번, 국고의 5%까지 새로 찍을 수 있어요. 찍은 비율만큼 물가가 올라서 순위에는 도움이 안 돼요.</p>
        <Num label="찍을 돈" value={print} onChange={setPrint} max={maxPrint} step={0.01} unit="TD" />
        <AskButton disabled={!print || nation.printed} ask={print ? `${td(print)}를 찍으면 물가가 ${amount(Math.min(200, nation.cpi + (print / nation.treasury) * 100))}로 올라요.` : ''} onYes={() => act('print', { amount: print }, { done: `${td(print)}를 찍었어요.` }).then(() => setPrint(null))}>{nation.printed ? `${nation.printAgain}부터 다시 찍을 수 있어요` : '화폐 찍기'}</AskButton>
      </Section>
    </>
  );
}
