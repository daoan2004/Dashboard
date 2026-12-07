import {randomUUID} from 'node:crypto';
import {FacebookStore} from './store.mjs';
import {FacebookGraph} from './graph.mjs';
import {range,mappingFor,buildFacebookReport} from './report.mjs';
import {ConnectorError,fail,numericId,validDate} from '../connectors/security.mjs';
import {AuthError} from '../auth/service.mjs';
import {ROLE_POLICY,allows} from '../auth/policy.mjs';
import {audit} from '../auth/store.mjs';

const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
async function json(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'JSON_REQUIRED','Yêu cầu JSON.');let text='';for await(const c of req){text+=c;if(Buffer.byteLength(text)>1048576)fail(413,'BODY_TOO_LARGE','Tối đa 1 MB mỗi lần import.');}try{const b=JSON.parse(text);if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{fail(400,'INVALID_JSON','JSON không hợp lệ.');}}
const safeError=e=>({code:e instanceof ConnectorError?e.code:'SYNC_FAILED',message:e instanceof ConnectorError?e.message:'Không đồng bộ được. Kiểm tra cấu hình/quyền API hoặc kho dữ liệu.'});
const mergeRanges=ranges=>{const sorted=ranges.sort((a,b)=>a.start.localeCompare(b.start)),out=[];for(const r of sorted){const last=out.at(-1);if(last&&Date.parse(r.start)<=Date.parse(last.end)+86400000)last.end=r.end>last.end?r.end:last.end;else out.push({...r});}return out;};
const moneyFields=['inboxStarts','internalResults','qualified','closed','revenue','reconciledRevenue','marketingCost'];

