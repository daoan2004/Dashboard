import {UserStore} from '../auth/store.mjs';
export const testSetupKey='TEST-ONLY-SETUP-KEY-NOT-FOR-PRODUCTION-12345';
export const testPassword='Test-only-password-12345';
export const memoryAuth=base=>({base,bootstrapKey:testSetupKey,store:new UserStore(null)});
export async function bootstrap(base){
  const response=await fetch(base+'/api/auth/bootstrap',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({setupKey:testSetupKey,name:'Test Admin',email:'admin@example.test',password:testPassword})});
  if(response.status!==201)throw new Error('Test bootstrap failed: '+await response.text());
  const data=await response.json();return {...data,cookie:response.headers.get('set-cookie').split(';')[0]};
}
export const headersFor=(session,base)=>({Cookie:session.cookie,Origin:base,'X-CSRF-Token':session.csrfToken,'Content-Type':'application/json'});
