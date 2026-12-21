const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function handleResponse(res) {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const message =
      data?.error?.details?.[0]?.message ||
      data?.error?.message ||
      `Request failed (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}

export async function apiRequest(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers,
    body: isFormData
      ? options.body
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });

  return handleResponse(res);
}

export const api = {
  me: () => apiRequest('/api/auth/me'),
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),

  listProjects: () => apiRequest('/api/projects'),
  createProject: (payload) => apiRequest('/api/projects', { method: 'POST', body: payload }),
  getProject: (id) => apiRequest(`/api/projects/${id}`),
  deleteProject: (id) => apiRequest(`/api/projects/${id}`, { method: 'DELETE' }),
  uploadDocuments: (id, files) => {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    return apiRequest(`/api/projects/${id}/documents`, { method: 'POST', body: form });
  },
  deleteDocument: (projectId, docId) =>
    apiRequest(`/api/projects/${projectId}/documents/${docId}`, { method: 'DELETE' }),
  startIngest: (id) => apiRequest(`/api/projects/${id}/ingest`, { method: 'POST' }),
  getStatus: (id) => apiRequest(`/api/projects/${id}/status`),
  getChatHistory: (id) => apiRequest(`/api/projects/${id}/chat`),

  // Phase 3: Coach, interviews, progress, mismatch detection
  getOverview: (id) => apiRequest(`/api/projects/${id}/overview`),
  generateOverview: (id) => apiRequest(`/api/projects/${id}/overview`, { method: 'POST' }),

  listInterviews: (id) => apiRequest(`/api/projects/${id}/interviews`),
  startInterview: (id, payload) =>
    apiRequest(`/api/projects/${id}/interviews`, { method: 'POST', body: payload }),
  getInterview: (interviewId) => apiRequest(`/api/interviews/${interviewId}`),
  submitAnswer: (interviewId, answer) =>
    apiRequest(`/api/interviews/${interviewId}/answers`, { method: 'POST', body: { answer } }),

  getProgress: (id) => apiRequest(`/api/projects/${id}/progress`),

  listMismatches: (id) => apiRequest(`/api/projects/${id}/mismatches`),
  runMismatchCheck: (id, customClaimsText = '') =>
    apiRequest(`/api/projects/${id}/mismatches`, {
      method: 'POST',
      body: { customClaimsText },
    }),
  updateMismatchDecision: (projectId, mismatchId, userDecision) =>
    apiRequest(`/api/projects/${projectId}/mismatches/${mismatchId}`, {
      method: 'PATCH',
      body: { userDecision },
    }),
};

export async function streamProjectChat({ projectId, question, onSources, onToken, onDone, onError, signal }) {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
    signal,
  });

  if (!res.ok) {
    await handleResponse(res);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split('\n\n');
    buffer = frames.pop() || '';

    for (const frame of frames) {
      if (!frame.trim() || frame.startsWith(':')) continue;
      let eventName = 'message';
      let dataLine = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;

      let payload;
      try {
        payload = JSON.parse(dataLine);
      } catch {
        continue;
      }

      if (eventName === 'sources') onSources?.(payload.sources || []);
      else if (eventName === 'token') onToken?.(payload.token || '');
      else if (eventName === 'done') onDone?.(payload);
      else if (eventName === 'error') onError?.(new Error(payload.message || 'Streaming error'));
    }
  }
}
