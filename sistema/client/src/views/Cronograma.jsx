import { WD, fD, parseDay, pctDone, msgNaila, OUT_OF_SCOPE } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { Bar, ValChip, ValSelect } from '../ui.jsx';

export default function Cronograma({ showMsg }) {
  const { S, now, act } = useApp();
  const E = S.etapas.filter(e => e.id < OUT_OF_SCOPE && e.s && e.e);
  const s0 = Math.min(...E.map(e => +parseDay(e.s))), s1 = Math.max(...E.map(e => +parseDay(e.e)));
  const days = [];
  for (let d = new Date(s0); +d <= s1 && days.length < 60; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() > 0 && d.getDay() < 6) days.push(+d);
  }
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const idx = ts => { const i = days.findIndex(d => d >= ts); return i < 0 ? days.length - 1 : i; };
  const cols = `minmax(190px,1.4fr) repeat(${days.length},minmax(60px,1fr))`;
  const inR = +today >= days[0] && +today <= days[days.length - 1];

  const setVal = async (e, v) => {
    await act(() => api.updateEtapa(e.id, { val: v }), `Etapa ${e.id}: validação atualizada`);
    if (v === 'validacao') showMsg(msgNaila({ ...S, etapas: S.etapas.map(x => (x.id === e.id ? { ...x, val: v } : x)) }));
  };

  return (
    <>
      {days.length > 0 && (
        <div className="panel gantt">
          <div className="gt" style={{ gridTemplateColumns: cols }}>
            <div className="ghd" style={{ textAlign: 'left', paddingLeft: 8 }}>Etapa</div>
            {days.map(d => <div key={d} className={'ghd ' + (d === +today ? 'today' : '')}>{WD[new Date(d).getDay()]} {fD(d)}</div>)}
            {E.map(e => {
              const a = S.tasks.filter(t => t.etapa === e.id), p = pctDone(a);
              const i0 = idx(+parseDay(e.s)), i1 = idx(+parseDay(e.e));
              return [
                <div key={'c' + e.id} className="gcell"><b>{e.id}.</b> {e.n}</div>,
                <div key={'b' + e.id} className={'gbar ' + (e.val === 'aprovada' ? 'ok' : '')} style={{ gridColumn: `${i0 + 2}/${i1 + 3}` }} title={`${p}% · ${a.length} itens`}>
                  <i style={{ width: p + '%' }} /><span>{p}% · {a.length} itens</span>
                </div>,
                ...days.map((_, k) => (k < i0 || k > i1 ? <div key={e.id + '-' + k} style={{ gridColumn: k + 2, borderBottom: '1px solid var(--line)' }} /> : null)),
              ];
            })}
          </div>
        </div>
      )}
      <p className="note">
        {inR ? 'Hoje marcado em vermelho no cabeçalho.' : +today < days[0] ? 'O cronograma começa em ' + fD(days[0]) + '.' : 'Período do cronograma encerrado.'}
        {' '}Apenas dias úteis. Cada etapa termina com a validação da Naila antes da próxima.
      </p>
      <h2>Etapas e validação</h2>
      {S.etapas.map(e => {
        const a = S.tasks.filter(t => t.etapa === e.id), p = pctDone(a);
        return (
          <div className="et" key={e.id}>
            <div>
              <b>{e.id < OUT_OF_SCOPE ? e.id + '. ' : ''}{e.n}</b> <ValChip v={e.val} />
              <div className="muted" style={{ fontSize: 13, margin: '4px 0 8px' }}>{a.map(t => t.id).join(', ')} · validação: {e.v}</div>
              <Bar pct={p} style={{ maxWidth: 420 }} />
              <span className="note">{a.filter(t => t.status === 'done').length} de {a.length} concluídas</span>
            </div>
            <div className="acts">
              {e.id < OUT_OF_SCOPE && (
                <>
                  <label className="note">Início <input type="date" value={e.s} onChange={ev => act(() => api.updateEtapa(e.id, { s: ev.target.value }), `Etapa ${e.id}: início alterado`)} /></label>
                  <label className="note">Entrega <input type="date" value={e.e} onChange={ev => act(() => api.updateEtapa(e.id, { e: ev.target.value }), `Etapa ${e.id}: entrega alterada`)} /></label>
                </>
              )}
              <ValSelect id={e.id} value={e.val} onChange={v => setVal(e, v)} />
              <button className="btn sm" onClick={() => act(() => api.startEtapa(e.id), `Etapa ${e.id} iniciada`)}>Iniciar etapa</button>
            </div>
          </div>
        );
      })}
    </>
  );
}
