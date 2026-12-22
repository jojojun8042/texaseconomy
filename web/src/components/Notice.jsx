// 업데이트 공지. 새 소식이 있으면 맨 위에 하나 더한다. 한 번 닫으면 그 소식은 다시 보이지 않는다
import { useEffect, useRef, useState } from 'react';
import { latestNotice, NOTICE_KEY } from '../notices.js';

export default function Notice() {
  const box = useRef(null);
  const [notice, setNotice] = useState(() => latestNotice(localStorage.getItem(NOTICE_KEY)));
  useEffect(() => { if (notice && !box.current.open) box.current.showModal(); }, [notice]);
  if (!notice) return null;
  const close = () => { localStorage.setItem(NOTICE_KEY, notice.id); setNotice(null); };
  return (
    <dialog ref={box} className="notice" onClose={close} aria-labelledby="notice-title">
      <h2 id="notice-title">{notice.title}</h2>
      <p className="muted small">{notice.date}</p>
      <ul className="plain">{notice.lines.map((x) => <li key={x}>{x}</li>)}</ul>
      <button className="btn solid" onClick={() => box.current.close()} autoFocus>확인했어요</button>
    </dialog>
  );
}
