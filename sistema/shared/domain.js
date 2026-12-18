// Regras de negócio compartilhadas entre servidor e cliente:
// status, prioridade ITIL (impacto × urgência), horas úteis e relógio de SLA.

// Status são definidos por lista. Cada status tem um "tipo", que decide o comportamento:
//  backlog (não iniciado, relógio parado) · open (a fazer) · active (em andamento) · pause (relógio pausado) · done (concluído)
export const STATUS_TYPES = [
  ['backlog', 'Não iniciado'], ['open', 'A fazer'], ['active', 'Em andamento'], ['pause', 'Pausa o SLA'], ['done', 'Concluído'],
];
export const RADAR_STATUSES = [
  { k: 'backlog', n: 'Backlog', c: '#8a8f98', type: 'backlog' },
  { k: 'todo', n: 'A fazer', c: '#7d93f0', type: 'open' },
  { k: 'doing', n: 'Em andamento', c: '#1240e0', type: 'active' },
  { k: 'review', n: 'Aguardando validação', c: '#e0a020', type: 'pause' },
  { k: 'blocked', n: 'Bloqueado', c: '#d4002a', type: 'pause' },
  { k: 'done', n: 'Concluído', c: '#11804a', type: 'done' },
];
export const DEFAULT_STATUSES = [
  { k: 'todo', n: 'A fazer', c: '#8a8f98', type: 'open' },
  { k: 'doing', n: 'Em andamento', c: '#1240e0', type: 'active' },
  { k: 'review', n: 'Em revisão', c: '#e0a020', type: 'active' },
  { k: 'done', n: 'Concluído', c: '#11804a', type: 'done' },
];
// Compatibilidade: telas e testes antigos usam STATUS (status do Radar).
export const STATUS = RADAR_STATUSES.map(s => ({ ...s, pause: s.type === 'pause' }));
export const STATUS_KEYS = STATUS.map(s => s.k);
export const statusesOf = list => (list && Array.isArray(list.statuses) && list.statuses.length ? list.statuses : RADAR_STATUSES);
export const statusOf = (list, k) => { const a = statusesOf(list); return a.find(s => s.k === k) || a[0]; };
export const statusName = (k, list) => statusOf(list, k).n;
export const isPause = (k, list) => statusOf(list, k).type === 'pause';
export const isDone = (t, list) => statusOf(list, t.status).type === 'done';
export const PRIO_FLAGS = { P1: '#d4002a', P2: '#e0a020', P3: '#1240e0', P4: '#8a8f98' };
export const PRIO_IMPURG = { P1: [1, 1], P2: [1, 2], P3: [2, 2], P4: [3, 3] };

export const LV = ['', 'Alto', 'Médio', 'Baixo'];
export const LVU = ['', 'Alta', 'Média', 'Baixa'];
export const PN = { P1: 'P1 Crítica', P2: 'P2 Alta', P3: 'P3 Média', P4: 'P4 Baixa' };
export const TIPOS = ['Incidente', 'Problema', 'Requisição de mudança', 'Requisição de serviço'];
export const TELAS = ['Gestão', 'Filtro de faixa', 'Descobrir Talentos', 'Artistas Monitorados', 'Regra de negócio', 'Cards e Coletas', 'Catálogo', 'Fora do escopo'];
export const TCOL = {
  'Gestão': '#8a8f98', 'Filtro de faixa': '#d4002a', 'Descobrir Talentos': '#1240e0', 'Artistas Monitorados': '#e0a020',
  'Regra de negócio': '#7a3cf0', 'Cards e Coletas': '#0aa5a5', 'Catálogo': '#b5338a', 'Fora do escopo': '#5d6370',
};
export const RESP = { VC: 'Vinícius', NA: 'Naila' };
export const VAL = [
  ['pendente', 'Pendente'],
  ['validacao', 'Em validação'],
  ['aprovada', 'Aprovada'],
  ['reprovada', 'Reprovada: ajustar'],
];
export const OUT_OF_SCOPE = 7;

export const prioOf = (imp, urg) => {
  const s = imp + urg;
  return s <= 2 ? 'P1' : s === 3 ? 'P2' : s === 4 ? 'P3' : 'P4';
};
export const prio = t => prioOf(t.imp, t.urg);

export const H = 36e5;

/**
 * Calendário de trabalho no horário de Brasília (UTC−3, sem horário de verão desde 2019).
 * Fixo de propósito: o servidor na Vercel roda em UTC e o navegador no fuso local; os dois precisam
 * contar as mesmas horas úteis. wall() devolve um Date para ler com getUTC*; atWall() faz o caminho inverso.
 */
