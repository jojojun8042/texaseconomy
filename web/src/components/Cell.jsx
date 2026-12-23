// 지도에서 고른 칸 하나
import { useEffect, useState } from 'react';
import { useGame, useRules } from '../game.js';
import { builtText, cellTitle, dayText, percent, td, timeLeft } from '../util.js';
import { buildCost, BUILDINGS, dailyUpkeep } from '../../../shared/economy.js';
import { cellBonus, effectText, landmarkFactor, landmarksNear } from '../../../shared/landmarks.js';
import { MAX_BUILDINGS, SALE_MAX, SALE_MIN } from '../../../shared/market.js';
import { PORT_REACH } from '../../../shared/port.js';
import { josa } from '../../../shared/josa.js';
import { gridDisk } from '../../../shared/hex.js';
import { AskButton, Chart, Num, Rows, Section, Swatch } from './Ui.jsx';
import Icon from './Icon.jsx';
import SeaButton from './SeaButton.jsx';
import RelationTags from './RelationTags.jsx';

const FIELD = { farm: 'farms', factory: 'factories', house: 'houses', fort: 'forts', port: 'ports' };
const whatOf = (r) => ({ farm: `하루 ${td(r.farmIncome)}, 식량 +0.5`, factory: `하루 ${td(r.factoryIncome)}, 환경 -0.5`, house: '살 수 있는 인구 +250명, 인구 증가 +0.1%p', fort: '1.5배 센 공격에만 뚫려요', port: '바다 건너 땅을 살 수 있어요' });

function Landmarks({ cell }) {
  const { setReach, reach } = useGame();
  const near = [...landmarksNear(cell)].sort((a, b) => a[1] - b[1]);
  if (!near.length) return null;
  return (
    <Section title="가까운 랜드마크">
      <ul className="list">{near.map(([l, d]) => (
        <li key={l.id}>
          <p><b>{l.name}</b> <span className="muted">{d ? `${d}칸 떨어져서 효과 ${percent(landmarkFactor(d), 0)}` : '이 칸에 있어요. 효과 100%'}</span></p>
          <p className="small">{effectText(l)}</p>
          <button className="link" onClick={() => setReach(reach === l ? null : l)}>{reach === l ? '효과 범위 숨기기' : '효과 범위 보기'}</button>
        </li>
      ))}</ul>
    </Section>
  );
}

