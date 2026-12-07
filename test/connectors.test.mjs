import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {get as getHTTP} from 'node:http';
import {createServer} from '../server.mjs';
import {configFromEnv,TokenVault} from '../connectors/security.mjs';
import {ProviderClient} from '../connectors/providers.mjs';
import {memoryAuth,bootstrap,headersFor} from '../test-support/auth.mjs';

const adminKey='test-only-admin-key-with-at-least-32-characters';
const config=()=>configFromEnv({PUBLIC_BASE_URL:'http://127.0.0.1:3080',CONNECTOR_ADMIN_KEY:adminKey,
  TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,3).toString('base64'),META_APP_ID:'100',META_APP_SECRET:'meta-test-secret',TIKTOK_APP_ID:'200',TIKTOK_APP_SECRET:'tt-test-secret'});
class MemoryVault {
  constructor(records={}){this.records=records;}
  key(){}
  async get(key){return this.records[key]||null;}
  async update(key,value){if(value===null)delete this.records[key];else this.records[key]=value;}
}
const ok=body=>({ok:true,status:200,json:async()=>body});
async function fixture(options={}){
  const cfg=options.config||config(),vault=options.vault||new MemoryVault();
  const client=options.client||{accounts:async()=>({rows:[{id:'123',name:'Test account'}]}),
    authorizeURL:(provider,state)=>'https://'+(provider==='meta'?'www.facebook.com':'business-api.tiktok.com')+'/authorize?state='+state,
    exchange:async()=>({accessToken:'test-secret-token',expiresAt:null,connectedAt:new Date().toISOString()}),
    read:async()=>({rows:[]})};
  const server=createServer({auth:memoryAuth(()=>cfg.base),connections:{config:cfg,vault,client}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));cfg.base='http://127.0.0.1:'+server.address().port;
  const admin=await bootstrap(cfg.base);
  return {cfg,vault,client,admin,base:cfg.base,request:(route,options={})=>fetch(cfg.base+'/api/connections/'+route,{...options,headers:{...headersFor(admin,cfg.base),...options.headers}}),
    close:()=>new Promise(resolve=>server.close(resolve))};
}
const bearer={Authorization:'Bearer '+adminKey};

