// Leitura de documentos para virar tarefas: Word (.docx), PDF, Excel (.xlsx), CSV, Markdown e texto.
// Tudo roda no navegador: o arquivo não é enviado ao servidor, só as tarefas que a pessoa confirmar.
// Saída comum: { name, title, blocks } com blocos h (título, lvl), p (parágrafo, li = item de lista), img e table.

const ext = name => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
export const ACCEPT = '.docx,.pdf,.xlsx,.csv,.txt,.md,.markdown';

export async function readDocument(file) {
  const name = file.name || 'documento';
  const e = ext(name);
  const buf = await file.arrayBuffer();
  let doc;
  if (e === 'docx') doc = await readDocx(buf);
  else if (e === 'pdf') doc = await readPdf(buf);
  else if (e === 'xlsx') doc = await readXlsx(buf);
  else if (e === 'csv') doc = readCsv(new TextDecoder().decode(buf));
  else if (['txt', 'md', 'markdown'].includes(e)) doc = readText(new TextDecoder().decode(buf));
  else if (e === 'doc' || e === 'xls') throw new Error('Formato antigo do Office: salve como .docx ou .xlsx e importe de novo.');
  else throw new Error('Formato não suportado. Use Word (.docx), PDF, Excel (.xlsx), CSV, Markdown ou texto.');
  return { name, title: doc.title || name.replace(/\.[^.]+$/, ''), blocks: doc.blocks };
}

// ---------------- Word ----------------
const kids = (node, local) => Array.from(node?.childNodes || []).filter(c => c.nodeType === 1 && (!local || c.localName === local));
const kid = (node, local) => kids(node, local)[0];
const attr = (node, local) => {
  if (!node) return null;
  for (const a of Array.from(node.attributes || [])) if (a.localName === local) return a.value;
  return null;
};

