// Pessoas e permissões: papéis (administrador, membro, convidado), convites e contas individuais.
import { useState } from 'react';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Avatar, PopBtn, Box, useLiveSel } from '../ui.jsx';
import { isDoneT } from '../model.js';

const ROLES = { admin: 'Administrador', member: 'Membro', guest: 'Convidado', viewer: 'Somente visualização' };

export default function People({ isAdmin, confirm }) {
  const { S, act, notify } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [space, setSpace] = useState('');
  const [link, setLink] = useState(null);
  const invite = async u => {
    try {
      const r = await api.inviteLink(u.id);
      const url = `${location.origin}/#/convite/${r.token}`;
      setLink({ u, url });
      navigator.clipboard.writeText(url).then(() => notify('Link de convite copiado'), () => {});
    } catch (e) { notify(e.message, { error: true }); }
  };
  return (
    <div className="content">
      <div className="pad page-w dash">
        <div className="grid3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          {Object.entries(ROLES).map(([k, n]) => (
            <div key={k} className="card">
              <div className="card-h"><h3>{n}</h3><span className="r chip">{S.users.filter(u => u.role === k && u.active).length}</span></div>
              <p className="note" style={{ margin: 0 }}>{{ admin: 'Tudo, inclusive pessoas, SLA, importação e exclusão de espaços e listas.', viewer: 'Só vê: não edita, não comenta. Entra pela própria conta.', member: 'Cria e edita espaços, listas, tarefas e docs.', guest: 'Vê tudo e comenta. Não altera tarefas.' }[k]}</p>
            </div>
          ))}
        </div>

        {link && (
          <div className="card" style={{ borderColor: 'var(--accent-line)', background: 'var(--accent-soft)' }}>
            <div className="card-h"><h3>Convite para {link.u.name}</h3><button className="ibtn r" onClick={() => setLink(null)} aria-label="Fechar"><I n="x" /></button></div>
            <p className="note" style={{ marginTop: 0 }}>Envie este link (vale 7 dias, uso único). A pessoa define e-mail e senha e passa a entrar com a própria conta.</p>
            <div className="row-gap"><input className="inp" readOnly value={link.url} onFocus={e => e.target.select()} style={{ flex: 1 }} /><button className="btn pri" onClick={() => navigator.clipboard.writeText(link.url).then(() => notify('Copiado'))}><I n="copy" size={14} />Copiar</button></div>
          </div>
        )}

        <div className="card" style={{ padding: 0 }}>
          <div className="card-h" style={{ padding: '14px 18px 4px' }}><h3>Pessoas</h3><span className="r note">{S.users.filter(u => u.active).length} ativas</span></div>
          <div className="people">
            {S.users.map(u => {
              const open = S.tasks.filter(t => t.assignees.includes(u.id) && !isDoneT(S, t)).length;
              return (
                <div key={u.id} className="person" style={u.active ? {} : { opacity: .55 }}>
                  <Avatar u={u} size="lg" />
                  <div className="nm"><b>{u.name}{S.me?.id === u.id && <span className="chip acc" style={{ marginLeft: 8 }}>você</span>}</b><small>{u.email || 'sem e-mail'} · {u.hasLogin ? 'conta própria ativa' : 'sem conta própria'}{u.inviteOnly ? ' · só por convite' : ''}</small></div>
                  <span className="c-opt note">{open} tarefa{open !== 1 ? 's' : ''} aberta{open !== 1 ? 's' : ''}</span>
                  <span className="c-opt">
                    {isAdmin ? (
                      <select className="inp" style={{ height: 30 }} value={u.role} onChange={e => act(() => api.updateUser(u.id, { role: e.target.value }), `${u.name}: ${ROLES[e.target.value]}`, { undoable: false })}>
                        {Object.entries(ROLES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                      </select>
                    ) : <span className="chip">{ROLES[u.role]}</span>}
                  </span>
                  {isAdmin ? (
                    <span className="row-gap" style={{ justifyContent: 'flex-end' }}>
                      {['guest', 'viewer'].includes(u.role) && <ProjectsBtn u={u} />}
                      <button className={'btn sm ' + (u.inviteOnly ? 'pri' : '')} title="Só por convite: não aparece na escolha da senha da equipe" disabled={S.me?.id === u.id}
                        onClick={() => act(() => api.updateUser(u.id, { inviteOnly: !u.inviteOnly }), u.name + (u.inviteOnly ? ': pode entrar pela senha da equipe' : ': só por convite'), { undoable: false })}><I n="lock" size={13} />Só convite</button>
                      <button className="btn sm" onClick={() => invite(u)} disabled={!u.active}><I n="link" size={13} />{u.hasLogin ? 'Novo link de senha' : 'Convidar'}</button>
                      <button className="ibtn" title={u.active ? 'Desativar' : 'Reativar'} onClick={() => (u.active
                        ? confirm({ title: `Desativar ${u.name}?`, body: 'A pessoa deixa de entrar e some das listas de seleção. O histórico fica.', danger: 'Desativar', run: () => act(() => api.updateUser(u.id, { active: false }), u.name + ' desativado', { undoable: false }) })
                        : act(() => api.updateUser(u.id, { active: true }), u.name + ' reativado', { undoable: false }))}><I n={u.active ? 'block' : 'checkc'} /></button>
                    </span>
                  ) : <span />}
                </div>
              );
            })}
          </div>
          {isAdmin && (
            <form className="toolbar" style={{ borderTop: '1px solid var(--line)', borderBottom: 0, borderRadius: '0 0 12px 12px' }}
              onSubmit={e => { e.preventDefault(); if (name.trim()) act(() => api.createUser({ name, email, role, spaces: space ? [+space] : [] }), 'Pessoa adicionada', { undoable: false }).then(r => { if (r?.id) { setName(''); setEmail(''); } }); }}>
              <input className="inp" style={{ flex: '1 1 160px', height: 32 }} value={name} onChange={e => setName(e.target.value)} placeholder="Nome" />
              <input className="inp" style={{ flex: '1 1 200px', height: 32 }} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="E-mail (opcional)" />
              <select className="inp" style={{ width: 150, height: 32 }} value={role} onChange={e => setRole(e.target.value)}>{Object.entries(ROLES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              {['guest', 'viewer'].includes(role) && <select className="inp" style={{ width: 180, height: 32 }} value={space} onChange={e => setSpace(e.target.value)} title="Projeto que a pessoa vai ver">
                <option value="">Projeto…</option>{S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
              <button className="btn pri" disabled={!name.trim()}><I n="plus" size={14} />Adicionar pessoa</button>
            </form>
          )}
        </div>
        {!isAdmin && <p className="note">Só administradores adicionam pessoas e mudam papéis.</p>}
      </div>
    </div>
  );
}

/** Projetos (espaços) que o convidado pode ver. */
function ProjectsBtn({ u }) {
  const { S, act } = useApp();
  const [mine, setMine] = useLiveSel((S.access || {})[u.id] || [], ids => act(() => api.setUserSpaces(u.id, ids), 'Projetos atualizados', { undoable: false }));
  const names = S.spaces.filter(s => mine.includes(s.id)).map(s => s.name);
  const toggle = id => setMine(mine.includes(id) ? mine.filter(x => x !== id) : [...mine, id]);
  return (
    <PopBtn className={'btn sm ' + (mine.length ? '' : 'danger')} title={names.length ? 'Vê: ' + names.join(', ') : 'Não vê nenhum projeto'} width={260} align="right"
      render={() => (
        <div style={{ padding: 4 }}>
          <div className="note" style={{ padding: '4px 8px 8px' }}>Projetos que <b>{u.name}</b> pode ver</div>
          {S.spaces.map(s => (
            <div key={s.id} className="opt" role="menuitemcheckbox" aria-checked={mine.includes(s.id)} style={{ cursor: 'pointer' }} onClick={() => toggle(s.id)}>
              <Box on={mine.includes(s.id)} label={s.name} onClick={() => toggle(s.id)} /><span className="sp-ic" style={{ background: s.color, width: 18, height: 18, fontSize: 11 }}>{s.name[0]}</span>{s.name}
            </div>
          ))}
        </div>
      )}>
      <I n="folder" size={13} />{mine.length ? (mine.length === 1 ? names[0] : `${mine.length} projetos`) : 'Nenhum projeto'}
    </PopBtn>
  );
}
