// Relatórios: processa as tarefas visíveis (escopo, período, responsável, conteúdo) em linhas e totais.
// As regras (status, prioridade ITIL, SLA em horas úteis, prazo) vêm de @shared/domain.js e model.js.
import { sla, prio, PN, LV, LVU, OUT_OF_SCOPE, fD, fDT } from '@shared/domain.js';
import {
  listById, spaceById, pathOf, statusOfTask, isDoneT, dueT, isLateT, etapasOf, userById, tagById, timeSpent, fmtDur, childrenOf,
} from '../model.js';

export const LEVELS = [
  { k: 'full', n: 'Completo', d: 'Resumo, análises por responsável, lista e etapa, listas de atenção e o detalhe de cada atividade (descrição, SLA, tempo, checklist).' },
  { k: 'medium', n: 'Médio', d: 'Resumo, análises e as listas de atenção: atrasadas, vencendo em 7 dias, em andamento, pendentes e concluídas.' },
  { k: 'summary', n: 'Resumo', d: 'Uma página: indicadores, situação, prioridade, cumprimento do SLA e as atrasadas.' },
];
export const PERIODS = [
  ['all', 'Todo o período'], ['week', 'Esta semana'], ['month', 'Este mês'], ['last30', 'Últimos 30 dias'], ['custom', 'Personalizado'],
];
export const CONTENT = [
  ['all', 'Todas as atividades'], ['open', 'Só pendentes (não concluídas)'], ['done', 'Só concluídas'], ['late', 'Só atrasadas'],
];

// Situação de cada atividade (ordem = ordem de exibição).
export const SIT = [
  { k: 'late', n: 'Atrasada', c: '#d4002a' },
  { k: 'active', n: 'Em andamento', c: '#1240e0' },
  { k: 'pause', n: 'Aguardando / bloqueada', c: '#e0a020' },
  { k: 'pending', n: 'Pendente (não iniciada)', c: '#8a8f98' },
  { k: 'done', n: 'Concluída', c: '#11804a' },
];
export const SLA_ST = { met: 'Cumprido', late: 'Resolvido fora do SLA', breach: 'Violado', risk: 'Em risco', ok: 'No prazo', wait: 'Pausado', na: 'Não iniciado' };

/** Texto que registra a metodologia: o sistema trabalha sobre SLA e ITIL. Vai em todo relatório. */
export function methodology(cfg) {
  const s = cfg?.sla || {};
  return {
    title: 'Metodologia: gestão por SLA (ITIL)',
    lines: [
      'Este sistema trabalha sobre SLA e ITIL: toda atividade tem tipo ITIL, prioridade pela matriz impacto x urgência e prazo de resposta e de resolução em horas úteis.',
      'Tipos ITIL: Incidente, Problema, Requisição de mudança e Requisição de serviço.',
      'Prioridade (impacto x urgência, 1 alto a 3 baixo): soma até 2 = P1 Crítica; 3 = P2 Alta; 4 = P3 Média; 5 ou mais = P4 Baixa.',
      `Horário comercial: ${String(cfg?.h0 ?? 9).padStart(2, '0')}:00 às ${String(cfg?.h1 ?? 18).padStart(2, '0')}:00, dias úteis. O relógio do SLA pausa em "Aguardando validação" e "Bloqueado".`,
    ],
    table: ['P1', 'P2', 'P3', 'P4'].map(p => [PN[p], `${s[p]?.r ?? '-'} h úteis`, `${s[p]?.s ?? '-'} h úteis`]),
  };
}

const DAY = 864e5;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export function periodRange(period, from, to, now = Date.now()) {
  const today = startOfDay(now);
  if (period === 'week') { const s = new Date(today); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return [+s, +s + 7 * DAY - 1]; }
  if (period === 'month') { const s = new Date(today.getFullYear(), today.getMonth(), 1); return [+s, +new Date(today.getFullYear(), today.getMonth() + 1, 1) - 1]; }
  if (period === 'last30') return [+today - 29 * DAY, +today + DAY - 1];
  if (period === 'custom') {
    const p = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const a = p(from), b = p(to);
    return [a ? +a : -Infinity, b ? +b + DAY - 1 : Infinity];
  }
  return [-Infinity, Infinity];
}

