import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TELAS, TCOL, inScope, pctDone, msgNaila, fDT, currentStage } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api, getUser, setUser } from './api.js';
import Drawer from './Drawer.jsx';
import Visao from './views/Visao.jsx';
import Lista, { EMPTY_F } from './views/Lista.jsx';
import Quadro from './views/Quadro.jsx';
import Cronograma from './views/Cronograma.jsx';
import Sla from './views/Sla.jsx';
import { Aceite, Pendencias } from './views/Aceite.jsx';
import { Ata, Transcricao, Feed } from './views/Docs.jsx';

const VIEWS = {
  visao: 'Visão geral', lista: 'Lista', quadro: 'Quadro (kanban)', cronograma: 'Cronograma e etapas', sla: 'SLA e prioridades',
  aceite: 'Checklist de aceite', pendencias: 'Pontos em aberto', atividade: 'Atividade da equipe', ata: 'Ata e regras de negócio', transcricao: 'Transcrição da reunião',
};
const TABS = ['visao', 'lista', 'quadro', 'cronograma', 'sla', 'aceite', 'atividade', 'ata'];

function useHash() {
  const parse = () => { const [v, arg] = location.hash.slice(1).split('/'); return { view: VIEWS[v] ? v : 'visao', arg: arg ? decodeURIComponent(arg) : null }; };
  const [r, setR] = useState(parse);
  useEffect(() => { const f = () => setR(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

export default function App() {
  const { phase, health, S, conn, toast, setToast, act, undo, error, feed, logout } = useApp();
  const { view, arg } = useHash();
  const [openId, setOpenId] = useState(null);
  const [modal, setModal] = useState(null);
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const [user, setUserState] = useState(getUser);
  const [theme, setTheme] = useState(() => localStorage.getItem('dav-theme') || '');
  const [f, setF] = useState(() => { try { return { ...EMPTY_F, ...JSON.parse(localStorage.getItem('dav-filters') || '{}') }; } catch { return EMPTY_F; } });

  useEffect(() => { localStorage.setItem('dav-filters', JSON.stringify(f)); }, [f]);
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    localStorage.setItem('dav-theme', theme);
  }, [theme]);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); setMenu(false); }, [view]);

  const open = useCallback(id => setOpenId(id), []);
  const go = v => { location.hash = v; };
  const goTela = tela => { setF({ ...EMPTY_F, tela }); go('lista'); };
  const showMsg = txt => setModal({ kind: 'msg', txt });
  const confirm = c => setModal({ kind: 'confirm', ...c });
  const newTask = async () => {
    const r = await act(() => api.createTask({}), 'Nova atividade criada');
    if (r?.id) setOpenId(r.id);
  };

  // Atalhos: Ctrl+K paleta · N nova atividade · / buscar · Esc fecha.
  useEffect(() => {
    const onKey = e => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      if (e.key === 'Escape') { if (palette) setPalette(false); else if (modal) setModal(null); else setOpenId(null); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || !user) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); newTask(); }
      else if (e.key === '/') { const s = document.querySelector('.view.on [data-search]'); if (s) { e.preventDefault(); s.focus(); } }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  if (phase === 'login') return <LoginGate />;
  if ((phase === 'error' || error) && !S) return <div className="boot"><h1>Servidor indisponível</h1><p className="muted">{error}</p><p>{health?.misconfigured ? 'Cadastre APP_PASSWORD nas variáveis de ambiente do projeto.' : <ServerHint error={error} />}</p><button className="btn" onClick={() => location.reload()}>Tentar de novo</button></div>;
  if (!S) return <div className="boot"><div className="logo big">DA</div><p className="muted">Carregando o painel…</p></div>;
  if (!user) return <UserGate onDone={n => { setUser(n); setUserState(n); }} />;

  const sc = inScope(S.tasks);
  const done = sc.filter(t => t.status === 'done').length;
  const cur = currentStage(S.etapas);
  const sub = {
    visao: `${done} de ${sc.length} atividades no escopo concluídas · etapa atual: ${cur.id}. ${cur.n}`,
    lista: `${S.tasks.length} atividades · clique para abrir · N cria uma nova`,
    quadro: 'Arraste para mudar o status',
    atividade: 'Quem mudou o quê, em tempo real',
  }[view] || '';

  return (
    <div className="app">
      <aside className={menu ? 'on' : ''} id="side">
        <div className="brand"><div className="logo">DA</div><div><b>Developer Attack Vinicius</b><small>Radar de Talentos · ajustes de 04/12</small></div></div>
        <nav className="nav">
          <NavA v="visao" cur={view}>Visão geral</NavA>
          <h4>Atividades</h4>
          <NavA v="lista" cur={view} n={S.tasks.length}>Lista</NavA>
          <NavA v="quadro" cur={view}>Quadro (kanban)</NavA>
          <NavA v="cronograma" cur={view}>Cronograma e etapas</NavA>
          <NavA v="atividade" cur={view} n={feed.length ? '●' : ''}>Atividade da equipe</NavA>
          <h4>Serviço ITIL</h4>
          <NavA v="sla" cur={view}>SLA e prioridades</NavA>
          <NavA v="aceite" cur={view} n={`${S.ac.filter(a => a.ok).length}/${S.ac.length}`}>Checklist de aceite</NavA>
          <NavA v="pendencias" cur={view} n={S.pd.filter(p => !p.done).length}>Pontos em aberto</NavA>
          <h4>Documentos</h4>
          <NavA v="ata" cur={view}>Ata e regras de negócio</NavA>
          <NavA v="transcricao" cur={view}>Transcrição da reunião</NavA>
          <h4>Telas do sistema</h4>
          {TELAS.map(x => {
            const a = S.tasks.filter(t => t.tela === x);
            return a.length ? (
              <a key={x} href="#lista" onClick={e => { e.preventDefault(); goTela(x); }}>
                <i style={{ background: TCOL[x] }} />{x}<span className="n">{a.filter(t => t.status === 'done').length}/{a.length}</span>
              </a>
            ) : null;
          })}
        </nav>
        <div className="sidefoot">
          <div className={'sync ' + (conn === 'live' ? 'cloud' : 'local')}>
            <i /><span>{conn === 'live' ? `Ao vivo · salvo ${health?.realtime === 'poll' ? 'na nuvem' : 'no servidor'} · ${fDT(S.updatedAt)}` : conn === 'connecting' ? 'Conectando…' : 'Reconectando ao servidor…'}</span>
          </div>
          <div className="me">
            <span className="feed-av">{user.slice(0, 2).toUpperCase()}</span>
            <span>{user}</span>
            <button className="lk" onClick={() => { setUser(''); setUserState(''); }}>trocar</button>
            {health?.authRequired && <button className="lk" onClick={logout}>sair</button>}
          </div>
          <button className="sbtn" onClick={() => showMsg(msgNaila(S))}>Mensagem para a Naila</button>
          <button className="sbtn" onClick={() => setModal({ kind: 'backup' })}>Backup e importação</button>
          <button className="sbtn" onClick={() => setTheme(theme === 'dark' ? 'light' : theme === 'light' ? '' : 'dark')}>
            Tema: {theme === 'dark' ? 'escuro' : theme === 'light' ? 'claro' : 'automático'}
          </button>
        </div>
      </aside>

      <main id="main">
        <header className="top">
          <div className="toprow">
            <button className="menu" onClick={() => setMenu(m => !m)} aria-label="Abrir menu">☰</button>
            <div><h1>{VIEWS[view]}</h1><div className="sub">{sub}</div></div>
            <div className="right">
              <button className="btn kbd-btn" onClick={() => setPalette(true)} title="Buscar e comandos">Buscar <kbd>Ctrl K</kbd></button>
              <button className="btn" onClick={undo} title="Desfazer a última mudança">Desfazer</button>
              <button className="btn pri" onClick={newTask}>+ Nova atividade</button>
            </div>
          </div>
          <nav className="tabs">
            {TABS.map(v => <a key={v} href={'#' + v} className={view === v ? 'on' : ''}>{{ visao: 'Visão geral', lista: 'Lista', quadro: 'Quadro', cronograma: 'Cronograma', sla: 'SLA', aceite: 'Aceite', atividade: 'Atividade', ata: 'Ata' }[v]}</a>)}
          </nav>
        </header>
        <section className="view on" key={view}>
          {view === 'visao' && <Visao open={open} goTela={goTela} />}
          {view === 'lista' && <Lista open={open} f={f} setF={setF} />}
          {view === 'quadro' && <Quadro open={open} f={f} setF={setF} />}
          {view === 'cronograma' && <Cronograma showMsg={showMsg} />}
          {view === 'sla' && <Sla open={open} />}
          {view === 'aceite' && <Aceite open={open} />}
          {view === 'pendencias' && <Pendencias open={open} />}
          {view === 'atividade' && <Feed open={open} />}
          {view === 'ata' && <Ata />}
          {view === 'transcricao' && <Transcricao at={arg} />}
        </section>
      </main>

      <Drawer id={openId} close={() => setOpenId(null)} confirm={confirm} />
      {modal && <Modal modal={modal} close={() => setModal(null)} />}
      {palette && <Palette close={() => setPalette(false)} open={open} go={go} newTask={newTask} showMsg={() => showMsg(msgNaila(S))} />}
      <Toast toast={toast} setToast={setToast} undo={undo} />
      {menu && <div className="scrim on" style={{ zIndex: 9 }} onClick={() => setMenu(false)} />}
      <Pct pct={pctDone(sc)} />
    </div>
  );
}

