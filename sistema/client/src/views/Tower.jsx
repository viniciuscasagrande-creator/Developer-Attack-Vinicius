// Torre de Controle: camada transversal de inteligência, monitoramento e decisão sobre todos os espaços
// (projetos) que a pessoa pode ver. Consolidação em shared/tower.js; regras de base em shared/domain.js.
// Rotas: #/torre/<aba> (visao, projetos, alertas, riscos, capacidade, cronogramas, aceite, relatorios, insights).
import { useMemo, useState } from 'react';
import { fmtH, fD, fDT, HEALTH_W, HEALTH_ST } from '@shared/domain.js';
import { buildTower, executiveSummary, ALERT_SEV, ALERT_ORIGINS, ALERT_STATUS, LEVELS } from '@shared/tower.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatar, Meter, PrioFlag } from '../ui.jsx';
import { pct, go } from '../model.js';

export const TOWER_TABS = [
  ['visao', 'Visão geral', 'target'], ['projetos', 'Projetos monitorados', 'layers'], ['alertas', 'Alertas', 'bell'],
  ['riscos', 'SLA e riscos', 'shield'], ['capacidade', 'Capacidade', 'people'], ['cronogramas', 'Cronogramas críticos', 'gantt'],
  ['aceite', 'Aceite e governança', 'checkc'], ['relatorios', 'Relatórios executivos', 'report'], ['insights', 'Recomendações', 'star'],
];
const PERIODS = [['1', 'Hoje'], ['7', '7 dias'], ['30', '30 dias']];
const ST_CLS = { ok: 'ok', att: 'warn', crit: 'bad', na: '' };
const COLOR = { ok: 'var(--grn)', att: 'var(--amb)', crit: 'var(--red)', na: 'var(--faint)' };
const fmtPct = v => (v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',') + '%');
const fmtN = (v, d = 1) => (v == null ? '—' : String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ','));
const LVL_KEY = 'dav-torre-nivel';

export default function Tower({ tab = 'visao', open, setModal, prompt }) {
  const { S, now, act } = useApp();
  const [period, setPeriod] = useState('7');
  const since = useMemo(() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return +d - (+period - 1) * 864e5; }, [now, period]);
  const T = useMemo(() => buildTower(S, { now, since }), [S, now, since]);
  const canAct = !['guest', 'viewer'].includes(S.me?.role);
  const periodLabel = { 1: 'hoje', 7: 'nos últimos 7 dias', 30: 'nos últimos 30 dias' }[period];
  const treat = (a, status) => {
    const run = note => act(() => api.setTowerAlert(a.key, { status, note, title: a.title }), `Alerta ${ALERT_STATUS[status].toLowerCase()}`);
    if (status === 'open') return run('');
    prompt({ title: status === 'ack' ? 'Tratar alerta' : 'Encerrar alerta', label: status === 'ack' ? 'O que está sendo feito (opcional)' : 'Motivo do encerramento', ok: status === 'ack' ? 'Em tratamento' : 'Encerrar', value: a.treat?.note || (status === 'ack' ? 'Em análise' : ''), run: v => run(v.trim()) });
  };
  const P = { T, S, now, open, setModal, canAct, treat, periodLabel, act };
  const cur = TOWER_TABS.find(t => t[0] === tab) || TOWER_TABS[0];

  return (
    <div className="content">
      <div className="pad page-w dash tower">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <p className="note" style={{ margin: 0 }}>Inteligência, monitoramento e tomada de decisão · {T.kpi.projects} projeto{T.kpi.projects === 1 ? '' : 's'} monitorado{T.kpi.projects === 1 ? '' : 's'}</p>
            <h1 style={{ font: '800 28px var(--display)', letterSpacing: '-.02em', margin: '4px 0 0' }}>Torre de Controle</h1>
          </div>
          <div className="seg" style={{ marginLeft: 'auto' }} role="group" aria-label="Período">
            {PERIODS.map(([v, n]) => <button key={v} className={period === v ? 'on' : ''} onClick={() => setPeriod(v)}>{n}</button>)}
          </div>
        </div>
        <nav className="tw-tabs" aria-label="Torre de Controle">
          {TOWER_TABS.map(([k, n, ic]) => (
            <a key={k} href={'#/torre/' + k} className={'vtab ' + (cur[0] === k ? 'on' : '')}><I n={ic} size={14} />{n}
              {k === 'alertas' && T.kpi.alertsOpen > 0 && <span className="cnt">{T.kpi.alertsOpen}</span>}</a>
          ))}
        </nav>
        {cur[0] === 'visao' && <Overview {...P} />}
        {cur[0] === 'projetos' && <Projects {...P} />}
        {cur[0] === 'alertas' && <Alerts {...P} />}
        {cur[0] === 'riscos' && <Risks {...P} />}
        {cur[0] === 'capacidade' && <Capacity {...P} />}
        {cur[0] === 'cronogramas' && <Schedules {...P} />}
        {cur[0] === 'aceite' && <Acceptance {...P} />}
        {cur[0] === 'relatorios' && <Reports {...P} />}
        {cur[0] === 'insights' && <Insights {...P} />}
        <p className="note">Metodologia: gestão por SLA (ITIL). Prioridade pela matriz impacto × urgência (P1–P4), prazos de resposta e resolução em horas úteis ({S.cfg.h0}h–{S.cfg.h1}h, dias úteis), relógio pausado em espera. A Torre consolida todos os espaços que você pode ver; um espaço novo entra automaticamente.</p>
      </div>
    </div>
  );
}

