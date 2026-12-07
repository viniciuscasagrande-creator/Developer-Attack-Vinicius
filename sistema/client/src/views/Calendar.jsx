// Visão Calendário: tarefas no dia do prazo; arrastar para outro dia muda o prazo.
import { useState } from 'react';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatars } from '../ui.jsx';
import { dueT, statusOfTask, isDoneT, isoDay } from '../model.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const WDS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export default function CalendarView({ tasks, open, guest }) {
  const { S, act, now } = useApp();
  const [month, setMonth] = useState(() => {
    const ds = tasks.map(t => dueT(S, t)).filter(Boolean).map(Number);
    const ref = ds.length && !ds.some(d => Math.abs(d - now) < 20 * 864e5) ? new Date(Math.min(...ds)) : new Date(now);
    return new Date(ref.getFullYear(), ref.getMonth(), 1);
  });
  const [over, setOver] = useState(null);
  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const byDay = {};
  const noDate = [];
  for (const t of tasks) { const d = dueT(S, t); if (d) (byDay[isoDay(d)] ||= []).push(t); else noDate.push(t); }
  const today = isoDay(new Date(now));
  const shift = n => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const drop = (e, d) => {
    e.preventDefault(); setOver(null);
    const id = e.dataTransfer.getData('text/plain');
    if (id) act(() => api.updateTask(id, { due: d }), `${id}: prazo ${d.split('-').reverse().slice(0, 2).join('/')}`);
  };
  const ev = t => (
    <button key={t.id} className={'cal-ev ' + (isDoneT(S, t) ? 'done' : '')} style={{ '--c': statusOfTask(S, t).c }} draggable={!guest}
      onDragStart={e => e.dataTransfer.setData('text/plain', t.id)} onClick={() => open(t.id)} title={`${t.id} · ${t.t}`}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.t}</span>
    </button>
  );
  return (
    <div className="content">
      <div className="cal">
        <div className="cal-h">
          <h2>{cap(month.toLocaleDateString('pt-BR', { month: 'long' }))} de {month.getFullYear()}</h2>
          <button className="btn sm icon" onClick={() => shift(-1)} aria-label="Mês anterior"><I n="chev" style={{ transform: 'rotate(180deg)' }} /></button>
          <button className="btn sm" onClick={() => setMonth(new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1))}>Hoje</button>
          <button className="btn sm icon" onClick={() => shift(1)} aria-label="Próximo mês"><I n="chev" /></button>
          <span className="spacer" />
          <span className="note">Arraste uma tarefa para outro dia para mudar o prazo.</span>
        </div>
        <div className="cal-g">
          {WDS.map(w => <div key={w} className="wd">{w}</div>)}
          {days.map(d => {
            const k = isoDay(d), a = byDay[k] || [];
            const cls = ['cal-d', d.getMonth() !== month.getMonth() && 'out', (d.getDay() === 0 || d.getDay() === 6) && 'we', k === today && 'today', over === k && 'over'].filter(Boolean).join(' ');
            return (
              <div key={k} className={cls} onDragOver={e => { if (!guest) { e.preventDefault(); setOver(k); } }} onDragLeave={() => setOver(null)} onDrop={e => drop(e, k)}>
                <span className="num">{d.getDate()}</span>
                {a.slice(0, 4).map(ev)}
                {a.length > 4 && <span className="cal-more">+{a.length - 4} mais</span>}
              </div>
            );
          })}
        </div>
        {noDate.length > 0 && (
          <div className="card cal-side">
            <div className="card-h"><h3>Sem prazo</h3><span className="note">{noDate.length} tarefas · arraste para um dia</span></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{noDate.map(t => <span key={t.id} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', maxWidth: 280 }}>{ev(t)}<Avatars ids={t.assignees} size="sm" max={1} /></span>)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
