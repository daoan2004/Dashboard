import {scrypt as scryptCallback,randomBytes,timingSafeEqual,createHash,randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {UserStore,audit} from './store.mjs';
import {ROLE_POLICY,permissionsFor} from './policy.mjs';

const scrypt=promisify(scryptCallback),COOKIE='dasella_session';
const digest=s=>createHash('sha256').update(String(s||'')).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);};
export class AuthError extends Error {constructor(status,code,message){super(message);Object.assign(this,{status,code});}}
const fail=(status,code,message)=>{throw new AuthError(status,code,message);};
export const publicUser=u=>({id:u.id,name:u.name,email:u.email,role:u.role,roleLabel:ROLE_POLICY[u.role].label,products:u.products,accounts:u.accounts,channels:u.channels,enabled:u.enabled,mustChangePassword:u.mustChangePassword,createdAt:u.createdAt,lastLoginAt:u.lastLoginAt||null});
export async function hashPassword(password){
  const salt=randomBytes(16).toString('base64');
  const key=await scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return `scrypt$32768$8$3$${salt}$${key.toString('base64')}`;
}
async function verifyPassword(password,hash){
  const parts=String(hash||'').split('$');
  const valid=parts.length===6&&parts[0]==='scrypt'&&parts[1]==='32768'&&parts[2]==='8'&&parts[3]==='3';
  const salt=valid?parts[4]:'unknown-user-dummy-salt';
  const key=await scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  const expected=valid?Buffer.from(parts[5],'base64'):Buffer.alloc(64);
  return valid&&expected.length===key.length&&timingSafeEqual(expected,key);
}
function password(value){if(typeof value!=='string'||value.length<12||value.length>128)fail(400,'INVALID_PASSWORD','Mật khẩu cần từ 12 đến 128 ký tự.');return value;}
function email(value){if(typeof value!=='string'||value.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value.trim()))fail(400,'INVALID_EMAIL','Email không hợp lệ.');return value.trim().toLowerCase();}
function name(value){if(typeof value!=='string'||value.trim().length<2||value.trim().length>80)fail(400,'INVALID_NAME','Tên cần từ 2 đến 80 ký tự.');return value.trim();}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
async function readJSON(req){
  if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'JSON_REQUIRED','Yêu cầu JSON.');
  let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>16384)fail(413,'BODY_TOO_LARGE','Nội dung quá dài.');}
  try{const body=JSON.parse(text||'{}');if(!body||typeof body!=='object'||Array.isArray(body))throw new Error();return body;}catch{fail(400,'INVALID_JSON','JSON không hợp lệ.');}
}
function readCookie(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}

