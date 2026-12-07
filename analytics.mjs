import { data } from './demo-data.mjs';

const DAY = 86400000;
const fields = ['real', 'spend', 'res', 'qual', 'clo', 'rev', 'revRec', 'realRec', 'clk', 'imp'];
export const roles = {
  leader: { label: 'Leader MKT' },
  bod: { label: 'BOD · báo cáo tổng hợp' },
  mb: { label: 'Media Buyer · Hùng', stream: 'Ads', owner: 'Hùng' },
  social: { label: 'Social · Mai', stream: 'Social', owner: 'Mai' },
  admin: { label: 'Admin' },
  acct: { label: 'Kế toán' },
  sale: { label: 'Sale / CSKH' }
};
const allowed=(scope,value)=>Array.isArray(scope)&&(scope.includes('*')||scope.includes(value));
export const authorizationCatalog=()=>({products:Object.entries(data.products).map(([id,p])=>({id,name:p.name})),
  accounts:data.accounts.map(a=>({id:a.name,name:a.name+' · '+a.owner,stream:a.stream})),
  channels:data.channels.map(c=>({id:c.id,name:c.name+' · '+c.owner,stream:c.stream}))});
export const iso = i => new Date(data.base + i * DAY).toISOString().slice(0, 10);
const dayIndex = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) throw new Error('Ngày phải theo dạng YYYY-MM-DD');
  const n = (Date.parse(s + 'T00:00:00Z') - data.base) / DAY;
  if (!Number.isInteger(n) || iso(n) !== s) throw new Error('Ngày không hợp lệ');
  return n;
};
export const metadata = () => ({
  products: Object.entries(data.products).map(([id, p]) => ({ id, name: p.name })), roles,
  minDate: iso(0), maxDate: iso(data.end), defaultStart: '2026-11-01', defaultEnd: '2026-11-30',
  reconciledThrough: iso(data.recEnd), source: 'Dữ liệu giả lập từ demo Dasella · GMT+7'
});
export function normalize(input = {}) {
  const role = input.role || 'leader';
  if (!Object.hasOwn(roles,role)) throw new Error('Vai trò không hợp lệ');
  const product = input.product || 'all';
  if (product !== 'all' && !Object.hasOwn(data.products,product)) throw new Error('Sản phẩm không hợp lệ');
  let stream = input.stream || 'all';
  if (!['all', 'Ads', 'Social'].includes(stream)) throw new Error('Luồng không hợp lệ');
  stream = roles[role].stream || stream;
  const start = input.start || '2026-11-01', end = input.end || '2026-11-30';
  const s = dayIndex(start), e = dayIndex(end);
  if (s < 0 || e > data.end || s > e) throw new Error(`Chọn khoảng từ ${iso(0)} đến ${iso(data.end)}, ngày bắt đầu không sau ngày kết thúc`);
  const platform=input.platform||'all';
  if(!['all','Meta','TikTok'].includes(platform)) throw new Error('Nền tảng không hợp lệ');
  return { role, product, stream, platform, start, end, s, e };
}
const divide = (a, b) => b > 0 ? a / b : null;
function aggregate(entries, s, e) {
  const out = Object.fromEntries(fields.map(k => [k, 0]));
  const resultsByType = {};
  for (const entry of entries) {
    let count = 0;
    for (let i = Math.max(0, s); i <= Math.min(e, data.end); i++) {
      for (const k of fields) out[k] += entry.daily[k][i];
      count += entry.daily.res[i];
    }
    const type = data.types[data.funnels.find(f => f.id === entry.funnel).type].result;
    if (count > 0) resultsByType[type] = (resultsByType[type] || 0) + count;
  }
  return { ...out, resultsByType, cpr: Object.keys(resultsByType).length === 1 ? divide(out.real, out.res) : null,
    cac: divide(out.real, out.clo), roas: divide(out.rev, out.real), roasRec: divide(out.revRec, out.realRec),
    closeRate: divide(out.clo, out.res),ctr:divide(out.clk,out.imp),cpc:divide(out.spend,out.clk),cpm:divide(out.spend*1000,out.imp) };
}
const statusAt = (f, e) => f.test == null || e < f.test ? 'Đang build' : f.end != null && e >= f.end ? f.status : 'Testing';
const change = (a, b) => a != null && b > 0 ? (a - b) / b : null;
export function buildReport(input = {},access=null) {
  const scope = normalize(access?{...input,role:access.role}:input), role = access?{...roles[scope.role],owner:null}:roles[scope.role];
  const productAllowed=id=>!access||allowed(access.products,id);
  const assetAllowed=e=>!access||(e.kind==='ad'?allowed(access.accounts,e.account):allowed(access.channels,e.channel));
  const assetScoped=access&&(!access.accounts.includes('*')||!access.channels.includes('*'));
  const entries = data.entries.filter(e => (scope.product === 'all' || e.prod === scope.product) &&
    (scope.stream === 'all' || e.stream === scope.stream) && (scope.platform==='all'||e.platform===scope.platform) && (!role.owner || e.owner === role.owner)&&productAllowed(e.prod)&&assetAllowed(e));
  const total = aggregate(entries, scope.s, scope.e);
  const prevEnd = scope.s - 1, prevStart = prevEnd - (scope.e - scope.s);
  const previous = prevStart >= 0 ? aggregate(entries, prevStart, prevEnd) : null;
  const products = Object.entries(data.products).filter(([id]) => (scope.product === 'all' || id === scope.product)&&productAllowed(id))
    .map(([id, p]) => ({ id, name: p.name, ...aggregate(entries.filter(e => e.prod === id), scope.s, scope.e) }));
  const streams = ['Ads', 'Social'].filter(s => scope.stream === 'all' || s === scope.stream)
    .map(name => ({ name, ...aggregate(entries.filter(e => e.stream === name), scope.s, scope.e) }));
  const funnels = data.funnels.filter(f => (scope.product === 'all' || f.prod === scope.product) &&
    (scope.stream === 'all' || f.stream === scope.stream) && (scope.platform==='all'||entries.some(e=>e.funnel===f.id)) && (!role.owner || entries.some(e => e.funnel === f.id))&&productAllowed(f.prod)&&(!assetScoped||entries.some(e=>e.funnel===f.id)))
    .map(f => {
      const es = entries.filter(e => e.funnel === f.id), a = aggregate(es, scope.s, scope.e);
      const recentStart = Math.max(0, scope.e - f.criteria.n + 1);
      const recent = aggregate(es, recentStart, scope.e);
      const prior = scope.e - 13 >= 0 ? aggregate(es, scope.e - 13, scope.e - 7) : null;
      const status = statusAt(f, scope.e);
      const testEnd = f.end != null && f.end <= scope.e ? f.end : scope.e;
      const days = f.test == null || f.test > scope.e ? 0 : testEnd - f.test + 1;
      const testSpend = f.test == null ? 0 : aggregate(es, f.test, testEnd).real;
      return { id: f.id, name: f.name, product: data.products[f.prod].name, stream: f.stream,
        type: data.types[f.type].name, resultType: data.types[f.type].result, owner: f.owner,
        status, days, testSpend, target: f.criteria.cpr, criteria: f.criteria, recent, prior,
        recentRange: { start: iso(recentStart), end: scope.end }, ...a };
    });
  const accounts = data.accounts.filter(a => entries.some(e => e.account === a.name)).map(a => {
    const start = Math.max(0, scope.e - 6);
    const burn = a.spend.slice(start, scope.e + 1).reduce((s, v) => s + v, 0) / (scope.e - start + 1);
    const available = a.pay === 'Trả sau' ? a.threshold - a.debt[scope.e] : a.balance[scope.e];
    return { name: a.name, owner: a.owner, available, burn, daysLeft: divide(available, burn), status: a.status };
  });
  const insights = [];
  for (const f of funnels) {
    const evidence = { funnel: f.name, recentRange: f.recentRange, results: f.recent.res, cpr: f.recent.cpr,
      target: f.target, closed: f.recent.clo, days: f.days, testSpend: f.testSpend };
    if (f.status === 'Proven' && f.recent.cpr > f.target) insights.push({ id: `decay-${f.id}`, severity: 'high',
      title: `${f.name}: CPR vượt mục tiêu`, owner: f.owner,
      detail: `CPR ${vnd(f.recent.cpr)} / mục tiêu ${vnd(f.target)} trong ${f.criteria.n} ngày đến ${scope.end}.`,
      action: 'Kiểm tra tracking và chất lượng khách; so creative, tệp và landing trước khi điều chỉnh ngân sách.', evidence });
    if (f.status === 'Testing' && (f.days > f.criteria.maxDays || f.testSpend >= f.criteria.maxBudget)) insights.push({
      id: `test-${f.id}`, severity: 'high', title: `${f.name}: vượt giới hạn test`, owner: f.owner,
      detail: `${f.days}/${f.criteria.maxDays} ngày test · chi ${vnd(f.testSpend)} / trần ${vnd(f.criteria.maxBudget)}.`,
      action: 'Leader xem kết quả và tỷ lệ chốt để quyết định dừng hoặc gia hạn test có lý do.', evidence });
    if (f.status === 'Testing' && f.recent.res >= f.criteria.x && f.recent.cpr != null && f.recent.cpr <= f.target) insights.push({
      id: `proven-${f.id}`, severity: 'opportunity', title: `${f.name}: đủ ngưỡng đề xuất Proven`, owner: 'Leader MKT',
      detail: `${Math.round(f.recent.res)} kết quả / ngưỡng ${f.criteria.x}; CPR ${vnd(f.recent.cpr)} ≤ ${vnd(f.target)}.`,
      action: 'Kiểm tra tỷ lệ chốt, dữ liệu chống trùng và chất lượng khách; Leader xác nhận trạng thái.', evidence });
  }
  for (const a of accounts) if (a.daysLeft != null && a.daysLeft < 3) insights.push({ id: `cash-${a.name}`,
    severity: 'high', title: `${a.name}: còn dưới 3 ngày chạy`, owner: a.owner,
    detail: `Còn ${Math.max(0, a.daysLeft).toFixed(1)} ngày ở tốc độ ${vnd(a.burn)}/ngày tại ${scope.end}.`,
    action: 'Đối chiếu số dư và lịch thanh toán, chuẩn bị nguồn tiền trước khi hết hạn mức.', evidence: a });
  const summary = { ...scope, roleLabel: access?.roleLabel||role.label, currency: 'VND', timezone: 'GMT+7',
    source: 'Dữ liệu giả lập từ demo gốc', reconciledThrough: iso(data.recEnd),
    comparison: previous ? { start: iso(prevStart), end: iso(prevEnd) } : null };
  const trend = [];
  for (let i = scope.s; i <= scope.e; i++) trend.push({ date: iso(i), ...aggregate(entries, i, i) });
  // BOD receives aggregate objects only.
  return { scope: summary, total, previous, changes: previous ? {
    real: change(total.real, previous.real), clo: change(total.clo, previous.clo),
    cac: change(total.cac, previous.cac), roas: change(total.roas, previous.roas),roasRec:change(total.roasRec,previous.roasRec)
  } : null, products, streams, trend,
    platformDetail: scope.platform==='all'?null:platformDetail(entries,scope,access),
    funnels: scope.role === 'bod' ? [] : funnels, accounts: scope.role === 'bod' ? [] : accounts,
    insights: scope.role === 'bod' ? [{ id: 'aggregate', severity: 'info', title: 'Báo cáo tổng hợp cho BOD',
      detail: `${products.filter(p => p.real > 0).length} sản phẩm phát sinh chi tiêu trong kỳ.`,
      action: 'So sánh CAC, khách chốt và doanh thu đã đối soát theo sản phẩm; dùng số tạm tính riêng.' }] : insights,
    notes: ['Mọi số liệu là dữ liệu mô phỏng, số đếm được làm tròn khi hiển thị.',
      'Doanh thu tạm tính chưa phải doanh thu đã đối soát. Không cộng CPR của nhiều loại kết quả.',
      'Cửa sổ đánh giá phễu dùng N ngày đến cuối kỳ, có thể bắt đầu trước khoảng báo cáo.',
      'Gợi ý chỉ để xem xét; POC không sửa ngân sách, nạp tiền hoặc đổi trạng thái phễu.'] };
}
export const vnd = n => n == null ? 'chưa có' : Math.round(n).toLocaleString('vi-VN') + ' ₫';