/** Explica o erro de conexão conforme o ambiente (Vercel ou computador local). */
function ServerHint({ error }) {
  const local = /^(localhost|127.|192.168.|10.)/.test(location.hostname);
  if (!local && /404/.test(error || '')) {
    return <>A API não foi publicada. Na Vercel, abra <b>Settings → Build and Deployment</b>, defina <b>Root Directory = sistema</b> e <b>Framework Preset = Other</b>, e faça <b>Redeploy</b>.</>;
  }
  if (!local) return <>Confira os <b>Logs</b> do projeto na Vercel e as variáveis <code>APP_PASSWORD</code> e <code>DATABASE_URL</code>.</>;
  return <>Inicie o servidor com <code>npm run dev</code> ou <code>npm start</code> na pasta <code>sistema</code>.</>;
}

const NavA = ({ v, cur, n, children }) => (
  <a href={'#' + v} className={cur === v ? 'on' : ''}>{children}{n !== undefined && n !== '' && <span className="n">{n}</span>}</a>
);

function Pct({ pct }) {
  useEffect(() => { document.title = `${pct}% · Developer Attack Vinicius`; }, [pct]);
  return null;
}

function LoginGate() {
  const { login } = useApp();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true); setErr('');
    try { await login(pw); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="boot">
      <div className="logo big">DA</div>
      <h1>Developer Attack Vinicius</h1>
      <p className="muted">Painel dos ajustes do Radar de Talentos. Digite a senha da equipe para entrar.</p>
      <form onSubmit={submit} className="who">
        <input className="btn inp" type="password" autoFocus value={pw} onChange={e => setPw(e.target.value)} placeholder="Senha de acesso" aria-label="Senha de acesso" autoComplete="current-password" />
        <button className="btn pri" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      {err && <p style={{ color: 'var(--red)', margin: 0 }}>{err}</p>}
    </div>
  );
}