export function createAuthService(options={}){
  const store=options.store||new UserStore(process.env.AUTH_STORE_PATH||undefined);
  const sessions=new Map(),attempts=new Map();
  const getBase=()=>typeof options.base==='function'?options.base():options.base||process.env.PUBLIC_BASE_URL||`http://127.0.0.1:${process.env.PORT||3080}`;
  const bootstrapKey=options.bootstrapKey??(process.env.AUTH_BOOTSTRAP_KEY||process.env.CONNECTOR_ADMIN_KEY||'');
  const catalog=options.catalog||(()=>({products:[],accounts:[],channels:[]}));
  function origin(req){
    const base=new URL(getBase());
    if(req.headers.host!==base.host)fail(403,'HOST_DENIED','Mở ứng dụng bằng đúng PUBLIC_BASE_URL.');
    if(req.headers.origin!==base.origin||req.headers['sec-fetch-site']==='cross-site')fail(403,'ORIGIN_DENIED','Nguồn yêu cầu không hợp lệ.');
  }
  function setCookie(res,value,maxAge=28800){res.setHeader('Set-Cookie',`${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${new URL(getBase()).protocol==='https:'?'; Secure':''}`);}
  function prune(){for(const [key,s]of sessions)if(s.expires<=Date.now()||s.idle<=Date.now())sessions.delete(key);for(const [key,r]of attempts)if(r.expires<=Date.now())attempts.delete(key);}
  function session(req,res,user){
    sessions.delete(digest(readCookie(req)));const id=random(),csrf=random();
    if(sessions.size>=2048)sessions.delete(sessions.keys().next().value);
    sessions.set(digest(id),{userId:user.id,version:user.version,csrf,expires:Date.now()+28800000,idle:Date.now()+1800000});
    setCookie(res,id);return {user:publicUser(user),permissions:permissionsFor(user.role),csrfToken:csrf};
  }
  async function principal(req,{allowPasswordChange=false}={}){
    prune();if(req.headers.host!==new URL(getBase()).host)fail(403,'HOST_DENIED','Mở ứng dụng bằng đúng PUBLIC_BASE_URL.');
    const s=sessions.get(digest(readCookie(req)));
    if(!s)fail(401,'LOGIN_REQUIRED','Bạn cần đăng nhập.');
    const user=(await store.read()).users.find(u=>u.id===s.userId);
    if(!user||!user.enabled||user.version!==s.version){sessions.delete(digest(readCookie(req)));fail(401,'SESSION_REVOKED','Phiên đăng nhập đã bị thu hồi. Đăng nhập lại.');}
    if(user.mustChangePassword&&!allowPasswordChange)fail(403,'PASSWORD_CHANGE_REQUIRED','Đổi mật khẩu tạm thời trước khi tiếp tục.');
    s.idle=Date.now()+1800000;return user;
  }
  async function requirePermission(req,permission){const user=await principal(req);if(!ROLE_POLICY[user.role][permission])fail(403,'FORBIDDEN','Bạn không có quyền thực hiện thao tác này.');return user;}
  function csrf(req){origin(req);const s=sessions.get(digest(readCookie(req)));if(!s||!same(req.headers['x-csrf-token'],s.csrf))fail(403,'CSRF_INVALID','Phiên thao tác không hợp lệ. Tải lại trang.');}
  const revoke=id=>{for(const [key,s]of sessions)if(s.userId===id)sessions.delete(key);};
  function scopes(body,role,old){
    const values=catalog(),out={};
    for(const key of ['products','accounts','channels']){
      const fallback=(old?.role!==role&&(role==='mb'||role==='social'))?[]:old?.[key]||(role==='mb'||role==='social'?[]:['*']);
      const list=body[key]===undefined?fallback:body[key];
      if(!Array.isArray(list)||list.length>200||list.some(v=>typeof v!=='string')||(list.includes('*')&&list.length!==1)||list.some(v=>v!=='*'&&!values[key].some(a=>a.id===v)))fail(400,'INVALID_SCOPE','Phạm vi sản phẩm/tài sản không hợp lệ.');
      out[key]=role==='admin'?['*']:[...new Set(list)];
    }return out;
  }
  async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/auth/')&&!url.pathname.startsWith('/api/users'))return false;
    try{
      prune();
      if(req.headers.host!==new URL(getBase()).host)fail(403,'HOST_DENIED','Mở ứng dụng bằng đúng PUBLIC_BASE_URL.');
      if(url.pathname==='/api/auth/status'&&req.method==='GET'){send(res,200,{needsSetup:(await store.read()).users.length===0,setupAvailable:bootstrapKey.length>=32});return true;}
      if(url.pathname==='/api/auth/bootstrap'&&req.method==='POST'){
        origin(req);if(bootstrapKey.length<32)fail(503,'SETUP_NOT_CONFIGURED','Cấu hình AUTH_BOOTSTRAP_KEY hoặc CONNECTOR_ADMIN_KEY trước.');
        const body=await readJSON(req);
        if(typeof body.setupKey!=='string'||!same(digest(body.setupKey),digest(bootstrapKey)))fail(403,'SETUP_KEY_INVALID','Khóa thiết lập không đúng.');
        if((await store.read()).users.length)fail(409,'ALREADY_CONFIGURED','Admin đầu tiên đã được tạo.');
        const hash=await hashPassword(password(body.password));
        const user=await store.change(data=>{
          if(data.users.length)fail(409,'ALREADY_CONFIGURED','Admin đầu tiên đã được tạo.');
          const u={id:randomUUID(),name:name(body.name),email:email(body.email),role:'admin',products:['*'],accounts:['*'],channels:['*'],enabled:true,passwordHash:hash,mustChangePassword:false,version:1,createdAt:new Date().toISOString()};
          data.users.push(u);audit(data,u,'setup.admin',u.id);return u;
        });send(res,201,session(req,res,user));return true;
      }
      if(url.pathname==='/api/auth/login'&&req.method==='POST'){
        origin(req);const body=await readJSON(req);
        const suppliedEmail=typeof body.email==='string'?body.email.trim().toLowerCase().slice(0,254):'';
        const ip=req.socket.remoteAddress||'unknown',keys=['ip:'+ip,'email:'+digest(suppliedEmail)];
        if(keys.some(k=>(attempts.get(k)?.count||0)>=10))fail(429,'LOGIN_RATE_LIMIT','Đã thử đăng nhập nhiều lần. Chờ 15 phút.');
        const suppliedPassword=typeof body.password==='string'&&body.password.length<=128?body.password:'';
        const user=(await store.read()).users.find(u=>u.email===suppliedEmail);
        const valid=await verifyPassword(suppliedPassword,user?.passwordHash);
        if(!valid||!user?.enabled){
          for(const key of keys){if(attempts.size>=5000)attempts.delete(attempts.keys().next().value);const record=attempts.get(key)||{count:0,expires:Date.now()+900000};record.count++;attempts.set(key,record);}
          fail(401,'LOGIN_FAILED','Email hoặc mật khẩu không đúng.');
        }
        const fresh=await store.change(data=>{const current=data.users.find(u=>u.id===user.id);if(!current?.enabled||current.version!==user.version)fail(401,'LOGIN_FAILED','Email hoặc mật khẩu không đúng.');current.lastLoginAt=new Date().toISOString();audit(data,current,'auth.login',current.id);return current;});
        send(res,200,session(req,res,fresh));return true;
      }
      if(url.pathname==='/api/auth/me'&&req.method==='GET'){
        const user=await principal(req,{allowPasswordChange:true}),s=sessions.get(digest(readCookie(req)));
        send(res,200,{user:publicUser(user),permissions:permissionsFor(user.role),csrfToken:s.csrf});return true;
      }
      if(url.pathname==='/api/auth/logout'&&req.method==='POST'){
        const user=await principal(req,{allowPasswordChange:true});csrf(req);sessions.delete(digest(readCookie(req)));setCookie(res,'',0);
        await store.change(data=>audit(data,user,'auth.logout',user.id));send(res,200,{loggedOut:true});return true;
      }
      if(url.pathname==='/api/auth/password'&&req.method==='POST'){
        const user=await principal(req,{allowPasswordChange:true});csrf(req);const body=await readJSON(req);
        if(typeof body.currentPassword!=='string'||body.currentPassword.length>128||!await verifyPassword(body.currentPassword,user.passwordHash))fail(400,'PASSWORD_INCORRECT','Mật khẩu hiện tại không đúng.');
        const hash=await hashPassword(password(body.newPassword));
        await store.change(data=>{const u=data.users.find(u=>u.id===user.id);if(u.version!==user.version)fail(409,'USER_CHANGED','Tài khoản vừa thay đổi. Đăng nhập lại.');u.passwordHash=hash;u.mustChangePassword=false;u.version++;audit(data,user,'auth.password.changed',user.id);});
        revoke(user.id);setCookie(res,'',0);send(res,200,{loginRequired:true});return true;
      }
      if(url.pathname==='/api/auth/exports'&&req.method==='POST'){
        const user=await requirePermission(req,'canExport');csrf(req);const body=await readJSON(req);
        if(typeof body.area!=='string'||!ROLE_POLICY[user.role].views.includes(body.area)||!['txt','csv'].includes(body.format))fail(403,'EXPORT_FORBIDDEN','Không được xuất khu vực này.');
        await store.change(data=>audit(data,user,'report.export',body.area,{format:body.format}));send(res,200,{allowed:true});return true;
      }
      const actor=await requirePermission(req,'manageUsers');
      if(url.pathname==='/api/users/catalog'&&req.method==='GET'){send(res,200,{roles:ROLE_POLICY,...catalog()});return true;}
      if(url.pathname==='/api/users/audit'&&req.method==='GET'){send(res,200,{events:(await store.read()).audit.slice(-100).reverse()});return true;}
      if(url.pathname==='/api/users'&&req.method==='GET'){send(res,200,{users:(await store.read()).users.map(publicUser)});return true;}
      if(url.pathname==='/api/users'&&req.method==='POST'){
        csrf(req);const body=await readJSON(req);if(!Object.hasOwn(ROLE_POLICY,body.role))fail(400,'INVALID_ROLE','Vai trò không hợp lệ.');
        const hash=await hashPassword(password(body.password)),newEmail=email(body.email);
        const user=await store.change(data=>{
          if(data.users.some(u=>u.email===newEmail))fail(409,'EMAIL_EXISTS','Email đã có tài khoản.');
          const u={id:randomUUID(),name:name(body.name),email:newEmail,role:body.role,...scopes(body,body.role),enabled:true,passwordHash:hash,mustChangePassword:true,version:1,createdAt:new Date().toISOString()};
          data.users.push(u);audit(data,actor,'user.created',u.id,{role:u.role});return u;
        });send(res,201,{user:publicUser(user)});return true;
      }
      const match=url.pathname.match(/^\/api\/users\/([a-zA-Z0-9-]+)$/);
      if(match&&req.method==='PATCH'){
        csrf(req);const body=await readJSON(req),newHash=body.password?await hashPassword(password(body.password)):null;
        const updated=await store.change(data=>{
          const u=data.users.find(u=>u.id===match[1]);if(!u)fail(404,'USER_NOT_FOUND','Không tìm thấy tài khoản.');
          const role=body.role??u.role;if(!Object.hasOwn(ROLE_POLICY,role))fail(400,'INVALID_ROLE','Vai trò không hợp lệ.');
          const enabled=body.enabled??u.enabled;if(typeof enabled!=='boolean')fail(400,'INVALID_STATUS','Trạng thái không hợp lệ.');
          if(u.role==='admin'&&u.enabled&&(role!=='admin'||!enabled)&&data.users.filter(v=>v.role==='admin'&&v.enabled).length===1)fail(409,'LAST_ADMIN','Phải giữ ít nhất một Admin đang hoạt động.');
          const nextEmail=body.email===undefined?u.email:email(body.email);
          if(data.users.some(v=>v.id!==u.id&&v.email===nextEmail))fail(409,'EMAIL_EXISTS','Email đã có tài khoản.');
          Object.assign(u,{name:body.name===undefined?u.name:name(body.name),email:nextEmail,role,enabled,...scopes(body,role,u),version:u.version+1});
          if(newHash){u.passwordHash=newHash;u.mustChangePassword=true;}
          audit(data,actor,'user.updated',u.id,{role:u.role,enabled:u.enabled,passwordReset:!!newHash,products:u.products,accounts:u.accounts,channels:u.channels});return u;
        });revoke(updated.id);send(res,200,{user:publicUser(updated),reauthenticate:updated.id===actor.id});return true;
      }
      fail(404,'NOT_FOUND','Không có API này.');
    }catch(error){send(res,error instanceof AuthError?error.status:500,{error:{code:error.code||'AUTH_FAILED',message:error instanceof AuthError?error.message:'Không xử lý được yêu cầu tài khoản. Kiểm tra dữ liệu máy chủ.'}});return true;}
  }
  return {handle,principal,requirePermission,csrf,store,base:getBase};
}
