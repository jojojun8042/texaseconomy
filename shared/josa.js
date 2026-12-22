// 앞말의 받침에 맞춰 조사를 붙인다. josa('예준', '이', '가') → '예준이'
export function josa(word, withFinal, without) {
  const last = String(word).slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 > 0 : /[013678lmnLMN]/.test(last);
  return word + (final ? withFinal : without);
}
// '으로'나 '로'를 붙인다. ㄹ 받침(일, 칠, 팔도) 뒤에는 '로'가 온다
export function toward(word) {
  const last = String(word).slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 === 8 || /[178lL]/.test(last) ? `${word}로` : josa(word, '으로', '로');
}