function UserGate({ onDone }) {
  const [n, setN] = useState('');
  return (
    <div className="boot">
      <div className="logo big">DA</div>
      <h1>Developer Attack Vinicius</h1>
      <p className="muted">Painel dos ajustes do Radar de Talentos. Diga quem está usando: o nome aparece no histórico e no feed da equipe.</p>
      <div className="who">
        {['Vinícius', 'Naila'].map(x => <button key={x} className="btn pri" onClick={() => onDone(x)}>Sou {x}</button>)}
      </div>
      <form onSubmit={e => { e.preventDefault(); if (n.trim()) onDone(n.trim()); }} className="who">
        <input className="btn inp" value={n} onChange={e => setN(e.target.value)} placeholder="Ou digite outro nome" aria-label="Seu nome" />
        <button className="btn">Entrar</button>
      </form>
    </div>
  );
}

function Toast({ toast, setToast, undo }) {
  useEffect(() => {
    if (!toast) return;
    const tm = setTimeout(() => setToast(null), toast.remote ? 7000 : 5000);
    return () => clearTimeout(tm);
  }, [toast, setToast]);
  if (!toast) return null;
  return (
    <div className={'toast on ' + (toast.error ? 'err' : toast.remote ? 'remote' : '')} role="status">
      {toast.remote && <span className="live-dot" />}
      <span>{toast.msg}</span>
      {toast.undo && <button onClick={() => { setToast(null); undo(); }}>Desfazer</button>}
    </div>
  );
}

