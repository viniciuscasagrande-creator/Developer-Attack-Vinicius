import { useState } from 'react';
import { STATUS, fD, sla, isLate, dueOf, prio } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { Avatar, Bar, ChipP, ChipSla } from '../ui.jsx';
import { Filters, applyFilters } from './Lista.jsx';

export default function Quadro({ open, f, setF }) {
  const { S, now, act } = useApp();
  const [over, setOver] = useState(null);
  const list = applyFilters(S.tasks, f);

  const drop = (e, k) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/plain');
    const t = S.tasks.find(x => x.id === id);
    if (t && t.status !== k) act(() => api.setStatus(id, k), `${id}: ${STATUS.find(s => s.k === k).n}`);
  };

  return (
    <>
      <Filters f={f} setF={setF} showGroup={false} />
      <p className="note" style={{ margin: '0 0 12px' }}>Arraste os cartões entre colunas. "Aguardando validação" e "Bloqueado" pausam o relógio do SLA, como no ITIL (pendente do cliente).</p>
      <div className="board">
        {STATUS.map(s => {
          const a = list.filter(t => t.status === s.k);
          return (
            <div key={s.k} className={'col ' + (over === s.k ? 'over' : '')}
              onDragOver={e => { e.preventDefault(); setOver(s.k); }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
              onDrop={e => drop(e, s.k)}>
              <div className="colh"><i style={{ width: 10, height: 10, borderRadius: 3, background: s.c }} />{s.n} <span className="n">{a.length}</span></div>
              {a.map(t => {
                const sl = sla(t, S.cfg, now), d = dueOf(t, S.etapas);
                return (
                  <div key={t.id} className="card" draggable onDragStart={e => e.dataTransfer.setData('text/plain', t.id)}
                    onClick={() => open(t.id)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') open(t.id); }}>
                    <span className="id muted" style={{ fontSize: 12, fontWeight: 600 }}>{t.id} · {t.tela}</span>
                    <div className="ct">{t.t}</div>
                    <div className="meta">
                      <ChipP p={prio(t)} /><ChipSla s={sl} />
                      <span className={'due ' + (isLate(t, S.etapas, now) ? 'late' : '')}>{d ? fD(+d) : ''}</span>
                      <span style={{ marginLeft: 'auto' }}><Avatar r={t.resp} /></span>
                    </div>
                    {t.sub.length > 0 && <Bar pct={t.sub.filter(x => x.ok).length / t.sub.length * 100} style={{ marginTop: 8, height: 6 }} />}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
