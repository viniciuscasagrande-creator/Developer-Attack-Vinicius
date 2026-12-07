// Telas de entrada: login (senha da equipe ou conta própria), convite e escolha de pessoa.
import { useEffect, useState } from 'react';
import { useApp } from './store.jsx';
import { api } from './api.js';
import { Avatar } from './ui.jsx';
import I from './icons.jsx';

const Deco = () => <><img className="m-emblem" src="/brand/emblem.webp" alt="Developer-Attack-Vinicius" /><img className="deco tr" src="/brand/corner-tr.webp" alt="" /><img className="deco br" src="/brand/corner-br.webp" alt="" /></>;

function Art() {
  return (
    <div className="gate-art">
      <img className="deco tl" src="/brand/corner-tl.webp" alt="" />
      <img className="deco waves" src="/brand/waves.webp" alt="" />
      <div className="brand"><div className="mark">DA</div><div><b>Developer-Attack-Vinicius</b><small>Central de atividades</small></div></div>
      <img className="emblem" src="/brand/emblem.webp" alt="Developer-Attack-Vinicius" />
      <div className="mock" aria-hidden="true">
        {['#8b5cf6', '#1d7bff', '#f5c400', '#16c25a', '#ff3355'].map((c, i) => (
          <div key={c}><i style={{ background: c }} /><b style={{ width: 90 + (i * 37) % 120 }} /></div>
        ))}
      </div>
      <h1>Todo o trabalho do time, num <em>lugar só.</em></h1>
      <p>Espaços, listas, quadros, calendário, SLA e aceite — com atualização ao vivo para todo mundo.</p>
      <div className="feat">
        <span><I n="layers" size={16} />Espaços e listas</span><span><I n="cal" size={16} />Quadro e calendário</span>
        <span><I n="shield" size={16} />SLA ITIL</span><span><I n="bell" size={16} />Notificações</span><span><I n="doc" size={16} />Docs</span>
      </div>
    </div>
  );
}

export function LoginGate() {
  const { login } = useApp();
  const [mode, setMode] = useState(() => localStorage.getItem('dav-login-mode') || 'team');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (!pw || (mode === 'me' && !email)) return;
    setBusy(true); setErr('');
    localStorage.setItem('dav-login-mode', mode);
    try { await login(pw, mode === 'me' ? email : undefined); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="gate">
      <Art />
      <div className="gate-form">
        <Deco />
        <form onSubmit={submit}>
          <div><h2>Entrar</h2><p className="muted" style={{ margin: '6px 0 0' }}>Developer-Attack-Vinicius · Central de atividades</p></div>
          <div className="sw" role="tablist">
            <button type="button" className={mode === 'me' ? 'on' : ''} onClick={() => { setMode('me'); setErr(''); }}>Minha conta</button>
            <button type="button" className={mode === 'team' ? 'on' : ''} onClick={() => { setMode('team'); setErr(''); }}>Senha da equipe</button>
          </div>
          {mode === 'me' && (
            <label className="fld"><span>E-mail</span>
              <input className="inp" type="email" autoFocus value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" />
            </label>
          )}
          <label className="fld"><span>{mode === 'me' ? 'Senha' : 'Senha da equipe'}</span>
            <input className="inp" type="password" autoFocus={mode === 'team'} value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
          </label>
          {err && <p className="err">{err}</p>}
          <button className="btn pri" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <p className="note" style={{ margin: 0 }}>{mode === 'me' ? 'Recebeu um link de convite? Abra o link para criar sua senha.' : 'A senha da equipe dá acesso a todos; depois você escolhe quem é.'}</p>
        </form>
      </div>
    </div>
  );
}

export function InviteGate({ token }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.invite(token).then(i => { setInfo(i); setEmail(i.email); }).catch(e => setErr(e.message)); }, [token]);
  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api.acceptInvite(token, { email, password: pw }); location.href = '/#/home'; location.reload(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="gate">
      <Art />
      <div className="gate-form">
        <Deco />
        {!info ? (
          <div className="inner"><h2>Convite</h2>{err ? <p className="err">{err}</p> : <p className="muted">Verificando o convite…</p>}<a href="/">Ir para a entrada</a></div>
        ) : (
          <form onSubmit={submit}>
            <div><h2>Olá, {info.name}!</h2><p className="muted" style={{ margin: '6px 0 0' }}>Crie sua senha para entrar no <b>Developer-Attack-Vinicius</b> e acompanhar os projetos compartilhados com você.</p></div>
            <label className="fld"><span>E-mail</span><input className="inp" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" /></label>
            <label className="fld"><span>Nova senha (mín. 8 caracteres)</span><input className="inp" type="password" required minLength={8} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" autoFocus /></label>
            {err && <p className="err">{err}</p>}
            <button className="btn pri" disabled={busy}>{busy ? 'Criando…' : 'Criar conta e entrar'}</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function UserGate({ onDone }) {
  const { S } = useApp();
  return (
    <div className="gate">
      <Art />
      <div className="gate-form">
        <Deco />
        <div className="inner">
          <div><h2>Quem é você?</h2><p className="muted" style={{ margin: '6px 0 0' }}>Seu nome aparece no histórico, nos comentários e nas notificações.</p></div>
          <div className="who-grid">
            {S.users.filter(u => u.active && !u.inviteOnly && !u.hasLogin).map(u => (
              <button key={u.id} className="who-card" onClick={() => onDone(u.name)}>
                <Avatar u={u} size="xl" />{u.name}<small>{{ admin: 'Administrador', member: 'Membro', guest: 'Convidado', viewer: 'Somente visualização' }[u.role]}</small>
              </button>
            ))}
          </div>
          <p className="note">Não está na lista? Peça a um administrador para adicionar você em Pessoas.</p>
        </div>
      </div>
    </div>
  );
}
