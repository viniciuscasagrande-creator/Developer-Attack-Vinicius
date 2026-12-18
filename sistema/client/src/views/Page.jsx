// Docs: páginas em Markdown. A ata ganha links de tempo; a transcrição vira falas pesquisáveis.
import { useEffect, useMemo, useRef, useState } from 'react';
import { mdToHtml } from '../markdown.js';
import { fDT } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { go, timeAgo } from '../model.js';

export default function PageView({ p, arg, confirm, guest }) {
  const { S, act, notify, now } = useApp();
  const [doc, setDoc] = useState(null);
  const [edit, setEdit] = useState(arg === 'editar');
  const [title, setTitle] = useState(p.title);
  const [body, setBody] = useState('');
  const editing = useRef(edit);
  editing.current = edit;
  // Recarrega quando a página muda no servidor, sem apagar o que está sendo digitado no editor.
  useEffect(() => { api.page(p.id).then(d => { setDoc(d); if (!editing.current) setBody(d.body); }).catch(e => notify(e.message, { error: true })); }, [p.id, p.updated_at, notify]);
  useEffect(() => setTitle(p.title), [p.title]);
  const lines = useMemo(() => (doc?.body || '').trim().split('\n').map(l => { const m = l.match(/^\[(\d\d:\d\d)\]\s?(.*)$/); return m ? { t: m[1], x: m[2] } : null; }).filter(Boolean), [doc]);
  const isTranscript = lines.length > 20 && lines.length > (doc?.body || '').split('\n').length * 0.6;
  const trPage = S.pages.find(x => x.id !== p.id && /transcri/i.test(x.title));
  const html = useMemo(() => {
    if (!doc || isTranscript) return '';
    return mdToHtml(doc.body).replace(/\[(\d\d:\d\d)((?:[^\]<]{0,40}))\]/g,
      (_m, t, rest) => (trPage ? `<a class="ts" href="#/p/${trPage.id}/${t}">[${t}${rest}]</a>` : `[${t}${rest}]`));
  }, [doc, isTranscript, trPage]);
  const save = async () => {
    try { await act(() => api.updatePage(p.id, { title, body }), 'Página salva', { undoable: false, rethrow: true }); }
    catch { return; } // falhou: mantém o editor aberto com o texto
    setEdit(false);
    if (arg === 'editar') go('p/' + p.id);
  };
  return (
    <div className="content white">
      <div className="doc-wrap">
        <input className="doc-title" value={title} readOnly={guest} onChange={e => setTitle(e.target.value)} onBlur={() => title.trim() && title !== p.title && act(() => api.updatePage(p.id, { title }), 'Título salvo', { undoable: false })} aria-label="Título" />
        <div className="doc-meta">
          <span><I n="clock" size={13} /> editado {p.updated_at ? timeAgo(p.updated_at, now) : '—'}{p.updated_by ? ' por ' + p.updated_by : ''}</span>
          <span className="spacer" />
          {!guest && !edit && <button className="btn sm" onClick={() => setEdit(true)}><I n="edit" size={14} />Editar</button>}
          {edit && <><button className="btn sm" onClick={() => { setEdit(false); setBody(doc.body); }}>Cancelar</button><button className="btn sm pri" onClick={save}>Salvar</button></>}
          <button className="btn sm ghost" onClick={() => doc && navigator.clipboard.writeText(doc.body).then(() => notify('Conteúdo copiado'))}><I n="copy" size={14} />Copiar</button>
          {!guest && <button className="btn sm ghost danger" onClick={() => confirm({ title: `Excluir “${p.title}”?`, body: 'A página será apagada.', danger: 'Excluir', run: () => act(() => api.deletePage(p.id), 'Página excluída', { undoable: false }).then(r => r !== undefined && go('s/' + p.space_id)) })}><I n="trash" size={14} /></button>}
        </div>
        {doc == null ? <p className="muted">Carregando…</p>
          : edit ? <textarea className="doc-edit" value={body} onChange={e => setBody(e.target.value)} autoFocus placeholder="Escreva em Markdown: # Título, **negrito**, - listas, | tabelas |" />
            : isTranscript ? <Transcript lines={lines} raw={doc.body} at={arg} />
              : (doc.body ? <article className="md" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="muted">Página vazia. {!guest && <button className="lk" onClick={() => setEdit(true)}>Comece a escrever</button>}</p>)}
        {doc && <p className="note" style={{ marginTop: 30 }}>Criada no espaço · última versão {fDT(p.updated_at)}</p>}
      </div>
    </div>
  );
}

function Transcript({ lines, at }) {
  const [q, setQ] = useState('');
  const box = useRef(null);
  const ql = q.trim().toLowerCase();
  const shown = ql ? lines.filter(r => r.x.toLowerCase().includes(ql)) : lines;
  const target = useMemo(() => {
    if (!at || !/^\d\d:\d\d$/.test(at) || !lines.length) return null;
    const [a, b] = at.split(':').map(Number), sec = a * 60 + b;
    let best = lines[0];
    for (const r of lines) { const [x, y] = r.t.split(':').map(Number); if (x * 60 + y <= sec) best = r; }
    return best.t;
  }, [at, lines]);
  useEffect(() => {
    if (!target || ql) return;
    box.current?.querySelector(`[data-t="${target}"]`)?.scrollIntoView({ block: 'center' });
  }, [target, ql]);
  const hl = s => {
    if (!ql) return s;
    return s.split(new RegExp('(' + ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi')).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
  };
  return (
    <>
      <div className="row-gap" style={{ marginBottom: 12, position: 'sticky', top: 0, background: 'var(--surface)', padding: '8px 0', zIndex: 1 }}>
        <label className="search" style={{ flex: 1 }}><I n="search" /><input data-search value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar na transcrição (ex.: Camila, coletados, +100 mil)" /></label>
        <span className="note">{shown.length} de {lines.length} falas</span>
      </div>
      <div ref={box}>
        {shown.map((r, i) => <div key={i} className={'tr ' + (r.t === target && !ql ? 'hl' : '')} data-t={r.t}><time>{r.t}</time><span>{hl(r.x)}</span></div>)}
      </div>
    </>
  );
}