export function Mine({ info, row }) {
  const { me, act, land } = useGame();
  const rules = useRules();
  const what = whatOf(rules);
  const [price, setPrice] = useState(info.price);
  const { cell } = info;
  const isCapital = cell === me.nation.capital;
  const used = Object.values(FIELD).reduce((s, k) => s + row[k], 0);
  const mark = cellBonus(cell).mark;
  // 항구는 바닷가 칸에만, 랜드마크 칸에는 항구만 지을 수 있다
  const kinds = Object.entries(BUILDINGS).filter(([k]) => (k === 'port' ? land.coast(cell) : !mark));
  if (row.occupier) return <p className="banner crisis">점령당한 칸이에요. 전쟁이 끝날 때까지 이 칸의 수입과 인구가 멈춰요.</p>;
  return (
    <>
      <Section title="건물" side={kinds.length > 0 && <span className="muted small">{used} / {MAX_BUILDINGS}</span>}>
        {mark && <p className="muted">랜드마크 칸에는 {kinds.length ? '항구만 지을 수 있어요.' : '건물을 지을 수 없어요.'}</p>}
        {kinds.length > 0 && (
          <ul className="builds">{kinds.map(([k, b]) => (
            <li key={k}>
              <Icon name={k} /><span><b>{b.name}{row[FIELD[k]] > 0 && ` ${row[FIELD[k]]}개`}</b><small>{what[k]} <em>하루 유지비 {td(dailyUpkeep(k, rules))}</em></small></span>
              {row[FIELD[k]] > 0 && <AskButton className="btn mini-btn" ask={`${josa(b.name, '을', '를')} 허물면 ${td(buildCost(k, rules) * rules.demolishBack)}를 돌려받아요.`} onYes={() => act('demolish', { cell, kind: k }, { done: `${b.name} 하나를 허물었어요.` })}>허물기</AskButton>}
              <button className="btn mini-btn" data-tut={`build-${k}`} disabled={used >= MAX_BUILDINGS || me.nation.treasury < buildCost(k, rules) || ((k === 'fort' || k === 'port') && row[FIELD[k]] > 0)} onClick={() => act('build', { cell, kind: k }, { done: builtText(k, rules) })}>{`${td(buildCost(k, rules))}에 짓기`}</button>
            </li>
          ))}</ul>
        )}
        {row.ports > 0 && <SeaButton />}
        <p className="muted small">유지비는 매일 새벽 5시 정산 때 국고에서 나가요.</p>
      </Section>
      {isCapital ? <p className="muted">수도 칸은 팔거나 담보로 맡길 수 없어요.</p> : row.pledged ? <p className="banner warn">대출 담보로 잡힌 칸이라 갚을 때까지 팔 수 없어요.</p> : (
        <Section title="팔기">
          {row.sale ? <div className="inline"><p>{td(row.sale)}에 내놓았어요.</p><button className="btn" onClick={() => act('sell', { cell, price: 0 }, { done: '판매를 거둬들였어요.' })}>거둬들이기</button></div> : (
            <>
              <div className="inline"><Num label={`다른 나라에 팔 가격 (${Math.ceil(info.price * SALE_MIN)}~${Math.floor(info.price * SALE_MAX)} TD)`} value={price} onChange={setPrice} unit="TD" /><button className="btn" disabled={!price} onClick={() => act('sell', { cell, price }, { done: `${td(price)}에 내놓았어요. 지도에 가격이 보여요.` })}>내놓기</button></div>
              <AskButton ask={`땅값의 ${percent(rules.sellBack, 0)}인 ${td(info.price * rules.sellBack)}를 받고 빈 땅으로 돌려놓아요. 건물도 함께 없어져요.`} onYes={() => act('sellBack', { cell }, { done: `땅을 되팔아서 ${td(info.price * rules.sellBack)}를 받았어요.` })}>바로 되팔기</AskButton>
            </>
          )}
          <AskButton ask="500 TD를 내고 이 칸을 수도로 삼아요. 7일 동안은 다시 옮길 수 없어요." onYes={() => act('moveCapital', { cell }, { done: '수도를 옮겼어요.' })}>수도로 삼기</AskButton>
        </Section>
      )}
    </>
  );
}

// 내 땅과 붙어 있거나 항구에서 배로 갈 수 있는지. 갈 수 없으면 까닭을 알려 준다
function useReach(cell) {
  const { me, land, way } = useGame();
  const mine = new Set(me.cells.map((c) => c.cell));
  if (gridDisk(cell, 1).some((c) => c !== cell && mine.has(c))) return { ok: true };
  if (way(cell)) return { ok: true, sea: true };
  if (me.cells.some((c) => land.mass(c.cell) === land.mass(cell))) return { why: '내 땅과 붙은 칸만 살 수 있어요' };
  if (!me.cells.some((c) => c.ports) && !me.ports.borrowed.length) return { why: '항구가 있어야 건너갈 수 있어요' };
  return { why: land.coast(cell) ? `항구에서 ${PORT_REACH}칸 안만 갈 수 있어요` : '바닷가 칸부터 살 수 있어요' };
}

export function Buy({ info }) {
  const { me, act } = useGame();
  const { ok, sea, why } = useReach(info.cell);
  const poor = me.nation.treasury < info.price;
  return <button className="btn solid" data-tut="buy" disabled={!ok || poor} onClick={() => act('buyLand', { cell: info.cell }, { done: `${td(info.price)}에 땅을 샀어요.` })}>{!ok ? why : poor ? '국고가 모자라요' : `${sea ? '배로 건너가서 ' : ''}${td(info.price)}에 사기`}</button>;
}

