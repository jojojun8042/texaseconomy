// Cloudflare Pages에 사이트 주소를 등록한다. 이미 등록돼 있는데 아직 안 열렸으면 다시 확인해 달라고 한다: node scripts/add-domain.mjs economy.texaschess.kr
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
const show = (d) => console.log(`${d.name}: ${d.status}`, [d.verification_data?.error_message, d.validation_data?.error_message].filter(Boolean).join(' / '));
show(found);
if (found.status !== 'active') {
  const again = await api(`${domains}/${name}`, { method: 'PATCH' });
  if (!again.success) throw new Error(JSON.stringify(again.errors));
  show(again.result);
}
