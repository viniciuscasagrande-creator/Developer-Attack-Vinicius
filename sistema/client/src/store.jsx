// Estado global: busca o estado no servidor e atualiza sozinho a cada mudança (de qualquer navegador).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getUser, listen } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [S, setS] = useState(null);
  const [feed, setFeed] = useState([]);
  const [conn, setConn] = useState('connecting');
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState(null);
  const loading = useRef(false), again = useRef(false);

  const reload = useCallback(async () => {
    if (loading.current) { again.current = true; return; }
    loading.current = true;
    try {
      const [s, f] = await Promise.all([api.state(), api.feed()]);
      setS(s); setFeed(f); setError(null); setNow(Date.now());
    } catch (e) { setError(e.message); }
    loading.current = false;
    if (again.current) { again.current = false; reload(); }
  }, []);

  const notify = useCallback((msg, opts = {}) => {
    setToast({ msg, id: Math.random(), ...opts });
  }, []);

  useEffect(() => {
    reload();
    const off = listen({
      onStatus: s => { setConn(s); if (s === 'live') reload(); },
      onChange: ev => {
        reload();
        const me = getUser();
        if (ev.author && ev.author !== me) notify(`${ev.author}: ${ev.txt}`, { remote: true });
      },
    });
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { off(); clearInterval(tick); };
  }, [reload, notify]);

  /** Executa uma ação na API e mostra a mensagem com "Desfazer". */
  const act = useCallback(async (fn, msg, { undoable = true } = {}) => {
    try {
      const r = await fn();
      await reload();
      if (msg) notify(msg, { undo: undoable });
      return r;
    } catch (e) {
      notify(e.message, { error: true });
      throw e;
    }
  }, [reload, notify]);

  const undo = useCallback(async () => {
    try { const r = await api.undo(); await reload(); notify('Desfeito: ' + r.label); }
    catch (e) { notify(e.message, { error: true }); }
  }, [reload, notify]);

  const value = useMemo(() => ({ S, feed, conn, toast, setToast, notify, act, undo, reload, now, error }),
    [S, feed, conn, toast, notify, act, undo, reload, now, error]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