export function createFacebookService({auth,connections,products,store=new FacebookStore(),graph=new FacebookGraph(connections.client),clock=()=>Date.now()}={}){
  let active=null,discovering=false;const tasks=new Map();
  const record=(actor,action,target,details={})=>auth.store.change(data=>audit(data,actor,action,target,details));
  async function discover(actor){
    if(discovering||active)fail(409,'SYNC_BUSY','Đang đọc Facebook; chờ tác vụ hiện tại hoàn tất.');discovering=true;
    try{
      const token=await connections.tokenFor('meta'),result=await graph.discover(token);
      await store.change(s=>{s.assets.accounts=result.accounts;if(result.pages!==null)s.assets.pages=result.pages;s.assets.discoveredAt=new Date(clock()).toISOString();s.assets.warnings=result.warnings;});
      await record(actor,'facebook.assets.discovered','meta');return {accounts:result.accounts.length,pages:result.pages?.length??null,warnings:result.warnings};
    }finally{discovering=false;}
  }
  async function startJob(input,actor){
    const dates=range(input);if(active||discovering)fail(409,'SYNC_BUSY','Một tác vụ Facebook đang chạy.');
    const state=await store.read();
    // Readiness check before accepting a job, without sending a token to the browser.
    await connections.tokenFor('meta');
    const select=(key)=>{
      const ids=input[key]??state.mappings.filter(m=>m.kind===(key==='accounts'?'account':'page')&&m.enabled).map(m=>m.id);
      if(!Array.isArray(ids)||ids.length>50||ids.some(id=>typeof id!=='string'||!state.assets[key].some(a=>a.id===id)))fail(400,'INVALID_ASSET','Chọn tài sản đã được phát hiện, tối đa 50 mỗi loại.');return [...new Set(ids)];
    };
    const accounts=select('accounts'),pages=select('pages');if(!accounts.length&&!pages.length)fail(400,'NO_ASSETS','Gán sản phẩm và bật đồng bộ ít nhất một tài khoản hoặc Page.');
    // Set the lock before another request can accept a concurrent job.
    if(active||discovering)fail(409,'SYNC_BUSY','Một tác vụ Facebook đang chạy.');
    const job={id:randomUUID(),status:'queued',...dates,accounts,pages,createdAt:new Date(clock()).toISOString(),actorId:actor?.id||null,progress:'Đang chuẩn bị',completed:0,total:accounts.length+pages.length,errors:[]};
    active=job;
    try{await store.change(s=>s.jobs.push(job));await record(actor,'facebook.sync.started',job.id,{...dates,accounts:accounts.length,pages:pages.length});}
    catch(e){active=null;throw e;}
    const task=run(job).finally(()=>{tasks.delete(job.id);if(active?.id===job.id)active=null;});tasks.set(job.id,task);task.catch(()=>{});return structuredClone(job);
  }
  async function run(job){
    try{
      job.status='running';await store.change(s=>Object.assign(s.jobs.find(j=>j.id===job.id),job));
      for(const [kind,ids]of [['account',job.accounts],['page',job.pages]])for(const id of ids){
        if(job.cancel)throw new ConnectorError(409,'CANCELLED','Đã dừng tác vụ.');
        job.progress=(kind==='account'?'TKQC ':'Page ')+id;
        try{
          const token=await connections.tokenFor('meta');
          const progress=text=>{if(job.cancel)throw new ConnectorError(409,'CANCELLED','Đã dừng tác vụ.');job.progress=text;};
          const snapshot=await graph[kind](token,id,job.start,job.end,progress);
          if(job.cancel)throw new ConnectorError(409,'CANCELLED','Đã dừng tác vụ.');
          await store.change(s=>{
            const section=kind==='account'?'ads':'pages',old=s[section][id];
            snapshot.coverage=mergeRanges([...(old?.coverage||[]),{start:job.start,end:job.end}]);snapshot.syncedAt=new Date(clock()).toISOString();
            if(kind==='account'){snapshot.rows=[...(old?.rows||[]).filter(r=>r.date<job.start||r.date>job.end),...snapshot.rows];snapshot.uniqueMetrics=[...(old?.uniqueMetrics||[]).filter(r=>r.end<job.start||r.start>job.end),...snapshot.uniqueMetrics||[]];}
            else{snapshot.metrics=[...(old?.metrics||[]).filter(r=>r.date<job.start||r.date>job.end),...snapshot.metrics];snapshot.posts=[...(old?.posts||[]).filter(p=>p.date<job.start||p.date>job.end),...snapshot.posts];}
            s[section][id]=snapshot;
          });
        }catch(error){if(error.code==='CANCELLED')throw error;job.errors.push({kind,id,...safeError(error)});if(['REAUTHORIZE_REQUIRED','NOT_CONNECTED','RATE_LIMITED','VAULT_DECRYPT_FAILED'].includes(error.code))throw error;}
        job.completed++;await store.change(s=>Object.assign(s.jobs.find(j=>j.id===job.id),job));
      }
      job.status=job.errors.length?'partial':'completed';job.progress='Đồng bộ hoàn tất';
    }catch(error){job.status=error.code==='CANCELLED'?'cancelled':'failed';job.error=safeError(error).message;}
    finally{job.finishedAt=new Date(clock()).toISOString();try{await store.change(s=>Object.assign(s.jobs.find(j=>j.id===job.id),job));}catch{job.status='failed';job.error='Không lưu được trạng thái đồng bộ.';}}
  }
  async function status(user){
    const state=await store.read(),admin=ROLE_POLICY[user.role].manageConnections;
    const meta=connections.config.meta;let connected=false,tokenError=null;try{connected=!!await connections.tokenFor('meta');}catch(e){tokenError=safeError(e);}
    const result={dataMode:'live',connected,permissions:ROLE_POLICY[user.role],version:meta.version,configured:!!(meta.id&&meta.secret),tokenError,products:products().filter(p=>allows(user.products,p.id)),lastDiscovery:state.assets.discoveredAt||null};
    result.canManageContent=['admin','leader','social'].includes(user.role);
    result.contentPages=state.assets.pages.filter(p=>{const m=mappingFor(state,'page',p.id);return allows(user.channels,p.id)&&(m?.product?allows(user.products,m.product):user.products.includes('*'))&&(!ROLE_POLICY[user.role].stream||m?.stream===ROLE_POLICY[user.role].stream);}).map(p=>({id:p.id,name:p.name}));
    if(!ROLE_POLICY[user.role].platformTabs.includes('posts'))result.contentPages=[];
    if(admin)Object.assign(result,{assets:state.assets,mappings:state.mappings,campaignCatalog:Object.values(state.ads).flatMap(a=>a.campaigns.map(c=>({...c,accountId:a.account.id,accountName:a.account.name}))),actionTypes:[...new Set(Object.values(state.ads).flatMap(a=>a.rows.flatMap(r=>Object.keys(r.actions))))].sort(),jobs:state.jobs.slice(-20).reverse().map(j=>j.id===active?.id?structuredClone(active):j),schedule:state.schedule,missing:[...(!meta.id?['META_APP_ID']:[]),...(!meta.secret?['META_APP_SECRET']:[]),...(!connected?['META_ACCESS_TOKEN hoặc OAuth']:[])]});
    return result;
  }
  async function mapping(body,actor){
    const {kind,id}=body;if(!['account','page','campaign'].includes(kind)||typeof id!=='string')fail(400,'INVALID_ASSET','Tài sản không hợp lệ.');numericId(id);
    await store.change(s=>{
      const exists=kind==='campaign'?Object.values(s.ads).some(a=>a.campaigns.some(c=>c.id===id)):s.assets[kind==='page'?'pages':'accounts'].some(a=>a.id===id);
      if(!exists)fail(400,'ASSET_NOT_FOUND','Phát hiện/đồng bộ tài sản trước khi gán.');
      if(body.product!==null&&!products().some(p=>p.id===body.product))fail(400,'INVALID_PRODUCT','Chọn sản phẩm hợp lệ.');
      if(!['Ads','Social'].includes(body.stream)||typeof body.enabled!=='boolean')fail(400,'INVALID_MAPPING','Chọn luồng và trạng thái hợp lệ.');
      for(const key of ['owner','funnel','funnelType','resultAction','valueAction','namePrefix'])if(body[key]!=null&&(typeof body[key]!=='string'||body[key].length>150))fail(400,'INVALID_MAPPING','Nhãn tối đa 150 ký tự.');
      for(const key of ['taxRate','feeRate'])if(body[key]!=null&&(typeof body[key]!=='number'||!Number.isFinite(body[key])||body[key]<0||body[key]>1))fail(400,'INVALID_RATE','Thuế/phí nhập tỷ lệ từ 0 đến 1.');
      const value={kind,id,product:body.product,stream:body.stream,enabled:body.enabled,owner:body.owner||null,funnel:body.funnel||null,funnelType:body.funnelType||null,namePrefix:body.namePrefix||null,resultAction:body.resultAction||null,valueAction:body.valueAction||'purchase',taxRate:body.taxRate??null,feeRate:body.feeRate??null,updatedAt:new Date(clock()).toISOString()};
      const old=s.mappings.findIndex(m=>m.kind===kind&&m.id===id);if(old<0)s.mappings.push(value);else s.mappings[old]=value;
    });await record(actor,'facebook.mapping.updated',kind+':'+id);return {saved:true};
  }
  async function outcomes(body,actor){
    if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>5000)fail(400,'INVALID_IMPORT','Import từ 1 đến 5.000 dòng mỗi lần.');
    const rows=body.rows.map(o=>{
      if(!o||typeof o!=='object'||Array.isArray(o))fail(400,'INVALID_IMPORT','Mỗi dòng cần là một đối tượng dữ liệu.');
      if(!['ad','post'].includes(o.kind)||typeof o.id!=='string'||!/^\d+(?:_\d+)?$/.test(o.id)||o.id.length>70)fail(400,'INVALID_SOURCE','Mỗi dòng cần kind ad/post và ID nguồn hợp lệ.');
      validDate(o.date);if(!/^[A-Z]{3}$/.test(o.currency||''))fail(400,'INVALID_CURRENCY','currency cần mã tiền tệ 3 chữ in hoa.');
      if(o.publisher!=null&&!['facebook','instagram','messenger','audience_network','threads','unknown'].includes(o.publisher))fail(400,'INVALID_PUBLISHER','publisher không hợp lệ.');
      const row={kind:o.kind,id:o.id,date:o.date,currency:o.currency,publisher:o.publisher||null};
      for(const key of moneyFields){const val=o[key]??null;if(val!==null&&(typeof val!=='number'||!Number.isFinite(val)||val<0||val>1e15||(['inboxStarts','internalResults','qualified','closed'].includes(key)&&!Number.isInteger(val))))fail(400,'INVALID_METRIC','Chỉ số phải là số không âm; số khách phải nguyên.');row[key]=val;}
      if(row.kind==='ad'&&row.marketingCost!==null)fail(400,'INVALID_COST_SOURCE','marketingCost chỉ dùng cho bài đăng. Chi Ads lấy từ Meta và thuế/phí đã khai báo.');
      if(row.qualified!=null&&row.internalResults!=null&&row.qualified>row.internalResults||row.closed!=null&&row.internalResults!=null&&row.closed>row.internalResults)fail(400,'INCONSISTENT_OUTCOME','Khách đủ điều kiện/chốt không vượt kết quả nội bộ.');return row;
    });
    const key=o=>[o.kind,o.id,o.date,o.currency,o.publisher||'all'].join('|');
    if(new Set(rows.map(key)).size!==rows.length)fail(400,'DUPLICATE_IMPORT','Có dòng trùng khóa trong file; gộp lại trước khi import.');
    await store.change(s=>{
      for(const o of rows){
        const known=o.kind==='ad'?Object.values(s.ads).some(a=>a.account.currency===o.currency&&(a.ads.some(ad=>ad.id===o.id)||a.rows.some(r=>r.adId===o.id))):Object.values(s.pages).some(p=>p.posts.some(post=>post.id===o.id));
        if(!known)fail(400,'SOURCE_NOT_SYNCED','ID hoặc tiền tệ chưa có trong dữ liệu đã đồng bộ.');
      }
      const merged=new Map(s.outcomes.map(o=>[key(o),o]));for(const o of rows)merged.set(key(o),{...o,importedAt:new Date(clock()).toISOString()});
      const all=[...merged.values()];for(const o of rows)if(all.some(v=>v!==o&&v.kind===o.kind&&v.id===o.id&&v.date===o.date&&v.currency===o.currency&&Boolean(v.publisher)!==Boolean(o.publisher)))fail(400,'OVERLAPPING_IMPORT','Không trộn dòng gộp Meta với dòng tách publisher cho cùng nguồn/ngày.');
      s.outcomes=all;
    });await record(actor,'facebook.outcomes.imported','meta',{count:rows.length});return {imported:rows.length,mode:'upsert',note:'Cùng kind/id/ngày/tiền tệ/publisher sẽ thay thế, không cộng lặp.'};
  }
  async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/facebook'))return false;
    try{
      const user=await auth.principal(req);if(!ROLE_POLICY[user.role].views.includes('facebook'))throw new AuthError(403,'FORBIDDEN','Bạn không có quyền xem Facebook.');
      const path=url.pathname.slice('/api/facebook'.length);
      if(req.method==='GET'&&path==='/status'){send(res,200,await status(user));return true;}
      if(req.method==='GET'&&path==='/report'){send(res,200,buildFacebookReport(await store.read(),Object.fromEntries(url.searchParams),user));return true;}
      if(req.method==='POST'&&path==='/export'){
        auth.csrf(req);if(!ROLE_POLICY[user.role].canExport)throw new AuthError(403,'FORBIDDEN','Bạn không có quyền xuất báo cáo.');
        const body=await json(req),r=buildFacebookReport(await store.read(),body,user),table=body.table||'campaigns';
        if(!['campaigns','adsets','ads','accounts','pages','posts','channelPerformance','content','trend','currencies','products'].includes(table))fail(400,'INVALID_TABLE','Bảng không hợp lệ.');
        let data=table==='products'?r.breakdowns.product:r[table];
        if(table==='posts')data=data.map(p=>({...p,mediaViews:p.insights.post_media_view??null,uniqueViewers:p.insights.post_total_media_view_unique??null,clicks:p.insights.post_clicks??null,paidPerformance:JSON.stringify(p.paidPerformance),mediaViewBreakdown:JSON.stringify(p.mediaViewBreakdown||[])}));
        if(table==='adsets')data=data.map(s=>({...s,targeting:JSON.stringify(s.targeting||{})}));
        if(body.search){if(typeof body.search!=='string'||body.search.length>500)fail(400,'INVALID_SEARCH','Tìm kiếm tối đa 500 ký tự.');const needle=body.search.toLocaleLowerCase('vi');data=data.filter(row=>Object.values(row).some(v=>typeof v!=='object'&&String(v??'').toLocaleLowerCase('vi').includes(needle)));}
        const keys=[...new Set(data.flatMap(row=>Object.keys(row).filter(k=>row[k]===null||['string','number','boolean'].includes(typeof row[k]))))];
        const escape=v=>{let text=String(v??'');if(/^[\s]*[=+@\-]|^[\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
        const csv='\ufeff'+[keys,...data.map(row=>keys.map(k=>row[k]))].map(row=>row.map(escape).join(',')).join('\r\n');
        await record(user,'facebook.report.exported',table);send(res,200,{filename:`Facebook-${table}-${r.scope.start}-${r.scope.end}.csv`,csv});return true;
      }
      if(req.method==='POST'&&path==='/content'){
        auth.csrf(req);if(!['admin','leader','social'].includes(user.role))throw new AuthError(403,'FORBIDDEN','Bạn không được chỉnh lịch nội dung.');
        const b=await json(req);validDate(b.scheduledDate);
        if(typeof b.title!=='string'||!b.title.trim()||b.title.length>1000||!['idea','production','review','published','archived'].includes(b.status))fail(400,'INVALID_CONTENT','Nhập tiêu đề tối đa 1.000 ký tự và trạng thái hợp lệ.');
        const s=await status(user);if(!s.contentPages.some(p=>p.id===b.pageId))throw new AuthError(403,'PAGE_FORBIDDEN','Page ngoài phạm vi được giao.');
        const item=await store.change(state=>{
          state.content||=[];const old=b.id?state.content.find(c=>c.id===b.id):null;
          if(b.id&&!old)fail(404,'CONTENT_NOT_FOUND','Không tìm thấy kế hoạch.');
          if(old&&!s.contentPages.some(p=>p.id===old.pageId))throw new AuthError(403,'PAGE_FORBIDDEN','Nội dung ngoài phạm vi được giao.');
          if(old&&old.version!==b.version)fail(409,'CONTENT_CHANGED','Nội dung vừa được sửa. Tải lại trước khi lưu.');
          if(b.status==='published'&&!state.pages[b.pageId]?.posts.some(p=>p.id===b.postId))fail(400,'POST_NOT_SYNCED','Trạng thái Đã đăng cần ID bài đã đồng bộ thuộc Page.');
          const value={id:old?.id||randomUUID(),pageId:b.pageId,title:b.title.trim(),scheduledDate:b.scheduledDate,status:b.status,postId:b.status==='published'?b.postId:null,owner:old?.owner||user.name,version:(old?.version||0)+1,createdBy:old?.createdBy||user.id,updatedAt:new Date(clock()).toISOString()};
          if(old)Object.assign(old,value);else state.content.push(value);return value;
        });await record(user,'facebook.content.saved',item.id);send(res,200,{item});return true;
      }
      await auth.requirePermission(req,'manageConnections');
      if(req.method!=='GET')auth.csrf(req);
      if(req.method==='POST'&&path==='/discover'){send(res,200,await discover(user));return true;}
      if(req.method==='POST'&&path==='/mapping'){send(res,200,await mapping(await json(req),user));return true;}
      if(req.method==='POST'&&path==='/sync'){send(res,202,await startJob(await json(req),user));return true;}
      if(req.method==='POST'&&path==='/outcomes'){send(res,200,await outcomes(await json(req),user));return true;}
      if(req.method==='POST'&&path==='/cancel'){const body=await json(req);if(active?.id!==body.id)fail(404,'NO_ACTIVE_JOB','Không có tác vụ đang chạy.');active.cancel=true;send(res,200,{cancelling:true});return true;}
      if(req.method==='POST'&&path==='/schedule'){
        const b=await json(req);if(typeof b.enabled!=='boolean'||!Number.isInteger(b.intervalMinutes)||b.intervalMinutes<15||b.intervalMinutes>10080||!Number.isInteger(b.lookbackDays)||b.lookbackDays<1||b.lookbackDays>31)fail(400,'INVALID_SCHEDULE','Chu kỳ 15–10.080 phút; đọc lại 1–31 ngày.');
        await store.change(s=>Object.assign(s.schedule,{enabled:b.enabled,intervalMinutes:b.intervalMinutes,lookbackDays:b.lookbackDays}));await record(user,'facebook.schedule.updated','meta');send(res,200,{saved:true});return true;
      }
      fail(404,'NOT_FOUND','Không có API Facebook này.');
    }catch(e){const known=e instanceof ConnectorError||e instanceof AuthError;send(res,known?e.status:500,{error:{code:known?e.code:'FACEBOOK_FAILED',message:known?e.message:'Không xử lý được dữ liệu Facebook. Kiểm tra kho dữ liệu và cấu hình.'}});return true;}
  }
  let ticking=false;
  async function tick(){
    if(ticking||active||discovering)return;ticking=true;
    try{const s=await store.read(),cfg=s.schedule;if(!cfg.enabled||cfg.lastStartedAt&&clock()-Date.parse(cfg.lastStartedAt)<cfg.intervalMinutes*60000)return;
      await store.change(v=>v.schedule.lastStartedAt=new Date(clock()).toISOString());const end=new Date(clock()).toISOString().slice(0,10),start=new Date(clock()-(cfg.lookbackDays-1)*86400000).toISOString().slice(0,10);await startJob({start,end},null);await store.change(v=>v.schedule.lastError=null);
    }catch(error){try{await store.change(s=>s.schedule.lastError={...safeError(error),at:new Date(clock()).toISOString()});}catch{}}finally{ticking=false;}
  }
  const timer=setInterval(tick,60000);timer.unref();
  return {handle,store,discover,startJob,status,mapping,outcomes,tick,catalog:()=>store.catalog(),ready:store.ready,stop:()=>clearInterval(timer),drain:()=>Promise.allSettled([...tasks.values()])};
}
