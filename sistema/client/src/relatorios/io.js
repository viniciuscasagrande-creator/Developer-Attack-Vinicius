// Exportar e importar relatórios de projeto.
// - Pacote do sistema (.dav-relatorio.json): o relatório inteiro, com imagens; importa de volta igual.
// - Markdown: texto legível; ao importar, a tabela "Campo | Valor" do topo volta para os dados do relatório.
// - Word, PDF, Excel, CSV e texto: lidos no navegador (mesmo leitor do importador de tarefas) e viram seções.
//   Tabelas com as colunas do próprio sistema voltam como Itens ITIL, Gráfico, Indicadores ou Checklist.
import { FORMAT, FORMAT_VERSION, toMarkdown, cleanDoc, blankSection, CONFIDENTIALITY, ITEM_STATUS } from '@shared/reportdoc.js';
import { TIPOS, PRIO_IMPURG, LV, LVU } from '@shared/domain.js';

export const ACCEPT = '.json,.docx,.pdf,.xlsx,.csv,.txt,.md,.markdown';
const NL = String.fromCharCode(10);

export function packageOf(R) {
  return {
    format: FORMAT, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), exportedBy: R.by || '',
    source: 'Developer-Attack-Vinicius · gestão por SLA (ITIL)',
    report: { code: R.code, title: R.title, project: R.project || '', status: R.status, kind: R.kind || '', version: R.version, doc: R.doc },
  };
}
export const packageBlob = R => new Blob([JSON.stringify(packageOf(R), null, 2)], { type: 'application/json' });
export const markdownBlob = R => new Blob([toMarkdown(R, R.cfg)], { type: 'text/markdown;charset=utf-8' });

// ---------------- reconhecimento de tabelas ----------------
const norm = s => String(s ?? '').trim().toLowerCase();
const toDay = s => {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
};
const num = v => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const col = (head, ...names) => head.findIndex(h => names.includes(norm(h)));

