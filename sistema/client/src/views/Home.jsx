// Início: saudação, minhas tarefas por prazo, resumo do espaço de trabalho e atividade recente.
import { useState } from 'react';
import { useApp } from '../store.jsx';
import I from '../icons.jsx';
import { Avatar, StatusBtn, DueLabel, PrioFlag, Meter, Empty } from '../ui.jsx';
import { isDoneT, dueT, isLateT, pathOf, tasksOfList, pct, timeAgo, go } from '../model.js';

export default function Home({ open, newTask }) {
  const { S, now, feed } = useApp();
  const me = S.users.find(u => u.id === S.me?.id) || { name: S.me?.name || '' };
  const [tab, setTab] = useState('mine');
  const h = new Date(now).getHours();
  const hello = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const mine = S.tasks.filter(t => t.assignees.includes(S.me?.id) && !isDoneT(S, t));
  const pool = tab === 'mine' ? mine : S.tasks.filter(t => !isDoneT(S, t));
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  const buckets = [
    { k: 'late', n: 'Atrasadas', c: 'var(--red)', a: pool.filter(t => isLateT(S, t, now)) },
    { k: 'today', n: 'Hoje', c: 'var(--accent)', a: pool.filter(t => { const d = dueT(S, t); return d && !isLateT(S, t, now) && +d < +day0 + 864e5; }) },
    { k: 'week', n: 'Próximos 7 dias', c: 'var(--blue)', a: pool.filter(t => { const d = dueT(S, t); return d && +d >= +day0 + 864e5 && +d < +day0 + 8 * 864e5; }) },
    { k: 'later', n: 'Mais tarde', c: 'var(--faint)', a: pool.filter(t => { const d = dueT(S, t); return d && +d >= +day0 + 8 * 864e5; }) },
    { k: 'none', n: 'Sem prazo', c: 'var(--faint)', a: pool.filter(t => !dueT(S, t)) },
  ];
  const doneWeek = S.tasks.filter(t => isDoneT(S, t) && t.resolvedAt && now - t.resolvedAt < 7 * 864e5).length;
  const myDone = S.tasks.filter(t => t.assignees.includes(S.me?.id) && isDoneT(S, t)).length;
  const unread = (S.notifications || []).filter(n => !n.read).length;
  const ds = new Date(now).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dateStr = ds.charAt(0).toUpperCase() + ds.slice(1);

  return (
    <div className="content">
      <div className="pad page-w dash">
        <div>
          <p className="note" style={{ margin: 0 }}>{dateStr}</p>
          <h1 style={{ font: '800 30px var(--display)', letterSpacing: '-.02em', margin: '4px 0 0' }}>{hello}, {me.name.split(' ')[0]} 👋</h1>
        </div>
        <div className="kpis">
          <div className="kpi hero"><div className="k"><i />Minhas tarefas abertas</div><div className="v">{mine.length}</div><div className="s">{myDone} concluídas no total</div><Meter v={pct(myDone, myDone + mine.length)} /></div>
          <div className="kpi" style={{ '--c': 'var(--red)' }}><div className="k"><i />Atrasadas</div><div className="v">{mine.filter(t => isLateT(S, t, now)).length}</div><div className="s">das minhas</div></div>
          <div className="kpi" style={{ '--c': 'var(--grn)' }}><div className="k"><i />Concluídas na semana</div><div className="v">{doneWeek}</div><div className="s">por toda a equipe</div></div>
          <button className="kpi" style={{ '--c': 'var(--accent)', textAlign: 'left' }} onClick={() => go('inbox')}><div className="k"><i />Caixa de entrada</div><div className="v">{unread}</div><div className="s">notificações não lidas</div></button>
        </div>

        <div className="grid2" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="card-h" style={{ padding: '14px 18px 0' }}>
              <div className="seg"><button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>Atribuídas a mim</button><button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Toda a equipe</button></div>
              {!['guest', 'viewer'].includes(S.me?.role) && <span className="r"><button className="btn sm" onClick={() => newTask()}><I n="plus" size={14} />Tarefa</button></span>}
            </div>
            <div style={{ padding: '6px 10px 14px' }}>
              {!pool.length && <Empty icon="checkc" title="Nada pendente">{tab === 'mine' ? 'Nenhuma tarefa aberta atribuída a você.' : 'Tudo concluído.'}</Empty>}
              {buckets.filter(b => b.a.length).map(b => (
                <div key={b.k} style={{ marginTop: 10 }}>
                  <div className="lg-head" style={{ background: 'none', position: 'static', padding: '4px 8px' }}>
                    <span className="dot round" style={{ '--c': b.c }} /><b style={{ fontSize: 13 }}>{b.n}</b><span className="n">{b.a.length}</span>
                  </div>
                  {b.a.slice(0, 12).map(t => (
                    <button key={t.id} className="mini" onClick={() => open(t.id)}>
                      <span onClick={e => e.stopPropagation()} style={{ display: 'contents' }}><StatusBtn t={t} compact /></span>
                      <span className="t">{t.t}<span className="faint" style={{ fontSize: 11.5, marginLeft: 8 }}>{pathOf(S, t.list_id).at(-1)?.name}</span></span>
                      <PrioFlag t={t} label={false} />
                      <DueLabel t={t} />
                    </button>
                  ))}
                  {b.a.length > 12 && <p className="note" style={{ padding: '0 8px' }}>+{b.a.length - 12} tarefas</p>}
                </div>
              ))}
            </div>
          </div>
          <div className="dash" style={{ alignContent: 'start' }}>
            <div className="card">
              <div className="card-h"><h3>Listas</h3></div>
              {S.lists.map(l => {
                const a = tasksOfList(S, l.id), d = a.filter(t => isDoneT(S, t)).length;
                return (
                  <button key={l.id} className="prow" onClick={() => go(`l/${l.id}`)}>
                    <span className="lab"><I n="list" size={15} />{l.name}</span><Meter v={pct(d, a.length)} /><span className="v">{d}/{a.length}</span>
                  </button>
                );
              })}
            </div>
            <div className="card">
              <div className="card-h"><h3>Atividade recente</h3><a className="r note" href="#/atividade">ver tudo</a></div>
              {feed.slice(0, 7).map(e => {
                const u = S.users.find(x => x.name === e.author);
                return (
                  <div key={e.id} className="ev" style={{ padding: '6px 0' }}>
                    <Avatar u={u || { name: e.author || '?', color: '#8a8f98' }} size="sm" />
                    <div style={{ minWidth: 0 }}><b>{e.author || 'Sistema'}</b> <span style={{ color: 'var(--ink-2)' }}>{e.txt}</span><time>{timeAgo(e.at, now)}</time></div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
