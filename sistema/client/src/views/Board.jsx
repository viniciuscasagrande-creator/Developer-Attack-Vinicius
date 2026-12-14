// Visão Quadro (kanban): uma coluna por status da lista; arrastar muda o status.
// Colunas vazias ficam recolhidas numa faixa estreita (continuam aceitando arrastar); preferência em localStorage.
import { useState } from 'react';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatars, Tag, DueLabel, PrioFlag, Meter } from '../ui.jsx';
import { statusesOf, tagById, childrenOf, isDoneT, pct } from '../model.js';
import { AddRow } from './ListView.jsx';

const KEY = 'dav-board-empty';

export default function Board({ l, tasks, open, guest }) {
  const { S, act } = useApp();
  const [over, setOver] = useState(null);
  const [drag, setDrag] = useState(null);
  const [showEmpty, setShowEmpty] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } });
  const [opened, setOpened] = useState(() => new Set());
  const toggle = () => { const v = !showEmpty; setShowEmpty(v); setOpened(new Set()); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* sem armazenamento */ } };
  const drop = (e, s) => {
    e.preventDefault(); setOver(null); setDrag(null);
    const id = e.dataTransfer.getData('text/plain');
    const t = S.tasks.find(x => x.id === id);
    if (t && t.status !== s.k) act(() => api.setStatus(id, s.k), `${id}: ${s.n}`);
  };
  const cols = statusesOf(l).map(s => ({ s, a: tasks.filter(t => t.status === s.k) }));
  const nEmpty = cols.filter(c => !c.a.length).length;
  const none = !tasks.length;
  const dnd = s => ({
    onDragOver: e => { if (!guest) { e.preventDefault(); setOver(s.k); } },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); },
    onDrop: e => drop(e, s),
  });
  return (
    <div className="content">
      {none && <p className="note" style={{ padding: '14px 20px 0', margin: 0 }}>Nenhuma tarefa com os filtros atuais. Ajuste a busca ou os filtros acima (por exemplo, “Sem concluídas”).</p>}
      {nEmpty > 0 && !none && (
        <div className="board-bar">
          <button className="btn sm" onClick={toggle} title="As colunas vazias continuam aceitando tarefas arrastadas">
            {showEmpty ? `Recolher colunas vazias (${nEmpty})` : `Mostrar colunas vazias (${nEmpty})`}
          </button>
        </div>
      )}
      <div className="board">
        {cols.map(({ s, a }) => {
          if (!a.length && !showEmpty && !none && !opened.has(s.k) && over !== s.k) {
            return (
              <div key={s.k} className="bcol mini" style={{ '--c': s.c }} role="button" tabIndex={0}
                title={`${s.n}: nenhuma tarefa. Clique para abrir ou arraste uma tarefa para cá.`}
                onClick={() => setOpened(new Set([...opened, s.k]))} onKeyDown={e => e.key === 'Enter' && setOpened(new Set([...opened, s.k]))}
                {...dnd(s)}>
                <div className="bcol-h"><span className="pill" style={{ background: s.c }}>{s.n}</span><span className="n">0</span></div>
                <span className="hint">{guest ? 'Vazia' : 'Vazia · arraste para cá'}</span>
              </div>
            );
          }
          return (
            <div key={s.k} className={'bcol ' + (over === s.k ? 'over' : '')} style={{ '--c': s.c }} {...dnd(s)}>
              <div className="bcol-h">
                <span className="pill" style={{ background: s.c }}>{s.n}</span><span className="n">{a.length}</span>
                {s.type === 'pause' && <span className="note" title="O relógio do SLA para nesta coluna">⏸</span>}
              </div>
              <div className="bcol-b">
                {a.map(t => {
                  const kids = childrenOf(S, t.id);
                  const items = [...kids.map(k => isDoneT(S, k)), ...t.sub.map(x => x.ok)];
                  return (
                    <div key={t.id} className={'bcard ' + (drag === t.id ? 'dragging' : '')} draggable={!guest}
                      onDragStart={e => { e.dataTransfer.setData('text/plain', t.id); setDrag(t.id); }} onDragEnd={() => setDrag(null)}
                      onClick={() => open(t.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && open(t.id)}>
                      <div className="top-l">{t.id}{t.parent_id && <span>· sub de {t.parent_id}</span>}</div>
                      {t.tags.length > 0 && <div className="tags">{t.tags.map(g => <Tag key={g} g={tagById(S, g)} />)}</div>}
                      <div className="ttl">{t.t}</div>
                      {items.length > 0 && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Meter v={pct(items.filter(Boolean).length, items.length)} style={{ flex: 1 }} /><span className="note">{items.filter(Boolean).length}/{items.length}</span></div>}
                      <div className="foot">
                        <PrioFlag t={t} label={false} />
                        <DueLabel t={t} />
                        {t.log.some(x => x.txt.startsWith('Comentário:')) && <span><I n="msg" /> {t.log.filter(x => x.txt.startsWith('Comentário:')).length}</span>}
                        {t.attachments.length > 0 && <span><I n="clip" /> {t.attachments.length}</span>}
                        <span className="r"><Avatars ids={t.assignees} size="sm" /></span>
                      </div>
                    </div>
                  );
                })}
                {!guest && <AddRow l={l} create={{ status: s.k }} label="Adicionar tarefa" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
