// Consultas sobre o estado v2 (espaços → pastas → listas → tarefas). Regras de negócio ficam em @shared/domain.js.
import { dueOf, statusesOf, statusOf, prio, OUT_OF_SCOPE, PRIO_FLAGS } from '@shared/domain.js';
export { statusesOf };

export const listById = (S, id) => S.lists.find(l => l.id === id);
export const spaceById = (S, id) => S.spaces.find(s => s.id === id);
export const folderById = (S, id) => S.folders.find(f => f.id === id);
export const userById = (S, id) => S.users.find(u => u.id === id);
export const tagById = (S, id) => S.tags.find(g => g.id === id);
export const taskById = (S, id) => S.tasks.find(t => t.id === id);
export const listOfTask = (S, t) => listById(S, t.list_id);
export const childrenOf = (S, id) => S.tasks.filter(t => t.parent_id === id);
export const fieldsOf = (S, lid) => S.fields.filter(f => f.list_id === lid);
export const tagsOfSpace = (S, sid) => S.tags.filter(g => g.space_id === sid);
export const pagesOf = (S, sid) => S.pages.filter(p => p.space_id === sid);
export const listsOfSpace = (S, sid) => S.lists.filter(l => l.space_id === sid);

/** Etapas de uma lista no formato que o domínio espera (id = número da etapa). */
export const etapasOf = (S, lid) => S.stages.filter(e => e.list_id === lid).map(e => ({ ...e, id: e.num }));

export const tasksOfList = (S, lid, { subtasks = false } = {}) => S.tasks.filter(t => t.list_id === lid && (subtasks || !t.parent_id));
/** Tarefas que contam para o progresso: fora da etapa "Depois" em listas com etapas. */
export const scoped = (S, list, tasks) => (list?.settings?.stages ? tasks.filter(t => t.etapa !== OUT_OF_SCOPE) : tasks);

export const statusesOfTask = (S, t) => statusesOf(listOfTask(S, t));
export const statusOfTask = (S, t) => statusOf(listOfTask(S, t), t.status);
export const isDoneT = (S, t) => statusOfTask(S, t).type === 'done';

export const dueT = (S, t) => dueOf(t, listOfTask(S, t)?.settings?.stages ? etapasOf(S, t.list_id) : []);
export const isLateT = (S, t, now) => { const d = dueT(S, t); return !!d && !isDoneT(S, t) && now > +d; };

export const PRIOS = [
  { k: 'P1', n: 'Urgente', c: PRIO_FLAGS.P1 },
  { k: 'P2', n: 'Alta', c: PRIO_FLAGS.P2 },
  { k: 'P3', n: 'Normal', c: PRIO_FLAGS.P3 },
  { k: 'P4', n: 'Baixa', c: PRIO_FLAGS.P4 },
];
export const prioInfo = t => PRIOS.find(p => p.k === prio(t));

export const timeSpent = (t, now = Date.now()) => t.time.reduce((s, e) => s + ((e.end || now) - e.start), 0);
export const runningTimer = (t, userId) => t.time.find(e => !e.end && (userId == null || e.user_id === userId));
export const fmtDur = ms => {
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
export const fmtClock = ms => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

/** Caminho legível: Espaço / Pasta / Lista. */
export function pathOf(S, lid) {
  const l = listById(S, lid);
  if (!l) return [];
  const sp = spaceById(S, l.space_id), f = l.folder_id ? folderById(S, l.folder_id) : null;
  return [sp, f, l].filter(Boolean);
}

export const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);

const pad = n => String(n).padStart(2, '0');
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Data curta e amigável: Hoje, Amanhã, Ontem, "qua 10/12". */
export function friendlyDay(ts, now = Date.now()) {
  if (!ts) return '';
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  const n = new Date(now); n.setHours(0, 0, 0, 0);
  const diff = Math.round((d - n) / 864e5);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  const wd = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()];
  return `${wd} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}
export function timeAgo(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `há ${Math.floor(s / 86400)} d`;
  return new Date(ts).toLocaleDateString('pt-BR');
}

export const COLORS = ['#7b68ee', '#6366f1', '#2f6bf0', '#0aa5a5', '#12915a', '#84a61b', '#d18a00', '#e5622a', '#d92d4a', '#c2338a', '#8a8f98', '#3d4049'];

export const go = path => { location.hash = '#/' + path; };

/** Data 'AAAA-MM-DD' (ou instante local) como dd/mm, sem passar pelo fuso: o mesmo dia em qualquer lugar. */
export const fDay = v => {
  if (!v) return '—';
  if (typeof v === 'string') { const [, m, d] = v.split('-'); return `${d}/${m}`; }
  const x = new Date(v); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`;
};
