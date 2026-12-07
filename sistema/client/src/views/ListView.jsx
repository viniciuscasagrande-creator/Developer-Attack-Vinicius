// Visão Lista: grupos recolhíveis (por status, responsável, prioridade, tag ou etapa) com edição em linha.
import { useState } from 'react';
import { prio, sla, OUT_OF_SCOPE, fD, parseDay, WD } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { StatusBtn, AssigneeBtn, PrioBtn, DueBtn, TagsBtn, Tag, Meter, Empty, SlaChip, ValChip, Avatar } from '../ui.jsx';
import { statusesOf, PRIOS, tagsOfSpace, etapasOf, isDoneT, childrenOf, fieldsOf, statusOfTask, userById, pct } from '../model.js';

export default function ListView({ l, tasks, f, open, guest }) {
  const { S } = useApp();
  const [closed, setClosed] = useState({});
  const fields = fieldsOf(S, l.id).slice(0, 3);
  const cols = ['minmax(280px, 1fr)', '120px', '110px', '120px', '200px', ...fields.map(() => '140px'), ...(l.settings.sla ? ['170px'] : [])].join(' ');

  let groups;
  const g = f.group || 'status';
  if (g === 'status') groups = statusesOf(l).map(s => ({ k: s.k, label: <span className="pill" style={{ background: s.c }}>{s.n}</span>, a: tasks.filter(t => t.status === s.k), create: { status: s.k } }));
  else if (g === 'who') groups = [...S.users.filter(u => u.active).map(u => ({ k: 'u' + u.id, label: <><Avatar u={u} size="sm" /><b>{u.name}</b></>, a: tasks.filter(t => t.assignees.includes(u.id)), create: { assignees: [u.id] } })),
    { k: 'u0', label: <><Avatar u={null} size="sm" /><b>Sem responsável</b></>, a: tasks.filter(t => !t.assignees.length), create: { assignees: [] } }];
  else if (g === 'p') groups = PRIOS.map(p => ({ k: p.k, label: <span className="pill" style={{ background: p.c }}><I n="flag" size={12} />{p.n}</span>, a: tasks.filter(t => prio(t) === p.k), create: { priority: p.k }, sub: l.settings.sla ? `resolução em ${S.cfg.sla[p.k].s} h úteis` : '' }));
  else if (g === 'tag') groups = [...tagsOfSpace(S, l.space_id).map(t => ({ k: 't' + t.id, label: <Tag g={t} />, a: tasks.filter(x => x.tags.includes(t.id)) })), { k: 't0', label: <b>Sem tag</b>, a: tasks.filter(x => !x.tags.length) }];
  else if (g === 'etapa') groups = [...etapasOf(S, l.id).map(e => ({
    k: 'e' + e.id, label: <><span className="pill soft" style={{ '--c': e.id === OUT_OF_SCOPE ? '#8a8f98' : '#7b68ee' }}>{e.id < OUT_OF_SCOPE ? 'Etapa ' + e.id : 'Depois'}</span><b>{e.n}</b><ValChip v={e.val} /></>,
    sub: e.e ? `entrega ${WD[parseDay(e.e).getDay()]} ${fD(+parseDay(e.e))}` : '', a: tasks.filter(t => t.etapa === e.id), create: { etapa: e.id },
  })), { k: 'e-', label: <b>Sem etapa</b>, a: tasks.filter(t => t.etapa == null) }];
  else groups = [{ k: 'all', label: <b>Todas as tarefas</b>, a: tasks }];
  const shown = groups.filter(x => x.a.length || (g === 'status' && !f.q && !f.st.length));

  if (!tasks.length && !shown.length) {
    return <div className="content"><Empty icon="list" title="Nenhuma tarefa por aqui">Ajuste os filtros ou crie uma tarefa com <kbd>N</kbd>.</Empty></div>;
  }
  return (
    <div className="content">
      <div className="pad" style={{ paddingTop: 14 }}>
        {shown.map(x => {
          const done = x.a.filter(t => isDoneT(S, t)).length;
          return (
            <section key={x.k} className="lgroup">
              <div className="lg-head">
                <button className={'tw ' + (closed[x.k] ? 'closed' : '')} onClick={() => setClosed({ ...closed, [x.k]: !closed[x.k] })} aria-label="Recolher"><I n="down" /></button>
                {x.label}<span className="n">{x.a.length}</span>{x.sub && <span className="sub">{x.sub}</span>}
                {x.a.length > 0 && g !== 'status' && <span className="gp"><Meter v={pct(done, x.a.length)} />{pct(done, x.a.length)}%</span>}
              </div>
              {!closed[x.k] && (
                <div className="ltable" style={{ '--cols': cols }}>
                  <div className="lrow head" style={{ '--cols': cols }}>
                    <div className="nm">Nome</div><div>Responsável</div><div>Prazo</div><div>Prioridade</div><div className="c-opt">Tags</div>
                    {fields.map(fl => <div key={fl.id} className="c-opt">{fl.name}</div>)}
                    {l.settings.sla && <div className="c-opt">SLA</div>}
                  </div>
                  {x.a.map(t => <Row key={t.id} t={t} l={l} fields={fields} open={open} />)}
                  {!guest && x.create && <AddRow l={l} create={x.create} />}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Row({ t, l, fields, open }) {
  const { S, now } = useApp();
  const kids = childrenOf(S, t.id);
  const st = statusOfTask(S, t);
  const done = isDoneT(S, t);
  const comments = t.log.filter(x => x.txt.startsWith('Comentário:')).length;
  const ck = t.sub.length ? `${t.sub.filter(x => x.ok).length}/${t.sub.length}` : '';
  return (
    <div className={'lrow task ' + (done ? 'done' : '')} onClick={() => open(t.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && open(t.id)}>
      <span className="stripe" style={{ '--c': st.c }} />
      <div className="nm">
        <StatusBtn t={t} compact />
        <span className="t" title={t.t}>{t.t}</span>
        <span className="id">{t.id}</span>
        <span className="meta">
          {kids.length > 0 && <span title="Subtarefas"><I n="sub" />{kids.filter(k => isDoneT(S, k)).length}/{kids.length}</span>}
          {ck && <span title="Checklist"><I n="ckl" />{ck}</span>}
          {comments > 0 && <span title="Comentários"><I n="msg" />{comments}</span>}
          {t.attachments.length > 0 && <span title="Anexos"><I n="clip" />{t.attachments.length}</span>}
          {t.recur && <span title="Recorrente"><I n="repeat" /></span>}
          {t.deps.some(d => { const x = S.tasks.find(y => y.id === d); return x && !isDoneT(S, x); }) && <span title="Bloqueada" style={{ color: 'var(--red)' }}><I n="block" /></span>}
        </span>
      </div>
      <div><AssigneeBtn t={t} /></div>
      <div><DueBtn t={t} /></div>
      <div><PrioBtn t={t} /></div>
      <div className="c-opt"><TagsBtn t={t} /></div>
      {fields.map(f => <div key={f.id} className="c-opt"><FieldVal f={f} v={t.fields[f.id]} /></div>)}
      {l.settings.sla && <div className="c-opt"><SlaChip s={sla(t, S.cfg, now)} /></div>}
    </div>
  );
}

export function FieldVal({ f, v }) {
  if (v == null || v === '') return <span className="faint">—</span>;
  if (f.type === 'select') { const o = f.options.find(x => x.k === v); return o ? <span className="pill" style={{ background: o.c }}>{o.n}</span> : <span className="faint">—</span>; }
  if (f.type === 'checkbox') return <I n="checkc" size={16} style={{ color: 'var(--grn)' }} />;
  if (f.type === 'money') return <span>R$ {(+v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
  if (f.type === 'date') return <span className="date">{fD(+parseDay(v))}</span>;
  if (f.type === 'url') return <a href={v} target="_blank" rel="noreferrer noopener" onClick={e => e.stopPropagation()}>{v.replace(/^https?:\/\//, '').slice(0, 24)}</a>;
  return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</span>;
}

export function AddRow({ l, create, label = 'Nova tarefa', className = 'addrow' }) {
  const { act } = useApp();
  const [on, setOn] = useState(false);
  const [v, setV] = useState('');
  if (!on) return <button className={className} onClick={() => setOn(true)}><I n="plus" />{label}</button>;
  return (
    <form className="addrow-form" onSubmit={e => { e.preventDefault(); if (v.trim()) act(() => api.createTask({ list_id: l.id, t: v.trim(), ...create }), 'Tarefa criada').then(() => setV('')); }}>
      <input autoFocus value={v} onChange={e => setV(e.target.value)} placeholder="Nome da tarefa e Enter" onBlur={() => !v && setOn(false)}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOn(false); } }} />
      <button className="btn sm pri">Salvar</button>
    </form>
  );
}

