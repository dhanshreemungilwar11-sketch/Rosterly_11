// Centralised API configuration. Switch VITE_DATA_SOURCE to "api" once the
// Node.js + Express + MySQL backend is running; the UI does not change.
export const API_CONFIG = {
  dataSource: import.meta.env?.VITE_DATA_SOURCE || 'mock',
  baseUrl: (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/$/, ''),
  timeoutMs: 15000,
};

export const isMock = () => API_CONFIG.dataSource !== 'api';
