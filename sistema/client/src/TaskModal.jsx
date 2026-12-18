// Janela da tarefa: propriedades, descrição, subtarefas, checklist, dependências, anexos, tempo e comentários.
import { useEffect, useMemo, useRef, useState } from 'react';
import { PN, TIPOS, OUT_OF_SCOPE, fD, fDT, sla } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api } from './api.js';
import I from './icons.jsx';
import {
  StatusBtn, AssigneeBtn, PrioBtn, TagsBtn, Check, Box, Avatar, Dot, Meter, MoreMenu, PopBtn, SlaChip, DateField,
} from './ui.jsx';
import {
  taskById, listOfTask, pathOf, childrenOf, fieldsOf, etapasOf, statusOfTask, statusesOfTask, isDoneT, userById, dueT,
  timeSpent, runningTimer, fmtDur, fmtClock, timeAgo, pct,
} from './model.js';

export default function TaskModal({ id, close, open, confirm }) {
  const { S, now, act, notify } = useApp();
  const t = taskById(S, id);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [tab, setTab] = useState('all');
  const titleRef = useRef(null);
  const descRef = useRef(null);
  // Mudança vinda do servidor (outra pessoa ou a recarga) não apaga o que está sendo digitado no campo com foco.
  useEffect(() => {
    if (!t) return;
    if (document.activeElement !== titleRef.current) setTitle(t.t);
    if (document.activeElement !== descRef.current) setDesc(t.d);
  }, [t?.id, t?.t, t?.d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (t?.t === 'Nova tarefa') titleRef.current?.select(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // altura automática do título
    const el = titleRef.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [title]);

  if (!t) return null;
  const list = listOfTask(S, t);
  const me = S.me;
  const guest = ['guest', 'viewer'].includes(me?.role);
  const viewer = me?.role === 'viewer';
  const upd = (body, msg) => act(() => api.updateTask(t.id, body), msg);
  const statuses = statusesOfTask(S, t);
  const done = isDoneT(S, t);
  const toggleDone = () => {
    const k = done ? (statuses.find(s => s.type === 'open') || statuses[0]).k : statuses.find(s => s.type === 'done').k;
    act(() => api.setStatus(t.id, k), done ? `${t.id} reaberta` : `${t.id} concluída 🎉`);
  };
  const parent = t.parent_id ? taskById(S, t.parent_id) : null;
  const kids = childrenOf(S, t.id);
  const path = pathOf(S, t.list_id);
  const s = list.settings.sla ? sla(t, S.cfg, now) : null;
  const due = dueT(S, t);

  const moreItems = [
    { icon: 'copy', label: 'Copiar ID', run: () => navigator.clipboard.writeText(t.id).then(() => notify('ID copiado')) },
    'hr',
    { icon: 'trash', label: 'Excluir tarefa', danger: true, run: () => confirm({ title: `Excluir ${t.id}?`, body: t.t + (kids.length ? ` (e ${kids.length} subtarefa(s))` : ''), danger: 'Excluir', run: () => { close(); return act(() => api.deleteTask(t.id), `${t.id} excluída`); } }) },
  ];

  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="tmodal" role="dialog" aria-modal="true" aria-label={'Tarefa ' + t.id}>
        <div className="tm-top">
          <div className="crumbs">
            {path.map((x, i) => <span key={i} style={{ display: 'contents' }}>{i > 0 && <span className="sep">/</span>}<span>{x.name}</span></span>)}
            {parent && <><span className="sep">/</span><button className="lk" onClick={() => open(parent.id)}>{parent.id}</button></>}
          </div>
          <span className="chip">{t.id}</span>
          {!guest && (
            <PopBtn className="btn sm ghost" title="Mover para outra lista" width={260} align="right"
              render={c => (
                <>
                  <div className="ph">Mover para</div>
                  {S.lists.map(l => (
                    <button key={l.id} className={'opt ' + (l.id === t.list_id ? 'sel' : '')} onClick={() => { c(); if (l.id !== t.list_id) upd({ list_id: l.id }, 'Tarefa movida para ' + l.name); }}>
                      <I n="list" />{pathOf(S, l.id).map(x => x.name).join(' / ')}
                    </button>
                  ))}
                </>
              )}><I n="folder" size={15} />Mover</PopBtn>
          )}
          {!guest && <MoreMenu items={moreItems} className="ibtn" />}
          <button className="ibtn" onClick={close} aria-label="Fechar"><I n="x" /></button>
        </div>

        <div className="tm-body">
          <div className="tm-main">
            <div className="tm-badges">
              <StatusBtn t={t} />
              <button className={'btn sm ' + (done ? '' : 'ghost')} onClick={toggleDone} disabled={guest} style={done ? { color: 'var(--grn)', borderColor: 'var(--grn)' } : {}}>
                <I n="check" size={14} />{done ? 'Concluída' : 'Marcar como concluída'}
              </button>
              {s && <SlaChip s={s} />}
              {t.recur && <span className="chip acc"><I n="repeat" size={12} />Recorrente</span>}
              {t.deps.some(d => { const x = taskById(S, d); return x && !isDoneT(S, x); }) && <span className="chip bad"><I n="block" size={12} />Bloqueada</span>}
            </div>
            <textarea ref={titleRef} className="tm-title" rows={1} value={title} readOnly={guest} onChange={e => setTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }}
              onBlur={() => title.trim() && title.trim() !== t.t && upd({ t: title }, 'Título salvo')} aria-label="Título" />

            <div className="props">
              <Prop icon="target" k="Status"><StatusBtn t={t} /></Prop>
              <Prop icon="user" k="Responsáveis"><AssigneeBtn t={t} className="pv" /></Prop>
              <Prop icon="cal" k="Datas">
                <span className="pv">
                  <DateField value={t.start} disabled={guest} onSave={v => upd({ start: v }, 'Início salvo')} aria-label="Início" title="Início" />
                  <span className="faint">→</span>
                  <DateField value={t.due} disabled={guest} onSave={v => upd({ due: v }, 'Prazo salvo')} aria-label="Prazo" title="Prazo" />
                </span>
              </Prop>
              <Prop icon="flag" k="Prioridade"><PrioBtn t={t} className="pv" /></Prop>
              <Prop icon="tag" k="Tags"><TagsBtn t={t} className="pv" /></Prop>
              <Prop icon="clock" k="Tempo"><TimeProp t={t} me={me} /></Prop>
              <Prop icon="repeat" k="Recorrência">
                <span className="pv">
                  <select value={t.recur ? t.recur.every + ':' + t.recur.n : ''} disabled={guest}
                    onChange={e => { const [every, n] = e.target.value.split(':'); upd({ recur: every ? { every, n: +n } : null }, every ? 'Recorrência definida' : 'Recorrência removida'); }}>
                    <option value="">Não repete</option>
                    <option value="day:1">Todo dia</option><option value="week:1">Toda semana</option><option value="week:2">A cada 2 semanas</option><option value="month:1">Todo mês</option>
                  </select>
                </span>
              </Prop>
              {list.settings.sla && (
                <Prop icon="shield" k="Tipo ITIL">
                  <span className="pv"><select value={t.tipo || ''} disabled={guest} onChange={e => upd({ tipo: e.target.value }, 'Tipo alterado')}>{TIPOS.map(x => <option key={x}>{x}</option>)}</select></span>
                </Prop>
              )}
              {list.settings.stages && (
                <Prop icon="gantt" k="Etapa">
                  <span className="pv"><select value={t.etapa ?? ''} disabled={guest} onChange={e => upd({ etapa: e.target.value === '' ? null : +e.target.value }, 'Etapa alterada')}>
                    <option value="">Sem etapa</option>
                    {etapasOf(S, list.id).map(e => <option key={e.id} value={e.id}>{e.id < OUT_OF_SCOPE ? e.id + '. ' : ''}{e.n}</option>)}
                  </select></span>
                </Prop>
              )}
              {fieldsOf(S, list.id).map(f => <FieldProp key={f.id} t={t} f={f} disabled={guest} />)}
            </div>

            {s && (
              <div className="slabox">
                <div><span>Prioridade</span><b>{PN[s.p]}</b>resposta {S.cfg.sla[s.p].r} h · resolução {S.cfg.sla[s.p].s} h úteis</div>
                <div><span>Aberta / respondida</span><b>{fDT(t.openedAt)}</b>{t.respondedAt ? 'resposta ' + fDT(t.respondedAt) : 'sem resposta ainda'}</div>
                <div><span>Consumo do SLA</span><b>{Math.round((s.pct || 0) * 100)}%</b><Meter v={(s.pct || 0) * 100} c={s.pct >= 1 ? 'var(--red)' : s.pct >= .75 ? 'var(--amb)' : 'var(--grn)'} style={{ marginTop: 4 }} />prazo {due ? fD(+due) : '—'}</div>
              </div>
            )}

            <div className="tm-sec">
              <div className="tm-sec-h"><h4><I n="doc" size={15} />Descrição</h4></div>
              <textarea ref={descRef} className="desc" value={desc} readOnly={guest} onChange={e => setDesc(e.target.value)} onBlur={() => desc !== t.d && upd({ d: desc }, 'Descrição salva')}
                placeholder="Adicione detalhes, critérios de aceite, links…" rows={Math.min(14, Math.max(4, desc.split('\n').length + 1))} />
              {t.ref && <p className="note">Na reunião: <a href={'#/transcricao/' + t.ref.slice(0, 5)} onClick={close}>[{t.ref}] ver na transcrição</a></p>}
            </div>

            <Subtasks t={t} kids={kids} open={open} guest={guest} />
            <Checklist t={t} guest={guest} />
            <Deps t={t} open={open} guest={guest} />
            <Attachments t={t} guest={guest} confirm={confirm} />

            {(S.ac.some(a => a.links.includes(t.id)) || S.pd.some(p => p.links.includes(t.id))) && (
              <div className="tm-sec">
                <div className="tm-sec-h"><h4><I n="checkc" size={15} />Aceite e pontos em aberto</h4></div>
                {S.ac.filter(a => a.links.includes(t.id)).map(a => <p key={'a' + a.id} className="note" style={{ margin: '4px 0' }}>{a.ok ? '✅' : '⬜'} Aceite {a.id}: {a.t}</p>)}
                {S.pd.filter(p => p.links.includes(t.id)).map(p => <p key={'p' + p.id} className="note" style={{ margin: '4px 0' }}>{p.done ? '✅' : '❓'} Ponto em aberto {p.id}: {p.q}</p>)}
              </div>
            )}
          </div>

          <aside className="tm-side">
            <div className="side-tabs">
              <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Atividade</button>
              <button className={tab === 'cmt' ? 'on' : ''} onClick={() => setTab('cmt')}>Comentários <span className="faint">{t.log.filter(l => l.txt.startsWith('Comentário:')).length}</span></button>
            </div>
            <ActivityFeed t={t} only={tab === 'cmt'} />
            {!viewer && <Composer t={t} />}
          </aside>
        </div>
      </div>
    </>
  );
}