/** Uma tabela vira a seção mais adequada: Itens ITIL, Gráfico, Indicadores, Checklist ou Tabela. */
export function tableToSections(title, head, rows) {
  const h = head.map(norm);
  const iId = col(head, 'id'), iItem = col(head, 'item'), iTipo = col(head, 'tipo itil'), iPrio = col(head, 'prioridade');
  if (iItem >= 0 && iTipo >= 0 && (iPrio >= 0 || col(head, 'impacto') >= 0)) {
    const iImp = col(head, 'impacto'), iUrg = col(head, 'urgência'), iSt = col(head, 'status'), iOwn = col(head, 'responsável'), iDue = col(head, 'prazo'), iDesc = col(head, 'descrição');
    const items = rows.filter(r => String(r[iItem] || '').trim()).map(r => {
      let imp = 2, urg = 2;
      const p = String(r[iPrio] ?? '').match(/P([1-4])/);
      if (iImp >= 0 && LV.indexOf(String(r[iImp]).trim()) > 0) { imp = LV.indexOf(String(r[iImp]).trim()); urg = Math.max(1, LVU.indexOf(String(r[iUrg]).trim())); }
      else if (p) [imp, urg] = PRIO_IMPURG['P' + p[1]];
      const [first, ...rest] = String(r[iItem]).split(NL);
      return {
        id: iId >= 0 ? String(r[iId] || '') : '', title: first.trim(), desc: iDesc >= 0 ? String(r[iDesc] || '') : rest.join(NL).trim(),
        tipo: TIPOS.includes(String(r[iTipo]).trim()) ? String(r[iTipo]).trim() : 'Incidente', imp, urg,
        status: ITEM_STATUS.includes(String(r[iSt] ?? '').trim()) ? String(r[iSt]).trim() : 'Aberto', owner: iOwn >= 0 && r[iOwn] !== '-' ? String(r[iOwn] || '') : '', due: iDue >= 0 ? toDay(r[iDue]) : '',
      };
    });
    return [{ ...blankSection('items'), title: title || 'Itens ITIL', items }];
  }
  // Exportação do Excel: Indicadores (Seção | Indicador | Valor | Observação), Gráficos (Gráfico | Item | Valor | Unidade), Checklist (Seção | Item | Concluído).
  const group = (i, rowsOf) => { const m = new Map(); for (const r of rowsOf) { const k = String(r[i] || '').trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m.entries()]; };
  if (h.join('|') === 'seção|indicador|valor|observação') {
    const pal = ['#19b46a', '#1d7bff', '#d4002a', '#7a3cf0', '#e0a020', '#0aa5a5'];
    return group(0, rows).map(([t, rs]) => ({ ...blankSection('kpis'), title: t || 'Indicadores', kpis: rs.map((r, k) => ({ label: String(r[1] || ''), value: String(r[2] ?? ''), note: String(r[3] || ''), color: pal[k % pal.length] })) }));
  }
  if (h.join('|') === 'gráfico|item|valor|unidade') {
    return group(0, rows).map(([t, rs]) => ({ ...blankSection('chart'), title: t || 'Gráfico', unit: String(rs[0]?.[3] || ''), bars: rs.map(r => ({ label: String(r[1] || ''), value: num(r[2]) ?? 0 })) }));
  }
  if (h.join('|') === 'seção|item|concluído') {
    return group(0, rows).map(([t, rs]) => ({ ...blankSection('checklist'), title: t || 'Checklist', checks: rs.map(r => ({ t: String(r[1] || ''), ok: /^(sim|x|ok|true|1)$/i.test(String(r[2]).trim()) })) }));
  }
  // Duas colunas "Item | Valor" numéricas (gráfico exportado em Markdown/Word).
  if (head.length >= 2 && head.length <= 3 && /^item$/.test(h[0]) && /^valor/.test(h[1]) && rows.length && rows.every(r => num(r[1]) != null)) {
    const unit = (head[1].match(/\(([^)]+)\)/) || [])[1] || '';
    return [{ ...blankSection('chart'), title: title || 'Gráfico', unit, bars: rows.map(r => ({ label: String(r[0] || ''), value: num(r[1]) })) }];
  }
  const w = Math.min(12, Math.max(head.length, ...rows.map(r => r.length)));
  return [{ ...blankSection('table'), title: title || 'Tabela', head: Array.from({ length: w }, (_, i) => String(head[i] ?? '').trim() || `Coluna ${i + 1}`), rows: rows.slice(0, 500).map(r => Array.from({ length: w }, (_, i) => String(r[i] ?? ''))) }];
}

/** Lê a tabela de dados do relatório ("Campo | Valor", "Código | ...", "Tipo ITIL | ...") para o cabeçalho. */
function metaFromPairs(rows, meta) {
  const get = (...ks) => { for (const k of ks) { const r = rows.find(x => norm(x[0]) === k); if (r && String(r[1]).trim() && String(r[1]).trim() !== '-') return String(r[1]).trim(); } return ''; };
  const c = get('cliente / destinatário'); if (c) meta.client = c;
  const a = get('autor', 'elaborado por'); if (a) meta.author = a;
  const rv = get('revisado por'); if (rv) meta.reviewer = rv;
  const t = get('tipo itil'); if (TIPOS.includes(t)) meta.tipo = t;
  const cl = get('classificação'); if (CONFIDENTIALITY.includes(cl)) meta.confidentiality = cl;
  const per = get('período'); const m1 = per.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}).*?(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/);
  if (m1) { meta.from = toDay(m1[1]); meta.to = toDay(m1[2]); }
  const iu = get('impacto × urgência'); const m2 = iu.match(/(Alto|Médio|Baixo)\s*×\s*(Alta|Média|Baixa)/);
  const pr = get('prioridade'); const m3 = pr.match(/impacto (Alto|Médio|Baixo) × urgência (Alta|Média|Baixa)/);
  const m = m2 || m3;
  if (m) { meta.imp = LV.indexOf(m[1]); meta.urg = LVU.indexOf(m[2]); }
  else { const p = pr.match(/P([1-4])/); if (p) [meta.imp, meta.urg] = PRIO_IMPURG['P' + p[1]]; }
}
const isMetaTable = rows => rows.length >= 3 && rows.every(r => r.length === 2) && rows.some(r => ['código', 'campo', 'tipo itil', 'projeto'].includes(norm(r[0])));
// Seções que o sistema acrescenta sozinho na exportação (não voltam como conteúdo).
const AUTO = [/^metodologia: gestão por sla/i, /^itens itil do relatório/i, /^classificação itil e metas de sla$/i];
const SKIP_SHEETS = ['Relatório', 'Conteúdo', 'SLA e ITIL'];
const stripNum = t => String(t || '').replace(/^\d{1,2}\.\s+/, '').slice(0, 200);

