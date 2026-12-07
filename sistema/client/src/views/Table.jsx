// Visão Tabela: planilha com ordenação e edição direta nas células.
import { useState } from 'react';
import { prio, sla } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { AssigneeBtn, TagsBtn, StatusBtn, PrioBtn, SlaChip, DueBtn } from '../ui.jsx';
import { fieldsOf, statusesOf, timeSpent, fmtDur, dueT, statusOfTask } from '../model.js';

export default function TableView({ l, tasks, open, guest }) {
  const { S, act, now } = useApp();
  const [sort, setSort] = useState({ k: 'id', dir: 1 });
  const fields = fieldsOf(S, l.id);
  const sts = statusesOf(l);
  const val = {
    id: t => +t.id.replace(/\D/g, '') || 0, t: t => t.t.toLowerCase(), status: t => sts.findIndex(s => s.k === t.status), p: t => prio(t),
    due: t => +(dueT(S, t) || 9e15), start: t => t.start || '~', time: t => timeSpent(t, now), sla: t => sla(t, S.cfg, now).pct,
  };
  for (const f of fields) val['f' + f.id] = t => (f.type === 'number' || f.type === 'money' ? +(t.fields[f.id] ?? -Infinity) : String(t.fields[f.id] ?? '~'));
  const rows = [...tasks].sort((a, b) => { const x = val[sort.k](a), y = val[sort.k](b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
  const th = (k, label, cls = '') => (
    <th className={cls} onClick={() => setSort(s => ({ k, dir: s.k === k ? -s.dir : 1 }))}>
      {label}{sort.k === k && <I n="down" size={11} style={{ marginLeft: 4, transform: sort.dir < 0 ? 'rotate(180deg)' : '' }} />}
    </th>
  );
  const upd = (t, body) => act(() => api.updateTask(t.id, body), null);
  const sum = f => rows.reduce((s, t) => s + (+t.fields[f.id] || 0), 0);
  return (
    <div className="content">
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th className="rn">#</th>{th('id', 'ID')}{th('t', 'Tarefa')}{th('status', 'Status')}<th>Responsáveis</th>{th('p', 'Prioridade')}
              {th('start', 'Início')}{th('due', 'Prazo')}<th>Tags</th>{th('time', 'Tempo', 'num')}
              {fields.map(f => th('f' + f.id, f.name, f.type === 'number' || f.type === 'money' ? 'num' : ''))}
              {l.settings.sla && th('sla', 'SLA')}
            </tr>
          </thead>
          <tbody>
            {rows.map((t, i) => (
              <tr key={t.id}>
                <td className="rn">{i + 1}</td>
                <td><button className="lk" onClick={() => open(t.id)}>{t.id}</button></td>
                <td style={{ minWidth: 280 }}><input key={t.t} defaultValue={t.t} disabled={guest} onBlur={e => e.target.value.trim() && e.target.value !== t.t && upd(t, { t: e.target.value })} onKeyDown={e => e.key === 'Enter' && e.target.blur()} aria-label="Título" /></td>
                <td><StatusBtn t={t} /></td>
                <td><AssigneeBtn t={t} /></td>
                <td><PrioBtn t={t} /></td>
                <td><input type="date" value={t.start} disabled={guest} onChange={e => upd(t, { start: e.target.value })} aria-label="Início" style={t.start ? {} : { color: 'var(--faint)' }} /></td>
                <td><DueBtn t={t} /></td>
                <td><TagsBtn t={t} /></td>
                <td className="num">{t.time.length ? fmtDur(timeSpent(t, now)) : <span className="faint">—</span>}</td>
                {fields.map(f => <td key={f.id} className={f.type === 'number' || f.type === 'money' ? 'num' : ''}><Cell t={t} f={f} disabled={guest} /></td>)}
                {l.settings.sla && <td><SlaChip s={sla(t, S.cfg, now)} /></td>}
              </tr>
            ))}
          </tbody>
          {fields.some(f => f.type === 'number' || f.type === 'money') && (
            <tfoot>
              <tr>
                <td colSpan={10} style={{ textAlign: 'right', fontWeight: 700, color: 'var(--muted)' }}>Soma</td>
                {fields.map(f => <td key={f.id} className="num" style={{ fontWeight: 700 }}>{f.type === 'number' || f.type === 'money' ? sum(f).toLocaleString('pt-BR') : ''}</td>)}
                {l.settings.sla && <td />}
              </tr>
            </tfoot>
          )}
        </table>
        {!rows.length && <p className="muted" style={{ padding: 20 }}>Nenhuma tarefa com esses filtros.</p>}
        <p className="note">Clique no cabeçalho para ordenar. Status, responsáveis e tags abrem um seletor. {rows.length} linhas · status mais usado: {mostUsed(rows, t => statusOfTask(S, t).n)}</p>
      </div>
    </div>
  );
}

function mostUsed(rows, fn) {
  const m = {}; for (const r of rows) { const k = fn(r); m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
}

function Cell({ t, f, disabled }) {
  const { act } = useApp();
  const v = t.fields[f.id] ?? '';
  const set = x => act(() => api.setField(t.id, f.id, x), null);
  if (f.type === 'select') {
    return <select value={v} disabled={disabled} onChange={e => set(e.target.value)}><option value="">—</option>{f.options.map(o => <option key={o.k} value={o.k}>{o.n}</option>)}</select>;
  }
  if (f.type === 'checkbox') return <input type="checkbox" checked={v === '1'} disabled={disabled} onChange={e => set(e.target.checked ? 'true' : '')} style={{ width: 16, height: 16, accentColor: 'var(--accent)' }} />;
  const type = { number: 'number', money: 'number', date: 'date', url: 'url' }[f.type] || 'text';
  return <input key={v} type={type} defaultValue={v} disabled={disabled} step={f.type === 'money' ? '0.01' : undefined} style={{ textAlign: type === 'number' ? 'right' : 'left' }}
    onBlur={e => e.target.value !== v && set(e.target.value)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} />;
}
