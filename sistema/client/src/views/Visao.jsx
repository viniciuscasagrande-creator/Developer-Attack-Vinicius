import { useMemo, useState } from 'react';
import {
  STATUS, TELAS, TCOL, WD, fD, parseDay, sla, isLate, dueOf, prio, pctDone, inScope, currentStage, OUT_OF_SCOPE,
} from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { Bar, MiniRow, ValChip } from '../ui.jsx';

export default function Visao({ open, goTela }) {
  const { S, now } = useApp();
  const sc = inScope(S.tasks);
  const sl = sc.map(t => sla(t, S.cfg, now));
  const done = sc.filter(t => t.status === 'done').length;
  const doing = sc.filter(t => t.status === 'doing').length;
  const rev = sc.filter(t => t.status === 'review').length;
  const br = sl.filter(s => s.st === 'breach').length, rk = sl.filter(s => s.st === 'risk').length;
  const late = sc.filter(t => isLate(t, S.etapas, now)).length;
  const cur = currentStage(S.etapas);
  const curT = sc.filter(t => t.etapa === cur.id);
  const next = sc.filter(t => t.status !== 'done')
    .sort((a, b) => (+dueOf(a, S.etapas) || 9e15) - (+dueOf(b, S.etapas) || 9e15) || prio(a).localeCompare(prio(b))).slice(0, 7);
  const byS = STATUS.map(s => ({ s, n: sc.filter(t => t.status === s.k).length }));
  const acOk = S.ac.filter(a => a.ok).length, pdOk = S.pd.filter(p => p.done).length;

  return (
    <>
      <div className="kpis">
        <div className="kpi grn"><b>{pctDone(sc)}%</b><span>concluído ({done} de {sc.length})</span></div>
        <div className="kpi blue"><b>{doing}</b><span>em andamento</span></div>
        <div className="kpi amb"><b>{rev}</b><span>aguardando validação da Naila</span></div>
        <div className={'kpi ' + (br ? 'red' : '')}><b>{br}</b><span>SLA violado · {rk} em risco</span></div>
        <div className={'kpi ' + (late ? 'red' : '')}><b>{late}</b><span>atrasadas no cronograma</span></div>
      </div>

      <Burndown />

      <div className="grid2">
        <div className="panel">
          <h3>Progresso por etapa</h3>
          {S.etapas.filter(e => e.id < OUT_OF_SCOPE).map(e => {
            const p = pctDone(sc.filter(t => t.etapa === e.id));
            return (
              <div className="prow" key={e.id}>
                <span className="lab">{e.id}. {e.n}</span>
                <Bar pct={p} color={e.val === 'aprovada' ? 'var(--grn)' : 'var(--blue)'} />
                <span className="v">{p}%</span>
              </div>
            );
          })}
          <h3 style={{ marginTop: 18 }}>Status das atividades</h3>
          <div className="stack">
            {byS.filter(x => x.n).map(x => <i key={x.s.k} style={{ width: x.n / sc.length * 100 + '%', background: x.s.c }} title={`${x.s.n}: ${x.n}`} />)}
          </div>
          <div className="legend">{byS.map(x => <span key={x.s.k}><i style={{ background: x.s.c }} />{x.s.n} {x.n}</span>)}</div>
        </div>
        <div className="panel">
          <h3>Etapa atual: {cur.id}. {cur.n}</h3>
          <p className="muted" style={{ margin: '0 0 10px' }}>
            Entrega {cur.e ? WD[parseDay(cur.e).getDay()] + ' ' + fD(+parseDay(cur.e)) : 'a definir'} · validação: {cur.v} · <ValChip v={cur.val} />
          </p>
          {curT.length ? curT.map(t => <MiniRow key={t.id} t={t} onOpen={open} />) : <p className="muted">Sem atividades.</p>}
          <h3 style={{ marginTop: 18 }}>Próximos prazos</h3>
          {next.map(t => <MiniRow key={t.id} t={t} showDue onOpen={open} />)}
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h3>Por tela do sistema</h3>
          {TELAS.filter(x => x !== 'Fora do escopo').map(x => {
            const a = sc.filter(t => t.tela === x);
            if (!a.length) return null;
            return (
              <button className="prow linkrow" key={x} onClick={() => goTela(x)}>
                <span className="lab"><i className="dot" style={{ background: TCOL[x] }} />{x}</span>
                <Bar pct={pctDone(a)} color={TCOL[x]} />
                <span className="v">{a.filter(t => t.status === 'done').length}/{a.length}</span>
              </button>
            );
          })}
        </div>
        <div className="panel">
          <h3>Checklist de aceite da Naila</h3>
          <div className="prow"><span className="lab">Itens aprovados</span><Bar pct={acOk / S.ac.length * 100} /><span className="v">{acOk}/{S.ac.length}</span></div>
          <div className="prow"><span className="lab">Pontos em aberto resolvidos</span><Bar pct={pdOk / S.pd.length * 100} color="var(--amb)" /><span className="v">{pdOk}/{S.pd.length}</span></div>
          <p className="note">Ranking e Crescimento, Mapa de Oportunidades e IA ficam fora até a aprovação (etapa "Depois").</p>
        </div>
      </div>
    </>
  );
}

