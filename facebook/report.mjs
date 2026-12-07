import {allows,ROLE_POLICY,permissionsFor} from '../auth/policy.mjs';
import {validDate,fail} from '../connectors/security.mjs';

export function range(input,maxDays=366){
  const end=validDate(input.end),start=validDate(input.start);
  if(start>end||(Date.parse(end)-Date.parse(start))/86400000>=maxDays)fail(400,'INVALID_RANGE',`Chọn khoảng thời gian tối đa ${maxDays} ngày.`);
  if(end>new Date().toISOString().slice(0,10))fail(400,'FUTURE_RANGE','Không đồng bộ ngày trong tương lai.');
  return {start,end};
}
export const mappingFor=(state,kind,id)=>state.mappings.find(m=>m.kind===kind&&m.id===id);
const ratio=(a,b)=>a!=null&&b>0?a/b:null;
export function aggregate(rows){
  const out={rows:rows.length};
  for(const key of ['spend','impressions','clicks','linkClicks','messagingStarts','inboxStarts','videoPlays','thruplays','video25','video50','video75','video100','platformResults','platformRevenue','realSpend','internalResults','qualified','closed','revenue','reconciledRevenue']){
    const present=rows.filter(r=>r[key]!=null);out[key]=present.length?present.reduce((s,r)=>s+r[key],0):null;
    if(['realSpend','internalResults','inboxStarts','qualified','closed','revenue','reconciledRevenue'].includes(key)&&present.length!==rows.length)out[key]=null;
  }
  const resultTypes=[...new Set(rows.filter(r=>r.platformResults!=null).map(r=>r.resultType))];
  out.resultType=resultTypes.length===1?resultTypes[0]:null;
  if(resultTypes.length>1)out.platformResults=null;
  out.resultsByType=Object.create(null);for(const r of rows)if(r.platformResults!=null)out.resultsByType[r.resultType]=(out.resultsByType[r.resultType]||0)+r.platformResults;
  return {...out,ctr:ratio(out.linkClicks,out.impressions),allClickCtr:ratio(out.clicks,out.impressions),cpc:ratio(out.spend,out.linkClicks),cpm:ratio(out.spend==null?null:out.spend*1000,out.impressions),platformCpr:ratio(out.spend,out.platformResults),cpr:ratio(out.realSpend,out.internalResults),cac:ratio(out.realSpend,out.closed),roas:ratio(out.revenue,out.realSpend),roasRec:ratio(out.reconciledRevenue,out.realSpend),platformRoas:ratio(out.platformRevenue,out.spend)};
}
const grouped=(rows,key,identity)=>[...Map.groupBy(rows,key)].map(([id,items])=>({...identity(items[0],id),...aggregate(items)}));
export function buildFacebookReport(state,input,user,{compare=true}={}){
  const {start,end}=range(input),policy=ROLE_POLICY[user.role];
  if(!policy.views.includes('facebook'))fail(403,'FORBIDDEN','Bạn không được xem Facebook.');
  const product=input.product||'all',stream=policy.stream||input.stream||'all',publisher=input.publisher||'all';
  if(!['all','Ads','Social'].includes(stream)||!['all','facebook','instagram','messenger','audience_network','threads','unknown'].includes(publisher))fail(400,'INVALID_FILTER','Bộ lọc không hợp lệ.');
  if(product!=='all'&&!allows(user.products,product))fail(403,'PRODUCT_FORBIDDEN','Sản phẩm ngoài phạm vi được giao.');
  const permitted=(map,kind,id)=>allows(kind==='page'?user.channels:user.accounts,id)&&(!map?.product?user.products.includes('*'):allows(user.products,map.product))&&(product==='all'||map?.product===product)&&(stream==='all'||(map?.stream||(kind==='page'?'Social':'Ads'))===stream);
  const paid=[],accounts=[],campaignInfo=new Map(),adsetInfo=new Map(),adInfo=new Map(),warnings=[];
  const coverage=[],pages=[],posts=[],channelPerformance=[];
  for(const [id,snapshot]of Object.entries(state.ads)){
    const baseMap=mappingFor(state,'account',id);if(!allows(user.accounts,id)||(input.account&&input.account!=='all'&&input.account!==id))continue;
    for(const c of snapshot.campaigns)campaignInfo.set(c.id,c);for(const s of snapshot.adsets)adsetInfo.set(s.id,s);for(const a of snapshot.ads)adInfo.set(a.id,a);
    const filtered=snapshot.rows.filter(r=>{
      const map=mappingFor(state,'campaign',r.campaignId)||baseMap;
      return r.date>=start&&r.date<=end&&permitted(map,'account',id)&&(publisher==='all'||r.publisher===publisher)&&(!input.campaign||r.campaignId===input.campaign)&&(!input.adset||r.adsetId===input.adset);
    });
    for(const r of filtered){
      const map=mappingFor(state,'campaign',r.campaignId)||baseMap||{},type=map.resultAction||null,valueType=map.valueAction||'purchase';
      paid.push({...r,currency:snapshot.account.currency,timezone:snapshot.account.timezone,accountName:snapshot.account.name,product:map.product||null,stream:map.stream||'Ads',owner:map.owner||null,funnel:map.funnel||null,funnelType:map.funnelType||null,
        resultType:type,platformResults:type?(Object.hasOwn(r.actions,type)?r.actions[type]:0):null,platformRevenue:Object.hasOwn(r.actionValues,valueType)?r.actionValues[valueType]:null,realSpend:map.taxRate!=null&&map.feeRate!=null?r.spend*(1+map.taxRate+map.feeRate):null,
        messagingStarts:Object.hasOwn(r.actions,'onsite_conversion.messaging_conversation_started_7d')?r.actions['onsite_conversion.messaging_conversation_started_7d']:0,
        inboxStarts:null,internalResults:null,qualified:null,closed:null,revenue:null,reconciledRevenue:null});
    }
    if(filtered.length||permitted(baseMap,'account',id)){
      accounts.push({...snapshot.account,...aggregate(paid.filter(r=>r.accountId===id)),syncedAt:snapshot.syncedAt});
      coverage.push({kind:'account',id,ranges:snapshot.coverage||[],syncedAt:snapshot.syncedAt});
    }
  }
  // Outcomes are aggregate CRM data keyed by ad/post and source date. They are never inferred from Meta actions.
  const internalByAd=new Map();
  for(const o of state.outcomes){
    if(o.kind!=='ad'||o.date<start||o.date>end)continue;
    const source=paid.filter(r=>r.adId===o.id&&r.date===o.date&&r.currency===o.currency&&(publisher==='all'||o.publisher===publisher));
    if(!source.length)continue;
    // An outcome belongs once to an ad/day, even when Meta has multiple publisher rows.
    const key=o.id+'|'+o.date;const target=source[0];
    if(!internalByAd.has(key)){for(const r of source)for(const k of ['inboxStarts','internalResults','qualified','closed','revenue','reconciledRevenue'])r[k]=0;internalByAd.set(key,target);}
    for(const k of ['inboxStarts','internalResults','qualified','closed','revenue','reconciledRevenue'])if(o[k]!=null)target[k]=(target[k]||0)+o[k];else target[k]=null;
  }
  for(const [id,snapshot]of Object.entries(state.pages)){
    const map=mappingFor(state,'page',id)||{};
    if(!permitted(map,'page',id)||(input.page&&input.page!=='all'&&input.page!==id))continue;
    const values=snapshot.metrics.filter(m=>m.date>=start&&m.date<=end);
    const sum=metric=>{const list=values.filter(v=>v.metric===metric&&v.value!=null);return list.length?list.reduce((s,v)=>s+v.value,0):null;};
    const followers=values.filter(m=>m.metric==='page_follows'&&m.value!=null).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
    pages.push({...snapshot.profile,product:map.product||null,owner:map.owner||null,stream:map.stream||'Social',views:sum('page_media_view'),engagement:sum('page_post_engagements'),newFollowers:sum('page_daily_follows'),unfollows:sum('page_daily_unfollows_unique'),videoViews:sum('page_video_views'),periodFollowers:followers?.value??null,periodFollowersDate:followers?.date??null,daily:values,syncedAt:snapshot.syncedAt});
    const pageAds=paid.filter(r=>map.product&&r.product===map.product&&r.stream===(map.stream||'Social')&&String(adInfo.get(r.adId)?.postId||'').startsWith(id+'_'));
    const postOutcomes=state.outcomes.filter(o=>o.kind==='post'&&o.date>=start&&o.date<=end&&String(o.id).startsWith(id+'_'));
    for(const [source,list]of [['Ads / boost',pageAds],['Bài đăng / CRM',postOutcomes.map(o=>({...o,realSpend:o.marketingCost??null}))]]){
      channelPerformance.push(...grouped(list,r=>r.currency,r=>({name:snapshot.profile.name,product:map.product||null,stream:map.stream||'Social',source,currency:r.currency})));
    }
    for(const p of snapshot.posts.filter(p=>p.date>=start&&p.date<=end)){
      const outcomes=state.outcomes.filter(o=>o.kind==='post'&&o.id===p.id&&o.date>=start&&o.date<=end);
      const boosted=pageAds.filter(r=>adInfo.get(r.adId)?.postId===p.id);
      posts.push({...p,pageName:snapshot.profile.name,product:map.product||null,owner:map.owner||null,metaMessagingStarts:aggregate(boosted).messagingStarts,paidPerformance:grouped(boosted,r=>r.currency,r=>({currency:r.currency})),...Object.fromEntries(['inboxStarts','internalResults','qualified','closed'].map(k=>[k,outcomes.length&&outcomes.every(o=>o[k]!=null)?outcomes.reduce((s,o)=>s+o[k],0):null]))});
    }
    coverage.push({kind:'page',id,ranges:snapshot.coverage||[],syncedAt:snapshot.syncedAt});
    for(const w of snapshot.warnings||[])warnings.push({...w,asset:id});
  }
  // Recompute accounts after joining internal outcomes.
  for(const a of accounts)Object.assign(a,aggregate(paid.filter(r=>r.accountId===a.id)));
  const currencies=grouped(paid,r=>r.currency,r=>({currency:r.currency}));
  const campaigns=grouped(paid,r=>r.campaignId+'|'+r.currency,r=>({...campaignInfo.get(r.campaignId),id:r.campaignId,name:campaignInfo.get(r.campaignId)?.name||r.campaignName,accountId:r.accountId,accountName:r.accountName,currency:r.currency,product:r.product,stream:r.stream,owner:r.owner,funnel:r.funnel,funnelType:r.funnelType}));
  for(const c of campaigns){const map=mappingFor(state,'campaign',c.id)||mappingFor(state,'account',c.accountId);if(map?.namePrefix&&!c.name.startsWith(map.namePrefix))warnings.push({area:'campaign_naming',asset:c.id,code:'NAMING_MISMATCH',message:`${c.name}: chưa đúng tiền tố ${map.namePrefix}.`});}
  const adsets=grouped(paid,r=>r.adsetId+'|'+r.currency,r=>({...adsetInfo.get(r.adsetId),id:r.adsetId,name:adsetInfo.get(r.adsetId)?.name||r.adsetName,campaignId:r.campaignId,accountId:r.accountId,currency:r.currency}));
  const ads=grouped(paid,r=>r.adId+'|'+r.currency,r=>({...adInfo.get(r.adId),id:r.adId,name:adInfo.get(r.adId)?.name||r.adName,campaignId:r.campaignId,adsetId:r.adsetId,accountId:r.accountId,currency:r.currency,product:r.product}));
  for(const [level,table]of [['campaign',campaigns],['adset',adsets],['ad',ads]])for(const row of table){const metric=state.ads[row.accountId]?.uniqueMetrics?.find(m=>m.level===level&&m.id===row.id&&m.start===start&&m.end===end&&m.publisher===publisher);row.reach=metric?.reach??null;row.frequency=metric?.frequency??null;}
  const breakdowns={};for(const key of ['product','owner','funnelType','publisher'])breakdowns[key]=grouped(paid,r=>(r[key]||'Chưa gán')+'|'+r.currency,r=>({name:r[key]||'Chưa gán',currency:r.currency}));
  breakdowns.creative=grouped(paid,r=>(adInfo.get(r.adId)?.creativeId||r.adId)+'|'+r.currency,r=>({name:adInfo.get(r.adId)?.creativeName||adInfo.get(r.adId)?.creativeId||'Chưa có creative',currency:r.currency}));
  const granularity=input.granularity||'day';if(!['day','week','month','quarter'].includes(granularity))fail(400,'INVALID_GRANULARITY','Chọn ngày, tuần, tháng hoặc quý.');
  const bucket=date=>{const d=new Date(date+'T00:00:00Z');if(granularity==='week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);if(granularity==='month')d.setUTCDate(1);if(granularity==='quarter'){d.setUTCMonth(Math.floor(d.getUTCMonth()/3)*3,1);}return d.toISOString().slice(0,10);};
  const trend=grouped(paid,r=>bucket(r.date)+'|'+r.currency,r=>({date:bucket(r.date),currency:r.currency})).sort((a,b)=>a.date.localeCompare(b.date));
  const result={dataMode:'live',provider:'meta',scope:{start,end,product,stream,publisher,granularity},permissions:permissionsFor(user.role),currencies,trend,campaigns,adsets,ads,accounts,pages,posts,channelPerformance,breakdowns,coverage,warnings,
    notes:['Chi nền tảng theo tiền tệ và ngày của từng tài khoản; không cộng tiền khác loại, không tự đổi GMT+7.','CTR/CPC dùng link click; kết quả Meta theo action đã gán, không cộng các action trùng nhau.','Reach theo ngày và follower là chỉ số không cộng dồn; bài đăng là snapshot lũy kế tại thời điểm đồng bộ.','Page views có thể gồm organic và paid; breakdown is_from_ads của bài được giữ riêng nếu Meta cung cấp.','Khách nội bộ/doanh thu chỉ có sau import CRM; chi thực tế chỉ có sau khai báo thuế/phí. Ô thiếu là —, không phải số 0.','Ads có thể chạy Instagram/Messenger/Audience Network. Dùng bộ lọc nơi phân phối để xem riêng Facebook.']};
  result.content=(state.content||[]).filter(c=>permitted(mappingFor(state,'page',c.pageId),'page',c.pageId)).map(c=>({...c,pageName:state.assets.pages.find(p=>p.id===c.pageId)?.name||c.pageId}));
  if(user.role==='bod'){
    result.content=[];
    result.campaigns=[];result.adsets=[];result.ads=[];result.accounts=[];result.posts=[];result.coverage=coverage.map(({id,...r})=>r);result.warnings=warnings.filter(w=>w.area!=='campaign_naming').map(({asset,...w})=>w);
    result.pages=pages.map(({id,owner,url,...p})=>p);delete result.breakdowns.creative;delete result.breakdowns.owner;
  }else{
    if(!policy.platformTabs.includes('channels')){result.pages=[];result.posts=[];result.channelPerformance=[];result.coverage=result.coverage.filter(r=>r.kind!=='page');result.warnings=result.warnings.filter(w=>!w.asset||!state.pages[w.asset]);}
    if(!policy.platformTabs.includes('posts')){result.posts=[];result.content=[];}
  }
  if(compare){
    const days=(Date.parse(end)-Date.parse(start))/86400000+1,prevEnd=new Date(Date.parse(start)-86400000).toISOString().slice(0,10),prevStart=new Date(Date.parse(start)-days*86400000).toISOString().slice(0,10);
    const previous=buildFacebookReport(state,{...input,start:prevStart,end:prevEnd},user,{compare:false});
    const complete=(list,s,e)=>list.length>0&&list.every(c=>c.ranges.some(r=>r.start<=s&&r.end>=e));
    result.comparison={start:prevStart,end:prevEnd,complete:complete(coverage.filter(c=>c.kind==='account'),start,end)&&complete(previous.coverage.filter(c=>c.kind==='account'),prevStart,prevEnd),currencies:previous.currencies};
    for(const row of currencies){const before=previous.currencies.find(c=>c.currency===row.currency);row.changes={};for(const key of ['spend','impressions','linkClicks','platformResults','closed','cac','roas'])row.changes[key]=result.comparison.complete&&before?.[key]>0&&row[key]!=null&&(key!=='platformResults'||row.resultType===before.resultType)?(row[key]-before[key])/before[key]:null;}
  }
  return result;
}
