// 앞말의 받침에 맞춰 조사를 붙인다. josa('예준', '이', '가') → '예준이'
export function josa(word, withFinal, without) {
  const last = String(word).slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 > 0 : /[013678lmnLMN]/.test(last);
  return word + (final ? withFinal : without);
}
