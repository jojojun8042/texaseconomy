import { useEffect, useState } from 'react';
import { useGame } from '../game.js';
import { clanHue } from '../hues.js';
import { api } from '../api.js';
import { dayText, td } from '../util.js';
import { Empty, Section, Swatch, Tabs } from './Ui.jsx';
import RelationTags from './RelationTags.jsx';

export default function Ranking() {
  const { me, world, openNation } = useGame();
  const hueOf = (x) => (clan ? clanHue(x.id) : world.owners[x.id]?.hue ?? x.hue); // 지도에 칠한 색과 같게
  const [clan, setClan] = useState(false);
  const [week, setWeek] = useState(true); // 늦게 시작한 사람도 겨룰 수 있게 주간 순위를 먼저 보여 준다
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const kind = clan ? (week ? 'clanWeek' : 'clanTotal') : (week ? 'week' : 'total');
  useEffect(() => { let live = true; setError(''); api('ranking', { kind }).then((x) => live && setR(x)).catch((e) => live && setError(e.message)); return () => { live = false; }; }, [kind]);
  const my = clan ? me.clan.mine?.id : me.nation.id;
  const top = r?.list[0]?.value || 1;
  return (
    <>
      <Tabs value={week ? 'w' : 't'} onChange={(v) => setWeek(v === 'w')} list={[['w', '이번 주'], ['t', '누적']]} />
      <Section title={clan ? '클랜 순위' : '나라 순위'} side={<button className="link" onClick={() => setClan(!clan)}>{clan ? '나라 순위 보기' : '클랜 순위 보기'}</button>}>
        <p className="muted small">{week ? `${r ? dayText(r.from === '0000-00-00' ? '0000-01-01' : r.from) : ''} 월요일 새벽 5시부터 매일 실질 GDP를 더한 값이에요.` : '처음부터 지금까지 매일 실질 GDP를 더한 값이에요.'}</p>
        {error && <p className="banner warn">{error}</p>}
        {r && r.kind === kind && (r.list.length ? (
          <ol className="ranks">{r.list.map((x, i) => (
            <li key={x.id} className={x.id === my ? 'me' : ''}>
              <button disabled={clan} onClick={() => openNation(x.id)}><i>{i + 1}</i><span><b><Swatch hue={hueOf(x)} />{x.nick}{!clan && <RelationTags id={x.id} />}</b><span className="rank-bar"><span style={{ width: `${Math.max(1, (x.value / top) * 100)}%`, background: `hsl(${hueOf(x)}, 62%, 46%)` }} /></span></span><b>{td(x.value)}</b></button>
            </li>
          ))}</ol>
        ) : <Empty>{week ? '아직 이번 주 기록이 없어요. 내일 새벽 5시 정산부터 쌓여요.' : '아직 기록이 없어요.'}</Empty>)}
      </Section>
    </>
  );
}
