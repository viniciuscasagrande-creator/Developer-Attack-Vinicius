// Atividade da equipe: tudo o que mudou, de todos, agrupado por dia.
import { useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { Avatar, Empty } from '../ui.jsx';
import { timeAgo } from '../model.js';

const KIND = { status: ['Status', 'info'], create: ['Nova', 'ok'], delete: ['Exclusão', 'bad'], comment: ['Comentário', 'acc'], etapa: ['Etapa', 'acc'], aceite: ['Aceite', 'ok'], pendencia: ['Pendência', 'warn'], sla: ['SLA', 'warn'], undo: ['Desfazer', ''], import: ['Backup', ''], edit: ['Edição', ''], workspace: ['Estrutura', 'acc'], page: ['Doc', 'info'], time: ['Tempo', ''], people: ['Pessoas', 'acc'], tower: ['Torre', 'warn'] };

export default function Feed({ open }) {
  const { feed, S, now } = useApp();
  const [who, setWho] = useState('');
  const people = [...new Set(feed.map(e => e.author || 'Sistema'))];
  const list = who ? feed.filter(e => (e.author || 'Sistema') === who) : feed;
  const byDay = list.reduce((m, e) => {
    const d = new Date(e.at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    (m[d] ||= []).push(e);
    return m;
  }, {});
  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={!who ? 'on' : ''} onClick={() => setWho('')}>Todos</button>
          {people.map(p => <button key={p} className={who === p ? 'on' : ''} onClick={() => setWho(p)}>{p}</button>)}
        </div>
        <span className="spacer" /><span className="note">{list.length} registros · ao vivo</span>
      </div>
      <div className="content white">
        <div className="page-w" style={{ padding: '4px 24px 60px' }}>
          {!list.length && <Empty icon="pulse" title="Nada registrado ainda">Cada mudança aparece aqui, com quem fez e quando.</Empty>}
          {Object.entries(byDay).map(([d, evs]) => (
            <div key={d} className="feed-day">
              <h4>{d}</h4>
              {evs.map(e => {
                const u = S.users.find(x => x.name === e.author);
                const [kn, kc] = KIND[e.kind] || [e.kind, ''];
                return (
                  <div key={e.id} className="feed-item">
                    <Avatar u={u || { name: e.author || '?', color: '#8a8f98' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b>{e.author || 'Sistema'}</b><span className={'chip ' + kc}>{kn}</span><time title={fDT(e.at)} style={{ marginLeft: 'auto' }}>{timeAgo(e.at, now)}</time></div>
                      <div className="txt">{e.txt}</div>
                      {e.task_id && S.tasks.some(t => t.id === e.task_id) && <button className="lk note" onClick={() => open(e.task_id)}>abrir {e.task_id} →</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
