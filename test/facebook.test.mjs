import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from '../server.mjs';
import {FacebookStore,emptyState} from '../facebook/store.mjs';
import {FacebookGraph,windows} from '../facebook/graph.mjs';
import {aggregate,buildFacebookReport} from '../facebook/report.mjs';
import {configFromEnv,ConnectorError} from '../connectors/security.mjs';
import {memoryAuth,bootstrap,headersFor,testPassword} from '../test-support/auth.mjs';
import {hashPassword} from '../auth/service.mjs';

const dates={start:'2025-11-01',end:'2025-11-02'};
const mapping=(kind,id,product='A',stream='Ads')=>({kind,id,product,stream,enabled:true,taxRate:0,feeRate:0,resultAction:'lead',valueAction:'purchase'});
function snapshot(id='100',currency='VND'){
 const rows=[{date:dates.start,accountId:id,campaignId:'101',adsetId:'102',adId:'103',publisher:'facebook',campaignName:'Live campaign',adsetName:'Live adset',adName:'Live ad',spend:100,impressions:1000,clicks:20,linkClicks:10,actions:{lead:2,purchase:1,omni_purchase:1},actionValues:{purchase:300,omni_purchase:300}},{date:dates.start,accountId:id,campaignId:'101',adsetId:'102',adId:'103',publisher:'instagram',spend:50,impressions:500,clicks:10,linkClicks:5,actions:{lead:1},actionValues:{}}];
 return {account:{id,name:'Live account '+id,currency,timezone:'America/Los_Angeles'},campaigns:[{id:'101',name:'Live campaign',status:'ACTIVE'}],adsets:[{id:'102',name:'Live adset',campaignId:'101'}],ads:[{id:'103',name:'Live ad',campaignId:'101',adsetId:'102',creativeId:'104',creativeName:'Creative'}],rows,coverage:[dates],syncedAt:'2025-11-03T01:00:00Z'};
}
function pageSnapshot(){return {profile:{id:'200',name:'Live Page',followers:100,followersAsOf:'2025-11-03T01:00:00Z'},metrics:[{metric:'page_media_view',date:dates.start,value:50},{metric:'page_follows',date:dates.start,value:99},{metric:'page_follows',date:dates.end,value:100},{metric:'page_total_media_view_unique',date:dates.start,value:30}],posts:[{id:'200_201',pageId:'200',date:dates.start,message:'Live post',insights:{post_media_view:12}}],coverage:[dates],warnings:[],syncedAt:'2025-11-03T01:00:00Z'};}
const user={role:'admin',products:['*'],accounts:['*'],channels:['*']};
function state(){const s=emptyState();s.ads['100']=snapshot();s.pages['200']=pageSnapshot();s.assets={accounts:[{id:'100',name:'Live account'}],pages:[{id:'200',name:'Live Page'}]};s.mappings=[mapping('account','100'),mapping('page','200','B','Social')];return s;}

test('Facebook reports preserve currencies, attribution boundaries, missing CRM data and non-additive metrics',()=>{
 const s=state();s.ads['300']=snapshot('300','USD');s.mappings.push(mapping('account','300'));
 const r=buildFacebookReport(s,dates,user);
 assert.equal(r.currencies.length,2);assert.equal(r.currencies[0].spend,150);assert.equal(r.currencies[0].platformResults,3);assert.equal(r.currencies[0].platformRevenue,300);
 assert.equal(r.currencies[0].closed,null);assert.equal(r.currencies[0].revenue,null);assert.equal(r.currencies[0].ctr,15/1500);
 assert.equal(r.pages[0].followers,100);assert.equal(r.pages[0].periodFollowers,100);assert.equal(r.pages[0].views,50);
 assert.equal(r.pages[0].reach,undefined);assert.equal(r.posts[0].insights.post_media_view,12);
 const fb=buildFacebookReport(s,{...dates,publisher:'facebook'},user);assert.equal(fb.currencies[0].spend,100);
 assert.equal(aggregate([{spend:100,resultType:'lead',platformResults:2},{spend:50,resultType:'purchase',platformResults:1}]).platformResults,null);
});

