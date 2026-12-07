import {authRequest,demoMode} from './auth-client.js';
import {enhanceSelect} from './select-menu.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export class UserManagement {
  constructor(host){this.host=host;this.ready=false;this.editId=null;}
  async load(){
    if(demoMode()){this.host.innerHTML='<div class="card"><div class="empty">Quản lý tài khoản chạy trên backend. Bản GitHub Pages là demo công khai.</div></div>';return;}
    try{
      if(!this.ready){
        this.catalog=await authRequest('/api/users/catalog');this.setup();this.ready=true;
      }else{
        const next=await authRequest('/api/users/catalog');
        for(const key of ['products','accounts','channels'])if(JSON.stringify(next[key])!==JSON.stringify(this.catalog[key])){
          const group=this.host.querySelector(`[data-scope="${key}"]`),checked=[...group.querySelectorAll('input:checked')].map(i=>i.value);
          group.querySelectorAll('label').forEach(el=>el.remove());
          group.insertAdjacentHTML('beforeend','<label><input type="checkbox" value="*">Tất cả</label>'+next[key].map(item=>`<label><input type="checkbox" value="${esc(item.id)}">${esc(item.name)}</label>`).join(''));
          this.setScope(key,checked);
        }
        this.catalog=next;
      }
      await this.refresh();
    }catch(error){this.host.textContent=error.message;}
  }
  setup(){
    const c=this.catalog;
    this.host.innerHTML=`<div class="users-layout"><article class="card"><div class="card-heading"><div><h2>Thành viên workspace</h2><p>Tài khoản cá nhân, vai trò và phạm vi sản phẩm/tài sản.</p></div><button class="btn primary" data-new-user>+ Tạo tài khoản</button></div><div class="table-wrap"><table class="users-table"><thead><tr><th>Thành viên</th><th>Vai trò</th><th>Phạm vi</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody data-user-rows></tbody></table></div></article>
      <article class="card user-editor"><div class="card-heading"><h2 data-editor-title>Tạo tài khoản</h2><span class="mini-tag">ADMIN</span></div><form data-user-form><div data-user-message role="status" hidden></div><div class="user-fields"><label>Tên hiển thị<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label><label>Email<input name="email" type="email" required maxlength="254" autocomplete="off"></label><label>Vai trò<select name="role" id="user-role">${Object.entries(c.roles).map(([key,p])=>`<option value="${key}">${esc(p.label)}</option>`).join('')}</select></label><label>Mật khẩu tạm thời<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required placeholder="Tối thiểu 12 ký tự"></label></div>
      <p class="table-note">Tài khoản mới và tài khoản được đặt lại mật khẩu phải đổi mật khẩu ở lần đăng nhập tiếp theo.</p>
      ${[['products','Sản phẩm'],['accounts','Tài khoản quảng cáo'],['channels','Page / Kênh']].map(([key,title])=>`<fieldset data-scope="${key}"><legend>${title}</legend><label><input type="checkbox" value="*">Tất cả</label>${c[key].map(item=>`<label><input type="checkbox" value="${esc(item.id)}">${esc(item.name)}</label>`).join('')}</fieldset>`).join('')}
      <label class="user-enabled"><input name="enabled" type="checkbox" checked>Tài khoản đang hoạt động</label><div class="user-editor-actions"><button class="btn primary" type="submit">Lưu tài khoản</button><button class="btn secondary" type="button" data-cancel-user>Hủy chỉnh sửa</button></div></form></article></div>
      <article class="card user-audit"><div class="card-heading"><div><h2>Nhật ký tài khoản & xuất dữ liệu</h2><p>100 thao tác gần nhất; không ghi mật khẩu.</p></div></div><div class="table-wrap"><table><thead><tr><th>Thời điểm</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th></tr></thead><tbody data-user-audit></tbody></table></div></article>`;
    this.form=this.host.querySelector('[data-user-form]');
    this.host.querySelector('[data-new-user]').onclick=()=>{this.edit(null);this.form.elements.name.focus();};
    this.host.querySelector('[data-cancel-user]').onclick=()=>this.edit(null);
    this.form.elements.role.onchange=()=>this.defaults(this.form.elements.role.value);
    this.form.addEventListener('change',event=>{const input=event.target;if(!input.matches('fieldset input'))return;
      const group=input.closest('fieldset');if(input.value==='*'&&input.checked)group.querySelectorAll('input:not([value="*"])').forEach(i=>i.checked=false);
      else if(input.checked)group.querySelector('[value="*"]').checked=false;
    });
    this.form.onsubmit=event=>{event.preventDefault();this.save();};
    enhanceSelect(this.form.elements.role);this.edit(null);
  }
  defaults(role){
    for(const key of ['products','accounts','channels'])this.setScope(key,role==='mb'||role==='social'?(key==='products'?['*']:[]):['*']);
  }
  setScope(key,values){this.host.querySelectorAll(`[data-scope="${key}"] input`).forEach(input=>input.checked=values.includes(input.value));}
  edit(user){
    this.editId=user?.id||null;this.host.querySelector('[data-editor-title]').textContent=user?'Chỉnh sửa tài khoản':'Tạo tài khoản';
    this.form.reset();this.form.elements.name.value=user?.name||'';this.form.elements.email.value=user?.email||'';
    this.form.elements.role.value=user?.role||'leader';this.form.elements.role.dispatchEvent(new Event('change'));
    this.form.elements.password.required=!user;this.form.elements.password.placeholder=user?'Để trống để giữ mật khẩu hiện tại':'Tối thiểu 12 ký tự';
    this.form.elements.enabled.checked=user?.enabled??true;this.form.elements.enabled.disabled=!user;
    if(user)for(const key of ['products','accounts','channels'])this.setScope(key,user[key]);
    this.host.querySelector('[data-user-message]').hidden=true;
  }
  async refresh(){
    const [members,audit]=await Promise.all([authRequest('/api/users'),authRequest('/api/users/audit')]);this.users=members.users;
    const scope=user=>['products','accounts','channels'].map((key,i)=>(['SP','TKQC','Kênh'][i])+': '+(user[key].includes('*')?'Tất cả':user[key].length)).join(' · ');
    this.host.querySelector('[data-user-rows]').innerHTML=this.users.map(user=>`<tr><td>${esc(user.name)}<small>${esc(user.email)}</small></td><td>${esc(user.roleLabel)}</td><td>${esc(scope(user))}</td><td><span class="status ${user.enabled?'proven':'stopped'}">${user.enabled?'Hoạt động':'Đã khóa'}</span>${user.mustChangePassword?'<small>Cần đổi mật khẩu</small>':''}</td><td><button class="text-btn" data-edit-user="${user.id}">Sửa quyền / khóa</button></td></tr>`).join('');
    this.host.querySelectorAll('[data-edit-user]').forEach(button=>button.onclick=()=>this.edit(this.users.find(user=>user.id===button.dataset.editUser)));
    this.host.querySelector('[data-user-audit]').innerHTML=audit.events.map(event=>`<tr><td>${esc(new Date(event.at).toLocaleString('vi-VN'))}</td><td>${esc(event.actorName)}</td><td>${esc(event.action)}</td><td>${esc(event.target)}</td></tr>`).join('');
  }
  async save(){
    const button=this.form.querySelector('[type=submit]'),msg=this.host.querySelector('[data-user-message]');button.disabled=true;msg.hidden=true;
    const body={name:this.form.elements.name.value,email:this.form.elements.email.value,role:this.form.elements.role.value};
    if(this.form.elements.password.value)body.password=this.form.elements.password.value;
    if(this.editId)body.enabled=this.form.elements.enabled.checked;
    for(const key of ['products','accounts','channels'])body[key]=[...this.host.querySelectorAll(`[data-scope="${key}"] input:checked`)].map(input=>input.value);
    try{
      const result=await authRequest('/api/users'+(this.editId?'/'+this.editId:''),{method:this.editId?'PATCH':'POST',body});
      this.form.elements.password.value='';if(result.reauthenticate){location.replace('./login.html');return;}
      await this.refresh();this.edit(null);msg.textContent='Đã lưu tài khoản. Các phiên của tài khoản vừa sửa đã bị thu hồi.';msg.hidden=false;
    }catch(error){msg.textContent=error.message;msg.hidden=false;}
    finally{button.disabled=false;}
  }
}
