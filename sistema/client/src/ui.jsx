// Peças visuais reutilizadas em todas as telas.
import { PN, RESP, STATUS, TCOL, VAL, fD, isLate, dueOf, prio, sla } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api } from './api.js';

export const ChipSt = ({ k }) => <span className={'chip st-' + k}>{(STATUS.find(s => s.k === k) || STATUS[0]).n}</span>;
export const ChipP = ({ p }) => <span className={'chip ' + p} title={PN[p]}>{p}</span>;
export const ChipSla = ({ s }) => <span className={'chip sla-' + s.st}>{s.lab}</span>;
export const ChipTela = ({ tela }) => {
  const c = TCOL[tela] || '#888';
  return <span className="chip" style={{ background: `color-mix(in srgb, ${c} 15%, transparent)`, color: c }}>{tela}</span>;
};
export const Avatar = ({ r }) => <span className={'av ' + r} title={RESP[r] || ''}>{r}</span>;
export const ValChip = ({ v }) => {
  const m = { pendente: ['st-backlog', 'Pendente'], validacao: ['st-review', 'Em validação'], aprovada: ['st-done', 'Aprovada'], reprovada: ['st-blocked', 'Reprovada'] }[v];
  return m ? <span className={'chip ' + m[0]}>{m[1]}</span> : null;
};
export const Bar = ({ pct, color = 'var(--grn)', style }) => (
  <div className="bar" style={style} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
    <i style={{ width: Math.max(0, Math.min(100, pct)) + '%', background: color }} />
  </div>
);

export function StatusSelect({ t }) {
  const { act } = useApp();
  return (
    <select className={'stsel st-' + t.status} value={t.status} aria-label={'Status de ' + t.id}
      onClick={e => e.stopPropagation()}
      onChange={e => { const v = e.target.value; act(() => api.setStatus(t.id, v), `${t.id}: ${STATUS.find(s => s.k === v).n}`); }}>
      {STATUS.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}
    </select>
  );
}

export const ValSelect = ({ value, onChange, id }) => (
  <select value={value} onChange={e => onChange(e.target.value)} aria-label={'Validação da etapa ' + id}>
    {VAL.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
  </select>
);

/** Linha compacta usada na visão geral. */
export function MiniRow({ t, showDue, onOpen }) {
  const { S, now } = useApp();
  const s = sla(t, S.cfg, now), d = dueOf(t, S.etapas);
  return (
    <button className={'row mini ' + (t.status === 'done' ? 'done' : '')} onClick={() => onOpen(t.id)}>
      <span className="id">{t.id}</span>
      <span className="tt">{t.t}</span>
      {showDue ? <span className={'due ' + (isLate(t, S.etapas, now) ? 'late' : '')}>{d ? fD(+d) : '—'}</span> : <ChipSt k={t.status} />}
      <ChipSla s={s} />
    </button>
  );
}

export { prio };
