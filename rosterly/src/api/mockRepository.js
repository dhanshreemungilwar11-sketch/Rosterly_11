// Local demonstration repository.
// Data lives in this browser's localStorage only — nothing is sent to a server.
// The UI labels this clearly ("Local demo data") so it is never mistaken for persistence.
import { createSeedWorkspace, WORKSPACE_VERSION } from '../data/index.js';

const KEY = 'rosterly:workspace';
let timer = null;
let latest = null;

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const ws = JSON.parse(raw);
    return ws.version === WORKSPACE_VERSION ? ws : null;
  } catch {
    return null;
  }
}

function writeSoon(ws) {
  latest = ws;
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(latest));
    } catch {
      /* storage full or blocked (private mode): the session keeps working in memory */
    }
  }, 250);
}

export const mockRepository = {
  kind: 'mock',
  label: 'Local demo data',
  async load() {
    await new Promise((r) => setTimeout(r, 350)); // keeps loading states honest in demos
    return { workspace: read() || createSeedWorkspace(), fresh: !read() };
  },
  // The mock persists the whole workspace after any change.
  async commit(ws) {
    writeSoon(ws);
  },
  async reset() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    return createSeedWorkspace();
  },
};
