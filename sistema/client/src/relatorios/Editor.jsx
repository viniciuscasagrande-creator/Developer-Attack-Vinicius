// Editor de relatório de projeto: cabeçalho (projeto, cliente, período, ITIL), seções de vários tipos,
// salvamento automático com controle de versão, histórico, pré-visualização, exportação e envio por e-mail.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { TIPOS, LV, LVU, fDT } from '@shared/domain.js';
import {
  REPORT_STATUS, statusInfo, CONFIDENTIALITY, ITEM_STATUS, SECTION_TYPES, sectionType, blankSection, blankItem, cleanDoc, itil, newKey,
} from '@shared/reportdoc.js';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { go, timeAgo } from '../model.js';
import { PRIO_HEX, STATUS_HEX, EXPORTS, exportReport, prepare, saveBlob, blobB64 } from './common.js';

const AUTO_KEY = 'dav-rp-autosave';

export default function ReportEditor({ id, guest, confirm }) {
  const { S, notify, reload, now } = useApp();
  const [rep, setRep] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState('');
  const [err, setErr] = useState('');
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) !== '0');
  const [panel, setPanel] = useState(() => localStorage.getItem('dav-rp-panel') || 'outline');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState({});
  const ro = guest;
  const latest = useRef({});

  const load = useCallback(async () => {
    try {
      const r = await api.report(id);
      setRep(r); setDraft({ title: r.title, status: r.status, space_id: r.space_id, doc: r.doc }); setDirty(false); setConflict(''); setErr('');
    } catch (e) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Outra pessoa salvou: recarrega se não há edição local; senão avisa.
  const meta = (S.reports || []).find(r => r.id === id);
  useEffect(() => {
    if (!meta || !rep || meta.version <= rep.version) return;
    if (!dirty) load(); else setConflict(`${meta.updated_by || 'Outra pessoa'} salvou a versão ${meta.version} enquanto você editava.`);
  }, [meta?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = fn => { setDraft(fn); setDirty(true); };
  const setTop = p => change(d => ({ ...d, ...p }));
  const setMeta = p => change(d => ({ ...d, doc: { ...d.doc, meta: { ...d.doc.meta, ...p } } }));
  const setSecs = fn => change(d => ({ ...d, doc: { ...d.doc, sections: fn(d.doc.sections) } }));
  const setSec = (i, p) => setSecs(a => a.map((s, k) => (k === i ? { ...s, ...(typeof p === 'function' ? p(s) : p) } : s)));

  const save = useCallback(async (manual = false) => {
    const { draft: d, rep: r, dirty: dt } = latest.current;
    if (!d || !r || ro) return;
    if (!dt) { if (manual) notify(`Nada novo para salvar (v${r.version})`); return; }
    setSaving(true);
    try {
      const res = await api.updateReport(r.id, { base_version: r.version, title: d.title, status: d.status, space_id: d.space_id, doc: d.doc });
      setRep(x => ({ ...x, version: res.version, title: d.title, status: d.status, space_id: d.space_id, updated_at: Date.now(), updated_by: S.me?.name }));
      if (latest.current.draft === d) setDirty(false);
      setErr('');
      if (manual) notify(`Relatório salvo (v${res.version})`);
      reload();
    } catch (e) {
      if (/salvou este relatório/.test(e.message)) setConflict(e.message); else setErr(e.message);
      if (manual) notify(e.message, { error: true });
    }
    setSaving(false);
  }, [ro, notify, reload, S.me?.name]);
  latest.current = { draft, rep, dirty, save };

  // salvamento automático, Ctrl+S, aviso ao sair e gravação ao trocar de tela
  useEffect(() => {
    if (!dirty || !auto || conflict || ro) return;
    const t = setTimeout(() => save(), 5000);
    return () => clearTimeout(t);
  }, [draft, dirty, auto, conflict, ro, save]);
  useEffect(() => {
    const key = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); latest.current.save(true); } };
    const bye = e => { if (latest.current.dirty) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('keydown', key); addEventListener('beforeunload', bye);
    return () => { removeEventListener('keydown', key); removeEventListener('beforeunload', bye); if (latest.current.dirty && !conflict) latest.current.save(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const project = draft?.space_id != null ? S.spaces.find(s => s.id === draft.space_id)?.name || '' : '';
  const R = useCallback(() => prepare({ ...rep, title: draft.title, status: draft.status, space_id: draft.space_id, project, doc: cleanDoc(draft.doc) }, S), [rep, draft, project, S]);

  const run = async (label, fn) => { setBusy(label); setErr(''); try { await fn(); } catch (e) { if (e?.name !== 'AbortError') setErr(e.message || String(e)); } setBusy(''); };
  const doExport = kind => run(kind, async () => { const f = await exportReport(kind, R()); saveBlob(f.blob, f.name); notify(`${EXPORTS.find(x => x.k === kind).n} gerado: ${f.name}`); });
  const doPreview = () => run('preview', async () => { const f = await exportReport('pdf', R()); setPreview(URL.createObjectURL(f.blob)); });

  if (err && !rep) return <div className="content"><div className="pad"><p className="err">{err}</p><a href="#/relatorios">Voltar aos relatórios</a></div></div>;
  if (!draft) return <div className="content"><div className="pad"><p className="muted">Carregando relatório…</p></div></div>;

  const m = draft.doc.meta, x = itil(m, S.cfg), st = statusInfo(draft.status);
  const secs = draft.doc.sections;
  const move = (i, d) => setSecs(a => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });
  const insert = (i, type) => { const s = blankSection(type); setSecs(a => [...a.slice(0, i), s, ...a.slice(i)]); setTimeout(() => document.getElementById('sec-' + s.key)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };

  return (
    <div className="content">
      <div className="rp-ed">
        {/* ---------- menu fixo à esquerda ---------- */}
        <aside className="rp-side">
          <div className="rp-card">
            <div className="rp-save">
              <span className={'rp-dot ' + (saving ? 'busy' : dirty ? 'dirty' : 'ok')} />
              <span className="note" style={{ flex: 1 }}>{saving ? 'Salvando…' : dirty ? 'Alterações não salvas' : `Salvo · v${rep.version} · ${timeAgo(rep.updated_at, now)}`}</span>
              {!ro && <button className="btn sm pri" disabled={saving || !!conflict} onClick={() => save(true)} title="Ctrl+S">Salvar</button>}
            </div>
            {!ro && <label className="ck-line" style={{ marginTop: 8 }}><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); localStorage.setItem(AUTO_KEY, e.target.checked ? '1' : '0'); }} />Salvar automaticamente</label>}
            <label className="fld" style={{ marginTop: 10 }}><span>Status</span>
              <select className="inp" disabled={ro} value={draft.status} onChange={e => setTop({ status: e.target.value })} style={{ color: st.c, fontWeight: 700 }}>
                {REPORT_STATUS.map(s2 => <option key={s2.k} value={s2.k}>{s2.n}</option>)}
              </select>
            </label>
            <p className="note" style={{ margin: '6px 0 0' }}>Rascunho e em revisão saem com marca d'água no PDF.</p>
          </div>

          <nav className="rp-menu" aria-label="Menu do relatório">
            {[['outline', 'list', 'Estrutura', secs.length], ['export', 'download', 'Exportar'], ['email', 'send', 'Enviar por e-mail'], ['versions', 'history', 'Versões', 'v' + rep.version]].map(([k, ic, n, c]) => (
              <button key={k} className={panel === k ? 'on' : ''} onClick={() => { setPanel(k); localStorage.setItem('dav-rp-panel', k); }}><I n={ic} size={15} /><span>{n}</span>{c != null && <small>{c}</small>}</button>
            ))}
            <a href="#/relatorios"><I n="report" size={15} /><span>Todos os relatórios</span></a>
          </nav>

          {panel === 'export' && (
            <div className="rp-card rp-exports">
              <button className="btn" disabled={!!busy} onClick={doPreview}><I n="eye" size={14} />{busy === 'preview' ? 'Gerando prévia…' : 'Pré-visualizar PDF'}</button>
              {EXPORTS.map(e => (
                <button key={e.k} className="rp-exp" disabled={!!busy} onClick={() => doExport(e.k)}>
                  <I n={e.icon} size={16} /><span><b>{busy === e.k ? 'Gerando…' : e.n}</b><small>{e.d}</small></span><I n="download" size={14} />
                </button>
              ))}
              {!ro && !rep.template && <button className="btn sm ghost" onClick={() => api.duplicateReport(rep.id, { template: true, title: draft.title }).then(() => { reload(); notify('Modelo salvo: use em "Novo relatório"'); }).catch(e => notify(e.message, { error: true }))}><I n="files" size={14} />Salvar como modelo</button>}
              {!ro && <button className="btn sm ghost" onClick={() => api.duplicateReport(rep.id).then(r => { reload(); go('r/' + r.id); notify('Cópia criada'); }).catch(e => notify(e.message, { error: true }))}><I n="copy" size={14} />Duplicar relatório</button>}
            </div>
          )}
          {panel === 'email' && <EmailPanel R={R} ro={ro} />}
          {panel === 'versions' && <VersionsPanel id={rep.id} version={rep.version} ro={ro} dirty={dirty} confirm={confirm} onRestored={load} />}
          {panel === 'outline' && (
            <div className="rp-card rp-outline">
              {secs.map((s, i) => (
                <button key={s.key} onClick={() => document.getElementById('sec-' + s.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                  <I n={sectionType(s.type).icon} size={13} /><span>{s.title || sectionType(s.type).n}</span><small>{i + 1}</small>
                </button>
              ))}
              <p className="note" style={{ margin: '8px 0 0' }}>No fim do documento sai sempre a seção “Metodologia: gestão por SLA (ITIL)”.</p>
            </div>
          )}
          {err && <p className="err">{err}</p>}
        </aside>
        <div className="rp-doc">
          {conflict && (
            <div className="rp-banner bad"><I n="warn" size={16} /><span>{conflict}</span>
              <button className="btn sm" onClick={() => { const blob = new Blob([JSON.stringify({ format: 'dav-relatorio', version: 1, report: { title: draft.title, doc: draft.doc } }, null, 2)]); saveBlob(blob, 'minha-edicao.dav-relatorio.json'); }}>Baixar minha edição</button>
              <button className="btn sm pri" onClick={load}>Recarregar versão atual</button>
            </div>
          )}
          {ro && <div className="rp-banner"><I n="eye" size={16} /><span>Você está só visualizando. Pode exportar e baixar.</span></div>}

          <fieldset disabled={ro} className="rp-fs">
            {/* ---------- cabeçalho ---------- */}
            <div className="rp-card rp-head">
              <div className="rp-brand">
                <img src="/brand/shield-64.png" alt="" width={34} height={34} />
                <div><b>Developer-Attack-<span style={{ color: '#19b46a' }}>Vinicius</span></b><small>Relatório de projeto · Gestão por SLA (ITIL)</small></div>
                <span className="rp-code big">{rep.template ? 'MODELO' : rep.code}</span>
              </div>
              <input className="rp-title" value={draft.title} maxLength={160} onChange={e => setTop({ title: e.target.value })} placeholder="Título do relatório" aria-label="Título" />
              <input className="rp-sub" value={m.subtitle} maxLength={200} onChange={e => setMeta({ subtitle: e.target.value })} placeholder="Subtítulo (opcional)" aria-label="Subtítulo" />
              <div className="rep-grid">
                <label className="fld"><span>Projeto</span>
                  <select className="inp" value={draft.space_id ?? ''} onChange={e => setTop({ space_id: e.target.value === '' ? null : +e.target.value })}>
                    <option value="">Geral (sem projeto)</option>
                    {S.spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="fld"><span>Cliente / destinatário</span><input className="inp" value={m.client} maxLength={120} onChange={e => setMeta({ client: e.target.value })} /></label>
                <label className="fld"><span>Período de</span><input className="inp" type="date" value={m.from} onChange={e => setMeta({ from: e.target.value })} /></label>
                <label className="fld"><span>até</span><input className="inp" type="date" value={m.to} onChange={e => setMeta({ to: e.target.value })} /></label>
                <label className="fld"><span>Elaborado por</span><input className="inp" list="rp-people" value={m.author} maxLength={80} onChange={e => setMeta({ author: e.target.value })} /></label>
                <label className="fld"><span>Revisado por</span><input className="inp" list="rp-people" value={m.reviewer} maxLength={80} onChange={e => setMeta({ reviewer: e.target.value })} /></label>
                <label className="fld"><span>Classificação</span>
                  <select className="inp" value={m.confidentiality} onChange={e => setMeta({ confidentiality: e.target.value })}>{CONFIDENTIALITY.map(c => <option key={c}>{c}</option>)}</select>
                </label>
                <TagsField value={m.tags} onChange={tags => setMeta({ tags })} />
              </div>
              <datalist id="rp-people">{S.users.filter(u => u.active).map(u => <option key={u.id} value={u.name} />)}</datalist>

              <div className="rp-itil" style={{ '--pc': PRIO_HEX[x.p] }}>
                <b className="rp-itil-h">Classificação ITIL · SLA</b>
                <label className="fld"><span>Tipo ITIL</span><select className="inp" value={m.tipo} onChange={e => setMeta({ tipo: e.target.value })}>{TIPOS.map(t => <option key={t}>{t}</option>)}</select></label>
                <label className="fld"><span>Impacto</span><select className="inp" value={m.imp} onChange={e => setMeta({ imp: +e.target.value })}>{[1, 2, 3].map(v => <option key={v} value={v}>{LV[v]}</option>)}</select></label>
                <label className="fld"><span>Urgência</span><select className="inp" value={m.urg} onChange={e => setMeta({ urg: +e.target.value })}>{[1, 2, 3].map(v => <option key={v} value={v}>{LVU[v]}</option>)}</select></label>
                <div className="rp-prio"><span className="chip" style={{ background: PRIO_HEX[x.p] + '22', color: PRIO_HEX[x.p] }}>{x.name}</span>
                  <span className="note">Resposta {x.resp ?? '-'}h · resolução {x.resol ?? '-'}h úteis</span></div>
              </div>

              <label className="fld"><span>Resumo executivo (vai na capa · aceita Markdown)</span>
                <textarea className="inp" rows={4} maxLength={4000} value={m.summary} onChange={e => setMeta({ summary: e.target.value })} placeholder="Em poucas linhas: o que aconteceu, como está e o que se espera." />
              </label>
            </div>

            {/* ---------- seções ---------- */}
            {secs.map((s, i) => (
              <div key={s.key}>
                {!ro && <AddBar onAdd={t => insert(i, t)} compact />}
                <SectionCard s={s} i={i} n={secs.length} ro={ro} collapsed={!!open[s.key]} toggle={() => setOpen(o => ({ ...o, [s.key]: !o[s.key] }))}
                  set={p => setSec(i, p)} move={d => move(i, d)}
                  dup={() => setSecs(a => [...a.slice(0, i + 1), { ...structuredClone(s), key: newKey(), title: s.title ? s.title + ' (cópia)' : '' }, ...a.slice(i + 1)])}
                  del={() => confirm({ title: `Remover a seção “${s.title || sectionType(s.type).n}”?`, body: 'Você pode recuperar pelo histórico de versões depois de salvar.', danger: 'Remover seção', run: () => setSecs(a => a.filter((_, k) => k !== i)) })}
                  spaceId={draft.space_id} />
              </div>
            ))}
            {!ro && <AddBar onAdd={t => insert(secs.length, t)} />}
          </fieldset>
        </div>

      </div>

      {preview && (
        <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) { URL.revokeObjectURL(preview); setPreview(null); } }}>
          <div className="mbox wide rp-preview" role="dialog" aria-modal="true" aria-label="Pré-visualização">
            <div className="row-gap" style={{ justifyContent: 'space-between' }}><b>Pré-visualização do PDF</b>
              <button className="ibtn" onClick={() => { URL.revokeObjectURL(preview); setPreview(null); }} aria-label="Fechar"><I n="x" /></button></div>
            <iframe title="Pré-visualização do PDF" src={preview} />
          </div>
        </div>
      )}
    </div>
  );
}

function TagsField({ value, onChange }) {
  const [txt, setTxt] = useState(value.join(', '));
  useEffect(() => setTxt(value.join(', ')), [value.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => onChange(txt.split(',').map(t => t.trim()).filter(Boolean).slice(0, 12));
  return <label className="fld"><span>Tags (vírgula)</span><input className="inp" value={txt} onChange={e => setTxt(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && commit()} placeholder="mensal, sla, cliente" /></label>;
}

function AddBar({ onAdd, compact }) {
  const [on, setOn] = useState(false);
  if (compact && !on) return <div className="rp-add-mini"><button type="button" onClick={() => setOn(true)} title="Inserir seção aqui"><I n="plus" size={12} /></button></div>;
  return (
    <div className={'rp-add ' + (compact ? 'compact' : '')}>
      {!compact && <span className="note">Adicionar seção</span>}
      <div className="rp-add-grid">
        {SECTION_TYPES.map(t => <button key={t.k} type="button" title={t.d} onClick={() => { onAdd(t.k); setOn(false); }}><I n={t.icon} size={14} />{t.n}</button>)}
        {compact && <button type="button" className="ghost" onClick={() => setOn(false)}><I n="x" size={14} /></button>}
      </div>
    </div>
  );
}

function SectionCard({ s, i, n, ro, collapsed, toggle, set, move, dup, del, spaceId }) {
  const t = sectionType(s.type);
  return (
    <section className={'rp-card rp-sec rp-t-' + s.type} id={'sec-' + s.key}>
      <div className="rp-sec-h">
        <button type="button" className={'tw ' + (collapsed ? '' : 'open')} onClick={toggle} aria-label={collapsed ? 'Expandir' : 'Recolher'}><I n="chev" /></button>
        <span className="rp-type"><I n={t.icon} size={13} />{t.n}</span>
        {s.type !== 'pagebreak' && <input className="rp-sec-title" value={s.title} maxLength={200} onChange={e => set({ title: e.target.value })} placeholder={s.type === 'text' ? 'Título da seção (opcional)' : 'Título'} />}
        {s.type === 'pagebreak' && <span className="note" style={{ flex: 1 }}>Nova página no PDF e no Word</span>}
        {!ro && <span className="rp-sec-act">
          <button type="button" className="ibtn" disabled={i === 0} onClick={() => move(-1)} title="Subir"><I n="up" /></button>
          <button type="button" className="ibtn" disabled={i === n - 1} onClick={() => move(1)} title="Descer"><I n="down" /></button>
          <button type="button" className="ibtn" onClick={dup} title="Duplicar"><I n="copy" /></button>
          <button type="button" className="ibtn" onClick={del} title="Remover"><I n="trash" /></button>
        </span>}
      </div>
      {!collapsed && s.type !== 'pagebreak' && <div className="rp-sec-b">
        {s.type === 'text' && <TextEd s={s} set={set} />}
        {s.type === 'kpis' && <KpisEd s={s} set={set} spaceId={spaceId} ro={ro} />}
        {s.type === 'table' && <TableEd s={s} set={set} ro={ro} />}
        {s.type === 'chart' && <ChartEd s={s} set={set} ro={ro} />}
        {s.type === 'items' && <ItemsEd s={s} set={set} ro={ro} />}
        {s.type === 'checklist' && <ChecksEd s={s} set={set} ro={ro} />}
        {s.type === 'image' && <ImageEd s={s} set={set} ro={ro} />}
        {s.type === 'signatures' && <SignsEd s={s} set={set} ro={ro} />}
      </div>}
    </section>
  );
}

// ---------------- editores de cada tipo ----------------
function TextEd({ s, set }) {
  const [prev, setPrev] = useState(false);
  const html = useMemo(() => (prev ? marked.parse(s.text || '') : ''), [prev, s.text]);
  return (
    <>
      <div className="rp-mini-bar">
        <div className="seg"><button type="button" className={!prev ? 'on' : ''} onClick={() => setPrev(false)}>Escrever</button><button type="button" className={prev ? 'on' : ''} onClick={() => setPrev(true)}>Prévia</button></div>
        <span className="note"># título · - lista · 1. numerada · **negrito** · | tabela |</span>
      </div>
      {prev ? <div className="md rp-md" dangerouslySetInnerHTML={{ __html: html || '<p class="note">Vazio</p>' }} />
        : <textarea className="inp rp-text" rows={Math.min(24, Math.max(5, (s.text.match(/\n/g) || []).length + 2))} maxLength={60000} value={s.text} onChange={e => set({ text: e.target.value })} placeholder="Escreva aqui. Aceita Markdown simples." />}
    </>
  );
}

const upd = (arr, i, p) => arr.map((x, k) => (k === i ? { ...x, ...p } : x));
const del = (arr, i) => arr.filter((_, k) => k !== i);

function KpisEd({ s, set, spaceId, ro }) {
  const { S } = useApp();
  const fill = async () => {
    const { buildReport } = await import('../report/data.js');
    const rep = buildReport(S, { level: 'summary', period: 'all', from: '', to: '', who: 0, content: 'all', sub: false, outScope: false, scope: 's:' + spaceId, title: '' });
    const k = rep.kpi;
    set({ kpis: [
      { label: 'Atividades', value: String(k.total), note: 'no projeto', color: '#1d7bff' },
      { label: '% concluído', value: k.pctDone + '%', note: `${k.done} concluídas`, color: '#19b46a' },
      { label: 'Em aberto', value: String(k.open), note: `${k.active} em andamento`, color: '#7a3cf0' },
      { label: 'Atrasadas', value: String(k.late), note: `${k.dueSoon} vencem em 7 dias`, color: '#d4002a' },
      ...(k.slaCompliance != null ? [{ label: 'SLA cumprido', value: k.slaCompliance + '%', note: 'das resolvidas', color: '#e0a020' }] : []),
    ] });
  };
  return (
    <>
      <div className="rp-kpi-ed">
        {s.kpis.map((k, i) => (
          <div key={i} className="rp-kpi" style={{ '--c': k.color }}>
            <input className="rp-kpi-v" value={k.value} maxLength={40} onChange={e => set({ kpis: upd(s.kpis, i, { value: e.target.value }) })} placeholder="0" />
            <input className="inp" value={k.label} maxLength={80} onChange={e => set({ kpis: upd(s.kpis, i, { label: e.target.value }) })} placeholder="Indicador" />
            <input className="inp" value={k.note} maxLength={120} onChange={e => set({ kpis: upd(s.kpis, i, { note: e.target.value }) })} placeholder="Observação" />
            <div className="row-gap" style={{ justifyContent: 'space-between' }}>
              <input type="color" value={k.color} onChange={e => set({ kpis: upd(s.kpis, i, { color: e.target.value }) })} aria-label="Cor" />
              {!ro && <button type="button" className="ibtn" onClick={() => set({ kpis: del(s.kpis, i) })} aria-label="Remover"><I n="x" /></button>}
            </div>
          </div>
        ))}
      </div>
      {!ro && <div className="row-gap" style={{ marginTop: 8 }}>
        <button type="button" className="btn sm" disabled={s.kpis.length >= 12} onClick={() => set({ kpis: [...s.kpis, { label: '', value: '', note: '', color: '#1d7bff' }] })}><I n="plus" size={13} />Indicador</button>
        {spaceId != null && <button type="button" className="btn sm ghost" onClick={fill} title="Opcional: copia os números atuais das tarefas do projeto (fica fixo no relatório)"><I n="chart" size={13} />Usar números atuais do projeto</button>}
      </div>}
    </>
  );
}

function TableEd({ s, set, ro }) {
  const w = s.head.length;
  const paste = (r, c) => e => {
    const txt = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(txt)) return;
    e.preventDefault();
    const grid = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t'));
    const W = Math.min(12, Math.max(w, c + Math.max(...grid.map(g => g.length))));
    const head = Array.from({ length: W }, (_, i) => s.head[i] ?? `Coluna ${i + 1}`);
    let rows = s.rows.map(row => Array.from({ length: W }, (_, i) => row[i] ?? ''));
    let start = r;
    if (r === -1) { grid.shift().forEach((v, k) => { if (c + k < W) head[c + k] = v; }); start = 0; }
    grid.forEach((g, gi) => {
      const ri = start + gi;
      while (rows.length <= ri) rows.push(Array(W).fill(''));
      g.forEach((v, k) => { if (c + k < W) rows[ri][c + k] = v; });
    });
    rows = rows.slice(0, 500);
    set({ head, rows });
  };
  const addCol = () => set({ head: [...s.head, `Coluna ${w + 1}`], rows: s.rows.map(r => [...r, '']) });
  const delCol = c => set({ head: del(s.head, c), rows: s.rows.map(r => del(r, c)) });
  return (
    <>
      <div className="rp-grid-wrap">
        <table className="rp-grid">
          <thead><tr>{s.head.map((h, c) => (
            <th key={c}><input value={h} maxLength={200} onPaste={paste(-1, c)} onChange={e => set({ head: s.head.map((x, k) => (k === c ? e.target.value : x)) })} />
              {!ro && w > 1 && <button type="button" onClick={() => delCol(c)} title="Remover coluna"><I n="x" size={11} /></button>}</th>
          ))}{!ro && <th className="rp-grid-act" />}</tr></thead>
          <tbody>{s.rows.map((row, r) => (
            <tr key={r}>{row.map((v, c) => <td key={c}><textarea rows={1} value={v} maxLength={2000} onPaste={paste(r, c)} onChange={e => set({ rows: s.rows.map((x, k) => (k === r ? x.map((y, j) => (j === c ? e.target.value : y)) : x)) })} /></td>)}
              {!ro && <td className="rp-grid-act"><button type="button" className="ibtn" onClick={() => set({ rows: del(s.rows, r) })} aria-label="Remover linha"><I n="x" size={12} /></button></td>}</tr>
          ))}</tbody>
        </table>
      </div>
      {!ro && <div className="row-gap" style={{ marginTop: 8 }}>
        <button type="button" className="btn sm" disabled={s.rows.length >= 500} onClick={() => set({ rows: [...s.rows, Array(w).fill('')] })}><I n="plus" size={13} />Linha</button>
        <button type="button" className="btn sm" disabled={w >= 12} onClick={addCol}><I n="plus" size={13} />Coluna</button>
        <span className="note">Dica: copie células do Excel e cole numa célula (ou no cabeçalho, para trazer os títulos).</span>
      </div>}
    </>
  );
}

function ChartEd({ s, set, ro }) {
  const max = Math.max(1, ...s.bars.map(b => +b.value || 0));
  const num = v => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  return (
    <>
      <label className="fld" style={{ maxWidth: 200, marginBottom: 8 }}><span>Unidade (opcional)</span><input className="inp" value={s.unit} maxLength={20} onChange={e => set({ unit: e.target.value })} placeholder="h, %, R$…" /></label>
      <div className="rp-bars">
        {s.bars.map((b, i) => (
          <div key={i} className="rp-bar-row">
            <input className="inp" value={b.label} maxLength={80} onChange={e => set({ bars: upd(s.bars, i, { label: e.target.value }) })} placeholder="Rótulo" />
            <input className="inp" type="number" step="any" value={b.value} onChange={e => set({ bars: upd(s.bars, i, { value: num(e.target.value) }) })} />
            <span className="rp-bar-viz"><i style={{ width: Math.max(0, (b.value / max) * 100) + '%' }} /></span>
            {!ro && <button type="button" className="ibtn" onClick={() => set({ bars: del(s.bars, i) })} aria-label="Remover"><I n="x" size={12} /></button>}
          </div>
        ))}
      </div>
      {!ro && <button type="button" className="btn sm" style={{ marginTop: 8 }} disabled={s.bars.length >= 40} onClick={() => set({ bars: [...s.bars, { label: '', value: 0 }] })}><I n="plus" size={13} />Barra</button>}
    </>
  );
}

function ItemsEd({ s, set, ro }) {
  const { S } = useApp();
  const [openDesc, setOpenDesc] = useState({});
  return (
    <>
      {!s.items.length && <p className="note" style={{ margin: '0 0 8px' }}>Nenhum item. Cada item tem tipo ITIL, prioridade (impacto × urgência) e a meta de SLA correspondente.</p>}
      {s.items.length > 0 && <div className="rp-items">
        <div className="rp-item rp-item-h"><span>ID</span><span>Item</span><span>Tipo ITIL</span><span>Imp.</span><span>Urg.</span><span>Prioridade · SLA</span><span>Status</span><span>Responsável</span><span>Prazo</span><span /></div>
        {s.items.map((it, i) => {
          const x = itil(it, S.cfg);
          const u = p => set({ items: upd(s.items, i, p) });
          return (
            <div key={i} className="rp-item-wrap">
              <div className="rp-item">
                <input className="inp" value={it.id} maxLength={30} onChange={e => u({ id: e.target.value })} placeholder={String(i + 1)} />
                <input className="inp" value={it.title} maxLength={300} onChange={e => u({ title: e.target.value })} placeholder="Descrição curta" />
                <select className="inp" value={it.tipo} onChange={e => u({ tipo: e.target.value })}>{TIPOS.map(t => <option key={t}>{t}</option>)}</select>
                <select className="inp" value={it.imp} onChange={e => u({ imp: +e.target.value })}>{[1, 2, 3].map(v => <option key={v} value={v}>{LV[v]}</option>)}</select>
                <select className="inp" value={it.urg} onChange={e => u({ urg: +e.target.value })}>{[1, 2, 3].map(v => <option key={v} value={v}>{LVU[v]}</option>)}</select>
                <span className="rp-item-p" title={`Resposta ${x.resp}h · resolução ${x.resol}h úteis`}><b style={{ color: PRIO_HEX[x.p] }}>{x.p}</b><small>{x.resp}h/{x.resol}h</small></span>
                <select className="inp" value={it.status} onChange={e => u({ status: e.target.value })} style={{ color: STATUS_HEX[it.status], fontWeight: 600 }}>{ITEM_STATUS.map(t => <option key={t}>{t}</option>)}</select>
                <input className="inp" list="rp-people" value={it.owner} maxLength={80} onChange={e => u({ owner: e.target.value })} />
                <input className="inp" type="date" value={it.due} onChange={e => u({ due: e.target.value })} />
                <span className="row-gap" style={{ gap: 0, flexWrap: 'nowrap' }}>
                  <button type="button" className={'ibtn ' + (it.desc ? 'on' : '')} onClick={() => setOpenDesc(o => ({ ...o, [i]: !o[i] }))} title="Detalhes"><I n="doc" size={13} /></button>
                  {!ro && <button type="button" className="ibtn" onClick={() => set({ items: del(s.items, i) })} aria-label="Remover"><I n="x" size={12} /></button>}
                </span>
              </div>
              {(openDesc[i] || (ro && it.desc)) && <textarea className="inp rp-item-d" rows={3} maxLength={4000} value={it.desc} onChange={e => u({ desc: e.target.value })} placeholder="Detalhes, causa, ação, evidência…" />}
            </div>
          );
        })}
      </div>}
      {!ro && <button type="button" className="btn sm" style={{ marginTop: 8 }} disabled={s.items.length >= 300} onClick={() => set({ items: [...s.items, { ...blankItem(), id: '' }] })}><I n="plus" size={13} />Item ITIL</button>}
    </>
  );
}

function ChecksEd({ s, set, ro }) {
  return (
    <>
      <div className="rp-checks">
        {s.checks.map((c, i) => (
          <div key={i} className="rp-check">
            <input type="checkbox" checked={c.ok} onChange={e => set({ checks: upd(s.checks, i, { ok: e.target.checked }) })} aria-label="Concluído" />
            <input className="inp" value={c.t} maxLength={400} onChange={e => set({ checks: upd(s.checks, i, { t: e.target.value })})} placeholder="Item" style={{ textDecoration: c.ok ? 'line-through' : 'none' }}
              onKeyDown={e => { if (e.key === 'Enter' && !ro) { e.preventDefault(); set({ checks: [...s.checks.slice(0, i + 1), { t: '', ok: false }, ...s.checks.slice(i + 1)] }); setTimeout(() => e.target.closest('.rp-checks')?.querySelectorAll('.inp')[i + 1]?.focus(), 30); } }} />
            {!ro && <button type="button" className="ibtn" onClick={() => set({ checks: del(s.checks, i) })} aria-label="Remover"><I n="x" size={12} /></button>}
          </div>
        ))}
      </div>
      {!ro && <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => set({ checks: [...s.checks, { t: '', ok: false }] })}><I n="plus" size={13} />Item</button>}
    </>
  );
}

function ImageEd({ s, set, ro }) {
  const [err, setErr] = useState('');
  const pick = async file => {
    if (!file) return;
    setErr('');
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { setErr('Use PNG, JPG, GIF ou WebP.'); return; }
    const { shrinkImage, toBase64 } = await import('../importer/transform.js');
    const im = await shrinkImage({ data: new Uint8Array(await file.arrayBuffer()), mime: file.type, name: file.name });
    if (im.data.length > 1_400_000) { setErr('Imagem grande demais (máx. 1,4 MB depois de reduzida).'); return; }
    set({ data: toBase64(im.data), mime: im.mime, name: im.name, title: s.title });
  };
  return (
    <div className="rp-img">
      {s.data ? <img src={`data:${s.mime};base64,${s.data}`} alt={s.caption || s.name} /> : (
        <label className="imp-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={e => { pick(e.target.files[0]); e.target.value = ''; }} />
          <I n="image" size={26} /><b>Escolha ou arraste uma imagem</b><span className="note">Também pode colar (Ctrl+V) com o campo de legenda selecionado. Reduzida para até 1600 px.</span>
        </label>
      )}
      <input className="inp" value={s.caption} maxLength={300} onChange={e => set({ caption: e.target.value })} placeholder="Legenda (ex.: Figura 1 - Tela de coletas)"
        onPaste={e => { const f = [...e.clipboardData.files].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); pick(f); } }} />
      {s.data && !ro && <div className="row-gap">
        <label className="btn sm"><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={e => { pick(e.target.files[0]); e.target.value = ''; }} /><I n="upload" size={13} />Trocar</label>
        <button type="button" className="btn sm ghost" onClick={() => set({ data: '', mime: '', name: '' })}><I n="trash" size={13} />Remover imagem</button>
        <span className="note">{s.name} · {Math.round(s.data.length * 0.75 / 1024)} KB</span>
      </div>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function SignsEd({ s, set, ro }) {
  return (
    <>
      <div className="rp-signs">
        {s.signs.map((g, i) => (
          <div key={i} className="rp-sign">
            <input className="inp" value={g.role} maxLength={80} onChange={e => set({ signs: upd(s.signs, i, { role: e.target.value }) })} placeholder="Papel (Elaborado por…)" />
            <input className="inp" list="rp-people" value={g.name} maxLength={80} onChange={e => set({ signs: upd(s.signs, i, { name: e.target.value }) })} placeholder="Nome" />
            <input className="inp" type="date" value={g.date} onChange={e => set({ signs: upd(s.signs, i, { date: e.target.value }) })} />
            {!ro && <button type="button" className="ibtn" onClick={() => set({ signs: del(s.signs, i) })} aria-label="Remover"><I n="x" size={12} /></button>}
          </div>
        ))}
      </div>
      {!ro && <button type="button" className="btn sm" style={{ marginTop: 8 }} disabled={s.signs.length >= 8} onClick={() => set({ signs: [...s.signs, { name: '', role: '', date: '' }] })}><I n="plus" size={13} />Assinatura</button>}
    </>
  );
}

// ---------------- painéis ----------------
function EmailPanel({ R, ro }) {
  const { S, notify } = useApp();
  const me = S.users.find(u => u.id === S.me?.id);
  const [to, setTo] = useState(me?.email || '');
  const [msg, setMsg] = useState('');
  const [kinds, setKinds] = useState({ pdf: true, docx: false, xlsx: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (ro) return <div className="rp-card"><p className="note" style={{ margin: 0 }}>O envio por e-mail é feito por membros da equipe. Você pode baixar os arquivos em “Exportar”.</p></div>;
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const r = R();
      const fs = await Promise.all(Object.keys(kinds).filter(k => kinds[k]).map(k => exportReport(k, r)));
      const files = await Promise.all(fs.map(async f => ({ filename: f.name, content: await blobB64(f.blob) })));
      const summary = [
        `${r.code === 'MOD' ? 'Modelo' : r.code} · ${r.project || 'Geral'}${r.doc.meta.client ? ' · ' + r.doc.meta.client : ''}`,
        `${r.doc.meta.tipo} · ${r.itil.name} · metas de SLA: resposta ${r.itil.resp}h, resolução ${r.itil.resol}h úteis`,
        `Status: ${r.statusName} · versão ${r.version}`,
        r.items.total ? `${r.items.total} item(ns) ITIL, ${r.items.open} em aberto` : null,
      ].filter(Boolean);
      const res = await api.reportEmail({ to, subject: `${r.code === 'MOD' ? '' : r.code + ' · '}${r.title}`, message: msg || r.doc.meta.summary, summary, files, label: 'Relatório de projeto' });
      notify(`Relatório enviado para ${res.sent} destinatário(s)`);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const n = Object.values(kinds).filter(Boolean).length;
  return (
    <div className="rp-card mgrid" style={{ gap: 10 }}>
      <label className="fld"><span>Para (separe por vírgula)</span><input className="inp" value={to} onChange={e => setTo(e.target.value)} placeholder="cliente@empresa.com.br" /></label>
      <label className="fld"><span>Mensagem (opcional · padrão: resumo executivo)</span><textarea className="inp" rows={4} maxLength={20000} value={msg} onChange={e => setMsg(e.target.value)} /></label>
      <div className="row-gap" style={{ gap: 12 }}>
        <span className="note">Anexar:</span>
        {[['pdf', 'PDF'], ['docx', 'Word'], ['xlsx', 'Excel']].map(([k, l]) => <label key={k} className="ck-line"><input type="checkbox" checked={kinds[k]} onChange={e => setKinds(x => ({ ...x, [k]: e.target.checked }))} />{l}</label>)}
      </div>
      <button className="btn pri" disabled={busy || !n || !to.trim()} onClick={send}><I n="send" size={14} />{busy ? 'Gerando e enviando…' : 'Enviar relatório'}</button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function VersionsPanel({ id, version, ro, dirty, confirm, onRestored }) {
  const { S, notify, reload, now } = useApp();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(0);
  useEffect(() => { api.reportVersions(id).then(setList).catch(e => notify(e.message, { error: true })); }, [id, version, notify]);
  const download = async v => {
    setBusy(v.id);
    try {
      const full = await api.reportVersion(id, v.id);
      const r = await api.report(id);

      const R = prepare({ ...r, title: full.title, status: full.status, version: full.version, updated_at: full.at, doc: full.doc }, S);
      const f = await exportReport('pdf', R); saveBlob(f.blob, f.name);
    } catch (e) { notify(e.message, { error: true }); }
    setBusy(0);
  };
  const restore = v => confirm({
    title: `Restaurar a versão ${v.version}?`, body: `O conteúdo volta ao que era em ${fDT(v.at)}${dirty ? '. Suas alterações não salvas serão descartadas' : ''}. A versão atual continua guardada no histórico.`, danger: 'Restaurar',
    run: async () => { try { await api.restoreReportVersion(id, v.id); await reload(); await onRestored(); notify(`Versão ${v.version} restaurada`); } catch (e) { notify(e.message, { error: true }); } },
  });
  return (
    <div className="rp-card rp-versions">
      <div className="rp-ver-row cur"><b>v{version}</b><span>Versão atual</span></div>
      {list === null && <p className="note">Carregando…</p>}
      {list?.length === 0 && <p className="note">Ainda não há versões anteriores. Cada vez que o relatório é salvo, a versão anterior fica guardada aqui (até 40).</p>}
      {list?.map(v => (
        <div key={v.id} className="rp-ver-row">
          <b>v{v.version}</b>
          <span><small>{v.at ? timeAgo(v.at, now) : '-'}{v.author ? ' · ' + v.author : ''}</small><small className="note">{statusInfo(v.status).n} · {v.title}</small></span>
          <button className="ibtn" title="Baixar PDF desta versão" disabled={busy === v.id} onClick={() => download(v)}><I n="download" size={14} /></button>
          {!ro && <button className="ibtn" title="Restaurar" onClick={() => restore(v)}><I n="history" size={14} /></button>}
        </div>
      ))}
    </div>
  );
}
