import {configFromEnv,TokenVault,ConnectorError,fail,random,digest,same,cookie,cookies} from './security.mjs';
import {ProviderClient} from './providers.mjs';

const SESSION='dasella_connector_session';
async function readJSON(req){
  if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'JSON_REQUIRED','Yêu cầu Content-Type: application/json.');
  let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>4096)fail(413,'BODY_TOO_LARGE','Nội dung quá dài.');}
  let body;try{body=JSON.parse(text||'{}');}catch{fail(400,'INVALID_JSON','JSON không hợp lệ.');}
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'INVALID_JSON','JSON phải là object.');return body;
}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(value));};
export function createConnectionRouter(options={}){
  const config=options.config||configFromEnv(),vault=options.vault||new TokenVault(config.vaultPath,config.encryptionKey);
  const client=options.client||new ProviderClient(config,options);
  const sessions=new Map(),states=new Map(),attempts=new Map(),checks=new Map();
  const prune=()=>{
    for(const map of [sessions,states,attempts])for(const [key,value]of map)if(value.expires<Date.now())map.delete(key);
  };
  const ready=()=>{if(config.adminKey.length<32)fail(503,'ADMIN_NOT_CONFIGURED','Cấu hình CONNECTOR_ADMIN_KEY ngẫu nhiên ít nhất 32 ký tự trong .env.');};
  function sameOrigin(req,required=false){
    const origin=req.headers.origin;
    if(origin&&origin!==config.base)fail(403,'ORIGIN_DENIED','Nguồn yêu cầu không hợp lệ.');
    if(required&&!origin&&!req.headers.authorization)fail(403,'ORIGIN_REQUIRED','Thiếu Origin hoặc Bearer token.');
    const fetchSite=req.headers['sec-fetch-site'];if(fetchSite==='cross-site')fail(403,'ORIGIN_DENIED','Không nhận yêu cầu từ website khác.');
  }
  function auth(req){
    if(options.authorize)return options.authorize(req);
    ready();const header=req.headers.authorization||'';
    if(header.startsWith('Bearer ')&&same(digest(header.slice(7)),digest(config.adminKey)))return;
    const session=sessions.get(digest(cookies(req)[SESSION]||''));
    if(!session||session.expires<Date.now())fail(401,'ADMIN_REQUIRED','Đăng nhập quản trị kết nối trước.');
  }
  async function tokenFor(provider){
    const stored=await vault.get(provider);
    if(stored?.expiresAt&&stored.expiresAt<=Date.now())fail(401,'REAUTHORIZE_REQUIRED','Token đã hết hạn. Cấp quyền lại.');
    const token=stored?.accessToken||config[provider].token;
    if(!token)fail(409,'NOT_CONNECTED','Chưa có kết nối. Cấp quyền hoặc cấu hình token trên máy chủ.');return token;
  }
  async function status(){
    const providers={};
    for(const provider of ['meta','tiktok']){
      const c=config[provider];let stored=null,vaultError=null;
      try{stored=await vault.get(provider);}catch(error){vaultError=error.code||'VAULT_UNAVAILABLE';}
      const token=stored?.accessToken||c.token;
      const expired=!!stored?.expiresAt&&stored.expiresAt<=Date.now();
      const check=checks.get(provider);
      providers[provider]={configured:!!(c.id&&c.secret),connected:!!token&&!expired&&!vaultError,expired,
        expiresAt:stored?.expiresAt?new Date(stored.expiresAt).toISOString():null,connectedAt:stored?.connectedAt||null,
        credentialSource:stored?'encrypted_vault':c.token?'server_environment':null,
        verifiedAt:check?.tokenHash===digest(token||'')?check.verifiedAt:null,
        callbackURL:config.base+`/api/connections/${provider}/callback`,version:c.version,vaultError,
        missing:[...(!c.id?[`${provider.toUpperCase()}_APP_ID`]:[]),...(!c.secret?[`${provider.toUpperCase()}_APP_SECRET`]:[])],
        scope:provider==='meta'?c.scopes:[],capabilities:provider==='meta'?['accounts','campaigns','adsets','ads','insights','pages']:['accounts','campaigns','adsets','ads','insights']};
    }
    return {mode:'backend',providers,notes:['Đây là kết nối quản trị dùng chung một workspace.','Trạng thái có token chưa đồng nghĩa đã kiểm tra quyền trên nền tảng.','Facebook có workspace dữ liệu thật và đồng bộ riêng; Tổng quan/TikTok vẫn dùng dữ liệu mẫu. API Explorer đọc trực tiếp từng trang nguồn.']};
  }
  const handle=async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/connections'))return false;
    try{
      prune();
      if(req.headers.host!==new URL(config.base).host)fail(403,'HOST_DENIED','Mở backend bằng đúng PUBLIC_BASE_URL được cấu hình.');
      if(url.pathname==='/api/connections/session'&&req.method==='POST'){
        if(options.authorize)fail(409,'USE_APP_LOGIN','Đăng nhập bằng tài khoản Admin tại /login.html.');
        ready();sameOrigin(req);
        const ip=req.socket.remoteAddress||'local';let rate=attempts.get(ip);
        if(!rate){rate={count:0,expires:Date.now()+300000};attempts.set(ip,rate);}
        if(++rate.count>10)fail(429,'LOGIN_RATE_LIMIT','Đã thử đăng nhập nhiều lần. Chờ 5 phút rồi thử lại.');
        const body=await readJSON(req);
        if(typeof body.adminKey!=='string'||!same(digest(body.adminKey),digest(config.adminKey)))fail(401,'INVALID_ADMIN_KEY','Khóa quản trị không đúng.');
        const id=random();if(sessions.size>=128)sessions.delete(sessions.keys().next().value);
        sessions.set(digest(id),{expires:Date.now()+28800000});res.setHeader('Set-Cookie',cookie(SESSION,id,config));
        send(res,200,{authenticated:true});return true;
      }
      if(url.pathname==='/api/connections/session'&&req.method==='DELETE'){
        if(options.authorize)fail(409,'USE_APP_LOGIN','Đăng xuất từ ứng dụng.');
        await auth(req);sameOrigin(req,true);sessions.delete(digest(cookies(req)[SESSION]||''));
        res.setHeader('Set-Cookie',cookie(SESSION,'',config,0));send(res,200,{authenticated:false});return true;
      }
      const match=url.pathname.match(/^\/api\/connections\/(meta|tiktok)\/callback$/);
      if(match&&req.method==='GET'){
        const provider=match[1],state=url.searchParams.get('state'),entry=states.get(state);
        const name='dasella_oauth_'+provider;
        if(!entry||entry.provider!==provider||entry.expires<Date.now()||!same(entry.binding,digest(cookies(req)[name]||'')))fail(400,'INVALID_OAUTH_STATE','Phiên cấp quyền không hợp lệ hoặc đã hết hạn. Bắt đầu lại từ trang kết nối.');
        if(options.authorize){const actor=await auth(req);if(actor.id!==entry.actorId)fail(403,'OAUTH_USER_MISMATCH','Tiếp tục bằng tài khoản đã bắt đầu cấp quyền.');}
        states.delete(state);res.setHeader('Set-Cookie',cookie(name,'',config,0,`/api/connections/${provider}/callback`));
        if(url.searchParams.has('error'))fail(400,'AUTHORIZATION_DECLINED','Người dùng hoặc nền tảng chưa cấp quyền.');
        const code=url.searchParams.get(provider==='meta'?'code':'auth_code');
        if(!code||code.length>4096)fail(400,'AUTHORIZATION_CODE_MISSING','Không nhận được mã cấp quyền hợp lệ.');
        const credentials=await client.exchange(provider,code);
        await vault.update(provider,credentials);checks.delete(provider);
        res.writeHead(303,{Location:'/connections.html?connected='+provider,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();return true;
      }
      const actor=await auth(req);sameOrigin(req,!['GET','HEAD'].includes(req.method));
      if(options.csrf&&!['GET','HEAD'].includes(req.method))options.csrf(req);
      if(url.pathname==='/api/connections/status'&&req.method==='GET'){send(res,200,await status());return true;}
      const route=url.pathname.match(/^\/api\/connections\/(meta|tiktok)\/(authorize|test|disconnect|accounts|campaigns|adsets|ads|insights|pages)$/);
      if(!route)fail(404,'NOT_FOUND','Không có API kết nối này.');
      const [,provider,action]=route;
      if(action==='authorize'&&req.method==='POST'){
        vault.key?.();
        const state=random(),binding=random(),authorizationURL=client.authorizeURL(provider,state);
        if(states.size>=128)states.delete(states.keys().next().value);
        states.set(state,{provider,binding:digest(binding),actorId:actor?.id,expires:Date.now()+600000});
        res.setHeader('Set-Cookie',cookie('dasella_oauth_'+provider,binding,config,600,`/api/connections/${provider}/callback`));
        send(res,200,{authorizationURL,expiresIn:600});return true;
      }
      if(action==='disconnect'&&req.method==='DELETE'){
        if(config[provider].token)fail(409,'ENV_TOKEN_CONFIGURED','Token trong biến môi trường vẫn đang tồn tại. Xóa token đó khỏi .env và khởi động lại trước.');
        await vault.update(provider,null);checks.delete(provider);send(res,200,{disconnected:true,note:'Đã xóa token cục bộ. Quyền đã cấp trên nền tảng chưa bị thu hồi.'});return true;
      }
      const token=await tokenFor(provider);
      if(action==='test'&&req.method==='POST'){
        const result=await client.accounts(provider,token);
        const verifiedAt=new Date().toISOString();checks.set(provider,{tokenHash:digest(token),verifiedAt});
        send(res,200,{ok:true,provider,verifiedAt,accountCountOnPage:result.rows.length,hasMore:!!(result.nextPage||result.nextCursor)});return true;
      }
      if(req.method!=='GET')fail(405,'READ_ONLY','API dữ liệu chỉ hỗ trợ đọc.');
      if((url.searchParams.get('cursor')||'').length>2048)fail(400,'INVALID_CURSOR','Cursor quá dài.');
      const result=await client.read(provider,action,token,url.searchParams);
      send(res,200,{provider,dataMode:'live',retrievedAt:new Date().toISOString(),...result});return true;
    }catch(error){
      const known=error instanceof ConnectorError||error.name==='AuthError'||['LOGIN_REQUIRED','SESSION_REVOKED','FORBIDDEN','CSRF_INVALID','PASSWORD_CHANGE_REQUIRED','ORIGIN_DENIED','HOST_DENIED'].includes(error.code);
      send(res,known?error.status:500,{error:{code:known?error.code:'CONNECTOR_FAILED',message:known?error.message:'Không xử lý được yêu cầu kết nối. Kiểm tra cấu hình máy chủ.',...(known?error.details:{})}});
      return true;
    }
  };
  return Object.assign(handle,{client,tokenFor,config});
}