// ---------- blocos reutilizados ----------
function Kpi({ k, v, s, c = 'var(--accent)', title, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag className="kpi" style={{ '--c': c, textAlign: 'left' }} title={title} onClick={onClick}><div className="k"><i />{k}</div><div className="v">{v}</div>{s && <div className="s">{s}</div>}</Tag>;
}

function KpiBand({ T }) {
  const k = T.kpi, load = T.people.filter(x => x.run).length ? Math.round(100 * T.people.reduce((s, x) => s + x.run, 0) / (T.people.filter(x => x.run).length * T.wip)) : 0;
  return (
    <div className="kpis">
      <Kpi k="Saúde global" v={<>{k.health ?? '—'}<span className="tw-of">/100</span></>} s={HEALTH_ST[k.hstate] + (k.critical ? ` · ${k.critical} crítico(s)` : '')} c={COLOR[k.hstate]} title="Média do Health Score dos projetos; um projeto crítico deixa a operação em alerta." onClick={() => go('torre/projetos')} />
      <Kpi k="Projetos ativos" v={k.active} s={`${k.atRisk} em risco · ${k.completed} concluído(s)`} c={k.atRisk ? 'var(--amb)' : 'var(--grn)'} onClick={() => go('torre/projetos')} />
      <Kpi k="Tarefas em atraso" v={k.late} s={`de ${k.open} abertas`} c={k.late ? 'var(--red)' : 'var(--grn)'} title="Abertas com prazo da tarefa (ou da etapa) vencido." onClick={() => go('torre/riscos')} />
      <Kpi k="Bloqueadas" v={k.blocked} s={`taxa de bloqueio ${fmtPct(k.blockRate)}`} c={k.blocked ? 'var(--red)' : 'var(--grn)'} onClick={() => go('torre/riscos')} />
      <Kpi k="SLA em risco" v={k.risk} s="≥ 75% do prazo de resolução" c={k.risk ? 'var(--amb)' : 'var(--grn)'} onClick={() => go('torre/riscos')} />
      <Kpi k="SLA violado" v={k.breach} s={`em aberto · ${fmtPct(k.slaPct)} cumprido no período`} c={k.breach ? 'var(--red)' : 'var(--grn)'} title="Em aberto: passaram do prazo e não foram concluídas. Cumprimento: concluídas no período dentro do prazo ÷ concluídas com relógio." onClick={() => go('torre/alertas')} />
      <Kpi k="Entregas do dia" v={k.dueToday} s={`${k.throughput} entregue(s) no período`} c="var(--blue)" title="Abertas com prazo hoje." />
      <Kpi k="Aceite pendente" v={k.acPending} s={`${k.review} entrega(s) aguardando validação`} c={k.acPending ? 'var(--amb)' : 'var(--grn)'} onClick={() => go('torre/aceite')} />
      <Kpi k="Capacidade da equipe" v={load + '%'} s={`limite ${T.wip} tarefas por pessoa`} c={load > 100 ? 'var(--red)' : load >= 80 ? 'var(--amb)' : 'var(--grn)'} title="Média de carga de quem tem tarefas em execução." onClick={() => go('torre/capacidade')} />
      <Kpi k="Alertas abertos" v={k.alertsOpen} s={`${T.alerts.filter(a => a.overdue).length} fora do prazo de tratamento`} c={k.alertsOpen ? 'var(--red)' : 'var(--grn)'} onClick={() => go('torre/alertas')} />
    </div>
  );
}

function ProjectRow({ p }) {
  return (
    <button className="tw-proj" onClick={() => go('s/' + p.sp.id)} title={HEALTH_W.map(d => `${d.n} (${d.w}%): ${p.h.parts[d.k] ?? 'sem dados'}`).join('\n')}>
      <span className="sp-ic" style={{ background: p.sp.color || '#1d7bff' }}>{(p.sp.name || '?')[0].toUpperCase()}</span>
      <span className="nm"><b>{p.sp.name}</b><span className="note">{p.h.done}/{p.h.total} concluídas · SLA {fmtPct(p.slaPct)}{p.blocked ? ` · ${p.blocked} bloqueada(s)` : ''}{p.h.critical ? ' · P1 crítico' : ''}</span></span>
      <Meter v={pct(p.h.done, p.h.total)} c={COLOR[p.h.st]} style={{ width: 90 }} />
      <span className={'chip ' + ST_CLS[p.h.st]}>{HEALTH_ST[p.h.st]}</span>
      <b className="sc">{p.h.score ?? '—'}</b>
    </button>
  );
}

function AlertRow({ a, open, canAct, treat, full }) {
  const sv = a.sevInfo;
  return (
    <div className={'tw-alert ' + sv.cls + (a.status === 'closed' ? ' closed' : '')}>
      <span className={'chip ' + sv.cls} title={`Prazo de tratamento pela política ${sv.p}`}>{sv.n}</span>
      <button className="nm" onClick={() => (a.task ? open(a.task) : go(a.go))}>
        <b>{a.title}</b>
        <span className="note">{a.origin} · {a.project} · {a.who}{full ? ` · ${a.desc} ${a.impact}` : ` · ${a.desc}`}</span>
        <span className="note">Ação: {a.act} · tratar até <span style={a.overdue ? { color: 'var(--red)', fontWeight: 600 } : {}}>{fDT(a.deadline)}</span>{a.treat && a.status !== 'open' ? ` · ${ALERT_STATUS[a.status]} por ${a.treat.by || '—'} em ${fDT(a.treat.at)}${a.treat.note ? ': ' + a.treat.note : ''}` : ''}</span>
      </button>
      {a.p && <PrioFlag t={{ imp: { P1: 1, P2: 1, P3: 2, P4: 3 }[a.p], urg: { P1: 1, P2: 2, P3: 2, P4: 3 }[a.p] }} label={false} />}
      {canAct && (
        <span className="tw-acts">
          {a.status === 'open' && <button className="btn sm" onClick={() => treat(a, 'ack')} title="Registrar que está em tratamento">Tratar</button>}
          {a.status !== 'closed' && <button className="btn sm" onClick={() => treat(a, 'closed')} title="Encerrar com motivo (fica no histórico)">Encerrar</button>}
          {a.status !== 'open' && <button className="btn sm" onClick={() => treat(a, 'open')}>Reabrir</button>}
        </span>
      )}
    </div>
  );
}

function TaskList({ rows, open, extra, max = 6, empty }) {
  if (!rows.length) return empty ? <p className="note">{empty}</p> : null;
  return (
    <>
      {rows.slice(0, max).map(r => (
        <button key={r.t.id} className="mini" onClick={() => open(r.t.id)}>
          <PrioFlag t={r.t} label={false} /><span className="id">{r.t.id}</span><span className="t">{r.t.t}</span>
          {extra && <span className="note">{extra(r)}</span>}
        </button>
      ))}
      {rows.length > max && <div className="note">+ {rows.length - max}</div>}
    </>
  );
}

function Card({ title, right, children, style }) {
  return <div className="card" style={style}><div className="card-h"><h3>{title}</h3>{right && <span className="r note">{right}</span>}</div>{children}</div>;
}

function SlaRuler({ T }) {
  return (
    <table className="tbl" style={{ width: '100%' }}>
      <thead><tr><th>Consumo</th><th>Estado</th><th className="num">Qtd.</th><th>Ação</th></tr></thead>
      <tbody>{T.levels.map(({ l, n }, i) => (
        <tr key={l.k}><td className="num">{Math.round(l.min * 100)}{T.levels[i + 1] ? '–' + (Math.round(T.levels[i + 1].l.min * 100) - 1) + '%' : '%+'}</td><td>{l.n}</td><td className="num"><b>{n}</b></td><td className="muted" style={{ whiteSpace: 'normal' }}>{l.act}</td></tr>
      ))}</tbody>
    </table>
  );
}

// ---------- 1. Visão geral (níveis estratégico, tático e operacional) ----------
function Overview(P) {
  const { T, open } = P;
  const [lvl, setLvl] = useState(() => { try { return localStorage.getItem(LVL_KEY) || 'estrategico'; } catch { return 'estrategico'; } });
  const pick = v => { setLvl(v); try { localStorage.setItem(LVL_KEY, v); } catch { /* sem armazenamento */ } };
  const k = T.kpi, worst = [...T.projects].sort((a, b) => (a.h.score ?? 101) - (b.h.score ?? 101));
  return (
    <>
      <KpiBand T={T} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div className="seg" role="group" aria-label="Nível">{LEVELS.map(l => <button key={l.k} className={lvl === l.k ? 'on' : ''} onClick={() => pick(l.k)} title={l.d}>{l.n}</button>)}</div>
        <span className="note">{LEVELS.find(l => l.k === lvl)?.d}</span>
      </div>
      {lvl === 'estrategico' && (
        <>
          <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)' }}>
            <Card title="Saúde dos projetos" right={<a href="#/torre/projetos">ver todos</a>}>
              <div className="tw-list">{worst.slice(0, 6).map(p => <ProjectRow key={p.sp.id} p={p} />)}</div>
              {!worst.length && <p className="note">Nenhum projeto com tarefas.</p>}
            </Card>
            <Card title="Saúde operacional">
              <div className="tw-stats">
                <Stat n="Projetos saudáveis" v={fmtPct(k.projects ? 100 * k.healthy / k.projects : null)} />
                <Stat n="Em atenção" v={fmtPct(k.projects ? 100 * (k.atRisk - k.critical) / k.projects : null)} />
                <Stat n="Críticos" v={fmtPct(k.projects ? 100 * k.critical / k.projects : null)} />
                <Stat n="Cumprimento de SLA" v={fmtPct(k.slaPct)} />
                <Stat n="Cumprimento de prazos" v={fmtPct(k.adherence)} t="Concluídas no período até o prazo ÷ concluídas com prazo." />
                <Stat n="Taxa de bloqueio" v={fmtPct(k.blockRate)} />
                <Stat n="Taxa de reabertura" v={fmtPct(k.reopenRate)} t="Tarefas que voltaram depois de concluídas (retrabalho)." />
                <Stat n="Progresso geral" v={fmtPct(k.progress)} />
                <Stat n="Backlog ativo" v={k.backlog} />
              </div>
            </Card>
          </div>
          <div className="grid2">
            <Card title="Desempenho no período">
              <div className="tw-stats">
                <Stat n="Throughput (entregas)" v={k.throughput} s={`anterior: ${k.throughputPrev}`} />
                <Stat n="Lead time" v={k.leadTime == null ? '—' : fmtN(k.leadTime) + ' dias'} t="Da criação à conclusão (dias corridos)." />
                <Stat n="Cycle time" v={k.cycleTime == null ? '—' : fmtH(k.cycleTime)} t="Do início (1ª vez em andamento) à conclusão." />
                <Stat n="MTTR (incidentes)" v={k.mttr == null ? '—' : fmtH(k.mttr)} t="Tempo médio de resolução de incidentes, sem as pausas." />
                <Stat n="Tempo de homologação" v={k.homolog == null ? '—' : fmtH(k.homolog)} t="Tempo médio em aguardando validação." />
                <Stat n="Critérios de aceite" v={`${k.acOk}/${k.acN}`} />
              </div>
            </Card>
            <Card title="Recomendações" right={<a href="#/torre/insights">todas</a>}><InsightList T={T} max={3} /></Card>
          </div>
        </>
      )}
      {lvl === 'tatico' && (
        <div className="grid2">
          <Card title="Projetos em atenção ou críticos">
            <div className="tw-list">{worst.filter(p => p.h.st === 'crit' || p.h.st === 'att').map(p => <ProjectRow key={p.sp.id} p={p} />)}</div>
            {!worst.some(p => p.h.st === 'crit' || p.h.st === 'att') && <p className="note">Todos os projetos estão saudáveis.</p>}
          </Card>
          <Card title="Capacidade e redistribuição" right={`limite ${T.wip}`}><LoadBars T={T} /></Card>
          <Card title="Régua de SLA" right="abertas com relógio"><SlaRuler T={T} /></Card>
          <Card title="Etapas comprometidas" right={<a href="#/torre/cronogramas">cronogramas</a>}>
            {T.schedule.filter(x => ['late', 'risk'].includes(x.state)).slice(0, 8).map(x => (
              <a key={x.l.id + '-' + x.e.id} className="mini" href={`#/l/${x.l.id}/cronograma`}><span className={'chip ' + (x.state === 'late' ? 'bad' : 'warn')}>{x.state === 'late' ? 'Atrasada' : 'Em risco'}</span><span className="t">{x.e.n}</span><span className="note">{fD(x.end)} · {Math.round(x.prog * 100)}%</span></a>
            ))}
            {!T.schedule.some(x => ['late', 'risk'].includes(x.state)) && <p className="note">Nenhuma etapa atrasada ou em risco.</p>}
          </Card>
        </div>
      )}
      {lvl === 'operacional' && (
        <div className="grid2">
          <Card title="Fila de ação imediata" right="maior consumo de SLA">
            <TaskList rows={T.queue} open={open} extra={r => `${Math.round(r.sla.pct * 100)}% · ${r.sla.p}`} max={10} empty="Nenhuma tarefa com relógio de SLA." />
          </Card>
          <Card title="Alertas críticos" right={<a href="#/torre/alertas">central</a>}>
            <div className="tw-list">{T.alerts.filter(a => a.status !== 'closed' && ['emerg', 'crit'].includes(a.sev)).slice(0, 6).map(a => <AlertRow key={a.key} a={a} {...P} />)}</div>
            {!T.alerts.some(a => a.status !== 'closed' && ['emerg', 'crit'].includes(a.sev)) && <p className="note">Nenhum alerta crítico.</p>}
          </Card>
          <Card title="Vencem em até 8 h úteis"><TaskList rows={T.next8} open={open} extra={r => fmtH(r.sla.left)} empty="Nada vencendo." /></Card>
          <Card title="Bloqueios e validação">
            <div className="note" style={{ fontWeight: 600 }}>Bloqueadas · {T.kpi.blocked}</div>
            <TaskList rows={T.open.filter(r => r.blocked)} open={open} empty="Nenhuma bloqueada." />
            <div className="note" style={{ fontWeight: 600, marginTop: 8 }}>Aguardando validação · {T.kpi.review}</div>
            <TaskList rows={T.open.filter(r => r.review)} open={open} empty="Nenhuma aguardando." />
          </Card>
        </div>
      )}
    </>
  );
}
function Stat({ n, v, s, t }) { return <div className="tw-stat" title={t}><span className="note">{n}</span><b>{v}</b>{s && <span className="note">{s}</span>}</div>; }

