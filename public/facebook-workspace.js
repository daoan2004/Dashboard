import {authRequest,demoMode} from './auth-client.js';
import {enhanceSelect} from './select-menu.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':Number(v).toLocaleString('vi-VN',{maximumFractionDigits:2});
const date=v=>v?new Date(v).toLocaleString('vi-VN'):'Chưa đồng bộ';
const money=(v,r)=>v==null?'—':num(v)+' '+(r.currency||'');
const pct=v=>v==null?'—':num(v*100)+'%';
const mult=v=>v==null?'—':num(v)+'x';
const csvDownload=(content,filename,type='text/csv;charset=utf-8')=>{const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const field=(key,title,fmt=num)=>({key,title,fmt});
const text=(key,title)=>field(key,title,v=>v??'—');
const m=(key,title)=>field(key,title,money);
const common=[m('spend','Chi nền tảng'),field('impressions','Hiển thị'),field('reach','Reach đúng kỳ'),field('frequency','Tần suất'),field('linkClicks','Link click'),field('ctr','Link CTR',pct),m('cpc','Link CPC'),m('cpm','CPM'),text('resultType','Loại KQ Meta'),field('platformResults','KQ Meta'),field('messagingStarts','Inbox b?t ??u ? Meta'),field('inboxStarts','Inbox b?t ??u ? n?i b?'),m('platformCpr','CPR Meta'),m('platformRevenue','Giá trị mua Meta'),field('platformRoas','ROAS Meta',mult),m('realSpend','Thực chi'),field('internalResults','KQ nội bộ'),field('qualified','Đủ điều kiện'),field('closed','Khách chốt'),m('cac','CAC nội bộ'),m('revenue','DT tạm tính · CRM'),m('reconciledRevenue','DT đã đối soát · CRM'),field('roas','ROAS tạm tính',mult),field('roasRec','ROAS đã đối soát',mult)];
const options=(values,chosen)=>values.map(([value,label])=>`<option value="${esc(value)}" ${String(value)===String(chosen)?'selected':''}>${esc(label)}</option>`).join('');
const paidOrganic=list=>{
 const values={};
 for(const metric of list||[]){
  for(const entry of metric.values||[])if(entry.value&&typeof entry.value==='object')for(const [key,value]of Object.entries(entry.value))if(['paid','organic','true','false'].includes(key)&&typeof value==='number')values[key==='paid'||key==='true'?'Trả phí':'Tự nhiên']=value;
  for(const split of metric.totalValue?.breakdowns||[])if(split.dimension_keys?.includes('is_from_ads'))for(const result of split.results||[]){const key=result.dimension_values?.[split.dimension_keys.indexOf('is_from_ads')];if(['true','false'].includes(String(key)))values[String(key)==='true'?'Trả phí':'Tự nhiên']=result.value;}
 }
 return Object.entries(values).map(([key,v])=>key+': '+num(v)).join(' · ')||'Meta chưa cung cấp phân tách';
};
export function parseOutcomes(text){
 if(text.trim().startsWith('{')||text.trim().startsWith('[')){const json=JSON.parse(text);return Array.isArray(json)?json:json.rows;}
 const rows=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(value);value='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);if(row.some(v=>v.trim()))rows.push(row);row=[];value='';}else value+=c;}
 if(quoted)throw new Error('CSV có dấu ngoặc kép chưa đóng.');if(value||row.length){row.push(value);rows.push(row);}
 const headings=rows.shift()?.map(s=>s.replace(/^\ufeff/,'').trim());if(!headings)throw new Error('File trống.');
 return rows.map(values=>Object.fromEntries(headings.map((key,i)=>{let v=values[i]?.trim()||null;if(['inboxStarts','internalResults','qualified','closed','revenue','reconciledRevenue','marketingCost'].includes(key)&&v!==null){v=Number(v);if(!Number.isFinite(v))throw Error(key+': cần nhập số hợp lệ.');}return [key,v];})));
}

export class FacebookWorkspace{
 constructor(host){this.host=host;this.tab='campaigns';this.filters={start:new Date(Date.now()-6*86400000).toISOString().slice(0,10),end:new Date().toISOString().slice(0,10),product:'all',stream:'all',publisher:'all',granularity:'day'};this.query='';this.sort=null;this.campaign=null;this.adset=null;this.controls=[];this.visible=false;this.request=0;}
 api(path,method='GET',body){return authRequest('/api/facebook'+path,{method,body});}
 message(text,bad=false){const el=this.host.querySelector('#fb-message');if(el){el.textContent=text;el.hidden=!text;el.classList.toggle('bad',bad);}}
 async action(button,fn){button.disabled=true;this.message('');try{await fn();}catch(e){this.message(e.message,true);}finally{if(button.isConnected)button.disabled=['fb-sync','fb-discover'].includes(button.id)&&(this.status?.jobs?.some(j=>['running','queued'].includes(j.status))||!this.status?.connected);}}
 setVisible(value){this.visible=value;if(!value){clearTimeout(this.timer);this.timer=null;}else if(this.status?.jobs?.some(j=>['running','queued'].includes(j.status)))this.poll();else if(this.status?.schedule?.enabled)this.poll(30000);}
 async load(){
  if(demoMode())return;
  if(!this.initialized){this.shell();this.initialized=true;}
  this.visible=true;
  try{await this.refreshStatus();await this.loadReport();}catch(e){this.message(e.message,true);}
 }
 shell(){
  this.host.innerHTML=`<div class="fb-live-hero"><div><span class="fb-eyebrow">FACEBOOK / META · DỮ LIỆU THẬT</span><h2>Từ phân phối đến chuyển đổi.</h2><p>Ads, Fanpage và nội dung · dữ liệu đồng bộ từ Meta, theo quyền tài sản của bạn.</p></div><span id="fb-connection" class="fb-live-badge">Đang kiểm tra…</span></div>
  <div id="fb-message" class="fb-message" role="status" hidden></div><div id="fb-setup" class="fb-setup" hidden></div>
  <form id="fb-filters" class="fb-filters"><label>Từ ngày<input id="fb-start" type="date" value="${this.filters.start}" required></label><label>Đến ngày<input id="fb-end" type="date" value="${this.filters.end}" required></label><label>Sản phẩm<select id="fb-product"><option value="all">Tất cả sản phẩm</option></select></label><label>Luồng<select id="fb-stream"><option value="all">Tất cả luồng</option><option>Ads</option><option>Social</option></select></label><label>Nơi phân phối Ads<select id="fb-publisher">${options([['all','Toàn bộ Meta'],['facebook','Chỉ Facebook'],['instagram','Instagram'],['messenger','Messenger'],['audience_network','Audience Network'],['threads','Threads']],'all')}</select></label><button class="btn primary" type="submit">Xem báo cáo</button></form>
  <div id="fb-kpis" class="kpis"></div><div id="fb-coverage" class="fb-coverage"></div>
  <details id="fb-admin" class="fb-admin card" hidden><summary>Quản trị dữ liệu Facebook <span>Kết nối · Gán tài sản · Đồng bộ · CRM</span></summary>
  <div class="fb-admin-body"><div class="fb-admin-toolbar"><button id="fb-discover" class="btn secondary">Phát hiện tài sản</button><a class="btn secondary" href="./connections.html">Kết nối / Cấp quyền Meta ↗</a><a class="text-btn" href="./facebook-setup.html" target="_blank" rel="noopener">Hướng dẫn tạo Meta App ↗</a></div>
  <div class="fb-admin-grid"><form id="fb-mapping-form" class="fb-form"><h3>Gán tài sản & cách tính</h3><label>Loại tài sản<select id="fb-map-kind">${options([['account','Tài khoản quảng cáo'],['page','Fanpage'],['campaign','Chiến dịch · ghi đè TKQC']],'account')}</select></label><label>Tài sản<select id="fb-map-id"></select></label><label>Sản phẩm<select id="fb-map-product"><option value="">Chưa gán</option></select></label><label>Luồng<select id="fb-map-stream"><option>Ads</option><option>Social</option></select></label><label>Người phụ trách<input id="fb-map-owner" maxlength="150" placeholder="Tên nhân sự"></label><label>Phễu đích<input id="fb-map-funnel" maxlength="150" placeholder="Tên phễu / LP / nhóm"></label><label>Kiểu phễu<input id="fb-map-funnelType" maxlength="150" placeholder="A / B / C / D"></label><label>KQ Meta (action_type)<input id="fb-map-resultAction" list="fb-action-types" maxlength="150" placeholder="Chọn sau đồng bộ, ví dụ lead"></label><datalist id="fb-action-types"></datalist><label>Giá trị mua Meta (action_type)<input id="fb-map-valueAction" maxlength="150" value="purchase"></label><div class="fb-inline"><label>Thuế %<input id="fb-map-taxRate" type="number" min="0" max="100" step="0.01" placeholder="Chưa biết"></label><label>Phí %<input id="fb-map-feeRate" type="number" min="0" max="100" step="0.01" placeholder="Chưa biết"></label></div><label class="fb-checkbox"><input id="fb-map-enabled" type="checkbox" checked>Bật đồng bộ tài sản này</label><p class="table-note">Thuế/phí để trống: chưa tính thực chi. Nhập 0 nếu xác nhận không có. Gán Page vào Ads khi dùng riêng cho luồng Ads; Social dùng TKQC Social cho boost.</p><button class="btn primary">Lưu phân bổ</button></form>
  <div><form id="fb-sync-form" class="fb-form"><h3>Đồng bộ dữ liệu</h3><p>Đọc tài khoản/Page đã bật đồng bộ. Phạm vi dùng ngày ở bộ lọc trên; đọc lại sẽ cập nhật dữ liệu, không cộng lặp.</p><button class="btn primary" id="fb-sync">Đồng bộ khoảng đang chọn</button><button class="btn secondary" id="fb-cancel" type="button" hidden>Dừng tác vụ</button><div id="fb-jobs"></div></form>
  <form id="fb-schedule-form" class="fb-form"><h3>Tự động cập nhật</h3><label class="fb-checkbox"><input id="fb-schedule-enabled" type="checkbox">Bật đồng bộ khi máy chủ đang chạy</label><div class="fb-inline"><label>Chu kỳ (phút)<input id="fb-schedule-interval" type="number" min="15" max="10080" value="360" required></label><label>Đọc lại (ngày)<input id="fb-schedule-lookback" type="number" min="1" max="31" value="7" required></label></div><button class="btn secondary">Lưu lịch</button><p class="table-note">Đọc lại các ngày gần nhất để cập nhật chuyển đổi đến muộn. Restart máy chủ giữ cấu hình lịch.</p></form>
  <form id="fb-import-form" class="fb-form"><h3>Kết quả nội bộ / doanh thu CRM</h3><p>Import JSON hoặc CSV tổng hợp theo ad/post và ngày nguồn. Không cần tên, SĐT hay nội dung chat.</p><label>Chọn file<input id="fb-import-file" type="file" accept=".json,.csv,application/json,text/csv" required></label><div class="fb-inline"><button class="btn primary">Import số nội bộ</button><button class="btn secondary" type="button" id="fb-import-template">Tải file mẫu</button></div><p class="table-note">Dòng trùng khóa sẽ được thay thế. Khi đã đối soát, cập nhật reconciledRevenue; chưa có thì để null/trống.</p></form></div></div><div id="fb-mapping-list" class="table-wrap"></div></div></details>
  <div id="fb-tabs" class="platform-tabs" role="tablist" aria-label="Báo cáo Facebook thật"></div>
  <article class="card fb-report-card"><div class="card-heading"><div><h2 id="fb-table-title">Báo cáo</h2><p id="fb-table-meta">Ngày theo tài khoản nguồn · Tiền tệ giữ nguyên</p></div><button class="btn secondary" id="fb-export">↓ Xuất CSV</button></div><div class="platform-tools"><div id="fb-crumb"></div><label class="platform-search"><span>⌕</span><input id="fb-search" type="search" aria-label="Tìm dữ liệu Facebook" placeholder="Tìm trong bảng…"></label></div><div id="fb-table" class="table-wrap"></div><p id="fb-table-note" class="table-note"></p></article>
  <details class="fb-definitions card"><summary>Định nghĩa & chất lượng dữ liệu</summary><ul id="fb-notes"></ul><div id="fb-warnings"></div></details>`;
  this.host.querySelector('.fb-report-card').insertAdjacentHTML('beforebegin',`<form id="fb-content-form" class="fb-form card" hidden><h3>Kế hoạch nội dung Facebook</h3><p>Ý tưởng → Sản xuất → Chờ duyệt → Đã đăng. Đây là lịch làm việc; trạng thái Đã đăng cần ID bài đã đồng bộ trên Page.</p><div class="fb-inline"><label>Fanpage<select id="fb-content-page"></select></label><label>Ngày dự kiến<input id="fb-content-date" type="date" required value="${this.filters.end}"></label><label>Trạng thái<select id="fb-content-status">${options([['idea','Ý tưởng'],['production','Sản xuất'],['review','Chờ duyệt'],['published','Đã đăng'],['archived','Lưu trữ']],'idea')}</select></label></div><label>Nội dung / ý tưởng<input id="fb-content-title" required maxlength="1000" placeholder="Tên bài hoặc ý tưởng cần sản xuất"></label><label>ID bài đã đăng (nếu có)<input id="fb-content-post" list="fb-post-ids" placeholder="PageID_PostID"><datalist id="fb-post-ids"></datalist></label><div class="fb-inline"><button class="btn primary" type="submit">Lưu kế hoạch</button><button class="btn secondary" type="button" id="fb-content-new">Tạo ý tưởng mới</button></div></form><div id="fb-trend-chart" hidden></div>`);
  const $=id=>this.host.querySelector('#'+id);
  $('fb-filters').querySelector('button[type=submit]').insertAdjacentHTML('beforebegin',`<label>Xu hướng Ads<select id="fb-granularity">${options([['day','Theo ngày'],['week','Theo tuần'],['month','Theo tháng'],['quarter','Theo quý']],'day')}</select></label>`);
  $('fb-map-resultAction').closest('label').insertAdjacentHTML('beforebegin','<label>Tiền tố tên campaign (nếu có quy ước)<input id="fb-map-namePrefix" maxlength="150" placeholder="Ví dụ ADS_SP-A_"></label>');
  for(const id of ['start','end'])$('fb-'+id).max=new Date().toISOString().slice(0,10);
  $('fb-filters').onsubmit=e=>{e.preventDefault();this.campaign=null;this.adset=null;this.loadReport().catch(e=>this.message(e.message,true));};
  $('fb-search').oninput=e=>{this.query=e.target.value;this.drawTable();};
  $('fb-map-kind').onchange=()=>this.assetOptions();$('fb-map-id').onchange=()=>this.fillMapping();
  $('fb-discover').onclick=e=>this.action(e.currentTarget,async()=>{const r=await this.api('/discover','POST',{});await this.refreshStatus();this.message(`Đã đọc ${r.accounts} tài khoản, ${r.pages??'chưa đọc được'} Page. ${r.warnings.map(w=>w.message).join(' ')}`);});
  $('fb-mapping-form').onsubmit=e=>{e.preventDefault();this.action(e.currentTarget.querySelector('button.btn.primary'),async()=>{
    const body={kind:$('fb-map-kind').value,id:$('fb-map-id').value,product:$('fb-map-product').value||null,stream:$('fb-map-stream').value,enabled:$('fb-map-enabled').checked};
    for(const k of ['owner','funnel','funnelType','namePrefix','resultAction','valueAction'])body[k]=$('fb-map-'+k).value.trim()||null;
    for(const k of ['taxRate','feeRate'])body[k]=$('fb-map-'+k).value===''?null:Number($('fb-map-'+k).value)/100;
    await this.api('/mapping','POST',body);await this.refreshStatus();await this.loadReport();this.message('Đã lưu phân bổ. Gán phạm vi tài sản thật cho thành viên tại Người dùng & quyền.');
  });};
  $('fb-sync-form').onsubmit=e=>{e.preventDefault();this.action($('fb-sync'),async()=>{this.readFilters();await this.api('/sync','POST',{start:this.filters.start,end:this.filters.end});await this.refreshStatus();this.poll();});};
  $('fb-cancel').onclick=e=>this.action(e.currentTarget,async()=>{await this.api('/cancel','POST',{id:this.status.jobs.find(j=>['queued','running'].includes(j.status)).id});this.message('Đang dừng tác vụ sau bước hiện tại.');});
  $('fb-schedule-form').onsubmit=e=>{e.preventDefault();this.action(e.currentTarget.querySelector('button'),async()=>{await this.api('/schedule','POST',{enabled:$('fb-schedule-enabled').checked,intervalMinutes:Number($('fb-schedule-interval').value),lookbackDays:Number($('fb-schedule-lookback').value)});await this.refreshStatus(true);this.message('Đã lưu lịch đồng bộ.');});};
  $('fb-import-form').onsubmit=e=>{e.preventDefault();this.action(e.currentTarget.querySelector('button'),async()=>{const file=$('fb-import-file').files[0];if(file.size>1048576)throw Error('File tối đa 1 MB.');const r=await this.api('/outcomes','POST',{rows:parseOutcomes(await file.text())});await this.loadReport();this.message('Đã cập nhật '+r.imported+' dòng số liệu nội bộ.');});};
  $('fb-import-template').onclick=()=>csvDownload(JSON.stringify({rows:[{kind:'ad',id:this.report?.ads[0]?.id||'YOUR_AD_ID',date:this.filters.start,currency:this.report?.ads[0]?.currency||'VND',publisher:null,internalResults:10,qualified:6,closed:2,revenue:200000,reconciledRevenue:null}]},null,2),'facebook-crm-template.json','application/json');
  $('fb-content-form').onsubmit=e=>{e.preventDefault();this.action(e.currentTarget.querySelector('button[type=submit]'),async()=>{const body={...(this.editContent?{id:this.editContent.id,version:this.editContent.version}:{}),pageId:$('fb-content-page').value,scheduledDate:$('fb-content-date').value,title:$('fb-content-title').value,status:$('fb-content-status').value,postId:$('fb-content-post').value||null};await this.api('/content','POST',body);this.editContent=null;$('fb-content-title').value='';$('fb-content-post').value='';await this.loadReport();this.message('Đã lưu kế hoạch nội dung.');});};
  $('fb-content-new').onclick=()=>{this.editContent=null;$('fb-content-title').value='';$('fb-content-post').value='';$('fb-content-status').value='idea';$('fb-content-status').dispatchEvent(new Event('change'));$('fb-content-title').focus();};
  $('fb-export').onclick=e=>this.action(e.currentTarget,async()=>{const result=await this.api('/export','POST',{...this.filters,...(this.campaign?{campaign:this.campaign}:{}),...(this.adset?{adset:this.adset}:{}),search:this.query,table:this.tab});csvDownload(result.csv,result.filename);});
  this.host.querySelectorAll('select').forEach(s=>this.controls.push(enhanceSelect(s)));
 }
 readFilters(){for(const key of ['start','end','product','stream','publisher','granularity'])this.filters[key]=this.host.querySelector('#fb-'+key).value;}
 async refreshStatus(quiet=false){
  const $=id=>this.host.querySelector('#'+id),s=await this.api('/status');this.status=s;
  $('fb-connection').textContent=s.connected?'Đã có token Meta':'Chưa kết nối Meta';$('fb-connection').classList.toggle('offline',!s.connected);
  const admin=!!s.permissions.manageConnections;$('fb-admin').hidden=!admin;
  const current=$('fb-product').value;$('fb-product').innerHTML='<option value="all">Tất cả sản phẩm</option>'+options(s.products.map(p=>[p.id,p.name]),current);
  const contentPage=$('fb-content-page').value;$('fb-content-page').innerHTML=options((s.contentPages||[]).map(p=>[p.id,p.name]),contentPage);
  if(s.permissions.stream){$('fb-stream').value=s.permissions.stream;$('fb-stream').disabled=true;}
  $('fb-setup').hidden=s.connected;
  if(!s.connected)$('fb-setup').innerHTML=`<div><strong>Kết nối Facebook để bắt đầu.</strong><p>${admin?'Chưa có token đọc dữ liệu Meta. Tạo app, cấp quyền tài sản, sau đó phát hiện và gán tài khoản/Page để đồng bộ.':'Admin cần kết nối Meta và gán tài sản cho bạn.'}</p>${admin?'<a class="btn primary" href="./facebook-setup.html" target="_blank" rel="noopener">Hướng dẫn thiết lập ↗</a> <a class="btn secondary" href="./connections.html">Mở kết nối API ↗</a>':''}</div>`;
  if(!admin)return;
  $('fb-action-types').innerHTML=options((s.actionTypes||[]).map(v=>[v,v]),'');
  const prod=$('fb-map-product').value;$('fb-map-product').innerHTML='<option value="">Chưa gán</option>'+options(s.products.map(p=>[p.id,p.name]),prod);
  if(!quiet){this.assetOptions();$('fb-schedule-enabled').checked=s.schedule.enabled;$('fb-schedule-interval').value=s.schedule.intervalMinutes;$('fb-schedule-lookback').value=s.schedule.lookbackDays;}
  const labels={queued:'Chờ xử lý',running:'Đang đọc Meta',completed:'Hoàn tất',partial:'Hoàn tất một phần',failed:'Lỗi',interrupted:'Bị gián đoạn',cancelled:'Đã dừng'};
  $('fb-jobs').innerHTML=(s.schedule.lastError?`<p class="table-note">Lịch tự động: ${esc(s.schedule.lastError.message)} · ${esc(date(s.schedule.lastError.at))}</p>`:'')+(s.jobs.slice(0,5).map(j=>`<article class="fb-job"><strong>${esc(labels[j.status]||j.status)} · ${j.completed}/${j.total}</strong><span>${esc(j.start)} → ${esc(j.end)}</span><small>${esc(j.progress)}${j.error?' · '+esc(j.error):''}</small>${j.errors.map(e=>`<small class="fb-job-error">${esc(e.kind)} ${esc(e.id)} · ${esc(e.code)}: ${esc(e.message)}</small>`).join('')}</article>`).join('')||'<p class="table-note">Chưa có lần đồng bộ nào.</p>');
  const running=s.jobs.some(j=>['running','queued'].includes(j.status));$('fb-cancel').hidden=!running;$('fb-sync').disabled=running||!s.connected;$('fb-discover').disabled=running||!s.connected;
  $('fb-mapping-list').innerHTML='<table><thead><tr><th>Tài sản</th><th>Sản phẩm</th><th>Luồng</th><th>Phụ trách</th><th>KQ Meta</th><th>Đồng bộ</th></tr></thead><tbody>'+s.mappings.map(m=>`<tr><td>${esc(m.kind)} · ${esc(m.id)}</td><td>${esc(s.products.find(p=>p.id===m.product)?.name||'Chưa gán')}</td><td>${esc(m.stream)}</td><td>${esc(m.owner||'—')}</td><td>${esc(m.resultAction||'Chưa chọn')}</td><td>${m.enabled?'Bật':'Tắt'}</td></tr>`).join('')+'</tbody></table>';
  if(running)this.poll();else if(s.schedule.enabled)this.poll(30000);
 }
 assetOptions(){
  const $=id=>this.host.querySelector('#'+id),kind=$('fb-map-kind').value,id=$('fb-map-id').value;
  const rows=kind==='campaign'?this.status.campaignCatalog||[]:this.status.assets[kind==='page'?'pages':'accounts'];
  $('fb-map-id').innerHTML=options(rows.map(a=>[a.id,a.name+' · '+a.id]),id);this.fillMapping();
 }
 fillMapping(){
  const $=id=>this.host.querySelector('#'+id),kind=$('fb-map-kind').value,id=$('fb-map-id').value;
  const existing=this.status.mappings.find(m=>m.kind===kind&&m.id===id);
  const parent=kind==='campaign'?this.status.mappings.find(m=>m.kind==='account'&&m.id===this.status.campaignCatalog.find(c=>c.id===id)?.accountId):null;
  const m=existing||parent||{stream:kind==='page'?'Social':'Ads',enabled:true,valueAction:'purchase'};
  $('fb-map-product').value=m.product||'';$('fb-map-stream').value=m.stream;$('fb-map-enabled').checked=m.enabled;
  for(const k of ['owner','funnel','funnelType','namePrefix','resultAction','valueAction'])$('fb-map-'+k).value=m[k]||'';
  for(const k of ['taxRate','feeRate'])$('fb-map-'+k).value=m[k]==null?'':m[k]*100;
  // Custom controls observe option changes; dispatch when only the selected value changed.
  for(const id of ['fb-map-product','fb-map-stream'])$(id).dispatchEvent(new Event('change',{bubbles:false}));
 }
 async loadReport(read=true){
  if(read)this.readFilters();const version=++this.request;
  const result=await this.api('/report?'+new URLSearchParams(this.filters));if(version!==this.request)return;this.report=result;
  this.render();
 }
 render(){
  const $=id=>this.host.querySelector('#'+id),r=this.report;
  const spend=r.currencies.length?r.currencies.map(c=>money(c.spend,c)).join(' · '):'—';
  const results=Object.entries(r.currencies.reduce((acc,c)=>{for(const [key,v]of Object.entries(c.resultsByType))acc[key]=(acc[key]||0)+v;return acc;},{})).map(([k,v])=>num(v)+' '+k).join(' · ')||'—';
  const comparison=r.currencies.map(c=>c.changes?.spend==null?'':c.currency+': '+(c.changes.spend>=0?'+':'')+num(c.changes.spend*100)+'%').filter(Boolean).join(' · ');
  $('fb-kpis').innerHTML=[['Chi nền tảng',spend,comparison?'So kỳ trước · '+comparison:'Chưa đủ dữ liệu kỳ trước · giữ từng tiền tệ'],['Kết quả Meta',results,'Theo action_type được Admin chọn'],['Fanpage trong phạm vi',num(r.pages.length),'Follower tại thời điểm đồng bộ'],['Chất lượng nguồn',r.coverage.length?'Đã có snapshot':'Chưa có dữ liệu','Không thay số thiếu bằng dữ liệu mẫu']].map(([label,value,note])=>`<article class="kpi"><div class="kpi-top">${label}</div><div class="kpi-value">${esc(value)}</div><div class="kpi-bottom">${esc(note)}</div></article>`).join('');
  $('fb-coverage').innerHTML=r.coverage.length?r.coverage.map(c=>`<span>${esc(c.kind)} ${esc(c.id||'')} · ${esc(date(c.syncedAt))} · ${esc(c.ranges.map(v=>v.start+' → '+v.end).join(', '))}${!c.ranges.some(v=>v.start<=r.scope.start&&v.end>=r.scope.end)?' · ⚠ Chưa đủ khoảng đang xem':''}</span>`).join(''):'Chưa có dữ liệu đã đồng bộ trong phạm vi. Admin cần phát hiện tài sản → gán sản phẩm/luồng → đồng bộ.';
  const p=r.permissions;
  this.tabs=(p.platformTabs.includes('campaigns')?[['campaigns','Chiến dịch'],['adsets','Adset'],['ads','Ads & Creative'],['accounts','Tài khoản']]:[['products','Tổng hợp sản phẩm']]);
  if(p.platformTabs.includes('channels'))this.tabs.push(['pages','Page & Kênh'],['channelPerformance','Chuyển đổi kênh'],['pageDaily','Xu hướng Page']);
  if(p.platformTabs.includes('posts'))this.tabs.push(['posts','Bài đăng'],['content','Lịch nội dung']);
  this.tabs.push(['trend','Xu hướng Ads'],['breakdowns','Breakdown']);
  if(!this.tabs.some(([key])=>key===this.tab))this.tab=this.tabs[0][0];
  $('fb-tabs').innerHTML=this.tabs.map(([key,label])=>`<button role="tab" aria-selected="${this.tab===key}" data-fb-tab="${key}">${label}</button>`).join('');
  this.host.querySelectorAll('[data-fb-tab]').forEach(b=>b.onclick=()=>{this.tab=b.dataset.fbTab;this.query='';$('fb-search').value='';this.sort=null;this.render();});
  $('fb-export').hidden=!p.canExport||['pageDaily','breakdowns'].includes(this.tab);
  $('fb-content-form').hidden=this.tab!=='content'||!this.status.canManageContent;
  $('fb-post-ids').innerHTML=options(r.posts.map(p=>[p.id,p.message.slice(0,70)]),'');
  $('fb-trend-chart').hidden=this.tab!=='trend';
  if(this.tab==='trend')this.drawTrend();
  $('fb-notes').innerHTML=r.notes.map(n=>'<li>'+esc(n)+'</li>').join('');
  $('fb-warnings').innerHTML=r.warnings.slice(0,30).map(w=>`<p>${esc(w.asset||'')} · ${esc(w.area)} · ${esc(w.code)}: ${esc(w.message)}</p>`).join('');
  this.drawTable();
 }
 config(){
  const r=this.report;
  if(this.tab==='campaigns')return {title:'Chiến dịch quảng cáo',drill:'campaign',rows:r.campaigns,cols:[text('name','Campaign'),text('status','Trạng thái'),text('accountName','TKQC'),text('product','Sản phẩm'),text('stream','Luồng'),text('owner','Phụ trách'),text('funnel','Phễu'),text('objective','Mục tiêu'),text('dailyBudgetMinorUnits','Ngân sách/ngày · đơn vị nhỏ Meta'),...common]};
  if(this.tab==='adsets')return {title:'Nhóm quảng cáo · Adset',drill:'adset',rows:r.adsets.filter(s=>!this.campaign||s.campaignId===this.campaign),cols:[text('name','Adset'),text('status','Trạng thái'),text('bidStrategy','Giá thầu'),text('optimizationGoal','Tối ưu'),text('startsAt','Bắt đầu'),text('endsAt','Kết thúc'),field('targeting','Tệp & vị trí',v=>v?`${v.ageMin||'—'}–${v.ageMax||'—'} · ${v.countries.join(', ')} · ${v.publisherPlatforms.join(', ')} · ${v.positions.join(', ')}`:'—'),...common]};
  if(this.tab==='ads')return {title:'Quảng cáo & creative',rows:r.ads.filter(a=>(!this.campaign||a.campaignId===this.campaign)&&(!this.adset||a.adsetId===this.adset)),cols:[text('name','Quảng cáo'),text('status','Trạng thái'),text('creativeId','Creative ID'),text('postId','Post ID'),text('destination','Link đích'),...common,field('videoPlays','Video play'),field('thruplays','ThruPlay'),field('video25','Video 25%'),field('video50','Video 50%'),field('video75','Video 75%'),field('video100','Video 100%')]};
  if(this.tab==='accounts')return {title:'Tài khoản quảng cáo',rows:r.accounts,cols:[text('name','Tài khoản'),text('id','ID'),text('currency','Tiền tệ'),text('timezone','Múi giờ nguồn'),text('status','Trạng thái'),text('balanceMinorUnits','Balance Meta · đơn vị nhỏ'),text('spendCapMinorUnits','Spend cap · đơn vị nhỏ'),...common]};
  if(this.tab==='pages')return {title:'Sức khỏe Fanpage',rows:r.pages,cols:[text('name','Page'),text('product','Sản phẩm'),text('stream','Luồng'),text('owner','Phụ trách'),field('followers','Follower hiện tại'),field('followersAsOf','Thời điểm snapshot',date),field('periodFollowers','Follower cuối kỳ nguồn'),text('periodFollowersDate','Ngày cuối kỳ nguồn'),field('newFollowers','Lượt theo dõi mới'),field('unfollows','Bỏ theo dõi'),field('views','Media view trong kỳ'),field('engagement','Tương tác trong kỳ'),field('videoViews','Video view')]};
  if(this.tab==='channelPerformance')return {title:'Hiệu quả chuyển đổi theo Page',rows:r.channelPerformance,cols:[text('name','Page'),text('product','Sản phẩm'),text('stream','Luồng'),text('source','Nguồn chuyển đổi'),text('currency','Tiền tệ'),...common],note:'Ads/boost nối qua creative Post ID, chỉ tính khi đúng sản phẩm và TKQC được giao. Số nhập theo post/CRM giữ riêng để tránh cộng trùng với ad. marketingCost (post) là chi phí nội bộ được nhập, không tự coi organic miễn phí.'};
  if(this.tab==='pageDaily')return {title:'Xu hướng Page theo ngày',rows:r.pages.flatMap(p=>(p.daily||[]).map(v=>({name:p.name,...v}))),cols:[text('name','Page'),text('date','Ngày nguồn'),text('metric','Chỉ số Meta'),field('value','Giá trị')],note:'Reach/unique viewers và follower theo từng ngày. Không cộng thành reach hoặc follower toàn kỳ.'};
  if(this.tab==='posts')return {title:'Hiệu suất bài đăng',rows:r.posts,cols:[text('message','Nội dung'),text('pageName','Page'),text('date','Ngày đăng'),text('format','Định dạng'),field('views','Media view',(_,p)=>num(p.insights.post_media_view)),field('reach','Unique viewers',(_,p)=>num(p.insights.post_total_media_view_unique)),field('clicks','Click lũy kế',(_,p)=>num(p.insights.post_clicks)),field('reactions','Reaction'),field('comments','Bình luận'),field('shares','Chia sẻ'),field('mediaViewBreakdown','Paid / Organic · gốc Meta',v=>JSON.stringify(v||[])),field('internalResults','KQ nội bộ'),field('closed','Khách chốt'),text('url','Link bài'),field('retrievedAt','Lấy số lúc',date)],note:'Lọc theo ngày xuất bản. Chỉ số của bài là lũy kế tại thời điểm lấy số; không gán thành phát sinh trong kỳ. Tách paid/organic chỉ khi API cung cấp breakdown.'};
  if(this.tab==='content')return {title:'Lịch nội dung · tất cả ngày đã lên kế hoạch',rows:r.content,cols:[text('title','Nội dung'),text('pageName','Page'),text('scheduledDate','Ngày dự kiến'),field('status','Trạng thái',v=>({idea:'Ý tưởng',production:'Sản xuất',review:'Chờ duyệt',published:'Đã đăng',archived:'Lưu trữ'}[v])),text('owner','Người tạo'),text('postId','ID bài đã đăng')],note:'Lịch kế hoạch hiển thị mọi ngày trong phạm vi Page/sản phẩm/luồng, độc lập khoảng thống kê Ads. Bấm tên để sửa; chỉ đánh dấu Đã đăng khi đã đồng bộ bài thực tế.'};
  if(this.tab==='trend')return {title:'Xu hướng Ads theo ngày',rows:r.trend,cols:[text('date','Ngày nguồn'),text('currency','Tiền tệ'),...common]};
  if(this.tab==='breakdowns')return {title:'Breakdown nhân sự / sản phẩm / creative / phễu / nơi phân phối',rows:Object.entries(r.breakdowns).flatMap(([kind,list])=>list.map(row=>({kind,...row}))),cols:[text('kind','Theo nhóm'),text('name','Giá trị'),text('currency','Tiền tệ'),...common]};
  return {title:'Hiệu quả sản phẩm',rows:r.breakdowns.product,cols:[text('name','Sản phẩm'),text('currency','Tiền tệ'),...common]};
 }
 drawTable(){
  const $=id=>this.host.querySelector('#'+id),cfg=this.config();if(['campaigns','adsets','ads'].includes(this.tab))cfg.cols.splice(1,0,text('manager','Ads Manager'));$('fb-table-title').textContent=cfg.title;
  if(this.tab==='posts'){
    const split=cfg.cols.find(c=>c.key==='mediaViewBreakdown');split.title='Media view trả phí / tự nhiên';split.fmt=paidOrganic;
    cfg.cols.splice(7,0,field('paidPerformance','Chi Ads/boost trong kỳ',v=>(v||[]).map(r=>money(r.spend,r)).join(' · ')||'—'),field('metaMessagingStarts','Inbox bắt đầu · Meta Ads'),field('inboxStarts','Inbox bắt đầu · nội bộ'));
  }
  $('fb-table-note').textContent=cfg.note||'Reach/tần suất chỉ hiển thị khi có báo cáo đúng khoảng ngày, đúng cấp và nơi phân phối; không cộng reach. Chi nền tảng chưa gồm thuế/phí. Kết quả nội bộ, khách chốt và doanh thu cần import CRM.';
  let rows=cfg.rows.filter(r=>!this.query||cfg.cols.some(c=>String(c.fmt(r[c.key],r)).toLocaleLowerCase('vi').includes(this.query.toLocaleLowerCase('vi'))));
  if(this.sort)rows.sort((a,b)=>{const x=a[this.sort.key],y=b[this.sort.key];if(x==null)return 1;if(y==null)return -1;return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'vi'))*this.sort.dir;});
  $('fb-crumb').innerHTML=`<span>${rows.length} dòng</span>${this.campaign?'<button type="button" class="platform-chip" id="fb-reset">Bỏ lọc chiến dịch ×</button>':''}${this.adset?'<button type="button" class="platform-chip" id="fb-reset-adset">Bỏ lọc Adset ×</button>':''}`;
  if($('fb-reset'))$('fb-reset').onclick=()=>{this.campaign=null;this.adset=null;this.drawTable();};if($('fb-reset-adset'))$('fb-reset-adset').onclick=()=>{this.adset=null;this.drawTable();};
  $('fb-table').innerHTML=`<table><thead><tr>${cfg.cols.map(c=>`<th aria-sort="${this.sort?.key===c.key?(this.sort.dir===1?'ascending':'descending'):'none'}"><button data-fb-sort="${esc(c.key)}">${esc(c.title)} ↕</button></th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${cfg.cols.map((c,i)=>`<td>${i===0&&cfg.drill?`<button class="platform-row-link" data-fb-drill="${esc(r.id)}">${esc(c.fmt(r[c.key],r))} ↗</button>`:i===0&&this.tab==='content'&&this.status.canManageContent?`<button class="platform-row-link" data-fb-content="${esc(r.id)}">${esc(c.fmt(r[c.key],r))} ↗</button>`:esc(c.fmt(r[c.key],r))}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${cfg.cols.length}" class="empty">Chưa có dữ liệu trong phạm vi này. Kiểm tra khoảng đồng bộ, sản phẩm và tài sản được giao.</td></tr>`}</tbody></table>`;
  this.host.querySelectorAll('[data-fb-sort]').forEach(b=>b.onclick=()=>{this.sort={key:b.dataset.fbSort,dir:this.sort?.key===b.dataset.fbSort?-this.sort.dir:-1};this.drawTable();});
  if(['campaigns','adsets','ads'].includes(this.tab))this.host.querySelectorAll('#fb-table tbody tr').forEach((tr,i)=>{const row=rows[i];if(!row)return;const params=new URLSearchParams({act:row.accountId});if(this.tab==='campaigns')params.set('selected_campaign_ids',row.id);if(this.tab==='adsets')params.set('selected_adset_ids',row.id);if(this.tab==='ads')params.set('selected_ad_ids',row.id);tr.children[1].innerHTML=`<a href="https://adsmanager.facebook.com/adsmanager/manage/${this.tab}?${esc(params.toString())}" target="_blank" rel="noopener noreferrer">Mở ↗</a>`;});
  this.host.querySelectorAll('#fb-table tbody tr').forEach((tr,i)=>{const row=rows[i];if(!row)return;cfg.cols.forEach((c,index)=>{if(['url','destination'].includes(c.key)&&/^https?:\/\//.test(row[c.key]||''))tr.children[index].innerHTML=`<a href="${esc(row[c.key])}" target="_blank" rel="noopener noreferrer">Mở link ↗</a>`;if(c.key==='product'&&row.product)tr.children[index].textContent=this.status.products.find(p=>p.id===row.product)?.name||row.product;});});
  this.host.querySelectorAll('[data-fb-drill]').forEach(b=>b.onclick=()=>{if(cfg.drill==='campaign'){this.campaign=b.dataset.fbDrill;this.adset=null;this.tab='adsets';}else{this.adset=b.dataset.fbDrill;this.tab='ads';}this.sort=null;this.query='';$('fb-search').value='';this.render();});
  this.host.querySelectorAll('[data-fb-content]').forEach(b=>b.onclick=()=>{const item=this.report.content.find(c=>c.id===b.dataset.fbContent);this.editContent=item;for(const [id,key]of [['page','pageId'],['date','scheduledDate'],['title','title'],['status','status'],['post','postId']]){$('fb-content-'+id).value=item[key]||'';$('fb-content-'+id).dispatchEvent(new Event('change'));}$('fb-content-title').focus();});
 }
 drawTrend(){
  const root=this.host.querySelector('#fb-trend-chart'),groups=Object.groupBy(this.report.trend,r=>r.currency);
  root.innerHTML=Object.entries(groups).map(([currency,rows])=>{const max=Math.max(1,...rows.map(r=>r.spend||0)),x=i=>35+i/Math.max(1,rows.length-1)*590,y=v=>155-(v||0)/max*125,path=rows.map((r,i)=>(i?'L':'M')+x(i)+','+y(r.spend)).join(' ');return `<article class="card fb-trend-panel"><h3>Chi nền tảng · ${esc(currency)}</h3><svg viewBox="0 0 660 190" role="img" aria-label="Chi quảng cáo Facebook theo ngày, ${esc(currency)}"><line x1="35" y1="155" x2="625" y2="155" stroke="#eadfe5"/><path d="${path}" fill="none" stroke="#762333" stroke-width="2.5"/>${rows.map((r,i)=>`<circle cx="${x(i)}" cy="${y(r.spend)}" r="3" fill="#762333"><title>${esc(r.date)} · ${esc(money(r.spend,r))} · ${num(r.linkClicks)} link click</title></circle>`).join('')}<text x="35" y="180" fill="#9a8790" font-size="10">${esc(rows[0]?.date)}</text><text x="625" y="180" text-anchor="end" fill="#9a8790" font-size="10">${esc(rows.at(-1)?.date)}</text><text x="35" y="15" fill="#9a8790" font-size="10">${esc(num(max))} ${esc(currency)}</text></svg></article>`;}).join('');
 }
 poll(delay=2000){
  if(this.timer||!this.visible)return;
  this.timer=setTimeout(async()=>{this.timer=null;if(!this.visible)return;try{await this.refreshStatus(true);if(!this.status.jobs.some(j=>['running','queued'].includes(j.status)))await this.loadReport(false);}catch(e){this.message(e.message,true);}},delay);
 }
}