const Prop = ({ icon, k, children }) => (
  <div className="prop"><div className="k"><I n={icon} />{k}</div><div className="v">{children}</div></div>
);

function FieldProp({ t, f, disabled }) {
  const { act } = useApp();
  const v = t.fields[f.id] ?? '';
  const set = val => act(() => api.setField(t.id, f.id, val), null);
  const icon = { text: 'type', number: 'hash', money: 'hash', date: 'cal', select: 'down', checkbox: 'checkc', url: 'link' }[f.type] || 'type';
  let input;
  if (f.type === 'select') {
    const o = f.options.find(x => x.k === v);
    input = (
      <PopBtn className="pv" width={220} disabled={disabled} render={c => (
        <>
          {f.options.map(x => <button key={x.k} className={'opt ' + (x.k === v ? 'sel' : '')} onClick={() => { c(); set(x.k); }}><Dot c={x.c} />{x.n}</button>)}
          {v && <><hr /><button className="opt" onClick={() => { c(); set(''); }}><I n="x" />Limpar</button></>}
        </>
      )}>{o ? <span className="pill" style={{ background: o.c }}>{o.n}</span> : <span className="faint">—</span>}</PopBtn>
    );
  } else if (f.type === 'checkbox') {
    input = <span className="pv"><Box on={v === '1'} onClick={() => !disabled && set(v === '1' ? '' : 'true')} label={f.name} /></span>;
  } else {
    const type = { number: 'number', money: 'number', date: 'date', url: 'url' }[f.type] || 'text';
    input = (
      <span className="pv" style={{ width: '100%' }}>
        {f.type === 'money' && <span className="faint">R$</span>}
        <input key={v} type={type} defaultValue={v} disabled={disabled} placeholder="—" style={{ width: '100%' }} step={f.type === 'money' ? '0.01' : undefined}
          onBlur={e => e.target.value !== v && set(e.target.value)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} />
        {f.type === 'url' && v && <a href={v} target="_blank" rel="noreferrer noopener"><I n="link" size={14} /></a>}
      </span>
    );
  }
  return <Prop icon={icon} k={f.name}>{input}</Prop>;
}

