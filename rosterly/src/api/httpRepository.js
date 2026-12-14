// REST repository for the future Node.js + Express + MySQL backend.
// Endpoint contract (all JSON, relative to VITE_API_BASE_URL):
//   GET    /workspace                      -> full workspace snapshot
//   PUT    /:collection/:id                -> upsert employees | brands | brandProcesses | processes | pods | assignments | holidays | leaves
//   DELETE /:collection/:id
//   PUT    /rosters/:month                 -> save a month's roster (weeklyOffs, covers, overrides, status)
//   PUT    /settings                       -> save settings
//   POST   /activity                       -> append an activity entry
// The scheduling engine (src/services) is framework-free and can run unchanged on the server.
import { API_CONFIG } from './config.js';

async function request(path, options = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), API_CONFIG.timeoutMs);
  try {
    const res = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      ...options,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    if (!res.ok) throw new Error(`${options.method || 'GET'} ${path} failed (${res.status})`);
    return res.status === 204 ? null : res.json();
  } finally {
    clearTimeout(t);
  }
}

export const httpRepository = {
  kind: 'api',
  label: 'Connected to API',
  async load() {
    return { workspace: await request('/workspace'), fresh: false };
  },
  async commit(ws, change) {
    if (!change) return;
    const { type, collection, item, id, month, roster } = change;
    if (type === 'upsert') return request(`/${collection}/${encodeURIComponent(item.id)}`, { method: 'PUT', body: item });
    if (type === 'remove') return request(`/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (type === 'roster') return request(`/rosters/${month}`, { method: 'PUT', body: roster });
    if (type === 'settings') return request('/settings', { method: 'PUT', body: ws.settings });
    if (type === 'activity') return request('/activity', { method: 'POST', body: item });
  },
  async reset() {
    throw new Error('Resetting is only available with local demo data.');
  },
};
