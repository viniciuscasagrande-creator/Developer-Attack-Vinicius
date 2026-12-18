// Página de uma lista: abas de visão (Lista, Quadro, Calendário, Tabela…), barra de filtros e visões salvas.
import { useEffect, useRef, useState } from 'react';
import { prio, sla, msgValidacao } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatar, Dot, Tag, PopBtn, MoreMenu } from '../ui.jsx';
import {
  tasksOfList, statusesOf, PRIOS, tagsOfSpace, etapasOf, isDoneT, dueT, userById, tagById, statusOfTask, fieldsOf, go,
} from '../model.js';
import ListView from './ListView.jsx';
import Board from './Board.jsx';
import CalendarView from './Calendar.jsx';
import TableView from './Table.jsx';
import Overview from './Overview.jsx';
import Stages from './Stages.jsx';
import Sla from './Sla.jsx';
import { Aceite } from './Aceite.jsx';

export const EMPTY_F = { q: '', st: [], who: [], p: [], tag: [], me: false, done: true, group: 'status', sub: false };

export function applyFilters(S, tasks, f, meId) {
  const q = (f.q || '').trim().toLowerCase();
  return tasks.filter(t =>
    (!q || (t.id + ' ' + t.t + ' ' + t.d).toLowerCase().includes(q)) &&
    (!f.st?.length || f.st.includes(t.status)) &&
    (!f.who?.length || t.assignees.some(a => f.who.includes(a)) || (f.who.includes(0) && !t.assignees.length)) &&
    (!f.p?.length || f.p.includes(prio(t))) &&
    (!f.tag?.length || t.tags.some(g => f.tag.includes(g))) &&
    (!f.me || t.assignees.includes(meId)) &&
    (f.done !== false || !isDoneT(S, t)));
}

const BASE_TABS = {
  visao: ['Visão geral', 'chart'], lista: ['Lista', 'list'], quadro: ['Quadro', 'board'], calendario: ['Calendário', 'cal'], tabela: ['Tabela', 'table'],
  cronograma: ['Cronograma', 'gantt'], sla: ['SLA', 'shield'], aceite: ['Aceite', 'checkc'],
};

