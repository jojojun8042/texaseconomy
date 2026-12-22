// Cloudflare Pages에 사이트 주소를 등록한다. 이미 등록돼 있으면 지금 상태만 보여 준다: node scripts/add-domain.mjs economy.texaschess.kr
const [name] = process.argv.slice(2);
const api = async (path, init = {}) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'content-type': 'application/json' } });
  return res.json();
};

let account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!account) {
  const { result } = await api('/accounts');
  if (result?.length !== 1) throw new Error('토큰으로 볼 수 있는 계정이 하나가 아니에요. CLOUDFLARE_ACCOUNT_ID를 넣어 주세요.');
  account = result[0].id;
}
const domains = `/accounts/${account}/pages/projects/texaseconomy/domains`;
let found = (await api(`${domains}/${name}`)).result;
if (!found) {
  const made = await api(domains, { method: 'POST', body: JSON.stringify({ name }) });
  if (!made.success) throw new Error(JSON.stringify(made.errors));
  found = made.result;
}
console.log(`${found.name}: ${found.status}`);