export function scopeLabel(S, scope) {
  if (scope.startsWith('s:')) return 'Espaço: ' + (spaceById(S, +scope.slice(2))?.name || '?');
  if (scope.startsWith('l:')) return 'Lista: ' + pathOf(S, +scope.slice(2)).map(x => x.name).join(' / ');
  return 'Todos os espaços e listas';
}

/** Monta o relatório inteiro a partir do estado e das opções da janela. */
export function buildReport(S, o, now = Date.now()) {
  const [p0, p1] = periodRange(o.period, o.from, o.to, now);
  const inPeriod = ts => ts != null && ts >= p0 && ts <= p1;
  const allTime = o.period === 'all';

  const listOk = l => o.scope === 'all' || (o.scope.startsWith('s:') ? l.space_id === +o.scope.slice(2) : l.id === +o.scope.slice(2));
  const lists = new Set(S.lists.filter(listOk).map(l => l.id));

  const tasks = S.tasks.filter(t => {
    if (!lists.has(t.list_id)) return false;
    if (!o.sub && t.parent_id) return false;
    const l = listById(S, t.list_id);
    if (!o.outScope && l?.settings?.stages && t.etapa === OUT_OF_SCOPE) return false;
    if (o.who > 0 && !t.assignees.includes(o.who)) return false;
    if (o.who === -1 && t.assignees.length) return false;
    // Ativa no período: criada até o fim do período e não concluída antes do início.
    if (!allTime) {
      const born = t.created_at ?? t.openedAt ?? -Infinity;
      if (born > p1) return false;
      if (isDoneT(S, t) && t.resolvedAt && t.resolvedAt < p0) return false;
    }
    return true;
  });

  const rows = tasks.map(t => row(S, t, now)).filter(r =>
    o.content === 'open' ? r.sit !== 'done' : o.content === 'done' ? r.sit === 'done' : o.content === 'late' ? r.late : true);
  rows.sort((a, b) => SIT.findIndex(s => s.k === a.sit) - SIT.findIndex(s => s.k === b.sit) || a.prio.localeCompare(b.prio) || (a.dueTs ?? 9e15) - (b.dueTs ?? 9e15));

  const count = (key, order) => {
    const m = new Map();
    for (const r of rows) { const k = r[key] || '—'; m.set(k, (m.get(k) || 0) + 1); }
    const a = [...m.entries()];
    if (order) a.sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0])); else a.sort((x, y) => y[1] - x[1]);
    return a;
  };
  const n = k => rows.filter(r => r.sit === k).length;
  const slaRows = rows.filter(r => r.slaSt);
  const slaClosed = slaRows.filter(r => r.slaSt === 'met' || r.slaSt === 'late');
  const doneRows = rows.filter(r => r.sit === 'done');
  const doneWithDue = doneRows.filter(r => r.dueTs);

  const kpi = {
    total: rows.length,
    done: n('done'), active: n('active'), pause: n('pause'), pending: n('pending'), late: n('late'),
    open: rows.length - n('done'),
    pctDone: rows.length ? Math.round(n('done') / rows.length * 100) : 0,
    dueSoon: rows.filter(r => r.sit !== 'done' && !r.late && r.dueTs && r.dueTs - now <= 7 * DAY).length,
    doneInPeriod: allTime ? n('done') : doneRows.filter(r => inPeriod(r.resolvedTs)).length,
    createdInPeriod: allTime ? rows.length : rows.filter(r => inPeriod(r.createdTs)).length,
    onTimeDone: doneWithDue.filter(r => r.resolvedTs <= r.dueTs).length,
    doneWithDue: doneWithDue.length,
    timeMs: rows.reduce((s, r) => s + r.timeMs, 0),
    sla: Object.fromEntries(Object.keys(SLA_ST).map(k => [k, slaRows.filter(r => r.slaSt === k).length])),
    slaTotal: slaRows.length,
    slaCompliance: slaClosed.length ? Math.round(slaClosed.filter(r => r.slaSt === 'met').length / slaClosed.length * 100) : null,
    respOk: slaRows.filter(r => r.respOk === true).length,
    respTotal: slaRows.filter(r => r.respOk != null).length,
  };

  // Por responsável: total, concluídas, abertas, atrasadas, tempo.
  const people = new Map();
  for (const r of rows) {
    const names = r.assigneeNames.length ? r.assigneeNames : ['Sem responsável'];
    for (const nm of names) {
      const x = people.get(nm) || { name: nm, total: 0, done: 0, open: 0, late: 0, timeMs: 0 };
      x.total++; if (r.sit === 'done') x.done++; else x.open++; if (r.late) x.late++;
      people.set(nm, x);
    }
  }
  for (const t of tasks) for (const e of t.time) {
    if (!allTime && !inPeriod(e.start)) continue; // mesmo recorte do registro de tempo
    const nm = userById(S, e.user_id)?.name; if (!nm) continue;
    const x = people.get(nm) || { name: nm, total: 0, done: 0, open: 0, late: 0, timeMs: 0 };
    x.timeMs += (e.end || now) - e.start; people.set(nm, x);
  }

  const byList = new Map();
  for (const r of rows) {
    const x = byList.get(r.path) || { name: r.path, total: 0, done: 0, open: 0, late: 0 };
    x.total++; if (r.sit === 'done') x.done++; else x.open++; if (r.late) x.late++;
    byList.set(r.path, x);
  }

  const byStage = new Map();
  for (const r of rows) if (r.etapa) {
    const x = byStage.get(r.etapa) || { name: r.etapa, total: 0, done: 0, open: 0, late: 0 };
    x.total++; if (r.sit === 'done') x.done++; else x.open++; if (r.late) x.late++;
    byStage.set(r.etapa, x);
  }

  // Registro de tempo (relatório completo).
  const timeLog = [];
  for (const t of tasks) for (const e of t.time) {
    if (!allTime && !inPeriod(e.start)) continue;
    timeLog.push({ id: t.id, title: t.t, who: userById(S, e.user_id)?.name || '—', start: e.start, end: e.end, ms: (e.end || now) - e.start, note: e.note || '' });
  }
  timeLog.sort((a, b) => b.start - a.start);

  const periodTxt = allTime ? 'Todo o período'
    : `${PERIODS.find(p => p[0] === o.period)?.[1]}: ${isFinite(p0) ? new Date(p0).toLocaleDateString('pt-BR') : 'início'} a ${isFinite(p1) ? new Date(p1).toLocaleDateString('pt-BR') : 'hoje'}`;
  const who = o.who > 0 ? userById(S, o.who)?.name : o.who === -1 ? 'Sem responsável' : 'Todos';

  return {
    title: o.title || 'Relatório de atividades',
    level: o.level, levelName: LEVELS.find(l => l.k === o.level)?.n,
    scope: scopeLabel(S, o.scope), period: periodTxt, who, content: CONTENT.find(c => c[0] === o.content)?.[1],
    generatedAt: now, by: S.me?.name || '',
    rows, kpi,
    bySit: SIT.map(s => [s.n, n(s.k), s.c]),
    byPrio: ['P1', 'P2', 'P3', 'P4'].map(p => [PN[p], rows.filter(r => r.prio === p).length]),
    byTipo: count('tipo'),
    byStatus: count('status'),
    people: [...people.values()].sort((a, b) => b.total - a.total),
    lists: [...byList.values()].sort((a, b) => b.total - a.total),
    stages: [...byStage.values()],
    timeLog,
    method: methodology(S.cfg),
  };
}

