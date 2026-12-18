// Janelas: mensagem, confirmação, nome, espaço, configurações da lista, senha, backup e a paleta de comandos (Ctrl+K).
import { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_TYPES } from '@shared/domain.js';
import { useApp } from './store.jsx';
import { api } from './api.js';
import I from './icons.jsx';
import { ColorPick, Dot, PwInput } from './ui.jsx';
import { listById, fieldsOf, pathOf, statusOfTask, COLORS, go } from './model.js';
import ReportBox from './report/ReportBox.jsx';
import ImportBox from './importer/ImportBox.jsx';

export function Modals({ modal, close, setModal }) {
  const box = useRef(null);
  useEffect(() => { if (modal.kind !== 'report' && modal.kind !== 'import') box.current?.querySelector('input:not([type=color]), textarea, button.pri')?.focus(); }, [modal.kind]);
  const wide = modal.kind === 'list' || modal.kind === 'backup' || modal.kind === 'report' || modal.kind === 'import';
  return (
    <div className="modal" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className={'mbox ' + (wide ? 'wide' : '')} ref={box} role="dialog" aria-modal="true">
        {modal.kind === 'msg' && <MsgBox build={modal.build} close={close} />}
        {modal.kind === 'confirm' && (
          <>
            <h3>{modal.title}</h3><p className="muted">{modal.body}</p><p className="note">Você pode desfazer logo em seguida.</p>
            <div className="mrow">
              <button className="btn" onClick={close}>Cancelar</button>
              <button className="btn pri danger" onClick={() => { close(); modal.run(); }}>{modal.danger}</button>
            </div>
          </>
        )}
        {modal.kind === 'prompt' && <PromptBox m={modal} close={close} />}
        {modal.kind === 'space' && <SpaceBox sp={modal.sp} close={close} />}
        {modal.kind === 'list' && <ListSettings lid={modal.lid} close={close} />}
        {modal.kind === 'password' && <PasswordBox close={close} />}
        {modal.kind === 'backup' && <BackupBox close={close} setModal={setModal} />}
        {modal.kind === 'email' && <EmailBox close={close} />}
        {modal.kind === 'request' && <RequestBox lid={modal.lid} close={close} />}
        {modal.kind === 'decide' && <DecideBox r={modal.r} accept={modal.accept} close={close} />}
        {modal.kind === 'report' && <ReportBox scope={modal.scope} close={close} />}
        {modal.kind === 'import' && <ImportBox lid={modal.lid} close={close} />}
      </div>
    </div>
  );
}

/** Liga/desliga o aviso das notificações por e-mail para a própria pessoa. */
function EmailBox({ close }) {
  const { S, act } = useApp();
  const u = S.users.find(x => x.id === S.me?.id) || {};
  const [email, setEmail] = useState(u.email || '');
  const [on, setOn] = useState(u.notifyEmail ?? true);
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const save = async e => {
    e.preventDefault();
    if (on && !valid) return;
    close();
    await act(() => api.notifyEmail({ on, email: email.trim() || undefined }), on ? 'Notificações por e-mail ligadas' : 'Notificações por e-mail desligadas', { undoable: false });
  };
  return (
    <form onSubmit={save} className="mgrid">
      <h3>Notificações por e-mail</h3>
      <p className="muted" style={{ margin: 0 }}>Cada notificação do sino (solicitações, comentários, menções, atribuições e mudanças de status) também chega no seu e-mail, com um botão para abrir no sistema.</p>
      <label className="fld"><span>Seu e-mail</span><input className="inp" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="voce@empresa.com.br" /></label>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} style={{ width: 18, height: 18 }} />
        <span>Enviar as notificações para este e-mail</span>
      </label>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn pri" disabled={on && !valid}>Salvar</button></div>
    </form>
  );
}

