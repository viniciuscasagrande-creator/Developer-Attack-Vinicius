import { useState } from 'react';
import { PN, RESP, STATUS, TELAS, WD, fD, parseDay, sla, isLate, dueOf, prio, pctDone } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { Avatar, Bar, ChipP, ChipSla, ChipTela, StatusSelect, ValChip } from '../ui.jsx';

export const EMPTY_F = { q: '', st: '', p: '', tela: '', resp: '' };

export function applyFilters(tasks, f) {
  const q = f.q.trim().toLowerCase();
  return tasks.filter(t =>
    (!q || (t.id + ' ' + t.t + ' ' + t.d + ' ' + t.tela).toLowerCase().includes(q)) &&
    (!f.st || t.status === f.st) && (!f.p || prio(t) === f.p) && (!f.tela || t.tela === f.tela) && (!f.resp || t.resp === f.resp));
}

export function Filters({ f, setF, g, setG, showGroup = true, onExport }) {
  const sel = (key, label, arr) => (
    <select value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })} aria-label={label}>
      <option value="">{label}</option>
      {arr.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
    </select>
  );
  return (
    <div className="filters">
      <input type="search" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Buscar atividade, ID ou descrição" data-search />
      {sel('st', 'Todos os status', STATUS.map(s => [s.k, s.n]))}
      {sel('p', 'Todas as prioridades', Object.entries(PN))}
      {sel('tela', 'Todas as telas', TELAS.map(x => [x, x]))}
      {sel('resp', 'Todos os responsáveis', Object.entries(RESP))}
      {showGroup && (
        <select value={g} onChange={e => setG(e.target.value)} aria-label="Agrupar">
          <option value="etapa">Agrupar por etapa</option><option value="tela">Agrupar por tela</option>
          <option value="status">Agrupar por status</option><option value="p">Agrupar por prioridade</option>
        </select>
      )}
      <button className="btn sm" onClick={() => setF(EMPTY_F)}>Limpar</button>
      {onExport && <button className="btn sm" onClick={onExport}>Exportar CSV</button>}
    </div>
  );
}

export default function Lista({ open, f, setF }) {
  const { S } = useApp();
  const [g, setG] = useState(() => localStorage.getItem('dav-group') || 'etapa');
  const [closed, setClosed] = useState({});
  const list = applyFilters(S.tasks, f);
  const setGroup = v => { setG(v); localStorage.setItem('dav-group', v); };

  let groups;
  if (g === 'etapa') groups = S.etapas.map(e => ({
    k: 'e' + e.id, n: (e.id < 7 ? e.id + '. ' : '') + e.n,
    d: e.e ? 'entrega ' + WD[parseDay(e.e).getDay()] + ' ' + fD(+parseDay(e.e)) + ' · ' + e.v : e.v,
    a: list.filter(t => t.etapa === e.id), extra: <ValChip v={e.val} />,
  }));
  else if (g === 'tela') groups = TELAS.map(x => ({ k: 't' + x, n: x, d: '', a: list.filter(t => t.tela === x) }));
  else if (g === 'status') groups = STATUS.map(s => ({ k: 's' + s.k, n: s.n, d: s.pause ? 'relógio do SLA pausado' : '', a: list.filter(t => t.status === s.k) }));
  else groups = Object.keys(PN).map(p => ({ k: 'p' + p, n: PN[p], d: 'resolução em ' + S.cfg.sla[p].s + ' h úteis', a: list.filter(t => prio(t) === p) }));
  groups = groups.filter(x => x.a.length);

  return (
    <>
      <Filters f={f} setF={setF} g={g} setG={setGroup} onExport={() => exportCsv(S, list)} />
      {groups.length ? groups.map(x => {
        const p = pctDone(x.a);
        return (
          <div className={'group ' + (closed[x.k] ? 'closed' : '')} key={x.k}>
            <button className="ghead" onClick={() => setClosed({ ...closed, [x.k]: !closed[x.k] })} aria-expanded={!closed[x.k]}>
              <span className="chev">▾</span>{x.n} <span className="gd">{x.d}</span>{x.extra}
              <span className="gp">{x.a.length} itens<Bar pct={p} />{p}%</span>
            </button>
            <div className="rows">{x.a.map(t => <Row key={t.id} t={t} open={open} />)}</div>
          </div>
        );
      }) : <div className="empty">Nenhuma atividade com esses filtros.</div>}
    </>
  );
}

function Row({ t, open }) {
  const { S, now, act } = useApp();
  const s = sla(t, S.cfg, now), d = dueOf(t, S.etapas);
  const toggle = e => {
    e.stopPropagation();
    const k = t.status === 'done' ? 'doing' : 'done';
    act(() => api.setStatus(t.id, k), `${t.id}: ${k === 'done' ? 'Concluído' : 'reaberto'}`);
  };
  return (
    <div className={'row ' + (t.status === 'done' ? 'done' : '')} onClick={() => open(t.id)} role="button" tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') open(t.id); }}>
      <button className={'ring ' + (t.status === 'done' ? 'done' : '')} onClick={toggle} aria-label={'Concluir ' + t.id} />
      <span className="id">{t.id}</span>
      <span className="tt">{t.t}</span>
      <span className="c-tela"><ChipTela tela={t.tela} /></span>
      <span className="c-st"><StatusSelect t={t} /> <ChipP p={prio(t)} /></span>
      <span className="c-sla"><ChipSla s={s} /></span>
      <span className={'c-due due ' + (isLate(t, S.etapas, now) ? 'late' : '')}>{d ? fD(+d) : 'sem prazo'}</span>
      <span className="c-av"><Avatar r={t.resp} /></span>
    </div>
  );
}

function exportCsv(S, list) {
  const head = ['ID', 'Atividade', 'Tela', 'Tipo ITIL', 'Prioridade', 'Etapa', 'Status', 'Responsável', 'Prazo', 'SLA', 'Subtarefas', 'Descrição'];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = list.map(t => {
    const d = dueOf(t, S.etapas), s = sla(t, S.cfg);
    return [t.id, t.t, t.tela, t.tipo, prio(t), t.etapa === 7 ? 'Depois' : t.etapa, STATUS.find(x => x.k === t.status).n, RESP[t.resp] || t.resp,
      d ? fD(+d) : '', s.lab, t.sub.length ? `${t.sub.filter(x => x.ok).length}/${t.sub.length}` : '', t.d];
  });
  const csv = '﻿' + [head, ...rows].map(r => r.map(esc).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `atividades-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
