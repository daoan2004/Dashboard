import {fail,numberOrNull as num} from '../connectors/security.mjs';

const actions=list=>Object.fromEntries((list||[]).map(v=>[v.action_type,num(v.value)]));
const safeURL=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:null;}catch{return null;}};
export const nextDay=date=>new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
export function windows(start,end){const result=[];for(let s=start;s<=end;){const e=new Date(Math.min(Date.parse(end),Date.parse(s)+30*86400000)).toISOString().slice(0,10);result.push({start:s,end:e});s=nextDay(e);}return result;}

export class FacebookGraph{
  constructor(client){this.client=client;}
  async collect(path,token,params={}){
    const rows=[],seen=new Set();let after;
    for(let page=0;page<500;page++){
      const result=await this.client.meta(path,token,{...params,limit:100,...(after?{after}:{})});
      rows.push(...result.data||[]);if(!result.paging?.next)return rows;
      after=result.paging.cursors?.after;
      if(!after||seen.has(after))fail(502,'PAGINATION_INCOMPLETE','Meta trả phân trang không đầy đủ. Chia nhỏ khoảng ngày rồi thử lại.');seen.add(after);
    }
    fail(413,'SYNC_TOO_LARGE','Quá 50.000 dòng; chia nhỏ khoảng đồng bộ. Dữ liệu cũ được giữ lại.');
  }
  async discover(token){
    const accounts=await this.collect('me/adaccounts',token,{fields:'id,account_id,name,account_status,currency,timezone_name'});
    const clean=accounts.map(a=>({id:String(a.account_id||a.id.replace('act_','')),name:a.name,status:a.account_status,currency:a.currency,timezone:a.timezone_name}));
    try{const pages=await this.collect('me/accounts',token,{fields:'id,name,tasks'});return {accounts:clean,pages:pages.map(p=>({id:p.id,name:p.name,tasks:p.tasks||[]})),warnings:[]};}
    catch(error){if(error.code==='REAUTHORIZE_REQUIRED')throw error;return {accounts:clean,pages:null,warnings:[{area:'pages',code:error.code||'PROVIDER_ERROR',message:'Chưa đọc được Page. Kiểm tra pages_show_list và quyền trên Page; danh sách Page cũ được giữ.'}]};}
  }
  async account(token,id,start,end,progress=()=>{}){
    const account=await this.client.meta('act_'+id,token,{fields:'account_id,name,account_status,currency,timezone_name,balance,amount_spent,spend_cap'});
    const campaigns=await this.collect(`act_${id}/campaigns`,token,{fields:'id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time'});
    progress('Đã đọc chiến dịch');
    const adsets=await this.collect(`act_${id}/adsets`,token,{fields:'id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,bid_amount,bid_strategy,optimization_goal,start_time,end_time,targeting'});
    const ads=await this.collect(`act_${id}/ads`,token,{fields:'id,name,campaign_id,adset_id,status,effective_status,creative{id,name,thumbnail_url,object_story_id,effective_object_story_id,object_story_spec}'});
    const rows=[];
    for(const range of windows(start,end)){
      progress('Đang đọc hiệu suất '+range.start+' → '+range.end);
      const data=await this.collect(`act_${id}/insights`,token,{level:'ad',time_increment:1,time_range:{since:range.start,until:range.end},breakdowns:'publisher_platform',use_unified_attribution_setting:true,
        fields:'account_id,campaign_id,adset_id,ad_id,campaign_name,adset_name,ad_name,date_start,date_stop,spend,impressions,clicks,inline_link_clicks,actions,action_values,video_play_actions,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p100_watched_actions'});
      for(const a of data)rows.push({date:a.date_start,accountId:id,campaignId:a.campaign_id,adsetId:a.adset_id,adId:a.ad_id,campaignName:a.campaign_name,adsetName:a.adset_name,adName:a.ad_name,publisher:a.publisher_platform||'unknown',spend:num(a.spend),impressions:num(a.impressions),clicks:num(a.clicks),linkClicks:num(a.inline_link_clicks),actions:actions(a.actions),actionValues:actions(a.action_values),videoPlays:num(a.video_play_actions?.[0]?.value),thruplays:num(a.video_thruplay_watched_actions?.[0]?.value),video25:num(a.video_p25_watched_actions?.[0]?.value),video50:num(a.video_p50_watched_actions?.[0]?.value),video75:num(a.video_p75_watched_actions?.[0]?.value),video100:num(a.video_p100_watched_actions?.[0]?.value)});
    }
    const uniqueMetrics=[];
    // Reach/frequency cannot be added over days or ads. Fetch exact-range values at each level.
    for(const level of ['account','campaign','adset','ad'])for(const split of [false,true]){
      progress('Đang đọc reach/frequency · '+level);
      const data=await this.collect(`act_${id}/insights`,token,{level,time_range:{since:start,until:end},use_unified_attribution_setting:true,...(split?{breakdowns:'publisher_platform'}:{}),fields:'account_id,campaign_id,adset_id,ad_id,reach,frequency'});
      for(const r of data)uniqueMetrics.push({level,id:level==='account'?id:r[level+'_id'],publisher:split?r.publisher_platform:'all',start,end,reach:num(r.reach),frequency:num(r.frequency)});
    }
    // Keep supported fields only; never persist the upstream response or credentials.
    return {account:{id,name:account.name,currency:account.currency,timezone:account.timezone_name,status:account.account_status,balanceMinorUnits:account.balance??null,amountSpentMinorUnits:account.amount_spent??null,spendCapMinorUnits:account.spend_cap??null},
      campaigns:campaigns.map(c=>({id:c.id,name:c.name,status:c.effective_status||c.status,objective:c.objective,dailyBudgetMinorUnits:c.daily_budget??null,lifetimeBudgetMinorUnits:c.lifetime_budget??null,start:c.start_time||null,end:c.stop_time||null})),
      adsets:adsets.map(s=>({id:s.id,name:s.name,campaignId:s.campaign_id,status:s.effective_status||s.status,dailyBudgetMinorUnits:s.daily_budget??null,lifetimeBudgetMinorUnits:s.lifetime_budget??null,bidMinorUnits:s.bid_amount??null,bidStrategy:s.bid_strategy||null,optimizationGoal:s.optimization_goal,startsAt:s.start_time,endsAt:s.end_time,targeting:{ageMin:s.targeting?.age_min,ageMax:s.targeting?.age_max,countries:s.targeting?.geo_locations?.countries||[],publisherPlatforms:s.targeting?.publisher_platforms||[],positions:s.targeting?.facebook_positions||[]}})),
      ads:ads.map(a=>({id:a.id,name:a.name,campaignId:a.campaign_id,adsetId:a.adset_id,status:a.effective_status||a.status,creativeId:a.creative?.id||null,creativeName:a.creative?.name||null,postId:a.creative?.effective_object_story_id||a.creative?.object_story_id||null,destination:safeURL(a.creative?.object_story_spec?.link_data?.link||a.creative?.object_story_spec?.video_data?.call_to_action?.value?.link),thumbnail:safeURL(a.creative?.thumbnail_url)})),rows,uniqueMetrics};
  }
  async page(token,id,start,end,progress=()=>{}){
    // Page tokens stay in memory for this request and are not returned or persisted.
    const grants=await this.collect('me/accounts',token,{fields:'id,access_token'});
    const pageToken=grants.find(p=>p.id===id)?.access_token;if(!pageToken)fail(403,'PAGE_NOT_AUTHORIZED','Không nhận được Page token. Cấp quyền lại với pages_show_list và quyền Page.');
    const profile=await this.client.meta(id,pageToken,{fields:'id,name,link,category,followers_count,fan_count,is_published'});
    const warnings=[],metrics=[];
    async function optional(graph,path,params,label){try{return await graph.collect(path,pageToken,params);}catch(error){if(['REAUTHORIZE_REQUIRED','RATE_LIMITED','UPSTREAM_UNAVAILABLE'].includes(error.code))throw error;warnings.push({area:label,code:error.code||'PROVIDER_ERROR',message:'Chỉ số không được Meta cung cấp cho phiên bản/quyền Page này.'});return [];}}
    // One metric/request: a retired metric cannot make all remaining metrics disappear.
    for(const range of windows(start,end))for(const metric of ['page_media_view','page_total_media_view_unique','page_follows','page_daily_follows','page_daily_unfollows_unique','page_post_engagements','page_video_views','page_views_total']){
      progress('Page · '+metric);
      const values=await optional(this,`${id}/insights`,{metric,period:'day',since:range.start,until:nextDay(range.end)},metric);
      for(const m of values)for(const value of m.values||[]){const stamp=Date.parse(String(value.end_time).slice(0,10)+'T00:00:00Z');if(!Number.isFinite(stamp))continue;const date=new Date(stamp-86400000).toISOString().slice(0,10);if(date>=start&&date<=end)metrics.push({metric:m.name,date,value:typeof value.value==='number'?value.value:null,endTime:value.end_time});}
    }
    const raw=await this.collect(`${id}/published_posts`,pageToken,{fields:'id,message,created_time,permalink_url,attachments{media_type,type,url},shares,reactions.limit(0).summary(true),comments.limit(0).summary(true)',since:start,until:nextDay(end)});
    const posts=[];
    for(const p of raw){
      progress('Đang đọc bài đăng '+(posts.length+1)+'/'+raw.length);
      const insights={};for(const metric of ['post_media_view','post_total_media_view_unique','post_clicks','post_reactions_by_type_total']){
        const values=await optional(this,`${p.id}/insights`,{metric,period:'lifetime'},metric);
        if(values[0]?.values?.length)insights[metric]=values[0].values.at(-1).value;
      }
      // These breakdowns separate paid/organic media views, not CRM conversions.
      const breakdown=await optional(this,`${p.id}/insights`,{metric:'post_media_view',period:'lifetime',breakdown:'is_from_ads'},'post_media_view:paid_organic');
      posts.push({id:p.id,pageId:id,message:p.message||'',createdAt:p.created_time,date:p.created_time?.slice(0,10),url:safeURL(p.permalink_url),format:p.attachments?.data?.[0]?.media_type||p.attachments?.data?.[0]?.type||'text',reactions:p.reactions?.summary?.total_count??null,comments:p.comments?.summary?.total_count??null,shares:p.shares?.count??null,insights,mediaViewBreakdown:breakdown.map(m=>({name:m.name,values:m.values||[],totalValue:m.total_value||null})),retrievedAt:new Date().toISOString()});
    }
    return {profile:{id:profile.id,name:profile.name,url:safeURL(profile.link),category:profile.category,followers:profile.followers_count??null,fans:profile.fan_count??null,published:profile.is_published,followersAsOf:new Date().toISOString()},metrics,posts,warnings};
  }
}
