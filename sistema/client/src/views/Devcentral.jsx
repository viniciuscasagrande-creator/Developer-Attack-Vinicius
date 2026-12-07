// Integração DevCentral dentro da Central: status do projeto ligado ao espaço (fase 2),
// visão de todos os projetos no espaço "DevCentral · Operações" e importação de tarefas (fase 4).
import { useEffect, useState } from 'react';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { timeAgo, go } from '../model.js';

let cache = null; // { at, projects } — evita consultar o DevCentral a cada troca de tela
function useProjects(enabled) {
  const [st, setSt] = useState({ loading: enabled, projects: cache?.projects || null, error: null });
  const load = force => {
    if (!force && cache && Date.now() - cache.at < 60000) return setSt({ loading: false, projects: cache.projects, error: null });
    setSt(s => ({ ...s, loading: true, error: null }));
    api.devcentralProjects()
      .then(r => { cache = { at: Date.now(), projects: r.projects || [] }; setSt({ loading: false, projects: cache.projects, error: null }); })
      .catch(e => setSt({ loading: false, projects: null, error: e.message }));
  };
  useEffect(() => { if (enabled) load(false); }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...st, reload: () => load(true) };
}

const DEPLOY = { READY: ['Publicado', 'var(--grn)'], ERROR: ['Erro no deploy', 'var(--red, #d4002a)'], BUILDING: ['Publicando…', '#1d7bff'], QUEUED: ['Na fila', '#8a8f98'], CANCELED: ['Cancelado', '#8a8f98'] };
const deployOf = s => DEPLOY[String(s || '').toUpperCase()] || [s || 'Sem deploy', '#8a8f98'];
const STATE = { online: 'Online', dev: 'Em desenvolvimento', archived: 'Arquivado' };

function ProjectStatus({ p, now }) {
  const [dl, dc] = deployOf(p.last_deploy_status);
  return (
    <div className="dc-proj">
      <div className="dc-row">
        <span className="dc-pill" style={{ '--c': dc }}><i />{dl}</span>
        <span className="note">{STATE[p.state] || p.state}{p.framework ? ' · ' + p.framework : ''}</span>
        {p.last_commit_at && <span className="note">· último commit {timeAgo(new Date(p.last_commit_at).getTime(), now)}</span>}
      </div>
      <div className="dc-row">
        {p.deploy_url && <a className="btn sm" href={p.deploy_url} target="_blank" rel="noreferrer"><I n="link" size={14} />Abrir site</a>}
        {p.repo_url && <a className="btn sm ghost" href={p.repo_url} target="_blank" rel="noreferrer"><I n="copy" size={14} />Repositório</a>}
      </div>
      {p.alerts?.length > 0
        ? <div className="dc-alerts">{p.alerts.map(a => (
            <div key={a.id} className={'dc-alert ' + a.severity}><I n="warn" size={14} /><span>{a.title}</span>{a.occurrences > 1 && <span className="note">×{a.occurrences}</span>}</div>
          ))}</div>
        : <div className="note"><I n="checkc" size={13} /> Nenhum alerta ativo.</div>}
    </div>
  );
}

