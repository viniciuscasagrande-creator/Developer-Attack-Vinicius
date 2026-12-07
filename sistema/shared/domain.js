// Regras de negócio compartilhadas entre servidor e cliente:
// status, prioridade ITIL (impacto × urgência), horas úteis e relógio de SLA.

export const STATUS = [
  { k: 'backlog', n: 'Backlog', c: '#8a8f98' },
  { k: 'todo', n: 'A fazer', c: '#7d93f0' },
  { k: 'doing', n: 'Em andamento', c: '#1240e0' },
  { k: 'review', n: 'Aguardando validação', c: '#e0a020', pause: true },
  { k: 'blocked', n: 'Bloqueado', c: '#d4002a', pause: true },
  { k: 'done', n: 'Concluído', c: '#11804a' },
];
export const STATUS_KEYS = STATUS.map(s => s.k);
export const statusName = k => (STATUS.find(s => s.k === k) || STATUS[0]).n;
export const isPause = k => !!(STATUS.find(s => s.k === k) || {}).pause;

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
  ['validacao', 'Em validação (Naila, pode olhar)'],
  ['aprovada', 'Aprovada pela Naila'],
  ['reprovada', 'Reprovada: ajustar'],
];
export const OUT_OF_SCOPE = 7;

export const prioOf = (imp, urg) => {
  const s = imp + urg;
  return s <= 2 ? 'P1' : s === 3 ? 'P2' : s === 4 ? 'P3' : 'P4';
};
export const prio = t => prioOf(t.imp, t.urg);

export const H = 36e5;

/** Milissegundos úteis entre a e b (seg–sex, das h0 às h1). */
export function biz(a, b, cfg) {
  a = +a; b = +b;
  if (!(b > a)) return 0;
  let t = new Date(a), tot = 0, guard = 0;
  while (+t < b && guard++ < 1000) {
    const w = t.getDay();
    if (w > 0 && w < 6) {
      const ds = new Date(t.getFullYear(), t.getMonth(), t.getDate(), cfg.h0);
      const de = new Date(t.getFullYear(), t.getMonth(), t.getDate(), cfg.h1);
      const s = Math.max(+t, +ds), e = Math.min(b, +de);
      if (e > s) tot += e - s;
    }
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  }
  return tot;
}

export const fmtH = h => {
  h = Math.max(0, h);
  if (h < 1) return Math.round(h * 60) + ' min';
  return (h < 10 ? h.toFixed(1).replace('.', ',') : Math.round(h)) + ' h úteis';
};

const pad = n => String(n).padStart(2, '0');
export const fD = ts => { if (!ts) return '—'; const d = new Date(ts); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); };
export const fDT = ts => { if (!ts) return '—'; const d = new Date(ts); return fD(ts) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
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
  else if (t.pauseStart) { st = 'wait'; lab = 'Pausado · ' + fmtH(left) + ' rest.'; }
  else if (pct >= 1) { st = 'breach'; lab = 'Violado há ' + fmtH(-left); }
  else if (pct >= 0.75) { st = 'risk'; lab = 'Em risco · ' + fmtH(left); }
  else { st = 'ok'; lab = 'No prazo · ' + fmtH(left); }
  return { p, st, lab, pct, el, tgt: pol.s, left, rEl, rOk, resp: !!t.respondedAt, rt: pol.r };
}

/** Prazo da atividade: o próprio, ou o fim da etapa, às 18h. */
export function dueOf(t, etapas) {
  if (t.due) { const d = parseDay(t.due); d.setHours(18); return d; }
  const e = etapas.find(x => x.id === t.etapa);
  if (e && e.e) { const d = parseDay(e.e); d.setHours(18); return d; }
  return null;
}
export const isLate = (t, etapas, now = Date.now()) => {
  const d = dueOf(t, etapas);
  return !!d && t.status !== 'done' && now > +d;
};

/**
 * Aplica a transição de status sobre o objeto da atividade (mutável) e devolve o texto do histórico.
 * Mesmas regras do painel original: o relógio começa ao sair do backlog (ou na hora, se começar antes
 * do horário planejado), pausa em "Aguardando validação"/"Bloqueado" e a resposta é a 1ª vez em andamento.
 */
export function applyStatus(t, k, cfg, now = Date.now()) {
  const prev = t.status;
  if (prev === k) return null;
  if (k !== 'backlog' && (!t.openedAt || (t.openedAt > now && k !== 'todo'))) t.openedAt = now;
  if (t.pauseStart) { t.pausedMs = (t.pausedMs || 0) + biz(t.pauseStart, now, cfg); t.pauseStart = null; }
  if (isPause(k)) t.pauseStart = now;
  if (!t.respondedAt && ['doing', 'review', 'done'].includes(k)) t.respondedAt = now;
  t.resolvedAt = k === 'done' ? now : null;
  t.status = k;
  return 'Status: ' + statusName(prev) + ' → ' + statusName(k);
}

export const pctDone = a => (a.length ? Math.round(a.filter(t => t.status === 'done').length / a.length * 100) : 0);
export const inScope = tasks => tasks.filter(t => t.etapa !== OUT_OF_SCOPE);
export const currentStage = etapas => etapas.find(e => e.id < OUT_OF_SCOPE && e.val !== 'aprovada') || etapas.find(e => e.id === 6) || etapas[0];

export function msgNaila(S) {
  const e = S.etapas.find(x => x.val === 'validacao') || currentStage(S.etapas);
  const a = S.tasks.filter(t => t.etapa === e.id);
  const sc = inScope(S.tasks);
  const next = S.etapas.find(x => x.id === e.id + 1);
  return `Naila, pode olhar: Etapa ${e.id} – ${e.n}\n\n${a.map(t => `${t.status === 'done' ? '[ok]' : '[  ]'} ${t.id} – ${t.t}`).join('\n')}\n\n` +
    `Andamento geral: ${pctDone(sc)}% concluído (${sc.filter(t => t.status === 'done').length} de ${sc.length}).\n` +
    `Checklist de aceite: ${S.ac.filter(x => x.ok).length} de ${S.ac.length} aprovados.\n` +
    `Próxima etapa: ${next && next.id < OUT_OF_SCOPE ? next.n : '—'}.`;
}