function platformDetail(entries,scope,access=null) {
  const paid=entries.filter(e=>e.kind==='ad'),role=access?{...roles[scope.role],owner:null}:roles[scope.role];
  const metrics=es=>aggregate(es,scope.s,scope.e);
  const campaigns=data.campaigns.filter(c=>paid.some(e=>e.campaign===c.id)).map(c=>{
    const f=data.funnels.find(f=>f.id===c.funnel),status=statusAt(f,scope.e);
    return {...c,funnelName:f.name,resultType:data.types[f.type].result,product:data.products[f.prod].name,
      stream:f.stream,status:status==='Dừng'||status==='Đang build'?'Tắt':'Bật',...metrics(paid.filter(e=>e.campaign===c.id))};
  });
  const adsets=data.adsets.filter(s=>paid.some(e=>e.adset===s.id)).map(s=>({...s,...metrics(paid.filter(e=>e.adset===s.id))}));
  const ads=data.ads.filter(a=>paid.some(e=>e.ad===a.id)).map(a=>({...a,...metrics(paid.filter(e=>e.ad===a.id))}));
  const channels=data.channels.filter(c=>c.platform===scope.platform&&(scope.product==='all'||c.prod===scope.product)&&
    (scope.stream==='all'||c.stream===scope.stream)&&(!role.owner||c.owner===role.owner)&&(!access||(allowed(access.products,c.prod)&&allowed(access.channels,c.id)))).map(c=>{
      const sum=k=>c.health[k][scope.e+1]-c.health[k][scope.s];
      return {id:c.id,name:c.name,stream:c.stream,product:data.products[c.prod].name,owner:c.owner,status:c.status,
        followers:c.fol+c.health.fol[scope.e+1],newFollowers:sum('fol'),views:sum('views'),engagement:sum('eng'),
        ...metrics(entries.filter(e=>e.channel===c.id&&e.prod===c.prod))};
    });
  const posts=data.posts.filter(p=>p.platform===scope.platform&&p.day>=scope.s&&p.day<=scope.e&&
    (scope.product==='all'||p.product===scope.product)&&(scope.stream==='all'||p.stream===scope.stream)&&(!role.owner||p.owner===role.owner)&&(!access||(allowed(access.products,p.product)&&allowed(access.channels,p.channel))))
    .map(p=>({...p,date:iso(p.day),channelName:data.channels.find(c=>c.id===p.channel)?.name||'—',product:data.products[p.product].name}));
  return {name:scope.platform==='Meta'?'Facebook / Meta':'TikTok',paidTotal:metrics(paid),
    campaigns:scope.role==='bod'?[]:campaigns,adsets:scope.role==='bod'?[]:adsets,ads:scope.role==='bod'?[]:ads,
    channels,posts:scope.role==='bod'?[]:posts,
    accountRows:scope.role==='bod'?[]:data.accounts.filter(a=>a.platform===scope.platform&&(scope.stream==='all'||a.stream===scope.stream)&&
      (!role.owner||a.owner===role.owner)&&(scope.product==='all'||paid.some(e=>e.account===a.name))&&(!access||allowed(access.accounts,a.name))).map(a=>({
        name:a.name,owner:a.owner,stream:a.stream,pay:a.pay,status:a.status,...metrics(paid.filter(e=>e.account===a.name))
      }))};
}
