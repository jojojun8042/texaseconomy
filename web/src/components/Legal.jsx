// 약관 문서는 public 폴더에 있다
const LINKS = [['/terms', '이용약관'], ['/privacy', '개인정보처리방침'], ['/licenses', '라이선스']];
export default function Legal() {
  return LINKS.map(([href, name]) => <a key={href} href={href} target="_blank" rel="noreferrer">{name}</a>);
}
