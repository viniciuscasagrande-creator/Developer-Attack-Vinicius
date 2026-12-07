// Cliente da API. O nome do usuário vai no cabeçalho X-User para o histórico e o feed.
const USER_KEY = 'dav-user';
export const getUser = () => localStorage.getItem(USER_KEY) || '';
export const setUser = name => localStorage.setItem(USER_KEY, name.trim());

async function call(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': encodeURIComponent(getUser()) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = 'Erro ' + res.status;
    try { msg = (await res.json()).error || msg; } catch { /* resposta sem JSON */ }
    throw new Error(msg);
  }
  const type = res.headers.get('content-type') || '';
  return type.includes('json') ? res.json() : res.text();
}

export const api = {
  state: () => call('GET', '/state'),
  feed: (limit = 120) => call('GET', '/feed?limit=' + limit),
  doc: key => call('GET', '/docs/' + key),
  createTask: body => call('POST', '/tasks', body),
  updateTask: (id, body) => call('PATCH', '/tasks/' + encodeURIComponent(id), body),
  deleteTask: id => call('DELETE', '/tasks/' + encodeURIComponent(id)),
  setStatus: (id, status) => call('POST', `/tasks/${encodeURIComponent(id)}/status`, { status }),
  addSub: (id, t) => call('POST', `/tasks/${encodeURIComponent(id)}/subtasks`, { t }),
  toggleSub: (id, sid, ok) => call('PATCH', `/tasks/${encodeURIComponent(id)}/subtasks/${sid}`, { ok }),
  deleteSub: (id, sid) => call('DELETE', `/tasks/${encodeURIComponent(id)}/subtasks/${sid}`),
  comment: (id, txt) => call('POST', `/tasks/${encodeURIComponent(id)}/comments`, { txt }),
  updateEtapa: (id, body) => call('PATCH', '/etapas/' + id, body),
  startEtapa: id => call('POST', `/etapas/${id}/start`),
  updateAc: (id, ok) => call('PATCH', '/ac/' + id, { ok }),
  updatePd: (id, body) => call('PATCH', '/pd/' + id, body),
  updateCfg: body => call('PUT', '/cfg', body),
  undo: () => call('POST', '/undo'),
  importState: S => call('POST', '/import', S),
  reset: () => call('POST', '/reset'),
};

/** Escuta as mudanças em tempo real. Reconecta sozinho (EventSource). */
export function listen({ onChange, onStatus }) {
  const es = new EventSource('/api/events');
  es.addEventListener('hello', () => onStatus('live'));
  es.addEventListener('change', e => onChange(JSON.parse(e.data)));
  es.onerror = () => onStatus('reconnecting');
  return () => es.close();
}
