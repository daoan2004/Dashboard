import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// Single-process persistent store. Password hashes only, never plaintext passwords.
export class UserStore {
  constructor(filename=path.resolve('.local-data/users.json')){this.filename=filename;this.queue=Promise.resolve();this.memory={version:1,users:[],audit:[]};}
  async read(){
    await this.queue;
    return this.readNow();
  }
  async readNow(){
    if(this.filename===null)return structuredClone(this.memory);
    try{
      const data=JSON.parse(await fs.readFile(this.filename,'utf8'));
      if(data.version!==1||!Array.isArray(data.users)||!Array.isArray(data.audit))throw new Error('Invalid user store');
      return data;
    }catch(error){if(error.code==='ENOENT')return {version:1,users:[],audit:[]};throw new Error('Không đọc được dữ liệu người dùng. Không ghi đè file cũ.');}
  }
  async change(fn){
    const job=this.queue.then(async()=>{
      const data=await this.readNow(),result=await fn(data);
      data.audit=data.audit.slice(-2000);
      if(this.filename===null){this.memory=structuredClone(data);return result;}
      await fs.mkdir(path.dirname(this.filename),{recursive:true,mode:0o700});
      const temp=this.filename+'.'+randomUUID()+'.tmp';
      try{await fs.writeFile(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});await fs.rename(temp,this.filename);}
      finally{await fs.unlink(temp).catch(()=>{});}
      return result;
    });
    this.queue=job.catch(()=>{});return job;
  }
}
export function audit(data,actor,action,target,details={}){
  data.audit.push({id:randomUUID(),at:new Date().toISOString(),actorId:actor?.id||null,actorName:actor?.name||'Hệ thống',action,target,details});
}
