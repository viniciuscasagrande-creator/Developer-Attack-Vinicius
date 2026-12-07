// Caixa de entrada: notificações (responsável, status, comentários, menções).
import { useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatar, Empty } from '../ui.jsx';
import { timeAgo, taskById } from '../model.js';

const KIND = { assign: ['user', 'Atribuição'], status: ['target', 'Status'], comment: ['msg', 'Comentário'], mention: ['msg', 'Menção'] };

export default function Inbox({ open }) {
  const { S, now, reload } = useApp();
  const [tab, setTab] = useState('new');
  const all = S.notifications || [];
  const list = tab === 'new' ? all.filter(n => !n.read) : tab === 'mention' ? all.filter(n => n.kind === 'mention') : all;
  const read = async ids => { await api.markRead(ids).catch(() => {}); reload(); };
  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={tab === 'new' ? 'on' : ''} onClick={() => setTab('new')}>Não lidas · {all.filter(n => !n.read).length}</button>
          <button className={tab === 'mention' ? 'on' : ''} onClick={() => setTab('mention')}>Menções</button>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Todas</button>
        </div>
        <span className="spacer" />
        {all.some(n => !n.read) && <button className="btn sm" onClick={() => read('all')}><I n="check" size={14} />Marcar todas como lidas</button>}
      </div>
      <div className="content white">
        <div className="page-w">
          {!list.length && <Empty icon="inbox" title={tab === 'new' ? 'Tudo em dia!' : 'Nada por aqui'}>Você recebe avisos quando for responsável por uma tarefa, quando ela mudar de status ou quando alguém comentar ou mencionar você com @.</Empty>}
          {list.map(n => {
            const u = S.users.find(x => x.name === n.actor);
            const t = taskById(S, n.task_id);
            return (
              <div key={n.id} className={'inbox-item ' + (n.read ? '' : 'unread')} onClick={() => { if (!n.read) read([n.id]); if (t) open(t.id); }} role="button" tabIndex={0}>
                <Avatar u={u || { name: n.actor || '?', color: '#8a8f98' }} size="lg" />
                <div className="b">
                  <div className="note" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><I n={KIND[n.kind]?.[0] || 'bell'} size={13} />{KIND[n.kind]?.[1] || 'Aviso'}{t && <> · <b style={{ color: 'var(--ink-2)' }}>{t.id}</b> {t.t}</>}</div>
                  <div className="txt">{n.txt}</div>
                </div>
                <time title={fDT(n.at)}>{timeAgo(n.at, now)}</time>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
