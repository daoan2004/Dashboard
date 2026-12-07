import { randomBytes, timingSafeEqual, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export class ConnectorError extends Error {
  constructor(status,code,message,details={}) {super(message);Object.assign(this,{status,code,details});}
}
export const fail=(status,code,message)=>{throw new ConnectorError(status,code,message);};
export const random=()=>randomBytes(32).toString('base64url');
export const digest=value=>createHash('sha256').update(String(value)).digest('hex');
export function same(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);}
export function configFromEnv(env=process.env){
  const base=new URL(env.PUBLIC_BASE_URL||`http://127.0.0.1:${env.PORT||3080}`);
  if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw new Error('PUBLIC_BASE_URL phải là origin HTTP(S), không có đường dẫn.');
  if(base.protocol!=='https:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname))throw new Error('Backend công khai cần PUBLIC_BASE_URL dùng HTTPS.');
  const version=env.META_API_VERSION||'v27.0';
  if(!/^v\d+\.0$/.test(version))throw new Error('META_API_VERSION không hợp lệ');
  const ttVersion=env.TIKTOK_API_VERSION||'v1.3';
  // v2.0 reporting has a different schema; do not switch versions implicitly.
  if(ttVersion!=='v1.3')throw new Error('Connector TikTok này dùng v1.3. v2.0 cần adapter khác.');
  return {base:base.origin,adminKey:env.CONNECTOR_ADMIN_KEY||'',encryptionKey:env.TOKEN_ENCRYPTION_KEY||'',
    vaultPath:env.CONNECTOR_VAULT_PATH||path.resolve('.local-data/connections.enc'),
    meta:{id:env.META_APP_ID||'',secret:env.META_APP_SECRET||'',version,token:env.META_ACCESS_TOKEN||'',
      configId:env.META_LOGIN_CONFIG_ID||'',scopes:(env.META_SCOPES||'ads_read').split(',').map(s=>s.trim()).filter(Boolean)},
    tiktok:{id:env.TIKTOK_APP_ID||'',secret:env.TIKTOK_APP_SECRET||'',version:ttVersion,token:env.TIKTOK_ACCESS_TOKEN||''}};
}

export class TokenVault {
  constructor(filename,key){this.filename=filename;this.keyText=key;this.queue=Promise.resolve();}
  key(){
    const key=Buffer.from(this.keyText,'base64');
    if(key.length!==32||key.toString('base64')!==this.keyText)fail(503,'VAULT_NOT_CONFIGURED','TOKEN_ENCRYPTION_KEY phải là khóa ngẫu nhiên 32 byte ở dạng base64.');
    return key;
  }
  async read(){
    const key=this.key();let text;
    try{text=await fs.readFile(this.filename,'utf8');}catch(error){if(error.code==='ENOENT')return {};throw new ConnectorError(503,'VAULT_UNAVAILABLE','Không đọc được kho token.');}
    try{
      const file=JSON.parse(text);if(file.version!==1)throw new Error();
      const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(file.iv,'base64'));
      decipher.setAuthTag(Buffer.from(file.tag,'base64'));
      return JSON.parse(Buffer.concat([decipher.update(Buffer.from(file.data,'base64')),decipher.final()]).toString('utf8'));
    }catch{throw new ConnectorError(503,'VAULT_DECRYPT_FAILED','Không giải mã được kho token. Kiểm tra khóa mã hóa; không tạo đè kho cũ.');}
  }
  async get(provider){await this.queue;return (await this.read())[provider]||null;}
  async update(provider,value){
    const job=this.queue.then(async()=>{
      const data=await this.read();if(value===null)delete data[provider];else data[provider]=value;
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key(),iv);
      const encrypted=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
      const serialized=JSON.stringify({version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')});
      await fs.mkdir(path.dirname(this.filename),{recursive:true,mode:0o700});
      const temp=this.filename+'.'+random()+'.tmp';
      try {await fs.writeFile(temp,serialized,{mode:0o600,flag:'wx'});await fs.rename(temp,this.filename);}
      finally {await fs.unlink(temp).catch(()=>{});}
    });
    this.queue=job.catch(()=>{});return job;
  }
}

export const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split(/=(.*)/s)).filter(a=>a.length>1).map(([k,v])=>[k,v]));
export const cookie=(name,value,config,maxAge=28800,cookiePath='/api/connections')=>`${name}=${value}; HttpOnly; SameSite=Lax; Path=${cookiePath}; Max-Age=${maxAge}${new URL(config.base).protocol==='https:'?'; Secure':''}`;
export function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))fail(400,'INVALID_DATE','Ngày phải theo định dạng YYYY-MM-DD.');
  const date=new Date(value+'T00:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)fail(400,'INVALID_DATE','Ngày không hợp lệ.');return value;
}
export function dateRange(params){
  const start=validDate(params.get('start')),end=validDate(params.get('end'));
  if(start>end||(Date.parse(end)-Date.parse(start))/86400000>30)fail(400,'INVALID_RANGE','Mỗi lần đọc báo cáo tối đa 31 ngày, ngày bắt đầu không sau ngày kết thúc.');
  return {start,end};
}
export function numericId(value){if(!/^\d{1,30}$/.test(String(value||'')))fail(400,'INVALID_ID','ID tài khoản/phần tử chỉ được chứa chữ số.');return String(value);}
export function pageNumber(params){const page=Number(params.get('page')||1);if(!Number.isInteger(page)||page<1||page>10000)fail(400,'INVALID_PAGE','Số trang không hợp lệ.');return page;}
export const numberOrNull=value=>value==null||value===''||!Number.isFinite(Number(value))?null:Number(value);