test('Facebook enforces product, account, stream and Page grants and BOD hides detail IDs',()=>{
 const s=state();let r=buildFacebookReport(s,dates,{...user,role:'mb',accounts:['100'],channels:[]});assert.equal(r.currencies[0].spend,150);assert.deepEqual(r.pages,[]);
 r=buildFacebookReport(s,dates,{...user,role:'social',channels:['200']});assert.equal(r.currencies.length,0);assert.equal(r.pages.length,1);
 r=buildFacebookReport(s,dates,{...user,products:['B']});assert.equal(r.campaigns.length,0);assert.equal(r.pages.length,1);
 r=buildFacebookReport(s,dates,{...user,role:'bod'});assert.deepEqual(r.ads,[]);assert.deepEqual(r.accounts,[]);assert.equal(r.pages[0].id,undefined);assert.equal(r.coverage[0].id,undefined);assert.equal(r.breakdowns.creative,undefined);
 for(const role of ['acct','sale'])assert.throws(()=>buildFacebookReport(s,dates,{...user,role}),e=>e.status===403);
 assert.throws(()=>buildFacebookReport(s,{...dates,product:'A'},{...user,products:['B']}),e=>e.code==='PRODUCT_FORBIDDEN');
});

test('Facebook Graph walks cursors without following upstream URLs and serializes rich ad metrics',async()=>{
 const calls=[];const client={meta:async(p,t,q)=>{calls.push({p,q});if(p==='me/adaccounts')return q.after?{data:[{account_id:'2',name:'Second'}]}:{data:[{account_id:'1',name:'First'}],paging:{next:'https://untrusted.invalid/?access_token=secret',cursors:{after:'next'}}};if(p==='me/accounts')throw new ConnectorError(403,'PROVIDER_PERMISSION_DENIED','Denied');return {data:[]};}};
 const graph=new FacebookGraph(client);const result=await graph.discover('TOKEN');assert.equal(result.accounts.length,2);assert.equal(result.pages,null);assert.equal(calls[1].q.after,'next');assert.ok(calls.every(c=>!c.p.startsWith('https')));
 assert.deepEqual(windows('2025-01-01','2025-02-15'),[{start:'2025-01-01',end:'2025-01-31'},{start:'2025-02-01',end:'2025-02-15'}]);
 const loop=new FacebookGraph({meta:async()=>({data:[],paging:{next:'next',cursors:{after:'repeat'}}})});await assert.rejects(loop.collect('me/accounts','token'),e=>e.code==='PAGINATION_INCOMPLETE');
});

test('Page sync isolates unsupported metrics and never persists Page tokens',async()=>{
 const calls=[];const graph=new FacebookGraph({meta:async(p,t,q)=>{
  calls.push({p,t,q});if(p==='me/accounts')return {data:[{id:'200',access_token:'PRIVATE-PAGE-TOKEN'}]};
  if(p==='200')return {id:'200',name:'Page',followers_count:100};
  if(p==='200/published_posts')return {data:[{id:'200_201',message:'Post',created_time:dates.start+'T12:00:00Z',permalink_url:'https://facebook.com/200/posts/201'}]};
  if(q.metric==='page_post_engagements')throw new ConnectorError(502,'PROVIDER_ERROR','Unavailable');
  return {data:[{name:q.metric,values:[{end_time:'2025-11-02T08:00:00Z',value:10}]}]};
 }});
 const data=await graph.page('PRIVATE-USER-TOKEN','200',dates.start,dates.end);
 assert.ok(data.warnings.some(w=>w.area==='page_post_engagements'));assert.ok(data.metrics.some(m=>m.metric==='page_media_view'));assert.equal(data.posts.length,1);
 assert.ok(!JSON.stringify(data).includes('PRIVATE-'));assert.ok(calls.filter(c=>c.p!=='me/accounts').every(c=>c.t==='PRIVATE-PAGE-TOKEN'));
});

