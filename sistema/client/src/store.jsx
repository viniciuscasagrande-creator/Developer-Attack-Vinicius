// Estado global: verifica acesso, busca o estado no servidor e se mantém atualizado
// (SSE no servidor local; consulta periódica na Vercel).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getUser, listen, poll } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [phase, setPhase] = useState('boot'); // boot | login | ready | error
  const [health, setHealth] = useState(null);
  const [S, setS] = useState(null);
  const [feed, setFeed] = useState([]);
  const [conn, setConn] = useState('connecting');
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState(null);
  const loading = useRef(false), again = useRef(false), lastRev = useRef(0);

  const notify = useCallback((msg, opts = {}) => setToast({ msg, id: Math.random(), ...opts }), []);

  // Quem chama reload() durante uma carga em andamento espera a próxima carga terminar (dados frescos).
  const waiters = useRef([]);
  const reload = useCallback(async () => {
    if (loading.current) { again.current = true; return new Promise(r => waiters.current.push(r)); }
    loading.current = true;
    try {
      const [s, f] = await Promise.all([api.state(), api.feed()]);
      // Avisa sobre mudanças de outras pessoas desde a última carga.
      if (lastRev.current) {
        const me = s.me?.name || getUser();
        const fresh = f.filter(e => e.id + 1 > lastRev.current && e.author && e.author !== me);
        if (fresh.length) notify(`${fresh[0].author}: ${fresh[0].txt}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ''}`, { remote: true });
      }
      lastRev.current = s.rev;
      setS(s); setFeed(f); setError(null); setNow(Date.now());
    } catch (e) { setError(e.message); }
    loading.current = false;
    if (again.current) { again.current = false; return reload().then(() => { const w = waiters.current; waiters.current = []; w.forEach(f => f()); }); }
    const w = waiters.current; waiters.current = []; w.forEach(f => f());
  }, [notify]);

  const boot = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth(h);
      if (h.misconfigured) { setError('O sistema está sem senha configurada (APP_PASSWORD).'); setPhase('error'); return; }
      if (h.authRequired && !h.authed) { setPhase('login'); return; }
      setPhase('ready');
    } catch (e) { setError(e.message); setPhase('error'); }
  }, []);

  useEffect(() => { boot(); }, [boot]);
  useEffect(() => {
    const onLogin = () => setPhase('login');
    addEventListener('dav-login', onLogin);
    return () => removeEventListener('dav-login', onLogin);
  }, []);

  useEffect(() => {
    if (phase !== 'ready') return;
    reload();
    const off = health?.realtime === 'sse'
      ? listen({ onStatus: s => { setConn(s); if (s === 'live') reload(); }, onChange: () => reload() })
      : poll({ onStatus: setConn, onRev: rev => { if (rev !== lastRev.current) reload(); } });
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { off(); clearInterval(tick); };
  }, [phase, health, reload]);

  const login = useCallback(async (password, email) => { await api.login(password, email); await boot(); }, [boot]);
  const logout = useCallback(async () => { await api.logout().catch(() => {}); setS(null); lastRev.current = 0; setPhase('login'); }, []);

  /** Executa uma ação na API e mostra a mensagem com "Desfazer". */
  const act = useCallback(async (fn, msg, { undoable = true, rethrow = false } = {}) => {
    try {
      const r = await fn();
      await reload();
      if (msg) notify(msg, { undo: undoable });
      return r;
    } catch (e) {
      notify(e.message, { error: true });
      if (rethrow) throw e;
      return undefined;
    }
  }, [reload, notify]);

  const undo = useCallback(async () => {
    try { const r = await api.undo(); await reload(); notify('Desfeito: ' + r.label); }
    catch (e) { notify(e.message, { error: true }); }
  }, [reload, notify]);

  const value = useMemo(() => ({ phase, health, S, feed, conn, toast, setToast, notify, act, undo, reload, now, error, login, logout }),
    [phase, health, S, feed, conn, toast, notify, act, undo, reload, now, error, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
