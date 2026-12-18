// Peças visuais e seletores em linha (status, responsáveis, prioridade, tags, datas) reutilizados em todas as visões.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { prio, PRIO_IMPURG, VAL } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api } from './api.js';
import I from './icons.jsx';
import {
  PRIOS, prioInfo, userById, tagById, tagsOfSpace, listOfTask, statusesOfTask, statusOfTask, dueT, isLateT, isDoneT, friendlyDay, initials, COLORS, isoDay,
} from './model.js';

// ---------- campo de senha com "ver senha" ----------
export function PwInput({ className = 'inp', ...rest }) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-wrap">
      <input className={className} {...rest} type={show ? 'text' : 'password'} />
      <button type="button" className="pw-eye" onClick={() => setShow(v => !v)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} title={show ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={show}>
        <I n={show ? 'eyeoff' : 'eye'} size={17} />
      </button>
    </span>
  );
}

// ---------- popover ----------
export function Pop({ anchor, onClose, children, width, align = 'left' }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect(), p = ref.current.getBoundingClientRect();
    let left = align === 'right' ? a.right - p.width : a.left;
    let top = a.bottom + 6;
    if (left + p.width > innerWidth - 8) left = innerWidth - p.width - 8;
    if (top + p.height > innerHeight - 8) top = Math.max(8, a.top - p.height - 6);
    setPos({ left: Math.max(8, left), top });
  }, [anchor, align]);
  useEffect(() => {
    const down = e => { if (ref.current && !ref.current.contains(e.target) && !anchor?.contains(e.target)) onClose(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const t = setTimeout(() => addEventListener('mousedown', down), 0);
    addEventListener('keydown', key, true);
    return () => { clearTimeout(t); removeEventListener('mousedown', down); removeEventListener('keydown', key, true); };
  }, [anchor, onClose]);
  if (!anchor) return null;
  return createPortal(
    <div className="pop" ref={ref} style={{ ...pos, width }} onClick={e => e.stopPropagation()} role="menu">{children}</div>,
    document.body,
  );
}
/** Botão que abre um popover. render(close) devolve o conteúdo. */
/** write: o seletor grava algo; para convidado e somente visualização ele vira só leitura (o servidor recusaria). */
export function PopBtn({ className, title, children, render, width, align, disabled, write, ...rest }) {
  const [a, setA] = useState(null);
  const { S } = useApp();
  if (write && ['guest', 'viewer'].includes(S?.me?.role)) return <span className={className + ' ro'} style={rest.style}>{children}</span>;
  return (
    <>
      <button type="button" className={className} title={title} disabled={disabled} {...rest}
        onClick={e => { e.stopPropagation(); setA(a ? null : e.currentTarget); }}>{children}</button>
      {a && <Pop anchor={a} onClose={() => setA(null)} width={width} align={align}>{render(() => setA(null))}</Pop>}
    </>
  );
}
function FilterInput({ q, setQ, ph }) {
  return <div className="pf"><input className="inp" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={ph} /></div>;
}

// ---------- peças ----------
export const Avatar = ({ u, size = '', title }) => (u
  ? <span className={'av ' + size} style={{ background: u.color || '#8a8f98' }} title={title ?? u.name}>{initials(u.name)}</span>
  : <span className={'av empty ' + size} title="Sem responsável"><I n="user" size={12} /></span>);

export function Avatars({ ids, max = 3, size = '' }) {
  const { S } = useApp();
  const us = ids.map(id => userById(S, id)).filter(Boolean);
  if (!us.length) return <Avatar u={null} size={size} />;
  return (
    <span className="avs">
      {us.slice(0, max).map(u => <Avatar key={u.id} u={u} size={size} />)}
      {us.length > max && <span className={'av ' + size} style={{ background: 'var(--faint)' }}>+{us.length - max}</span>}
    </span>
  );
}

export const Tag = ({ g }) => (g ? <span className="tag" style={{ '--c': g.color || '#8a8f98' }}>{g.name}</span> : null);
export const Dot = ({ c, round }) => <i className={'dot ' + (round ? 'round' : '')} style={{ '--c': c }} />;
export const Meter = ({ v, c, style }) => <span className="meter" style={style}><i style={{ width: Math.max(0, Math.min(100, v)) + '%', '--c': c }} /></span>;
export const Check = ({ on, onClick, label }) => (
  <button type="button" className={'check ' + (on ? 'on' : '')} onClick={e => { e.stopPropagation(); onClick?.(); }} aria-label={label} aria-pressed={on}><I n="check" /></button>
);
export const Box = ({ on, onClick, label }) => (
  <button type="button" className={'box ' + (on ? 'on' : '')} onClick={e => { e.stopPropagation(); onClick?.(); }} aria-label={label} aria-pressed={on}><I n="check" /></button>
);
export const Empty = ({ icon = 'layers', title, children }) => (
  <div className="empty"><div className="empty-ill"><I n={icon} /></div><div className="big">{title}</div><div>{children}</div></div>
);
export const SlaChip = ({ s }) => {
  const cls = { ok: 'ok', met: 'ok', risk: 'warn', wait: 'info', breach: 'bad', late: 'bad' }[s.st] || '';
  return <span className={'chip ' + cls}>{s.lab}</span>;
};
export const ValChip = ({ v }) => {
  const m = { pendente: ['', 'Pendente'], validacao: ['warn', 'Em validação'], aprovada: ['ok', 'Aprovada'], reprovada: ['bad', 'Reprovada'] }[v];
  return m ? <span className={'chip ' + m[0]}>{m[1]}</span> : null;
};
export const ValSelect = ({ value, onChange }) => (
  <select value={value} onChange={e => onChange(e.target.value)} aria-label="Validação">
    {VAL.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
  </select>
);

// ---------- seletores em linha ----------
export function StatusBtn({ t, compact }) {
  const { S, act } = useApp();
  const st = statusOfTask(S, t);
  const list = statusesOfTask(S, t);
  return (
    <PopBtn write className={'stbtn ' + (compact ? 'compact' : '')} style={{ '--c': st.c }} title={compact ? st.n + ' · mudar status' : 'Mudar status'} width={240}
      render={close => (
        <>
          <div className="ph">Status</div>
          {list.map(s => (
            <button key={s.k} className={'opt ' + (s.k === t.status ? 'sel' : '')} onClick={() => { close(); if (s.k !== t.status) act(() => api.setStatus(t.id, s.k), `${t.id}: ${s.n}`); }}>
              <Dot c={s.c} />{s.n}{s.k === t.status && <span className="ck"><I n="check" /></span>}
            </button>
          ))}
        </>
      )}>
      <span>{compact ? '' : st.n}</span>
    </PopBtn>
  );
}

export function PrioFlag({ t, label = true }) {
  const p = prioInfo(t);
  return <span className="flag" style={{ '--c': p.c }}><I n="flag" />{label && p.n}</span>;
}
export function PrioBtn({ t, className = 'cell-btn' }) {
  const { act } = useApp();
  return (
    <PopBtn write className={className} title="Prioridade" width={200}
      render={close => (
        <>
          <div className="ph">Prioridade</div>
          {PRIOS.map(p => (
            <button key={p.k} className={'opt ' + (prio(t) === p.k ? 'sel' : '')} onClick={() => { close(); act(() => api.updateTask(t.id, { priority: p.k }), `${t.id}: prioridade ${p.n}`); }}>
              <span className="flag" style={{ '--c': p.c }}><I n="flag" /></span>{p.n}<span className="faint" style={{ marginLeft: 'auto', fontSize: 11 }}>{p.k} · imp {PRIO_IMPURG[p.k][0]} × urg {PRIO_IMPURG[p.k][1]}</span>
            </button>
          ))}
        </>
      )}>
      <PrioFlag t={t} />
    </PopBtn>
  );
}

/**
 * Seleção múltipla com estado local: cliques rápidos somam sobre o último clique (não sobre o dado
 * ainda não recarregado) e os envios saem em fila, na ordem dos cliques.
 */
export function useLiveSel(selected, onChange) {
  const [sel, setSel] = useState(selected);
  const pending = useRef(0), chain = useRef(Promise.resolve()), server = useRef(selected);
  server.current = selected;
  const key = JSON.stringify(selected);
  useEffect(() => { if (!pending.current) setSel(selected); }, [key]);
  const pick = next => {
    setSel(next);
    pending.current++;
    // Ao terminar a fila, mostra o que o servidor tem (se um envio falhou, a tela volta ao valor real).
    chain.current = chain.current.then(() => onChange(next)).catch(() => {}).finally(() => { if (!--pending.current) setSel(server.current); });
  };
  return [sel, pick];
}

export function UsersPicker({ selected: selected0, onChange: onChange0, close }) {
  const { S } = useApp();
  const [selected, onChange] = useLiveSel(selected0, onChange0);
  const [q, setQ] = useState('');
  const us = S.users.filter(u => u.active && u.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <FilterInput q={q} setQ={setQ} ph="Buscar pessoa…" />
      {us.map(u => {
        const on = selected.includes(u.id);
        return (
          <button key={u.id} className={'opt ' + (on ? 'sel' : '')} onClick={() => onChange(on ? selected.filter(x => x !== u.id) : [...selected, u.id])}>
            <Avatar u={u} size="sm" />{u.name}{on && <span className="ck"><I n="check" /></span>}
          </button>
        );
      })}
      {selected.length > 0 && <><hr /><button className="opt" onClick={() => { onChange([]); close?.(); }}><I n="x" />Remover todos</button></>}
    </>
  );
}
export function AssigneeBtn({ t, className = 'cell-btn', size = '' }) {
  const { act } = useApp();
  return (
    <PopBtn write className={className} title="Responsáveis" width={260}
      render={close => <UsersPicker selected={t.assignees} close={close} onChange={ids => act(() => api.setAssignees(t.id, ids), null)} />}>
      <Avatars ids={t.assignees} size={size} />
    </PopBtn>
  );
}

export function TagsPicker({ spaceId, selected: selected0, onChange: onChange0 }) {
  const { S, act } = useApp();
  const [selected, onChange] = useLiveSel(selected0, onChange0);
  const [q, setQ] = useState('');
  const all = tagsOfSpace(S, spaceId);
  const tags = all.filter(g => g.name.toLowerCase().includes(q.toLowerCase()));
  const exact = all.some(g => g.name.toLowerCase() === q.trim().toLowerCase());
  const create = async () => {
    const r = await act(() => api.createTag({ space_id: spaceId, name: q.trim(), color: COLORS[all.length % COLORS.length] }), 'Tag criada', { undoable: false });
    if (r?.id) { onChange([...selected, r.id]); setQ(''); }
  };
  return (
    <>
      <FilterInput q={q} setQ={setQ} ph="Buscar ou criar tag…" />
      {tags.map(g => {
        const on = selected.includes(g.id);
        return (
          <button key={g.id} className={'opt ' + (on ? 'sel' : '')} onClick={() => onChange(on ? selected.filter(x => x !== g.id) : [...selected, g.id])}>
            <Tag g={g} />{on && <span className="ck"><I n="check" /></span>}
          </button>
        );
      })}
      {q.trim() && !exact && <button className="opt" onClick={create}><I n="plus" />Criar tag “{q.trim()}”</button>}
      {!tags.length && !q && <p className="note" style={{ padding: '4px 8px' }}>Nenhuma tag neste espaço.</p>}
    </>
  );
}
export function TagsBtn({ t, className = 'cell-btn' }) {
  const { S, act } = useApp();
  const l = listOfTask(S, t);
  return (
    <PopBtn write className={className} title="Tags" width={260}
      render={() => <TagsPicker spaceId={l.space_id} selected={t.tags} onChange={ids => act(() => api.setTags(t.id, ids), null)} />}>
      {t.tags.length ? t.tags.map(id => <Tag key={id} g={tagById(S, id)} />) : <span className="faint">—</span>}
    </PopBtn>
  );
}

/**
 * Campo de data que grava no servidor só com a data completa: pelo calendário grava na hora;
 * digitando, não grava "0002-…" a cada tecla (espera o ano inteiro ou a saída do campo).
 */
export function DateField({ value, onSave, ...rest }) {
  const full = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && +v.slice(0, 4) >= 2000 && +v.slice(0, 4) <= 2100;
  const el = useRef(null), last = useRef(value || ''), timer = useRef(null);
  // Valor novo do servidor entra no campo só quando ninguém está digitando nele (sem remontar e sem perder o foco).
  useEffect(() => { last.current = value || ''; if (el.current && document.activeElement !== el.current) el.current.value = value || ''; }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = v => { clearTimeout(timer.current); if (v !== last.current) { last.current = v; onSave(v); } };
  return (
    <input ref={el} type="date" defaultValue={value || ''} {...rest}
      // Digitando, "1" de "15" já forma uma data: espera uma pausa curta antes de gravar (o calendário grava igual).
      onChange={e => { const v = e.target.value; clearTimeout(timer.current); if (full(v)) timer.current = setTimeout(() => save(v), 600); }}
      onBlur={e => { const v = e.target.value; if (!e.target.validity.badInput && (v === '' || full(v))) save(v); }} />
  );
}

export function DueLabel({ t }) {
  const { S, now } = useApp();
  const d = dueT(S, t);
  if (!d) return <span className="date none">—</span>;
  const late = isLateT(S, t, now);
  const soon = !late && !isDoneT(S, t) && +d - now < 2 * 864e5;
  return <span className={'date ' + (late ? 'late' : soon ? 'soon' : '')} title={t.due ? 'Prazo próprio' : 'Prazo da etapa'}>{friendlyDay(+d, now)}</span>;
}
export function DueBtn({ t, className = 'cell-btn' }) {
  const { act } = useApp();
  return (
    <PopBtn write className={className} title="Prazo" width={240}
      render={close => (
        <>
          <div className="ph">Prazo</div>
          <div className="pf"><DateField className="inp" value={t.due} autoFocus onSave={v => act(() => api.updateTask(t.id, { due: v }), v ? 'Prazo salvo' : 'Prazo removido')} /></div>
          {[['Hoje', 0], ['Amanhã', 1], ['Em 1 semana', 7]].map(([n, d]) => (
            <button key={n} className="opt" onClick={() => { close(); const x = new Date(); x.setDate(x.getDate() + d); act(() => api.updateTask(t.id, { due: isoDay(x) }), 'Prazo: ' + n.toLowerCase()); }}>
              <I n="cal" />{n}
            </button>
          ))}
          {t.due && <><hr /><button className="opt" onClick={() => { close(); act(() => api.updateTask(t.id, { due: '' }), 'Prazo removido'); }}><I n="x" />Remover prazo</button></>}
        </>
      )}>
      <DueLabel t={t} />
    </PopBtn>
  );
}

/** Menu "…" genérico: items = [{ icon, label, run, danger }] | 'hr'. */
export function MoreMenu({ items, className = 'ibtn more', icon = 'more', title = 'Mais ações', width = 220 }) {
  return (
    <PopBtn className={className} title={title} width={width} align="right"
      render={close => items.filter(Boolean).map((x, i) => (x === 'hr' ? <hr key={i} /> : (
        <button key={i} className={'opt ' + (x.danger ? 'danger' : '')} onClick={() => { close(); x.run(); }}><I n={x.icon || 'edit'} />{x.label}</button>
      )))}>
      <I n={icon} />
    </PopBtn>
  );
}

export function ColorPick({ value, onChange }) {
  return (
    <div className="colors">
      {COLORS.map(c => <button key={c} type="button" className={value === c ? 'on' : ''} style={{ background: c, '--c': c }} onClick={() => onChange(c)} aria-label={'Cor ' + c} />)}
    </div>
  );
}
