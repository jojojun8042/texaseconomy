import { useGame } from '../game.js';

export default function SeaButton() {
  const { sea, setSea } = useGame();
  return <button className="btn" aria-pressed={!!sea} onClick={() => setSea(!sea)}>{sea ? '갈 수 있는 곳 숨기기' : '배로 갈 수 있는 곳 보기'}</button>;
}
