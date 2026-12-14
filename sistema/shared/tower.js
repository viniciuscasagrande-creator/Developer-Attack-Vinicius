// Torre de Controle: motor de consolidação. Recebe o estado (só o que a pessoa pode ver) e devolve
// projetos, alertas, indicadores, capacidade, cronogramas, aceite e recomendações.
// Genérico: nenhuma regra ligada a projeto específico; espaço novo entra sozinho.
// Usado pelo React (aba Torre) e pelos testes do servidor. Regras de base ficam em domain.js.
import {
  statusOf, statusesOf, sla, prio, biz, H, OUT_OF_SCOPE, parseDay, slaLevel, SLA_LEVELS, isBlockedStatus,
  WIP_DEFAULT, projectHealth, dueOf, fmtH,
} from './domain.js';

/** Severidade do alerta → prioridade ITIL usada como prazo de tratamento (tempo de resposta da política). */
export const ALERT_SEV = [
  { k: 'emerg', n: 'Emergencial', p: 'P1', cls: 'bad' },
  { k: 'crit', n: 'Crítico', p: 'P2', cls: 'bad' },
  { k: 'att', n: 'Atenção', p: 'P3', cls: 'warn' },
  { k: 'info', n: 'Informativo', p: 'P4', cls: 'info' },
];
export const sevOf = k => ALERT_SEV.find(s => s.k === k) || ALERT_SEV[3];
export const ALERT_ORIGINS = { sla: 'SLA', cronograma: 'Cronograma', tarefa: 'Tarefa', bloqueio: 'Bloqueio', capacidade: 'Capacidade', aceite: 'Aceite', risco: 'Risco', incidente: 'Incidente' };
export const ALERT_STATUS = { open: 'Aberto', ack: 'Em tratamento', closed: 'Encerrado' };
export const LEVELS = [
  { k: 'estrategico', n: 'Estratégico', d: 'Portfólio, saúde global, maiores riscos e desempenho geral' },
  { k: 'tatico', n: 'Tático', d: 'Projetos em atenção, capacidade, SLAs em risco e etapas comprometidas' },
  { k: 'operacional', n: 'Operacional', d: 'Tarefas críticas, bloqueios, incidentes, vencimentos e fila de ação' },
];

/** Soma horas úteis a um instante (mesmo calendário de biz()). */
export function addBiz(ts, hours, cfg) {
  let t = +ts, left = hours * H, guard = 0;
  while (left > 0 && guard++ < 400) {
    const d = new Date(t), w = d.getDay();
    const ds = +new Date(d.getFullYear(), d.getMonth(), d.getDate(), cfg.h0), de = +new Date(d.getFullYear(), d.getMonth(), d.getDate(), cfg.h1);
    if (w === 0 || w === 6 || t >= de) { t = +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, cfg.h0); continue; }
    if (t < ds) t = ds;
    const step = Math.min(left, de - t);
    t += step; left -= step;
  }
  return t;
}

const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const stageEnd = e => { const d = parseDay(e.e); d.setHours(18); return +d; };

/** Linha de tempo de status a partir do histórico ("Status: A → B"). */
function transitions(t) {
  return (t.log || []).filter(x => /^Status: /.test(x.txt)).map(x => {
    const [a, b] = x.txt.replace(/^Status: /, '').split(' → ');
    return { at: x.at, from: a, to: b };
  }).sort((x, y) => x.at - y.at);
}

/**
 * Consolida a operação.
 * opts: { now, since (início do período), wip }
 */
