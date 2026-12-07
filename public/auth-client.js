export const demoMode=()=>document.documentElement.dataset.mode==='static';
let cachedSession;
export async function authRequest(path,{method='GET',body}={}){
  const headers={};
  if(body)headers['Content-Type']='application/json';
  if(method!=='GET'){
    const current=await getSession();headers['X-CSRF-Token']=current.csrfToken;
    if(!headers['X-CSRF-Token'])throw new Error('Phiên thao tác đã hết hạn.');
  }
  const response=await fetch('.'+path,{method,credentials:'same-origin',headers,...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok){
    if(response.status===401&&['LOGIN_REQUIRED','SESSION_REVOKED','ADMIN_REQUIRED'].includes(data.error?.code))location.replace('./login.html');
    if(data.error?.code==='PASSWORD_CHANGE_REQUIRED')location.replace('./login.html#password');
    throw Object.assign(new Error(data.error?.message||'Không thực hiện được thao tác.'),{code:data.error?.code,status:response.status});
  }
  return data;
}
export function getSession(){
  if(demoMode())return Promise.resolve({mode:'demo'});
  cachedSession ||= authRequest('/api/auth/me').catch(error=>{cachedSession=null;throw error;});
  return cachedSession;
}
export async function approveExport(area,format){if(!demoMode())await authRequest('/api/auth/exports',{method:'POST',body:{area,format}});}
export async function logout(){await authRequest('/api/auth/logout',{method:'POST',body:{}});cachedSession=null;location.replace('./login.html');}
