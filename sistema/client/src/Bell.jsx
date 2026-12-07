// Sino de notificações no topo: contador de não lidas, lista rápida e aviso (balanço + som) quando chega algo novo.
import { useEffect, useRef, useState } from 'react';
import { useApp } from './store.jsx';
import { api } from './api.js';
import I from './icons.jsx';
import { Avatar, PopBtn } from './ui.jsx';
import { timeAgo, taskById, go } from './model.js';

const KIND = { request: 'Solicitação', assign: 'Atribuição', status: 'Status', comment: 'Comentário', mention: 'Menção' };

// Bipe curto, sem arquivo de áudio. O navegador só toca depois de algum clique na página.
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, ctx.currentTime); o.frequency.setValueAtTime(1175, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.36);
    o.onended = () => ctx.close();
  } catch { /* sem áudio */ }
}

export default function Bell({ open }) {
  const { S, now, reload, notify } = useApp();
  const all = S.notifications || [];
  const unread = all.filter(n => !n.read);
  const [ring, setRing] = useState(false);
  const seen = useRef(null);

  // Chegou notificação nova (id maior que o último visto): balança o sino, toca e mostra um aviso.
  useEffect(() => {
    const top = all.length ? all[0].id : 0;
    if (seen.current === null) { seen.current = top; return; }
    if (top > seen.current) {
      const fresh = all.filter(n => n.id > seen.current && !n.read);
      seen.current = top;
      if (fresh.length) {
        setRing(true); setTimeout(() => setRing(false), 1200);
        if (localStorage.getItem('dav-sound') !== 'off') beep();
        notify(`🔔 ${fresh[0].txt}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ''}`, { remote: true });
      }
    }
  }, [all, notify]);

  const read = async ids => { await api.markRead(ids).catch(() => {}); reload(); };
  const [sound, setSound] = useState(() => localStorage.getItem('dav-sound') !== 'off');
  const toggleSound = () => { const v = !sound; setSound(v); localStorage.setItem('dav-sound', v ? 'on' : 'off'); if (v) beep(); };

  return (
    <PopBtn className={'ibtn bell ' + (ring ? 'ring' : '')} title={unread.length ? `${unread.length} notificação(ões) não lida(s)` : 'Notificações'} align="right" width={380}
      aria-label="Notificações"
      render={close => (
        <div className="bell-pop">
          <div className="bell-h">
            <b>Notificações</b>
            <span className="spacer" />
            <button className="ibtn" title={sound ? 'Som ligado' : 'Som desligado'} onClick={toggleSound}><I n={sound ? 'bell' : 'block'} size={15} /></button>
            {unread.length > 0 && <button className="btn xs ghost" onClick={() => read('all')}>Marcar todas como lidas</button>}
          </div>
          <div className="bell-list">
            {!all.length && <p className="note" style={{ padding: '18px 14px', margin: 0 }}>Nenhuma notificação ainda.</p>}
            {all.slice(0, 12).map(n => {
              const u = S.users.find(x => x.name === n.actor);
              const t = taskById(S, n.task_id);
              return (
                <button key={n.id} className={'bell-item ' + (n.read ? '' : 'unread')} onClick={() => {
                  if (!n.read) read([n.id]);
                  close();
                  if (t) open(t.id); else go('inbox');
                }}>
                  <Avatar u={u || { name: n.actor || '?', color: '#8a8f98' }} size="sm" />
                  <span className="b">
                    <span className="k">{KIND[n.kind] || 'Aviso'}{t ? ` · ${t.id}` : ''} · {timeAgo(n.at, now)}</span>
                    <span className="txt">{n.txt}</span>
                  </span>
                  {!n.read && <i className="dot" />}
                </button>
              );
            })}
          </div>
          <a className="bell-f" href="#/inbox" onClick={close}>Ver todas na caixa de entrada</a>
        </div>
      )}>
      <I n="bell" size={18} />
      {unread.length > 0 && <span className="bell-n">{unread.length > 99 ? '99+' : unread.length}</span>}
    </PopBtn>
  );
}
