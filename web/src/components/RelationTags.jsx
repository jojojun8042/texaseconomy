// 나라 이름 옆에 붙는 관계 이름표
import { useGame } from '../game.js';
import { relationsOf } from '../relations.js';

export default function RelationTags({ id }) {
  const { me, now } = useGame();
  return relationsOf(me, id, now).map((r) => <span key={r.name} className={`tag${r.tone && ` ${r.tone}`}`}>{r.name}</span>);
}