function TimeProp({ t, me }) {
  const { act } = useApp();
  const ro = ['guest', 'viewer'].includes(me?.role);
  const mine = runningTimer(t, me?.id);
  const [tick, setTick] = useState(Date.now());
  useEffect(() => { if (!mine) return; const i = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(i); }, [mine]);
  const total = timeSpent(t, tick);
  return (
    <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span className={'timer ' + (mine ? 'run' : '')}>
        {mine ? fmtClock(tick - mine.start) : fmtDur(total)}
        {!ro && <button onClick={() => act(() => (mine ? api.stopTimer(t.id) : api.startTimer(t.id)), mine ? 'Cronômetro parado' : 'Cronômetro iniciado', { undoable: false })}
          aria-label={mine ? 'Parar' : 'Iniciar'} title={mine ? 'Parar cronômetro' : 'Iniciar cronômetro'}><I n={mine ? 'stop' : 'play'} /></button>}
      </span>
      <PopBtn write className="btn xs ghost" width={280} render={c => <TimeLog t={t} close={c} />}>
        {t.time.length ? `${t.time.length} registro${t.time.length > 1 ? 's' : ''}` : '+ manual'}
      </PopBtn>
    </span>
  );
}
function TimeLog({ t, close }) {
  const { S, act } = useApp();
  const [min, setMin] = useState('');
  const [note, setNote] = useState('');
  return (
    <>
      <div className="ph">Registrar tempo</div>
      <form className="pf" style={{ display: 'flex', gap: 6 }} onSubmit={e => { e.preventDefault(); if (+min > 0) act(() => api.addTime(t.id, { minutes: +min, note }), `${min} min registrados`).then(() => { setMin(''); setNote(''); close(); }); }}>
        <input className="inp" type="number" min="1" max="1440" placeholder="min" value={min} onChange={e => setMin(e.target.value)} style={{ width: 72 }} autoFocus />
        <input className="inp" placeholder="nota (opcional)" value={note} onChange={e => setNote(e.target.value)} />
        <button className="btn sm pri">OK</button>
      </form>
      {t.time.length > 0 && <hr />}
      {[...t.time].reverse().map(e => (
        <div key={e.id} className="opt" style={{ cursor: 'default' }}>
          <Avatar u={userById(S, e.user_id)} size="sm" />
          <span style={{ flex: 1, minWidth: 0 }}>{fmtDur((e.end || Date.now()) - e.start)}{!e.end && ' (rodando)'} <span className="faint">· {fD(e.start)}{e.note ? ' · ' + e.note : ''}</span></span>
          <button className="ibtn" onClick={() => act(() => api.deleteTime(e.id), 'Registro removido')} aria-label="Remover"><I n="trash" /></button>
        </div>
      ))}
    </>
  );
}

