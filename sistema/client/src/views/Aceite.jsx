import { useEffect, useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { Bar } from '../ui.jsx';

export function Aceite({ open }) {
  const { S, act } = useApp();
  const T = id => S.tasks.find(t => t.id === id);
  const ok = S.ac.filter(a => a.ok).length;
  return (
    <div className="panel">
      <div className="prow" style={{ border: 0 }}>
        <span className="lab"><b>{ok} de {S.ac.length} itens aprovados</b></span>
        <Bar pct={ok / S.ac.length * 100} />
        <span className="v">{Math.round(ok / S.ac.length * 100)}%</span>
      </div>
      {S.ac.map(a => {
        const ready = a.links.every(id => T(id)?.status === 'done');
        return (
          <div key={a.id} className={'ck ' + (a.ok ? 'ok' : '')}>
            <input type="checkbox" id={'ac' + a.id} checked={a.ok}
              onChange={e => act(() => api.updateAc(a.id, e.target.checked), `Aceite ${a.id} ${e.target.checked ? 'aprovado' : 'reaberto'}`)} />
            <label htmlFor={'ac' + a.id}>
              {a.t}
              {a.ok && a.at && <> <span className="note">aprovado em {fDT(a.at)}</span></>}
              {!a.ok && ready && <> <span className="chip st-review">pronto para a Naila testar</span></>}
            </label>
            <div className="links">
              {a.links.map(id => <button key={id} className="lk" onClick={() => open(id)}>{id} {T(id)?.status === 'done' ? '✓' : ''}</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Pendencias({ open }) {
  const { S } = useApp();
  return S.pd.map(p => <Pendencia key={p.id} p={p} open={open} />);
}

function Pendencia({ p, open }) {
  const { act } = useApp();
  const [dec, setDec] = useState(p.dec);
  useEffect(() => setDec(p.dec), [p.dec]);
  return (
    <div className="panel" style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'start', flexWrap: 'wrap' }}>
        <h3 style={{ flex: '1 1 300px' }}>{p.id}. {p.q}</h3>
        <label className="note" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={p.done} style={{ width: 20, height: 20, accentColor: 'var(--grn)' }}
            onChange={e => act(() => api.updatePd(p.id, { done: e.target.checked }), `Ponto ${p.id} ${e.target.checked ? 'resolvido' : 'reaberto'}`)} /> Resolvido
        </label>
      </div>
      <p className="muted" style={{ margin: '0 0 8px' }}>
        {p.c} · ligado a {p.links.map(id => <button key={id} className="lk" onClick={() => open(id)}>{id}</button>)}
      </p>
      <label className="fld">Decisão registrada
        <textarea value={dec} onChange={e => setDec(e.target.value)}
          onBlur={() => dec !== p.dec && act(() => api.updatePd(p.id, { dec }), `Ponto ${p.id}: decisão registrada`)}
          placeholder="Ex.: vale a maior rede entre Instagram e YouTube; Infantil usa YouTube" />
      </label>
    </div>
  );
}