/** Burndown: atividades restantes no escopo por dia útil, contra a linha ideal. */
function Burndown() {
  const { S, now } = useApp();
  const [hover, setHover] = useState(null);
  const data = useMemo(() => {
    const E = S.etapas.filter(e => e.id < OUT_OF_SCOPE && e.s && e.e);
    if (!E.length) return null;
    const s0 = Math.min(...E.map(e => +parseDay(e.s))), s1 = Math.max(...E.map(e => +parseDay(e.e)));
    const days = [];
    for (let d = new Date(s0); +d <= s1 && days.length < 60; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      if (d.getDay() > 0 && d.getDay() < 6) days.push(+d);
    }
    const sc = inScope(S.tasks), total = sc.length;
    const pts = days.map((d, i) => {
      const end = d + 864e5;
      const remaining = total - sc.filter(t => t.status === 'done' && t.resolvedAt && t.resolvedAt < end).length;
      const ideal = days.length > 1 ? total - total * i / (days.length - 1) : 0;
      return { d, ideal, remaining: d <= now ? remaining : null };
    });
    // Previsão no ritmo atual (atividades concluídas por dia útil desde o início).
    const doneN = sc.filter(t => t.status === 'done').length;
    const elapsed = days.filter(d => d <= now).length;
    let eta = null;
    if (doneN > 0 && elapsed > 0 && doneN < total) {
      const rate = doneN / elapsed;
      let left = Math.ceil((total - doneN) / rate), d = new Date(Math.max(now, days[0]));
      while (left > 0) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); if (d.getDay() > 0 && d.getDay() < 6) left--; }
      eta = +d;
    }
    return { days, pts, total, eta, doneN, last: days[days.length - 1] };
  }, [S, now]);
  if (!data) return null;

  const W = 760, Hh = 220, L = 36, R = 16, T = 14, B = 28;
  const x = i => L + (data.days.length > 1 ? i * (W - L - R) / (data.days.length - 1) : 0);
  const y = v => T + (1 - v / Math.max(1, data.total)) * (Hh - T - B);
  const real = data.pts.map((p, i) => (p.remaining == null ? null : [x(i), y(p.remaining)])).filter(Boolean);
  const ticks = [0, Math.round(data.total / 2), data.total];
  const started = now >= data.days[0];
  const hp = hover != null ? data.pts[hover] : null;
  const status = !started
    ? `Começa ${WD[new Date(data.days[0]).getDay()]} ${fD(data.days[0])}. Meta: ${data.total} atividades até ${fD(data.last)}.`
    : data.doneN >= data.total ? 'Todas as atividades do escopo foram concluídas.'
      : data.eta ? `No ritmo atual, o escopo termina em ${WD[new Date(data.eta).getDay()]} ${fD(data.eta)} ${data.eta > data.last + 864e5 ? '— depois da entrega final de ' + fD(data.last) : '— dentro do prazo'}.`
        : 'Nenhuma atividade concluída ainda: sem previsão de ritmo.';

  return (
    <div className="panel burn">
      <div className="burn-head">
        <h3>Burndown do escopo</h3>
        <div className="legend" style={{ margin: 0 }}>
          <span><i style={{ background: 'var(--blue)' }} />Restantes (real)</span>
          <span><i className="dash" />Ritmo ideal</span>
        </div>
      </div>
      <p className="note" style={{ marginTop: 0 }}>{status}</p>
      <div className="burn-plot">
        <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={`Burndown: ${data.total} atividades no escopo. ${status}`} onMouseLeave={() => setHover(null)}>
          {ticks.map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" className="axis">{v}</text>
            </g>
          ))}
          {data.days.map((d, i) => (
            <text key={d} x={x(i)} y={Hh - 8} textAnchor="middle" className={'axis ' + (new Date(d).toDateString() === new Date(now).toDateString() ? 'today' : '')}>{fD(d)}</text>
          ))}
          <line x1={x(0)} y1={y(data.total)} x2={x(data.days.length - 1)} y2={y(0)} className="ideal" />
          {real.length > 1 && <polyline points={real.map(p => p.join(',')).join(' ')} className="real" />}
          {real.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={hover === i ? 6 : 4} className="pt" />)}
          {real.length > 0 && (
            <text x={real[real.length - 1][0] + 8} y={real[real.length - 1][1] - 8} className="lbl">{data.pts[real.length - 1].remaining} restantes</text>
          )}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={Hh - B} className="cross" />}
          {data.days.map((d, i) => (
            <rect key={'h' + d} x={x(i) - (W - L - R) / data.days.length / 2} y={T} width={(W - L - R) / data.days.length} height={Hh - T - B}
              fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
          ))}
        </svg>
        {hp && (
          <div className="tip" style={{ left: `${x(hover) / W * 100}%` }}>
            <b>{WD[new Date(hp.d).getDay()]} {fD(hp.d)}</b>
            <span>Ideal: {Math.round(hp.ideal * 10) / 10}</span>
            <span>Real: {hp.remaining == null ? '—' : hp.remaining}</span>
          </div>
        )}
      </div>
    </div>
  );
}