async function readDocx(buf) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);
  const xml = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const doc = await xml('word/document.xml');
  if (!doc) throw new Error('Arquivo .docx sem conteúdo.');
  const rels = {};
  const relDoc = await xml('word/_rels/document.xml.rels');
  for (const r of kids(relDoc?.documentElement, 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');

  // Estilos: nível de título pelo nome ("heading 1", "Title") ou pelo outlineLvl, seguindo basedOn.
  const styles = {};
  const stDoc = await xml('word/styles.xml');
  for (const s of kids(stDoc?.documentElement, 'style')) {
    const id = attr(s, 'styleId');
    const nm = (attr(kid(s, 'name'), 'val') || '').toLowerCase();
    const ol = attr(kid(kid(s, 'pPr'), 'outlineLvl'), 'val');
    styles[id] = { name: nm, outline: ol != null ? +ol + 1 : null, based: attr(kid(s, 'basedOn'), 'val') };
  }
  const levelOf = (id, depth = 0) => {
    const s = styles[id]; if (!s || depth > 8) return null;
    if (s.name === 'title') return 0;
    if (s.name === 'subtitle') return null;
    const m = s.name.match(/^(?:heading|t[íi]tulo)\s*(\d)$/);
    if (m) return +m[1];
    if (s.outline && s.outline < 10) return s.outline;
    return s.based ? levelOf(s.based, depth + 1) : null;
  };

  const blocks = [];
  let title = '';
  const images = [];
  const walkRuns = (node, acc) => {
    for (const c of kids(node)) {
      const l = c.localName;
      if (l === 't') acc.text += c.textContent;
      else if (l === 'tab') acc.text += '\t';
      else if (l === 'br' || l === 'cr') acc.text += '\n';
      else if (l === 'blip') { const rid = attr(c, 'embed'); if (rid && rels[rid]) acc.imgs.push(rels[rid]); }
      else if (l !== 'pPr' && l !== 'rPr' && l !== 'instrText' && l !== 'delText') walkRuns(c, acc);
    }
    return acc;
  };
  const para = p => {
    const pPr = kid(p, 'pPr');
    const sid = attr(kid(pPr, 'pStyle'), 'val');
    const ol = attr(kid(pPr, 'outlineLvl'), 'val');
    let lvl = ol != null && +ol < 9 ? +ol + 1 : levelOf(sid);
    const { text, imgs } = walkRuns(p, { text: '', imgs: [] });
    const t = text.replace(/[ \t ]+/g, ' ').trim();
    if (t) {
      if (lvl === 0) { if (!title) title = t; else blocks.push({ k: 'p', text: t }); }
      else if (lvl) blocks.push({ k: 'h', lvl, text: t });
      else blocks.push({ k: 'p', text: t, li: !!kid(pPr, 'numPr') });
    }
    for (const target of imgs) { const b = { k: 'img', path: 'word/' + target.replace(/^\/?(word\/)?/, '') }; images.push(b); blocks.push(b); }
  };
  const body = kid(doc.documentElement, 'body');
  for (const el of kids(body)) {
    if (el.localName === 'p') para(el);
    else if (el.localName === 'tbl') {
      const rows = kids(el, 'tr').map(tr => kids(tr, 'tc').map(tc => kids(tc, 'p').map(p => walkRuns(p, { text: '', imgs: [] }).text.trim()).filter(Boolean).join('\n')));
      if (rows.length) blocks.push({ k: 'table', rows });
    } else if (el.localName === 'sdt') for (const p of Array.from(el.getElementsByTagName("w:p"))) para(p);
  }
  for (const b of images) {
    const f = zip.file(b.path);
    if (!f) { b.skip = true; continue; }
    b.data = await f.async('uint8array');
    b.name = b.path.split('/').pop();
    b.mime = /\.png$/i.test(b.name) ? 'image/png' : /\.jpe?g$/i.test(b.name) ? 'image/jpeg' : /\.gif$/i.test(b.name) ? 'image/gif' : 'application/octet-stream';
    if (!b.mime.startsWith('image/')) b.skip = true;
  }
  return { title, blocks: blocks.filter(b => !b.skip) };
}

// ---------------- PDF ----------------
async function readPdf(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); // versão com compatibilidade para navegadores e celulares mais antigos
  if (typeof window !== 'undefined' && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true }).promise;
  const lines = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 200); i++) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    const byY = new Map();
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5]);
      const key = [...byY.keys()].find(k => Math.abs(k - y) <= 2) ?? y;
      const l = byY.get(key) || { y: key, parts: [], h: 0 };
      l.parts.push({ x: it.transform[4], s: it.str }); l.h = Math.max(l.h, Math.abs(it.transform[3]) || it.height || 0);
      byY.set(key, l);
    }
    for (const l of [...byY.values()].sort((a, b) => b.y - a.y)) {
      lines.push({ text: l.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim(), h: Math.round(l.h * 10) / 10, page: i, y: l.y });
    }
  }
  if (!lines.length) throw new Error('O PDF não tem texto (parece ser imagem escaneada).');
  const hs = lines.map(l => l.h).sort((a, b) => a - b);
  const body = hs[Math.floor(hs.length / 2)] || 10;
  // Título = fonte maior que o corpo, com palavras (números grandes de indicadores não são títulos).
  const wordy = t => /[A-Za-zÀ-ú]{3}/.test(t) && (t.match(/\d/g) || []).length < t.length * 0.4;
  const sizes = [...new Set(lines.filter(l => l.h >= body * 1.18 && l.text.length <= 140 && wordy(l.text)).map(l => l.h))].sort((a, b) => b - a).slice(0, 3);
  const blocks = [];
  let title = '', cur = null, prev = null;
  for (const l of lines) {
    const lvl = wordy(l.text) ? sizes.indexOf(l.h) + 1 : 0;
    if (lvl && !title && l.page === 1 && l.h === sizes[0]) { title = l.text; cur = null; continue; }
    if (lvl) { blocks.push({ k: 'h', lvl, text: l.text }); cur = null; prev = l; continue; }
    const li = /^([•▪◦\-*–]|\d{1,2}[.)]|\[ ?[x ]?\])\s+/i.test(l.text);
    const gap = prev && prev.page === l.page ? prev.y - l.y : 0;
    // Linha logo abaixo da anterior (sem espaço de parágrafo) continua o mesmo parágrafo.
    if (!li && cur && gap > 0 && gap < l.h * 1.9) cur.text += ' ' + l.text;
    else { cur = { k: 'p', text: li ? l.text.replace(/^([•▪◦\-*–]|\d{1,2}[.)]|\[ ?[x ]?\])\s+/i, '') : l.text, li }; blocks.push(cur); }
    prev = l;
  }
  return { title, blocks };
}

// ---------------- Excel / CSV ----------------
async function readXlsx(buf) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const blocks = [];
  wb.eachSheet(ws => {
    const rows = [];
    ws.eachRow({ includeEmpty: false }, row => {
      const cells = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        const cell = row.getCell(c);
        const v = cell.value;
        cells.push(v instanceof Date ? isoDate(v) : (cell.text ?? '').toString().trim());
      }
      if (cells.some(Boolean)) rows.push(cells);
    });
    if (rows.length) blocks.push({ k: 'table', rows, sheet: ws.name });
  });
  return { title: '', blocks };
}
const isoDate = d => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

function readCsv(txt) {
  const first = txt.split(/\r?\n/)[0] || '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  if (rows[0]?.[0]) rows[0][0] = rows[0][0].replace(/^﻿/, '');
  return { title: '', blocks: rows.length ? [{ k: 'table', rows }] : [] };
}

// ---------------- Texto / Markdown ----------------
function readText(txt) {
  const blocks = [];
  let title = '', cur = null;
  for (const raw of txt.replace(/^﻿/, '').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) { cur = null; continue; }
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      if (h[1].length === 1 && !title && !blocks.length) title = h[2].trim();
      else blocks.push({ k: 'h', lvl: h[1].length, text: h[2].trim() });
      cur = null; continue;
    }
    const li = l.match(/^(?:[-*+•]|\d{1,3}[.)]|\[[ xX]?\]|- \[[ xX]?\])\s+(.*)$/);
    if (li) { blocks.push({ k: 'p', text: li[1].replace(/^\[[ xX]?\]\s*/, ''), li: true }); cur = null; continue; }
    if (cur) cur.text += ' ' + l; else { cur = { k: 'p', text: l }; blocks.push(cur); }
  }
  return { title, blocks };
}
