// economy.texaschess.kr/api/* 요청을 게임 서버(texaseconomy-api Worker)로 넘긴다
export async function onRequest({ request, env }) {
  return env.API.fetch(request);
}
