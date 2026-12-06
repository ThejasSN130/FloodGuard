export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export async function api(path, options = {}) {
  const headers = { ...options.headers };
  if (options.body !== undefined && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: 'include' });
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error(`The server returned an unreadable response (${response.status})`); }
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}

export function mediaUrl(path) {
  if (!path) return '';
  return path.startsWith('http') ? path : `${API_URL.replace(/\/api$/, '')}${path}`;
}
