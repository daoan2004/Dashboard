import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export const emptyState=()=>({version:1,assets:{accounts:[],pages:[]},mappings:[],ads:{},pages:{},outcomes:[],content:[],jobs:[],schedule:{enabled:false,intervalMinutes:360,lookbackDays:7,lastStartedAt:null}});
// Atomic writes, serialized within this single backend process. No access tokens here.
export class FacebookStore{
  constructor(filename=process.env.FACEBOOK_STORE_PATH||'.local-data/facebook.json'){this.filename=filename;this.state=emptyState();this.queue=Promise.resolve();this.ready=this.load();}
  async load(){
    if(this.filename===null)return;
    try{const data=JSON.parse(await fs.readFile(this.filename,'utf8'));if(data.version!==1||!data.assets||!Array.isArray(data.jobs)||!Array.isArray(data.mappings)||!Array.isArray(data.outcomes))throw new Error('schema');this.state=data;for(const job of data.jobs)if(['queued','running'].includes(job.status)){job.status='interrupted';job.error='Máy chủ đã khởi động lại. Đồng bộ lại khoảng ngày này.';}}
    catch(error){if(error.code!=='ENOENT')throw new Error('Không đọc được kho Facebook; giữ nguyên file cũ.');}
  }
  async read(){await this.ready;await this.queue;return structuredClone(this.state);}
  async change(fn){
    await this.ready;
    const pending=this.queue.then(async()=>{
      const next=structuredClone(this.state),result=await fn(next);next.jobs=next.jobs.slice(-100);
      if(this.filename!==null){await fs.mkdir(path.dirname(this.filename),{recursive:true,mode:0o700});const tmp=this.filename+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(next),{flag:'wx',mode:0o600});await fs.rename(tmp,this.filename);}finally{await fs.unlink(tmp).catch(()=>{});}}
      this.state=next;return result;
    });this.queue=pending.catch(()=>{});return pending;
  }
  catalog(){return {accounts:this.state.assets.accounts.map(a=>({id:a.id,name:a.name+' · Meta thật',stream:this.state.mappings.find(m=>m.kind==='account'&&m.id===a.id)?.stream||'Ads'})),channels:this.state.assets.pages.map(p=>({id:p.id,name:p.name+' · Facebook thật',stream:this.state.mappings.find(m=>m.kind==='page'&&m.id===p.id)?.stream||'Social'}))};}
}