export default function ListPage({ l, view, open, top, crumbs, newTask, setModal, showMsg, listMenu, guest }) {
  const { S, act, notify } = useApp();
  const key = 'dav-f-' + l.id;
  const readF = () => { try { return { ...EMPTY_F, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return EMPTY_F; } };
  const [f, setF] = useState(readF);

  const saved = S.views.filter(v => v.list_id === l.id);
  const sv = view.startsWith('v') && /^v\d+$/.test(view) ? saved.find(v => v.id === +view.slice(1)) : null;
  // Visão salva usa a configuração dela sem tocar nos filtros da pessoa; ao sair, os filtros dela voltam.
  const skipSave = useRef(false);
  useEffect(() => { skipSave.current = true; setF(sv ? { ...EMPTY_F, ...sv.config } : readF()); }, [sv?.id, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (skipSave.current) { skipSave.current = false; return; } // ainda é o filtro da visão anterior
    if (!sv) localStorage.setItem(key, JSON.stringify(f));
  }, [f, key, sv]);
  const kind = sv ? sv.kind : view;

  const tabs = ['lista', 'quadro', 'calendario', 'tabela', 'visao'];
  if (l.settings.stages) tabs.push('cronograma');
  if (l.settings.sla) tabs.push('sla');
  if (S.ac.some(a => a.list_id === l.id) || S.pd.some(p => p.list_id === l.id)) tabs.push('aceite');
  if (l.kind === 'radar') tabs.sort((a, b) => (a === 'visao' ? -1 : b === 'visao' ? 1 : 0));

  const all = tasksOfList(S, l.id, { subtasks: true });
  const top_ = tasksOfList(S, l.id);
  const base = f.sub ? all : top_;
  const list = applyFilters(S, base, f, S.me?.id);
  const filtering = ['lista', 'quadro', 'calendario', 'tabela'].includes(kind);

  const saveView = () => setModal({
    kind: 'prompt', title: 'Salvar visão', label: 'Nome da visão (ex.: Minhas urgentes)', ok: 'Salvar',
    run: name => act(() => api.createView({ list_id: l.id, name, kind, config: f }), 'Visão salva', { undoable: false }).then(r => r?.id && go(`l/${l.id}/v${r.id}`)),
  });

  const actions = (
    <>
      {l.kind === 'radar' && !guest && <button className="btn sm" onClick={() => showMsg(to => msgValidacao({ etapas: etapasOf(S, l.id), tasks: top_, ac: S.ac.filter(a => a.list_id === l.id) }, to))} title="Texto pronto da etapa em validação; você escolhe para quem enviar"><I n="msg" size={14} />Mensagem de validação</button>}
      {!guest && <MoreMenu items={listMenu(l)} className="ibtn" icon="gear" title="Configurar lista" />}
    </>
  );
  const tabsEl = (
    <nav className="vtabs" aria-label="Visões">
      {tabs.map(v => (
        <a key={v} href={`#/l/${l.id}/${v}`} className={'vtab ' + (!sv && view === v ? 'on' : '')}>
          <I n={BASE_TABS[v][1]} />{BASE_TABS[v][0]}
          {v === 'lista' && <span className="cnt">{top_.length}</span>}
        </a>
      ))}
      {saved.map(v => (
        <a key={'v' + v.id} href={`#/l/${l.id}/v${v.id}`} className={'vtab ' + (sv?.id === v.id ? 'on' : '')} title={'Visão salva: ' + BASE_TABS[v.kind]?.[0]}>
          <I n={BASE_TABS[v.kind]?.[1] || 'list'} />{v.name}
          {sv?.id === v.id && !guest && <button className="ibtn" style={{ width: 20, height: 20 }} onClick={e => { e.preventDefault(); act(() => api.deleteView(v.id), 'Visão removida', { undoable: false }).then(r => r !== undefined && go(`l/${l.id}/${v.kind}`)); }} aria-label="Remover visão"><I n="x" size={12} /></button>}
        </a>
      ))}
    </nav>
  );

  const exportCsv = () => {
    const fields = fieldsOf(S, l.id);
    const head = ['ID', 'Tarefa', 'Status', 'Prioridade', 'Responsáveis', 'Tags', 'Início', 'Prazo', ...(l.settings.sla ? ['Tipo ITIL', 'SLA'] : []), ...fields.map(x => x.name), 'Descrição'];
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = list.map(t => {
      const d = dueT(S, t);
      return [t.id, t.t, statusOfTask(S, t).n, PRIOS.find(p => p.k === prio(t)).n, t.assignees.map(a => userById(S, a)?.name).join(', '), t.tags.map(g => tagById(S, g)?.name).join(', '),
        t.start, d ? d.toISOString().slice(0, 10) : '', ...(l.settings.sla ? [t.tipo, sla(t, S.cfg).lab] : []), ...fields.map(x => t.fields[x.id] ?? ''), t.d];
    });
    const csv = '﻿' + [head, ...rows].map(r => r.map(esc).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${l.name}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
    notify(`${list.length} tarefas exportadas`);
  };

  return (
    <>
      {top(crumbs, actions, tabsEl)}
      {filtering && <Toolbar l={l} f={f} setF={setF} kind={kind} count={list.length} total={base.length} onSave={!guest && saveView} onExport={exportCsv} />}
      {kind === 'lista' && <ListView l={l} tasks={list} f={f} open={open} guest={guest} />}
      {kind === 'quadro' && <Board l={l} tasks={list} open={open} guest={guest} />}
      {kind === 'calendario' && <CalendarView l={l} tasks={list} open={open} guest={guest} />}
      {kind === 'tabela' && <TableView l={l} tasks={list} open={open} guest={guest} />}
      {kind === 'visao' && <Overview l={l} open={open} showMsg={showMsg} newTask={newTask} />}
      {kind === 'cronograma' && <Stages l={l} showMsg={showMsg} guest={guest} />}
      {kind === 'sla' && <Sla l={l} open={open} guest={guest} />}
      {kind === 'aceite' && <Aceite l={l} open={open} guest={guest} />}
      {!BASE_TABS[kind] && <div className="pad"><a href={`#/l/${l.id}/lista`}>Abrir a lista</a></div>}
    </>
  );
}

function Toolbar({ l, f, setF, kind, count, total, onSave, onExport }) {
  const { S } = useApp();
  const statuses = statusesOf(l);
  const tags = tagsOfSpace(S, l.space_id);
  const nF = f.st.length + f.who.length + f.p.length + f.tag.length;
  const tog = (k, v) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] });
  const groups = [['status', 'Status'], ['who', 'Responsável'], ['p', 'Prioridade'], ['tag', 'Tag'], ...(l.settings.stages ? [['etapa', 'Etapa']] : []), ['none', 'Sem agrupar']];
  return (
    <div className="toolbar">
      <label className="search"><I n="search" /><input data-search value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Buscar nesta lista…" aria-label="Buscar" /></label>
      <PopBtn className={'chipbtn ' + (nF ? 'on' : '')} width={280} render={() => (
        <>
          <div className="ph">Status</div>
          {statuses.map(s => <button key={s.k} className={'opt ' + (f.st.includes(s.k) ? 'sel' : '')} onClick={() => tog('st', s.k)}><Dot c={s.c} />{s.n}{f.st.includes(s.k) && <span className="ck"><I n="check" /></span>}</button>)}
          <hr /><div className="ph">Responsável</div>
          {S.users.filter(u => u.active).map(u => <button key={u.id} className={'opt ' + (f.who.includes(u.id) ? 'sel' : '')} onClick={() => tog('who', u.id)}><Avatar u={u} size="sm" />{u.name}{f.who.includes(u.id) && <span className="ck"><I n="check" /></span>}</button>)}
          <button className={'opt ' + (f.who.includes(0) ? 'sel' : '')} onClick={() => tog('who', 0)}><Avatar u={null} size="sm" />Sem responsável</button>
          <hr /><div className="ph">Prioridade</div>
          {PRIOS.map(p => <button key={p.k} className={'opt ' + (f.p.includes(p.k) ? 'sel' : '')} onClick={() => tog('p', p.k)}><span className="flag" style={{ '--c': p.c }}><I n="flag" /></span>{p.n}{f.p.includes(p.k) && <span className="ck"><I n="check" /></span>}</button>)}
          {tags.length > 0 && <><hr /><div className="ph">Tags</div>{tags.map(g => <button key={g.id} className={'opt ' + (f.tag.includes(g.id) ? 'sel' : '')} onClick={() => tog('tag', g.id)}><Tag g={g} />{f.tag.includes(g.id) && <span className="ck"><I n="check" /></span>}</button>)}</>}
          {nF > 0 && <><hr /><button className="opt" onClick={() => setF({ ...f, st: [], who: [], p: [], tag: [] })}><I n="x" />Limpar filtros</button></>}
        </>
      )}><I n="target" />Filtros{nF > 0 && ` · ${nF}`}</PopBtn>
      <button className={'chipbtn ' + (f.me ? 'on' : '')} onClick={() => setF({ ...f, me: !f.me })}><I n="user" />Minhas</button>
      {kind === 'lista' && (
        <PopBtn className="chipbtn" width={200} render={c => groups.map(([k, n]) => <button key={k} className={'opt ' + (f.group === k ? 'sel' : '')} onClick={() => { c(); setF({ ...f, group: k }); }}>{n}{f.group === k && <span className="ck"><I n="check" /></span>}</button>)}>
          <I n="layers" />Agrupar: {groups.find(g => g[0] === f.group)?.[1] || 'Status'}
        </PopBtn>
      )}
      <button className={'chipbtn ' + (f.sub ? 'on' : '')} onClick={() => setF({ ...f, sub: !f.sub })} title="Mostrar subtarefas como itens"><I n="sub" />Subtarefas</button>
      <button className={'chipbtn ' + (f.done === false ? 'on' : '')} onClick={() => setF({ ...f, done: f.done === false })}><I n="checkc" />{f.done === false ? 'Sem concluídas' : 'Concluídas'}</button>
      <span className="spacer" />
      <span className="note">{count === total ? `${total} tarefas` : `${count} de ${total}`}</span>
      {onSave && <button className="btn sm ghost" onClick={onSave}><I n="star" size={14} />Salvar visão</button>}
      <button className="btn sm ghost icon" onClick={onExport} title="Exportar CSV" aria-label="Exportar CSV"><I n="download" size={15} /></button>
    </div>
  );
}

