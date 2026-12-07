const $=id=>document.getElementById(id);let csrfToken='';
const staticMode=document.documentElement.dataset.mode==='static';
function message(text){$('login-error').textContent=text;$('login-error').hidden=!text;}
function show(form){for(const id of ['login-form','setup-form','password-form'])$(id).hidden=id!==form;}
async function request(path,body){
  const response=await fetch('./api/auth/'+path,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json',...(csrfToken?{'X-CSRF-Token':csrfToken}:{})}:{},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error?.message||'Không thực hiện được yêu cầu.'),{status:response.status,code:data.error?.code});return data;
}
function passwordScreen(){show('password-form');$('login-title').textContent='Đổi mật khẩu';$('login-description').textContent='Mật khẩu mới cần từ 12 đến 128 ký tự. Bạn sẽ đăng nhập lại sau khi đổi.';}
for(const id of ['login-form','setup-form','password-form'])$(id).onsubmit=async event=>{
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type=submit]');button.disabled=true;message('');
  const body=Object.fromEntries(new FormData(form));
  try{
    if(id==='password-form'){
      if(body.newPassword!==body.confirmPassword)throw new Error('Hai mật khẩu mới chưa trùng nhau.');
      await request('password',{currentPassword:body.currentPassword,newPassword:body.newPassword});form.reset();location.replace('./login.html');return;
    }
    const result=await request(id==='setup-form'?'bootstrap':'login',body);form.reset();csrfToken=result.csrfToken;
    if(result.user.mustChangePassword)passwordScreen();else location.replace('./');
  }catch(error){message(error.message);form.querySelectorAll('input[type=password]').forEach(input=>input.value='');}
  finally{button.disabled=false;}
};
$('password-logout').onclick=async()=>{try{await request('logout',{});location.replace('./login.html');}catch(error){message(error.message);}};
if(staticMode){$('login-static').hidden=false;$('login-title').textContent='Trải nghiệm bản demo';$('login-description').textContent='Dữ liệu mô phỏng, không yêu cầu thông tin đăng nhập.';}
else {
  try{
    let current;try{current=await request('me');}catch(error){if(error.status!==401)throw error;}
    if(current){csrfToken=current.csrfToken;if(current.user.mustChangePassword||location.hash==='#password')passwordScreen();else location.replace('./');}
    else{const status=await request('status');if(status.needsSetup){show('setup-form');$('login-title').textContent='Thiết lập workspace';$('login-description').textContent='Tạo tài khoản Admin đầu tiên để bắt đầu.';if(!status.setupAvailable)message('Cần cấu hình khóa thiết lập trong .env trên máy chủ.');}else show('login-form');}
  }catch(error){message(error.message);}
}
