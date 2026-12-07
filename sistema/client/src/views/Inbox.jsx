// Caixa de entrada: notificações (responsável, status, comentários, menções).
import { useState } from 'react';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatar, Empty } from '../ui.jsx';
import { timeAgo, taskById, statusesOfTask } from '../model.js';

const KIND = { request: ['send', 'Solicitação'], assign: ['user', 'Atribuição'], status: ['target', 'Status'], comment: ['msg', 'Comentário'], mention: ['msg', 'Menção'] };

export default function Inbox({ open, setModal }) {
  const { S, now, reload, act, notify } = useApp();
  const admin = S.me?.role === 'admin';
  const reqs = S.requests || [];
  const pending = reqs.filter(r => r.status === 'pending');
  const [tab, setTab] = useState(admin && pending.length ? 'req' : 'new');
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
          <button className={tab === 'req' ? 'on' : ''} onClick={() => setTab('req')}>{admin ? 'Solicitações' : 'Minhas solicitações'}{pending.length ? ' · ' + pending.length : ''}</button>
        </div>
        <span className="spacer" />
        {!admin && <button className="btn sm pri" onClick={() => setModal({ kind: 'request' })}><I n="send" size={14} />Solicitar tarefa</button>}
        {admin && tab === 'req' && S.devcentral && <button className="btn sm" onClick={() => act(() => api.devcentralSync(), null, { undoable: false }).then(r => r && notify(r.created ? `${r.created} proposta(s) nova(s) do DevCentral` : 'Nenhuma proposta nova no DevCentral'))}><I n="repeat" size={14} />Buscar propostas do DevCentral</button>}
        {tab !== 'req' && all.some(n => !n.read) && <button className="btn sm" onClick={() => read('all')}><I n="check" size={14} />Marcar todas como lidas</button>}
      </div>
      <div className="content white">
        <div className="page-w">
          {tab === 'req' && <Requests reqs={reqs} admin={admin} open={open} setModal={setModal} now={now} />}
          {tab !== 'req' && !list.length && <Empty icon="inbox" title={tab === 'new' ? 'Tudo em dia!' : 'Nada por aqui'}>Você recebe avisos quando for responsável por uma tarefa, quando ela mudar de status ou quando alguém comentar ou mencionar você com @.</Empty>}
          {tab !== 'req' && list.map(n => {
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

const RSTAT = { pending: ['Aguardando resposta', 'var(--amb, #e0a020)'], accepted: ['Aceita', 'var(--grn)'], rejected: ['Recusada', 'var(--red, #d4002a)'] };

function Requests({ reqs, admin, open, setModal, now }) {
  const { S } = useApp();
  if (!reqs.length) return <Empty icon="send" title="Nenhuma solicitação">{admin ? 'Quando alguém pedir uma tarefa, ela aparece aqui para você aceitar ou recusar.' : 'Use "Solicitar tarefa" para pedir algo. Você é avisado da resposta e, se aceita, de quando começar e terminar.'}</Empty>;
  return reqs.map(r => {
    const u = r.source === 'devcentral' ? { name: 'DevCentral', color: '#19b46a' } : S.users.find(x => x.id === r.requester_id);
    const t = taskById(S, r.task_id);
    const tStatus = t ? statusesOfTask(S, t).find(s => s.k === t.status) : null;
    return (
      <div key={r.id} className={'inbox-item ' + (r.status === 'pending' ? 'unread' : '')} style={{ cursor: t ? 'pointer' : 'default' }} onClick={() => t && open(t.id)}>
        <Avatar u={u || { name: '?', color: '#8a8f98' }} size="lg" />
        <div className="b">
          <div className="note" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <I n="send" size={13} />{r.source === 'devcentral' ? 'DevCentral propôs' : admin ? (u?.name || '?') + ' pediu' : 'Você pediu'} · <span style={{ color: RSTAT[r.status][1], fontWeight: 600 }}>{RSTAT[r.status][0]}</span>
            {t && <> · <b style={{ color: 'var(--ink-2)' }}>{t.id}</b> {tStatus ? tStatus.n : ''}</>}
          </div>
          <div className="txt"><b>{r.title}</b></div>
          {r.body && <div className="note" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{r.body}</div>}
          {r.reply && <div className="note" style={{ marginTop: 4 }}>{r.status === 'rejected' ? 'Motivo' : 'Resposta'}: {r.reply}</div>}
          {admin && r.status === 'pending' && (
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }} onClick={e => e.stopPropagation()}>
              <button className="btn sm pri" onClick={() => setModal({ kind: 'decide', r, accept: true })}><I n="check" size={14} />Aceitar</button>
              <button className="btn sm" onClick={() => setModal({ kind: 'decide', r, accept: false })}><I n="x" size={14} />Recusar</button>
            </div>
          )}
        </div>
        <time title={fDT(r.created_at)}>{timeAgo(r.created_at, now)}</time>
      </div>
    );
  });
}
