// GitHub Pages uses the same calculations locally; npm start uses the Node API.
let engine;
export async function requestData(path) {
  if (document.documentElement.dataset.mode === 'static') {
    engine ||= import('./analytics.js');
    const { metadata, buildReport } = await engine;
    const {ROLE_POLICY,projectReport}=await import('./role-policy.js');
    const url = new URL(path, 'https://poc.invalid');
    if (url.pathname === '/api/meta') return {...metadata(),auth:{mode:'demo'},rolePolicy:ROLE_POLICY};
    if (url.pathname === '/api/report') {
      const input=Object.fromEntries(url.searchParams);
      return projectReport(buildReport(input),input.role||'leader');
    }
    throw new Error('Không tìm thấy dữ liệu');
  }
  const response = await fetch('.' + path);
  const value = await response.json();
  if (!response.ok) {
    if(response.status===401)location.replace('./login.html');
    if(value.error?.code==='PASSWORD_CHANGE_REQUIRED')location.replace('./login.html#password');
    throw new Error(value.error?.message || 'Không thể tải dữ liệu');
  }
  return value;
}
