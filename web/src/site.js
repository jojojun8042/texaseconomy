// 로그인하지 않아도 받을 수 있는 것: 관리자가 올린 공지와 점검 안내
import { useEffect, useState } from 'react';

const NONE = { notices: [], pause: null };
export function useSite() {
  const [site, setSite] = useState(null); // 받기 전에는 null
  useEffect(() => {
    let live = true;
    const put = (r) => live && setSite(r);
    fetch('/api/notices').then((r) => (r.ok ? r.json() : NONE)).then((r) => put(Array.isArray(r?.notices) ? r : NONE)).catch(() => put(NONE)); // 못 받아도 약관 공지는 보여 준다
    return () => { live = false; };
  }, []);
  return site;
}