test('Ads sync keeps exact-range reach, publisher splits, video and creative details without double-counting actions',async()=>{
 const calls=[];const graph=new FacebookGraph({meta:async(p,t,q)=>{
  calls.push({p,q});if(p==='act_100')return {account_id:'100',name:'Live account',currency:'VND',timezone_name:'Asia/Ho_Chi_Minh'};
  if(p.endsWith('/campaigns'))return {data:[{id:'101',name:'Campaign'}]};if(p.endsWith('/adsets'))return {data:[{id:'102',campaign_id:'101',name:'Adset',targeting:{age_min:18,age_max:50,geo_locations:{countries:['VN']}}}]};
  if(p.endsWith('/ads'))return {data:[{id:'103',campaign_id:'101',adset_id:'102',creative:{id:'104',object_story_spec:{link_data:{link:'javascript:alert(1)'}}}}]};
  if(q.fields.includes('spend'))return {data:[{account_id:'100',campaign_id:'101',adset_id:'102',ad_id:'103',date_start:dates.start,publisher_platform:'facebook',spend:'100',impressions:'1000',clicks:'20',inline_link_clicks:'10',actions:[{action_type:'lead',value:'2'}],action_values:[{action_type:'purchase',value:'500'}],video_play_actions:[{value:'80'}]}]};
  return {data:[{account_id:'100',campaign_id:'101',adset_id:'102',ad_id:'103',publisher_platform:'facebook',reach:'900',frequency:'1.11'}]};
 }});
 const data=await graph.account('USER-TOKEN','100',dates.start,dates.end);assert.equal(data.rows[0].videoPlays,80);assert.equal(data.rows[0].actions.lead,2);assert.equal(data.ads[0].destination,null);assert.equal(data.uniqueMetrics.length,8);
 const s=state();s.ads['100']={...data,coverage:[dates]};const r=buildFacebookReport(s,dates,user);assert.equal(r.ads[0].reach,900);assert.equal(r.ads[0].frequency,1.11);assert.equal(r.ads[0].platformResults,2);
 const mismatch=buildFacebookReport(s,{...dates,end:dates.start},user);assert.equal(mismatch.ads[0].reach,null);
 assert.ok(calls.filter(c=>c.p.endsWith('/insights')).every(c=>c.q.use_unified_attribution_setting===true));
});

async function fixture(graphOverrides={},facebookOptions={}){
 let base;const auth=memoryAuth(()=>base),config=configFromEnv({META_ACCESS_TOKEN:'TEST-ONLY-META'});Object.defineProperty(config,'base',{get:()=>base});
 const store=new FacebookStore(null);
 const graph={discover:async()=>({accounts:[{id:'100',name:'Live account',currency:'VND'}],pages:[{id:'200',name:'Live Page'}],warnings:[]}),account:async()=>snapshot(),page:async()=>pageSnapshot(),...graphOverrides};
 const server=createServer({auth,connections:{config,vault:{get:async()=>null}},facebook:{store,graph,...facebookOptions}});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const admin=await bootstrap(base);
 const call=(p,body,session=admin)=>fetch(base+'/api/facebook'+p,{method:body?'POST':'GET',headers:session?headersFor(session,base):{},...(body?{body:JSON.stringify(body)}:{})});
 const setup=async()=>{assert.equal((await call('/discover',{})).status,200);assert.equal((await call('/mapping',mapping('account','100'))).status,200);assert.equal((await call('/mapping',mapping('page','200','B','Social'))).status,200);};
 return {base,auth,server,store,admin,call,setup,close:async()=>{await server.facebook.drain();await new Promise(r=>server.close(r));}};
}

test('Live HTTP: discovery, mapping, jobs, repeat-safe sync, exports and scoped catalog',async()=>{
 const f=await fixture();try{
  assert.equal((await f.call('/status',null,null)).status,401);await f.setup();
  assert.equal((await f.call('/sync',dates)).status,202);await f.server.facebook.drain();
  let s=await f.store.read();assert.equal(s.jobs.at(-1).status,'completed');assert.equal(s.ads['100'].rows.length,2);
  assert.equal((await f.call('/sync',dates)).status,202);await f.server.facebook.drain();s=await f.store.read();assert.equal(s.ads['100'].rows.length,2);assert.equal(s.pages['200'].posts.length,1);assert.equal(s.ads['100'].coverage.length,1);
  const r=await (await f.call('/report?'+new URLSearchParams(dates))).json();assert.equal(r.dataMode,'live');assert.equal(r.campaigns[0].spend,150);
  const exported=await (await f.call('/export',{...dates,table:'campaigns'})).json();assert.ok(exported.csv.includes('Live campaign'));assert.ok(!exported.csv.includes('TEST-ONLY-META'));
  const catalog=await (await fetch(f.base+'/api/users/catalog',{headers:headersFor(f.admin,f.base)})).json();assert.ok(catalog.accounts.some(a=>a.id==='100'));assert.ok(catalog.channels.some(a=>a.id==='200'));
  const events=(await f.auth.store.read()).audit;assert.ok(events.some(e=>e.action==='facebook.report.exported'));
 }finally{await f.close();}
});

