// Visão do espaço: capa, números e cartões das listas, pastas e docs.
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Meter, Avatars, Tag } from '../ui.jsx';
import { DevcentralCard } from './Devcentral.jsx';
import { tasksOfList, isDoneT, listsOfSpace, pagesOf, tagsOfSpace, pct, timeAgo, go } from '../model.js';

export default function SpaceView({ sp, setModal, prompt, guest }) {
  const { S, act, now } = useApp();
  const lists = listsOfSpace(S, sp.id);
  const tasks = lists.flatMap(l => tasksOfList(S, l.id));
  const done = tasks.filter(t => isDoneT(S, t)).length;
  const people = [...new Set(tasks.flatMap(t => t.assignees))];
  const pages = pagesOf(S, sp.id);
  return (
    <div className="content">
      <div className="pad page-w dash">
        <div className="space-hero" style={{ '--c': sp.color || '#1d7bff' }}>
          <h1>{sp.name}</h1>
          <p>{lists.length} lista{lists.length !== 1 ? 's' : ''} · {pages.length} doc{pages.length !== 1 ? 's' : ''} · {people.length} pessoa{people.length !== 1 ? 's' : ''} envolvida{people.length !== 1 ? 's' : ''}</p>
          <div className="stats">
            <div><b>{pct(done, tasks.length)}%</b><span>concluído</span></div>
            <div><b>{tasks.length - done}</b><span>tarefas abertas</span></div>
            <div><b>{done}</b><span>concluídas</span></div>
          </div>
        </div>
        {!guest && <DevcentralCard sp={sp} />}
        {!guest && (
          <div className="row-gap">
            <button className="btn" onClick={() => prompt({ title: 'Nova lista', label: 'Nome da lista', ok: 'Criar lista', run: name => act(() => api.createList({ space_id: sp.id, name }), 'Lista criada').then(r => r?.id && go('l/' + r.id + '/lista')) })}><I n="list" size={15} />Nova lista</button>
            <button className="btn" onClick={() => prompt({ title: 'Nova pasta', label: 'Nome da pasta', ok: 'Criar pasta', run: name => act(() => api.createFolder({ space_id: sp.id, name }), 'Pasta criada') })}><I n="folder" size={15} />Nova pasta</button>
            <button className="btn" onClick={() => act(() => api.createPage({ space_id: sp.id, title: 'Página sem título' }), 'Página criada', { undoable: false }).then(r => r?.id && go('p/' + r.id + '/editar'))}><I n="doc" size={15} />Novo doc</button>
            <button className="btn ghost" onClick={() => setModal({ kind: 'space', sp })}><I n="edit" size={15} />Editar espaço</button>
          </div>
        )}
        <div className="grid3">
          {lists.map(l => {
            const a = tasksOfList(S, l.id), d = a.filter(t => isDoneT(S, t)).length;
            const folder = S.folders.find(f => f.id === l.folder_id);
            return (
              <button key={l.id} className="card lcard" onClick={() => go('l/' + l.id)}>
                <div className="h"><I n="list" />{l.name}</div>
                <span className="note">{folder ? folder.name : 'Sem pasta'} · {a.length} tarefas</span>
                <div className="stack">{l.statuses.map(s => { const n = a.filter(t => t.status === s.k).length; return n ? <i key={s.k} style={{ width: n / a.length * 100 + '%', background: s.c }} title={`${s.n}: ${n}`} /> : null; })}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Meter v={pct(d, a.length)} style={{ flex: 1 }} /><span className="note">{pct(d, a.length)}%</span><Avatars ids={[...new Set(a.flatMap(t => t.assignees))]} size="sm" /></div>
              </button>
            );
          })}
          {pages.map(p => (
            <button key={'p' + p.id} className="card lcard" onClick={() => go('p/' + p.id)}>
              <div className="h"><I n="doc" />{p.title}</div>
              <span className="note">Doc · editado {timeAgo(p.updated_at || now, now)}{p.updated_by ? ' por ' + p.updated_by : ''}</span>
            </button>
          ))}
        </div>
        {tagsOfSpace(S, sp.id).length > 0 && (
          <div className="card">
            <div className="card-h"><h3>Tags do espaço</h3></div>
            <div className="row-gap">{tagsOfSpace(S, sp.id).map(g => <span key={g.id} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Tag g={g} /><span className="note">{S.tasks.filter(t => t.tags.includes(g.id)).length}</span></span>)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