/**
 * Lê um arquivo e devolve { kind: 'package' | 'document', title, doc, package?, warnings }.
 * Nada é enviado ao servidor aqui: a pessoa revisa antes de criar o relatório.
 */
export async function readReportFile(file) {
  const name = file.name || 'arquivo';
  if (/\.json$/i.test(name)) {
    let pkg;
    try { pkg = JSON.parse(await file.text()); } catch { throw new Error('JSON inválido.'); }
    if (pkg?.format !== FORMAT) throw new Error('Este JSON não é um relatório exportado pelo sistema (.dav-relatorio.json).');
    const doc = cleanDoc(pkg.report?.doc || {});
    return { kind: 'package', title: pkg.report?.title || name, doc, package: { ...pkg, report: { ...pkg.report, doc } }, warnings: [], origin: pkg.report?.project || '' };
  }
  if (/\.(md|markdown|txt)$/i.test(name)) return readMarkdown(await file.text(), name);
  const { readDocument } = await import('../importer/parse.js');
  const { shrinkImage, toBase64 } = await import('../importer/transform.js');
  const src = await readDocument(file);
  const warnings = [];
  const sections = [];
  const meta = {};
  const ours = src.blocks.some(b => b.k === 'table' && b.sheet === 'SLA e ITIL') || src.blocks.some(b => b.k === 'h' && AUTO[0].test(b.text));
  let cur = null, skip = false, metaDone = false, xTitle = '';
  const text = () => { if (!cur) { cur = { ...blankSection('text'), title: sections.length ? '' : 'Conteúdo' }; sections.push(cur); } return cur; };
  for (const b of src.blocks) {
    if (b.k === 'h') {
      skip = AUTO.some(re => re.test(b.text));
      if (skip) { cur = null; continue; }
      if (/^resumo executivo$/i.test(b.text)) { cur = { ...blankSection('text'), title: '__summary' }; sections.push(cur); continue; }
      if (b.lvl <= 2 || !cur) { cur = { ...blankSection('text'), title: stripNum(b.text) }; sections.push(cur); }
      else text().text += `${text().text ? NL : ''}### ${b.text}${NL}`;
      continue;
    }
    if (skip) { if (b.k === 'table' && isMetaTable(b.rows || [])) metaFromPairs(b.rows, meta); continue; }
    if (b.k === 'p') {
      // Word exportado pelo sistema: a primeira linha é "REL-0001 · status · v1 · classificação"; o subtítulo vem logo após o título.
      if (ours && !metaDone && /^(REL-\d+|MODELO)\s·/.test(b.text)) continue;
      if (ours && !metaDone && /^#\S+(\s+#\S+)*$/.test(b.text)) { meta.tags = b.text.split(/\s+/).map(t => t.replace(/^#/, '')); continue; }
      if (ours && !metaDone && !meta.subtitle && sections.length === 0 && !cur) { meta.subtitle = b.text; continue; }
      const t = text();
      t.text += (t.text && !t.text.endsWith(NL) ? NL : '') + (b.li ? '- ' : '') + b.text + (b.li ? '' : NL);
    } else if (b.k === 'table' && b.rows?.length) {
      if (ours && b.sheet === 'Relatório') {
        // capa do Excel exportado: título na linha 3 (coluna B) e os pares "campo | valor"
        if (String(b.rows[2]?.[1] || '').trim()) xTitle = String(b.rows[2][1]).trim();
        metaFromPairs(b.rows.map(r => [r[0], r[1]]), meta);
        continue;
      }
      if (ours && SKIP_SHEETS.includes(b.sheet)) continue;
      if (!metaDone && isMetaTable(b.rows)) { metaFromPairs(b.rows, meta); metaDone = true; continue; }
      const [head, ...rows] = b.rows;
      if (head.length === 2 && norm(head[0]) === 'campo' && norm(head[1]) === 'valor') { metaFromPairs(rows, meta); metaDone = true; continue; }
      // Título da tabela: nome da planilha, ou o título logo acima (se a seção ainda está vazia).
      let title = b.sheet || '';
      if (!title && cur && cur.type === 'text' && !cur.text.trim() && cur.title && cur.title !== '__summary') { title = cur.title; sections.splice(sections.indexOf(cur), 1); }
      const got = tableToSections(title, head, rows);
      // Tabela simples no meio de um texto (Word): continua dentro do texto, em Markdown.
      if (!b.sheet && !title && got.length === 1 && got[0].type === 'table' && cur?.type === 'text' && cur.text.trim() && cur.title !== '__summary') {
        const cell = v => String(v ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
        cur.text += NL + `| ${got[0].head.map(cell).join(' | ')} |` + NL + `|${' --- |'.repeat(got[0].head.length)}` + NL + got[0].rows.map(r => `| ${r.map(cell).join(' | ')} |`).join(NL) + NL;
        continue;
      }
      sections.push(...got);
      if (b.rows.length > 501) warnings.push(`Tabela "${title || 'sem nome'}" cortada em 500 linhas.`);
      cur = null;
    } else if (b.k === 'img' && b.data && !b.skip) {
      const im = await shrinkImage({ data: b.data, mime: b.mime, name: b.name || 'imagem.png' });
      if (im.data.length > 1_400_000) { warnings.push(`Imagem ${im.name} grande demais: não incluída.`); continue; }
      let title = '';
      if (cur && cur.type === 'text' && !cur.text.trim() && cur.title && cur.title !== '__summary') { title = cur.title; sections.splice(sections.indexOf(cur), 1); }
      sections.push({ ...blankSection('image'), title, name: im.name, mime: im.mime, data: toBase64(im.data), caption: '' });
      cur = null;
    }
  }
  // Legenda: parágrafo curto logo depois de uma imagem ("Figura 1 - ...").
  for (let i = 0; i < sections.length - 1; i++) {
    const s = sections[i], nx = sections[i + 1];
    if (s.type === 'image' && nx.type === 'text' && !nx.title) {
      const [first, ...rest] = nx.text.split(NL);
      if (first.length < 200 && /^(figura|fig\.?|imagem|foto|captura|print|anexo)\b/i.test(first.trim())) { s.caption = first.trim(); nx.text = rest.join(NL); }
    }
  }
  const sum = sections.find(s => s.title === '__summary');
  if (sum) { meta.summary = sum.text.trim(); sections.splice(sections.indexOf(sum), 1); }
  const clean = sections.filter(s => s.type !== 'text' || s.text.trim() || s.title).map(s => (s.type === 'text' ? { ...s, text: s.text.replace(/\n{3,}/g, NL + NL).trim() } : s));
  let imgs = 0;
  for (const s of clean) if (s.type === 'image' && ++imgs > 20) { s.data = ''; warnings.push('Mais de 20 imagens: as excedentes ficaram de fora.'); }
  if (ours) warnings.push('Arquivo exportado pelo sistema: dados do cabeçalho, itens ITIL, indicadores e gráficos foram reconhecidos. Para uma cópia exata (com tudo), use o pacote .dav-relatorio.json.');
  const doc = cleanDoc({ meta, sections: clean.length ? clean : [blankSection('text')] });
  return { kind: 'document', title: xTitle || src.title, doc, warnings: [...new Set(warnings)], origin: name };
}

// ---------------- Markdown / texto ----------------
const mdCells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const isSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

/** Markdown vira seções: cada "## Título" é uma seção; tabela sozinha vira Tabela/Itens/Gráfico; "- [x]" vira Checklist. */
export function readMarkdown(txt, name = 'texto.md') {
  const lines = txt.replace(/^﻿/, '').replace(/\r/g, '').split(NL);
  let title = '', subtitle = '';
  const meta = {};
  const chunks = [{ title: '', lines: [] }];
  for (const l of lines) {
    const h = l.match(/^(#{1,2})\s+(.*)$/);
    if (h && h[1] === '#' && !title) { title = h[2].trim(); continue; }
    if (h) { chunks.push({ title: h[2].trim(), lines: [] }); continue; }
    chunks.at(-1).lines.push(l);
  }
  // rodapé do sistema
  const last = chunks.at(-1).lines;
  while (last.length && (!last.at(-1).trim() || /^---$|Gestão por SLA \(ITIL\) · Developer/.test(last.at(-1).trim()))) last.pop();
  // cabeçalho (antes do primeiro ##): subtítulo em itálico e tabela Campo | Valor
  const pre = chunks.shift().lines;
  const sub = pre.find(l => /^_.+_$/.test(l.trim()));
  if (sub) subtitle = sub.trim().slice(1, -1);
  const ti = pre.findIndex((l, i) => /^\|\s*campo\s*\|\s*valor\s*\|$/i.test(l.trim()) && isSep(pre[i + 1] || ''));
  const loose = [];
  if (ti >= 0) {
    const rows = [];
    for (let i = ti + 2; i < pre.length && pre[i].trim().startsWith('|'); i++) rows.push(mdCells(pre[i]));
    metaFromPairs(rows, meta);
  } else loose.push(...pre.filter(l => l.trim() && l !== sub));
  const sections = [];
  if (loose.length) sections.push({ ...blankSection('text'), title: 'Conteúdo', text: loose.join(NL).trim() });
  for (const c of chunks) {
    const body = c.lines.join(NL).trim();
    if (/^resumo executivo$/i.test(c.title)) { meta.summary = body; continue; }
    const ls = body.split(NL).filter(l => l.trim());
    if (ls.length >= 2 && ls.every(l => l.trim().startsWith('|')) && isSep(ls[1])) {
      sections.push(...tableToSections(c.title, mdCells(ls[0]), ls.slice(2).map(mdCells)));
    } else if (ls.length && ls.every(l => /^\s*[-*]\s+\[[ xX]\]/.test(l))) {
      sections.push({ ...blankSection('checklist'), title: c.title, checks: ls.map(l => ({ t: l.replace(/^\s*[-*]\s+\[[ xX]\]\s*/, ''), ok: /\[[xX]\]/.test(l) })) });
    } else if (ls.length && ls.every(l => /^\s*-\s+\*\*[^*]+:\*\*\s/.test(l))) {
      // indicadores exportados: "- **Rótulo:** valor (observação)"
      const pal = ['#19b46a', '#1d7bff', '#d4002a', '#7a3cf0', '#e0a020', '#0aa5a5'];
      sections.push({ ...blankSection('kpis'), title: c.title, kpis: ls.map((l, k) => { const m = l.match(/\*\*([^*]+):\*\*\s*(.*?)(?:\s*\(([^)]*)\))?\s*$/); return { label: m?.[1] || '', value: m?.[2] || '', note: m?.[3] || '', color: pal[k % pal.length] }; }) });
    } else if (ls.length && ls.every(l => /^\s*-\s+[^:]{2,80}:\s.+/.test(l)) && /aprova|assinatura/i.test(c.title)) {
      sections.push({ ...blankSection('signatures'), title: c.title, signs: ls.map(l => { const m = l.match(/^\s*-\s+([^:]+):\s*(.*?)(?:\s·\s(\d{4}-\d{2}-\d{2}))?\s*$/); return { role: m?.[1].trim() || '', name: (m?.[2] || '').replace(/^_+$/, ''), date: m?.[3] || '' }; }) });
    } else sections.push({ ...blankSection('text'), title: c.title, text: body });
  }
  meta.subtitle = subtitle;
  return { kind: 'document', title: title || name.replace(/\.[^.]+$/, ''), doc: cleanDoc({ meta, sections: sections.length ? sections : [blankSection('text')] }), warnings: [], origin: name };
}
