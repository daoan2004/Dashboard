import fs from 'node:fs';
import vm from 'node:vm';

// Reuse the original demo's deterministic dataset without executing its UI.
const html = fs.readFileSync(new URL('./Dasella-Dashboard-MKT-demo (2).html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const boundary = script.indexOf("document.getElementById('scrim').onclick");
if (boundary < 0) throw new Error('Không tìm thấy ranh giới dữ liệu demo');
const sandbox = { localStorage: { getItem: () => null }, document: { addEventListener() {} } };
vm.createContext(sandbox);
vm.runInContext(script.slice(0, boundary), sandbox, { timeout: 5000 });
const data = JSON.parse(vm.runInContext(`JSON.stringify({
  products: PRODUCTS, types: TYPES, end: TI, base: BASE, recEnd: REC_END,
  funnels: FUNNELS.map(f=>({id:f.id,name:f.name,type:f.type,stream:f.stream,prod:f.prod,
    test:f.testI,end:f.endI,status:f.status,criteria:f.crit,owner:CAMPS.find(c=>c.funnel===f)?.owner||'Leader MKT'})),
  entries:ENTRIES.map(e=>({funnel:e.funnel.id,prod:e.prod,stream:e.stream,owner:e.owner,
    account:e.acc?.name||null, daily:Object.fromEntries(FIELDS.map(k=>[k,Array.from(e.a[k])]))})),
  accounts: ACCOUNTS.map(a=>({name:a.name,owner:a.owner,stream:a.stream,pay:a.pay,status:a.status,threshold:a.thr||0,
    spend:Array.from(ACCD[a.name].sp),balance:Array.from(ACCD[a.name].bal),debt:Array.from(ACCD[a.name].debt)}))
})`, sandbox));
const DAY = 86400000;
const fields = ['real', 'spend', 'res', 'qual', 'clo', 'rev', 'revRec', 'realRec', 'clk'];
export const roles = {
  leader: { label: 'Leader MKT' },
  bod: { label: 'BOD · báo cáo tổng hợp' },
  mb: { label: 'Media Buyer · Hùng', stream: 'Ads', owner: 'Hùng' },
  social: { label: 'Social · Mai', stream: 'Social', owner: 'Mai' }
};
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
  if (!roles[role]) throw new Error('Vai trò không hợp lệ');
  const product = input.product || 'all';
  if (product !== 'all' && !data.products[product]) throw new Error('Sản phẩm không hợp lệ');
  let stream = input.stream || 'all';
  if (!['all', 'Ads', 'Social'].includes(stream)) throw new Error('Luồng không hợp lệ');
  stream = roles[role].stream || stream;
  const start = input.start || '2026-11-01', end = input.end || '2026-11-30';
  const s = dayIndex(start), e = dayIndex(end);
  if (s < 0 || e > data.end || s > e) throw new Error(`Chọn khoảng từ ${iso(0)} đến ${iso(data.end)}, ngày bắt đầu không sau ngày kết thúc`);
  return { role, product, stream, start, end, s, e };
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
    closeRate: divide(out.clo, out.res) };
}
const statusAt = (f, e) => f.test == null || e < f.test ? 'Đang build' : f.end != null && e >= f.end ? f.status : 'Testing';
const change = (a, b) => a != null && b > 0 ? (a - b) / b : null;
export function buildReport(input = {}) {
  const scope = normalize(input), role = roles[scope.role];
  const entries = data.entries.filter(e => (scope.product === 'all' || e.prod === scope.product) &&
    (scope.stream === 'all' || e.stream === scope.stream) && (!role.owner || e.owner === role.owner));
  const total = aggregate(entries, scope.s, scope.e);
  const prevEnd = scope.s - 1, prevStart = prevEnd - (scope.e - scope.s);
  const previous = prevStart >= 0 ? aggregate(entries, prevStart, prevEnd) : null;
  const products = Object.entries(data.products).filter(([id]) => scope.product === 'all' || id === scope.product)
    .map(([id, p]) => ({ id, name: p.name, ...aggregate(entries.filter(e => e.prod === id), scope.s, scope.e) }));
  const streams = ['Ads', 'Social'].filter(s => scope.stream === 'all' || s === scope.stream)
    .map(name => ({ name, ...aggregate(entries.filter(e => e.stream === name), scope.s, scope.e) }));
  const funnels = data.funnels.filter(f => (scope.product === 'all' || f.prod === scope.product) &&
    (scope.stream === 'all' || f.stream === scope.stream) && (!role.owner || entries.some(e => e.funnel === f.id)))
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
  const summary = { ...scope, roleLabel: role.label, currency: 'VND', timezone: 'GMT+7',
    source: 'Dữ liệu giả lập từ demo gốc', reconciledThrough: iso(data.recEnd),
    comparison: previous ? { start: iso(prevStart), end: iso(prevEnd) } : null };
  const trend = [];
  for (let i = scope.s; i <= scope.e; i++) trend.push({ date: iso(i), ...aggregate(entries, i, i) });
  // BOD receives aggregate objects only.
  return { scope: summary, total, previous, changes: previous ? {
    real: change(total.real, previous.real), clo: change(total.clo, previous.clo),
    cac: change(total.cac, previous.cac), roas: change(total.roas, previous.roas)
  } : null, products, streams, trend,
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
