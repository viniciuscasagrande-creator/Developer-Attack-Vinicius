// Atividade da equipe: tudo o que mudou, de todos, agrupado por dia.
// Exibição em cards (4 ou 6 por linha) ou em lista; cada card diz de qual espaço/lista é a tarefa e o status atual,
// e abre a tarefa com um clique. Preferência de exibição em localStorage.
import { useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { Avatar, Empty } from '../ui.jsx';
import { timeAgo, pathOf, statusOfTask } from '../model.js';

const KIND = { status: ['Status', 'info'], create: ['Nova', 'ok'], delete: ['Exclusão', 'bad'], comment: ['Comentário', 'acc'], etapa: ['Etapa', 'acc'], aceite: ['Aceite', 'ok'], pendencia: ['Pendência', 'warn'], sla: ['SLA', 'warn'], undo: ['Desfazer', ''], import: ['Backup', ''], edit: ['Edição', ''], workspace: ['Estrutura', 'acc'], page: ['Doc', 'info'], time: ['Tempo', ''], people: ['Pessoas', 'acc'], tower: ['Torre', 'warn'] };
const KEY = 'dav-feed-view';
const VIEWS = [['4', '4 cards'], ['6', '6 cards'], ['lista', 'Lista']];

export default function Feed({ open }) {
  const { feed, S, now } = useApp();
  const [who, setWho] = useState('');
  const [space, setSpace] = useState('');
  const [view, setView] = useState(() => { try { return localStorage.getItem(KEY) || '4'; } catch { return '4'; } });
  const pick = v => { setView(v); try { localStorage.setItem(KEY, v); } catch { /* sem armazenamento */ } };

  const taskOf = e => (e.task_id ? S.tasks.find(t => t.id === e.task_id) : null);
  const people = [...new Set(feed.map(e => e.author || 'Sistema'))];
  const list = feed.filter(e => {
    if (who && (e.author || 'Sistema') !== who) return false;
    if (space) { const t = taskOf(e); if (!t || pathOf(S, t.list_id)[0]?.id !== space) return false; }
    return true;
  });
  const byDay = list.reduce((m, e) => {
    const d = new Date(e.at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    (m[d] ||= []).push(e);
    return m;
  }, {});
  const cards = view !== 'lista';

  return (
    <>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="seg">
          <button className={!who ? 'on' : ''} onClick={() => setWho('')}>Todos</button>
          {people.map(p => <button key={p} className={who === p ? 'on' : ''} onClick={() => setWho(p)}>{p}</button>)}
        </div>
        {S.spaces.length > 1 && (
          <select className="inp" style={{ height: 32, width: 'auto' }} value={space} onChange={e => setSpace(e.target.value)} title="Filtrar por espaço">
            <option value="">Todos os espaços</option>
            {S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <span className="spacer" /><span className="note">{list.length} registros · ao vivo</span>
        <div className="seg" title="Exibição">
          {VIEWS.map(([k, n]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => pick(k)}>{n}</button>)}
        </div>
      </div>
      <div className="content white">
        <div className={cards ? '' : 'page-w'} style={{ padding: '4px 24px 60px' }}>
          {!list.length && <Empty icon="pulse" title="Nada registrado ainda">Cada mudança aparece aqui, com quem fez e quando.</Empty>}
          {Object.entries(byDay).map(([d, evs]) => (
            <div key={d} className="feed-day">
              <h4>{d} <span className="note">· {evs.length}</span></h4>
              <div className={cards ? 'feed-grid c' + view : ''}>
                {evs.map(e => {
                  const u = S.users.find(x => x.name === e.author);
                  const [kn, kc] = KIND[e.kind] || [e.kind, ''];
                  const t = taskOf(e);
                  const path = t ? pathOf(S, t.list_id) : [];
                  const st = t ? statusOfTask(S, t) : null;
                  const head = (
                    <div className="fc-head">
                      <Avatar u={u || { name: e.author || '?', color: '#8a8f98' }} />
                      <b>{e.author || 'Sistema'}</b><span className={'chip ' + kc}>{kn}</span>
                      <time title={fDT(e.at)}>{timeAgo(e.at, now)}</time>
                    </div>
                  );
                  if (!cards) return (
                    <div key={e.id} className="feed-item">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {head}
                        <div className="txt">{e.txt}</div>
                        {t && <button className="lk note" onClick={() => open(t.id)}>{t.id} · {t.title}{path.length ? ' — ' + path.map(p => p.name).join(' › ') : ''} →</button>}
                      </div>
                    </div>
                  );
                  return (
                    <div key={e.id} className={'feed-card' + (t ? ' click' : '')} onClick={t ? () => open(t.id) : undefined} title={t ? 'Abrir ' + t.id : undefined}>
                      {head}
                      <div className="txt">{e.txt}</div>
                      {t && (
                        <div className="fc-task">
                          <div className="fc-tt"><b>{t.id}</b> {t.title}</div>
                          <div className="fc-path">{path.map(p => p.name).join(' › ')}</div>
                          {st && <span className="fc-st" style={{ '--c': st.c }}><i />{st.n}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