export function buildTower(S, { now = Date.now(), since = now - 7 * 864e5, wip } = {}) {
  const cfg = S.cfg;
  wip = wip || cfg.wip || WIP_DEFAULT;
  const lists = new Map(S.lists.map(l => [l.id, l]));
  const spaces = new Map(S.spaces.map(s => [s.id, s]));
  const users = new Map(S.users.map(u => [u.id, u]));
  const stagesOf = lid => S.stages.filter(e => e.list_id === lid).map(e => ({ ...e, id: e.num }));
  const prevSince = since - (now - since);
  const staleMs = 3 * (cfg.h1 - cfg.h0) * H; // 3 dias úteis sem movimento

  // ---- tarefas normalizadas (principais, no escopo) ----
  const rows = S.tasks.filter(t => !t.parent_id).map(t => {
    const l = lists.get(t.list_id);
    if (!l || (l.settings?.stages && t.etapa === OUT_OF_SCOPE)) return null;
    const st = statusOf(l, t.status), done = st.type === 'done';
    const s = l.settings?.sla ? sla(t, cfg, now) : null;
    const due = dueOf(t, l.settings?.stages ? stagesOf(l.id) : []);
    const tr = transitions(t);
    const doneName = statusesOf(l).filter(x => x.type === 'done').map(x => x.n);
    const reopened = tr.filter(x => doneName.includes(x.from) || x.from === 'Concluído').length;
    const lastMove = Math.max(t.created_at || 0, ...(t.log || []).map(x => x.at));
    return {
      t, l, space: l.space_id, st, done, started: st.type !== 'backlog', blocked: !done && isBlockedStatus(st),
      review: !done && st.type === 'pause' && !isBlockedStatus(st), late: !!due && !done && now > +due, due: due ? +due : null,
      hasDue: !!due, sla: s, p: prio(t), assignees: t.assignees || [], tr, reopened, lastMove,
      stale: !done && st.type === 'active' && lastMove && biz(lastMove, now, cfg) > staleMs,
    };
  }).filter(Boolean);
  const open = rows.filter(r => !r.done);
  const names = ids => ids.map(id => users.get(id)?.name).filter(Boolean).join(', ') || 'sem responsável';

  // ---- capacidade ----
  const people = S.users.filter(u => u.active).map(u => {
    const mine = open.filter(r => r.assignees.includes(u.id));
    const run = mine.filter(r => r.started);
    const hours = (S.tasks.flatMap(t => t.time || [])).filter(e => e.user_id === u.id && (e.end || now) >= since)
      .reduce((s, e) => s + Math.min(e.end || now, now) - Math.max(e.start, since), 0) / H;
    return { u, open: mine.length, run: run.length, late: mine.filter(r => r.late).length, blocked: mine.filter(r => r.blocked).length,
      high: mine.filter(r => ['P1', 'P2'].includes(r.p)).length, hours, load: run.length / wip,
      state: run.length > wip ? 'over' : run.length === 0 ? 'idle' : run.length / wip >= 0.8 ? 'high' : 'ok' };
  }).filter(x => x.open || x.u.role === 'admin' || x.u.role === 'member');
  const over = new Set(people.filter(x => x.state === 'over').map(x => x.u.id));

  // ---- cronogramas (etapas de todas as listas com etapas) ----
  const schedule = S.lists.filter(l => l.settings?.stages).flatMap(l => stagesOf(l.id).filter(e => e.id < OUT_OF_SCOPE).map(e => {
    const a = rows.filter(r => r.l.id === l.id && r.t.etapa === e.id), d = a.filter(r => r.done).length;
    const end = e.e ? stageEnd(e) : null, start = e.s ? +parseDay(e.s) : null;
    const prog = a.length ? d / a.length : 1;
    let state = 'ok';
    if (e.val === 'aprovada') state = 'done';
    else if (end && now > end && d < a.length) state = 'late';
    else if (end && start && now >= start) {
      const span = Math.max(1, end - start), used = (now - start) / span;
      if (used > 0.5 && prog + 0.25 < used) state = 'risk';
    }
    return { l, e, space: l.space_id, tasks: a, done: d, prog, start, end, state };
  }));

  // ---- aceite e governança ----
  const acceptance = S.lists.map(l => {
    const ac = S.ac.filter(a => a.list_id === l.id);
    const st = stagesOf(l.id).filter(e => e.id < OUT_OF_SCOPE);
    return { l, space: l.space_id, ac, ok: ac.filter(a => a.ok).length, stages: st,
      waiting: st.filter(e => e.val === 'validacao'), approved: st.filter(e => e.val === 'aprovada'), rejected: st.filter(e => e.val === 'reprovada'),
      review: open.filter(r => r.l.id === l.id && r.review) };
  }).filter(x => x.ac.length || x.stages.length || x.review.length);
  // tempo de homologação: entrada num status de pausa que não é bloqueio até a saída
  const homolog = [];
  for (const r of rows) {
    const pauseNames = statusesOf(r.l).filter(s => s.type === 'pause' && !isBlockedStatus(s)).map(s => s.n);
    let enter = null;
    for (const x of r.tr) {
      if (pauseNames.includes(x.to)) enter = x.at;
      else if (enter && pauseNames.includes(x.from)) { if (x.at >= since) homolog.push(biz(enter, x.at, cfg) / H); enter = null; }
    }
  }

  // ---- projetos ----
  const projects = S.spaces.map(sp => {
    const pr = rows.filter(r => r.space === sp.id);
    if (!pr.length) return null;
    const ls = S.lists.filter(l => l.space_id === sp.id);
    const ac = S.ac.filter(a => ls.some(l => l.id === a.list_id));
    const sch = schedule.filter(x => x.space === sp.id);
    const past = sch.filter(x => x.end && x.end < now);
    const hp = new Set(pr.filter(r => !r.done).flatMap(r => r.assignees));
    const h = projectHealth({ tasks: pr, ac: { ok: ac.filter(a => a.ok).length, n: ac.length }, stages: { past: past.length, late: past.filter(x => x.state === 'late').length }, overloaded: [...hp].filter(id => over.has(id)).length });
    const closed = pr.filter(r => r.sla && ['met', 'late'].includes(r.sla.st));
    const count = new Map(); for (const r of pr) for (const a of r.assignees) count.set(a, (count.get(a) || 0) + 1);
    const lead = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    const finals = [...sch.map(x => x.end).filter(Boolean), ...pr.map(r => r.due).filter(Boolean)];
    return {
      sp, rows: pr, h, sched: sch, ac, acPending: ac.filter(a => !a.ok).length,
      slaPct: closed.length ? 100 * closed.filter(r => r.sla.st === 'met').length / closed.length : null,
      blocked: pr.filter(r => r.blocked).length, late: pr.filter(r => r.late).length, review: pr.filter(r => r.review).length,
      lead: lead ? users.get(lead) : null, final: finals.length ? Math.max(...finals) : null,
      lastMove: Math.max(0, ...pr.map(r => r.lastMove)),
      firstList: ls[0] || null, stageList: ls.find(l => l.settings?.stages) || null,
      complete: pr.every(r => r.done),
    };
  }).filter(Boolean);

  // ---- alertas ----
  const alerts = [];
  const add = a => alerts.push({ ...a, sevInfo: sevOf(a.sev), origin: ALERT_ORIGINS[a.src] });
  for (const r of open) {
    const sp = spaces.get(r.space)?.name || '', who = names(r.assignees), base = { space: r.space, project: sp, who, p: r.p, task: r.t.id, tipo: r.t.tipo || '' };
    let slaFlag = false;
    if (r.sla && r.sla.st !== 'na') {
      const lv = slaLevel(r.sla.pct);
      if (lv.min >= 0.75) slaFlag = true;
      if (lv.min >= 0.75) add({ ...base, key: `${r.space}|sla|${r.t.id}`, src: 'sla',
        sev: lv.k === 'viol' ? (r.p === 'P1' ? 'emerg' : 'crit') : lv.k === 'crit' ? 'crit' : 'att',
        title: `${lv.n} de SLA · ${r.t.id} ${r.t.t}`, since: r.t.openedAt,
        desc: `${Math.round(r.sla.pct * 100)}% de ${r.sla.tgt} h úteis consumidos${r.sla.st === 'wait' ? ' (relógio pausado)' : ''}.`,
        impact: lv.k === 'viol' ? 'Prazo de resolução descumprido.' : 'Prazo de resolução próximo do limite.', act: lv.act });
    }
    if (r.blocked) {
      const since0 = [...r.tr].reverse().find(x => x.to === r.st.n)?.at || r.lastMove;
      add({ ...base, key: `${r.space}|bloqueio|${r.t.id}`, src: 'bloqueio', sev: r.p === 'P1' ? 'emerg' : r.p === 'P2' ? 'crit' : 'att',
        title: `Bloqueada · ${r.t.id} ${r.t.t}`, since: since0, desc: `Parada há ${fmtH(biz(since0, now, cfg) / H)}.`,
        impact: 'Relógio de SLA pausado; a entrega não avança.', act: 'Identificar a causa e quem resolve o impedimento' });
    }
    if (r.t.tipo === 'Incidente' && ['P1', 'P2'].includes(r.p) && !slaFlag) add({ ...base, key: `${r.space}|incidente|${r.t.id}`, src: 'incidente', sev: r.p === 'P1' ? 'emerg' : 'crit',
      title: `Incidente ${r.p} em aberto · ${r.t.id} ${r.t.t}`, since: r.t.openedAt || r.t.created_at, desc: `Status: ${r.st.n}.`,
      impact: 'Serviço afetado até a resolução.', act: 'Priorizar a resolução e comunicar os afetados' });
    if (r.reopened && r.t.tipo === 'Incidente') add({ ...base, key: `${r.space}|incidente|rec-${r.t.id}`, src: 'incidente', sev: 'crit',
      title: `Falha recorrente · ${r.t.id} ${r.t.t}`, since: r.tr.at(-1)?.at, desc: `Reaberta ${r.reopened} vez(es).`,
      impact: 'Indício de causa raiz não tratada.', act: 'Abrir um Problema (ITIL) para a causa raiz' });
    if (r.stale) add({ ...base, key: `${r.space}|tarefa|parada-${r.t.id}`, src: 'tarefa', sev: 'att',
      title: `Sem atualização · ${r.t.id} ${r.t.t}`, since: r.lastMove, desc: `Em andamento sem movimento há ${fmtH(biz(r.lastMove, now, cfg) / H)}.`,
      impact: 'Risco de atraso não percebido.', act: 'Confirmar o andamento com o responsável' });
    if (!r.assignees.length && r.started && ['P1', 'P2'].includes(r.p)) add({ ...base, key: `${r.space}|risco|sem-resp-${r.t.id}`, src: 'risco', sev: 'att',
      title: `Sem responsável · ${r.t.id} ${r.t.t}`, since: r.t.openedAt || r.t.created_at, desc: `${r.p} iniciada sem responsável.`,
      impact: 'Ninguém responde pelo prazo.', act: 'Atribuir um responsável' });
  }
  for (const x of schedule) {
    const sp = spaces.get(x.space)?.name || '', base = { space: x.space, project: sp, who: names([...new Set(x.tasks.flatMap(r => r.assignees))]), p: 'P3', go: `l/${x.l.id}/cronograma` };
    if (x.state === 'late') add({ ...base, key: `${x.space}|cronograma|${x.l.id}-${x.e.id}`, src: 'cronograma', sev: 'crit', p: 'P2',
      title: `Etapa atrasada · ${x.e.n}`, since: x.end, desc: `${x.done}/${x.tasks.length} concluídas; entrega era ${x.e.e.split('-').reverse().slice(0, 2).join('/')}.`,
      impact: 'Cronograma comprometido e etapas seguintes empurradas.', act: 'Replanejar o prazo ou reforçar a etapa' });
    else if (x.state === 'risk') add({ ...base, key: `${x.space}|cronograma|risco-${x.l.id}-${x.e.id}`, src: 'cronograma', sev: 'att',
      title: `Etapa em risco · ${x.e.n}`, since: x.start, desc: `${Math.round(x.prog * 100)}% concluído com o prazo avançando.`,
      impact: 'Atraso previsto na entrega da etapa.', act: 'Revisar o cronograma' });
    if (x.e.val === 'validacao') {
      const lastDone = Math.max(0, ...x.tasks.map(r => r.t.resolvedAt || 0)) || x.end || now;
      const wait = biz(lastDone, now, cfg) / H;
      if (wait > (cfg.h1 - cfg.h0)) add({ ...base, key: `${x.space}|aceite|${x.l.id}-${x.e.id}`, src: 'aceite', sev: wait > 2 * (cfg.h1 - cfg.h0) ? 'crit' : 'att',
        title: `Etapa aguardando aceite · ${x.e.n}`, since: lastDone, desc: `Em validação há ${fmtH(wait)}${x.e.v ? ' · validação: ' + x.e.v : ''}.`,
        impact: 'A próxima etapa não começa sem a aprovação.', act: 'Cobrar a validação' });
    }
  }
  for (const p of projects) {
    if (p.complete && (p.sched.some(x => x.e.val !== 'aprovada') || p.acPending)) add({ key: `${p.sp.id}|aceite|encerramento`, src: 'aceite', sev: 'info', p: 'P4', space: p.sp.id, project: p.sp.name, who: p.lead?.name || '—', go: `s/${p.sp.id}`,
      title: `Escopo concluído · ${p.sp.name}`, since: Math.max(0, ...p.rows.map(r => r.t.resolvedAt || 0)),
      desc: `${p.sched.filter(x => x.e.val !== 'aprovada').length} etapa(s) sem aprovação · ${p.acPending} critério(s) de aceite pendente(s).`,
      impact: 'Encerramento formal pendente.', act: 'Verificar o encerramento e emitir o relatório final' });
  }
  for (const x of people) if (x.state === 'over') {
    const sp = open.find(r => r.assignees.includes(x.u.id) && r.started)?.space;
    if (sp != null) add({ key: `${sp}|capacidade|${x.u.id}`, src: 'capacidade', sev: 'att', p: 'P3', space: sp, project: 'Vários', who: x.u.name, go: 'torre/capacidade',
      title: `Sobrecarga · ${x.u.name}`, since: now, desc: `${x.run} tarefas em execução para um limite de ${wip}.`,
      impact: 'Risco de atraso em cascata.', act: 'Redistribuir tarefas' });
  }
  // tratamento salvo, prazo de tratamento (tempo de resposta da política pela severidade) e ordem
  const saved = S.tower?.alerts || {};
  for (const a of alerts) {
    const tr = saved[a.key];
    a.status = tr && tr.st !== 'open' ? tr.st : 'open';
    a.treat = tr || null;
    a.since = a.since || now;
    a.deadline = addBiz(a.since, cfg.sla[a.sevInfo.p].r, cfg);
    a.overdue = a.status === 'open' && now > a.deadline;
  }
  const SEVN = { emerg: 0, crit: 1, att: 2, info: 3 };
  alerts.sort((a, b) => SEVN[a.sev] - SEVN[b.sev] || (a.status === 'closed') - (b.status === 'closed') || a.since - b.since);
  const live = new Set(alerts.map(a => a.key));
  const history = Object.entries(saved).filter(([k]) => !live.has(k)).map(([key, v]) => ({ key, ...v, resolved: true })).sort((a, b) => b.at - a.at);

  // ---- indicadores ----
  const inP = r => r.done && r.t.resolvedAt >= since && r.t.resolvedAt <= now;
  const inPrev = r => r.done && r.t.resolvedAt >= prevSince && r.t.resolvedAt < since;
  const doneP = rows.filter(inP);
  const slaP = doneP.filter(r => r.sla && ['met', 'late'].includes(r.sla.st));
  const withDueP = doneP.filter(r => r.due);
  const kpi = {
    projects: projects.length, active: projects.filter(p => !p.complete).length, completed: projects.filter(p => p.complete).length,
    atRisk: projects.filter(p => p.h.st !== 'ok' && p.h.st !== 'na').length, critical: projects.filter(p => p.h.st === 'crit').length,
    healthy: projects.filter(p => p.h.st === 'ok').length,
    open: open.length, total: rows.length, done: rows.filter(r => r.done).length,
    progress: rows.length ? 100 * rows.filter(r => r.done).length / rows.length : null,
    late: open.filter(r => r.late).length, blocked: open.filter(r => r.blocked).length, review: open.filter(r => r.review).length,
    backlog: open.filter(r => !r.started).length,
    breach: open.filter(r => r.sla?.st === 'breach').length,
    risk: open.filter(r => r.sla && !['breach', 'na'].includes(r.sla.st) && r.sla.pct >= 0.75).length,
    slaPct: slaP.length ? 100 * slaP.filter(r => r.sla.st === 'met').length / slaP.length : null, slaN: slaP.length,
    lateP: slaP.filter(r => r.sla.st === 'late').length,
    dueToday: open.filter(r => r.due && r.due >= new Date(now).setHours(0, 0, 0, 0) && r.due <= new Date(now).setHours(23, 59, 59, 999)).length,
    acPending: S.ac.filter(a => !a.ok).length, acOk: S.ac.filter(a => a.ok).length, acN: S.ac.length,
    health: (() => { const s = projects.filter(p => p.h.score != null); return s.length ? Math.round(s.reduce((x, p) => x + p.h.score, 0) / s.length) : null; })(),
    blockRate: open.length ? 100 * open.filter(r => r.blocked).length / open.length : null,
    // evolutivos
    throughput: doneP.length, throughputPrev: rows.filter(inPrev).length,
    leadTime: avg(doneP.filter(r => r.t.created_at).map(r => (r.t.resolvedAt - r.t.created_at) / 864e5)),
    cycleTime: avg(doneP.filter(r => r.t.respondedAt).map(r => biz(r.t.respondedAt, r.t.resolvedAt, cfg) / H)),
    mttr: avg(doneP.filter(r => r.t.tipo === 'Incidente' && r.t.openedAt).map(r => Math.max(0, biz(r.t.openedAt, r.t.resolvedAt, cfg) - (r.t.pausedMs || 0)) / H)),
    reopenRate: rows.filter(r => r.done).length ? 100 * rows.filter(r => r.reopened).length / rows.filter(r => r.done).length : null,
    adherence: withDueP.length ? 100 * withDueP.filter(r => r.t.resolvedAt <= r.due).length / withDueP.length : null,
    homolog: avg(homolog),
    wip, alertsOpen: alerts.filter(a => a.status !== 'closed').length,
  };
  kpi.hstate = kpi.health == null ? 'na' : kpi.critical ? 'crit' : kpi.health < 70 ? 'crit' : kpi.health < 85 ? 'att' : 'ok';

  // ---- recomendações (regras com evidência; sempre sujeitas à decisão humana) ----
  const insights = [];
  for (const p of projects) {
    if (p.h.st === 'crit') insights.push({ sev: 'bad', title: `${p.sp.name}: saúde crítica (${p.h.score ?? '—'}/100)`, ev: [p.blocked && `${p.blocked} bloqueada(s)`, p.rows.filter(r => r.sla?.st === 'breach').length && `${p.rows.filter(r => r.sla?.st === 'breach').length} SLA violado(s)`, p.late && `${p.late} atrasada(s)`, p.h.critical && 'P1 crítico em aberto'].filter(Boolean), act: ['Priorizar as dependências e os bloqueios', 'Reavaliar a previsão de entrega'], go: `s/${p.sp.id}` });
    else if (p.h.st === 'att') insights.push({ sev: 'warn', title: `${p.sp.name}: em atenção (${p.h.score}/100)`, ev: Object.entries(p.h.parts).filter(([, v]) => v != null && v < 85).map(([k, v]) => `${k} ${v}`), act: ['Acompanhar as dimensões abaixo de 85'], go: `s/${p.sp.id}` });
    if (p.complete && (p.acPending || p.sched.some(x => x.e.val !== 'aprovada'))) insights.push({ sev: 'info', title: `${p.sp.name}: apto para encerramento`, ev: ['Escopo 100% concluído'], act: ['Verificar o aceite formal', 'Emitir o relatório final'], go: `s/${p.sp.id}` });
  }
  const ov = people.filter(x => x.state === 'over'), idle = people.filter(x => x.state === 'idle');
  if (ov.length) insights.push({ sev: 'warn', title: `Sobrecarga: ${ov.map(x => x.u.name).join(', ')}`, ev: ov.map(x => `${x.u.name}: ${x.run} em execução (limite ${wip})`), act: [idle.length ? `Redistribuir para ${idle.map(x => x.u.name).join(', ')}` : 'Redistribuir ou repriorizar tarefas'], go: 'torre/capacidade' });
  const crit = alerts.filter(a => a.src === 'sla' && ['emerg', 'crit'].includes(a.sev) && a.status !== 'closed');
  if (crit.length) insights.push({ sev: 'bad', title: `${crit.length} SLA(s) exigem escalonamento`, ev: crit.slice(0, 4).map(a => a.title), act: ['Escalonar para o gestor'], go: 'torre/alertas' });
  if (kpi.review) insights.push({ sev: 'info', title: `${kpi.review} entrega(s) aguardando validação`, ev: open.filter(r => r.review).slice(0, 4).map(r => `${r.t.id} ${r.t.t}`), act: ['Cobrar a validação'], go: 'torre/aceite' });
  if (kpi.throughputPrev && kpi.throughput < kpi.throughputPrev * 0.6) insights.push({ sev: 'warn', title: 'Queda no ritmo de entregas', ev: [`${kpi.throughput} no período contra ${kpi.throughputPrev} no período anterior`], act: ['Verificar gargalos e bloqueios'], go: 'torre/riscos' });
  if (!insights.length) insights.push({ sev: 'ok', title: 'Operação dentro dos limites definidos', ev: [`${kpi.open} demandas abertas`, `SLA no período ${kpi.slaPct == null ? '—' : Math.round(kpi.slaPct) + '%'}`], act: ['Manter o monitoramento'] });

  // fila de ação imediata (nível operacional)
  const queue = open.filter(r => r.sla && r.sla.st !== 'na').sort((a, b) => b.sla.pct - a.sla.pct).slice(0, 10);
  const next8 = open.filter(r => r.sla && ['ok', 'risk'].includes(r.sla.st) && r.sla.left <= 8).sort((a, b) => a.sla.left - b.sla.left);
  const levels = SLA_LEVELS.map(l => ({ l, n: open.filter(r => r.sla && r.sla.st !== 'na' && slaLevel(r.sla.pct).k === l.k).length }));

  return { rows, open, projects, alerts, history, people, schedule, acceptance, kpi, insights, queue, next8, levels, wip };
}