function LoadBars({ T }) {
  const rows = T.people.filter(x => x.open);
  if (!rows.length) return <p className="note">Ninguém com tarefas abertas.</p>;
  return [...rows].sort((a, b) => b.load - a.load).map(x => (
    <div className="prow" key={x.u.id} title={`${x.run} em execução · ${x.open} abertas · ${x.high} P1/P2`}>
      <span className="lab"><Avatar u={x.u} size="sm" />{x.u.name}</span>
      <Meter v={Math.min(100, x.load * 100)} c={x.load > 1 ? 'var(--red)' : x.load >= 0.8 ? 'var(--amb)' : 'var(--grn)'} />
      <span className="v" style={x.load > 1 ? { color: 'var(--red)' } : {}}>{Math.round(x.load * 100)}%</span>
    </div>
  ));
}

function InsightList({ T, max = 99 }) {
  return (
    <div className="tw-list">
      {T.insights.slice(0, max).map((i, n) => (
        <div key={n} className={'tw-ins ' + i.sev}>
          <b>{i.title}</b>
          {i.ev.length > 0 && <ul>{i.ev.map((e, j) => <li key={j}>{e}</li>)}</ul>}
          <div className="note">Sugestão: {i.act.join(' · ')}{i.go && <> · <a href={'#/' + i.go}>abrir</a></>}</div>
        </div>
      ))}
    </div>
  );
}