/** Cartão no topo do espaço: projeto ligado (status) e, para o admin, ligar/trocar. */
export function DevcentralCard({ sp }) {
  const { S, act, now } = useApp();
  const admin = S.me?.role === 'admin';
  const dc = S.devcentral;
  const linked = dc?.links?.[sp.id];
  const isOps = dc?.space_id === sp.id;
  const [picking, setPicking] = useState(false);
  const want = !!dc && (!!linked || isOps || picking);
  const { loading, projects, error, reload } = useProjects(want);
  if (!dc || (!linked && !isOps && !admin)) return null;

  if (isOps) return <OpsCard projects={projects} loading={loading} error={error} reload={reload} now={now} admin={admin} />;

  const p = projects?.find(x => x.id === linked);
  const pick = id => { setPicking(false); act(() => api.setSpaceDevcentral(sp.id, id), id ? 'Espaço ligado ao DevCentral' : 'Espaço desligado do DevCentral', { undoable: false }); };
  if (!linked && !picking) {
    return <div className="row-gap"><button className="btn ghost" onClick={() => setPicking(true)}><I n="pulse" size={15} />Ligar a um projeto do DevCentral</button></div>;
  }
  return (
    <div className="card dc-card">
      <div className="card-h"><I n="pulse" size={16} /><h3>{p ? p.name : 'DevCentral'}</h3>
        <span className="r row-gap">
          <button className="ibtn" title="Atualizar" onClick={reload}><I n="repeat" size={15} /></button>
          {admin && !picking && <button className="btn sm ghost" onClick={() => setPicking(true)}>Trocar</button>}
        </span>
      </div>
      {picking && (
        <div className="row-gap" style={{ marginBottom: 10 }}>
          <select className="inp" defaultValue={linked || ''} onChange={e => pick(e.target.value)} disabled={!projects}>
            <option value="">{projects ? '— sem projeto —' : 'Carregando projetos…'}</option>
            {(projects || []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button className="btn sm" onClick={() => setPicking(false)}>Cancelar</button>
        </div>
      )}
      {error ? <div className="note">Não foi possível consultar o DevCentral: {error}</div>
        : loading && !p ? <div className="note">Consultando o DevCentral…</div>
        : p ? <ProjectStatus p={p} now={now} />
        : linked ? <div className="note">O projeto ligado não foi encontrado no DevCentral.</div> : null}
    </div>
  );
}

/** Espaço "DevCentral · Operações": todos os projetos, propostas e importação de tarefas. */
function OpsCard({ projects, loading, error, reload, now, admin }) {
  const { act, notify } = useApp();
  const alerts = (projects || []).reduce((n, p) => n + (p.alerts?.length || 0), 0);
  const sync = () => act(() => api.devcentralSync(), null, { undoable: false })
    .then(r => r && notify(r.created ? `${r.created} proposta(s) nova(s) na Caixa de entrada` : 'Nenhuma proposta nova no DevCentral'));
  const imp = () => act(() => api.devcentralImport(), null, { undoable: false })
    .then(r => { if (!r) return; notify(r.created ? `${r.created} tarefa(s) importada(s) do DevCentral` : 'Nenhuma tarefa nova para importar'); if (r.created) go('l/' + r.list_id + '/lista'); });
  return (
    <div className="card dc-card">
      <div className="card-h"><I n="pulse" size={16} /><h3>Projetos no DevCentral</h3>
        <span className="note">{projects ? `${projects.length} projeto(s) · ${alerts} alerta(s) ativo(s)` : ''}</span>
        <span className="r row-gap">
          <button className="ibtn" title="Atualizar" onClick={reload}><I n="repeat" size={15} /></button>
          {admin && <button className="btn sm" onClick={sync}><I n="send" size={14} />Buscar propostas</button>}
          {admin && <button className="btn sm" onClick={imp}><I n="download" size={14} />Importar tarefas</button>}
        </span>
      </div>
      {error ? <div className="note">Não foi possível consultar o DevCentral: {error}</div>
        : !projects ? <div className="note">{loading ? 'Consultando o DevCentral…' : ''}</div>
        : (
          <div className="dc-table">
            {[...projects].sort((a, b) => (b.alerts?.length || 0) - (a.alerts?.length || 0)).map(p => {
              const [dl, dcol] = deployOf(p.last_deploy_status);
              return (
                <div key={p.id} className="dc-tr">
                  <b>{p.name}</b>
                  <span className="dc-pill" style={{ '--c': dcol }}><i />{dl}</span>
                  <span className="note">{p.last_commit_at ? 'commit ' + timeAgo(new Date(p.last_commit_at).getTime(), now) : '—'}</span>
                  <span className={'note ' + (p.alerts?.length ? 'dc-bad' : '')}>{p.alerts?.length ? `${p.alerts.length} alerta(s)` : 'sem alertas'}</span>
                  {p.deploy_url ? <a className="ibtn" title="Abrir site" href={p.deploy_url} target="_blank" rel="noreferrer"><I n="link" size={14} /></a> : <span />}
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
