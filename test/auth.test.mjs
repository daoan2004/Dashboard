import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from '../server.mjs';
import {hashPassword} from '../auth/service.mjs';
import {UserStore} from '../auth/store.mjs';
import {ROLE_POLICY} from '../auth/policy.mjs';
import {configFromEnv} from '../connectors/security.mjs';
import {memoryAuth,bootstrap,headersFor,testSetupKey,testPassword} from '../test-support/auth.mjs';

let testHash;
async function fixture(){
  let base;const auth=memoryAuth(()=>base),connectionsConfig=configFromEnv({});
  Object.defineProperty(connectionsConfig,'base',{get:()=>base});
  const server=createServer({auth,connections:{config:connectionsConfig}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  const admin=await bootstrap(base);
  const call=(url,session=admin,method='GET',body)=>fetch(base+url,{method,headers:session?headersFor(session,base):{Origin:base,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  async function login(email,password=testPassword){
    const response=await call('/api/auth/login',null,'POST',{email,password});
    assert.equal(response.status,200,await response.clone().text());const data=await response.json();return {...data,cookie:response.headers.get('set-cookie').split(';')[0]};
  }
  async function seed(role,scopes={}){
    testHash ||= await hashPassword(testPassword);const email=role+'@example.test';
    await auth.store.change(data=>data.users.push({id:'test-'+role,name:'Test '+role,email,role,products:['*'],accounts:['*'],channels:['*'],enabled:true,mustChangePassword:false,passwordHash:testHash,version:1,createdAt:new Date().toISOString(),...scopes}));
    return login(email);
  }
  return {base,admin,store:auth.store,call,login,seed,close:()=>new Promise(resolve=>server.close(resolve))};
}

test('bootstrap is one-time, passwords are hashed, login cookie is HttpOnly and logout revokes it',async()=>{
  const f=await fixture();try{
    const cookie=f.admin.cookie;assert.ok(cookie.startsWith('dasella_session='));
    assert.ok((await f.store.read()).users[0].passwordHash.startsWith('scrypt$'));
    assert.ok(!JSON.stringify(await f.store.read()).includes(testPassword));
    const duplicate=await f.call('/api/auth/bootstrap',null,'POST',{setupKey:testSetupKey,name:'Other Admin',email:'other@example.test',password:testPassword});assert.equal(duplicate.status,409);
    assert.equal((await f.call('/api/meta',null)).status,401);
    const current=await(await f.call('/api/auth/me')).json();assert.equal(current.user.role,'admin');assert.ok(current.csrfToken);assert.ok(!('passwordHash'in current.user));
    assert.equal((await f.call('/api/auth/logout',f.admin,'POST',{})).status,200);
    assert.equal((await f.call('/api/report',f.admin)).status,401);
  }finally{await f.close();}
});
test('real account role overrides forged query role and scopes product/account/channel data',async()=>{
  const f=await fixture();try{
    const mb=await f.seed('mb',{products:['A'],accounts:['META-ADS-01'],channels:[]});
    const response=await f.call('/api/report?role=admin&platform=Meta&stream=Social',mb);assert.equal(response.status,200);
    const report=await response.json();assert.equal(report.scope.role,'mb');assert.equal(report.scope.stream,'Ads');
    assert.deepEqual(report.products.map(p=>p.id),['A']);assert.ok(report.accounts.every(a=>a.name==='META-ADS-01'));
    assert.ok(report.platformDetail.campaigns.every(c=>c.account==='META-ADS-01'&&c.product==='Sản phẩm A'));
    assert.deepEqual(report.platformDetail.posts,[]);assert.deepEqual(report.platformDetail.channels,[]);assert.equal(report.permissions.canExport,false);
    assert.equal((await f.call('/api/report?product=B&role=admin',mb)).status,403);
    assert.equal((await f.call('/api/users',mb)).status,403);
    assert.equal((await f.call('/api/connections/status',mb)).status,403);
    assert.equal((await f.call('/api/auth/exports',mb,'POST',{area:'facebook',format:'csv'})).status,403);
    const social=await f.seed('social',{products:['A'],accounts:[],channels:['pg1']});
    const socialReport=await(await f.call('/api/report?platform=Meta',social)).json();
    assert.equal(socialReport.scope.stream,'Social');assert.deepEqual(socialReport.platformDetail.campaigns,[]);
    assert.ok(socialReport.platformDetail.channels.every(c=>c.id==='pg1'));assert.ok(socialReport.platformDetail.posts.every(p=>p.channel==='pg1'));
  }finally{await f.close();}
});
test('all seven roles enforce screen and data boundaries; BOD cannot receive detail IDs',async()=>{
  const f=await fixture();try{
    for(const role of Object.keys(ROLE_POLICY).filter(r=>r!=='admin')){
      const session=await f.seed(role);
      const meta=await(await f.call('/api/meta',session)).json();assert.deepEqual(Object.keys(meta.roles),[role]);
      const report=await f.call('/api/report?role=admin',session);assert.equal(report.status,role==='sale'?403:200);
      assert.equal((await f.call('/api/users',session)).status,403);
      if(role==='acct')assert.equal((await f.call('/api/report?platform=Meta',session)).status,403);
      if(role==='bod'){
        const aggregate=await(await f.call('/api/report?platform=Meta',session)).json();
        assert.deepEqual(aggregate.funnels,[]);assert.deepEqual(aggregate.accounts,[]);assert.deepEqual(aggregate.platformDetail.campaigns,[]);
        assert.ok(aggregate.platformDetail.channels.every(c=>!('id'in c)&&!('owner'in c)));assert.ok(!JSON.stringify(aggregate).includes('F01'));
      }
    }
  }finally{await f.close();}
});
test('admin creates users, forces temporary password change, and revokes sessions on updates',async()=>{
  const f=await fixture();try{
    const created=await f.call('/api/users',f.admin,'POST',{name:'New member',email:'new@example.test',password:testPassword,role:'leader',products:['A'],accounts:['*'],channels:['*']});assert.equal(created.status,201);
    const user=(await created.json()).user;assert.equal(user.mustChangePassword,true);
    const temp=await f.login(user.email);assert.equal((await f.call('/api/report',temp)).status,403);
    const newPassword='New-test-password-98765';assert.equal((await f.call('/api/auth/password',temp,'POST',{currentPassword:testPassword,newPassword})).status,200);
    assert.equal((await f.call('/api/auth/me',temp)).status,401);
    const valid=await f.login(user.email,newPassword);assert.equal((await f.call('/api/report',valid)).status,200);
    assert.equal((await f.call('/api/users/'+user.id,f.admin,'PATCH',{role:'bod'})).status,200);
    assert.equal((await f.call('/api/report',valid)).status,401);
    const bod=await f.login(user.email,newPassword);assert.equal(bod.user.role,'bod');
    assert.equal((await f.call('/api/users/'+user.id,f.admin,'PATCH',{enabled:false})).status,200);
    assert.equal((await f.call('/api/auth/me',bod)).status,401);
    assert.equal((await f.call('/api/auth/login',null,'POST',{email:user.email,password:newPassword})).status,401);
  }finally{await f.close();}
});
test('last active admin, CSRF, origins, unknown roles and scope escalation are rejected',async()=>{
  const f=await fixture();try{
    assert.equal((await f.call('/api/users/'+f.admin.user.id,f.admin,'PATCH',{enabled:false})).status,409);
    assert.equal((await f.call('/api/users/'+f.admin.user.id,f.admin,'PATCH',{role:'bod'})).status,409);
    const body={name:'Invalid',email:'invalid@example.test',password:testPassword,role:'__proto__'};
    assert.equal((await f.call('/api/users',f.admin,'POST',body)).status,400);
    assert.equal((await f.call('/api/users',f.admin,'POST',{...body,role:'leader',accounts:['not-an-asset']})).status,400);
    const wrongCSRF=await fetch(f.base+'/api/users',{method:'POST',headers:{...headersFor(f.admin,f.base),'X-CSRF-Token':'wrong'},body:JSON.stringify({...body,role:'leader'})});assert.equal(wrongCSRF.status,403);
    const wrongOrigin=await fetch(f.base+'/api/auth/login',{method:'POST',headers:{Origin:'https://evil.invalid','Content-Type':'application/json'},body:JSON.stringify({email:'admin@example.test',password:testPassword})});assert.equal(wrongOrigin.status,403);
    assert.equal((await f.call('/api/auth/exports',f.admin,'POST',{area:'overview',format:'txt'})).status,200);
    const events=await(await f.call('/api/users/audit')).json();assert.ok(events.events.some(e=>e.action==='report.export'));
    assert.ok(!JSON.stringify(events).includes(testPassword));
  }finally{await f.close();}
});
test('login rate limiting applies to repeated bad credentials without exposing account existence',async()=>{
  const f=await fixture();try{
    for(let i=0;i<10;i++){
      const r=await f.call('/api/auth/login',null,'POST',{email:'unknown@example.test',password:'incorrect-password'});assert.equal(r.status,401);
      assert.equal((await r.json()).error.code,'LOGIN_FAILED');
    }
    assert.equal((await f.call('/api/auth/login',null,'POST',{email:'unknown@example.test',password:'incorrect-password'})).status,429);
  }finally{await f.close();}
});
test('user storage persists hashes and audit without plaintext passwords',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'dasella-users-test-')),filename=path.join(directory,'users.json');
  try{
    const store=new UserStore(filename),hash=await hashPassword(testPassword);
    await store.change(data=>{data.users.push({id:'persisted',passwordHash:hash});data.audit.push({action:'test'});});
    const loaded=await new UserStore(filename).read();assert.equal(loaded.users[0].passwordHash,hash);
    assert.ok(!(await fs.readFile(filename,'utf8')).includes(testPassword));
  }finally{await fs.unlink(filename).catch(()=>{});await fs.rmdir(directory);}
});
test('idle sessions expire and changing product scope invalidates current sessions',async()=>{
  const f=await fixture();const now=Date.now;
  try{
    const member=await f.seed('leader');
    assert.equal((await f.call('/api/users/'+member.user.id,f.admin,'PATCH',{products:['B']})).status,200);
    assert.equal((await f.call('/api/report',member)).status,401);
    const narrowed=await f.login(member.user.email);
    const report=await(await f.call('/api/report',narrowed)).json();assert.deepEqual(report.products.map(p=>p.id),['B']);
    Date.now=()=>now()+31*60*1000;
    assert.equal((await f.call('/api/auth/me',narrowed)).status,401);
  }finally{Date.now=now;await f.close();}
});