// ---------- 2. Projetos monitorados ----------
function Projects({ T, setModal, ...P }) {
  const [filter, setFilter] = useState('all');
  const [inv, setInv] = useState(null);
  const ps = T.projects.filter(p => filter === 'all' || p.h.st === filter).sort((a, b) => (a.h.score ?? 101) - (b.h.score ?? 101));
  return (
    <>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>{[['all', 'Todos'], ['crit', 'Crítico'], ['att', 'Atenção'], ['ok', 'Saudável']].map(([v, n]) => <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{n}</button>)}</div>
      {!ps.length && <p className="note">Nenhum projeto neste filtro.</p>}
      <div className="tw-grid">
        {ps.map(p => {
          const al = T.alerts.filter(a => a.space === p.sp.id && a.status !== 'closed');
          return (
            <div key={p.sp.id} className="card tw-pcard" style={{ '--c': COLOR[p.h.st] }}>
              <div className="card-h">
                <span className="sp-ic" style={{ background: p.sp.color || '#1d7bff' }}>{(p.sp.name || '?')[0].toUpperCase()}</span>
                <h3 style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.sp.name}</h3>
                <span className="r" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={'chip ' + ST_CLS[p.h.st]}>{HEALTH_ST[p.h.st]}</span><b style={{ fontSize: 20 }}>{p.h.score ?? '—'}</b></span>
              </div>
              <Meter v={pct(p.h.done, p.h.total)} c={COLOR[p.h.st]} />
              <dl className="tw-dl">
                <dt>Status</dt><dd>{p.complete ? 'Escopo concluído' : `${p.h.open} aberta(s)`}</dd>
                <dt>Progresso</dt><dd>{pct(p.h.done, p.h.total)}% · {p.h.done}/{p.h.total}</dd>
                <dt>Responsável</dt><dd>{p.lead?.name || '—'}</dd>
                <dt>Prazo final</dt><dd>{p.final ? fD(p.final) : '—'}</dd>
                <dt>SLA</dt><dd>{fmtPct(p.slaPct)}</dd>
                <dt>Risco</dt><dd>{p.late} atrasada(s) · {p.blocked} bloqueada(s)</dd>
                <dt>Pendências</dt><dd>{p.review} em validação · {p.acPending} aceite(s)</dd>
                <dt>Alertas</dt><dd>{al.length}</dd>
                <dt>Último movimento</dt><dd>{p.lastMove ? fDT(p.lastMove) : '—'}</dd>
              </dl>
              <div className="tw-pacts">
                <a className="btn sm" href={'#/s/' + p.sp.id}>Abrir</a>
                {p.stageList && <a className="btn sm" href={`#/l/${p.stageList.id}/cronograma`}>Cronograma</a>}
                {p.firstList && <a className="btn sm" href={`#/l/${p.firstList.id}/lista`}>Tarefas</a>}
                <button className="btn sm" onClick={() => setModal({ kind: 'report', scope: 's:' + p.sp.id })}>Relatório</button>
                <button className={'btn sm ' + (inv === p.sp.id ? 'pri' : '')} onClick={() => setInv(inv === p.sp.id ? null : p.sp.id)}>Investigar</button>
              </div>
              {inv === p.sp.id && (
                <div className="tw-inv">
                  {HEALTH_W.map(d => (
                    <div className="prow" key={d.k}><span className="lab">{d.n} · {d.w}%</span>
                      <Meter v={p.h.parts[d.k] ?? 0} c={p.h.parts[d.k] == null ? 'var(--faint)' : p.h.parts[d.k] < 70 ? 'var(--red)' : p.h.parts[d.k] < 85 ? 'var(--amb)' : 'var(--grn)'} />
                      <span className="v">{p.h.parts[d.k] ?? 'sem dados'}</span></div>
                  ))}
                  {p.h.critical && <p className="note" style={{ color: 'var(--red)' }}>P1 violado ou bloqueado em aberto: projeto crítico independentemente da média.</p>}
                  <div className="tw-list">{al.slice(0, 6).map(a => <AlertRow key={a.key} a={a} {...P} />)}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="note">Health Score: {HEALTH_W.map(d => `${d.n.toLowerCase()} ${d.w}%`).join(' · ')}. 85–100 saudável, 70–84 atenção, abaixo de 70 crítico. Dimensão sem dados sai da conta. Pesos iniciais, a calibrar com o uso.</p>
    </>
  );
}

// ---------- 3. Central de alertas ----------
function Alerts(P) {
  const { T } = P;
  const [f, setF] = useState({ sev: '', src: '', st: 'live', sp: '' });
  const set = (k, v) => setF({ ...f, [k]: v });
  const list = T.alerts.filter(a => (!f.sev || a.sev === f.sev) && (!f.src || a.src === f.src) && (!f.sp || a.space === +f.sp)
    && (f.st === 'all' || (f.st === 'live' ? a.status !== 'closed' : a.status === f.st)));
  return (
    <>
      <div className="tw-filters">
        <select className="inp" value={f.st} onChange={e => set('st', e.target.value)} aria-label="Status"><option value="live">Abertos e em tratamento</option><option value="open">Abertos</option><option value="ack">Em tratamento</option><option value="closed">Encerrados</option><option value="all">Todos</option></select>
        <select className="inp" value={f.sev} onChange={e => set('sev', e.target.value)} aria-label="Severidade"><option value="">Toda severidade</option>{ALERT_SEV.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}</select>
        <select className="inp" value={f.src} onChange={e => set('src', e.target.value)} aria-label="Origem"><option value="">Toda origem</option>{Object.entries(ALERT_ORIGINS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        <select className="inp" value={f.sp} onChange={e => set('sp', e.target.value)} aria-label="Projeto"><option value="">Todos os projetos</option>{T.projects.map(p => <option key={p.sp.id} value={p.sp.id}>{p.sp.name}</option>)}</select>
        <span className="note" style={{ marginLeft: 'auto' }}>{list.length} alerta(s)</span>
      </div>
      <Card title="Central de alertas" right="severidade → prazo de tratamento pela política de resposta (P1–P4)">
        {!list.length && <p className="note">Nenhum alerta neste filtro. Operação dentro dos limites definidos.</p>}
        <div className="tw-list">{list.map(a => <AlertRow key={a.key} a={a} full {...P} />)}</div>
      </Card>
      <Card title="Histórico de tratamento" right="alertas cuja condição já terminou">
        {!T.history.length && <p className="note">Sem histórico ainda.</p>}
        {T.history.slice(0, 30).map(h => (
          <div key={h.key} className="mini" style={{ alignItems: 'flex-start' }}>
            <span className="chip ok">Resolvido</span>
            <span className="t" style={{ whiteSpace: 'normal' }}><b>{h.title || h.key}</b><br /><span className="note">{(h.hist || []).map(x => `${fDT(x.at)} ${ALERT_STATUS[x.st].toLowerCase()} por ${x.by || '—'}${x.note ? ': ' + x.note : ''}`).join(' · ')}</span></span>
          </div>
        ))}
      </Card>
    </>
  );
}

// ---------- 4. SLA e riscos (gargalos agrupados) ----------
const GROUPS = { projeto: 'Projeto', responsavel: 'Responsável', prioridade: 'Prioridade', tipo: 'Tipo ITIL', motivo: 'Motivo' };
function Risks({ T, S, open }) {
  const [g, setG] = useState('motivo');
  const reasons = r => [r.sla?.st === 'breach' && 'SLA violado', r.sla && r.sla.st !== 'breach' && r.sla.pct >= 0.75 && 'SLA em risco', r.blocked && 'Bloqueada', r.late && 'Atrasada', r.stale && 'Sem atualização', r.review && 'Aguardando validação', !r.assignees.length && r.started && 'Sem responsável', r.reopened && 'Reaberta'].filter(Boolean);
  const risky = T.open.map(r => ({ r, why: reasons(r) })).filter(x => x.why.length);
  const keyOf = x => g === 'projeto' ? [S.spaces.find(s => s.id === x.r.space)?.name || '—']
    : g === 'responsavel' ? (x.r.assignees.length ? x.r.assignees.map(id => S.users.find(u => u.id === id)?.name || '—') : ['Sem responsável'])
      : g === 'prioridade' ? [x.r.p] : g === 'tipo' ? [x.r.t.tipo || '—'] : x.why;
  const groups = new Map();
  for (const x of risky) for (const k of keyOf(x)) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  return (
    <>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <Card title="Régua de SLA" right="abertas com relógio"><SlaRuler T={T} /></Card>
        <Card title="Vencem em até 8 h úteis"><TaskList rows={T.next8} open={open} extra={r => fmtH(r.sla.left)} empty="Nada vencendo." /></Card>
        <Card title="Itens sem atualização" right="3 dias úteis"><TaskList rows={T.open.filter(r => r.stale)} open={open} extra={r => fDT(r.lastMove)} empty="Tudo com movimento recente." /></Card>
      </div>
      <Card title="Riscos e gargalos" right={<span className="seg">{Object.entries(GROUPS).map(([k, n]) => <button key={k} className={g === k ? 'on' : ''} onClick={() => setG(k)}>{n}</button>)}</span>}>
        {!risky.length && <p className="note">Nenhum risco identificado nas tarefas abertas.</p>}
        <div className="tw-groups">
          {[...groups].sort((a, b) => b[1].length - a[1].length).map(([k, xs]) => (
            <div key={k}>
              <div className="lg-head" style={{ background: 'none', position: 'static', padding: '4px 0' }}><b style={{ fontSize: 13 }}>{k}</b><span className="n">{xs.length}</span></div>
              {xs.slice(0, 8).map(({ r, why }) => (
                <button key={r.t.id} className="mini" onClick={() => open(r.t.id)}><PrioFlag t={r.t} label={false} /><span className="id">{r.t.id}</span><span className="t">{r.t.t}</span><span className="note">{why.join(' · ')}</span></button>
              ))}
              {xs.length > 8 && <div className="note">+ {xs.length - 8}</div>}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

// ---------- 5. Capacidade operacional ----------
function Capacity({ T, S, act, periodLabel }) {
  const admin = S.me?.role === 'admin';
  const setWip = v => { v = parseInt(v, 10); if (v >= 1 && v <= 50 && v !== T.wip) act(() => api.updateCfg({ wip: v }), 'Limite WIP alterado'); };
  const STATE = { over: ['Sobrecarga', 'bad'], high: ['Alta', 'warn'], ok: ['Normal', 'ok'], idle: ['Ociosa', 'info'] };
  return (
    <>
      <Card title="Capacidade por pessoa" right={<>Limite de tarefas simultâneas (WIP): <input className="numin" type="number" min="1" max="50" disabled={!admin} defaultValue={T.wip} key={T.wip} onBlur={e => setWip(e.target.value)} aria-label="Limite WIP" />{!admin && ' · só administradores editam'}</>}>
        <div style={{ overflow: 'auto' }}>
          <table className="tbl" style={{ width: '100%' }}>
            <thead><tr><th>Pessoa</th><th className="num">Abertas</th><th className="num">Em execução</th><th>Carga</th><th className="num">Atrasadas</th><th className="num">Bloqueadas</th><th className="num">P1/P2</th><th className="num">Horas registradas</th><th>Estado</th></tr></thead>
            <tbody>{[...T.people].sort((a, b) => b.load - a.load).map(x => (
              <tr key={x.u.id}>
                <td><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Avatar u={x.u} size="sm" />{x.u.name}</span></td>
                <td className="num">{x.open}</td><td className="num">{x.run}</td>
                <td style={{ minWidth: 140 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Meter v={Math.min(100, x.load * 100)} c={x.load > 1 ? 'var(--red)' : x.load >= 0.8 ? 'var(--amb)' : 'var(--grn)'} style={{ flex: 1 }} /><span className="note">{Math.round(x.load * 100)}%</span></div></td>
                <td className="num">{x.late}</td><td className="num">{x.blocked}</td><td className="num">{x.high}</td><td className="num">{fmtN(x.hours)} h</td>
                <td><span className={'chip ' + STATE[x.state][1]}>{STATE[x.state][0]}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="note" style={{ marginBottom: 0 }}>Carga = tarefas iniciadas e abertas ÷ limite WIP. Horas registradas {periodLabel}, pelo cronômetro das tarefas.</p>
      </Card>
      <Card title="Distribuição por projeto" right="tarefas abertas">
        <div style={{ overflow: 'auto' }}>
          <table className="tbl" style={{ width: '100%' }}>
            <thead><tr><th>Projeto</th>{T.people.map(x => <th key={x.u.id} className="num">{x.u.name.split(' ')[0]}</th>)}<th className="num">Sem resp.</th></tr></thead>
            <tbody>{T.projects.map(p => (
              <tr key={p.sp.id}><td>{p.sp.name}</td>
                {T.people.map(x => <td key={x.u.id} className="num">{p.rows.filter(r => !r.done && r.assignees.includes(x.u.id)).length || ''}</td>)}
                <td className="num">{p.rows.filter(r => !r.done && !r.assignees.length).length || ''}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

// ---------- 6. Cronogramas críticos ----------
function Schedules({ T, S }) {
  const ST = { late: ['Atrasada', 'bad', 0], risk: ['Em risco', 'warn', 1], ok: ['No prazo', 'info', 2], done: ['Aprovada', 'ok', 3] };
  const VALN = { pendente: 'Pendente', validacao: 'Em validação', aprovada: 'Aprovada', reprovada: 'Reprovada: ajustar' };
  const rows = [...T.schedule].sort((a, b) => ST[a.state][2] - ST[b.state][2] || (a.end || 9e15) - (b.end || 9e15));
  return (
    <Card title="Etapas de todos os projetos" right={`${T.schedule.filter(x => x.state === 'late').length} atrasada(s) · ${T.schedule.filter(x => x.state === 'risk').length} em risco`}>
      {!rows.length && <p className="note">Nenhuma lista com etapas.</p>}
      {rows.length > 0 && (
        <div style={{ overflow: 'auto' }}>
          <table className="tbl" style={{ width: '100%' }}>
            <thead><tr><th>Projeto</th><th>Etapa</th><th className="num">Início</th><th className="num">Entrega</th><th>Progresso</th><th>Estado</th><th>Validação</th></tr></thead>
            <tbody>{rows.map(x => (
              <tr key={x.l.id + '-' + x.e.id} onClick={() => go(`l/${x.l.id}/cronograma`)} style={{ cursor: 'pointer' }}>
                <td>{S.spaces.find(s => s.id === x.space)?.name}</td><td>{x.e.n}</td>
                <td className="num">{x.start ? fD(x.start) : '—'}</td><td className="num">{x.end ? fD(x.end) : '—'}</td>
                <td style={{ minWidth: 140 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Meter v={x.prog * 100} style={{ flex: 1 }} /><span className="note">{x.done}/{x.tasks.length}</span></div></td>
                <td><span className={'chip ' + ST[x.state][1]}>{ST[x.state][0]}</span></td><td className="muted">{VALN[x.e.val] || x.e.val}{x.e.v ? ' · ' + x.e.v : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="note" style={{ marginBottom: 0 }}>Em risco: mais da metade do prazo passou e o progresso está 25 pontos abaixo do tempo decorrido. Atrasada: entrega vencida com tarefas abertas.</p>
    </Card>
  );
}

// ---------- 7. Aceite e governança ----------
function Acceptance({ T, S, open }) {
  const k = T.kpi, all = T.acceptance;
  return (
    <>
      <div className="kpis">
        <Kpi k="Taxa de aprovação (critérios)" v={fmtPct(k.acN ? 100 * k.acOk / k.acN : null)} s={`${k.acOk} de ${k.acN}`} c="var(--grn)" />
        <Kpi k="Etapas aguardando aprovação" v={all.reduce((s, x) => s + x.waiting.length, 0)} c="var(--amb)" />
        <Kpi k="Etapas aprovadas" v={all.reduce((s, x) => s + x.approved.length, 0)} c="var(--grn)" />
        <Kpi k="Etapas reprovadas" v={all.reduce((s, x) => s + x.rejected.length, 0)} c="var(--red)" />
        <Kpi k="Entregas aguardando validação" v={k.review} c="var(--blue)" />
        <Kpi k="Tempo médio de homologação" v={k.homolog == null ? '—' : fmtH(k.homolog)} s="no período" c="var(--accent)" />
      </div>
      {!all.length && <p className="note">Nenhuma lista com etapas, critérios de aceite ou entregas em validação.</p>}
      <div className="tw-grid">
        {all.map(x => (
          <div key={x.l.id} className="card">
            <div className="card-h"><h3>{S.spaces.find(s => s.id === x.space)?.name} · {x.l.name}</h3><a className="r note" href={`#/l/${x.l.id}/aceite`}>abrir aceite</a></div>
            {x.stages.length > 0 && <div className="tw-chips">{x.stages.map(e => <span key={e.id} className={'chip ' + ({ aprovada: 'ok', validacao: 'warn', reprovada: 'bad' }[e.val] || '')} title={e.v ? 'Validação: ' + e.v : ''}>{e.n}</span>)}</div>}
            {x.ac.length > 0 && <>
              <div className="prow"><span className="lab">Critérios de aceite</span><Meter v={pct(x.ok, x.ac.length)} c="var(--grn)" /><span className="v">{x.ok}/{x.ac.length}</span></div>
              {x.ac.filter(a => !a.ok).slice(0, 4).map(a => <div key={a.id} className="note">○ {a.t}</div>)}
            </>}
            {x.review.length > 0 && <><div className="note" style={{ fontWeight: 600, marginTop: 8 }}>Aguardando validação</div><TaskList rows={x.review} open={open} max={4} /></>}
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- 8. Relatórios executivos ----------
function Reports({ T, S, setModal, periodLabel }) {
  const { notify } = useApp();
  const txt = executiveSummary(T, { periodLabel });
  const reps = (S.reports || []).filter(r => !r.template).slice(0, 6);
  return (
    <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }}>
      <Card title="Resumo executivo" right={periodLabel}>
        <textarea className="inp" readOnly value={txt} rows={16} style={{ width: '100%', fontFamily: 'var(--mono, monospace)', fontSize: 12.5 }} />
        <div className="mrow" style={{ justifyContent: 'flex-start' }}><button className="btn pri" onClick={() => navigator.clipboard.writeText(txt).then(() => notify('Resumo copiado'))}><I n="copy" size={14} />Copiar resumo</button></div>
      </Card>
      <Card title="Gerar relatórios">
        <button className="btn" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => setModal({ kind: 'report', scope: 'all' })}><I n="report" size={15} />Relatório de toda a operação (PDF, Excel ou e-mail)</button>
        <div className="note" style={{ fontWeight: 600, margin: '12px 0 4px' }}>Por projeto</div>
        {T.projects.map(p => <button key={p.sp.id} className="mini" onClick={() => setModal({ kind: 'report', scope: 's:' + p.sp.id })}><span className="sp-ic" style={{ background: p.sp.color || '#1d7bff' }}>{p.sp.name[0].toUpperCase()}</span><span className="t">{p.sp.name}</span><span className={'chip ' + ST_CLS[p.h.st]}>{p.h.score ?? '—'}</span></button>)}
        <div className="note" style={{ fontWeight: 600, margin: '12px 0 4px' }}>Relatórios de projeto recentes</div>
        {!reps.length && <p className="note">Nenhum ainda. <a href="#/relatorios/novo">Criar relatório</a></p>}
        {reps.map(r => <a key={r.id} className="mini" href={'#/r/' + r.id}><I n="doc" size={14} /><span className="t">{r.title}</span></a>)}
      </Card>
    </div>
  );
}

// ---------- 9. Recomendações ----------
function Insights({ T }) {
  return (
    <Card title="Recomendações" right="regras com evidência · decisão sempre humana">
      <InsightList T={T} />
      <p className="note" style={{ marginBottom: 0 }}>Geradas a partir dos dados da operação (SLA, prazos, bloqueios, capacidade e aceite). O copiloto com IA e a previsão de risco são as próximas fases.</p>
    </Card>
  );
}
