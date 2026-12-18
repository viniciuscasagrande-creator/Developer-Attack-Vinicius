// Cliente da API. Com a senha da equipe (ou local), o nome escolhido vai no cabeçalho X-User;
// com conta individual o servidor já sabe quem é.
const USER_KEY = 'dav-user';
export const getUser = () => localStorage.getItem(USER_KEY) || '';
export const setUser = name => localStorage.setItem(USER_KEY, (name || '').trim());

async function call(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': encodeURIComponent(getUser()) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = 'Erro ' + res.status;
    try { msg = (await res.json()).error || msg; } catch { /* resposta sem JSON */ }
    if (res.status === 401 && msg === 'login') { window.dispatchEvent(new Event('dav-login')); msg = 'Sessão expirada: entre de novo.'; }
    throw new Error(msg);
  }
  const type = res.headers.get('content-type') || '';
  return type.includes('json') ? res.json() : res.text();
}
const e = encodeURIComponent;

export const api = {
  health: () => call('GET', '/health'),
  login: (password, email) => call('POST', '/login', email ? { email, password } : { password }),
  logout: () => call('POST', '/logout'),
  state: () => call('GET', '/state'),
  feed: (limit = 150) => call('GET', '/feed?limit=' + limit),
  page: id => call('GET', '/pages/' + id),
  invite: token => call('GET', '/invite/' + e(token)),
  acceptInvite: (token, body) => call('POST', '/invite/' + e(token), body),

  createSpace: b => call('POST', '/spaces', b), updateSpace: (id, b) => call('PATCH', '/spaces/' + id, b), deleteSpace: id => call('DELETE', '/spaces/' + id),
  createFolder: b => call('POST', '/folders', b), updateFolder: (id, b) => call('PATCH', '/folders/' + id, b), deleteFolder: id => call('DELETE', '/folders/' + id),
  createList: b => call('POST', '/lists', b), updateList: (id, b) => call('PATCH', '/lists/' + id, b), deleteList: id => call('DELETE', '/lists/' + id),
  createTag: b => call('POST', '/tags', b), updateTag: (id, b) => call('PATCH', '/tags/' + id, b), deleteTag: id => call('DELETE', '/tags/' + id),
  createField: b => call('POST', '/fields', b), updateField: (id, b) => call('PATCH', '/fields/' + id, b), deleteField: id => call('DELETE', '/fields/' + id),
  createView: b => call('POST', '/views', b), deleteView: id => call('DELETE', '/views/' + id),
  createPage: b => call('POST', '/pages', b), updatePage: (id, b) => call('PATCH', '/pages/' + id, b), deletePage: id => call('DELETE', '/pages/' + id),

  createTask: body => call('POST', '/tasks', body),
  updateTask: (id, body) => call('PATCH', '/tasks/' + e(id), body),
  deleteTask: id => call('DELETE', '/tasks/' + e(id)),
  setStatus: (id, status) => call('POST', `/tasks/${e(id)}/status`, { status }),
  setAssignees: (id, users) => call('PUT', `/tasks/${e(id)}/assignees`, { users }),
  setTags: (id, tags) => call('PUT', `/tasks/${e(id)}/tags`, { tags }),
  setField: (id, fid, value) => call('PUT', `/tasks/${e(id)}/fields/${fid}`, { value }),
  addDep: (id, dep) => call('POST', `/tasks/${e(id)}/deps`, { depends_on: dep }),
  removeDep: (id, dep) => call('DELETE', `/tasks/${e(id)}/deps/${e(dep)}`),
  addAttachment: (id, b) => call('POST', `/tasks/${e(id)}/attachments`, b),
  importTasks: b => call('POST', '/import/tasks', b),
  deleteAttachment: aid => call('DELETE', '/attachments/' + aid),
  startTimer: id => call('POST', `/tasks/${e(id)}/timer/start`),
  stopTimer: id => call('POST', `/tasks/${e(id)}/timer/stop`),
  addTime: (id, b) => call('POST', `/tasks/${e(id)}/time`, b),
  deleteTime: tid => call('DELETE', '/time/' + tid),
  addSub: (id, t) => call('POST', `/tasks/${e(id)}/subtasks`, { t }),
  toggleSub: (id, sid, ok) => call('PATCH', `/tasks/${e(id)}/subtasks/${sid}`, { ok }),
  deleteSub: (id, sid) => call('DELETE', `/tasks/${e(id)}/subtasks/${sid}`),
  comment: (id, txt) => call('POST', `/tasks/${e(id)}/comments`, { txt }),

  updateStage: (lid, num, body) => call('PATCH', `/lists/${lid}/stages/${num}`, body),
  startStage: (lid, num) => call('POST', `/lists/${lid}/stages/${num}/start`),
  updateAc: (id, ok) => call('PATCH', '/ac/' + id, { ok }),
  updatePd: (id, body) => call('PATCH', '/pd/' + id, body),
  updateCfg: body => call('PUT', '/cfg', body),
  setTowerAlert: (key, body) => call('PUT', '/tower/alerts/' + encodeURIComponent(key), body),
  devcentralProjects: () => call('GET', '/devcentral/projects'),
  setSpaceDevcentral: (id, project_id) => call('PUT', `/spaces/${id}/devcentral`, { project_id }),
  devcentralSync: () => call('POST', '/devcentral/sync'),
  devcentralImport: () => call('POST', '/devcentral/import-tasks'),
  createRequest: b => call('POST', '/requests', b), decideRequest: (id, b) => call('POST', `/requests/${id}/decide`, b),
  markRead: ids => call('POST', '/notifications/read', { ids }),

  createUser: b => call('POST', '/users', b),
  setUserSpaces: (id, spaces) => call('PUT', `/users/${id}/spaces`, { spaces }),
  updateUser: (id, b) => call('PATCH', '/users/' + id, b),
  inviteLink: id => call('POST', `/users/${id}/invite`),
  notifyEmail: b => call('POST', '/me/notify-email', b),
  reportEmail: b => call('POST', '/reports/email', b),
  // relatórios de projeto (avulsos)
  reports: () => call('GET', '/reports'),
  report: id => call('GET', '/reports/' + id),
  createReport: b => call('POST', '/reports', b),
  updateReport: (id, b) => call('PATCH', '/reports/' + id, b),
  deleteReport: id => call('DELETE', '/reports/' + id),
  duplicateReport: (id, b = {}) => call('POST', `/reports/${id}/duplicate`, b),
  reportVersions: id => call('GET', `/reports/${id}/versions`),
  reportVersion: (id, vid) => call('GET', `/reports/${id}/versions/${vid}`),
  restoreReportVersion: (id, vid) => call('POST', `/reports/${id}/versions/${vid}/restore`),
  importReport: b => call('POST', '/reports-import', b),
  changePassword: b => call('POST', '/me/password', b),

  undo: () => call('POST', '/undo'),
  importState: S => call('POST', '/import', S),
  reset: () => call('POST', '/reset'),
};

/** Tempo real por SSE (servidor de processo único). Reconecta sozinho. */
export function listen({ onChange, onStatus }) {
  const es = new EventSource('/api/events');
  es.addEventListener('hello', () => onStatus('live'));
  es.addEventListener('change', ev => onChange(JSON.parse(ev.data)));
  es.onerror = () => onStatus('reconnecting');
  return () => es.close();
}

/** Tempo real por consulta (Vercel): pergunta a revisão a cada poucos segundos, só com a aba visível. */
export function poll({ onRev, onStatus, every = 3000 }) {
  // Um só laço: se uma consulta já está em andamento, voltar à aba não abre um segundo.
  let stop = false, timer = null, busy = false;
  const tick = async () => {
    if (stop || busy) return;
    busy = true;
    clearTimeout(timer);
    if (document.visibilityState === 'visible') {
      try { const h = await api.health(); onStatus('live'); if (h.rev) onRev(h.rev); }
      catch { onStatus('reconnecting'); }
    }
    busy = false;
    if (!stop) timer = setTimeout(tick, every);
  };
  const onVis = () => { if (document.visibilityState === 'visible') tick(); };
  document.addEventListener('visibilitychange', onVis);
  tick();
  return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
}
