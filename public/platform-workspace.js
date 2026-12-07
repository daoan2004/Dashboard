import {approveExport} from './auth-client.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>n==null?'—':Math.round(n).toLocaleString('vi-VN');
const money=n=>n==null?'—':number(n)+' ₫';
const compact=n=>n==null?'—':Math.abs(n)>=1e6?(n/1e6).toLocaleString('vi-VN',{maximumFractionDigits:1})+' tr':money(n);
const percent=n=>n==null?'—':(n*100).toFixed(2)+'%';
const multiple=n=>n==null?'—':n.toFixed(2)+'x';
const results=r=>Object.entries(r.resultsByType||{}).map(([k,v])=>number(v)+' '+k).join(' · ')||'—';
const metric=(key,label,fmt=money)=>({key,label,fmt,numeric:true});
const spend=metric('spend','Chi nền tảng'),real=metric('real','Thực chi'),closed=metric('clo','Khách chốt',number);
const result={key:'res',label:'Kết quả nội bộ',numeric:true,fmt:(_,r)=>results(r)};
const cpr=metric('cpr','CPR nội bộ'),cac=metric('cac','CAC'),roas=metric('roas','ROAS tạm tính',multiple);
const totalRows=rows=>{
  const t={resultsByType:{}};
  for(const row of rows){
    for(const [key,val]of Object.entries(row))if(typeof val==='number')t[key]=(t[key]||0)+val;
    for(const [key,val]of Object.entries(row.resultsByType||{}))t.resultsByType[key]=(t.resultsByType[key]||0)+val;
  }
  return {...t,cpr:Object.keys(t.resultsByType).length===1&&t.res?t.real/t.res:null,cac:t.clo?t.real/t.clo:null,
    roas:t.real?t.rev/t.real:null,roasRec:t.realRec?t.revRec/t.realRec:null,ctr:t.imp?t.clk/t.imp:null,cpc:t.clk?t.spend/t.clk:null,cpm:t.imp?t.spend/t.imp*1000:null};
};
export class PlatformWorkspace {
  constructor(host){this.host=host;this.signature='';this.tab='campaigns';this.campaign=null;this.adset=null;this.query='';this.sort=null;}
  render(report){
    this.report=report;this.data=report.platformDetail;
    const signature=JSON.stringify(report.scope);
    if(signature!==this.signature){this.signature=signature;this.campaign=null;this.adset=null;this.query='';this.sort=null;this.tab=report.permissions?.platformTabs[0]||(report.scope.role==='bod'?'products':'campaigns');}
    this.draw();
  }
  config(){
    const d=this.data,meta=this.report.scope.platform==='Meta';
    if(this.tab==='products')return {title:'Hiệu quả theo sản phẩm',rows:this.report.products,cols:[{key:'name',label:'Sản phẩm'},real,result,closed,cac,metric('revRec','DT đã đối soát'),metric('roasRec','ROAS đã đối soát',multiple),roas]};
    if(this.tab==='channels')return {title:'Kênh & hiệu quả chuyển đổi',note:'Follower lấy tại cuối kỳ; view và tương tác là chỉ số trong kỳ. Chuyển đổi chỉ tính đúng sản phẩm được gán cho kênh; số không gán được chưa phân bổ vào kênh.',rows:d.channels,cols:[{key:'name',label:meta?'Facebook Page':'Tài khoản TikTok'},{key:'product',label:'Sản phẩm'},{key:'stream',label:'Luồng'},metric('followers','Follower cuối kỳ',number),metric('newFollowers','Follower mới',number),metric('views','View',number),metric('engagement','Tương tác',number),real,result,closed,cac]};
    if(this.tab==='accounts')return {title:'Tài khoản quảng cáo',rows:d.accountRows,cols:[{key:'name',label:'TKQC'},{key:'owner',label:'Phụ trách'},{key:'stream',label:'Luồng'},{key:'status',label:'Trạng thái'},{key:'pay',label:'Thanh toán'},spend,real,result,cpr,closed]};
    if(this.tab==='posts')return {title:'Hiệu suất bài đăng',note:'Lọc theo ngày xuất bản. View/tương tác/click là số lũy kế mô phỏng của bài, không phải số phát sinh trong kỳ và chưa nối với số chuyển đổi CRM.',rows:d.posts,cols:[{key:'title',label:'Nội dung'},{key:'channelName',label:'Kênh'},{key:'date',label:'Ngày đăng'},{key:'format',label:'Định dạng'},{key:'status',label:'Trạng thái'},metric('views','View lũy kế',number),metric('engagement','Tương tác lũy kế',number),metric('clicks','Click lũy kế',number)]};
    if(this.tab==='campaigns')return {title:'Chiến dịch quảng cáo',drill:'campaign',rows:d.campaigns,cols:[{key:'name',label:'Campaign'},{key:'status',label:'Trạng thái'},{key:'account',label:'TKQC'},{key:'product',label:'Sản phẩm'},{key:'funnelName',label:'Phễu đích'},metric('budget','Ngân sách/ngày (mẫu)'),spend,real,result,cpr,closed,cac,roas]};
    if(this.tab==='adsets')return {title:meta?'Nhóm quảng cáo · Adset':'Nhóm quảng cáo · Adgroup',drill:'adset',rows:d.adsets.filter(s=>!this.campaign||s.campaign===this.campaign),cols:[{key:'name',label:meta?'Adset':'Adgroup'},{key:'placement',label:'Vị trí (mẫu)'},{key:'bid',label:'Giá thầu'},spend,real,metric('imp','Hiển thị',number),metric('ctr','CTR',percent),result,cpr,closed]};
    return {title:'Quảng cáo & creative',rows:d.ads.filter(a=>(!this.campaign||a.campaign===this.campaign)&&(!this.adset||a.adset===this.adset)),cols:[{key:'name',label:'Quảng cáo'},{key:'creative',label:'Creative ID'},{key:'format',label:'Định dạng'},spend,real,metric('imp','Hiển thị',number),metric('clk','Click',number),metric('ctr','CTR',percent),metric('cpc','CPC'),metric('cpm','CPM'),result,cpr,closed,cac]};
  }
  draw(){
    const d=this.data;if(!d)return;
    const meta=this.report.scope.platform==='Meta',bod=this.report.scope.role==='bod',t=d.paidTotal;
    const tabs=(bod?[['products','Tổng hợp sản phẩm'],['channels','Kênh']]:[['campaigns','Chiến dịch'],['adsets',meta?'Nhóm quảng cáo · Adset':'Nhóm quảng cáo · Adgroup'],['ads','Quảng cáo'],['accounts','Tài khoản'],['channels',meta?'Page & Kênh':'Kênh TikTok'],['posts','Bài đăng']]).filter(([key])=>!this.report.permissions||this.report.permissions.platformTabs.includes(key));
    const mixed=Object.keys(t.resultsByType).length>1;
    this.host.innerHTML=`<div class="platform-hero ${meta?'facebook':'tiktok'}"><span class="platform-logo">${meta?'f':'♪'}</span><div><span class="platform-eyebrow">KHÔNG GIAN NỀN TẢNG</span><h2>${d.name}</h2><p>${meta?'Dữ liệu Meta trong demo, chưa tách placement Facebook / Instagram.':'Theo dõi quảng cáo, tài khoản và nội dung TikTok.'}</p></div><span class="platform-source"><i></i>Dữ liệu mẫu · chưa kết nối API</span></div>
      <div class="kpis platform-kpis">${[['Chi nền tảng',compact(t.spend),'Quảng cáo trả phí'],['Kết quả nội bộ',mixed?'Nhiều loại KQ':number(t.res),esc(results(t))],['Khách chốt',number(t.clo),'Từ quảng cáo · dữ liệu mô phỏng'],['ROAS tạm tính',multiple(t.roas),'DT tạm tính / thực chi']].map(([label,value,note])=>`<article class="kpi"><div class="kpi-top">${label}</div><div class="kpi-value ${label==='Kết quả nội bộ'&&mixed?'mixed-result':''}">${value}</div><div class="kpi-bottom">${note}</div></article>`).join('')}</div>
      <div class="platform-tabs" role="tablist" aria-label="Báo cáo ${d.name}">${tabs.map(([key,label])=>`<button type="button" role="tab" aria-controls="platform-panel" aria-selected="${this.tab===key}" tabindex="${this.tab===key?0:-1}" data-ptab="${key}">${label}</button>`).join('')}</div>
      <article class="card platform-table-card" id="platform-panel" role="tabpanel"><div class="card-heading"><div><h2 id="platform-table-title"></h2><p>Báo cáo chỉ đọc · ${this.report.scope.start} → ${this.report.scope.end} · GMT+7 · VND</p></div><button class="btn secondary" data-platform-csv>↓ Xuất CSV</button></div>
      <div class="platform-tools"><div class="platform-breadcrumb"></div><label class="platform-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Tìm trong bảng nền tảng" placeholder="Tìm trong bảng…" value="${esc(this.query)}"></label></div><div class="table-wrap platform-table"></div><p class="table-note" id="platform-note"></p></article>`;
    this.host.querySelectorAll('[data-ptab]').forEach(button=>{
      button.onclick=()=>{this.tab=button.dataset.ptab;this.query='';this.sort=null;this.draw();};
      button.onkeydown=event=>{
        const list=[...this.host.querySelectorAll('[data-ptab]')],index=list.indexOf(button);
        if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
          event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowRight'?1:-1)+list.length)%list.length;
          list[next].click();this.host.querySelector(`[data-ptab="${list[next].dataset.ptab}"]`).focus();
        }
      };
    });
    this.host.querySelector('input[type=search]').oninput=event=>{this.query=event.target.value;this.drawTable();};
    this.host.querySelector('[data-platform-csv]').onclick=()=>this.exportCSV();
    this.host.querySelector('[data-platform-csv]').hidden=this.report.permissions?.canExport===false;
    this.drawTable();
  }
  drawTable(){
    const cfg=this.config(),needle=this.query.toLocaleLowerCase('vi');
    this.cols=cfg.cols;this.rows=cfg.rows.filter(row=>!needle||cfg.cols.some(c=>String(row[c.key]??'').toLocaleLowerCase('vi').includes(needle)));
    if(this.sort){const {key,dir}=this.sort;this.rows.sort((a,b)=>{
      const x=a[key],y=b[key];if(x==null)return y==null?0:1;if(y==null)return -1;
      return(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'vi'))*dir;
    });}
    const fmt=(c,r)=>c.fmt?c.fmt(r[c.key],r):r[c.key]??'—';
    const total=totalRows(this.rows);
    this.host.querySelector('#platform-table-title').textContent=cfg.title;
    this.host.querySelector('#platform-note').textContent=cfg.note||'CPR/CAC/CTR/CPC/CPM được tính lại từ tổng; kết quả khác loại không gộp CPR. Dữ liệu mẫu chưa có cột kết quả nền tảng báo độc lập.';
    const campaign=this.data.campaigns.find(c=>c.id===this.campaign),adset=this.data.adsets.find(s=>s.id===this.adset);
    this.host.querySelector('.platform-breadcrumb').innerHTML=`<span>${this.rows.length} dòng</span>${campaign?`<button class="platform-chip" data-reset-campaign>${esc(campaign.name)} ×</button>`:''}${adset?`<button class="platform-chip" data-reset-adset>${esc(adset.name)} ×</button>`:''}`;
    const reset=this.host.querySelector('[data-reset-campaign]');if(reset)reset.onclick=()=>{this.campaign=null;this.adset=null;this.drawTable();};
    const resetSet=this.host.querySelector('[data-reset-adset]');if(resetSet)resetSet.onclick=()=>{this.adset=null;this.drawTable();};
    this.host.querySelector('.platform-table').innerHTML=`<table><thead><tr>${cfg.cols.map(c=>`<th scope="col" aria-sort="${this.sort?.key===c.key?(this.sort.dir>0?'ascending':'descending'):'none'}"><button data-sort="${c.key}">${esc(c.label)} <span>${this.sort?.key===c.key?(this.sort.dir>0?'↑':'↓'):'↕'}</span></button></th>`).join('')}</tr><tr class="platform-total">${cfg.cols.map((c,i)=>`<td>${i===0?'Tổng · '+this.rows.length+' dòng':c.numeric?esc(fmt(c,total)):''}</td>`).join('')}</tr></thead><tbody>${this.rows.map(row=>`<tr>${cfg.cols.map((c,i)=>`<td>${i===0&&cfg.drill?`<button class="platform-row-link" data-drill="${esc(row.id)}">${esc(fmt(c,row))}<span>↗</span></button>`:c.key==='status'?`<span class="status ${['Bật','Hoạt động','Đã đăng','Bình thường'].includes(row.status)?'proven':'stopped'}">${esc(fmt(c,row))}</span>`:esc(fmt(c,row))}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${cfg.cols.length}" class="empty">Không có dữ liệu trong phạm vi đang chọn.</td></tr>`}</tbody></table>`;
    this.host.querySelectorAll('[data-sort]').forEach(button=>button.onclick=()=>{this.sort={key:button.dataset.sort,dir:this.sort?.key===button.dataset.sort?-this.sort.dir:-1};this.drawTable();});
    this.host.querySelectorAll('[data-drill]').forEach(button=>button.onclick=()=>{
      if(cfg.drill==='campaign'){this.campaign=button.dataset.drill;this.adset=null;this.tab='adsets';}
      else{this.adset=button.dataset.drill;this.tab='ads';}
      this.query='';this.sort=null;this.draw();
    });
  }
  async exportCSV(){
    if(this.report.permissions?.canExport===false)return;
    try{await approveExport(this.report.scope.platform==='Meta'?'facebook':'tiktok','csv');}catch(error){this.host.querySelector('#platform-note').textContent=error.message;return;}
    const fmt=(c,row)=>c.fmt?c.fmt(row[c.key],row):row[c.key]??'';
    const total=totalRows(this.rows);
    const lines=[this.cols.map(c=>c.label),this.cols.map((c,i)=>i===0?'Tổng '+this.rows.length+' dòng':c.numeric?fmt(c,total):''),...this.rows.map(r=>this.cols.map(c=>fmt(c,r)))];
    const csv='\ufeff'+lines.map(line=>line.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=`${this.report.scope.platform}-${this.tab}-${this.report.scope.start}-${this.report.scope.end}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}