test('encrypted token vault survives reload, serializes writes and rejects tampering',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'dasella-connector-test-')),filename=path.join(dir,'tokens.enc');
  try{
    const key=randomBytes(32).toString('base64'),vault=new TokenVault(filename,key);
    await Promise.all([vault.update('meta',{accessToken:'VERY-SECRET-META'}),vault.update('tiktok',{accessToken:'VERY-SECRET-TT'})]);
    assert.equal((await new TokenVault(filename,key).get('meta')).accessToken,'VERY-SECRET-META');
    const text=await fs.readFile(filename,'utf8');assert.ok(!text.includes('VERY-SECRET'));
    await assert.rejects(()=>new TokenVault(filename,randomBytes(32).toString('base64')).get('meta'),{code:'VAULT_DECRYPT_FAILED'});
    const modified=JSON.parse(text);modified.tag=Buffer.alloc(16).toString('base64');await fs.writeFile(filename,JSON.stringify(modified));
    await assert.rejects(()=>vault.update('meta',{accessToken:'overwritten'}),{code:'VAULT_DECRYPT_FAILED'});
    assert.equal(await fs.readFile(filename,'utf8'),JSON.stringify(modified));
  }finally{await fs.unlink(filename).catch(()=>{});await fs.rmdir(dir);}
});
test('connectors require the Admin app session and cannot use the old key login',async()=>{
  const f=await fixture();try{
    assert.equal((await fetch(f.base+'/api/connections/status',{headers:bearer})).status,401);
    const hostile=await new Promise((resolve,reject)=>getHTTP(f.base+'/api/connections/status',{headers:{...bearer,Host:'evil.invalid'}},response=>{response.resume();resolve(response.statusCode);}).on('error',reject));
    assert.equal(hostile,403);
    const response=await f.request('session',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.base},body:JSON.stringify({adminKey})});
    assert.equal(response.status,409);
    assert.equal((await f.request('status')).status,200);
    assert.equal((await f.request('meta/authorize',{method:'POST',headers:{Origin:'https://evil.invalid'}})).status,403);
    assert.equal((await f.request('meta/authorize',{method:'POST',headers:{'X-CSRF-Token':''}})).status,403);
    const logout=await fetch(f.base+'/api/auth/logout',{method:'POST',headers:headersFor(f.admin,f.base),body:'{}'});assert.equal(logout.status,200);
    assert.equal((await f.request('status')).status,401);
  }finally{await f.close();}
});
test('OAuth binds state to browser, consumes it once, stores token without returning it',async()=>{
  const f=await fixture();try{
    const start=await f.request('meta/authorize',{method:'POST',headers:bearer});assert.equal(start.status,200);
    const body=await start.json(),state=new URL(body.authorizationURL).searchParams.get('state'),cookie=start.headers.get('set-cookie').split(';')[0];
    const callback='meta/callback?state='+state+'&code=authorization-code';
    assert.equal((await f.request(callback,{redirect:'manual'})).status,400);
    const response=await f.request(callback,{headers:{Cookie:f.admin.cookie+'; '+cookie},redirect:'manual'});assert.equal(response.status,303);
    assert.ok(!response.headers.get('location').includes('token'));assert.equal((await f.vault.get('meta')).accessToken,'test-secret-token');
    assert.equal((await f.request(callback,{headers:{Cookie:f.admin.cookie+'; '+cookie},redirect:'manual'})).status,400);
    const status=await(await f.request('status',{headers:bearer})).json();assert.equal(status.providers.meta.connected,true);
    assert.ok(!JSON.stringify(status).includes('test-secret-token'));assert.equal(status.providers.meta.verifiedAt,null);
    const verified=await(await f.request('meta/test',{method:'POST',headers:bearer})).json();assert.equal(verified.ok,true);
    const after=await(await f.request('status',{headers:bearer})).json();assert.ok(after.providers.meta.verifiedAt);
  }finally{await f.close();}
});
test('expired tokens do not call providers; environment token cannot be falsely disconnected',async()=>{
  let calls=0;const cfg=config();cfg.tiktok.token='environment-token';
  const f=await fixture({config:cfg,vault:new MemoryVault({meta:{accessToken:'expired',expiresAt:1}}),client:{read:async()=>{calls++;return {rows:[]};}}});
  try{
    const expired=await f.request('meta/accounts',{headers:bearer});assert.equal(expired.status,401);assert.equal(calls,0);
    assert.equal((await f.request('tiktok/disconnect',{method:'DELETE',headers:bearer})).status,409);
  }finally{await f.close();}
});
test('Meta uses token header, redacts pagination URLs and keeps conversions separate from CRM',async()=>{
  const seen=[];
  const client=new ProviderClient(config(),{fetcher:async(url,options)=>{
    seen.push({url:new URL(url),options});
    if(url.pathname.endsWith('/insights'))return ok({data:[{date_start:'2026-11-01',account_id:'123',spend:'10.5',impressions:'100',clicks:'8',actions:[{action_type:'lead',value:'3'}]}],paging:{cursors:{after:'safe-cursor'},next:'https://graph.facebook.com/next?access_token=NEVER-RETURN'}});
    return ok({account_id:'123',name:'Account',currency:'USD',timezone_name:'America/New_York'});
  }});
  const report=await client.read('meta','insights','SECRET-HEADER',new URLSearchParams({account_id:'123',start:'2026-11-01',end:'2026-11-02'}));
  assert.equal(seen[0].options.headers.Authorization,'Bearer SECRET-HEADER');assert.ok(!seen[0].url.search.includes('SECRET-HEADER'));
  assert.equal(report.nextCursor,'safe-cursor');assert.ok(!JSON.stringify(report).includes('NEVER-RETURN'));
  assert.equal(report.rows[0].spend,10.5);assert.equal(report.rows[0].internalResults,null);assert.equal(report.rows[0].closedCustomers,null);
  assert.equal(report.account.currency,'USD');assert.equal(report.timezonePolicy,'account_local');
});
test('TikTok validates account access, encodes reporting dimensions and preserves IDs as strings',async()=>{
  const seen=[];
  const client=new ProviderClient(config(),{fetcher:async(url,options)=>{
    const u=new URL(url);seen.push({u,options});
    if(u.pathname.includes('oauth2/advertiser/get'))return ok({code:0,data:{list:[{advertiser_id:'7000000000000000001'}]}});
    if(u.pathname.includes('advertiser/info'))return ok({code:0,data:{list:[{advertiser_id:'7000000000000000001',name:'TT',currency:'VND',timezone:'Asia/Ho_Chi_Minh'}]}});
    if(u.pathname.includes('report/integrated/get'))return ok({code:0,data:{list:[{dimensions:{ad_id:'7000000000000000002',stat_time_day:'2026-11-01 00:00:00'},metrics:{spend:'12000',impressions:'100',clicks:'5',conversion:'1'}}],page_info:{total_page:2}}});
    throw new Error('Unexpected endpoint');
  }});
  const report=await client.read('tiktok','insights','TT-SECRET',new URLSearchParams({account_id:'7000000000000000001',start:'2026-11-01',end:'2026-11-02'}));
  assert.equal(report.nextPage,2);assert.equal(report.rows[0].entityId,'7000000000000000002');assert.equal(report.rows[0].internalResults,null);
  const request=seen.find(s=>s.u.pathname.includes('report/integrated/get'));
  assert.deepEqual(JSON.parse(request.u.searchParams.get('dimensions')),['ad_id','stat_time_day']);assert.equal(request.options.headers['Access-Token'],'TT-SECRET');
  await assert.rejects(()=>client.read('tiktok','campaigns','TT-SECRET',new URLSearchParams({account_id:'999'})),{code:'ACCOUNT_NOT_AUTHORIZED'});
});
test('provider errors never leak upstream messages or secrets; retries are bounded',async()=>{
  const client=new ProviderClient(config(),{fetcher:async()=>({ok:false,status:400,json:async()=>({error:{code:190,message:'access_token=SUPER-SECRET'}})})});
  await assert.rejects(()=>client.meta('me','TOKEN'),error=>error.code==='REAUTHORIZE_REQUIRED'&&!error.message.includes('SUPER-SECRET'));
  let count=0;const retry=new ProviderClient(config(),{wait:async()=>{},fetcher:async()=>{count++;return {ok:false,status:429,text:async()=>'',json:async()=>({error:{code:4}})};}});
  await assert.rejects(()=>retry.meta('me','TOKEN'),{code:'RATE_LIMITED'});assert.equal(count,3);
  const tt=new ProviderClient(config(),{fetcher:async()=>ok({code:40001,message:'SECRET-ERROR'})});
  await assert.rejects(()=>tt.tiktok('campaign/get','TOKEN'),error=>error.code==='PROVIDER_ERROR'&&!error.message.includes('SECRET-ERROR'));
});
test('OAuth generates provider-specific URLs and exchanges tokens only server-side',async()=>{
  const cfg=config(),calls=[];
  const client=new ProviderClient(cfg,{fetcher:async(url,options)=>{
    calls.push({url:new URL(url),options});
    if(String(url).includes('tiktok'))return ok({code:0,data:{access_token:'TT-TOKEN',advertiser_ids:['900000000000000001']}});
    return ok({access_token:'META-TOKEN',expires_in:3600});
  }});
  assert.equal(new URL(client.authorizeURL('meta','STATE')).searchParams.get('scope'),'ads_read');
  assert.equal(new URL(client.authorizeURL('tiktok','STATE')).searchParams.get('redirect_uri'),cfg.base+'/api/connections/tiktok/callback');
  const meta=await client.exchange('meta','ONE-TIME-CODE');assert.equal(meta.accessToken,'META-TOKEN');assert.ok(meta.expiresAt>Date.now());
  assert.equal(calls.length,2);assert.equal(calls[1].url.searchParams.get('grant_type'),'fb_exchange_token');
  const tt=await client.exchange('tiktok','TT-CODE');assert.deepEqual(tt.advertiserIds,['900000000000000001']);
  assert.equal(calls[2].options.method,'POST');assert.equal(JSON.parse(calls[2].options.body).auth_code,'TT-CODE');
  assert.ok(!('Access-Token'in calls[2].options.headers));
});
test('bad live report dates and IDs are rejected, and unconfigured backend fails closed',async()=>{
  const client=new ProviderClient(config(),{fetcher:async()=>{throw new Error('No network allowed');}});
  await assert.rejects(()=>client.read('meta','campaigns','TOKEN',new URLSearchParams({account_id:'../me'})),{code:'INVALID_ID'});
  await assert.rejects(()=>client.insights('meta','TOKEN',new URLSearchParams({start:'2026-11-31',end:'2026-12-01'}),{id:'123'}),{code:'INVALID_DATE'});
  const cfg=config();cfg.adminKey='';const f=await fixture({config:cfg});
  try{assert.equal((await fetch(f.base+'/api/connections/status',{headers:bearer})).status,401);}finally{await f.close();}
});
