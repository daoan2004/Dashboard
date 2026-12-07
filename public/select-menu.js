const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
const check = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg>';
let activeMenu;

// Keep the native select as the form value; render one consistent, accessible menu.
export function enhanceSelect(select) {
  if (select.dataset.enhanced) return;
  select.dataset.enhanced = 'true';
  const label = select.labels?.[0]?.cloneNode(true);
  label?.querySelectorAll('select').forEach(node => node.remove());
  const caption = select.getAttribute('aria-label') || label?.textContent.trim() || select.id;
  const wrapper = document.createElement('div');
  wrapper.className = 'select-control';
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.className = 'select-trigger'; trigger.id = select.id + '-trigger';
  trigger.setAttribute('role', 'combobox'); trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', select.id + '-menu');
  const value = document.createElement('span'); value.className = 'select-value';
  trigger.append(value); trigger.insertAdjacentHTML('beforeend', chevron);
  const menu = document.createElement('div');
  menu.className = 'select-menu'; menu.id = select.id + '-menu'; menu.hidden = true;
  menu.setAttribute('role', 'listbox'); menu.setAttribute('aria-label', caption);
  select.after(wrapper); wrapper.append(trigger); document.body.append(menu);
  // An explicit label also allows clicking the caption to focus the control.
  if (select.labels?.[0]) select.labels[0].htmlFor = trigger.id;
  select.hidden = true; select.setAttribute('aria-hidden', 'true'); select.tabIndex = -1;
  let cursor = 0, prefix = '', prefixTimer;
  const items = () => [...menu.children];
  const available = () => items().filter(item => item.getAttribute('aria-disabled') !== 'true');
  const mark = () => {
    items().forEach((item, index) => item.classList.toggle('is-focused', index === cursor));
    const item = items()[cursor];
    if (item) {
      trigger.setAttribute('aria-activedescendant', item.id);
      if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
      else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight) {
        menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
      }
    }
  };
  const close = (focus = false) => {
    menu.hidden = true; trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant'); wrapper.classList.remove('is-open');
    if (activeMenu?.menu === menu) activeMenu = null;
    if (focus) trigger.focus();
  };
  const position = () => {
    const rect = trigger.getBoundingClientRect(), inset = 12;
    const width = Math.min(Math.max(rect.width, select.id === 'role' ? 235 : 192), innerWidth - inset * 2);
    menu.style.width = width + 'px';
    menu.style.left = Math.max(inset, Math.min(rect.left, innerWidth - width - inset)) + 'px';
    const below = innerHeight - rect.bottom - inset - 8, above = rect.top - inset - 8;
    const up = below < Math.min(menu.scrollHeight, 260) && above > below;
    menu.style.maxHeight = Math.max(80, Math.min(300, up ? above : below)) + 'px';
    menu.style.top = (up ? Math.max(inset, rect.top - menu.offsetHeight - 8) : rect.bottom + 8) + 'px';
    menu.dataset.side = up ? 'up' : 'down';
  };
  const sync = () => {
    value.textContent = select.selectedOptions[0]?.textContent || 'Chọn…';
    trigger.disabled = select.disabled;
    trigger.setAttribute('aria-label', caption + ': ' + value.textContent);
    menu.replaceChildren();
    [...select.options].forEach((option, index) => {
      const item = document.createElement('div');
      item.className = 'select-option'; item.id = `${select.id}-option-${index}`;
      item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(option.selected));
      item.setAttribute('aria-disabled', String(option.disabled));
      const text = document.createElement('span'); text.textContent = option.textContent;
      item.append(text); item.insertAdjacentHTML('beforeend', check);
      item.onpointermove = () => { if (!option.disabled) { cursor = index; mark(); } };
      item.onpointerdown = event => event.preventDefault();
      item.onclick = () => choose(index);
      menu.append(item);
    });
    if (select.disabled) close();
    else if (!menu.hidden) { cursor = Math.max(0, select.selectedIndex); mark(); position(); }
  };
  const choose = index => {
    const option = select.options[index];
    if (!option || option.disabled || select.disabled) return;
    const changed = select.selectedIndex !== index;
    select.selectedIndex = index; sync(); close(true);
    if (changed) {
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  const open = () => {
    if (select.disabled) return;
    activeMenu?.close();
    sync(); cursor = Math.max(0, select.selectedIndex);
    menu.hidden = false; wrapper.classList.add('is-open'); trigger.setAttribute('aria-expanded', 'true');
    activeMenu = { menu, trigger, close, position }; position(); mark();
  };
  trigger.onclick = () => menu.hidden ? open() : close();
  trigger.onkeydown = event => {
    if (event.key === 'Tab') { close(); return; }
    if (event.key === 'Escape') { if (!menu.hidden) { event.preventDefault(); event.stopPropagation(); close(); } return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (menu.hidden) { open(); if (event.key.startsWith('Arrow')) return; }
      const enabled = available(), current = enabled.indexOf(items()[cursor]);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 :
        (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
      cursor = items().indexOf(enabled[next]); mark();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); menu.hidden ? open() : choose(cursor);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); if (menu.hidden) open();
      clearTimeout(prefixTimer); prefix += event.key.toLocaleLowerCase('vi');
      const match = available().find(item => item.textContent.trim().toLocaleLowerCase('vi').startsWith(prefix));
      if (match) { cursor = items().indexOf(match); mark(); }
      prefixTimer = setTimeout(() => { prefix = ''; }, 600);
    }
  };
  select.addEventListener('change', sync);
  const observer=new MutationObserver(sync);
  observer.observe(select, { attributes: true, attributeFilter: ['disabled'], childList: true, subtree: true });
  sync();
  return { sync,destroy(){close();observer.disconnect();clearTimeout(prefixTimer);select.removeEventListener('change',sync);menu.remove();wrapper.remove();delete select.dataset.enhanced;select.hidden=false;select.removeAttribute('aria-hidden');select.removeAttribute('tabindex');} };
}

document.addEventListener('pointerdown', event => {
  if (activeMenu && !activeMenu.menu.contains(event.target) && !activeMenu.trigger.contains(event.target)) activeMenu.close();
});
window.addEventListener('resize', () => activeMenu?.position());
window.addEventListener('scroll', event => {
  if (activeMenu && !activeMenu.menu.contains(event.target)) activeMenu.position();
}, true);
