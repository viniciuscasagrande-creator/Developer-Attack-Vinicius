// Checklist de aceite e pontos em aberto da lista (validação da Naila).
import { useEffect, useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import { Box, Meter } from '../ui.jsx';
import { taskById, isDoneT, pct } from '../model.js';

export function Aceite({ l, open, guest }) {
  const { S, act } = useApp();
  const ac = S.ac.filter(a => a.list_id === l.id);
  const pd = S.pd.filter(p => p.list_id === l.id);
  const ok = ac.filter(a => a.ok).length;
  const T = id => taskById(S, id);
  return (
    <div className="content">
      <div className="pad page-w dash">
        {ac.length > 0 && (
          <div className="card">
            <div className="card-h"><h3>Checklist de aceite</h3><span className="r note">{ok} de {ac.length} aprovados</span></div>
            <Meter v={pct(ok, ac.length)} style={{ marginBottom: 8, height: 8 }} />
            {ac.map(a => {
              const ready = a.links.every(id => T(id) && isDoneT(S, T(id)));
              return (
                <div key={a.id} className={'ck ' + (a.ok ? 'ok' : '')}>
                  <Box on={a.ok} onClick={() => !guest && act(() => api.updateAc(a.id, !a.ok), `Aceite ${a.id} ${!a.ok ? 'aprovado' : 'reaberto'}`)} label={'Aprovar item ' + a.id} />
                  <div className="txt">
                    <span>{a.t}</span>
                    {a.ok && a.at && <div className="note">aprovado em {fDT(a.at)}</div>}
                    {!a.ok && ready && <div><span className="chip warn" style={{ marginTop: 4 }}>pronto para a Naila testar</span></div>}
                  </div>
                  <div className="links">
                    {a.links.map(id => <button key={id} className={'chip ' + (T(id) && isDoneT(S, T(id)) ? 'ok' : '')} onClick={() => open(id)}>{id}{T(id) && isDoneT(S, T(id)) ? ' ✓' : ''}</button>)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {pd.length > 0 && (
          <>
            <h3 style={{ margin: '8px 0 0' }}>Pontos em aberto</h3>
            {pd.map(p => <Pendencia key={p.id} p={p} open={open} guest={guest} />)}
          </>
        )}
      </div>
    </div>
  );
}

function Pendencia({ p, open, guest }) {
  const { act } = useApp();
  const [dec, setDec] = useState(p.dec);
  useEffect(() => setDec(p.dec), [p.dec]);
  return (
    <div className="card">
      <div className="card-h" style={{ alignItems: 'flex-start' }}>
        <h3 style={{ flex: 1 }}>{p.id}. {p.q}</h3>
        <label className="chipbtn" style={{ cursor: guest ? 'default' : 'pointer' }}>
          <input type="checkbox" checked={p.done} disabled={guest} style={{ accentColor: 'var(--grn)' }}
            onChange={e => act(() => api.updatePd(p.id, { done: e.target.checked }), `Ponto ${p.id} ${e.target.checked ? 'resolvido' : 'reaberto'}`)} /> {p.done ? 'Resolvido' : 'Marcar resolvido'}
        </label>
      </div>
      <p className="sub">{p.c} · ligado a {p.links.map(id => <button key={id} className="lk" style={{ marginRight: 6 }} onClick={() => open(id)}>{id}</button>)}</p>
      <label className="fld"><span>Decisão registrada</span>
        <textarea className="inp" value={dec} readOnly={guest} onChange={e => setDec(e.target.value)} style={{ minHeight: 70 }}
          onBlur={() => dec !== p.dec && act(() => api.updatePd(p.id, { dec }), `Ponto ${p.id}: decisão registrada`)}
          placeholder="Ex.: vale a maior rede entre Instagram e YouTube; Infantil usa YouTube" />
      </label>
    </div>
  );
}
