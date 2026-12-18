import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from './store.jsx';
import { api, getUser, setUser } from './api.js';
import I from './icons.jsx';
import { Avatar, MoreMenu, Pop } from './ui.jsx';
import { listById, spaceById, pagesOf, tasksOfList, isDoneT, pathOf, fmtDur, go } from './model.js';
import TaskModal from './TaskModal.jsx';
import Bell from './Bell.jsx';
import { Modals, Palette } from './Modals.jsx';
import { LoginGate, InviteGate, UserGate } from './Gates.jsx';
import Home from './views/Home.jsx';
import Tower from './views/Tower.jsx';
import Inbox from './views/Inbox.jsx';
import SpaceView from './views/Space.jsx';
import ListPage from './views/ListPage.jsx';
import PageView from './views/Page.jsx';
import People from './views/People.jsx';
import Feed from './views/Feed.jsx';
import ReportsPage from './relatorios/ReportsPage.jsx';
import ReportEditor from './relatorios/Editor.jsx';

function useRoute() {
  const parse = () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
    const [kind = 'home', a, b] = parts;
    if (kind === 'transcricao') return { kind: 'legacy-tr', a }; // links antigos do painel
    return { kind: kind || 'home', a, b };
  };
  const [r, setR] = useState(parse);
  useEffect(() => { const f = () => setR(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

export default function App() {
  const { phase, health, S, conn, toast, setToast, act, undo, error, logout, now } = useApp();
  const route = useRoute();
  const [openId, setOpenId] = useState(null);
  const [modal, setModal] = useState(null);
  const [palette, setPalette] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [user, setUserState] = useState(getUser);
  const [theme, setTheme] = useState(() => localStorage.getItem('dav-theme') || '');
  const [expanded, setExpanded] = useState(() => { try { return JSON.parse(localStorage.getItem('dav-tree') || '{}'); } catch { return {}; } });

  useEffect(() => { localStorage.setItem('dav-tree', JSON.stringify(expanded)); }, [expanded]);
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    localStorage.setItem('dav-theme', theme);
  }, [theme]);
  useEffect(() => { setSideOpen(false); }, [route.kind, route.a, route.b]);

  const me = S?.me;
  const personal = !!me?.personal;
  const open = useCallback(id => setOpenId(id), []);
  const showMsg = x => setModal({ kind: 'msg', build: typeof x === 'function' ? x : () => x });
  const confirm = c => setModal({ kind: 'confirm', ...c });
  const prompt = c => setModal({ kind: 'prompt', ...c });

  const curList = S && route.kind === 'l' ? listById(S, +route.a) : null;
  const newTask = async (extra = {}) => {
    const lid = extra.list_id || curList?.id || (route.kind === 's' && S.lists.find(l => l.space_id === +route.a))?.id || S.lists[0]?.id;
    const r = await act(() => api.createTask({ list_id: lid, t: 'Nova tarefa', ...extra }), 'Tarefa criada');
    if (r?.id) setOpenId(r.id);
  };

  // Atalhos: Ctrl+K paleta · N nova tarefa · / buscar · Esc fecha.
  useEffect(() => {
    const onKey = e => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      // Esc dentro de um campo: tira o foco antes (o onBlur salva título/descrição), depois fecha.
      if (e.key === 'Escape') { if (typing) e.target.blur?.(); if (palette) setPalette(false); else if (modal) setModal(null); else if (openId) setOpenId(null); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || !S || palette || modal || openId || ['guest', 'viewer'].includes(me?.role)) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newTask(); }
      else if (e.key === '/') { const s = document.querySelector('[data-search]'); if (s) { e.preventDefault(); s.focus(); } }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  // Título da aba: notificações não lidas e a marca (sem vínculo com projeto).
  useEffect(() => {
    if (!S) return;
    const un = (S.notifications || []).filter(n => !n.read).length;
    document.title = `${un ? `(${un > 99 ? '99+' : un}) ` : ''}Developer-Attack-Vinicius`;
  }, [S]);

  // Convidado e somente visualização abrem na Torre de Controle (só com os projetos liberados).
  const landed = useRef(false);
  useEffect(() => {
    if (!S || landed.current) return;
    landed.current = true;
    if (['guest', 'viewer'].includes(S.me?.role) && (!location.hash || location.hash === '#' || location.hash === '#/home')) go('torre');
  }, [S]);

  // Link de e-mail: #/t/<id> abre a tarefa.
  useEffect(() => {
    if (S && route.kind === 't' && route.a) { setOpenId(route.a); go('home'); }
  }, [S, route]);

  useEffect(() => {
    if (S && route.kind === 'legacy-tr') {
      const tr = S.pages.find(p => /transcri/i.test(p.title));
      go(tr ? `p/${tr.id}/${route.a || ''}` : 'home');
    }
  }, [S, route]);

  if (route.kind === 'convite') return <InviteGate token={route.a} />;
  if (phase === 'login') return <LoginGate />;
  if ((phase === 'error' || error) && !S) {
    return (
      <div className="boot">
        <div className="mark logo" style={{ animation: 'none' }}><img src="/brand/shield-192.png" alt="" /></div>
        <h2>Servidor indisponível</h2><p className="muted" style={{ maxWidth: 460 }}>{error}</p>
        <p className="note" style={{ maxWidth: 460 }}>{health?.misconfigured ? 'Cadastre APP_PASSWORD nas variáveis de ambiente do projeto.' : <ServerHint error={error} />}</p>
        <div className="row-gap" style={{ justifyContent: 'center' }}>
          <button className="btn pri" onClick={() => location.reload()}>Tentar de novo</button>
          {/* Quem virou "só convite" ou foi desativado não pode mais usar o nome guardado: deixa trocar ou entrar com a própria conta. */}
          {getUser() && <button className="btn" onClick={() => { setUser(''); location.reload(); }}>Trocar de pessoa</button>}
          {health?.authRequired && <button className="btn" onClick={() => logout().then(() => location.reload())}>Entrar com minha conta</button>}
        </div>
      </div>
    );
  }
  if (!S) return <div className="boot"><div className="mark logo"><img src="/brand/shield-192.png" alt="" /></div><p className="muted">Carregando o espaço de trabalho…</p></div>;
  if (!personal && (!user || !S.users.some(u => u.name === user))) return <UserGate onDone={n => { setUser(n); setUserState(n); location.reload(); }} />;

  const unread = (S.notifications || []).filter(n => !n.read).length;
  const isAdmin = me?.role === 'admin';
  const guest = ['guest', 'viewer'].includes(me?.role);
  const toggle = k => setExpanded(x => ({ ...x, [k]: !(x[k] ?? true) }));
  const isOpen = k => expanded[k] ?? true;
  const running = S.tasks.find(t => t.time.some(e => !e.end && e.user_id === me?.id));
  const dark = theme === 'dark' || (!theme && matchMedia('(prefers-color-scheme: dark)').matches);

  const createList = (sp, folder) => prompt({
    title: folder ? 'Nova lista em ' + folder.name : 'Nova lista', label: 'Nome da lista', ok: 'Criar lista',
    run: name => act(() => api.createList({ space_id: sp.id, folder_id: folder?.id, name }), 'Lista criada').then(r => r?.id && go('l/' + r.id + '/lista')),
  });
  const spaceMenu = sp => [
    { icon: 'list', label: 'Nova lista', run: () => createList(sp) },
    { icon: 'folder', label: 'Nova pasta', run: () => prompt({ title: 'Nova pasta', label: 'Nome da pasta', ok: 'Criar pasta', run: name => act(() => api.createFolder({ space_id: sp.id, name }), 'Pasta criada') }) },
    { icon: 'doc', label: 'Nova página (Doc)', run: () => act(() => api.createPage({ space_id: sp.id, title: 'Página sem título' }), 'Página criada', { undoable: false }).then(r => r?.id && go('p/' + r.id + '/editar')) },
    'hr',
    { icon: 'edit', label: 'Renomear e cor', run: () => setModal({ kind: 'space', sp }) },
    isAdmin && { icon: 'trash', label: 'Excluir espaço', danger: true, run: () => confirm({ title: `Excluir o espaço “${sp.name}”?`, body: 'Pastas, listas, tarefas e páginas do espaço serão apagadas.', danger: 'Excluir espaço', run: () => act(() => api.deleteSpace(sp.id), 'Espaço excluído').then(r => r !== undefined && go('home')) }) },
  ];
  const folderMenu = (sp, f) => [
    { icon: 'list', label: 'Nova lista na pasta', run: () => createList(sp, f) },
    { icon: 'edit', label: 'Renomear', run: () => prompt({ title: 'Renomear pasta', label: 'Nome', value: f.name, ok: 'Salvar', run: name => act(() => api.updateFolder(f.id, { name }), 'Pasta renomeada') }) },
    isAdmin && { icon: 'trash', label: 'Excluir pasta', danger: true, run: () => confirm({ title: `Excluir a pasta “${f.name}”?`, body: 'As listas e tarefas da pasta serão apagadas.', danger: 'Excluir pasta', run: () => act(() => api.deleteFolder(f.id), 'Pasta excluída') }) },
  ];
  const listMenu = l => [
    { icon: 'gear', label: 'Configurar lista', run: () => setModal({ kind: 'list', lid: l.id }) },
    { icon: 'edit', label: 'Renomear', run: () => prompt({ title: 'Renomear lista', label: 'Nome', value: l.name, ok: 'Salvar', run: name => act(() => api.updateList(l.id, { name }), 'Lista renomeada') }) },
    isAdmin && { icon: 'trash', label: 'Excluir lista', danger: true, run: () => confirm({ title: `Excluir a lista “${l.name}”?`, body: 'Todas as tarefas da lista serão apagadas.', danger: 'Excluir lista', run: () => act(() => api.deleteList(l.id), 'Lista excluída').then(r => r !== undefined && go('home')) }) },
  ];

  const listNode = (l, depth) => {
    const open = tasksOfList(S, l.id).filter(t => !isDoneT(S, t)).length;
    const on = route.kind === 'l' && +route.a === l.id;
    return (
      <div key={'l' + l.id} className={'tnode ' + (on ? 'on' : '')} style={{ paddingLeft: 6 + depth * 18 }}>
        <span className="tw" />
        <a href={`#/l/${l.id}/${l.kind === 'radar' ? 'visao' : 'lista'}`} className="lbl" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', gap: 8, alignItems: 'center' }}>
          <I n="list" className="ls-ic" /><span className="lbl">{l.name}</span>
        </a>
        <span className="cnt">{open || ''}</span>
        {!guest && <MoreMenu items={listMenu(l)} />}
      </div>
    );
  };

  return (
    <div className={'app ' + (sideOpen ? 'side-open' : '')}>
      <nav className="rail" aria-label="Atalhos">
        <div className="mark logo" title="Developer-Attack-Vinicius"><img src="/brand/shield-64.png" alt="Developer-Attack-Vinicius" /></div>
        <a href="#/torre" className={route.kind === 'torre' ? 'on' : ''} title="Torre de Controle"><I n="target" /></a>
        <a href="#/home" className={route.kind === 'home' ? 'on' : ''} title="Início"><I n="home" /></a>
        <a href="#/inbox" className={route.kind === 'inbox' ? 'on' : ''} title="Caixa de entrada"><I n="inbox" />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}</a>
        <a href="#/atividade" className={route.kind === 'atividade' ? 'on' : ''} title="Atividade da equipe"><I n="pulse" /></a>
        <a href="#/relatorios" className={route.kind === 'relatorios' || route.kind === 'r' ? 'on' : ''} title="Relatórios de projeto"><I n="report" /></a>
        <a href="#/pessoas" className={route.kind === 'pessoas' ? 'on' : ''} title="Pessoas"><I n="people" /></a>
        <button onClick={() => setPalette(true)} title="Buscar (Ctrl K)"><I n="search" /></button>
        <div className="bottom">
          <button onClick={() => setTheme(dark ? 'light' : 'dark')} title={dark ? 'Tema claro' : 'Tema escuro'}><I n={dark ? 'sun' : 'moon'} /></button>
          <MeMenu me={me} personal={personal} health={health} logout={logout} switchUser={() => { setUser(''); setUserState(''); }} setModal={setModal} />
        </div>
      </nav>

      <aside className="side" aria-label="Espaços">
        <div className="side-head">
          <div className="ws">
            <span className="wsl logo"><img src="/brand/shield-64.png" alt="" /></span>
            <div style={{ minWidth: 0 }}><b>Developer-Attack-Vinicius</b><small>{S.users.filter(u => u.active).length} pessoas · {S.spaces.length} espaço{S.spaces.length > 1 ? 's' : ''}</small></div>
          </div>
          <button className="ibtn menu-btn" onClick={() => setSideOpen(false)} aria-label="Fechar menu"><I n="x" /></button>
        </div>
        <button className="side-search" onClick={() => setPalette(true)}><I n="search" />Buscar…<kbd>Ctrl K</kbd></button>
        <div className="side-nav">
          <a className={'nitem ' + (route.kind === 'torre' ? 'on' : '')} href="#/torre"><I n="target" />Torre de Controle</a>
          <a className={'nitem ' + (route.kind === 'home' ? 'on' : '')} href="#/home"><I n="home" />Início</a>
          <a className={'nitem ' + (route.kind === 'inbox' ? 'on' : '')} href="#/inbox"><I n="inbox" />Caixa de entrada{unread > 0 && <span className="pill">{unread}</span>}</a>
          <a className={'nitem ' + (route.kind === 'atividade' ? 'on' : '')} href="#/atividade"><I n="pulse" />Atividade</a>
          <a className={'nitem ' + (route.kind === 'pessoas' ? 'on' : '')} href="#/pessoas"><I n="people" />Pessoas<span className="cnt">{S.users.filter(u => u.active).length}</span></a>
        </div>
        <div className="side-scroll">
          <ReportsNav route={route} S={S} guest={guest} openActivity={() => setModal({ kind: 'report', scope: 'all' })} />
          <div className="sec-h">Espaços
            {!guest && <button className="ibtn" title="Novo espaço" onClick={() => setModal({ kind: 'space' })}><I n="plus" /></button>}
          </div>
          <div className="tree">
            {S.spaces.map(sp => {
              const k = 's' + sp.id;
              const folders = S.folders.filter(f => f.space_id === sp.id);
              const loose = S.lists.filter(l => l.space_id === sp.id && !l.folder_id);
              const pages = pagesOf(S, sp.id);
              return (
                <div key={sp.id}>
                  <div className={'tnode ' + (route.kind === 's' && +route.a === sp.id ? 'on' : '')}>
                    <button className={'tw ' + (isOpen(k) ? 'open' : '')} onClick={() => toggle(k)} aria-label="Expandir"><I n="chev" /></button>
                    <a href={'#/s/' + sp.id} className="lbl" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
                      <span className="sp-ic" style={{ background: sp.color || '#1d7bff' }}>{sp.name[0]?.toUpperCase()}</span><span className="lbl">{sp.name}</span>
                    </a>
                    {!guest && <MoreMenu items={spaceMenu(sp)} icon="plus" title="Criar no espaço" />}
                  </div>
                  {isOpen(k) && (
                    <>
                      {folders.map(f => {
                        const fk = 'f' + f.id;
                        return (
                          <div key={f.id}>
                            <div className="tnode" style={{ paddingLeft: 24 }}>
                              <button className={'tw ' + (isOpen(fk) ? 'open' : '')} onClick={() => toggle(fk)} aria-label="Expandir"><I n="chev" /></button>
                              <button className="lbl" style={{ display: 'flex', gap: 8, alignItems: 'center', textAlign: 'left' }} onClick={() => toggle(fk)}>
                                <I n="folder" className="fd-ic" /><span className="lbl">{f.name}</span>
                              </button>
                              {!guest && <MoreMenu items={folderMenu(sp, f)} />}
                            </div>
                            {isOpen(fk) && S.lists.filter(l => l.folder_id === f.id).map(l => listNode(l, 2))}
                          </div>
                        );
                      })}
                      {loose.map(l => listNode(l, 1))}
                      {pages.map(p => (
                        <a key={'p' + p.id} href={'#/p/' + p.id} className={'tnode ' + (route.kind === 'p' && +route.a === p.id ? 'on' : '')} style={{ paddingLeft: 24, textDecoration: 'none' }}>
                          <span className="tw" /><I n="doc" className="ls-ic" /><span className="lbl">{p.title}</span>
                        </a>
                      ))}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="side-foot">
          <span className={'live ' + (conn === 'live' ? '' : 'off')}><i />{conn === 'live' ? 'Ao vivo' : conn === 'connecting' ? 'Conectando…' : 'Reconectando…'}</span>
          {running && <button className="chip ok" style={{ marginLeft: 'auto' }} onClick={() => setOpenId(running.id)} title={running.t}><I n="clock" size={12} />{running.id} · {fmtDur(now - running.time.find(e => !e.end).start)}</button>}
        </div>
      </aside>

      <main className="main">
        <Main route={route} S={S} open={open} newTask={newTask} setModal={setModal} confirm={confirm} prompt={prompt} showMsg={showMsg}
          undo={undo} setSideOpen={setSideOpen} guest={guest} isAdmin={isAdmin} listMenu={listMenu} />
      </main>

      {openId && <TaskModal id={openId} close={() => setOpenId(null)} open={open} confirm={confirm} />}
      {modal && <Modals modal={modal} close={() => setModal(null)} setModal={setModal} />}
      {palette && <Palette close={() => setPalette(false)} open={open} newTask={newTask} setModal={setModal} />}
      <Toast toast={toast} setToast={setToast} undo={undo} />
      {sideOpen && <div className="scrim" style={{ zIndex: 45 }} onClick={() => setSideOpen(false)} />}

      {/* Celular: barra de navegação inferior */}
      <nav className="mnav" aria-label="Navegação">
        <a href="#/home" className={route.kind === 'home' ? 'on' : ''}><I n="home" /><span>Início</span></a>
        <a href="#/torre" className={route.kind === 'torre' ? 'on' : ''}><I n="target" /><span>Torre</span></a>
        <a href="#/inbox" className={route.kind === 'inbox' ? 'on' : ''}><I n="inbox" />{unread > 0 && <i className="mbadge">{unread > 99 ? '99+' : unread}</i>}<span>Caixa</span></a>
        <a href="#/atividade" className={route.kind === 'atividade' ? 'on' : ''}><I n="pulse" /><span>Atividade</span></a>
        <button type="button" className={sideOpen ? 'on' : ''} onClick={() => setSideOpen(true)}><I n="menu" /><span>Menu</span></button>
      </nav>
    </div>
  );
}

function Main({ route, S, open, newTask, setModal, confirm, prompt, showMsg, undo, setSideOpen, guest, isAdmin, listMenu }) {
  const top = (crumbs, actions, tabs) => (
    <header className="top">
      <div className="topbar">
        <button className="ibtn menu-btn" onClick={() => setSideOpen(true)} aria-label="Abrir menu"><I n="menu" /></button>
        <img className="m-logo" src="/brand/shield-64.png" alt="Developer-Attack-Vinicius" />
        <div className="crumbs">{crumbs}</div>
        <div className="actions">
          {actions}
          {!guest && <button className="btn sm" onClick={() => setModal({ kind: 'import', lid: route.kind === 'l' ? +route.a : null })} title="Importar documento (Word, PDF, Excel, CSV, texto) e transformar em tarefas"><I n="upload" size={15} /><span className="hide-sm">Importar</span></button>}
          <button className="btn sm" onClick={() => setModal({ kind: 'report', scope: route.kind === 'l' ? 'l:' + route.a : route.kind === 's' ? 's:' + route.a : 'all' })} title="Gerar relatório em PDF ou Excel (gestão por SLA · ITIL)"><I n="report" size={15} /><span className="hide-sm">Relatórios</span></button>
          <Bell open={open} />
          {!guest && <button className="btn sm ghost" onClick={undo} title="Desfazer a última mudança"><I n="undo" size={15} />Desfazer</button>}
          {!guest ? <button className="btn sm pri" onClick={() => newTask()}><I n="plus" size={15} />Tarefa</button>
            : <button className="btn sm pri" onClick={() => setModal({ kind: 'request', lid: route.kind === 'l' ? +route.a : null })}><I n="send" size={15} />Solicitar tarefa</button>}
        </div>
      </div>
      {tabs}
    </header>
  );
  const k = route.kind;
  if (k === 'inbox') return <>{top(<b>Caixa de entrada</b>)}<Inbox open={open} setModal={setModal} /></>;
  if (k === 'torre') return <>{top(<b>Torre de Controle</b>)}<Tower tab={route.a} open={open} setModal={setModal} prompt={prompt} /></>;
  if (k === 'atividade') return <>{top(<b>Atividade da equipe</b>)}<Feed open={open} /></>;
  if (k === 'relatorios') return <>{top(<><a href="#/relatorios">Relatórios de projeto</a>{route.a === 'modelos' && <><span className="sep">/</span><b>Modelos salvos</b></>}</>)}<ReportsPage key={route.a === 'modelos' ? 'tpl' : 'rep'} view={route.a} guest={guest} confirm={confirm} /></>;
  if (k === 'r') {
    const r = (S.reports || []).find(x => x.id === +route.a);
    return (
      <>
        {top(<><a href="#/relatorios">Relatórios de projeto</a><span className="sep">/</span>{r?.project && <><span>{r.project}</span><span className="sep">/</span></>}<b>{r ? `${r.template ? 'Modelo' : r.code} · ${r.title}` : 'Relatório'}</b></>)}
        <ReportEditor key={route.a} id={+route.a} guest={guest} confirm={confirm} />
      </>
    );
  }
  if (k === 'pessoas') return <>{top(<b>Pessoas e permissões</b>)}<People isAdmin={isAdmin} confirm={confirm} /></>;
  if (k === 's') {
    const sp = spaceById(S, +route.a);
    if (!sp) return <>{top(<b>Espaço não encontrado</b>)}</>;
    return <>{top(<><span className="sp-ic" style={{ background: sp.color }}>{sp.name[0]}</span><b>{sp.name}</b></>)}<SpaceView sp={sp} setModal={setModal} prompt={prompt} guest={guest} /></>;
  }
  if (k === 'p') {
    const p = S.pages.find(x => x.id === +route.a);
    if (!p) return <>{top(<b>Página não encontrada</b>)}</>;
    const sp = spaceById(S, p.space_id);
    return (
      <>
        {top(<><a href={'#/s/' + sp.id}>{sp.name}</a><span className="sep">/</span><b>{p.title}</b></>)}
        <PageView key={p.id} p={p} arg={route.b} confirm={confirm} guest={guest} />
      </>
    );
  }
  if (k === 'l') {
    const l = listById(S, +route.a);
    if (!l) return <>{top(<b>Lista não encontrada</b>)}<div className="pad"><a href="#/home">Voltar ao início</a></div></>;
    const path = pathOf(S, l.id);
    const view = route.b || (l.kind === 'radar' ? 'visao' : 'lista');
    const crumbs = path.map((x, i) => (
      i === path.length - 1
        ? <b key="l">{x.name}</b>
        : <span key={i} style={{ display: 'contents' }}>
          {i === 0 ? <a href={'#/s/' + x.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="sp-ic" style={{ background: x.color }}>{x.name[0]}</span>{x.name}</a> : <span>{x.name}</span>}
          <span className="sep">/</span>
        </span>
    ));
    return <ListPage key={l.id} l={l} view={view} open={open} top={top} crumbs={crumbs} newTask={newTask} setModal={setModal} showMsg={showMsg} listMenu={listMenu} guest={guest} />;
  }
  return <>{top(<b>Início</b>)}<Home open={open} newTask={newTask} /></>;
}

function MeMenu({ me, personal, health, logout, switchUser, setModal }) {
  const [a, setA] = useState(null);
  const { S } = useApp();
  const u = S.users.find(x => x.id === me?.id) || { name: me?.name || '?', color: '#8a8f98' };
  return (
    <>
      <button className="me" onClick={e => setA(a ? null : e.currentTarget)} title={u.name} style={{ padding: 0 }}><Avatar u={u} /></button>
      {a && (
        <Pop anchor={a} onClose={() => setA(null)} width={260}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 8px 10px' }}>
            <Avatar u={u} size="lg" />
            <div><b style={{ display: 'block' }}>{u.name}</b><span className="note">{{ admin: 'Administrador', member: 'Membro', guest: 'Convidado', viewer: 'Somente visualização' }[me?.role] || 'Membro'} · {personal ? 'conta própria' : 'acesso da equipe'}</span></div>
          </div>
          <hr />
          {!personal && <button className="opt" onClick={() => { setA(null); switchUser(); }}><I n="user" />Trocar de pessoa</button>}
          {personal && <button className="opt" onClick={() => { setA(null); setModal({ kind: 'password' }); }}><I n="key" />Trocar minha senha</button>}
          {me?.id && <button className="opt" onClick={() => { setA(null); setModal({ kind: 'email' }); }}><I n="bell" />Notificações por e-mail<span className="note" style={{ marginLeft: 'auto' }}>{u.notifyEmail ? 'ligadas' : 'desligadas'}</span></button>}
          {['admin', 'member'].includes(me?.role) && <button className="opt" onClick={() => { setA(null); setModal({ kind: 'backup' }); }}><I n="download" />Backup e importação</button>}
          {health?.authRequired && <><hr /><button className="opt danger" onClick={() => { setA(null); logout(); }}><I n="logout" />Sair</button></>}
        </Pop>
      )}
    </>
  );
}

/** Explica o erro de conexão conforme o ambiente (Vercel ou computador local). */
function ServerHint({ error }) {
  const local = /^(localhost|127.|192.168.|10.)/.test(location.hostname);
  if (!local && /404/.test(error || '')) return <>A API não foi publicada. Na Vercel, defina <b>Root Directory = sistema</b> e faça <b>Redeploy</b>.</>;
  if (!local) return <>Confira os <b>Logs</b> do projeto na Vercel e as variáveis <code>APP_PASSWORD</code> e <code>DATABASE_URL</code>.</>;
  return <>Inicie o servidor com <code>npm run dev</code> ou <code>npm start</code> na pasta <code>sistema</code>.</>;
}

function Toast({ toast, setToast, undo }) {
  useEffect(() => {
    if (!toast) return;
    const tm = setTimeout(() => setToast(null), toast.remote ? 7000 : 4500);
    return () => clearTimeout(tm);
  }, [toast, setToast]);
  if (!toast) return null;
  return (
    <div className={'toast ' + (toast.error ? 'err' : '')} role="status">
      {toast.remote && <span className="live-dot" />}
      {toast.error && <I n="warn" size={16} />}
      <span>{toast.msg}</span>
      {toast.undo && <button onClick={() => { setToast(null); undo(); }}>Desfazer</button>}
      <button onClick={() => setToast(null)} aria-label="Fechar" style={{ color: '#aaa' }}><I n="x" size={14} /></button>
    </div>
  );
}

// Grupo "Relatórios" do menu lateral (expansível, lembra aberto/fechado): relatórios de projeto, criar, modelos, recentes e o relatório de atividades.
function ReportsNav({ route, S, guest, openActivity }) {
  const [open, setOpen] = useState(() => localStorage.getItem('dav-rpnav') !== '0');
  const flip = () => setOpen(v => { localStorage.setItem('dav-rpnav', v ? '0' : '1'); return !v; });
  const all = S.reports || [];
  const reps = all.filter(r => !r.template), tpls = all.filter(r => r.template);
  const cur = route.kind === 'r' ? all.find(r => r.id === +route.a) : null;
  const inside = route.kind === 'relatorios' || route.kind === 'r';
  const on = v => (v ? ' on' : '');
  const recent = [...reps].sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)).slice(0, 3);
  const sub = (key, icon, label, extra) => !guest && (
    <a className={'nitem sub' + on(route.kind === 'relatorios' && route.a === key || (key === 'modelos' && cur?.template))} href={'#/relatorios/' + key}><I n={icon} /><span className="lbl">{label}</span>{extra}</a>
  );
  return (
    <div className={'rp-nav' + (open ? ' open' : '')} aria-label="Relatórios">
      <div className={'sec-h rp-nav-h' + (inside && !open ? ' on' : '')}>
        <button className="rp-nav-tg" onClick={flip} aria-expanded={open} title={open ? 'Recolher relatórios' : 'Expandir relatórios'}>
          <span className="tw"><I n="chev" /></span>Relatórios{reps.length > 0 && <span className="rp-nav-n">{reps.length}</span>}
        </button>
        {!guest && <a className="ibtn" href="#/relatorios/novo" title="Novo relatório"><I n="plus" /></a>}
      </div>
      {open && (
        <div className="side-nav">
          <a className={'nitem' + on((route.kind === 'relatorios' && !route.a) || (cur && !cur.template))} href="#/relatorios"><I n="report" /><span className="lbl">Relatórios de projeto</span>{reps.length > 0 && <span className="cnt">{reps.length}</span>}</a>
          {sub('novo', 'plus', 'Novo relatório')}
          {sub('colar', 'copy', 'Colar texto')}
          {sub('importar', 'upload', 'Importar arquivo')}
          {sub('modelos', 'files', 'Modelos salvos', tpls.length > 0 && <span className="cnt">{tpls.length}</span>)}
          {recent.length > 0 && <div className="rp-nav-sub">Recentes</div>}
          {recent.map(r => (
            <a key={r.id} className={'nitem sub rp-nav-rec' + on(cur?.id === r.id)} href={'#/r/' + r.id} title={`${r.code} · ${r.title}`}><span className="rp-nav-code">{r.code}</span><span className="lbl">{r.title || 'Sem título'}</span></a>
          ))}
          <button className="nitem" onClick={openActivity} title="Relatório das tarefas (PDF ou Excel)"><I n="chart" /><span className="lbl">Relatório de atividades</span></button>
        </div>
      )}
    </div>
  );
}
