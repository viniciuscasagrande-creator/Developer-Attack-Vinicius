// Torre de Controle: camada transversal sobre todos os espaços (projetos) que a pessoa pode ver.
// Consome os dados de forma dinâmica: espaço novo entra sozinho. Regras (régua de SLA, Health Score,
// bloqueio, WIP) ficam em shared/domain.js; aqui só se junta o estado e se desenha.
import { useMemo, useState } from 'react';
import { sla, prio, fmtH, OUT_OF_SCOPE, SLA_LEVELS, slaLevel, isBlockedStatus, WIP_DEFAULT, HEALTH_W, HEALTH_ST, projectHealth } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import I from '../icons.jsx';
import { Avatar, Meter, PrioFlag } from '../ui.jsx';
import { listById, statusOfTask, isDoneT, dueT, isLateT, etapasOf, pct, go } from '../model.js';

const PERIODS = [['1', 'Hoje'], ['7', '7 dias'], ['30', '30 dias']];
const ST_CLS = { ok: 'ok', att: 'warn', crit: 'bad', na: '' };
const SEV = { bad: 0, warn: 1, info: 2 };
const fmtPct = v => (v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',') + '%');

export default function Tower({ open }) {
  const { S, now } = useApp();
  const [period, setPeriod] = useState('7');
  const [filter, setFilter] = useState('all');
  const since = useMemo(() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return +d - (+period - 1) * 864e5; }, [now, period]);
  const wip = S.cfg?.wip || WIP_DEFAULT;

  const D = useMemo(() => {
    // Tarefas principais no escopo (itens "Depois" ficam fora), com SLA só onde a lista usa SLA.
    const rows = S.tasks.filter(t => !t.parent_id).map(t => {
      const l = listById(S, t.list_id);
      if (!l || (l.settings?.stages && t.etapa === OUT_OF_SCOPE)) return null;
      const st = statusOfTask(S, t), done = isDoneT(S, t);
      const s = l.settings?.sla ? sla(t, S.cfg, now) : null;
      return { t, l, space: l.space_id, done, started: st.type !== 'backlog', blocked: !done && isBlockedStatus(st),
        review: !done && st.type === 'pause' && !isBlockedStatus(st), late: isLateT(S, t, now), hasDue: !!dueT(S, t), sla: s, assignees: t.assignees, st };
    }).filter(Boolean);

    // Capacidade: tarefas iniciadas e abertas por pessoa, contra o limite WIP.
    const load = S.users.filter(u => u.active).map(u => {
      const mine = rows.filter(r => !r.done && r.started && r.assignees.includes(u.id));
      return { u, n: mine.length, p1: mine.filter(r => ['P1', 'P2'].includes(prio(r.t))).length, pct: mine.length / wip };
    }).filter(x => x.n).sort((a, b) => b.n - a.n);
    const over = new Set(load.filter(x => x.n > wip).map(x => x.u.id));

    const projects = S.spaces.map(sp => {
      const pr = rows.filter(r => r.space === sp.id);
      const lists = S.lists.filter(l => l.space_id === sp.id);
      const ac = S.ac.filter(a => lists.some(l => l.id === a.list_id));
      const stg = lists.filter(l => l.settings?.stages).flatMap(l => etapasOf(S, l.id).filter(e => e.id < OUT_OF_SCOPE && e.e).map(e => ({ e, l })));
      const end = e => { const [y, m, d] = e.e.split('-').map(Number); return +new Date(y, m - 1, d, 18); };
      const past = stg.filter(x => end(x.e) < now);
      const lateStages = past.filter(x => x.e.val !== 'aprovada' && pr.some(r => r.l.id === x.l.id && r.t.etapa === x.e.id && !r.done));
      const people = new Set(pr.filter(r => !r.done).flatMap(r => r.assignees));
      const h = projectHealth({ tasks: pr, ac: { ok: ac.filter(a => a.ok).length, n: ac.length }, stages: { past: past.length, late: lateStages.length }, overloaded: [...people].filter(id => over.has(id)).length });
      const clock = pr.filter(r => r.sla && r.sla.st !== 'na');
      const closed = clock.filter(r => ['met', 'late'].includes(r.sla.st));
      const pendingStages = stg.filter(x => x.e.val !== 'aprovada');
      return { sp, rows: pr, h, lateStages, pendingStages, acPending: ac.filter(a => !a.ok).length,
        slaPct: closed.length ? 100 * closed.filter(r => r.sla.st === 'met').length / closed.length : null };
    }).filter(p => p.rows.length);

    // Central de alertas: régua de SLA, bloqueios, etapas atrasadas, sobrecarga e encerramento.
    const alerts = [];
    for (const r of rows) {
      if (r.done) continue;
      const sp = S.spaces.find(x => x.id === r.space)?.name || '';
      if (r.sla && r.sla.st !== 'na') {
        const lv = slaLevel(r.sla.pct);
        if (lv.min >= 0.75) alerts.push({ sev: lv.k === 'att' ? 'warn' : 'bad', icon: 'clock', pct: r.sla.pct, task: r.t.id,
          title: `${lv.n} de SLA · ${r.t.id} ${r.t.t}`, sub: `${sp} · ${r.sla.p} · ${r.t.tipo || 'ITIL'} · ${Math.round(r.sla.pct * 100)}% de ${r.sla.tgt} h úteis${r.sla.st === 'wait' ? ' (relógio pausado)' : ''}`, act: lv.act });
      }
      if (r.blocked) alerts.push({ sev: prio(r.t) === 'P1' ? 'bad' : 'warn', icon: 'block', pct: 0.8, task: r.t.id, title: `Bloqueada · ${r.t.id} ${r.t.t}`, sub: `${sp} · ${prio(r.t)} · relógio de SLA pausado`, act: 'Identificar a causa e quem resolve o impedimento' });
      if (!r.assignees.length && r.started && ['P1', 'P2'].includes(prio(r.t))) alerts.push({ sev: 'warn', icon: 'user', pct: 0.5, task: r.t.id, title: `Sem responsável · ${r.t.id} ${r.t.t}`, sub: `${sp} · ${prio(r.t)} em aberto`, act: 'Atribuir um responsável' });
    }
    for (const p of projects) {
      for (const x of p.lateStages) alerts.push({ sev: 'warn', icon: 'gantt', pct: 0.7, go: `l/${x.l.id}/cronograma`, title: `Etapa atrasada · ${x.e.n}`, sub: `${p.sp.name} · entrega era ${x.e.e.split('-').reverse().slice(0, 2).join('/')}`, act: 'Revisar o cronograma' });
      const inScope = p.rows;
      if (inScope.length && inScope.every(r => r.done) && (p.pendingStages.length || p.acPending))
        alerts.push({ sev: 'info', icon: 'checkc', pct: 0, go: `s/${p.sp.id}`, title: `Escopo concluído · ${p.sp.name}`, sub: `${p.pendingStages.length} etapa(s) sem aprovação · ${p.acPending} critério(s) de aceite pendente(s)`, act: 'Verificar o encerramento formal e o relatório final' });
    }
    for (const x of load) if (x.n > wip) alerts.push({ sev: 'warn', icon: 'people', pct: 0.6, go: 'pessoas', title: `Sobrecarga · ${x.u.name}`, sub: `${x.n} tarefas abertas em execução (limite ${wip})`, act: 'Revisar a distribuição' });
    alerts.sort((a, b) => SEV[a.sev] - SEV[b.sev] || b.pct - a.pct);

    // Indicadores globais.
    const open = rows.filter(r => !r.done);
    const resolvedP = rows.filter(r => r.sla && r.t.resolvedAt >= since && ['met', 'late'].includes(r.sla.st));
    const breach = open.filter(r => r.sla?.st === 'breach').length;
    const risk = open.filter(r => r.sla && r.sla.st !== 'breach' && r.sla.st !== 'na' && r.sla.pct >= 0.75).length;
    const scored = projects.filter(p => p.h.score != null);
    const next24 = open.filter(r => r.sla && ['ok', 'risk'].includes(r.sla.st) && r.sla.left <= 8).sort((a, b) => a.sla.left - b.sla.left);
    const levels = SLA_LEVELS.map(l => ({ l, n: open.filter(r => r.sla && r.sla.st !== 'na' && slaLevel(r.sla.pct).k === l.k).length }));
    return {
      rows, open, projects, alerts, load, levels, next24,
      review: open.filter(r => r.review), blocked: open.filter(r => r.blocked),
      kpi: {
        active: projects.filter(p => p.h.open).length, open: open.length,
        delivered: rows.filter(r => r.done && r.t.resolvedAt >= since).length,
        slaPct: resolvedP.length ? 100 * resolvedP.filter(r => r.sla.st === 'met').length / resolvedP.length : null,
        slaN: resolvedP.length, lateP: resolvedP.filter(r => r.sla.st === 'late').length, breach, risk,
        health: scored.length ? Math.round(scored.reduce((s, p) => s + p.h.score, 0) / scored.length) : null,
        critical: projects.filter(p => p.h.st === 'crit').length,
      },
    };
  }, [S, now, since, wip]);

  const k = D.kpi, hst = k.health == null ? 'na' : k.critical ? 'crit' : k.health < 70 ? 'crit' : k.health < 85 ? 'att' : 'ok';
  const projs = D.projects.filter(p => filter === 'all' || p.h.st === filter).sort((a, b) => (a.h.score ?? 101) - (b.h.score ?? 101));
  const hit = a => (a.task ? open(a.task) : go(a.go));

  return (
    <div className="content">
      <div className="pad page-w dash tower">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <p className="note" style={{ margin: 0 }}>Inteligência, monitoramento e tomada de decisão · {D.projects.length} projeto{D.projects.length === 1 ? '' : 's'}</p>
            <h1 style={{ font: '800 28px var(--display)', letterSpacing: '-.02em', margin: '4px 0 0' }}>Torre de Controle</h1>
          </div>
          <div className="seg" style={{ marginLeft: 'auto' }} role="group" aria-label="Período">
            {PERIODS.map(([v, n]) => <button key={v} className={period === v ? 'on' : ''} onClick={() => setPeriod(v)}>{n}</button>)}
          </div>
        </div>

        <div className="kpis">
          <div className="kpi" style={{ '--c': 'var(--accent)' }} title="Espaços com tarefas em aberto."><div className="k"><i />Projetos ativos</div><div className="v">{k.active}</div><div className="s">de {D.projects.length} com tarefas</div></div>
          <div className="kpi" style={{ '--c': 'var(--blue)' }} title="Tarefas principais abertas no escopo de todos os projetos."><div className="k"><i />Demandas abertas</div><div className="v">{k.open}</div><div className="s">{k.delivered} entregue{k.delivered === 1 ? '' : 's'} no período</div></div>
          <div className="kpi" style={{ '--c': k.slaPct == null || k.slaPct >= 90 ? 'var(--grn)' : 'var(--amb)' }} title="Concluídas no período dentro do prazo de resolução ÷ concluídas no período com relógio de SLA (horas úteis)."><div className="k"><i />SLA global</div><div className="v">{fmtPct(k.slaPct)}</div><div className="s">{k.slaN ? `${k.slaN - k.lateP} de ${k.slaN} no prazo` : 'nada concluído no período'}</div></div>
          <div className="kpi" style={{ '--c': k.risk ? 'var(--amb)' : 'var(--grn)' }} title="Abertas com 75% ou mais do prazo de resolução consumido, ainda não violadas."><div className="k"><i />Em risco</div><div className="v">{k.risk}</div><div className="s">≥ 75% do prazo</div></div>
          <div className="kpi" style={{ '--c': k.breach ? 'var(--red)' : 'var(--grn)' }} title="Em aberto: passaram do prazo e não foram concluídas. No período: concluídas fora do SLA."><div className="k"><i />Violações</div><div className="v" style={k.breach ? { color: 'var(--red)' } : {}}>{k.breach}</div><div className="s">em aberto · {k.lateP} fora do SLA no período</div></div>
          <div className="kpi" style={{ '--c': hst === 'ok' ? 'var(--grn)' : hst === 'att' ? 'var(--amb)' : hst === 'crit' ? 'var(--red)' : 'var(--faint)' }} title="Média do Health Score dos projetos. Um projeto crítico deixa a operação em alerta mesmo com média boa."><div className="k"><i />Saúde global</div><div className="v">{k.health ?? '—'}<span style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted)' }}>/100</span></div><div className="s">{HEALTH_ST[hst]}{k.critical ? ` · ${k.critical} projeto(s) crítico(s)` : ''}</div></div>
        </div>

        <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)' }}>
          <div className="card">
            <div className="card-h"><h3>Saúde dos projetos</h3>
              <div className="seg r">{[['all', 'Todos'], ['crit', 'Crítico'], ['att', 'Atenção'], ['ok', 'Saudável']].map(([v, n]) => <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{n}</button>)}</div>
            </div>
            {!projs.length && <p className="note">Nenhum projeto neste filtro.</p>}
            <div className="tw-list">
              {projs.map(p => (
                <button key={p.sp.id} className="tw-proj" onClick={() => go('s/' + p.sp.id)}
                  title={HEALTH_W.map(d => `${d.n} (${d.w}%): ${p.h.parts[d.k] ?? 'sem dados'}`).join('\n')}>
                  <span className="sp-ic" style={{ background: p.sp.color || "#1d7bff" }}>{(p.sp.name || "?")[0].toUpperCase()}</span>
                  <span className="nm"><b>{p.sp.name}</b><span className="note">{p.h.done}/{p.h.total} concluídas · SLA {fmtPct(p.slaPct)}{p.h.critical ? ' · P1 crítico' : ''}</span></span>
                  <Meter v={pct(p.h.done, p.h.total)} c={p.h.st === 'crit' ? 'var(--red)' : p.h.st === 'att' ? 'var(--amb)' : 'var(--grn)'} style={{ width: 90 }} />
                  <span className={'chip ' + ST_CLS[p.h.st]}>{HEALTH_ST[p.h.st]}</span>
                  <b className="sc">{p.h.score ?? '—'}</b>
                </button>
              ))}
            </div>
            <p className="note" style={{ marginBottom: 0 }}>Health Score: {HEALTH_W.map(d => `${d.n.toLowerCase()} ${d.w}%`).join(' · ')}. 85–100 saudável, 70–84 atenção, abaixo de 70 crítico; P1 violado ou bloqueado torna o projeto crítico. Passe o mouse para ver cada dimensão.</p>
          </div>

          <div className="card">
            <div className="card-h"><h3>Central de alertas</h3><span className="r note">{D.alerts.length} alerta{D.alerts.length === 1 ? '' : 's'}</span></div>
            {!D.alerts.length && <p className="note">Nenhum alerta. Operação dentro dos limites definidos.</p>}
            <div className="tw-list">
              {D.alerts.slice(0, 14).map((a, i) => (
                <button key={i} className={'tw-alert ' + a.sev} onClick={() => hit(a)}>
                  <I n={a.icon} size={15} />
                  <span className="nm"><b>{a.title}</b><span className="note">{a.sub}</span></span>
                  <span className="act">{a.act}</span>
                </button>
              ))}
              {D.alerts.length > 14 && <p className="note">+ {D.alerts.length - 14} alertas de menor gravidade.</p>}
            </div>
          </div>
        </div>

        <div className="grid2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="card">
            <div className="card-h"><h3>Régua de SLA</h3><span className="r note">abertas com relógio</span></div>
            <table className="tbl" style={{ width: '100%' }}>
              <thead><tr><th>Consumo</th><th>Estado</th><th className="num">Qtd.</th><th>Ação</th></tr></thead>
              <tbody>
                {D.levels.map(({ l, n }, i) => (
                  <tr key={l.k}><td className="num">{Math.round(l.min * 100)}{SLA_LEVELS[i + 1] ? '–' + (Math.round(SLA_LEVELS[i + 1].min * 100) - 1) + '%' : '%+'}</td><td>{l.n}</td><td className="num"><b>{n}</b></td><td className="muted" style={{ whiteSpace: 'normal' }}>{l.act}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="note" style={{ marginBottom: 0 }}>Prazo de resolução em horas úteis ({S.cfg.h0}h–{S.cfg.h1}h, dias úteis), por prioridade ITIL P1–P4. O relógio pausa em espera.</p>
          </div>

          <div className="card">
            <div className="card-h"><h3>Capacidade operacional</h3><span className="r note">limite {wip} por pessoa</span></div>
            {!D.load.length && <p className="note">Ninguém com tarefas em execução.</p>}
            {D.load.map(x => (
              <div className="prow" key={x.u.id} title={`${x.n} tarefas iniciadas e abertas · ${x.p1} P1/P2`}>
                <span className="lab"><Avatar u={x.u} size="sm" />{x.u.name}</span>
                <Meter v={Math.min(100, x.pct * 100)} c={x.pct > 1 ? 'var(--red)' : x.pct >= 0.8 ? 'var(--amb)' : 'var(--grn)'} />
                <span className="v" style={x.pct > 1 ? { color: 'var(--red)' } : {}}>{Math.round(x.pct * 100)}%</span>
              </div>
            ))}
            <p className="note" style={{ marginBottom: 0 }}>Carga = tarefas iniciadas e abertas ÷ limite de tarefas simultâneas (WIP).</p>
          </div>

          <div className="card">
            <div className="card-h"><h3>Riscos e próximas 24 h</h3></div>
            <TaskGroup title="Vencem em até 8 h úteis" rows={D.next24} open={open} extra={r => fmtH(r.sla.left)} />
            <TaskGroup title="Bloqueadas" rows={D.blocked} open={open} />
            <TaskGroup title="Aguardando validação" rows={D.review} open={open} />
            {!D.next24.length && !D.blocked.length && !D.review.length && <p className="note">Nada vencendo, bloqueado ou aguardando validação.</p>}
          </div>
        </div>
        <p className="note">Metodologia: gestão por SLA (ITIL). Prioridade pela matriz impacto × urgência (P1–P4), prazos de resposta e resolução em horas úteis, relógio pausado em espera. A Torre consolida todos os espaços que você pode ver; um espaço novo entra automaticamente.</p>
      </div>
    </div>
  );
}

function TaskGroup({ title, rows, open, extra }) {
  if (!rows.length) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="note" style={{ fontWeight: 600, margin: '2px 0 4px' }}>{title} · {rows.length}</div>
      {rows.slice(0, 5).map(r => (
        <button key={r.t.id} className="mini" onClick={() => open(r.t.id)}>
          <PrioFlag t={r.t} label={false} /><span className="id">{r.t.id}</span><span className="t">{r.t.t}</span>
          {extra && <span className="note">{extra(r)}</span>}
        </button>
      ))}
      {rows.length > 5 && <div className="note">+ {rows.length - 5}</div>}
    </div>
  );
}
