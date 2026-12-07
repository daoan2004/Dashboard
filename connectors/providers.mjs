import { createHmac } from 'node:crypto';
import { ConnectorError,fail,numericId,dateRange,pageNumber,numberOrNull as num } from './security.mjs';

// All upstream hosts and paths are controlled by the server, never by URL input.
export class ProviderClient {
  constructor(config,{fetcher=fetch,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){this.config=config;this.fetcher=fetcher;this.wait=wait;}
  async request(url,options={},provider){
    for(let attempt=0;attempt<3;attempt++){
      let response;
      try{response=await this.fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});}
      catch{throw new ConnectorError(502,'UPSTREAM_UNAVAILABLE','Không kết nối được nền tảng. Kiểm tra mạng hoặc thử lại.');}
      if((response.status===429||response.status>=500)&&attempt<2&&(!options.method||options.method==='GET')){
        await response.text().catch(()=>{});await this.wait(300*(attempt+1));continue;
      }
      let body;try{body=await response.json();}catch{throw new ConnectorError(502,'INVALID_UPSTREAM_RESPONSE','Nền tảng trả phản hồi không hợp lệ.');}
      const error=body.error;
      if(!response.ok||error||(provider==='tiktok'&&body.code!==0)){
        const code=error?.code??body.code??response.status;
        const expired=response.status===401||(provider==='meta'&&Number(code)===190);
        const denied=response.status===403||(provider==='meta'&&[10,200].includes(Number(code)));
        const throttled=response.status===429||(provider==='meta'&&[4,17,32,613,80000,80001,80002,80003,80004,80005,80006].includes(Number(code)));
        const status=expired?401:denied?403:throttled?429:502;
        throw new ConnectorError(status,expired?'REAUTHORIZE_REQUIRED':denied?'PROVIDER_PERMISSION_DENIED':status===429?'RATE_LIMITED':'PROVIDER_ERROR',
          expired?'Token không còn hợp lệ. Cấp quyền lại.':denied?'Ứng dụng hoặc người cấp quyền chưa có quyền đọc dữ liệu này.':status===429?'Nền tảng giới hạn tần suất. Thử lại sau.':'Nền tảng chưa xử lý được yêu cầu. Kiểm tra quyền, phiên bản API và cấu hình.',
          {provider,upstreamCode:/^\d{1,12}$/.test(String(code))?String(code):'unknown'});
      }
      return body;
    }
  }
  async meta(path,token,params={}){
    const c=this.config.meta,url=new URL(`https://graph.facebook.com/${c.version}/${path}`);
    for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,typeof value==='object'?JSON.stringify(value):String(value));
    if(c.secret)url.searchParams.set('appsecret_proof',createHmac('sha256',c.secret).update(token).digest('hex'));
    return this.request(url,{headers:{Authorization:'Bearer '+token}},'meta');
  }
  async tiktok(path,token,params={},post=false){
    const url=new URL(`https://business-api.tiktok.com/open_api/${this.config.tiktok.version}/${path}/`);
    const headers=token?{'Access-Token':token}:{};
    if(!post){for(const [key,value]of Object.entries(params))if(value!=null)url.searchParams.set(key,typeof value==='object'?JSON.stringify(value):String(value));}
    else headers['Content-Type']='application/json';
    return this.request(url,{headers,...(post?{method:'POST',body:JSON.stringify(params)}:{})},'tiktok');
  }
  authorizeURL(provider,state){
    const c=this.config[provider],redirect=this.config.base+`/api/connections/${provider}/callback`;
    if(!c.id||!c.secret)fail(503,'APP_NOT_CONFIGURED',`Chưa cấu hình App ID/Secret cho ${provider}.`);
    const url=new URL(provider==='meta'?`https://www.facebook.com/${c.version}/dialog/oauth`:'https://business-api.tiktok.com/portal/auth');
    url.searchParams.set(provider==='meta'?'client_id':'app_id',c.id);url.searchParams.set('redirect_uri',redirect);url.searchParams.set('state',state);
    if(provider==='meta'){
      url.searchParams.set('response_type','code');
      if(c.configId)url.searchParams.set('config_id',c.configId);else url.searchParams.set('scope',c.scopes.join(','));
    }
    return url.href;
  }
  async exchange(provider,code){
    const c=this.config[provider];let result;
    if(provider==='meta'){
      const url=new URL(`https://graph.facebook.com/${c.version}/oauth/access_token`);
      url.search=new URLSearchParams({client_id:c.id,client_secret:c.secret,redirect_uri:this.config.base+'/api/connections/meta/callback',code}).toString();
      result=await this.request(url,{},provider);
      if(!result.access_token)fail(502,'TOKEN_MISSING','Nền tảng không trả token.');
      if(!c.configId){
        const exchange=new URL(`https://graph.facebook.com/${c.version}/oauth/access_token`);
        exchange.search=new URLSearchParams({grant_type:'fb_exchange_token',client_id:c.id,client_secret:c.secret,fb_exchange_token:result.access_token}).toString();
        result=await this.request(exchange,{},provider);
      }
    }else{
      result=(await this.tiktok('oauth2/access_token','',{app_id:c.id,secret:c.secret,auth_code:code},true)).data;
    }
    if(typeof result?.access_token!=='string'||!result.access_token)fail(502,'TOKEN_MISSING','Nền tảng không trả token.');
    const expires=Number(result.expires_in);
    return {accessToken:result.access_token,expiresAt:expires>0?Date.now()+expires*1000:null,
      advertiserIds:(result.advertiser_ids||[]).map(String),connectedAt:new Date().toISOString()};
  }
  async accounts(provider,token,params=new URLSearchParams()){
    if(provider==='meta'){
      const result=await this.meta('me/adaccounts',token,{fields:'id,account_id,name,account_status,currency,timezone_name',limit:100,after:params.get('cursor')||undefined});
      return {rows:(result.data||[]).map(a=>({id:String(a.account_id||a.id?.replace(/^act_/,'')),name:a.name,status:a.account_status,currency:a.currency,timezone:a.timezone_name})),
        nextCursor:result.paging?.next?result.paging?.cursors?.after||null:null};
    }
    const c=this.config.tiktok;
    const authorized=(await this.tiktok('oauth2/advertiser/get',token,{app_id:c.id,secret:c.secret})).data?.list||[];
    const page=pageNumber(params),slice=authorized.slice((page-1)*100,page*100);
    if(!slice.length)return {rows:[],nextPage:null};
    const ids=slice.map(a=>String(a.advertiser_id));
    const info=(await this.tiktok('advertiser/info',token,{advertiser_ids:ids,fields:['advertiser_id','name','status','currency','timezone']})).data?.list||[];
    return {rows:info.map(a=>({id:String(a.advertiser_id),name:a.name,status:a.status,currency:a.currency,timezone:a.timezone})),nextPage:page*100<authorized.length?page+1:null};
  }
  async account(provider,token,id){
    if(provider==='meta'){
      const a=await this.meta('act_'+id,token,{fields:'account_id,name,currency,timezone_name'});
      return {id,name:a.name,currency:a.currency,timezone:a.timezone_name};
    }
    const c=this.config.tiktok,grants=(await this.tiktok('oauth2/advertiser/get',token,{app_id:c.id,secret:c.secret})).data?.list||[];
    if(!grants.some(a=>String(a.advertiser_id)===id))fail(403,'ACCOUNT_NOT_AUTHORIZED','Tài khoản không nằm trong danh sách được cấp quyền.');
    const a=(await this.tiktok('advertiser/info',token,{advertiser_ids:[id],fields:['advertiser_id','name','currency','timezone']})).data?.list?.[0];
    if(!a)fail(404,'ACCOUNT_NOT_FOUND','Không tìm thấy tài khoản.');
    return {id,name:a.name,currency:a.currency,timezone:a.timezone};
  }
  async read(provider,resource,token,params){
    if(resource==='accounts')return this.accounts(provider,token,params);
    if(resource==='pages'){
      if(provider!=='meta')fail(400,'UNSUPPORTED_RESOURCE','API Pages chỉ dành cho Meta.');
      const result=await this.meta('me/accounts',token,{fields:'id,name,tasks',limit:100,after:params.get('cursor')||undefined});
      return {rows:(result.data||[]).map(a=>({id:a.id,name:a.name,tasks:a.tasks||[]})),nextCursor:result.paging?.next?result.paging?.cursors?.after||null:null};
    }
    if(!['campaigns','adsets','ads','insights'].includes(resource))fail(404,'RESOURCE_NOT_FOUND','Không có API này.');
    if(resource==='insights')dateRange(params);
    const id=numericId(params.get('account_id'));
    const account=await this.account(provider,token,id);
    if(resource==='insights')return this.insights(provider,token,params,account);
    const parent=params.get(resource==='adsets'?'campaign_id':'adset_id');if(parent)numericId(parent);
    if(provider==='meta'){
      const fields={campaigns:'id,name,status,effective_status,objective,daily_budget,lifetime_budget',adsets:'id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal',ads:'id,name,campaign_id,adset_id,status,effective_status,creative{id,name}'};
      const filtering=parent?[{field:resource==='adsets'?'campaign.id':'adset.id',operator:'EQUAL',value:parent}]:undefined;
      const result=await this.meta(`act_${id}/${resource}`,token,{fields:fields[resource],limit:100,after:params.get('cursor')||undefined,filtering});
      return {account,rows:(result.data||[]).map(a=>({id:a.id,name:a.name,campaignId:a.campaign_id,adsetId:a.adset_id,status:a.status,effectiveStatus:a.effective_status,
        objective:a.objective,optimizationGoal:a.optimization_goal,creativeId:a.creative?.id,creativeName:a.creative?.name,
        dailyBudgetMinorUnits:a.daily_budget??null,lifetimeBudgetMinorUnits:a.lifetime_budget??null})),nextCursor:result.paging?.next?result.paging?.cursors?.after||null:null};
    }
    const page=pageNumber(params),endpoint={campaigns:'campaign/get',adsets:'adgroup/get',ads:'ad/get'}[resource];
    const filtering=parent?{[resource==='adsets'?'campaign_ids':'adgroup_ids']:[parent]}:undefined;
    const result=(await this.tiktok(endpoint,token,{advertiser_id:id,page,page_size:100,filtering})).data||{};
    return {account,rows:(result.list||[]).map(a=>({id:String(a.ad_id||a.adgroup_id||a.campaign_id),name:a.ad_name||a.adgroup_name||a.campaign_name,
      campaignId:a.campaign_id,adsetId:a.adgroup_id,status:a.operation_status,effectiveStatus:a.secondary_status,
      objective:a.objective_type,budget:num(a.budget),budgetMode:a.budget_mode,creativeId:a.video_id||a.image_ids?.[0]||null})),
      nextPage:page<Number(result.page_info?.total_page)?page+1:null};
  }
  async insights(provider,token,params,account){
    const {start,end}=dateRange(params),level=params.get('level')||'ad';
    if(!['account','campaign','adset','ad'].includes(level))fail(400,'INVALID_LEVEL','level phải là account, campaign, adset hoặc ad.');
    let rows,nextCursor=null,nextPage=null;
    if(provider==='meta'){
      const result=await this.meta(`act_${account.id}/insights`,token,{level,time_increment:1,time_range:{since:start,until:end},limit:100,
        after:params.get('cursor')||undefined,fields:'account_id,campaign_id,adset_id,ad_id,date_start,date_stop,spend,impressions,clicks,inline_link_clicks,actions'});
      rows=(result.data||[]).map(a=>({date:a.date_start,accountId:a.account_id,campaignId:a.campaign_id,adsetId:a.adset_id,adId:a.ad_id,
        spend:num(a.spend),impressions:num(a.impressions),clicks:num(a.clicks),linkClicks:num(a.inline_link_clicks),
        platformResults:(a.actions||[]).map(x=>({type:x.action_type,value:num(x.value)})),internalResults:null,closedCustomers:null,reconciledRevenue:null}));
      nextCursor=result.paging?.next?result.paging?.cursors?.after||null:null;
    }else{
      const page=pageNumber(params),dimension={account:'advertiser_id',campaign:'campaign_id',adset:'adgroup_id',ad:'ad_id'}[level];
      const result=(await this.tiktok('report/integrated/get',token,{advertiser_id:account.id,report_type:'BASIC',service_type:'AUCTION',
        data_level:{account:'AUCTION_ADVERTISER',campaign:'AUCTION_CAMPAIGN',adset:'AUCTION_ADGROUP',ad:'AUCTION_AD'}[level],
        dimensions:[dimension,'stat_time_day'],metrics:['spend','impressions','clicks','conversion'],start_date:start,end_date:end,page,page_size:100})).data||{};
      rows=(result.list||[]).map(a=>({date:String(a.dimensions?.stat_time_day||'').slice(0,10),accountId:account.id,
        entityId:String(a.dimensions?.[dimension]||''),spend:num(a.metrics?.spend),impressions:num(a.metrics?.impressions),clicks:num(a.metrics?.clicks),
        platformResults:[{type:'conversion',value:num(a.metrics?.conversion)}],internalResults:null,closedCustomers:null,reconciledRevenue:null}));
      nextPage=page<Number(result.page_info?.total_page)?page+1:null;
    }
    return {account,start,end,level,timezonePolicy:'account_local',attributionPolicy:'provider_default',rows,nextCursor,nextPage,
      notes:['Ngày và tiền tệ theo tài khoản nguồn; chưa quy về GMT+7/VND.','Kết quả nền tảng báo không thay thế khách nội bộ, khách chốt hoặc doanh thu đối soát.','Chưa cộng thuế/phí hoặc phân bổ theo sản phẩm/luồng.']};
  }
}