export const TZ_OFF = -3 * H;
export const wall = ts => new Date(+ts + TZ_OFF);
export const atWall = (y, m, d, h = 0) => Date.UTC(y, m, d, h) - TZ_OFF;
/** Instante de um dia 'AAAA-MM-DD' às h horas (Brasília). */
export const dayAt = (s, h = 0) => { const [y, m, d] = s.split('-').map(Number); return atWall(y, m - 1, d, h); };

/** Milissegundos úteis entre a e b (seg–sex, das h0 às h1, horário de Brasília). */
export function biz(a, b, cfg) {
  a = +a; b = +b;
  if (!(b > a)) return 0;
  let t = a, tot = 0, guard = 0;
  while (t < b && guard++ < 20000) {
    const d = wall(t), y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = d.getUTCDate(), w = d.getUTCDay();
    if (w > 0 && w < 6) {
      const s = Math.max(t, atWall(y, m, dd, cfg.h0)), e = Math.min(b, atWall(y, m, dd, cfg.h1));
      if (e > s) tot += e - s;
    }
    t = atWall(y, m, dd + 1);
  }
  return tot;
}

export const fmtH = h => {
  h = Math.max(0, h);
  if (h < 1) return Math.round(h * 60) + ' min';
  return (h < 10 ? h.toFixed(1).replace('.', ',') : Math.round(h)) + ' h úteis';
};

