// GitHub Pages uses the same calculations locally; npm start uses the Node API.
let engine;
export async function requestData(path) {
  if (document.documentElement.dataset.mode === 'static') {
    engine ||= import('./analytics.js');
    const { metadata, buildReport } = await engine;
    const url = new URL(path, 'https://poc.invalid');
    if (url.pathname === '/api/meta') return metadata();
    if (url.pathname === '/api/report') return buildReport(Object.fromEntries(url.searchParams));
    throw new Error('Không tìm thấy dữ liệu');
  }
  const response = await fetch('.' + path);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Không thể tải dữ liệu');
  return value;
}
