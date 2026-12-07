import { useEffect, useRef, useState } from 'react';
import { PN, RESP, STATUS, TELAS, TIPOS, OUT_OF_SCOPE, fD, fDT, dueOf, sla } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api } from './api.js';
import { ChipP, ChipSla } from './ui.jsx';

export default function Drawer({ id, close, confirm }) {
  const { S, now, act } = useApp();
  const t = id ? S?.tasks.find(x => x.id === id) : null;
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [sub, setSub] = useState('');
  const [cm, setCm] = useState('');
  const titleRef = useRef(null);

  useEffect(() => { if (t) { setTitle(t.t); setDesc(t.d); } }, [t?.id, t?.t, t?.d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSub(''); setCm(''); }, [id]);
  useEffect(() => { if (id && t?.t === 'Nova atividade') titleRef.current?.select(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const on = !!t;
  const upd = (body, msg) => act(() => api.updateTask(t.id, body), msg);
  const s = t ? sla(t, S.cfg, now) : null;
  const due = t ? dueOf(t, S.etapas) : null;
  const sel = (label, value, opts, onChange) => (
    <label className="fld">{label}
      <select value={value} onChange={e => onChange(e.target.value)}>{opts.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
    </label>
  );

  return (
    <>
      <div className={'scrim ' + (on ? 'on' : '')} onClick={close} />
      <div className={'drawer ' + (on ? 'on' : '')} role="dialog" aria-label="Detalhes da atividade" aria-hidden={!on}>
        {t && (
          <>
            <div className="dhead">
              <span className="chip st-backlog">{t.id}</span><ChipP p={s.p} /><ChipSla s={s} />
              <span style={{ marginLeft: 'auto' }} />
              <button className="btn sm" onClick={() => confirm({
                title: `Excluir ${t.id}?`, body: t.t, danger: 'Excluir',
                run: () => { close(); return act(() => api.deleteTask(t.id), `${t.id} excluída`); },
              })}>Excluir</button>
              <button className="xbtn" onClick={close} aria-label="Fechar">✕</button>
            </div>
            <textarea ref={titleRef} className="dtitle" rows={2} value={title} onChange={e => setTitle(e.target.value)}
              onBlur={() => title.trim() && title.trim() !== t.t && upd({ t: title }, 'Título salvo')} aria-label="Título" />
            <div className="fgrid">
              {sel('Status', t.status, STATUS.map(x => [x.k, x.n]), v => act(() => api.setStatus(t.id, v), `${t.id}: ${STATUS.find(x => x.k === v).n}`))}
              {sel('Responsável', t.resp, Object.entries(RESP), v => upd({ resp: v }, 'Responsável alterado'))}
              {sel('Impacto', t.imp, [[1, 'Alto'], [2, 'Médio'], [3, 'Baixo']], v => upd({ imp: +v }, 'Impacto alterado'))}
              {sel('Urgência', t.urg, [[1, 'Alta'], [2, 'Média'], [3, 'Baixa']], v => upd({ urg: +v }, 'Urgência alterada'))}
              {sel('Tipo ITIL', t.tipo, TIPOS.map(x => [x, x]), v => upd({ tipo: v }, 'Tipo alterado'))}
              {sel('Tela', t.tela, TELAS.map(x => [x, x]), v => upd({ tela: v }, 'Tela alterada'))}
              {sel('Etapa', t.etapa, S.etapas.map(e => [e.id, (e.id < OUT_OF_SCOPE ? e.id + '. ' : '') + e.n]), v => upd({ etapa: +v }, 'Etapa alterada'))}
              <label className="fld">Prazo próprio (opcional)
                <input type="date" value={t.due} onChange={e => upd({ due: e.target.value }, 'Prazo alterado')} />
              </label>
            </div>
            <div className="slabox">
              <div><span className="muted">Prioridade</span><b>{PN[s.p]}</b>resp. {S.cfg.sla[s.p].r} h · resol. {S.cfg.sla[s.p].s} h</div>
              <div><span className="muted">Aberta / respondida</span><b>{fDT(t.openedAt)}</b>{t.respondedAt ? 'resposta ' + fDT(t.respondedAt) : 'sem resposta'}</div>
              <div><span className="muted">Consumo</span><b>{Math.round((s.pct || 0) * 100)}%</b>prazo {due ? fD(+due) : '—'}</div>
            </div>
            <label className="fld">Descrição
              <textarea value={desc} onChange={e => setDesc(e.target.value)} onBlur={() => desc !== t.d && upd({ d: desc }, 'Descrição salva')} />
            </label>
            {t.ref && <p className="note">Na reunião: <button className="lk" onClick={() => { close(); location.hash = 'transcricao/' + t.ref.slice(0, 5); }}>[{t.ref}] ver na transcrição</button></p>}

            <h3 style={{ marginTop: 16 }}>Subtarefas {t.sub.length > 0 && <span className="muted">{t.sub.filter(x => x.ok).length}/{t.sub.length}</span>}</h3>
            <div className="subs">
              {t.sub.map(x => (
                <div key={x.id} className={'s ' + (x.ok ? 'ok' : '')}>
                  <input type="checkbox" checked={x.ok} onChange={e => act(() => api.toggleSub(t.id, x.id, e.target.checked))} aria-label="Concluir subtarefa" />
                  <span>{x.t}</span>
                  <button className="xbtn" onClick={() => act(() => api.deleteSub(t.id, x.id), 'Subtarefa removida')} aria-label="Remover">✕</button>
                </div>
              ))}
            </div>
            <form style={{ display: 'flex', gap: 8, marginTop: 6 }} onSubmit={e => { e.preventDefault(); if (sub.trim()) act(() => api.addSub(t.id, sub)).then(() => setSub('')); }}>
              <input className="btn inp" value={sub} onChange={e => setSub(e.target.value)} placeholder="Nova subtarefa" />
              <button className="btn sm">Adicionar</button>
            </form>

            <h3 style={{ marginTop: 18 }}>Comentários e histórico</h3>
            <form style={{ display: 'flex', gap: 8 }} onSubmit={e => { e.preventDefault(); if (cm.trim()) act(() => api.comment(t.id, cm), null).then(() => setCm('')); }}>
              <input className="btn inp" value={cm} onChange={e => setCm(e.target.value)} placeholder="Escreva um comentário ou registro" />
              <button className="btn sm pri">Registrar</button>
            </form>
            <div className="log">
              {t.log.map((l, i) => (
                <div key={i} className={l.txt.startsWith('Comentário:') ? 'cmt' : ''}>
                  <time>{fDT(l.at)}{l.author ? ' · ' + l.author : ''}</time>{l.txt}
                </div>
              ))}
            </div>
            <div className="related">
              {S.ac.filter(a => a.links.includes(t.id)).map(a => (
                <p key={a.id} className="note">Aceite {a.id}: {a.t} {a.ok ? '— aprovado ✓' : ''}</p>
              ))}
              {S.pd.filter(p => p.links.includes(t.id)).map(p => (
                <p key={p.id} className="note">Ponto em aberto {p.id}: {p.q} {p.done ? '— resolvido ✓' : ''}</p>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
