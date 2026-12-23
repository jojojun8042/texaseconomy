// 공지. 새 약관 공지와 관리자가 올린 공지를 차례로 띄운다. 한 번 닫은 공지는 다시 보이지 않는다
import { useEffect, useRef, useState } from 'react';
import { openAtTop, rememberSeen, unreadNotices } from '../notices.js';

function Box({ notice, onClose }) {
  const box = useRef(null);
  useEffect(() => { openAtTop(box.current); }, []);
  return (
    <dialog ref={box} className="notice" onClose={onClose} aria-labelledby="notice-title">
      <h2 id="notice-title">{notice.title}</h2>
      <p className="muted small">{notice.date}</p>
      <ul className="plain">{notice.lines.map((x, i) => <li key={i}>{x}</li>)}</ul>
      <button className="btn solid" onClick={() => box.current.close()} autoFocus>확인했어요</button>
    </dialog>
  );
}

// posted: 서버에서 받은 공지들. 아직 못 받았으면 null이고, 받을 때까지 기다린다
export default function Notice({ posted, children = null }) {
  const [closed, setClosed] = useState(0); // 닫을 때마다 남은 공지를 다시 찾는다
  const next = posted && unreadNotices(localStorage, posted)[0];
  if (!next) return posted ? children : null; // 공지를 다 닫으면 그다음에 물어볼 것
  return <Box key={`${next.id}-${closed}`} notice={next} onClose={() => { rememberSeen(localStorage, next, posted); setClosed(closed + 1); }} />;
}