function Modal({ modal, close }) {
  const { S, act, notify } = useApp();
  const [txt, setTxt] = useState(modal.txt || '');
  const [err, setErr] = useState('');
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('button, textarea')?.focus(); }, []);
  const copy = v => navigator.clipboard.writeText(v).then(() => notify('Copiado'), () => notify('Não foi possível copiar: selecione e copie.', { error: true }));
  const download = () => { location.href = '/api/export'; };
  const importIt = async () => {
    let r;
    try { r = JSON.parse(txt); } catch { setErr('JSON inválido.'); return; }
    try { await act(() => api.importState(r), 'Backup importado', { rethrow: true }); close(); } catch (e) { setErr(e.message); }
  };
  const readFile = file => file && file.text().then(setTxt);

  return (
    <div className="modal on" onClick={e => e.target === e.currentTarget && close()}>
      <div className="mbox" ref={box} role="dialog" aria-modal="true">
        {modal.kind === 'msg' && (
          <>
            <h3>Mensagem para a Naila</h3>
            <p className="muted">Texto pronto para colar no WhatsApp ou e-mail, junto com o link deste painel.</p>
            <textarea readOnly value={modal.txt} />
            <div className="mrow"><button className="btn pri" onClick={() => copy(modal.txt)}>Copiar mensagem</button><button className="btn" onClick={close}>Fechar</button></div>
          </>
        )}
        {modal.kind === 'confirm' && (
          <>
            <h3>{modal.title}</h3><p>{modal.body}</p><p className="muted">Você pode desfazer logo em seguida.</p>
            <div className="mrow">
              <button className="btn pri danger" onClick={() => { close(); modal.run(); }}>{modal.danger}</button>
              <button className="btn" onClick={close}>Cancelar</button>
            </div>
          </>
        )}
        {modal.kind === 'backup' && (
          <>
            <h3>Backup e importação</h3>
            <p className="muted">Baixe o backup completo (JSON). Para restaurar, escolha um arquivo ou cole o conteúdo e clique em Importar. Importar também aceita o backup do painel antigo (HTML).</p>
            <div className="mrow">
              <button className="btn pri" onClick={download}>Baixar backup</button>
              <button className="btn" onClick={() => copy(JSON.stringify(S))}>Copiar JSON</button>
              <label className="btn">Escolher arquivo<input type="file" accept=".json,application/json" hidden onChange={e => readFile(e.target.files[0])} /></label>
            </div>
            <textarea value={txt} onChange={e => { setTxt(e.target.value); setErr(''); }} placeholder="Cole aqui um backup JSON para importar" />
            {err && <p style={{ color: 'var(--red)' }}>{err}</p>}
            <div className="mrow">
              <button className="btn" disabled={!txt.trim()} onClick={importIt}>Importar</button>
              <button className="btn" onClick={() => { close(); act(() => api.reset(), 'Painel restaurado para o conteúdo original da ata'); }}>Restaurar conteúdo original da ata</button>
              <button className="btn" onClick={close}>Fechar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Paleta de comandos (Ctrl+K): busca atividades, telas e ações. */
function Palette({ close, open, go, newTask, showMsg }) {
  const { S, undo } = useApp();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const acts = [
      { k: 'Nova atividade', hint: 'N', run: newTask },
      { k: 'Mensagem para a Naila', hint: 'ação', run: showMsg },
      { k: 'Desfazer a última mudança', hint: 'ação', run: undo },
      ...Object.entries(VIEWS).map(([v, n]) => ({ k: 'Ir para ' + n, hint: 'tela', run: () => go(v) })),
    ];
    const tasks = S.tasks.map(t => ({ k: `${t.id} · ${t.t}`, hint: t.tela, run: () => open(t.id), body: t.d }));
    const ql = q.trim().toLowerCase();
    const all = [...tasks, ...acts];
    if (!ql) return [...acts.slice(0, 3), ...tasks.filter(t => S.tasks.find(x => x.id === t.k.split(' ')[0])?.status !== 'done').slice(0, 8)];
    const words = ql.split(/\s+/);
    return all.filter(x => words.every(w => (x.k + ' ' + x.hint + ' ' + (x.body || '')).toLowerCase().includes(w))).slice(0, 12);
  }, [q, S, open, go, newTask, showMsg, undo]);
  useEffect(() => setI(0), [q]);
  const run = x => { close(); x.run(); };
  return (
    <div className="modal on pal-wrap" onClick={e => e.target === e.currentTarget && close()}>
      <div className="pal" role="dialog" aria-label="Paleta de comandos">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar atividade, tela ou ação…"
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(items.length - 1, x + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
            else if (e.key === 'Enter' && items[i]) run(items[i]);
          }} />
        <div className="pal-list">
          {items.length ? items.map((x, j) => (
            <button key={x.k} className={j === i ? 'on' : ''} onMouseEnter={() => setI(j)} onClick={() => run(x)}>
              <span>{x.k}</span><small>{x.hint}</small>
            </button>
          )) : <p className="muted" style={{ padding: 12 }}>Nada encontrado.</p>}
        </div>
        <div className="pal-foot note">↑↓ navegar · Enter abrir · Esc fechar</div>
      </div>
    </div>
  );
}