const pad = n => String(n).padStart(2, '0');
export const fD = ts => { if (!ts) return '—'; const d = wall(ts); return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1); };
export const fDT = ts => { if (!ts) return '—'; const d = wall(ts); return fD(ts) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
export const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const parseDay = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/** Estado do relógio de SLA de uma atividade. */
export function sla(t, cfg, now = Date.now()) {
  const p = prio(t), pol = cfg.sla[p];
  if (!t.openedAt) return { p, st: 'na', lab: 'SLA não iniciado', pct: 0, tgt: pol.s, rt: pol.r };
  if (t.openedAt > now) return { p, st: 'na', lab: 'Inicia ' + fDT(t.openedAt), pct: 0, tgt: pol.s, rt: pol.r };
  const end = t.resolvedAt || now;
  let paused = t.pausedMs || 0;
  if (t.pauseStart && !t.resolvedAt) paused += biz(t.pauseStart, now, cfg);
  const el = Math.max(0, biz(t.openedAt, end, cfg) - paused), tgt = pol.s * H, pct = el / tgt;
  const rEl = t.respondedAt ? biz(t.openedAt, t.respondedAt, cfg) : el, rOk = rEl <= pol.r * H;
  const left = (tgt - el) / H;
  let st, lab;
  if (t.resolvedAt) { st = pct <= 1 ? 'met' : 'late'; lab = pct <= 1 ? 'SLA cumprido' : 'Resolvido fora do SLA'; }
  else if (t.pauseStart && pct >= 1) { st = 'breach'; lab = 'Violado há ' + fmtH(-left) + ' · pausado'; }
  else if (t.pauseStart) { st = 'wait'; lab = 'Pausado · ' + fmtH(left) + ' rest.'; }
  else if (pct >= 1) { st = 'breach'; lab = 'Violado há ' + fmtH(-left); }
  else if (pct >= 0.75) { st = 'risk'; lab = 'Em risco · ' + fmtH(left); }
  else { st = 'ok'; lab = 'No prazo · ' + fmtH(left); }
  return { p, st, lab, pct, el, tgt: pol.s, left, rEl, rOk, resp: !!t.respondedAt, rt: pol.r };
}

/** Prazo da atividade: o próprio, ou o fim da etapa, às 18h (Brasília). */
export const DUE_H = 18;
export function dueOf(t, etapas) {
  if (t.due) return new Date(dayAt(t.due, DUE_H));
  const e = etapas.find(x => x.id === t.etapa);
  if (e && e.e) return new Date(dayAt(e.e, DUE_H));
  return null;
}
export const isLate = (t, etapas, now = Date.now()) => {
  const d = dueOf(t, etapas);
  return !!d && t.status !== 'done' && now > +d;
};

/**
 * Aplica a transição de status sobre o objeto da atividade (mutável) e devolve o texto do histórico.
 * Mesmas regras do painel original: o relógio começa ao sair do backlog (ou na hora, se começar antes
 * do horário planejado), pausa em "Aguardando validação"/"Bloqueado" (e ao voltar para o Backlog) e a resposta é a 1ª vez em andamento.
 */
export function applyStatus(t, k, cfg, now = Date.now(), list = null) {
  const prev = t.status;
  if (prev === k) return null;
  const type = statusOf(list, k).type;
  if (type !== 'backlog' && (!t.openedAt || (t.openedAt > now && type !== 'open'))) t.openedAt = now;
  if (t.pauseStart) { t.pausedMs = (t.pausedMs || 0) + biz(t.pauseStart, now, cfg); t.pauseStart = null; }
  // Reaberta: o tempo em que ficou concluída não conta no SLA.
  if (t.resolvedAt && type !== 'done') t.pausedMs = (t.pausedMs || 0) + biz(t.resolvedAt, now, cfg);
  // Pausa o relógio: status de espera, ou devolvida ao Backlog depois de o SLA já ter começado.
  if (type === 'pause' || (type === 'backlog' && t.openedAt && t.openedAt <= now)) t.pauseStart = now;
  if (!t.respondedAt && ['active', 'pause', 'done'].includes(type)) t.respondedAt = now;
  t.resolvedAt = type === 'done' ? now : null;
  t.status = k;
  return 'Status: ' + statusName(prev, list) + ' → ' + statusName(k, list);
}

export const pctDone = a => (a.length ? Math.round(a.filter(t => t.status === 'done').length / a.length * 100) : 0);
export const inScope = tasks => tasks.filter(t => t.etapa !== OUT_OF_SCOPE);
export const currentStage = etapas => etapas.find(e => e.id < OUT_OF_SCOPE && e.val !== 'aprovada') || etapas.find(e => e.id === 6) || etapas[0];

/** Mensagem de validação da etapa. to: nomes de quem vai receber (vazio = saudação genérica). */
export function msgValidacao(S, to = []) {
  const names = to.filter(Boolean);
  const hi = names.length ? (names.length > 1 ? names.slice(0, -1).join(', ') + ' e ' + names.at(-1) : names[0]) + ', pode olhar' : 'Olá! Pode olhar';
  const e = S.etapas.find(x => x.val === 'validacao') || currentStage(S.etapas);
  const a = S.tasks.filter(t => t.etapa === e.id);
  const sc = inScope(S.tasks);
  const next = S.etapas.find(x => x.id === e.id + 1);
  return `${hi}: Etapa ${e.id} – ${e.n}\n\n${a.map(t => `${t.status === 'done' ? '[ok]' : '[  ]'} ${t.id} – ${t.t}`).join('\n')}\n\n` +
    `Andamento geral: ${pctDone(sc)}% concluído (${sc.filter(t => t.status === 'done').length} de ${sc.length}).\n` +
    `Checklist de aceite: ${S.ac.filter(x => x.ok).length} de ${S.ac.length} aprovados.\n` +
    `Próxima etapa: ${next && next.id < OUT_OF_SCOPE ? next.n : '—'}.`;
}

// ---------- Importação de documentos: sugere tipo ITIL e prioridade a partir do texto ----------
const ITIL_RULES = [
  ['Incidente', /inoperante|n[ãa]o funciona|n[ãa]o abre|n[ãa]o carrega|falh[ao]u?\b|\berro\b|quebrad|\bbug\b|travad|fora do ar|n[ãa]o localizad|diverg|incorret|errad|zerad|incomplet|inconsist|sem registro|corre[çc][ãa]o|corrigid|brecha|vaza|contamina/gi],
  ['Problema', /instabilidade|inst[áa]vel|recorrente|intermit|causa raiz|investigar|rastrear|origem d[oa]s? dados|regra de consolida|duplica[çc]|duplicad|blindag|hom[ôo]nim/gi],
  ['Requisição de mudança', /incluir|adicionar|acrescentar|retirar|remover|remo[çc][ãa]o|alterar|mudar|criar|implementar|exibir|mostrar|nova funcionalidade|solicita[çc][ãa]o|ajustar|implementad|implementei|nova ferramenta|criad[oa]s?|adicionad|removid|migrad|refator|su[íi]te de testes/gi],
  ['Requisição de serviço', /verificar|conferir|confirmar|acesso|d[úu]vida|esclarecer|documentar|relat[óo]rio|validar|levantar|saneamento|backup|limpeza|deploy|auditoria/gi],
];
const count = (re, s) => (s.match(re) || []).length;

/** Tipo ITIL e prioridade (P1–P4) sugeridos para uma tarefa vinda de um documento. O título pesa 3x. */
export function suggestItil(title = '', body = '') {
  const t = String(title).toLowerCase(), b = String(body).toLowerCase();
  let tipo = 'Requisição de serviço', best = 0;
  for (const [k, re] of ITIL_RULES) {
    const sc = count(re, t) * 3 + count(re, b);
    if (sc > best) { best = sc; tipo = k; }
  }
  const all = t + ' ' + b;
  const explicit = all.match(/prioridade\s*[:\-]?\s*(cr[íi]tica|urgente|alta|m[ée]dia|normal|baixa|p[1-4])/);
  let priority;
  if (explicit) {
    const v = explicit[1];
    priority = /cr[íi]tica|urgente|p1/.test(v) ? 'P1' : /alta|p2/.test(v) ? 'P2' : /baixa|p4/.test(v) ? 'P4' : 'P3';
  } else if (/cr[íi]tic|urgente|bloquea|inoperante|parad[oa]|fora do ar/.test(all)) priority = 'P1';
  else if (/quando poss[íi]vel|melhoria futura|baixa prioridade|cosm[ée]tic/.test(all)) priority = 'P4';
  else priority = tipo === 'Incidente' || tipo === 'Problema' ? 'P2' : 'P3';
  return { tipo, priority };
}

// ======================= Torre de Controle =======================
// Camada transversal: consolida todos os espaços (projetos) que a pessoa pode ver.
// Regras sem vínculo com projeto específico: qualquer espaço novo entra sozinho nos indicadores.

/** Régua de escalonamento preventivo do SLA (consumo do prazo de resolução, em horas úteis). */
export const SLA_LEVELS = [
  { k: 'normal', n: 'Normal', min: 0, act: 'Monitoramento' },
  { k: 'obs', n: 'Observação', min: 0.5, act: 'Acompanhamento' },
  { k: 'att', n: 'Atenção', min: 0.75, act: 'Notificar o responsável' },
  { k: 'crit', n: 'Crítico', min: 0.9, act: 'Escalonar para o gestor' },
  { k: 'viol', n: 'Violação', min: 1, act: 'Registrar e tratar o desvio' },
];
export const slaLevel = pct => { let r = SLA_LEVELS[0]; for (const l of SLA_LEVELS) if (pct >= l.min) r = l; return r; };

/** Status de pausa que representa impedimento (não espera de validação). */
export const isBlockedStatus = s => !!s && s.type === 'pause' && (s.k === 'blocked' || /bloq|imped/i.test(s.n || ''));

/** Limite padrão de tarefas simultâneas (WIP) por pessoa; cfg.wip substitui. */
export const WIP_DEFAULT = 5;

/** Pesos do Health Score (somam 100). Dimensão sem dados sai da conta e os pesos se redistribuem. */
export const HEALTH_W = [
  { k: 'sla', n: 'Cumprimento de SLA', w: 25 },
  { k: 'prazo', n: 'Cumprimento de prazos', w: 25 },
  { k: 'qualidade', n: 'Qualidade e aceite', w: 20 },
  { k: 'capacidade', n: 'Capacidade operacional', w: 15 },
  { k: 'riscos', n: 'Riscos e bloqueios', w: 15 },
];
export const HEALTH_ST = { ok: 'Saudável', att: 'Atenção', crit: 'Crítico', na: 'Sem dados' };

const clamp100 = v => Math.max(0, Math.min(100, Math.round(v)));

/**
 * Saúde de um projeto. Entrada já resolvida pelo chamador (sem depender do formato do estado):
 *  tasks: [{ done, started, blocked, late, hasDue, sla: {st, p} | null, assignees: [] }]
 *  ac: { ok, n } · stages: { past, late } · overloaded: pessoas do projeto acima do WIP
 * Um P1 violado ou bloqueado em aberto deixa o projeto Crítico mesmo com média boa.
 */
export function projectHealth({ tasks = [], ac = { ok: 0, n: 0 }, stages = { past: 0, late: 0 }, overloaded = 0 }) {
  const open = tasks.filter(t => !t.done), started = open.filter(t => t.started);
  const clock = tasks.filter(t => t.sla && t.sla.st !== 'na');
  const c = k => clock.filter(t => t.sla.st === k).length;
  const withDue = open.filter(t => t.hasDue);
  const parts = {
    sla: clock.length ? clamp100(100 * (c('met') + c('ok') + c('wait') + 0.5 * c('risk')) / clock.length) : null,
    prazo: withDue.length + stages.past ? clamp100(100 * (1 - (open.filter(t => t.late).length + stages.late) / (withDue.length + stages.past))) : null,
    qualidade: ac.n ? clamp100(100 * ac.ok / ac.n) : null,
    capacidade: started.length ? clamp100(100 * (1 - started.filter(t => !t.assignees.length).length / started.length) - 10 * overloaded) : null,
    riscos: open.length ? clamp100(100 * (1 - (open.filter(t => t.blocked).length + open.filter(t => t.sla?.st === 'breach').length) / open.length)) : null,
  };
  const used = HEALTH_W.filter(d => parts[d.k] != null), wsum = used.reduce((s, d) => s + d.w, 0);
  const score = wsum ? Math.round(used.reduce((s, d) => s + parts[d.k] * d.w, 0) / wsum) : null;
  const critical = open.some(t => t.sla?.p === 'P1' && (t.sla.st === 'breach' || t.blocked));
  const st = score == null ? 'na' : critical || score < 70 ? 'crit' : score < 85 ? 'att' : 'ok';
  return { score, st, parts, critical, open: open.length, done: tasks.length - open.length, total: tasks.length };
}