test('CRM imports upsert without double counting publishers and leave missing revenue unknown',async()=>{
 const f=await fixture();try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();
  const body={rows:[{kind:'ad',id:'103',date:dates.start,currency:'VND',internalResults:5,qualified:4,closed:2,revenue:1000,reconciledRevenue:null}]};
  assert.equal((await f.call('/outcomes',body)).status,200);assert.equal((await f.call('/outcomes',body)).status,200);
  const r=await (await f.call('/report?'+new URLSearchParams(dates))).json();assert.equal(r.currencies[0].closed,2);assert.equal(r.currencies[0].revenue,1000);assert.equal(r.currencies[0].reconciledRevenue,null);
  const fb=await (await f.call('/report?'+new URLSearchParams({...dates,publisher:'facebook'}))).json();assert.equal(fb.currencies[0].closed,null);
  assert.equal((await f.call('/outcomes',{rows:[{...body.rows[0],publisher:'facebook'}]})).status,400);
  assert.equal((await f.call('/outcomes',{rows:[{...body.rows[0],currency:'USD'}]})).status,400);
  assert.equal((await f.call('/outcomes',{rows:[{...body.rows[0],closed:6}]})).status,400);
 }finally{await f.close();}
});

test('Failed sync retains complete snapshots and rejects concurrent jobs',async()=>{
 let reject,resolve;const wait=new Promise((r,j)=>{resolve=r;reject=j;});let failing=false;
 const f=await fixture({account:async()=>failing?wait:snapshot()});try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();failing=true;
  await f.call('/sync',dates);assert.equal((await f.call('/sync',dates)).status,409);
  reject(new ConnectorError(502,'UPSTREAM_UNAVAILABLE','Unavailable'));await f.server.facebook.drain();
  const s=await f.store.read();assert.equal(s.ads['100'].rows.length,2);assert.equal(s.jobs.at(-1).status,'partial');assert.equal(s.jobs.at(-1).errors[0].code,'UPSTREAM_UNAVAILABLE');
 }finally{resolve?.();await f.close();}
});

test('Live mutations enforce Admin and CSRF; MB can only read assigned live assets',async()=>{
 const f=await fixture();try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();
  assert.equal((await fetch(f.base+'/api/facebook/discover',{method:'POST',headers:{Cookie:f.admin.cookie,Origin:f.base,'Content-Type':'application/json'},body:'{}'})).status,403);
  const passwordHash=await hashPassword(testPassword);await f.auth.store.change(s=>s.users.push({id:'mb',name:'Buyer',email:'mb@test.local',role:'mb',products:['A'],accounts:[],channels:[],enabled:true,mustChangePassword:false,version:1,passwordHash}));
  const login=await fetch(f.base+'/api/auth/login',{method:'POST',headers:{Origin:f.base,'Content-Type':'application/json'},body:JSON.stringify({email:'mb@test.local',password:testPassword})});const session={...await login.json(),cookie:login.headers.get('set-cookie').split(';')[0]};
  const r=await(await f.call('/report?'+new URLSearchParams(dates),null,session)).json();assert.equal(r.campaigns.length,0);
  assert.equal((await f.call('/sync',dates,session)).status,403);assert.equal((await f.call('/export',{...dates,table:'campaigns'},session)).status,403);
  await f.auth.store.change(s=>s.users.find(u=>u.id==='mb').accounts=['100']);
  const assigned=await(await f.call('/report?'+new URLSearchParams({...dates,role:'admin'}),null,session)).json();assert.equal(assigned.campaigns.length,1);assert.equal(assigned.pages.length,0);
 }finally{await f.close();}
});

test('Facebook disk store persists safe snapshots and marks interrupted jobs on restart',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'facebook-test-'));try{
  const filename=path.join(dir,'facebook.json'),store=new FacebookStore(filename);await store.change(s=>{Object.assign(s,state());s.jobs.push({id:'incomplete',status:'running'});});
  const restored=new FacebookStore(filename),data=await restored.read();assert.equal(data.ads['100'].rows.length,2);assert.equal(data.jobs[0].status,'interrupted');
  await fs.writeFile(filename,'corrupt');await assert.rejects(new FacebookStore(filename).read());assert.equal(await fs.readFile(filename,'utf8'),'corrupt');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('Content planning uses scoped Pages, optimistic versions and actual published post IDs',async()=>{
 const f=await fixture();try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();
  const body={pageId:'200',title:'New content idea',scheduledDate:'2027-01-01',status:'idea'};
  const response=await f.call('/content',body);assert.equal(response.status,200);const {item}=await response.json();
  assert.equal((await f.call('/content',{...body,id:item.id,version:0,status:'review'})).status,409);
  assert.equal((await f.call('/content',{...body,id:item.id,version:1,status:'published',postId:'200_999'})).status,400);
  assert.equal((await f.call('/content',{...body,id:item.id,version:1,status:'published',postId:'200_201'})).status,200);
  const r=await(await f.call('/report?'+new URLSearchParams(dates))).json();assert.equal(r.content.length,1);assert.equal(r.content[0].version,2);
  const hash=await hashPassword(testPassword);await f.auth.store.change(s=>s.users.push({id:'social',name:'Social',email:'social@test.local',role:'social',products:['B'],channels:[],accounts:[],enabled:true,mustChangePassword:false,version:1,passwordHash:hash}));
  const login=await fetch(f.base+'/api/auth/login',{method:'POST',headers:{Origin:f.base,'Content-Type':'application/json'},body:JSON.stringify({email:'social@test.local',password:testPassword})});const member={...await login.json(),cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await f.call('/content',body,member)).status,403);
  await f.auth.store.change(s=>s.users.find(u=>u.id==='social').channels=['200']);assert.equal((await f.call('/content',body,member)).status,200);
 }finally{await f.close();}
});