function row(S, t, now) {
  const l = listById(S, t.list_id);
  const st = statusOfTask(S, t);
  const done = isDoneT(S, t);
  const late = isLateT(S, t, now);
  const due = dueT(S, t);
  const dueTs = due ? +due : null;
  const sit = done ? 'done' : late ? 'late' : st.type === 'active' ? 'active' : st.type === 'pause' ? 'pause' : 'pending';
  let prazo;
  if (done) prazo = !dueTs ? 'Concluída' : (t.resolvedAt || now) <= dueTs ? 'Concluída no prazo' : `Concluída com ${Math.max(1, Math.ceil(((t.resolvedAt || now) - dueTs) / DAY))} dia(s) de atraso`;
  else if (!dueTs) prazo = 'Sem prazo';
  else if (late) prazo = `Atrasada há ${Math.max(1, Math.ceil((now - dueTs) / DAY))} dia(s)`;
  else { const d = Math.round((startOfDay(dueTs) - startOfDay(now)) / DAY); prazo = d === 0 ? 'Vence hoje' : d === 1 ? 'Vence amanhã' : `Vence em ${d} dias`; }
  const s = l?.settings?.sla && S.cfg?.sla ? sla(t, S.cfg, now) : null;
  const etapa = l?.settings?.stages ? etapasOf(S, t.list_id).find(e => e.id === t.etapa) : null;
  const kids = childrenOf(S, t.id);
  return {
    id: t.id, title: t.t, desc: t.d || '',
    path: pathOf(S, t.list_id).map(x => x.name).join(' / '), list: l?.name || '', space: spaceById(S, l?.space_id)?.name || '',
    status: st.n, statusColor: st.c, sit, sitName: SIT.find(x => x.k === sit).n, late,
    prio: prio(t), prioName: PN[prio(t)], tipo: t.tipo || '', impacto: LV[t.imp] || '', urgencia: LVU[t.urg] || '',
    assigneeNames: t.assignees.map(a => userById(S, a)?.name).filter(Boolean),
    tags: t.tags.map(g => tagById(S, g)?.name).filter(Boolean).join(', '),
    etapa: etapa ? `${etapa.id}. ${etapa.n}` : '',
    start: t.start || '', dueTs, dueTxt: dueTs ? fD(dueTs) + '/' + new Date(dueTs).getFullYear() : '—', prazo,
    createdTs: t.created_at || null, resolvedTs: done ? t.resolvedAt || null : null,
    openedTxt: t.openedAt ? fDT(t.openedAt) : '—', resolvedTxt: done && t.resolvedAt ? fDT(t.resolvedAt) : '—',
    slaSt: s && s.st !== 'na' ? s.st : s ? 'na' : null, slaLab: s ? s.lab : '', slaName: s ? SLA_ST[s.st] : '',
    slaPct: s && s.st !== 'na' && s.pct != null ? Math.round(s.pct * 100) : null, slaTarget: s ? `${s.rt}h / ${s.tgt}h` : '',
    respOk: s && s.st !== 'na' ? (s.resp ? s.rOk : null) : null,
    timeMs: timeSpent(t, now), timeTxt: timeSpent(t, now) ? fmtDur(timeSpent(t, now)) : '—',
    checklist: t.sub.length ? `${t.sub.filter(x => x.ok).length}/${t.sub.length}` : '',
    subtasks: kids.length ? `${kids.filter(k => isDoneT(S, k)).length}/${kids.length}` : '',
    parent: t.parent_id || '',
  };
}

export const fmtMs = ms => (ms ? fmtDur(ms) : '0m');
export const fileBase = (rep, ext) => {
  const d = new Date(rep.generatedAt);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const slug = (rep.scope.replace(/^(Espaço|Lista): /, '') || 'geral').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `Relatorio-${rep.levelName}-${slug}-${stamp}.${ext}`;
};

/** Logo em data URL (PNG), para o PDF e o Excel. */
let logoCache = null;
export async function logoDataUrl() {
  if (logoCache) return logoCache;
  const b = await (await fetch('/brand/shield-192.png')).blob();
  logoCache = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
  return logoCache;
}