function Subtasks({ t, kids, open, guest }) {
  const { S, act } = useApp();
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState('');
  const doneN = kids.filter(k => isDoneT(S, k)).length;
  const toggle = k => {
    const sts = statusesOfTask(S, k), d = isDoneT(S, k);
    act(() => api.setStatus(k.id, d ? (sts.find(s => s.type === 'open') || sts[0]).k : sts.find(s => s.type === 'done').k), null);
  };
  return (
    <div className="tm-sec">
      <div className="tm-sec-h">
        <h4><I n="sub" size={15} />Subtarefas</h4>{kids.length > 0 && <span className="cnt">{doneN}/{kids.length}</span>}
        {kids.length > 0 && <Meter v={pct(doneN, kids.length)} style={{ width: 80 }} />}
        {!guest && <span className="r"><button className="btn xs ghost" onClick={() => setAdding(true)}><I n="plus" size={13} />Adicionar</button></span>}
      </div>
      {(kids.length > 0 || adding) && (
        <div className="sublist">
          {kids.map(k => (
            <div key={k.id} className={'subrow ' + (isDoneT(S, k) ? 'ok' : '')}>
              <Check on={isDoneT(S, k)} onClick={() => !guest && toggle(k)} label={'Concluir ' + k.id} />
              <span className="t" onClick={() => open(k.id)}>{k.t}</span>
              <span className="faint" style={{ fontSize: 11.5 }}>{k.id}</span>
              <StatusBtn t={k} />
              <AssigneeBtn t={k} className="ibtn" size="sm" />
            </div>
          ))}
          {adding && (
            <form className="addrow-form" onSubmit={e => { e.preventDefault(); if (v.trim()) act(() => api.createTask({ parent_id: t.id, t: v.trim() }), 'Subtarefa criada').then(() => setV('')); }}>
              <input autoFocus value={v} onChange={e => setV(e.target.value)} placeholder="Nome da subtarefa e Enter" onBlur={() => !v && setAdding(false)} onKeyDown={e => e.key === 'Escape' && (e.stopPropagation(), setAdding(false))} />
              <button className="btn sm pri">Criar</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function Checklist({ t, guest }) {
  const { act } = useApp();
  const [v, setV] = useState('');
  const n = t.sub.filter(x => x.ok).length;
  return (
    <div className="tm-sec">
      <div className="tm-sec-h"><h4><I n="ckl" size={15} />Checklist</h4>{t.sub.length > 0 && <><span className="cnt">{n}/{t.sub.length}</span><Meter v={pct(n, t.sub.length)} style={{ width: 80 }} /></>}</div>
      {t.sub.length > 0 && (
        <div className="sublist">
          {t.sub.map(x => (
            <div key={x.id} className={'subrow ' + (x.ok ? 'ok' : '')}>
              <Box on={x.ok} onClick={() => !guest && act(() => api.toggleSub(t.id, x.id, !x.ok))} label="Marcar item" />
              <span className="t" style={{ cursor: 'default' }}>{x.t}</span>
              {!guest && <button className="ibtn x" onClick={() => act(() => api.deleteSub(t.id, x.id), 'Item removido')} aria-label="Remover"><I n="trash" /></button>}
            </div>
          ))}
        </div>
      )}
      {!guest && (
        <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={e => { e.preventDefault(); if (v.trim()) act(() => api.addSub(t.id, v)).then(() => setV('')); }}>
          <input className="inp" value={v} onChange={e => setV(e.target.value)} placeholder="Novo item do checklist" style={{ height: 32 }} />
          <button className="btn sm">Adicionar</button>
        </form>
      )}
    </div>
  );
}

function Deps({ t, open, guest }) {
  const { S, act } = useApp();
  const blockedBy = t.deps.map(d => taskById(S, d)).filter(Boolean);
  const blocking = S.tasks.filter(x => x.deps.includes(t.id));
  const [q, setQ] = useState('');
  const options = S.tasks.filter(x => x.id !== t.id && !t.deps.includes(x.id) && (x.id + ' ' + x.t).toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  const row = (x, rm) => (
    <div key={x.id} className={'subrow ' + (isDoneT(S, x) ? 'ok' : '')}>
      <Dot c={statusOfTask(S, x).c} />
      <span className="t" onClick={() => open(x.id)}>{x.t}</span>
      <span className="faint" style={{ fontSize: 11.5 }}>{x.id}</span>
      <span className="pill soft" style={{ '--c': statusOfTask(S, x).c }}>{statusOfTask(S, x).n}</span>
      {rm && !guest && <button className="ibtn x" onClick={rm} aria-label="Remover"><I n="x" /></button>}
    </div>
  );
  return (
    <div className="tm-sec">
      <div className="tm-sec-h">
        <h4><I n="link" size={15} />Dependências</h4>
        {!guest && (
          <span className="r">
            <PopBtn className="btn xs ghost" width={320} align="right" render={c => (
              <>
                <div className="ph">Esta tarefa aguarda…</div>
                <div className="pf"><input className="inp" autoFocus placeholder="Buscar tarefa" value={q} onChange={e => setQ(e.target.value)} /></div>
                {options.map(x => <button key={x.id} className="opt" onClick={() => { c(); act(() => api.addDep(t.id, x.id), `${t.id} aguarda ${x.id}`); }}><span className="faint" style={{ width: 34 }}>{x.id}</span>{x.t}</button>)}
              </>
            )}><I n="plus" size={13} />Aguardando</PopBtn>
          </span>
        )}
      </div>
      {!blockedBy.length && !blocking.length && <p className="note" style={{ margin: 0 }}>Sem dependências. Uma tarefa bloqueada só pode ser concluída depois das que ela aguarda.</p>}
      {blockedBy.length > 0 && <><p className="note" style={{ margin: '4px 0' }}><I n="block" size={12} /> Aguardando</p><div className="sublist">{blockedBy.map(x => row(x, () => act(() => api.removeDep(t.id, x.id), 'Dependência removida')))}</div></>}
      {blocking.length > 0 && <><p className="note" style={{ margin: '10px 0 4px' }}>Bloqueando</p><div className="sublist">{blocking.map(x => row(x))}</div></>}
    </div>
  );
}

function Attachments({ t, guest, confirm }) {
  const { act, notify } = useApp();
  const [over, setOver] = useState(false);
  const upload = async files => {
    for (const f of files) {
      if (f.size > 4 * 1024 * 1024) { notify(`${f.name}: maior que 4 MB`, { error: true }); continue; }
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });
      await act(() => api.addAttachment(t.id, { name: f.name, mime: f.type, data }), 'Anexo enviado: ' + f.name, { undoable: false });
    }
  };
  return (
    <div className="tm-sec">
      <div className="tm-sec-h"><h4><I n="clip" size={15} />Anexos</h4>{t.attachments.length > 0 && <span className="cnt">{t.attachments.length}</span>}</div>
      {t.attachments.length > 0 && (
        <div className="att-grid" style={{ marginBottom: 10 }}>
          {t.attachments.map(a => {
            const img = /^image\//.test(a.mime);
            return (
              <div key={a.id} className="att">
                <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer">
                  <div className="pv-img" style={img ? { backgroundImage: `url(/api/attachments/${a.id})` } : {}}>{!img && (a.name.split('.').pop() || 'arq').slice(0, 4)}</div>
                </a>
                <div className="meta"><b title={a.name}>{a.name}</b><span className="faint">{Math.max(1, Math.round(a.size / 1024))} KB · {a.by || '—'}</span></div>
                <a className="ibtn x" style={{ right: 34, top: 4, position: 'absolute', background: 'var(--surface)' }} href={`/api/attachments/${a.id}?dl=1`} aria-label="Baixar"><I n="download" /></a>
                {!guest && <button className="ibtn x" onClick={() => confirm({ title: 'Remover anexo?', body: a.name, danger: 'Remover', run: () => act(() => api.deleteAttachment(a.id), 'Anexo removido', { undoable: false }) })} aria-label="Remover"><I n="trash" /></button>}
              </div>
            );
          })}
        </div>
      )}
      {!guest && (
        <label className={'drop ' + (over ? 'over' : '')} style={{ display: 'block', cursor: 'pointer' }}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); }}>
          <input type="file" multiple hidden onChange={e => { upload([...e.target.files]); e.target.value = ''; }} />
          Solte arquivos aqui ou <span className="lk">clique para enviar</span> · até 4 MB cada
        </label>
      )}
    </div>
  );
}

function renderMentions(text, users) {
  if (!users.length) return text;
  const names = users.map(u => u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const re = new RegExp('(@(?:' + names.join('|') + '))', 'giu');
  return text.split(re).map((p, i) => (i % 2 ? <span key={i} className="mention">{p}</span> : p));
}

function ActivityFeed({ t, only }) {
  const { S, now } = useApp();
  const box = useRef(null);
  const items = useMemo(() => [...t.log].reverse().filter(l => !only || l.txt.startsWith('Comentário:')), [t.log, only]);
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [items.length]);
  return (
    <div className="acts-feed" ref={box}>
      {!items.length && <p className="note" style={{ textAlign: 'center', marginTop: 30 }}>{only ? 'Nenhum comentário ainda. Use @ para mencionar alguém.' : 'Sem atividade.'}</p>}
      {items.map((l, i) => {
        const u = S.users.find(x => x.name === l.author);
        if (l.txt.startsWith('Comentário:')) {
          return (
            <div key={i} className="cmt">
              <Avatar u={u || { name: l.author || '?', color: '#8a8f98' }} />
              <div className="bubble">
                <div className="h"><b>{l.author || 'Alguém'}</b><time title={fDT(l.at)}>{timeAgo(l.at, now)}</time></div>
                <p>{renderMentions(l.txt.slice(12), S.users)}</p>
              </div>
            </div>
          );
        }
        return (
          <div key={i} className="ev">
            <span className="dotl"><i /></span>
            <div><b>{l.author || 'Sistema'}</b> {l.txt.charAt(0).toLowerCase() + l.txt.slice(1)}<time title={fDT(l.at)}>{timeAgo(l.at, now)}</time></div>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ t }) {
  const { S, act } = useApp();
  const [v, setV] = useState('');
  const [mq, setMq] = useState(null);
  const ta = useRef(null);
  const users = S.users.filter(u => u.active && (mq == null || u.name.toLowerCase().startsWith(mq.toLowerCase())));
  const onChange = e => {
    setV(e.target.value);
    const before = e.target.value.slice(0, e.target.selectionStart);
    const m = before.match(/@([\p{L}\p{N}]*)$/u);
    setMq(m ? m[1] : null);
  };
  const pick = u => {
    const el = ta.current, pos = el.selectionStart;
    const before = v.slice(0, pos).replace(/@([\p{L}\p{N}]*)$/u, '@' + u.name + ' ');
    setV(before + v.slice(pos)); setMq(null);
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = before.length; }, 0);
  };
  const send = () => { if (v.trim()) act(() => api.comment(t.id, v), null).then(() => setV('')); };
  return (
    <div className="composer">
      {mq != null && users.length > 0 && (
        <div className="pop mention-pop" style={{ position: 'absolute' }}>
          {users.map(u => <button key={u.id} className="opt" onMouseDown={e => { e.preventDefault(); pick(u); }}><Avatar u={u} size="sm" />{u.name}</button>)}
        </div>
      )}
      <textarea ref={ta} value={v} onChange={onChange} placeholder="Comente… use @ para mencionar"
        onKeyDown={e => {
          if (mq != null && users.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); pick(users[0]); return; }
          if (e.key === 'Escape' && mq != null) { e.stopPropagation(); setMq(null); return; }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
        }} />
      <div className="row-gap">
        <span className="note">Ctrl + Enter envia</span>
        <span className="spacer" />
        <button className="btn sm pri" onClick={send} disabled={!v.trim()}><I n="send" size={14} />Comentar</button>
      </div>
    </div>
  );
}

