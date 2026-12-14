// Cronograma por etapas (Gantt de dias úteis) e validação de cada etapa.
import { WD, fD, parseDay, msgValidacao, OUT_OF_SCOPE } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Meter, ValChip, ValSelect, Avatars } from '../ui.jsx';
import { tasksOfList, etapasOf, isDoneT, pct } from '../model.js';

export default function Stages({ l, showMsg, guest }) {
  const { S, now, act } = useApp();
  const etapas = etapasOf(S, l.id);
  const tasks = tasksOfList(S, l.id);
  const E = etapas.filter(e => e.id < OUT_OF_SCOPE && e.s && e.e);
  const days = [];
  if (E.length) {
    const s0 = Math.min(...E.map(e => +parseDay(e.s))), s1 = Math.max(...E.map(e => +parseDay(e.e)));
    for (let d = new Date(s0); +d <= s1 && days.length < 60; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) if (d.getDay() > 0 && d.getDay() < 6) days.push(+d);
  }
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const idx = ts => { const i = days.findIndex(d => d >= ts); return i < 0 ? days.length - 1 : i; };
  const cols = `minmax(220px,1.4fr) repeat(${days.length},minmax(58px,1fr))`;
  const setVal = async (e, v) => {
    await act(() => api.updateStage(l.id, e.id, { val: v }), `Etapa ${e.id}: validação atualizada`);
    if (v === 'validacao') showMsg(to => msgValidacao({ etapas: etapas.map(x => (x.id === e.id ? { ...x, val: v } : x)), tasks, ac: S.ac.filter(a => a.list_id === l.id) }, to));
  };
  return (
    <div className="content">
      <div className="pad page-w">
        {days.length > 0 ? (
          <div className="card gantt" style={{ padding: '8px 12px 4px' }}>
            <div className="gt" style={{ gridTemplateColumns: cols }}>
              <div className="ghd" style={{ textAlign: 'left', paddingLeft: 8 }}>Etapa</div>
              {days.map(d => <div key={d} className={'ghd ' + (d === +today ? 'today' : '')}>{WD[new Date(d).getDay()]} {fD(d)}</div>)}
              {E.map(e => {
                const a = tasks.filter(t => t.etapa === e.id), p = pct(a.filter(t => isDoneT(S, t)).length, a.length);
                const i0 = idx(+parseDay(e.s)), i1 = idx(+parseDay(e.e));
                return [
                  <div key={'c' + e.id} className="gcell"><b>{e.id}.</b> {e.n}</div>,
                  <div key={'b' + e.id} className={'gbar ' + (e.val === 'aprovada' ? 'ok' : '')} style={{ gridColumn: `${i0 + 2}/${i1 + 3}` }} title={`${p}% · ${a.length} tarefas`}>
                    <i style={{ width: p + '%' }} /><span>{p}% · {a.length}</span>
                  </div>,
                  ...days.map((_, k) => (k < i0 || k > i1 ? <div key={e.id + '-' + k} className="gfill" style={{ gridColumn: k + 2 }} /> : null)),
                ];
              })}
            </div>
          </div>
        ) : <p className="note">Defina início e entrega das etapas para ver o cronograma.</p>}
        <p className="note">Apenas dias úteis. Cada etapa termina com a validação antes da próxima.</p>
        <h3 style={{ margin: '22px 0 10px' }}>Etapas e validação</h3>
        {etapas.map(e => {
          const a = tasks.filter(t => t.etapa === e.id), d = a.filter(t => isDoneT(S, t)).length;
          const people = [...new Set(a.flatMap(t => t.assignees))];
          return (
            <div className="stage" key={e.id}>
              <div style={{ display: 'flex', gap: 12, minWidth: 0 }}>
                <span className="num">{e.id < OUT_OF_SCOPE ? e.id : '…'}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><b>{e.n}</b><ValChip v={e.val} /><Avatars ids={people} size="sm" /></div>
                  <div className="note" style={{ margin: '3px 0 8px' }}>{a.map(t => t.id).join(', ') || 'sem tarefas'}{e.v ? ' · validação: ' + e.v : ''}</div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', maxWidth: 460 }}><Meter v={pct(d, a.length)} c={e.val === 'aprovada' ? 'var(--grn)' : 'var(--accent)'} style={{ flex: 1 }} /><span className="note">{d}/{a.length}</span></div>
                </div>
              </div>
              {!guest && (
                <div className="acts">
                  {e.id < OUT_OF_SCOPE && (
                    <>
                      <label className="note">Início <input type="date" value={e.s} onChange={ev => act(() => api.updateStage(l.id, e.id, { s: ev.target.value }), `Etapa ${e.id}: início alterado`)} /></label>
                      <label className="note">Entrega <input type="date" value={e.e} onChange={ev => act(() => api.updateStage(l.id, e.id, { e: ev.target.value }), `Etapa ${e.id}: entrega alterada`)} /></label>
                    </>
                  )}
                  <ValSelect value={e.val} onChange={v => setVal(e, v)} />
                  {e.val !== 'aprovada' && a.some(t => t.status === 'backlog') && (
                    <button className="btn sm" onClick={() => act(() => api.startStage(l.id, e.id), `Etapa ${e.id} iniciada`)} title={`Move ${a.filter(t => t.status === 'backlog').length} tarefa(s) do backlog desta etapa para A fazer`}><I n="play" size={12} />Iniciar</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