/** Quem só visualiza pede uma tarefa; o administrador recebe na caixa de entrada. */
function RequestBox({ lid, close }) {
  const { S, act } = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [list, setList] = useState(lid || (S.lists.find(l => l.kind === 'radar') || S.lists[0])?.id || '');
  const send = async e => {
    e.preventDefault();
    if (!title.trim()) return;
    close();
    await act(() => api.createRequest({ title, body, list_id: +list || null }), 'Solicitação enviada. Você será avisado da resposta.', { undoable: false });
  };
  return (
    <form onSubmit={send} className="mgrid">
      <h3>Solicitar nova tarefa</h3>
      <p className="muted" style={{ margin: 0 }}>O Vinícius recebe o pedido e decide se aceita. Você é avisado da resposta e, se for aceita, de quando começar e terminar.</p>
      <label className="fld"><span>O que precisa ser feito</span><input className="inp" value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Mostrar o motivo de cada perfil fora dos filtros" autoFocus maxLength={300} /></label>
      <label className="fld"><span>Detalhes (opcional)</span><textarea className="inp" rows={5} value={body} onChange={e => setBody(e.target.value)} placeholder="Onde, por quê, exemplo, prazo desejado..." /></label>
      <label className="fld"><span>Lista</span><select className="inp" value={list} onChange={e => setList(e.target.value)}>{S.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn pri" disabled={!title.trim()}><I n="send" size={14} />Enviar solicitação</button></div>
    </form>
  );
}

/** Administrador aceita (vira tarefa) ou recusa (com motivo) uma solicitação. */
function DecideBox({ r, accept, close }) {
  const { S, act } = useApp();
  const [title, setTitle] = useState(r.title);
  const [list, setList] = useState(r.list_id || (S.lists.find(l => l.kind === 'radar') || S.lists[0])?.id || '');
  const [priority, setPriority] = useState('P3');
  const [due, setDue] = useState('');
  const [reply, setReply] = useState('');
  const dc = r.source === 'devcentral';
  const who = dc ? 'DevCentral' : S.users.find(u => u.id === r.requester_id)?.name || 'a pessoa';
  const send = async e => {
    e.preventDefault();
    close();
    await act(() => api.decideRequest(r.id, accept ? { accept: true, title, list_id: +list, priority, due, reply } : { accept: false, reply }),
      dc ? (accept ? 'Aprovada no DevCentral: tarefa criada e pull request (draft) solicitado.' : 'Proposta recusada no DevCentral.')
        : accept ? `Aceita. ${who} foi avisado(a).` : `Recusada. ${who} foi avisado(a).`, { undoable: false });
  };
  return (
    <form onSubmit={send} className="mgrid">
      <h3>{accept ? 'Aceitar solicitação' : 'Recusar solicitação'}</h3>
      <p className="muted" style={{ margin: 0 }}>De <b>{who}</b>: {r.title}</p>
      {dc && <p className="note" style={{ margin: 0 }}>{accept ? 'Ao aceitar, o DevCentral aprova a proposta e abre o pull request (draft) da branch.' : 'Ao recusar, a proposta é descartada no DevCentral.'}</p>}
      {accept && <>
        <label className="fld"><span>Título da tarefa</span><input className="inp" value={title} onChange={e => setTitle(e.target.value)} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <label className="fld"><span>Lista</span><select className="inp" value={list} onChange={e => setList(e.target.value)}>{S.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <label className="fld"><span>Prioridade</span><select className="inp" value={priority} onChange={e => setPriority(e.target.value)}><option value="P1">P1 Urgente</option><option value="P2">P2 Alta</option><option value="P3">P3 Normal</option><option value="P4">P4 Baixa</option></select></label>
          <label className="fld"><span>Prazo</span><input className="inp" type="date" value={due} onChange={e => setDue(e.target.value)} /></label>
        </div>
      </>}
      <label className="fld"><span>{accept ? 'Mensagem (opcional)' : 'Motivo (opcional)'}</span><textarea className="inp" rows={3} value={reply} onChange={e => setReply(e.target.value)} /></label>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button>
        <button className={'btn pri ' + (accept ? '' : 'danger')} disabled={accept && !title.trim()}>{accept ? 'Aceitar e criar tarefa' : 'Recusar'}</button></div>
    </form>
  );
}

// Mensagem de validação: quem envia escolhe os destinatários (nenhum = saudação genérica).
function MsgBox({ build, close }) {
  const { S, notify } = useApp();
  const [to, setTo] = useState([]);
  const people = S.users.filter(u => u.active && u.id !== S.me?.id);
  const sel = people.filter(u => to.includes(u.id));
  const txt = build(sel.map(u => u.name.split(' ')[0]));
  const mails = sel.map(u => u.email).filter(Boolean);
  const flip = id => setTo(to.includes(id) ? to.filter(x => x !== id) : [...to, id]);
  return (
    <>
      <h3>Mensagem de validação</h3>
      <p className="muted">Escolha para quem é a mensagem. O texto fica pronto para colar no WhatsApp ou e-mail, junto com o link do sistema.</p>
      <div className="fld" style={{ margin: '10px 0' }}><span>Para</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {people.map(u => <button key={u.id} type="button" className={'chip ' + (to.includes(u.id) ? 'acc' : '')} aria-pressed={to.includes(u.id)} onClick={() => flip(u.id)}>{to.includes(u.id) && <I n="check" size={12} />}{u.name}</button>)}
          {!people.length && <span className="note">Nenhuma outra pessoa cadastrada.</span>}
        </div>
      </div>
      <textarea className="inp" readOnly value={txt} />
      <div className="mrow">
        <button className="btn" onClick={close}>Fechar</button>
        {mails.length > 0 && <a className="btn" href={'mailto:' + mails.join(',') + '?subject=' + encodeURIComponent('Validação da etapa') + '&body=' + encodeURIComponent(txt)}><I n="send" size={14} />Abrir no e-mail</a>}
        <button className="btn pri" onClick={() => navigator.clipboard.writeText(txt).then(() => notify('Mensagem copiada'))}><I n="copy" size={14} />Copiar mensagem</button>
      </div>
    </>
  );
}

function PromptBox({ m, close }) {
  const [v, setV] = useState(m.value || '');
  return (
    <form onSubmit={e => { e.preventDefault(); if (v.trim()) { close(); m.run(v.trim()); } }}>
      <h3>{m.title}</h3>
      <label className="fld" style={{ marginTop: 12 }}><span>{m.label}</span><input className="inp" value={v} onChange={e => setV(e.target.value)} autoFocus /></label>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn pri" disabled={!v.trim()}>{m.ok}</button></div>
    </form>
  );
}

function SpaceBox({ sp, close }) {
  const { act } = useApp();
  const [name, setName] = useState(sp?.name || '');
  const [color, setColor] = useState(sp?.color || COLORS[0]);
  const save = async e => {
    e.preventDefault();
    if (!name.trim()) return;
    close();
    if (sp) await act(() => api.updateSpace(sp.id, { name, color }), 'Espaço atualizado');
    else { const r = await act(() => api.createSpace({ name, color }), 'Espaço criado'); if (r?.id) go('s/' + r.id); }
  };
  return (
    <form onSubmit={save} className="mgrid">
      <h3>{sp ? 'Editar espaço' : 'Novo espaço'}</h3>
      <p className="muted" style={{ margin: 0 }}>{sp ? '' : 'Um espaço agrupa pastas, listas e documentos de um time ou projeto. Ele já nasce com uma lista.'}</p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span className="sp-ic" style={{ background: color, width: 44, height: 44, fontSize: 20, borderRadius: 12 }}>{(name || '?')[0].toUpperCase()}</span>
        <input className="inp" value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Marketing, Produto, Clientes" autoFocus />
      </div>
      <div className="fld"><span>Cor</span><ColorPick value={color} onChange={setColor} /></div>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn pri" disabled={!name.trim()}>{sp ? 'Salvar' : 'Criar espaço'}</button></div>
    </form>
  );
}

function ListSettings({ lid, close }) {
  const { S, act } = useApp();
  const l = listById(S, lid);
  const [tab, setTab] = useState('status');
  const [sts, setSts] = useState(() => l.statuses.map(s => ({ ...s })));
  const [fname, setFname] = useState('');
  const [ftype, setFtype] = useState('text');
  const [fopts, setFopts] = useState('');
  if (!l) return null;
  const fields = fieldsOf(S, lid);
  const setSt = (i, patch) => setSts(sts.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i, d) => { const a = [...sts]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); setSts(a); };
  const saveStatuses = () => act(() => api.updateList(lid, { statuses: sts }), 'Status da lista salvos');
  const addField = e => {
    e.preventDefault();
    if (!fname.trim()) return;
    const options = ftype === 'select' ? fopts.split(',').map((n, i) => ({ n: n.trim(), c: COLORS[i % COLORS.length] })).filter(o => o.n) : [];
    act(() => api.createField({ list_id: lid, name: fname, type: ftype, options }), 'Campo criado').then(() => { setFname(''); setFopts(''); });
  };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <h3 style={{ flex: 1, margin: 0 }}>Configurar “{l.name}”</h3>
        <button className="ibtn" onClick={close} aria-label="Fechar"><I n="x" /></button>
      </div>
      <p className="note" style={{ margin: '4px 0 14px' }}>{pathOf(S, lid).map(x => x.name).join(' / ')}</p>
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={tab === 'status' ? 'on' : ''} onClick={() => setTab('status')}>Status</button>
        <button className={tab === 'fields' ? 'on' : ''} onClick={() => setTab('fields')}>Campos personalizados</button>
        <button className={tab === 'mod' ? 'on' : ''} onClick={() => setTab('mod')}>Recursos</button>
      </div>

      {tab === 'status' && (
        <>
          <p className="note" style={{ marginTop: 0 }}>Cada lista tem seus próprios status. O tipo define o comportamento: <b>Pausa o SLA</b> congela o relógio; precisa existir um único <b>Concluído</b>.</p>
          <div className="status-ed">
            {sts.map((s, i) => (
              <div key={i} className="srow">
                <input type="color" value={s.c} onChange={e => setSt(i, { c: e.target.value })} aria-label="Cor" />
                <input className="inp" value={s.n} onChange={e => setSt(i, { n: e.target.value })} style={{ height: 32 }} />
                <select className="inp" value={s.type} onChange={e => setSt(i, { type: e.target.value })} style={{ height: 32 }}>
                  {STATUS_TYPES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </select>
                <span style={{ display: 'flex' }}>
                  {i > 0 && <button className="ibtn" onClick={() => move(i, -1)} aria-label="Subir" title="Subir"><I n="down" style={{ transform: 'rotate(180deg)' }} /></button>}
                  {sts.length > 1 && <button className="ibtn" onClick={() => setSts(sts.filter((_, j) => j !== i))} aria-label="Remover"><I n="trash" /></button>}
                </span>
              </div>
            ))}
          </div>
          <div className="mrow" style={{ justifyContent: 'space-between' }}>
            <button className="btn sm" onClick={() => setSts([...sts, { k: 'st' + Date.now().toString(36), n: 'Novo status', c: COLORS[sts.length % COLORS.length], type: 'active' }])}><I n="plus" size={13} />Adicionar status</button>
            <button className="btn pri" onClick={saveStatuses}>Salvar status</button>
          </div>
        </>
      )}

      {tab === 'fields' && (
        <>
          {fields.length ? fields.map(f => (
            <div key={f.id} className="subrow" style={{ border: '1px solid var(--line)', borderRadius: 8, marginBottom: 6 }}>
              <I n={{ text: 'type', number: 'hash', money: 'hash', date: 'cal', select: 'down', checkbox: 'checkc', url: 'link' }[f.type]} size={15} />
              <span className="t" style={{ cursor: 'default' }}>{f.name}</span>
              <span className="chip">{FIELD_TYPES[f.type]}</span>
              {f.options.map(o => <span key={o.k} className="pill" style={{ background: o.c }}>{o.n}</span>)}
              <button className="ibtn" onClick={() => act(() => api.deleteField(f.id), 'Campo excluído')} aria-label="Excluir campo"><I n="trash" /></button>
            </div>
          )) : <p className="note">Nenhum campo ainda. Campos aparecem na tarefa, na lista e na tabela.</p>}
          <form onSubmit={addField} style={{ display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: 8, marginTop: 12 }}>
            <input className="inp" value={fname} onChange={e => setFname(e.target.value)} placeholder="Nome do campo (ex.: Pontos, Cliente)" />
            <select className="inp" value={ftype} onChange={e => setFtype(e.target.value)}>{Object.entries(FIELD_TYPES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <button className="btn pri">Criar</button>
            {ftype === 'select' && <input className="inp" style={{ gridColumn: '1 / -1' }} value={fopts} onChange={e => setFopts(e.target.value)} placeholder="Opções separadas por vírgula: Baixo, Médio, Alto" />}
          </form>
        </>
      )}

      {tab === 'mod' && (
        <div className="mgrid">
          {[['sla', 'SLA ITIL', 'Prioridade por impacto × urgência, relógio em horas úteis e aba SLA.'], ['stages', 'Etapas e cronograma', 'Gantt por etapas com validação e burndown.']].map(([k, n, d]) => (
            <label key={k} className="subrow" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!l.settings[k]} onChange={e => act(() => api.updateList(lid, { settings: { ...l.settings, [k]: e.target.checked } }), n + (e.target.checked ? ' ativado' : ' desativado'))} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
              <span><b style={{ display: 'block' }}>{n}</b><span className="note">{d}</span></span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}
const FIELD_TYPES = { text: 'Texto', number: 'Número', money: 'Dinheiro', date: 'Data', select: 'Lista suspensa', checkbox: 'Caixa de seleção', url: 'Link' };

function PasswordBox({ close }) {
  const { act } = useApp();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  return (
    <form onSubmit={async e => { e.preventDefault(); try { await act(() => api.changePassword({ current: cur, password: pw }), 'Senha alterada', { undoable: false, rethrow: true }); close(); } catch { /* aviso já mostrado */ } }} className="mgrid">
      <h3>Trocar minha senha</h3>
      <label className="fld"><span>Senha atual</span><PwInput value={cur} onChange={e => setCur(e.target.value)} autoComplete="current-password" /></label>
      <label className="fld"><span>Nova senha (mín. 8)</span><PwInput minLength={8} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /></label>
      <div className="mrow"><button type="button" className="btn" onClick={close}>Cancelar</button><button className="btn pri" disabled={pw.length < 8 || !cur}>Salvar</button></div>
    </form>
  );
}

function BackupBox({ close, setModal }) {
  const { S, act, notify } = useApp();
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState('');
  const importIt = async () => {
    let r;
    try { r = JSON.parse(txt); } catch { setErr('JSON inválido.'); return; }
    try { await act(() => api.importState(r), 'Backup importado', { rethrow: true }); close(); } catch (e) { setErr(e.message); }
  };
  return (
    <>
      <h3>Backup e importação</h3>
      <p className="muted">Baixe o backup completo (JSON). Para restaurar, escolha um arquivo ou cole o conteúdo. Aceita também o backup do painel antigo. Pessoas, anexos e páginas não entram no backup.</p>
      <div className="row-gap">
        <a className="btn pri" href="/api/export"><I n="download" size={14} />Baixar backup</a>
        <button className="btn" onClick={() => navigator.clipboard.writeText(JSON.stringify(S)).then(() => notify('JSON copiado'))}><I n="copy" size={14} />Copiar JSON</button>
        <label className="btn">Escolher arquivo<input type="file" accept=".json,application/json" hidden onChange={e => e.target.files[0]?.text().then(setTxt)} /></label>
      </div>
      <textarea className="inp" style={{ marginTop: 12 }} value={txt} onChange={e => { setTxt(e.target.value); setErr(''); }} placeholder="Cole aqui um backup JSON para importar" />
      {err && <p className="err">{err}</p>}
      <div className="mrow" style={{ justifyContent: 'space-between' }}>
        <button className="btn danger" onClick={() => setModal({ kind: 'confirm', title: 'Restaurar o conteúdo original da ata?', body: 'Todo o andamento, espaços e listas criados serão substituídos pelo conteúdo da reunião de 04/12. Faça um backup antes.', danger: 'Restaurar', run: () => act(() => api.reset(), 'Conteúdo original restaurado') })}>Restaurar conteúdo original</button>
        <span className="row-gap"><button className="btn" onClick={close}>Fechar</button><button className="btn pri" disabled={!txt.trim()} onClick={importIt}>Importar</button></span>
      </div>
    </>
  );
}

// Ações que gravam: escondidas para convidado e somente visualização (o servidor recusaria).
const WRITE_ACTS = ['Nova tarefa', 'Novo espaço', 'Desfazer a última mudança', 'Importar documento como tarefas', 'Pessoas e permissões'];

/** Paleta de comandos (Ctrl+K): tarefas, listas, espaços, páginas e ações. */
export function Palette({ close, open, newTask, setModal }) {
  const { S, undo } = useApp();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const acts = [
      { g: 'Ações', k: 'Nova tarefa', hint: 'N', icon: 'plus', run: () => newTask() },
      { g: 'Ações', k: 'Novo espaço', hint: '', icon: 'layers', run: () => setModal({ kind: 'space' }) },
      { g: 'Ações', k: 'Desfazer a última mudança', hint: '', icon: 'undo', run: undo },
      { g: 'Ações', k: 'Importar documento como tarefas', hint: 'Word · PDF · Excel', icon: 'upload', run: () => setModal({ kind: 'import' }) },
      { g: 'Ações', k: 'Relatórios (PDF e Excel)', hint: 'SLA · ITIL', icon: 'report', run: () => setModal({ kind: 'report' }) },
      { g: 'Ações', k: 'Relatórios de projeto (avulsos)', hint: 'PDF · Word · Excel', icon: 'report', run: () => go('relatorios') },
      { g: 'Ações', k: 'Caixa de entrada', hint: '', icon: 'inbox', run: () => go('inbox') },
      { g: 'Ações', k: 'Atividade da equipe', hint: '', icon: 'pulse', run: () => go('atividade') },
      { g: 'Ações', k: 'Pessoas e permissões', hint: '', icon: 'people', run: () => go('pessoas') },
    ].filter(a => !['guest', 'viewer'].includes(S.me?.role) || !WRITE_ACTS.includes(a.k));
    const nav = [
      ...S.spaces.map(s => ({ g: 'Espaços e listas', k: s.name, hint: 'espaço', icon: 'layers', run: () => go('s/' + s.id) })),
      ...S.lists.map(l => ({ g: 'Espaços e listas', k: l.name, hint: pathOf(S, l.id).slice(0, -1).map(x => x.name).join(' / '), icon: 'list', run: () => go('l/' + l.id) })),
      ...S.pages.map(p => ({ g: 'Docs', k: p.title, hint: 'página', icon: 'doc', run: () => go('p/' + p.id) })),
    ];
    const tasks = S.tasks.map(t => ({ g: 'Tarefas', k: `${t.id} · ${t.t}`, hint: statusOfTask(S, t).n, c: statusOfTask(S, t).c, run: () => open(t.id), body: t.d }));
    const ql = q.trim().toLowerCase();
    if (!ql) return [...acts.slice(0, 3), ...nav.slice(0, 6), ...tasks.filter(t => S.tasks.find(x => t.k.startsWith(x.id + ' '))).slice(0, 6)];
    const words = ql.split(/\s+/);
    const hit = x => words.every(w => (x.k + ' ' + x.hint + ' ' + (x.body || '')).toLowerCase().includes(w));
    return [...tasks.filter(hit).slice(0, 10), ...nav.filter(hit).slice(0, 6), ...acts.filter(hit)];
  }, [q, S, open, newTask, undo, setModal]);
  useEffect(() => setI(0), [q]);
  const run = x => { close(); x.run(); };
  let lastG = null;
  return (
    <div className="modal" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="pal" role="dialog" aria-label="Buscar">
        <div className="ph">
          <I n="search" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar tarefas, listas, docs ou ações…"
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(items.length - 1, x + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
              else if (e.key === 'Enter' && items[i]) run(items[i]);
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list">
          {items.length ? items.map((x, j) => {
            const head = x.g !== lastG ? <div className="grp" key={'g' + j}>{x.g}</div> : null;
            lastG = x.g;
            return [head, (
              <button key={x.g + x.k + j} className={j === i ? 'on' : ''} onMouseEnter={() => setI(j)} onClick={() => run(x)}>
                {x.c ? <Dot c={x.c} /> : <I n={x.icon} size={16} />}<span className="t">{x.k}</span><small>{x.hint}</small>
              </button>
            )];
          }) : <p className="muted" style={{ padding: 16, margin: 0 }}>Nada encontrado para “{q}”.</p>}
        </div>
        <div className="pal-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>N</kbd> nova tarefa</span></div>
      </div>
    </div>
  );
}
