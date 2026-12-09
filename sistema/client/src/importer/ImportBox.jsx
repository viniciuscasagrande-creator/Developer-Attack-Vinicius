// Janela "Importar documento": lê Word, PDF, Excel, CSV ou texto no navegador, mostra as tarefas
// encontradas para revisar (título, tipo ITIL, prioridade, prazo) e cria tudo numa lista, com as imagens anexadas.
import { useMemo, useState } from 'react';
import { TIPOS } from '@shared/domain.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { pathOf, PRIOS, go } from '../model.js';
import { ACCEPT, readDocument } from './parse.js';
import { toTasks, STRATEGIES, shrinkImage, toBase64 } from './transform.js';

export default function ImportBox({ lid, close }) {
  const { S, act, notify } = useApp();
  const [doc, setDoc] = useState(null);
  const [res, setRes] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [open, setOpen] = useState(null);
  const [dest, setDest] = useState(lid ? 'l:' + lid : 'new');
  const [space, setSpace] = useState(() => S.lists.find(l => l.id === lid)?.space_id || S.spaces[0]?.id);
  const [listName, setListName] = useState('');
  const [tags, setTags] = useState(true);
  const [imgs, setImgs] = useState(true);
  const [progress, setProgress] = useState('');

  const load = async file => {
    if (!file) return;
    setErr(''); setBusy('read'); setDoc(null); setRes(null);
    try {
      const d = await readDocument(file);
      const r = toTasks(d);
      setDoc(d); setRes(r); setTasks(r.tasks); setListName(r.title.slice(0, 80));
      if (!r.tasks.length) setErr('Não encontrei tarefas neste documento. Tente outro modo de leitura ou outro arquivo.');
    } catch (e) { setErr(e.message || String(e)); } finally { setBusy(''); }
  };
  const restrategy = s => { const r = toTasks(doc, s); setRes(r); setTasks(r.tasks); setOpen(null); };
  const upd = (i, patch) => setTasks(ts => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const chosen = tasks.filter(t => t.include);
  const nImg = chosen.reduce((s, t) => s + t.images.length, 0);
  const lists = useMemo(() => S.lists.map(l => ({ id: l.id, name: pathOf(S, l.id).map(x => x.name).join(' / ') })), [S]);

  const run = async () => {
    setErr(''); setBusy('save');
    try {
      const body = {
        source: doc.name,
        tasks: chosen.map(t => ({ key: t.key, t: t.t, d: t.d, tipo: t.tipo, priority: t.priority, due: t.due, section: tags ? t.section : '', checklist: t.checklist })),
        ...(dest === 'new' ? { new_list: { space_id: +space, name: listName.trim() || doc.title } } : { list_id: +dest.slice(2) }),
      };
      const r = await act(() => api.importTasks(body), null, { rethrow: true, undoable: false });
      const ids = new Map(r.created.map(c => [c.key, c.id]));
      let sent = 0, fail = 0;
      if (imgs) {
        for (const t of chosen) {
          const id = ids.get(t.key); if (!id) continue;
          for (const im of t.images) {
            setProgress(`Anexando evidências ${++sent} de ${nImg}…`);
            const s = await shrinkImage(im);
            try { await api.addAttachment(id, { name: s.name, mime: s.mime, data: toBase64(s.data) }); } catch { fail++; }
          }
        }
      }
      setProgress('');
      notify(`${r.created.length} tarefa(s) criada(s)${r.skipped ? `, ${r.skipped} já existiam` : ''}${imgs && sent ? ` · ${sent - fail} evidência(s) anexada(s)` : ''}${fail ? ` · ${fail} anexo(s) falharam` : ''}`);
      close();
      go(`l/${r.list_id}/lista`);
    } catch (e) { setErr(e.message || String(e)); setProgress(''); } finally { setBusy(''); }
  };

  return (
    <div className="mgrid imp">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="imp-ic"><I n="upload" size={18} /></span>
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: 0 }}>Importar documento como tarefas</h3>
          <span className="note">Word, PDF, Excel, CSV, Markdown ou texto. O arquivo é lido no seu navegador; você revisa antes de criar.</span>
        </div>
        <button className="ibtn" onClick={close} aria-label="Fechar"><I n="x" /></button>
      </div>

      {!res && (
        <label className={'imp-drop ' + (drag ? 'on' : '')} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}>
          <input type="file" accept={ACCEPT} hidden onChange={e => load(e.target.files[0])} />
          <I n="upload" size={28} />
          <b>{busy === 'read' ? 'Lendo o documento…' : 'Arraste o arquivo aqui ou clique para escolher'}</b>
          <span className="note">Títulos, tabelas, listas e parágrafos viram tarefas. Critérios de aceite viram checklist, imagens viram evidências anexadas e cada tarefa recebe tipo ITIL e prioridade (SLA).</span>
        </label>
      )}

      {res && <>
        <div className="imp-head">
          <span><b>{doc.name}</b> · {tasks.length} encontrada(s) · <b>{chosen.length}</b> selecionada(s){nImg ? ` · ${nImg} imagem(ns)` : ''}</span>
          <span className="row-gap">
            {res.strategies.length > 1 && (
              <select className="inp" style={{ height: 30, width: 'auto' }} value={res.strategy} onChange={e => restrategy(e.target.value)} aria-label="Modo de leitura">
                {res.strategies.map(s => <option key={s} value={s}>{STRATEGIES[s]}</option>)}
              </select>
            )}
            <button className="btn sm ghost" onClick={() => { setRes(null); setDoc(null); setTasks([]); }}>Trocar arquivo</button>
          </span>
        </div>

        <div className="imp-list">
          <div className="imp-row imp-th">
            <input type="checkbox" checked={chosen.length === tasks.length} onChange={e => setTasks(ts => ts.map(t => ({ ...t, include: e.target.checked })))} aria-label="Selecionar todas" />
            <span>Tarefa</span><span>Tipo ITIL</span><span>Prioridade</span><span>Prazo</span><span />
          </div>
          {tasks.map((t, i) => (
            <div key={i} className={'imp-item ' + (t.include ? '' : 'off')}>
              <div className="imp-row">
                <input type="checkbox" checked={t.include} onChange={e => upd(i, { include: e.target.checked })} aria-label="Importar esta tarefa" />
                <input className="inp" value={t.t} onChange={e => upd(i, { t: e.target.value })} maxLength={300} />
                <select className="inp" value={t.tipo} onChange={e => upd(i, { tipo: e.target.value })}>{TIPOS.map(x => <option key={x}>{x}</option>)}</select>
                <select className="inp" value={t.priority} onChange={e => upd(i, { priority: e.target.value })}>{PRIOS.map(p => <option key={p.k} value={p.k}>{p.k} {p.n}</option>)}</select>
                <input className="inp" type="date" value={t.due || ''} onChange={e => upd(i, { due: e.target.value })} />
                <button className="ibtn" onClick={() => setOpen(open === i ? null : i)} aria-label="Ver detalhes" title="Ver descrição, checklist e evidências"><I n={open === i ? 'down' : 'chev'} /></button>
              </div>
              <div className="imp-meta">
                {t.section && <span className="chip">{t.section}</span>}
                {t.checklist.length > 0 && <span className="chip"><I n="ckl" size={12} />{t.checklist.length} no checklist</span>}
                {t.images.length > 0 && <span className="chip"><I n="clip" size={12} />{t.images.length} evidência(s)</span>}
              </div>
              {open === i && <pre className="imp-desc">{t.d}{t.checklist.length ? '\n\nChecklist:\n' + t.checklist.map(c => '☐ ' + c).join('\n') : ''}</pre>}
            </div>
          ))}
        </div>

        <div className="rep-grid">
          <label className="fld"><span>Criar em</span>
            <select className="inp" value={dest} onChange={e => setDest(e.target.value)}>
              <option value="new">Nova lista (com SLA ITIL)…</option>
              <optgroup label="Listas existentes">{lists.map(l => <option key={l.id} value={'l:' + l.id}>{l.name}</option>)}</optgroup>
            </select>
          </label>
          {dest === 'new' && <>
            <label className="fld"><span>Espaço</span><select className="inp" value={space} onChange={e => setSpace(e.target.value)}>{S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="fld"><span>Nome da lista</span><input className="inp" value={listName} maxLength={80} onChange={e => setListName(e.target.value)} /></label>
          </>}
        </div>
        <div className="row-gap" style={{ gap: 18 }}>
          <label className="ck-line"><input type="checkbox" checked={tags} onChange={e => setTags(e.target.checked)} />Seções do documento viram tags</label>
          {nImg > 0 && <label className="ck-line"><input type="checkbox" checked={imgs} onChange={e => setImgs(e.target.checked)} />Anexar as imagens como evidência ({nImg})</label>}
        </div>
        <div className="mrow" style={{ justifyContent: 'space-between' }}>
          <span className="note">{progress || 'Importar de novo o mesmo arquivo não duplica tarefas.'}</span>
          <span className="row-gap"><button className="btn" onClick={close}>Cancelar</button>
            <button className="btn pri" disabled={!!busy || !chosen.length || (dest === 'new' && !space)} onClick={run}><I n="check" size={14} />{busy === 'save' ? 'Criando…' : `Criar ${chosen.length} tarefa(s)`}</button></span>
        </div>
      </>}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
