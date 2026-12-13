// Central de relatórios de projeto (avulsos): lista com filtros, modelos, criação a partir de modelo e importação de arquivo.
// Esses relatórios não dependem de tarefas nem de ordens de serviço; pertencem a um projeto (espaço) ou são gerais.
import { useMemo, useRef, useState } from 'react';
import { prioOf, PN } from '@shared/domain.js';
import { REPORT_STATUS, statusInfo, TEMPLATES, fromTemplate } from '@shared/reportdoc.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { Empty, MoreMenu } from '../ui.jsx';
import { go, timeAgo } from '../model.js';
import { PRIO_HEX } from './common.js';
import { ACCEPT, readReportFile, readPastedText } from './io.js';

const KEY = 'dav-rp-filters';

export default function ReportsPage({ view, guest, confirm }) {
  const { S, act, now } = useApp();
  const [f, setF] = useState(() => { try { return { q: '', space: 'all', status: 'all', tab: 'reports', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { q: '', space: 'all', status: 'all', tab: 'reports' }; } });
  const set = p => setF(x => { const n = { ...x, ...p }; localStorage.setItem(KEY, JSON.stringify({ ...n, q: '' })); return n; });
  // A aba e as janelas vêm do menu lateral (rota): #/relatorios, #/relatorios/modelos, #/relatorios/novo, #/relatorios/importar.
  const tab = view === 'modelos' && !guest ? 'templates' : 'reports';
  const dlg = guest ? null : view === 'novo' ? 'new' : view === 'importar' || view === 'colar' ? 'import' : null;
  const setDlg = k => go(k === 'new' ? 'relatorios/novo' : k === 'import' ? 'relatorios/importar' : tab === 'templates' ? 'relatorios/modelos' : 'relatorios');
  const all = S.reports || [];
  const reports = all.filter(r => !r.template), templates = all.filter(r => r.template);

  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return (tab === 'templates' ? templates : reports).filter(r =>
      (f.space === 'all' || (f.space === 'none' ? r.space_id == null : r.space_id === +f.space))
      && (tab === 'templates' || f.status === 'all' || r.status === f.status)
      && (!q || [r.code, r.title, r.project, r.client, r.tipo, ...(r.tags || [])].join(' ').toLowerCase().includes(q)));
  }, [f, tab, reports, templates]);

  const count = k => reports.filter(r => r.status === k).length;
  const menu = r => [
    { icon: 'edit', label: 'Abrir', run: () => go('r/' + r.id) },
    !guest && { icon: 'copy', label: r.template ? 'Novo relatório com este modelo' : 'Duplicar', run: () => act(() => api.duplicateReport(r.id), r.template ? 'Relatório criado do modelo' : 'Relatório duplicado', { undoable: false }).then(x => x?.id && go('r/' + x.id)) },
    !guest && !r.template && { icon: 'files', label: 'Salvar como modelo', run: () => act(() => api.duplicateReport(r.id, { template: true, title: r.title }), 'Modelo salvo', { undoable: false }) },
    !guest && 'hr',
    !guest && { icon: 'trash', label: 'Excluir', danger: true, run: () => confirm({ title: `Excluir “${r.title}”?`, body: 'O relatório e todas as versões anteriores serão apagados. Exporte o pacote antes, se quiser guardar.', danger: 'Excluir relatório', run: () => act(() => api.deleteReport(r.id), 'Relatório excluído', { undoable: false }) }) },
  ];

  return (
    <div className="content">
      <div className="pad rp-page">
        <div className="rp-head-row">
          <div style={{ minWidth: 0 }}>
            <h2>{tab === 'templates' ? 'Modelos salvos' : 'Relatórios de projeto'}</h2>
            <p className="note">{tab === 'templates' ? 'Modelos para criar relatórios novos com a mesma estrutura.' : 'Independentes das tarefas e ordens de serviço, ligados a um projeto. Saem com a logo e a gestão por SLA (ITIL) em PDF, Word e Excel.'}</p>
          </div>
          {!guest && <div className="row-gap">
            <button className="btn" onClick={() => go('relatorios/colar')}><I n="copy" size={15} />Colar texto</button>
            <button className="btn" onClick={() => setDlg('import')}><I n="upload" size={15} />Importar arquivo</button>
            <button className="btn pri" onClick={() => setDlg('new')}><I n="plus" size={15} />Novo relatório</button>
          </div>}
        </div>

        {tab === 'reports' && <div className="rp-kpis">
          <button className={f.status === 'all' ? 'on' : ''} onClick={() => set({ status: 'all' })}><b>{reports.length}</b><span>Todos</span></button>
          {REPORT_STATUS.map(s => <button key={s.k} className={f.status === s.k ? 'on' : ''} onClick={() => set({ status: f.status === s.k ? 'all' : s.k })}><b style={{ color: s.c }}>{count(s.k)}</b><span>{s.n}</span></button>)}
        </div>}

        <div className="rp-bar">
          <input className="inp" style={{ maxWidth: 280 }} placeholder="Buscar código, título, cliente, tag…" value={f.q} onChange={e => set({ q: e.target.value })} data-search />
          <select className="inp" style={{ width: 'auto' }} value={f.space} onChange={e => set({ space: e.target.value })} aria-label="Projeto">
            <option value="all">Todos os projetos</option>
            <option value="none">Geral (sem projeto)</option>
            {S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {tab === 'reports' && <select className="inp" style={{ width: 'auto' }} value={f.status} onChange={e => set({ status: e.target.value })} aria-label="Status">
            <option value="all">Todos os status</option>
            {REPORT_STATUS.map(s => <option key={s.k} value={s.k}>{s.n}</option>)}
          </select>}
          <span className="note" style={{ marginLeft: 'auto' }}>{rows.length} de {tab === 'templates' ? templates.length : reports.length}</span>
        </div>

        {!rows.length ? (
          <Empty icon="report" title={all.length ? 'Nada com esses filtros' : 'Nenhum relatório ainda'}>
            {!guest && !all.length && <>Crie um a partir de um modelo ou importe um arquivo (Word, PDF, Excel, Markdown ou pacote exportado).</>}
          </Empty>
        ) : (
          <div className="rp-list">
            {rows.map(r => {
              const p = prioOf(r.imp ?? 3, r.urg ?? 3), st = statusInfo(r.status);
              return (
                <div key={r.id} className="rp-row" onClick={e => !e.target.closest('button') && go('r/' + r.id)} role="link" tabIndex={0} onKeyDown={e => e.key === 'Enter' && go('r/' + r.id)}>
                  <span className="rp-code">{r.template ? 'MODELO' : r.code}</span>
                  <div className="rp-main">
                    <b>{r.title}</b>
                    <span className="note">{r.project || 'Geral'}{r.client ? ' · ' + r.client : ''}{r.tipo ? ' · ' + r.tipo : ''}{r.tags?.length ? ' · ' + r.tags.map(t => '#' + t).join(' ') : ''}</span>
                  </div>
                  <span className="chip" style={{ background: PRIO_HEX[p] + '1f', color: PRIO_HEX[p] }}>{PN[p]}</span>
                  <span className="chip" style={{ background: st.c + '22', color: st.c }}>{st.n}</span>
                  <span className="note rp-ver">v{r.version} · {timeAgo(r.updated_at, now)}{r.updated_by ? ' · ' + r.updated_by : ''}</span>
                  <MoreMenu items={menu(r)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {dlg === 'new' && <NewReport close={() => setDlg(null)} templates={templates} />}
      {dlg === 'import' && <ImportReport key={view} paste={view === 'colar'} close={() => setDlg(null)} />}
    </div>
  );
}

function Dialog({ title, close, children }) {
  return (
    <div className="modal" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="mbox wide" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mgrid">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/brand/shield-64.png" alt="" width={32} height={32} style={{ borderRadius: 8 }} />
            <h3 style={{ margin: 0, flex: 1 }}>{title}</h3>
            <button className="ibtn" onClick={close} aria-label="Fechar"><I n="x" /></button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function ProjectSelect({ value, onChange }) {
  const { S } = useApp();
  return (
    <label className="fld"><span>Projeto</span>
      <select className="inp" value={value ?? ''} onChange={e => onChange(e.target.value === '' ? null : +e.target.value)}>
        <option value="">Geral (sem projeto)</option>
        {S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
  );
}

function NewReport({ close, templates }) {
  const { S, act } = useApp();
  const cur = /^#\/s\/(\d+)/.exec(location.hash);
  const [space, setSpace] = useState(cur ? +cur[1] : S.spaces[0]?.id ?? null);
  const [tpl, setTpl] = useState('status');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const t = (title || '').trim();
    let r;
    if (tpl.startsWith('saved:')) {
      r = await act(() => api.duplicateReport(+tpl.slice(6), { title: t || undefined, space_id: space }), 'Relatório criado do modelo', { undoable: false });
    } else {
      const base = TEMPLATES.find(x => x.k === tpl);
      r = await act(() => api.createReport({ title: t || base.n, space_id: space, kind: tpl, doc: fromTemplate(tpl, { author: S.me?.name || '' }) }), 'Relatório criado', { undoable: false });
    }
    setBusy(false);
    if (r?.id) go('r/' + r.id);
  };
  return (
    <Dialog title="Novo relatório de projeto" close={close}>
      <div className="rep-grid">
        <ProjectSelect value={space} onChange={setSpace} />
        <label className="fld"><span>Título</span><input className="inp" value={title} maxLength={160} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Status do projeto · dezembro/2026" autoFocus /></label>
      </div>
      <div className="fld"><span>Modelo</span></div>
      <div className="rp-tpls">
        {TEMPLATES.map(t => (
          <button key={t.k} type="button" className={tpl === t.k ? 'on' : ''} onClick={() => setTpl(t.k)}>
            <b>{t.n}</b><span>{t.d}</span>
          </button>
        ))}
        {templates.map(t => (
          <button key={t.id} type="button" className={tpl === 'saved:' + t.id ? 'on' : ''} onClick={() => setTpl('saved:' + t.id)}>
            <b><I n="files" size={13} /> {t.title}</b><span>Modelo salvo{t.project ? ' · ' + t.project : ''} · v{t.version}</span>
          </button>
        ))}
      </div>
      <p className="note" style={{ margin: 0 }}>Todo relatório tem tipo ITIL, prioridade (impacto × urgência) e metas de SLA em horas úteis; a metodologia sai no fim do PDF, do Word e do Excel.</p>
      <div className="mrow">
        <button className="btn" onClick={close}>Cancelar</button>
        <button className="btn pri" disabled={busy} onClick={create}><I n="plus" size={14} />{busy ? 'Criando…' : 'Criar e editar'}</button>
      </div>
    </Dialog>
  );
}

function ImportReport({ close, paste: startPaste = false }) {
  const { S, act } = useApp();
  const [got, setGot] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [space, setSpace] = useState(S.spaces[0]?.id ?? null);
  const [title, setTitle] = useState('');
  const [asTpl, setAsTpl] = useState(false);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(startPaste);
  const [txt, setTxt] = useState('');
  const [asItems, setAsItems] = useState(true);
  const touched = useRef(false);
  const inp = useRef(null);
  // Texto colado: lê na hora (sem servidor) e mostra a prévia; o título digitado pela pessoa é mantido.
  const readTxt = (v = txt, it = asItems) => {
    setErr('');
    if (!v.trim()) { setGot(null); return; }
    try { const r = readPastedText(v, { items: it }); setGot(r); if (!touched.current) setTitle(r.title); } catch (e) { setErr(e.message || String(e)); }
  };
  const pick = async file => {
    if (!file) return;
    setErr(''); setBusy(true); setGot(null);
    try {
      const r = await readReportFile(file);
      setGot(r); setTitle(r.title);
      if (r.kind === 'package' && r.origin) { const sp = S.spaces.find(s => s.name === r.origin); if (sp) setSpace(sp.id); }
    } catch (e) { setErr(e.message || String(e)); }
    setBusy(false);
  };
  const create = async () => {
    setBusy(true);
    const r = got.kind === 'package'
      ? await act(() => api.importReport({ package: { ...got.package, report: { ...got.package.report, title: title.trim() || got.title } }, space_id: space, template: asTpl }), 'Relatório importado', { undoable: false })
      : await act(() => api.createReport({ title: title.trim() || got.title, space_id: space, kind: paste ? 'paste' : 'import', doc: got.doc, template: asTpl }), paste ? 'Relatório gerado do texto' : 'Documento importado como relatório', { undoable: false });
    setBusy(false);
    if (r?.id) go('r/' + r.id);
  };
  const counts = got ? got.doc.sections.reduce((m, s) => ({ ...m, [s.type]: (m[s.type] || 0) + 1 }), {}) : {};
  const NAMES = { text: 'texto', table: 'tabela', image: 'imagem', items: 'itens ITIL', kpis: 'indicadores', chart: 'gráfico', checklist: 'checklist', signatures: 'assinaturas', pagebreak: 'quebra' };
  return (
    <Dialog title={paste ? 'Relatório a partir de texto' : 'Importar relatório'} close={close}>
      <div className="seg rp-imp-mode" role="tablist">
        <button type="button" className={!paste ? 'on' : ''} onClick={() => { setPaste(false); setGot(null); setErr(''); }}><I n="upload" size={14} />Arquivo</button>
        <button type="button" className={paste ? 'on' : ''} onClick={() => { setPaste(true); setGot(null); setErr(''); if (txt) readTxt(); }}><I n="copy" size={14} />Colar texto</button>
      </div>
      {paste ? (
        <>
          <textarea className="inp rp-paste" autoFocus value={txt} maxLength={60000} rows={12}
            placeholder={'Cole aqui o texto: resumo de entrega, e-mail, saída do terminal ou Markdown.\n\nTítulos (1. Título, ## Título) viram seções, tópicos (• - *) viram itens ITIL,\nlinhas como "181 talentos · 688 perfis · 0 conflitos" viram indicadores e as datas viram o período.'}
            onChange={e => { setTxt(e.target.value); readTxt(e.target.value); }} />
          <label className="ck-line"><input type="checkbox" checked={asItems} onChange={e => { setAsItems(e.target.checked); readTxt(txt, e.target.checked); }} />Transformar tópicos em itens ITIL (tipo, prioridade e meta de SLA sugeridos)</label>
        </>
      ) : (
      <div className={'imp-drop ' + (drag ? 'on' : '')} onClick={() => inp.current?.click()} onKeyDown={e => e.key === 'Enter' && inp.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }} role="button" tabIndex={0}>
        <I n="upload" size={28} />
        <b>{busy ? 'Lendo arquivo…' : 'Escolha ou arraste um arquivo'}</b>
        <span className="note">Pacote exportado pelo sistema (.dav-relatorio.json, volta igualzinho, com imagens) · Word (.docx) · PDF · Excel (.xlsx) · CSV · Markdown · texto</span>
        <input ref={inp} type="file" accept={ACCEPT} hidden onChange={e => { pick(e.target.files[0]); e.target.value = ''; }} />
      </div>
      )}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      {got && (
        <>
          <div className="rep-prev">
            <span><b>{got.kind === 'package' ? 'Pacote do sistema' : paste ? 'Texto colado' : 'Documento'}</b></span>
            <span><b>{got.doc.sections.length}</b> seções</span>
            {Object.entries(counts).map(([k, v]) => <span key={k}>{v} {NAMES[k] || k}</span>)}
          </div>
          {got.warnings.map(w => <p key={w} className="note" style={{ margin: 0 }}><I n="warn" size={12} /> {w}</p>)}
          <div className="rep-grid">
            <ProjectSelect value={space} onChange={setSpace} />
            <label className="fld"><span>Título</span><input className="inp" value={title} maxLength={160} onChange={e => { touched.current = true; setTitle(e.target.value); }} /></label>
          </div>
          <label className="ck-line"><input type="checkbox" checked={asTpl} onChange={e => setAsTpl(e.target.checked)} />Importar como modelo (para reutilizar em novos relatórios)</label>
        </>
      )}
      <div className="mrow">
        <button className="btn" onClick={close}>Cancelar</button>
        <button className="btn pri" disabled={!got || busy} onClick={create}><I n="upload" size={14} />{busy && got ? 'Criando…' : paste ? 'Gerar relatório' : 'Importar e abrir'}</button>
      </div>
    </Dialog>
  );
}
