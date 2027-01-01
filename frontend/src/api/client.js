/**
 * CV-CAD Inspector — FastAPI Client Wrapper
 * Centralizes all backend requests and error handling.
 */

const DEFAULT_BASE_URL = 'http://localhost:8000';

export function getApiBase() {
  return window.__CV_CAD_API_BASE__ || DEFAULT_BASE_URL;
}

async function request(path, options = {}) {
  const url = `${getApiBase()}${path}`;
  let res;
  const apiKey = window.__CV_CAD_API_KEY__;
  const headers = new Headers(options.headers || {});
  if (apiKey) headers.set('X-API-Key', apiKey);
  const requestOptions = { ...options, headers };
  try {
    res = await fetch(url, requestOptions);
  } catch (err) {
    throw new Error(`Backend unreachable at ${getApiBase()} (${err.message})`);
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body && body.detail) detail = body.detail;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res;
}

export const api = {
  health: () => request('/api/health'),

  uploadCad: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/cad/upload', { method: 'POST', body: form });
  },

  runSandboxScan: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) query.set(key, String(value));
    });
    return request(`/api/scan/sandbox${query.size ? `?${query}` : ''}`, {
      method: 'POST',
    });
  },

  autoIdentify: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) query.set(key, String(value));
    });
    return request(`/api/scan/auto-identify${query.size ? `?${query}` : ''}`, {
      method: 'POST',
    });
  },

  reconstructMesh: (fmt = 'stl') =>
    request(`/api/scan/reconstruct?fmt=${encodeURIComponent(fmt)}`, {
      method: 'POST',
    }),

  manualAlign: (sourcePoints, targetPoints) =>
    request('/api/scan/manual-align', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        src_pts: sourcePoints,
        tgt_pts: targetPoints,
      }),
    }),

  runOcr: (payload = {}) =>
    request('/api/vision/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  surfaceDiff: (formData) =>
    request('/api/vision/surface-diff', {
      method: 'POST',
      body: formData,
    }),

  getHistory: (limit = 25) => request(`/api/history?limit=${limit}`),
};