/** Resumo executivo em texto (copiar para e-mail ou ata). */
export function executiveSummary(T, { periodLabel = 'no período' } = {}) {
  const k = T.kpi, f = v => (v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',') + '%');
  const lines = [
    `Resumo executivo · Torre de Controle`,
    ``,
    `Saúde global: ${k.health ?? '—'}/100 (${{ ok: 'saudável', att: 'atenção', crit: 'crítico', na: 'sem dados' }[k.hstate]}).`,
    `Projetos: ${k.projects} monitorados · ${k.healthy} saudáveis · ${k.atRisk} em atenção ou críticos.`,
    `Demandas: ${k.open} abertas · ${k.throughput} entregues ${periodLabel} · ${k.late} atrasadas · ${k.blocked} bloqueadas.`,
    `SLA ${periodLabel}: ${f(k.slaPct)} cumprido · ${k.breach} violação(ões) em aberto · ${k.risk} em risco.`,
    `Aceite: ${k.acOk} de ${k.acN} critérios aprovados · ${k.review} entrega(s) aguardando validação.`,
    ``,
    `Pontos de atenção:`,
    ...T.insights.filter(i => i.sev !== 'ok').slice(0, 6).map(i => `- ${i.title}${i.ev.length ? ': ' + i.ev.join('; ') : ''}`),
    ...(T.insights.every(i => i.sev === 'ok') ? ['- Nenhum. Operação dentro dos limites definidos.'] : []),
    ``,
    `Metodologia: gestão por SLA (ITIL), prioridade impacto × urgência (P1–P4), prazos em horas úteis, relógio pausado em espera.`,
  ];
  return lines.join('\n');
}