test('Channel conversions join boost by post/product/stream, keep organic costs separate and enforce account grants',()=>{
 const s=state();s.ads['100'].ads[0].postId='200_201';s.mappings[1]=mapping('page','200','A','Ads');
 s.outcomes.push({kind:'post',id:'200_201',date:dates.start,currency:'VND',internalResults:4,qualified:3,closed:2,revenue:500,reconciledRevenue:null,marketingCost:100});
 let r=buildFacebookReport(s,dates,user);assert.equal(r.channelPerformance.length,2);assert.equal(r.channelPerformance[0].spend,150);assert.equal(r.channelPerformance[1].cac,50);assert.equal(r.channelPerformance[1].roas,5);
 r=buildFacebookReport(s,dates,{...user,accounts:[]});assert.equal(r.channelPerformance.length,1);assert.equal(r.channelPerformance[0].source,'Bài đăng / CRM');
 s.mappings[1].product='B';r=buildFacebookReport(s,dates,user);assert.equal(r.channelPerformance.length,1);assert.equal(r.posts[0].paidPerformance.length,0);
});

test('Automatic schedule respects its interval and records safe failures without hammering Meta',async()=>{
 let now=Date.parse('2025-11-03T10:00:00Z'),expired=false;const f=await fixture({account:async()=>{if(expired)throw new ConnectorError(401,'REAUTHORIZE_REQUIRED','Token đã hết hạn.');return snapshot();}}, {clock:()=>now});try{
  await f.setup();assert.equal((await f.call('/schedule',{enabled:true,intervalMinutes:15,lookbackDays:2})).status,200);
  await f.server.facebook.tick();await f.server.facebook.drain();let s=await f.store.read();assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].status,'completed');
  await f.server.facebook.tick();assert.equal((await f.store.read()).jobs.length,1);
  now+=16*60000;await f.server.facebook.tick();await f.server.facebook.drain();assert.equal((await f.store.read()).jobs.length,2);
  expired=true;now+=16*60000;await f.server.facebook.tick();await f.server.facebook.drain();s=await f.store.read();assert.equal(s.jobs.at(-1).status,'failed');assert.equal(s.jobs.at(-1).errors[0].code,'REAUTHORIZE_REQUIRED');await f.server.facebook.tick();assert.equal((await f.store.read()).jobs.length,3);
  assert.equal((await f.call('/schedule',{enabled:true,intervalMinutes:1,lookbackDays:2})).status,400);
 }finally{await f.close();}
});

test('Cancelling a running sync preserves the previous complete snapshot',async()=>{
 let hold=false,release;const gate=new Promise(r=>release=r);const f=await fixture({account:async()=>{if(hold)await gate;return snapshot();}});try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();hold=true;
  const job=await(await f.call('/sync',dates)).json();assert.equal((await f.call('/cancel',{id:job.id})).status,200);release();await f.server.facebook.drain();
  const s=await f.store.read();assert.equal(s.jobs.at(-1).status,'cancelled');assert.equal(s.ads['100'].rows.length,2);
 }finally{release();await f.close();}
});

test('CSV exports include post metrics and neutralize spreadsheet formulas in campaign names',async()=>{
 const f=await fixture();try{
  await f.setup();await f.call('/sync',dates);await f.server.facebook.drain();
  await f.store.change(s=>s.ads['100'].campaigns[0].name=' =HYPERLINK("https://example.test")');
  const campaigns=await(await f.call('/export',{...dates,table:'campaigns'})).json();assert.ok(campaigns.csv.includes("' =HYPERLINK"));
  const posts=await(await f.call('/export',{...dates,table:'posts'})).json();assert.ok(posts.csv.includes('mediaViews'));assert.ok(posts.csv.includes('12'));
 }finally{await f.close();}
});
