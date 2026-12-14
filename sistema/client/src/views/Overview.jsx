// Visão geral da lista: indicadores, burndown (listas com etapas), distribuição por status, carga por pessoa e prazos.
import { useMemo, useState } from 'react';
import { WD, fD, parseDay, sla, prio, pctDone, inScope, currentStage, OUT_OF_SCOPE } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import I from '../icons.jsx';
import { Avatar, Meter, Tag, ValChip, Dot, StatusBtn, DueLabel } from '../ui.jsx';
import { tasksOfList, statusesOf, etapasOf, isDoneT, isLateT, dueT, tagsOfSpace, pct, go } from '../model.js';

const TCOL = { 'Gestão': '#8a8f98', 'Filtro de faixa': '#d4002a', 'Descobrir Talentos': '#1240e0', 'Artistas Monitorados': '#e0a020', 'Regra de negócio': '#7a3cf0', 'Cards e Coletas': '#0aa5a5', 'Catálogo': '#b5338a' };

export default function Overview({ l, open }) {
  const { S, now } = useApp();
  const all = tasksOfList(S, l.id);
  const sc = l.settings.stages ? inScope(all) : all;
  const done = sc.filter(t => isDoneT(S, t)).length;
  const sts = statusesOf(l);
  const by = type => sc.filter(t => sts.find(s => s.k === t.status)?.type === type).length;
  const late = sc.filter(t => isLateT(S, t, now)).length;
  const sl = l.settings.sla ? sc.map(t => sla(t, S.cfg, now)) : [];
  const br = sl.filter(s => s.st === 'breach').length, rk = sl.filter(s => s.st === 'risk').length;
  const lt = sl.filter(s => s.st === 'late').length, met = sl.filter(s => s.st === 'met').length;
  const slaPct = met + lt ? Math.round((met / (met + lt)) * 1000) / 10 : null;
  const etapas = l.settings.stages ? etapasOf(S, l.id) : [];
  const cur = etapas.length ? currentStage(etapas) : null;
  const next = sc.filter(t => !isDoneT(S, t)).sort((a, b) => (+dueT(S, a) || 9e15) - (+dueT(S, b) || 9e15) || prio(a).localeCompare(prio(b))).slice(0, 6);
  const people = S.users.filter(u => u.active).map(u => {
    const mine = sc.filter(t => t.assignees.includes(u.id));
    return { u, n: mine.length, open: mine.filter(t => !isDoneT(S, t)).length, done: mine.filter(t => isDoneT(S, t)).length };
  }).filter(x => x.n);
  const maxOpen = Math.max(1, ...people.map(p => p.open));
  const tags = tagsOfSpace(S, l.space_id).map(g => ({ g, a: sc.filter(t => t.tags.includes(g.id)) })).filter(x => x.a.length);
  const acOk = S.ac.filter(a => a.list_id === l.id && a.ok).length, acN = S.ac.filter(a => a.list_id === l.id).length;
  const pdOk = S.pd.filter(p => p.list_id === l.id && p.done).length, pdN = S.pd.filter(p => p.list_id === l.id).length;
  const review = sc.filter(t => t.status === 'review').length;
  const telas = [...new Set(all.map(t => t.tela).filter(Boolean))].filter(x => x !== 'Fora do escopo')
    .map(x => ({ x, a: all.filter(t => t.tela === x && t.etapa !== OUT_OF_SCOPE) })).filter(g => g.a.length);

  return (
    <div className="content">
      <div className="pad page-w dash">
        <div className="kpis">
          <div className="kpi hero" title="Tarefas concluídas ÷ total. Com etapas, conta só o escopo (itens em &quot;Depois&quot; ficam fora).">
            <div className="k"><i />Concluído</div>
            <div className="v">{pctDone(sc.map(t => ({ ...t, status: isDoneT(S, t) ? 'done' : 'x' })))}%</div>
            <div className="s">{done} de {sc.length} tarefas{l.settings.stages ? ' no escopo' : ''}</div>
            <Meter v={pct(done, sc.length)} />
          </div>
          <div className="kpi" style={{ '--c': 'var(--blue)' }} title="Tarefas em status do tipo Em andamento."><div className="k"><i />Em andamento</div><div className="v">{by('active')}</div><div className="s">{by('open') + by('backlog')} ainda não iniciadas</div></div>
          {l.kind === 'radar'
            ? <div className="kpi" style={{ '--c': 'var(--amb)' }}><div className="k"><i />Aguardando validação</div><div className="v">{review}</div><div className="s">da Naila · {by('pause') - review} bloqueadas</div></div>
            : <div className="kpi" style={{ '--c': 'var(--amb)' }}><div className="k"><i />Pausadas</div><div className="v">{by('pause')}</div><div className="s">aguardando validação ou bloqueadas</div></div>}
          <div className="kpi" style={{ '--c': late ? 'var(--red)' : 'var(--grn)' }} title="Abertas com data de entrega já vencida (prazo da tarefa, diferente do SLA)."><div className="k"><i />Atrasadas</div><div className="v" style={late ? { color: 'var(--red)' } : {}}>{late}</div><div className="s">{late ? 'passaram do prazo' : 'nenhuma fora do prazo'}</div></div>
          {l.settings.sla && <div className="kpi" style={{ '--c': br ? 'var(--red)' : 'var(--grn)' }} title="Violadas em aberto: passaram do prazo de resolução e ainda não foram concluídas. Resolvidas fora do SLA ficam no histórico e entram no % de cumprimento."><div className="k"><i />SLA violado em aberto</div><div className="v" style={br ? { color: 'var(--red)' } : {}}>{br}</div><div className="s">{lt} resolvida{lt === 1 ? '' : 's'} fora do SLA · {rk} em risco{slaPct != null ? ` · ${String(slaPct).replace('.', ',')}% cumprido` : ''}</div></div>}
        </div>

        {etapas.length > 0 && <Burndown l={l} etapas={etapas} tasks={sc} />}

        <div className="grid2">
          <div className="card">
            <div className="card-h"><h3>Status</h3><span className="r note">{sc.length} tarefas</span></div>
            <div className="stack" role="img" aria-label="Distribuição por status">
              {sts.map(s => { const n = sc.filter(t => t.status === s.k).length; return n ? <i key={s.k} style={{ width: n / sc.length * 100 + '%', background: s.c }} title={`${s.n}: ${n}`} /> : null; })}
            </div>
            <div className="legend">{sts.map(s => <span key={s.k}><i style={{ background: s.c }} />{s.n} <b>{sc.filter(t => t.status === s.k).length}</b></span>)}</div>
            {etapas.length > 0 && (
              <>
                <div className="card-h" style={{ marginTop: 20 }}><h3>Progresso por etapa</h3></div>
                {etapas.filter(e => e.id < OUT_OF_SCOPE).map(e => {
                  const a = sc.filter(t => t.etapa === e.id), p = pct(a.filter(t => isDoneT(S, t)).length, a.length);
                  return (
                    <button key={e.id} className="prow" onClick={() => go(`l/${l.id}/cronograma`)}>
                      <span className="lab"><span className="pill soft" style={{ '--c': e.val === 'aprovada' ? 'var(--grn)' : '#1d7bff' }}>{e.id}</span>{e.n}</span>
                      <Meter v={p} c={e.val === 'aprovada' ? 'var(--grn)' : 'var(--accent)'} />
                      <span className="v">{p}%</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
          <div className="card">
            {cur ? (
              <>
                <div className="card-h"><h3>Etapa atual · {cur.id}. {cur.n}</h3><span className="r"><ValChip v={cur.val} /></span></div>
                <p className="sub">Entrega {cur.e ? `${WD[parseDay(cur.e).getDay()]} ${fD(+parseDay(cur.e))}` : 'a definir'} · validação: {cur.v || '—'}</p>
                {sc.filter(t => t.etapa === cur.id).map(t => <MiniTask key={t.id} t={t} open={open} />)}
                <div className="card-h" style={{ marginTop: 18 }}><h3>Próximos prazos</h3></div>
              </>
            ) : <div className="card-h"><h3>Próximos prazos</h3></div>}
            {next.length ? next.map(t => <MiniTask key={t.id} t={t} open={open} due />) : <p className="note">Tudo concluído. 🎉</p>}
          </div>
        </div>

        {(telas.length > 0 || acN > 0 || pdN > 0) && (
          <div className="grid2">
            <div className="card">
              <div className="card-h"><h3>Por tela do sistema</h3><span className="r note">concluídas / total</span></div>
              {telas.map(g => {
                const d = g.a.filter(t => isDoneT(S, t)).length, c = TCOL[g.x] || 'var(--accent)';
                return (
                  <button key={g.x} className="prow" onClick={() => go(`l/${l.id}/lista`)}>
                    <span className="lab"><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: c }} />{g.x}</span>
                    <Meter v={pct(d, g.a.length)} c={c} /><span className="v">{d}/{g.a.length}</span>
                  </button>
                );
              })}
              {!telas.length && <p className="note">As tarefas desta lista não têm tela definida.</p>}
            </div>
            <div className="card">
              <div className="card-h"><h3>Checklist de aceite da Naila</h3></div>
              {acN > 0 && (
                <button className="prow" onClick={() => go(`l/${l.id}/aceite`)}>
                  <span className="lab"><I n="checkc" size={15} />Itens aprovados</span><Meter v={pct(acOk, acN)} c="var(--grn)" /><span className="v">{acOk}/{acN}</span>
                </button>
              )}
              {pdN > 0 && (
                <button className="prow" onClick={() => go(`l/${l.id}/aceite`)}>
                  <span className="lab"><I n="target" size={15} />Pontos em aberto resolvidos</span><Meter v={pct(pdOk, pdN)} c="var(--amb)" /><span className="v">{pdOk}/{pdN}</span>
                </button>
              )}
              {l.kind === 'radar' && <p className="note" style={{ marginTop: 12 }}>Ranking e Crescimento, Mapa de Oportunidades e IA ficam fora até a aprovação (etapa "Depois").</p>}
            </div>
          </div>
        )}

        <div className="grid2">
          <div className="card">
            <div className="card-h"><h3>Carga por pessoa</h3><span className="r note">tarefas abertas</span></div>
            {people.length ? people.map(p => (
              <div key={p.u.id} className="load-row">
                <span className="who"><Avatar u={p.u} size="sm" />{p.u.name}</span>
                <Meter v={p.open / maxOpen * 100} c={p.u.color} />
                <span className="note" style={{ textAlign: 'right' }}>{p.open} abertas · {p.done} ✓</span>
              </div>
            )) : <p className="note">Ninguém atribuído ainda.</p>}
          </div>
          <div className="card">
            <div className="card-h"><h3>Por tag</h3></div>
            {tags.map(x => {
              const d = x.a.filter(t => isDoneT(S, t)).length;
              return (
                <div key={x.g.id} className="prow">
                  <span className="lab"><Tag g={x.g} /></span><Meter v={pct(d, x.a.length)} c={x.g.color} /><span className="v">{d}/{x.a.length}</span>
                </div>
              );
            })}
            {!tags.length && <p className="note">Nenhuma tag usada nesta lista.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniTask({ t, open, due }) {
  return (
    <button className="mini" onClick={() => open(t.id)}>
      <span className="id">{t.id}</span><span className="t">{t.t}</span>
      {due ? <DueLabel t={t} /> : null}
      <span onClick={e => e.stopPropagation()} style={{ display: 'contents' }}><StatusBtn t={t} /></span>
    </button>
  );
}

/** Burndown: tarefas restantes no escopo por dia útil, contra a linha ideal. */
function Burndown({ etapas, tasks }) {
  const { S, now } = useApp();
  const [hover, setHover] = useState(null);
  const data = useMemo(() => {
    const E = etapas.filter(e => e.id < OUT_OF_SCOPE && e.s && e.e);
    if (!E.length) return null;
    const s0 = Math.min(...E.map(e => +parseDay(e.s))), s1 = Math.max(...E.map(e => +parseDay(e.e)));
    const days = [];
    for (let d = new Date(s0); +d <= s1 && days.length < 60; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) if (d.getDay() > 0 && d.getDay() < 6) days.push(+d);
    const total = tasks.length;
    const pts = days.map((d, i) => {
      const end = d + 864e5;
      const remaining = total - tasks.filter(t => isDoneT(S, t) && t.resolvedAt && t.resolvedAt < end).length;
      return { d, ideal: days.length > 1 ? total - total * i / (days.length - 1) : 0, remaining: d <= now ? remaining : null };
    });
    const doneN = tasks.filter(t => isDoneT(S, t)).length;
    const elapsed = days.filter(d => d <= now).length;
    let eta = null;
    if (doneN > 0 && elapsed > 0 && doneN < total) {
      let left = Math.ceil((total - doneN) / (doneN / elapsed)), d = new Date(Math.max(now, days[0]));
      while (left > 0) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); if (d.getDay() > 0 && d.getDay() < 6) left--; }
      eta = +d;
    }
    return { days, pts, total, eta, doneN, last: days[days.length - 1] };
  }, [S, now, etapas, tasks]);
  if (!data) return null;
  const W = 760, Hh = 230, L = 36, R = 70, T = 16, B = 28;
  const x = i => L + (data.days.length > 1 ? i * (W - L - R) / (data.days.length - 1) : 0);
  const y = v => T + (1 - v / Math.max(1, data.total)) * (Hh - T - B);
  const real = data.pts.map((p, i) => (p.remaining == null ? null : [x(i), y(p.remaining)])).filter(Boolean);
  const ticks = [0, Math.round(data.total / 2), data.total];
  const started = now >= data.days[0];
  const hp = hover != null ? data.pts[hover] : null;
  const status = !started
    ? `Começa ${WD[new Date(data.days[0]).getDay()]} ${fD(data.days[0])}. Meta: ${data.total} tarefas até ${fD(data.last)}.`
    : data.doneN >= data.total ? 'Todas as tarefas do escopo foram concluídas.'
      : data.eta ? `No ritmo atual, o escopo termina ${WD[new Date(data.eta).getDay()]} ${fD(data.eta)} ${data.eta > data.last + 864e5 ? '— depois da entrega final (' + fD(data.last) + ')' : '— dentro do prazo'}.`
        : 'Nenhuma tarefa concluída ainda: sem previsão de ritmo.';
  return (
    <div className="card burn">
      <div className="card-h">
        <h3>Burndown do escopo</h3>
        <div className="legend r" style={{ margin: 0 }}><span><i style={{ background: 'var(--accent)' }} />Restantes</span><span><i className="dash" />Ritmo ideal</span></div>
      </div>
      <p className="sub">{status}</p>
      <div className="burn-plot">
        <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={`Burndown: ${data.total} tarefas. ${status}`} onMouseLeave={() => setHover(null)}>
          <defs><linearGradient id="burnfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
          {ticks.map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="axis">{v}</text></g>)}
          {data.days.map((d, i) => <text key={d} x={x(i)} y={Hh - 8} textAnchor="middle" className={'axis ' + (new Date(d).toDateString() === new Date(now).toDateString() ? 'today' : '')}>{fD(d)}</text>)}
          <line x1={x(0)} y1={y(data.total)} x2={x(data.days.length - 1)} y2={y(0)} className="ideal" />
          {real.length > 1 && <polygon className="area" points={[...real.map(p => p.join(',')), `${real[real.length - 1][0]},${y(0)}`, `${real[0][0]},${y(0)}`].join(' ')} />}
          {real.length > 1 && <polyline points={real.map(p => p.join(',')).join(' ')} className="real" />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={Hh - B} className="cross" />}
          {real.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={hover === i ? 6 : 4} className="pt" />)}
          {real.length > 0 && <text x={real[real.length - 1][0] + 10} y={real[real.length - 1][1] + 4} className="lbl">{data.pts[real.length - 1].remaining} restantes</text>}
          {data.days.map((d, i) => (
            <rect key={'h' + d} x={x(i) - (W - L - R) / data.days.length / 2} y={T} width={(W - L - R) / data.days.length} height={Hh - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        {hp && (
          <div className="tip" style={{ left: `${x(hover) / W * 100}%` }}>
            <b>{WD[new Date(hp.d).getDay()]} {fD(hp.d)}</b>
            <span><Dot c="var(--accent)" round /> Restantes: {hp.remaining == null ? '—' : hp.remaining}</span>
            <span>Ideal: {Math.round(hp.ideal * 10) / 10}</span>
          </div>
        )}
      </div>
    </div>
  );
}
