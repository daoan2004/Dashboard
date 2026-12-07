const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let status,next=null,lastQuery=null;
function message(text,success=false){$('connection-message').textContent=text;$('connection-message').hidden=!text;$('connection-message').classList.toggle('success',success);}
async function api(path,method='GET',body){
  const response=await fetch('./api/connections/'+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok){const error=new Error(data.error?.message||'Không đọc được dữ liệu kết nối.');error.code=data.error?.code;error.status=response.status;
    if(response.status===401&&error.code==='ADMIN_REQUIRED'){showLogin();}throw error;}
  return data;
}
function showLogin(){status=null;next=null;lastQuery=null;$('connection-login').hidden=false;$('connection-workspace').hidden=true;$('admin-key').value='';$('live-result').textContent='Dữ liệu thật sẽ hiển thị ở đây.';$('account-suggestions').replaceChildren();$('live-next').hidden=true;}
function render(){
  $('connection-login').hidden=true;$('connection-workspace').hidden=false;
  $('provider-cards').innerHTML=Object.entries(status.providers).map(([provider,p])=>`<article class="provider-card"><div class="provider-top"><span class="provider-icon ${provider}">${provider==='meta'?'f':'♪'}</span><div><h2>${provider==='meta'?'Facebook / Meta':'TikTok Ads'}</h2><small>${esc(p.version)} · quyền đọc</small></div><span class="state ${p.connected?'connected':''}">${p.expired?'Token hết hạn':p.connected?'Có token':'Chưa kết nối'}</span></div><div class="provider-info"><div>Ứng dụng: <strong>${p.configured?'Đã cấu hình':'Thiếu '+esc(p.missing.join(', '))}</strong></div><div>Kho token: <strong>${p.vaultError?esc(p.vaultError):p.credentialSource==='server_environment'?'Biến môi trường máy chủ':p.credentialSource==='encrypted_vault'?'Đã mã hóa':'Chưa có token'}</strong></div><div>Kiểm tra API: <strong>${p.verifiedAt?esc(new Date(p.verifiedAt).toLocaleString('vi-VN')):'Chưa kiểm tra trong phiên máy chủ này'}</strong></div><div>Hết hạn: ${p.expiresAt?esc(new Date(p.expiresAt).toLocaleString('vi-VN')):'Chưa có thời điểm xác định'}</div><div>Callback: <code>${esc(p.callbackURL)}</code></div></div><div class="provider-actions"><button data-authorize="${provider}" ${!p.configured||p.vaultError?'disabled':''}>${p.connected?'Cấp quyền lại':'Kết nối'}</button><button class="secondary" data-test="${provider}" ${!p.connected?'disabled':''}>Kiểm tra API</button><button class="secondary remove" data-disconnect="${provider}" ${!p.connected?'disabled':''}>Xóa token cục bộ</button></div></article>`).join('');
  document.querySelectorAll('[data-authorize]').forEach(button=>button.onclick=()=>withButton(button,async()=>{
    const result=await api(button.dataset.authorize+'/authorize','POST');location.assign(result.authorizationURL);
  }));
  document.querySelectorAll('[data-test]').forEach(button=>button.onclick=()=>withButton(button,async()=>{
    const result=await api(button.dataset.test+'/test','POST');await refresh();message(`API phản hồi thành công: ${result.accountCountOnPage} tài khoản trong trang kiểm tra${result.hasMore?' (còn trang tiếp)':''}.`,true);
  }));
  document.querySelectorAll('[data-disconnect]').forEach(button=>button.onclick=()=>withButton(button,async()=>{
    const result=await api(button.dataset.disconnect+'/disconnect','DELETE');await refresh();message(result.note,true);
  }));
}
async function withButton(button,fn){button.disabled=true;message('');try{await fn();}catch(error){message(error.message);}finally{if(button.isConnected)button.disabled=false;}}
async function refresh(){status=await api('status');render();}
$('connection-login').onsubmit=event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');
  withButton(button,async()=>{const adminKey=$('admin-key').value;$('admin-key').value='';await api('session','POST',{adminKey});await refresh();});
};
$('connection-logout').onclick=()=>withButton($('connection-logout'),async()=>{await api('session','DELETE');showLogin();message('Đã đăng xuất.',true);});
function updateFields(){
  const resource=$('live-resource').value;
  $('live-account').required=!['accounts','pages'].includes(resource);$('live-account').disabled=!$('live-account').required;
  for(const id of ['live-start','live-end','live-level']){$(id).disabled=resource!=='insights';$(id).required=resource==='insights';}
  const pages=$('live-resource').querySelector('[value=pages]');pages.disabled=$('live-provider').value!=='meta';
  if(pages.disabled&&resource==='pages'){$('live-resource').value='accounts';updateFields();}
  next=null;$('live-next').hidden=true;
  $('result-meta').textContent='';$('live-source').textContent='CHƯA ĐỌC';$('live-result').textContent='Chọn dữ liệu rồi bấm Đọc API.';
}
async function read(query){
  next=null;$('live-next').hidden=true;$('account-suggestions').replaceChildren();$('live-result').textContent='Đang gọi nền tảng…';
  const params=new URLSearchParams(query.params);
  const result=await api(query.provider+'/'+query.resource+'?'+params);
  $('live-result').textContent=JSON.stringify(result,null,2);$('live-source').textContent='API THẬT';
  $('result-meta').textContent=`${result.rows?.length||0} dòng · ${result.account?.currency||'Tiền tệ theo tài khoản'} · ${result.account?.timezone||'Múi giờ theo tài khoản nguồn'} · ${new Date(result.retrievedAt).toLocaleString('vi-VN')}`;
  next=result.nextCursor?{cursor:result.nextCursor}:result.nextPage?{page:result.nextPage}:null;
  lastQuery=query;$('live-next').hidden=!next;
  if(query.resource==='accounts')for(const account of result.rows||[]){
    const button=document.createElement('button');button.type='button';button.textContent=account.name+' · '+account.id;
    button.onclick=()=>{$('live-account').value=account.id;$('live-resource').value='campaigns';updateFields();};$('account-suggestions').append(button);
  }
}
$('explorer-form').onsubmit=event=>{event.preventDefault();withButton($('live-read'),async()=>{
  const params={};if($('live-account').required)params.account_id=$('live-account').value.trim();
  if($('live-resource').value==='insights'){params.start=$('live-start').value;params.end=$('live-end').value;params.level=$('live-level').value;}
  try{await read({provider:$('live-provider').value,resource:$('live-resource').value,params});}
  catch(error){$('live-result').textContent='Không đọc được API: '+error.message;$('live-source').textContent='API LỖI';throw error;}
});};
$('live-next').onclick=()=>withButton($('live-next'),async()=>{
  if(next&&lastQuery){try{await read({...lastQuery,params:{...lastQuery.params,...next}});}catch(error){$('live-result').textContent='Không đọc được trang tiếp: '+error.message;throw error;}}
});
$('live-provider').onchange=updateFields;$('live-resource').onchange=updateFields;
const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'});
$('live-end').value=today;$('live-start').value=today;updateFields();
if(document.documentElement.dataset.mode==='static'){$('static-guide').hidden=false;}
else {
  try{await refresh();if(new URLSearchParams(location.search).has('connected')){history.replaceState(null,'',location.pathname);message('Đã lưu token phía máy chủ. Bấm “Kiểm tra API” để xác nhận quyền đọc.',true);}}
  catch(error){showLogin();if(error.code!=='ADMIN_REQUIRED')message(error.message);}
}
