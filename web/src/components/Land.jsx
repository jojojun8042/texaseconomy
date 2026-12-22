// 내 땅과 랜드마크 50개
import { useState } from 'react';
import { useGame } from '../game.js';
import { cellTitle, percent } from '../util.js';
import { BUILDINGS } from '../../../shared/economy.js';
import { cellBonus, effectText, LANDMARKS, nationEffects } from '../../../shared/landmarks.js';
import { Empty, Section, Tabs } from './Ui.jsx';

const parts = (c) => [['farms', 'farm'], ['factories', 'factory'], ['houses', 'house'], ['forts', 'fort'], ['ports', 'port']].filter(([k]) => c[k]).map(([k, b]) => `${BUILDINGS[b].name} ${c[k]}`);

function Mine() {
  const { me, show } = useGame();
  const eff = nationEffects(me.cells.filter((c) => !c.occupier).map((c) => c.cell));
  return (
    <>
      <Section title={`내 땅 ${me.cells.length}칸`}>
        <ul className="list tap">{me.cells.map((c) => (
          <li key={c.cell}><button onClick={() => show(c.cell)}><b>{cellTitle(c.cell, me.nation.capital, cellBonus(c.cell).mark)}</b><span className="muted small">{[...parts(c), c.sale && `판매 중 ${c.sale} TD`, c.pledged && '담보', c.occupier && '점령당함'].filter(Boolean).join(', ') || '건물 없음'}</span></button></li>
        ))}</ul>
      </Section>
      <Section title="받고 있는 랜드마크 효과">
        {eff.marks.length ? <ul className="list tap">{eff.marks.sort((a, b) => a.distance - b.distance).map(({ id, distance, factor }) => { const l = LANDMARKS[id - 1]; return <li key={id}><button onClick={() => show(l.cell)}><b>{l.name}</b><span className="muted small">{distance ? `${distance}칸 거리, ` : ''}효과 {percent(factor, 0)}. {effectText(l)}</span></button></li>; })}</ul>
          : <Empty>랜드마크에서 6칸 안에 땅이 있으면 효과를 받아요. 가까울수록 효과가 커요.</Empty>}
      </Section>
    </>
  );
}

function All() {
  const { show, world } = useGame();
  const owner = new Map(world.cells.map((c) => [c[0], c[1]]));
  const regions = [...new Set(LANDMARKS.map((l) => l.region))];
  return regions.map((r) => (
    <Section key={r} title={r}>
      <ul className="list tap">{LANDMARKS.filter((l) => l.region === r).map((l) => <li key={l.id}><button onClick={() => show(l.cell, l)}><b>{l.name}{owner.has(l.cell) && <span className="tag">{world.owners[owner.get(l.cell)]?.nick}</span>}</b><span className="muted small">{effectText(l)}</span></button></li>)}</ul>
    </Section>
  ));
}

export default function Land() {
  const [tab, setTab] = useState('mine');
  return <><Tabs value={tab} onChange={setTab} list={[['mine', '내 땅'], ['marks', '랜드마크 50개']]} />{tab === 'mine' ? <Mine /> : <All />}</>;
}
