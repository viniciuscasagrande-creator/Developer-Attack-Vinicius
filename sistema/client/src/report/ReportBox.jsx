// Janela "Relatórios": escolhe nível (completo, médio, resumo), escopo, período, responsável e conteúdo;
// gera PDF (com a logo) e Excel (com filtros) no navegador; baixa, compartilha ou envia por e-mail.
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { api } from '../api.js';
import I from '../icons.jsx';
import { pathOf } from '../model.js';
import { LEVELS, PERIODS, CONTENT, buildReport, fileBase } from './data.js';

const KEY = 'dav-report';
const DEF = { level: 'medium', period: 'all', from: '', to: '', who: 0, content: 'all', sub: false, outScope: false, title: 'Relatório de atividades', pdf: true, xlsx: true };

const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };

export default function ReportBox({ scope: scope0, close }) {
  const { S, notify } = useApp();
  const guest = ['guest', 'viewer'].includes(S.me?.role);
  const me = S.users.find(u => u.id === S.me?.id);
  const [o, setO] = useState(() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}'), scope: scope0 || 'all' }; } catch { return { ...DEF, scope: scope0 || 'all' }; } });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [to, setTo] = useState(me?.email || '');
  const [msg, setMsg] = useState('');
  useEffect(() => { const { scope, ...rest } = o; localStorage.setItem(KEY, JSON.stringify(rest)); }, [o]);
  const set = patch => { setErr(''); setO(x => ({ ...x, ...patch })); };

  const rep = useMemo(() => buildReport(S, o), [S, o]);
  const k = rep.kpi;
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] });

  const make = async kind => {
    const r = buildReport(S, o); // hora exata da geração
    r.message = msg.trim().slice(0, 20000); // observações: saem no PDF, no Excel e no e-mail
    if (kind === 'pdf') { const { reportPdf } = await import('./pdf.js'); return { blob: await reportPdf(r), name: fileBase(r, 'pdf'), type: 'application/pdf', rep: r }; }
    const { reportXlsx } = await import('./xlsx.js');
    return { blob: await reportXlsx(r), name: fileBase(r, 'xlsx'), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', rep: r };
  };
  const run = async (label, fn) => {
    setBusy(label); setErr('');
    try { await fn(); } catch (e) { if (e?.name !== 'AbortError') setErr(e.message || String(e)); } finally { setBusy(''); }
  };
  const download = kind => run(kind, async () => { const f = await make(kind); save(f.blob, f.name); notify(`${kind === 'pdf' ? 'PDF' : 'Excel'} gerado: ${f.rep.rows.length} atividades`); });
  const kinds = [o.pdf && 'pdf', o.xlsx && 'xlsx'].filter(Boolean);
  const share = () => run('share', async () => {
    const fs = await Promise.all(kinds.map(make));
    await navigator.share({ title: rep.title, text: `${rep.title} · ${rep.scope} · gestão por SLA (ITIL)`, files: fs.map(f => new File([f.blob], f.name, { type: f.type })) });
  });
  const email = () => run('email', async () => {
    const fs = await Promise.all(kinds.map(make));
    const r = fs[0].rep, kk = r.kpi;
    const summary = [
      `${r.scope} · ${r.period}`,
      `${kk.total} atividades: ${kk.done} concluídas (${kk.pctDone}%), ${kk.open} em aberto, ${kk.late} atrasadas`,
      `${kk.active} em andamento · ${kk.pause} aguardando/bloqueadas · ${kk.pending} pendentes · ${kk.dueSoon} vencem em 7 dias`,
      kk.slaCompliance != null ? `SLA cumprido em ${kk.slaCompliance}% das resolvidas` : null,
    ].filter(Boolean);
    const files = await Promise.all(fs.map(async f => ({ filename: f.name, content: await toB64(f.blob) })));
    const res = await api.reportEmail({ to, subject: `${r.title} (${r.levelName}) · ${r.scope}`, message: msg, summary, files });
    notify(`Relatório enviado para ${res.sent} destinatário(s)`);
  });

  return (
    <div className="mgrid rep">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <img src="/brand/shield-64.png" alt="" width={36} height={36} style={{ borderRadius: 8 }} />
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: 0 }}>Relatórios de atividades</h3>
          <span className="note">Gestão por SLA (ITIL): concluídas, pendentes, prazos, atrasos e cumprimento do SLA.</span>
        </div>
        <button className="ibtn" onClick={close} aria-label="Fechar"><I n="x" /></button>
      </div>

      <div className="rep-levels" role="radiogroup" aria-label="Nível do relatório">
        {LEVELS.map(l => (
          <button key={l.k} type="button" role="radio" aria-checked={o.level === l.k} className={o.level === l.k ? 'on' : ''} onClick={() => set({ level: l.k })}>
            <b>{l.n}</b><span>{l.d}</span>
          </button>
        ))}
      </div>

      <div className="rep-grid">
        <label className="fld"><span>Escopo</span>
          <select className="inp" value={o.scope} onChange={e => set({ scope: e.target.value })}>
            <option value="all">Todos os espaços e listas</option>
            <optgroup label="Espaços">{S.spaces.map(s => <option key={s.id} value={'s:' + s.id}>{s.name}</option>)}</optgroup>
            <optgroup label="Listas">{S.lists.map(l => <option key={l.id} value={'l:' + l.id}>{pathOf(S, l.id).map(x => x.name).join(' / ')}</option>)}</optgroup>
          </select>
        </label>
        <label className="fld"><span>Período</span>
          <select className="inp" value={o.period} onChange={e => set({ period: e.target.value })}>{PERIODS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        </label>
        {o.period === 'custom' && <>
          <label className="fld"><span>De</span><input className="inp" type="date" value={o.from} onChange={e => set({ from: e.target.value })} /></label>
          <label className="fld"><span>Até</span><input className="inp" type="date" value={o.to} onChange={e => set({ to: e.target.value })} /></label>
        </>}
        <label className="fld"><span>Responsável</span>
          <select className="inp" value={o.who} onChange={e => set({ who: +e.target.value })}>
            <option value={0}>Todos</option>
            {S.users.filter(u => u.active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            <option value={-1}>Sem responsável</option>
          </select>
        </label>
        <label className="fld"><span>Conteúdo</span>
          <select className="inp" value={o.content} onChange={e => set({ content: e.target.value })}>{CONTENT.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        </label>
        <label className="fld" style={{ gridColumn: '1 / -1' }}><span>Título do relatório</span><input className="inp" value={o.title} maxLength={120} onChange={e => set({ title: e.target.value })} /></label>
      </div>
      <div className="row-gap" style={{ gap: 18 }}>
        <label className="ck-line"><input type="checkbox" checked={o.sub} onChange={e => set({ sub: e.target.checked })} />Incluir subtarefas</label>
        <label className="ck-line"><input type="checkbox" checked={o.outScope} onChange={e => set({ outScope: e.target.checked })} />Incluir itens fora do escopo ("Depois")</label>
      </div>

      <div className="rep-prev" aria-live="polite">
        <span><b>{k.total}</b> atividades</span>
        <span className="ok"><b>{k.done}</b> concluídas ({k.pctDone}%)</span>
        <span><b>{k.open}</b> em aberto</span>
        <span className="bad"><b>{k.late}</b> atrasadas</span>
        <span className="warn"><b>{k.dueSoon}</b> vencem em 7 dias</span>
        {k.slaCompliance != null && <span><b>{k.slaCompliance}%</b> SLA cumprido</span>}
      </div>

      <div className="row-gap">
        <button className="btn pri" disabled={!!busy || !k.total} onClick={() => download('pdf')}><I n="doc" size={14} />{busy === 'pdf' ? 'Gerando PDF…' : 'Baixar PDF'}</button>
        <button className="btn pri" style={{ background: '#11804a', borderColor: '#11804a' }} disabled={!!busy || !k.total} onClick={() => download('xlsx')}><I n="table" size={14} />{busy === 'xlsx' ? 'Gerando Excel…' : 'Baixar Excel'}</button>
        {canShare && <button className="btn" disabled={!!busy || !k.total || !kinds.length} onClick={share}><I n="send" size={14} />{busy === 'share' ? 'Preparando…' : 'Compartilhar'}</button>}
        {!k.total && <span className="note">Nenhuma atividade com esses filtros.</span>}
      </div>

      {!guest && (
        <fieldset className="rep-mail">
          <legend><I n="send" size={13} /> Enviar por e-mail</legend>
          <label className="fld"><span>Para (separe por vírgula)</span><input className="inp" type="text" inputMode="email" value={to} onChange={e => setTo(e.target.value)} placeholder="naila@empresa.com.br, outra@empresa.com.br" /></label>
          <label className="fld"><span>Mensagem / observações (opcional) · sai no e-mail e dentro do PDF e do Excel; aceita Markdown (títulos, listas, tabelas)</span><textarea className="inp" rows={4} maxLength={20000} value={msg} onChange={e => setMsg(e.target.value)} placeholder="Segue o relatório das atividades da semana." /></label>
          <div className="row-gap" style={{ justifyContent: 'space-between' }}>
            <span className="row-gap" style={{ gap: 14 }}>
              <span className="note">Anexar:</span>
              <label className="ck-line"><input type="checkbox" checked={o.pdf} onChange={e => set({ pdf: e.target.checked })} />PDF</label>
              <label className="ck-line"><input type="checkbox" checked={o.xlsx} onChange={e => set({ xlsx: e.target.checked })} />Excel</label>
            </span>
            <button className="btn pri" disabled={!!busy || !k.total || !kinds.length || !to.trim()} onClick={email}><I n="send" size={14} />{busy === 'email' ? 'Enviando…' : 'Enviar relatório'}</button>
          </div>
        </fieldset>
      )}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
