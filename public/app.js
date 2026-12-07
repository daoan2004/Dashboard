import { requestData as api } from './data-client.js';
import { enhanceSelect } from './select-menu.js';
import { PlatformWorkspace } from './platform-workspace.js';
import {UserManagement} from './user-management.js';
import {demoMode,getSession,logout,approveExport} from './auth-client.js';
import {FacebookWorkspace} from './facebook-workspace.js';

const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const number = n => Math.round(n || 0).toLocaleString('vi-VN');
const cash = n => n == null ? '—' : number(n) + ' ₫';
const compact = n => Math.abs(n) >= 1e9 ? (n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ' :
  Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr' : cash(n);
const ratio = n => n == null ? '—' : n.toFixed(2) + 'x';
const dateLabel = s => s.split('-').reverse().join('/');
let report, meta, view = 'overview', reportRequest = 0,permissions;
const platformWorkspace=new PlatformWorkspace($('view-platform'));
const userManagement=new UserManagement($('view-users'));
const facebookWorkspace=new FacebookWorkspace($('view-facebook-live'));
let facebookSource=demoMode()?'demo':'live';
const liveFacebook=()=>view==='facebook'&&facebookSource==='live';
const currentPlatform=()=>view==='facebook'?'Meta':view==='tiktok'?'TikTok':'all';
const filters = () => ({...Object.fromEntries(['start', 'end', 'product', 'stream', 'role'].map(k => [k, $(k).value])),platform:currentPlatform(),view});
function applyPermissions(){
  permissions=meta.permissions||meta.rolePolicy?.[$('role').value]||permissions;
  document.querySelectorAll('[data-view]').forEach(button=>button.hidden=!permissions.views.includes(button.dataset.view)||(demoMode()&&button.dataset.view==='users'));
  $('connections-link').hidden=!permissions.manageConnections;
  $('export').hidden=!permissions.canExport||['users','access'].includes(view)||liveFacebook();
  $('account-rows').closest('article').hidden=['summary','none'].includes(permissions.financeMode);
  $('finance-kpis').hidden=['balances','none'].includes(permissions.financeMode);
  $('revenue-rows').closest('article').hidden=['balances','none'].includes(permissions.financeMode);
  if(!permissions.views.includes(view))setView(permissions.views[0]);
}
function showError(message) { $('error').textContent = message; $('error').hidden = !message; }
function setView(next) {
  const wasLiveFacebook=liveFacebook();
  if(permissions&&!permissions.views.includes(next))next=permissions.views[0];
  view = next;
  const titles = { overview: ['Bức tranh vận hành.', 'Nắm hiệu suất. Nhìn ra tín hiệu. Chọn bước tiếp theo.'],
    actions: ['Tín hiệu thành hành động.', 'Ưu tiên rõ ràng, kèm số liệu và người phụ trách.'],
    funnels: ['Mỗi phễu, một góc nhìn.', 'Đánh giá chi phí, chất lượng chuyển đổi và vòng đời thử nghiệm.'],
    finance: ['Tài chính vận hành.', 'Theo dõi doanh thu, số dư và tốc độ tiêu.'],
    facebook:['Facebook, nhìn sâu hiệu suất.','Theo dõi chiến dịch, kênh và nội dung trong một không gian.'],
    tiktok:['TikTok, theo sát từng chuyển đổi.','Từ chiến dịch và video đến kết quả kinh doanh.'],
    users:['Người dùng & phân quyền.','Tạo tài khoản, giao phạm vi và quản lý truy cập workspace.'],
    access:['Không gian làm việc của bạn.','Tính năng được hiển thị theo vai trò đã được cấp.'] };
  for (const key of ['overview','actions','funnels','finance','users','access']) $('view-' + key).hidden = key !== next;
  $('view-platform').hidden=!['facebook','tiktok'].includes(next);
  $('view-facebook-source').hidden=next!=='facebook';
  $('view-facebook-live').hidden=!liveFacebook();
  facebookWorkspace.setVisible(liveFacebook());
  $('facebook-source-live').disabled=demoMode();
  $('facebook-source-live').setAttribute('aria-pressed',String(facebookSource==='live'));
  $('facebook-source-demo').setAttribute('aria-pressed',String(facebookSource==='demo'));
  $('facebook-source-note').textContent=demoMode()?'GitHub Pages dùng dữ liệu mẫu. Dữ liệu thật chạy trên Node backend.':facebookSource==='live'?'Dữ liệu Facebook thật theo phạm vi được cấp. Tổng quan/TikTok vẫn là dữ liệu mẫu.':'Dữ liệu mô phỏng, không dùng để đối chiếu Ads Manager.';
  document.querySelector('footer span:last-child').textContent=liveFacebook()?'Facebook · dữ liệu đồng bộ từ Meta và số nội bộ được nhập':'Dữ liệu mẫu đến 01/12/2026 · Đối soát đến 31/10/2026';
  document.querySelectorAll('nav [data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === next));
  $('page-title').textContent = titles[next][0]; $('page-desc').textContent = titles[next][1];
  if(location.hash!=='#'+next)history.replaceState(null,'','#'+next);
  $('filters').hidden=['users','access'].includes(next)||liveFacebook();
  document.querySelector('.context-line').hidden=['users','access'].includes(next)||liveFacebook();
  $('export').hidden=!permissions?.canExport||['users','access'].includes(next)||liveFacebook();
  if(liveFacebook()){$('view-platform').hidden=true;reportRequest++;facebookWorkspace.load();return;}
  if(next==='users'){userManagement.load();return;}
  if(next==='access')return;
  if(wasLiveFacebook||(report&&report.scope.platform!==currentPlatform())) {
    $('view-platform').innerHTML='<div class="empty">Đang tải dữ liệu nền tảng…</div>';
    loadReport();
  }
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$('facebook-source-demo').onclick=()=>{facebookSource='demo';setView('facebook');loadReport();};
$('facebook-source-live').onclick=()=>{if(!demoMode()){facebookSource='live';setView('facebook');}};
function delta(key, lower = false) {
  const v = report.changes?.[key];
  if (v == null) return '<span>Chưa đủ dữ liệu kỳ so sánh</span>';
  const good = Math.abs(v) < .0001 || (lower ? v < 0 : v > 0);
  return `<span class="delta ${good ? '' : 'bad'}">${v >= 0 ? '↗' : '↘'} ${Math.abs(v * 100).toFixed(1)}%</span>so với kỳ trước`;
}
function drawChart() {
  const points = report.trend, w = 740, h = 225, left = 40, right = 40, top = 12, bottom = 28;
  const maxSpend = Math.max(1, ...points.map(p => p.real)), maxClosed = Math.max(1, ...points.map(p => p.clo));
  const x = i => left + i / Math.max(1, points.length - 1) * (w - left - right);
  const y = (v, max) => h - bottom - v / max * (h - top - bottom);
  const path = (key, max) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(p[key], max).toFixed(2)}`).join(' ');
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const yy = y(maxSpend * i / 4, maxSpend);
    grid += `<line x1="${left}" y1="${yy}" x2="${w-right}" y2="${yy}" stroke="#efe9ec" stroke-dasharray="3 5"/><text x="${left-9}" y="${yy+3}" text-anchor="end" fill="#b0a1aa" font-size="9">${(maxSpend*i/4/1e6).toFixed(1)}</text><text x="${w-right+9}" y="${yy+3}" fill="#b0a1aa" font-size="9">${Math.round(maxClosed*i/4)}</text>`;
  }
  const tickIndexes = [...new Set(Array.from({ length: Math.min(6, points.length) }, (_, i) => Math.round(i * (points.length-1) / Math.max(1,Math.min(6,points.length)-1))))];
  const labels = tickIndexes.map(i => `<text x="${x(i)}" y="${h-5}" text-anchor="middle" fill="#ab9ca6" font-size="9">${points[i].date.slice(8)} / ${points[i].date.slice(5,7)}</text>`).join('');
  const dots = points.map((p,i) => `<circle cx="${x(i)}" cy="${y(p.real,maxSpend)}" r="3" fill="#762333"><title>${dateLabel(p.date)} · chi ${cash(p.real)} · ${number(p.clo)} khách chốt</title></circle>`).join('');
  $('chart').innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Biểu đồ thực chi và khách chốt theo ngày"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#762333" stop-opacity=".12"/><stop offset="1" stop-color="#762333" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${path('real',maxSpend)} L${x(points.length-1)},${h-bottom} L${left},${h-bottom} Z" fill="url(#area)"/><path d="${path('real',maxSpend)}" fill="none" stroke="#762333" stroke-width="2.3" stroke-linejoin="round"/><path d="${path('clo',maxClosed)}" fill="none" stroke="#c9a286" stroke-width="2" stroke-linejoin="round"/>${points.length < 2 ? dots : ''}${points.map((p,i)=>`<rect x="${x(i)-3}" y="${top}" width="6" height="${h-top-bottom}" fill="transparent"><title>${dateLabel(p.date)} · chi ${cash(p.real)} · ${number(p.clo)} khách chốt</title></rect>`).join('')}${labels}</svg>`;
}
function evidenceText(insight) {
  const e = insight.evidence;
  if (!e) return 'Báo cáo tổng hợp trong kỳ đang chọn.';
  if (e.recentRange) return `Cửa sổ đánh giá: ${dateLabel(e.recentRange.start)} → ${dateLabel(e.recentRange.end)}\nKết quả: ${number(e.results)}\nCPR: ${cash(e.cpr)} · mục tiêu: ${cash(e.target)}\nKhách chốt: ${number(e.closed)}\nThời gian test: ${e.days} ngày · tổng chi test: ${cash(e.testSpend)}`;
  return `Thời điểm: ${dateLabel(report.scope.end)}\nSố dư / hạn mức còn: ${cash(e.available)}\nTốc độ tiêu TB 7 ngày: ${cash(e.burn)}/ngày\nSố ngày còn chạy: ${e.daysLeft == null ? '—' : Math.max(0,e.daysLeft).toFixed(1)}`;
}
function insightCard(item, index, prefix) {
  const status = { high: '● Cần xem xét', opportunity: '✧ Cơ hội', info: '◉ Thông tin' }[item.severity];
  return `<article class="insight"><div class="insight-label"><span class="${item.severity}">${status}</span><span>${String(index+1).padStart(2,'0')}</span></div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.detail)}</p><p class="insight-action">${escapeHTML(item.action)}</p><div class="owner"><span>◉ ${escapeHTML(item.owner || 'Ban điều hành')}</span><button class="text-btn" data-evidence="${prefix}-${index}" aria-expanded="false">Bằng chứng ↗</button></div><div class="evidence" id="${prefix}-${index}" hidden>${escapeHTML(evidenceText(item))}</div></article>`;
}
function render() {
  const r = report, s = r.scope;
  $('period-label').textContent = `${dateLabel(s.start)} — ${dateLabel(s.end)} · ${s.roleLabel}${s.platform!=='all'?' · '+(s.platform==='Meta'?'Facebook / Meta':s.platform):''}${s.comparison ? ' · So với ' + dateLabel(s.comparison.start) + ' — ' + dateLabel(s.comparison.end) : ''}`;
  $('profile-label').replaceChildren(document.createTextNode(s.roleLabel), Object.assign(document.createElement('small'), { textContent: demoMode()?'Chế độ trải nghiệm':'Phiên đăng nhập' }));
  $('signal-count').textContent = r.insights.length;
  const best = [...r.products].filter(p => p.real > 0).sort((a,b) => b.roas-a.roas)[0];
  $('briefing-copy').textContent = best ? `${best.name} dẫn đầu ROAS tạm tính (${ratio(best.roas)}). ${r.insights.filter(i=>i.severity==='high').length} tín hiệu cần xem xét; đối chiếu chất lượng khách trước khi thay đổi ngân sách.` : 'Chưa có chi tiêu trong phạm vi này. Hãy thử mở rộng khoảng thời gian hoặc chọn sản phẩm khác.';
  const cards = [ ['Thực chi',compact(r.total.real),'real',false,'↗'], ['Khách chốt',number(r.total.clo),'clo',false,'◎'], ['Chi phí / khách chốt',compact(r.total.cac),'cac',true,'◈'], r.scope.role==='bod'?['ROAS đã đối soát',ratio(r.total.roasRec),'roasRec',false,'⌁']:['ROAS tạm tính',ratio(r.total.roas),'roas',false,'⌁'] ];
  $('kpis').innerHTML = cards.map(([label,value,key,lower,symbol]) => `<article class="kpi"><div class="kpi-top">${label}<span class="kpi-symbol">${symbol}</span></div><div class="kpi-value">${value}</div><div class="kpi-bottom">${delta(key,lower)}</div></article>`).join('');
  drawChart();
  const ranked = [...r.products].sort((a,b)=>(b.roas||0)-(a.roas||0));
  const maxROAS = Math.max(1,...ranked.map(p=>p.roas||0));
  $('products').innerHTML = ranked.map((p,i)=>`<div class="product-row"><div class="product-top"><span class="product-index">0${i+1}</span><div class="product-name">${escapeHTML(p.name)}<small>${number(p.clo)} khách chốt · chi ${compact(p.real)}</small></div><span class="product-score">${p.roas?.toFixed(2)||'—'}<small>x</small></span></div><div class="product-bar"><span style="width:${Math.max(0,(p.roas||0)/maxROAS*100)}%"></span></div></div>`).join('');
  const empty = '<div class="empty">Không có tín hiệu vượt ngưỡng trong phạm vi đang chọn.</div>';
  $('top-insights').innerHTML = r.insights.slice(0,3).map((a,i)=>insightCard(a,i,'top')).join('') || empty;
  $('all-insights').innerHTML = r.insights.map((a,i)=>insightCard(a,i,'all')).join('') || empty;
  document.querySelectorAll('[data-evidence]').forEach(button=>button.onclick=()=>{
    const target = $(button.dataset.evidence); target.hidden=!target.hidden; button.setAttribute('aria-expanded',String(!target.hidden));
  });
  $('funnel-rows').innerHTML = r.funnels.map(f=>`<tr><td>${escapeHTML(f.name)}<small>${escapeHTML(f.stream)} · ${escapeHTML(f.resultType)}</small></td><td><span class="status ${f.status==='Proven'?'proven':f.status==='Dừng'?'stopped':''}">${f.status}</span></td><td>${compact(f.real)}</td><td>${number(f.res)}</td><td>${cash(f.cpr)}<small>Mục tiêu ${cash(f.target)}</small></td><td>${number(f.clo)}</td><td>${ratio(f.roas)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Không có chi tiết phễu trong phạm vi hoặc vai trò này.</td></tr>';
  renderFinance();
  if(currentPlatform()!=='all')platformWorkspace.render(r);
}
function renderFinance() {
  const r=report,t=r.total;
  const reconciled=r.scope.start<=r.scope.reconciledThrough;
  const columns=[['DT tạm tính',compact(t.rev)],['DT đã đối soát',reconciled?compact(t.revRec):'Chưa có báo cáo'],['Lãi sau MKT · tạm tính',compact(t.rev-t.real)],['ROAS đã đối soát',ratio(t.roasRec)]];
  $('finance-kpis').innerHTML=columns.map(([label,value])=>`<article class="kpi"><div class="kpi-top">${label}</div><div class="kpi-value">${value}</div><div class="kpi-bottom">Đối soát đến ${dateLabel(r.scope.reconciledThrough)}</div></article>`).join('');
  $('account-rows').innerHTML=r.accounts.map(a=>`<tr><td>${escapeHTML(a.name)}</td><td>${escapeHTML(a.owner)}</td><td>${escapeHTML(a.status)}</td><td>${cash(a.available)}</td><td>${cash(a.burn)}</td><td>${a.daysLeft==null?'—':Math.max(0,a.daysLeft).toFixed(1)+' ngày'}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Không có tài khoản thuộc phạm vi hoặc vai trò này.</td></tr>';
  $('revenue-rows').innerHTML=r.products.map(p=>`<tr><td>${escapeHTML(p.name)}</td><td>${cash(p.real)}</td><td>${cash(p.rev)}</td><td>${reconciled?cash(p.revRec):'Chưa có báo cáo'}</td><td>${ratio(p.roas)}</td><td>${ratio(p.roasRec)}</td></tr>`).join('');
  $('stream-rows').innerHTML=r.streams.map(s=>`<tr><td>${escapeHTML(s.name)}</td><td>${cash(s.real)}</td><td>${Object.entries(s.resultsByType).map(([type,value])=>number(value)+' '+escapeHTML(type)).join('<br>')||'—'}</td><td>${number(s.clo)}</td><td>${cash(s.cac)}</td><td>${cash(s.rev)}</td><td>${ratio(s.roas)}</td></tr>`).join('');
}
function lockStream() {
  const role=meta.roles[$('role').value]; $('stream').disabled=!!role.stream;
  if (role.stream) $('stream').value=role.stream;
}
async function loadReport() {
  if(['users','access'].includes(view))return;
  if(liveFacebook()){await facebookWorkspace.load();return;}
  const version=++reportRequest;
  showError('');
  const submit=$('filters').querySelector('button[type="submit"]'); submit.disabled=true;
  $('export').disabled=true;
  try {
    const next=await api('/api/report?'+new URLSearchParams(filters()));
    if(version!==reportRequest)return;
    report=next;applyPermissions();render();
  } catch(error) { if(version===reportRequest)showError(error.message); }
  finally { if(version===reportRequest){submit.disabled=false;$('export').disabled=false;} }
}
$('filters').onsubmit=e=>{e.preventDefault();loadReport();};
$('role').onchange=()=>{if(!demoMode())return;applyPermissions();lockStream();loadReport();};
$('signout').onclick=async()=>{try{await logout();}catch(error){showError(error.message);}};
$('export').onclick=async()=>{
  if(!report)return;
  if(!permissions.canExport)return;
  try{await approveExport(view,'txt');}catch(error){showError(error.message);return;}
  const s=report.scope,t=report.total;
  const text=`DASELLA · BÁO CÁO VẬN HÀNH\nDữ liệu mô phỏng từ demo gốc · GMT+7 · VND\n${s.start} → ${s.end} · ${s.roleLabel} · Sản phẩm ${s.product} · Luồng ${s.stream}\n\nThực chi: ${cash(t.real)}\nKhách chốt: ${number(t.clo)}\nCAC: ${cash(t.cac)}\nDT tạm tính: ${cash(t.rev)}\nROAS tạm tính: ${ratio(t.roas)}\nDT đã đối soát: ${cash(t.revRec)}\nROAS đã đối soát: ${ratio(t.roasRec)}\nĐối soát đến: ${s.reconciledThrough}\n\nĐỀ XUẤT CHƯA THỰC THI\n${report.insights.map((i,n)=>`${n+1}. ${i.title}\n${i.detail}\n${i.action}\n${evidenceText(i)}`).join('\n\n')}\n\n${report.notes.join('\n')}`;
  const content=text.replace('GMT+7 · VND','GMT+7 · VND\nNền tảng: '+(s.platform==='all'?'Tất cả':s.platform==='Meta'?'Facebook / Meta':'TikTok'));
  const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`Dasella-${s.platform}-${s.start}-${s.end}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
try {
  meta=await api('/api/meta');
  for(const [id,r] of Object.entries(meta.roles))$('role').add(new Option(r.label,id));
  for(const p of meta.products)$('product').add(new Option(p.name,p.id));
  $('role').disabled=!demoMode();
  if(!demoMode()){
    await getSession();$('session-name').textContent=meta.auth.user.name;$('signout').hidden=false;$('password-link').hidden=false;
    $('role').setAttribute('aria-label','Vai trò tài khoản');
    const demoLink=document.querySelector('.sidebar-bottom>a');if(demoLink)demoLink.hidden=!meta.permissions.manageUsers;
  }else{$('session-name').textContent='Demo công khai · chọn vai trò để xem thử';}
  applyPermissions();
  for(const id of ['start','end']){$(id).min=meta.minDate;$(id).max=meta.maxDate;}
  $('start').value=meta.defaultStart;$('end').value=meta.defaultEnd;
  const initialView=location.hash.slice(1);
  if(['overview','facebook','tiktok','actions','funnels','finance','users','access'].includes(initialView))setView(initialView);
  lockStream();
  document.querySelectorAll('select').forEach(enhanceSelect);
  await loadReport();
} catch(error) { showError('Không tải được POC: '+error.message+'. Hãy tải lại trang hoặc kiểm tra kết nối.'); }
window.addEventListener('hashchange',()=>{
  const next=location.hash.slice(1);
  if(['overview','facebook','tiktok','actions','funnels','finance','users','access'].includes(next)&&next!==view)setView(next);
});