export function Theirs({ info, row }) {
  const { me, world, act, openNation, now, api } = useGame();
  const reach = useReach(info.cell);
  const o = world.owners[row.owner];
  const trade = me.treaties.list.some((t) => t.kind === 'trade' && t.with.id === row.owner);
  const [tariff, setTariff] = useState(null);
  useEffect(() => { let live = true; api('nation', { id: row.owner }).then((n) => live && setTariff(n.tariff)).catch(() => {}); return () => { live = false; }; }, [row.owner]);
  if (!o) return null;
  const cost = row.sale && tariff !== null ? row.sale + (trade ? 0 : Math.round(row.sale * tariff) / 100) : null;
  return (
    <Section title="주인">
      <button className="nation-line" onClick={() => openNation(row.owner)}><Swatch hue={o.hue} /><b>{o.nick}<RelationTags id={row.owner} /></b>{o.clan && <span className="muted">{o.clan.name}</span>}<span className="muted">{o.resting ? '쉬는 나라' : o.protectedUntil > now ? `보호 ${timeLeft(o.protectedUntil, now)}` : '나라 보기'}</span></button>
      {row.ports > 0 && !row.occupier && <p className="muted small">항구가 있는 칸이에요. 나라 보기에서 항구를 빌려 달라고 부탁할 수 있어요.</p>}
      {row.occupier && <p className="banner crisis">{world.owners[row.occupier]?.nick || '다른 나라'}에 점령당한 칸이에요.</p>}
      {cost !== null && !row.occupier && (
        <>
          <Rows list={[['판매 가격', td(row.sale)], ['관세', trade ? '무역 협정이라 없어요' : `${tariff}%`], ['내야 할 돈', td(cost), 'strong']]} />
          <button className="btn solid" disabled={(!reach.ok && !trade) || me.nation.treasury < cost} onClick={() => act('buyFrom', { cell: info.cell, price: row.sale }, { done: '땅을 샀어요.' })}>{reach.ok || trade ? '사기' : reach.why}</button>
        </>
      )}
    </Section>
  );
}

export default function Cell({ cell }) {
  const { me, world, act, api } = useGame();
  const [info, setInfo] = useState(null);
  const { nation } = me;
  useEffect(() => {
    let live = true;
    api('cell', { cell }).then((r) => live && setInfo(r)).catch(() => {});
    return () => { live = false; };
  }, [cell, me]);
  const bonus = cellBonus(cell);
  if (!info || info.cell !== cell) return <p className="muted">칸 정보를 가져오는 중이에요.</p>;
  const { row } = info;
  const mine = row && row.owner === nation.id;
  const extra = [bonus.price > 0 && `땅값 +${percent(bonus.price, 0)}`, bonus.prod > 0 && `시설 생산 +${percent(bonus.prod, 0)}`, bonus.factory > 0 && `공장 생산 +${percent(bonus.factory, 0)}`].filter(Boolean);
  return (
    <>
      <Section>
        <Rows list={[['오늘 땅값', td(info.price), 'strong'], info.price !== info.basePrice && ['기본 땅값', td(info.basePrice)], ['주인', row ? (mine ? '우리나라' : world.owners[row.owner]?.nick || '다른 나라') : '빈 땅'], extra.length > 0 && ['랜드마크 덕분에', extra.join(', ')]]} />
        {info.history.length > 1 && <Chart points={info.history.map((h) => ({ x: dayText(h.day), y: h.price }))} label="지난 7일 땅값" />}
        {!nation.capital && !row && <AskButton className="btn solid" tut="capital" ask={`${cellTitle(cell, null, bonus.mark)} 칸을 수도로 정해요. 나중에 500 TD를 내고 옮길 수 있어요.`} onYes={() => act('capital', { cell }, { done: '수도를 정했어요. 나라가 시작됐어요.' })}>여기를 수도로 정하기</AskButton>}
        {nation.capital && !row && <Buy info={info} />}
      </Section>
      {mine && <Mine key={cell} info={info} row={row} />}
      {row && !mine && <Theirs info={info} row={row} />}
      <Landmarks cell={cell} />
    </>
  );
}
