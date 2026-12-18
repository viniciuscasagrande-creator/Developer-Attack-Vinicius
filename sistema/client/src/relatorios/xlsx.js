// Relatório de projeto em Excel: capa com logo, conteúdo em texto, cada tabela numa planilha (com filtros),
// todos os itens ITIL numa tabela só (prioridade e metas de SLA calculadas), indicadores, gráficos,
// checklist e a planilha "SLA e ITIL" com a metodologia.
import ExcelJS from 'exceljs';
import { parseRichText } from '@shared/richtext.js';
import { itil } from '@shared/reportdoc.js';
import { PRIO_HEX, STATUS_HEX, stamp, logoDataUrl } from './common.js';

const BLUE = 'FF1D7BFF', GREEN = 'FF19B46A', INK = 'FF1D1F24', MUTED = 'FF6B7080', HEAD = 'FF182034';
const argb = h => 'FF' + String(h || '#1d1f24').replace('#', '').toUpperCase();
const FOOT = '&LGestão por SLA (ITIL) · Developer-Attack-Vinicius&RPágina &P de &N';
const day = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

export async function projectXlsx(R) {
  const wb = new ExcelJS.Workbook();
  wb.creator = R.doc.meta.author || R.by || 'Developer-Attack-Vinicius';
  wb.title = R.title; wb.subject = 'Relatório de projeto - gestão por SLA (ITIL)'; wb.keywords = R.doc.meta.tags.join(', ');
  wb.created = new Date(R.generatedAt);
  const logo = wb.addImage({ base64: await logoDataUrl(), extension: 'png' });
  // O Excel compara nomes de planilha sem diferenciar maiúsculas, recusa apóstrofo nas pontas e reserva "History".
  const names = new Set(['Relatório', 'Conteúdo', 'Itens ITIL', 'Indicadores', 'Gráficos', 'Checklist', 'SLA e ITIL', 'History'].map(n => n.toLowerCase()));
  const sheetName = base => {
    let s = String(base || 'Tabela').replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || 'Tabela', k = 2, name = s;
    while (names.has(name.toLowerCase())) name = `${s.slice(0, 25)} ${k++}`;
    names.add(name.toLowerCase()); return name;
  };

  cover(wb, R, logo);
  contentSheet(wb, R);

  const items = R.doc.sections.filter(s => s.type === 'items').flatMap(s => s.items.map(i => ({ ...i, section: s.title })));
  if (items.length) {
    const ws = tableSheet(wb, 'Itens ITIL', 'ItensITIL', [
      ['ID', 9], ['Item', 46], ['Seção', 22], ['Tipo ITIL', 22], ['Impacto', 10], ['Urgência', 10], ['Prioridade', 13], ['Meta resposta (h úteis)', 14, '0'],
      ['Meta resolução (h úteis)', 14, '0'], ['Status', 14], ['Responsável', 20], ['Prazo', 12, 'dd/mm/yyyy'], ['Descrição', 60],
    ], items.map((i, k) => { const x = itil(i, R.cfg); return [i.id || String(k + 1), i.title, i.section, i.tipo, x.impName, x.urgName, x.name, x.resp, x.resol, i.status, i.owner, day(i.due), i.desc]; }), GREEN);
    items.forEach((i, k) => {
      const row = ws.getRow(k + 2);
      row.getCell(7).font = { bold: true, color: { argb: argb(PRIO_HEX[itil(i, R.cfg).p]) } };
      row.getCell(10).font = { bold: true, color: { argb: argb(STATUS_HEX[i.status]) } };
      row.getCell(13).alignment = { wrapText: true, vertical: 'top' };
    });
  }
  for (const s of R.doc.sections.filter(x => x.type === 'table')) {
    const w = s.head.map((h, i) => Math.min(60, Math.max(12, String(h).length + 4, ...s.rows.map(r => String(r[i] || '').length * 0.9))));
    tableSheet(wb, sheetName(s.title), null, s.head.map((h, i) => [uniqueHead(s.head, i), w[i]]), s.rows.map(r => r.map(c => numeric(c))));
  }
  const kpis = R.doc.sections.filter(s => s.type === 'kpis').flatMap(s => s.kpis.map(k => [s.title, k.label, k.value, k.note]));
  if (kpis.length) tableSheet(wb, 'Indicadores', 'Indicadores', [['Seção', 24], ['Indicador', 32], ['Valor', 16], ['Observação', 40]], kpis);
  const bars = R.doc.sections.filter(s => s.type === 'chart').flatMap(s => s.bars.map(b => [s.title, b.label, b.value, s.unit]));
  if (bars.length) tableSheet(wb, 'Gráficos', 'Graficos', [['Gráfico', 28], ['Item', 32], ['Valor', 14, '#,##0.##'], ['Unidade', 12]], bars);
  const checks = R.doc.sections.filter(s => s.type === 'checklist').flatMap(s => s.checks.map(c => [s.title, c.t, c.ok ? 'Sim' : 'Não']));
  if (checks.length) tableSheet(wb, 'Checklist', 'Checklist', [['Seção', 26], ['Item', 60], ['Concluído', 12]], checks);
  methodSheet(wb, R);

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const uniqueHead = (head, i) => { const h = String(head[i] || `Coluna ${i + 1}`).trim() || `Coluna ${i + 1}`; return head.slice(0, i).some(x => String(x).trim() === h) ? `${h} (${i + 1})` : h; };
const numeric = v => (/^-?\d{1,15}([.,]\d+)?$/.test(String(v).trim()) ? Number(String(v).replace(',', '.')) : v);

function cover(wb, R, logo) {
  const ws = wb.addWorksheet('Relatório', { views: [{ showGridLines: false }], properties: { tabColor: { argb: BLUE } } });
  ws.columns = [{ width: 28 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }];
  ws.addImage(logo, { tl: { col: 0.15, row: 0.2 }, ext: { width: 74, height: 74 } });
  for (let r = 1; r <= 4; r++) ws.getRow(r).height = 16;
  const put = (addr, v, font = {}) => { const c = ws.getCell(addr); c.value = v; c.font = { name: 'Calibri', ...font }; return c; };
  put('B1', 'Developer-Attack-Vinicius', { bold: true, size: 16, color: { argb: INK } });
  put('B2', 'Relatório de projeto · Gestão por SLA (ITIL)', { size: 10, color: { argb: GREEN }, bold: true });
  put('B3', R.title, { bold: true, size: 13, color: { argb: INK } });
  put('B4', `${R.code === 'MOD' ? 'Modelo' : R.code} · ${R.statusName} · v${R.version || 1} · ${R.doc.meta.confidentiality}`, { size: 10, color: { argb: BLUE }, bold: true });
  let r = 6;
  if (R.doc.meta.subtitle) { put('A' + r, R.doc.meta.subtitle, { italic: true, color: { argb: MUTED } }); ws.mergeCells(`A${r}:E${r}`); r += 2; }
  const block = (title, rows, color) => {
    const t = put('A' + r, title, { bold: true, size: 12, color: { argb: INK } });
    t.border = { bottom: { style: 'medium', color: { argb: BLUE } } };
    r++;
    for (const [k, v] of rows) {
      put('A' + r, k, { color: { argb: MUTED } });
      const c = put('B' + r, v, { bold: true, color: { argb: color?.(k) || INK } });
      ws.mergeCells(`B${r}:E${r}`); c.alignment = { horizontal: 'left', wrapText: true };
      r++;
    }
    r++;
  };
  block('Dados do relatório', [...R.metaRows, ['Tags', R.doc.meta.tags.join(', ') || '-'], ['Gerado em', `${stamp(R.generatedAt)}${R.by ? ' por ' + R.by : ''}`]]);
  block('Classificação ITIL e metas de SLA', R.itilRows, k => (k === 'Prioridade' ? argb(PRIO_HEX[R.itil.p]) : null));
  if (R.doc.meta.summary) {
    put('A' + r, 'Resumo executivo', { bold: true, size: 12 }).border = { bottom: { style: 'medium', color: { argb: BLUE } } };
    r++;
    for (const b of parseRichText(R.doc.meta.summary)) {
      if (b.type === 'gap' || b.type === 'hr' || b.type === 'table') continue;
      const c = put('A' + r, b.type === 'li' ? `• ${b.text}` : b.text, { bold: b.type === 'h' });
      ws.mergeCells(`A${r}:E${r}`); c.alignment = { wrapText: true, vertical: 'top' };
      ws.getRow(r).height = Math.max(15, Math.ceil(b.text.length / 110) * 15);
      r++;
    }
    r++;
  }
  if (R.items.total) {
    block(`Itens ITIL (${R.items.total}, ${R.items.open} em aberto)`, [...R.items.byPrio.map(([n, v]) => [n, v]), ...R.items.byStatus.filter(([, v]) => v).map(([n, v]) => [n, v])], k => (PRIO_HEX[k.slice(0, 2)] ? argb(PRIO_HEX[k.slice(0, 2)]) : null));
  }
  put('A' + r, 'Este relatório segue a gestão por SLA (ITIL). Veja a planilha "SLA e ITIL". Tabelas e itens têm filtros nas próprias planilhas.', { italic: true, size: 9, color: { argb: MUTED } });
  ws.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.headerFooter.oddFooter = FOOT;
}

/** Todas as seções em ordem, em texto (o "corpo" do relatório). */
function contentSheet(wb, R) {
  const ws = wb.addWorksheet('Conteúdo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: GREEN } } });
  ws.columns = [{ width: 4 }, { width: 30 }, { width: 30 }, { width: 30 }, { width: 30 }, { width: 20 }];
  let r = 1;
  const line = (text, font = {}, indent = 0, h) => {
    const c = ws.getCell('B' + r);
    c.value = text; c.font = { name: 'Calibri', ...font };
    c.alignment = { wrapText: true, vertical: 'top', indent };
    ws.mergeCells(`B${r}:F${r}`);
    ws.getRow(r).height = h || Math.max(15, Math.ceil(String(text).length / 120) * 15);
    r++;
  };
  line(R.title, { bold: true, size: 15 }, 0, 22);
  line(`${R.code === 'MOD' ? 'Modelo' : R.code} · ${R.project || 'Geral'} · ${R.itil.name} · ${R.doc.meta.tipo}`, { color: { argb: MUTED }, size: 9 });
  r++;
  let n = 0;
  for (const s of R.doc.sections) {
    if (s.type === 'pagebreak') { r++; continue; }
    if (s.title) { line(`${++n}. ${s.title}`, { bold: true, size: 12, color: { argb: INK } }); ws.getCell('B' + (r - 1)).border = { bottom: { style: 'thin', color: { argb: BLUE } } }; }
    if (s.type === 'text') {
      for (const b of parseRichText(s.text)) {
        if (b.type === 'gap' || b.type === 'hr') { r++; continue; }
        if (b.type === 'h') line(b.text, { bold: true });
        else if (b.type === 'li') line(`${b.n ? b.n + '.' : '•'} ${b.text}`, {}, 1 + b.depth);
        else if (b.type === 'p') line(b.text);
        else if (b.type === 'table') { line(`Tabela: ${b.head.join(' | ')}`, { italic: true, color: { argb: MUTED } }); for (const row of b.rows) line(row.join(' | '), {}, 1); }
      }
    } else if (s.type === 'kpis') for (const k of s.kpis) line(`${k.label}: ${k.value}${k.note ? ` (${k.note})` : ''}`, { bold: true, color: { argb: argb(k.color) } }, 1);
    else if (s.type === 'table') line(`Tabela com ${s.rows.length} linha(s): veja a planilha própria.`, { italic: true, color: { argb: MUTED } });
    else if (s.type === 'items') line(`${s.items.length} item(ns) ITIL: veja a planilha "Itens ITIL".`, { italic: true, color: { argb: MUTED } });
    else if (s.type === 'chart') for (const b of s.bars) line(`${b.label}: ${b.value}${s.unit ? ' ' + s.unit : ''}`, {}, 1);
    else if (s.type === 'checklist') for (const c of s.checks) line(`${c.ok ? '☑' : '☐'} ${c.t}`, { color: { argb: c.ok ? MUTED : INK } }, 1);
    else if (s.type === 'image') line(`Imagem: ${s.caption || s.name || 'sem legenda'} (no PDF e no Word)`, { italic: true, color: { argb: MUTED } });
    else if (s.type === 'signatures') for (const g of s.signs) line(`${g.role}: ${g.name || '________________'}${g.date ? ' · ' + g.date.split('-').reverse().join('/') : ''}`, {}, 1);
    r++;
  }
  ws.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.headerFooter.oddFooter = FOOT;
}

let tcount = 0;
function tableSheet(wb, name, tname, cols, rows, tab = BLUE) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }], properties: { tabColor: { argb: tab } } });
  ws.addTable({
    name: tname || `Tabela${++tcount}`, ref: 'A1', headerRow: true,
    style: { theme: 'TableStyleMedium2', showRowStripes: true },
    columns: cols.map(([n]) => ({ name: n, filterButton: true })),
    rows: rows.length ? rows : [cols.map(() => null)],
  });
  cols.forEach(([, w, fmt], i) => {
    const c = ws.getColumn(i + 1); c.width = w;
    c.eachCell((cell, rn) => { if (rn > 1) { if (fmt) cell.numFmt = fmt; cell.alignment = { wrapText: true, vertical: 'top' }; } });
  });
  ws.getRow(1).height = 20;
  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };
  ws.headerFooter.oddFooter = FOOT;
  return ws;
}

function methodSheet(wb, R) {
  const m = R.method;
  const ws = wb.addWorksheet('SLA e ITIL', { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FF7A3CF0' } } });
  ws.columns = [{ width: 26 }, { width: 24 }, { width: 24 }, { width: 24 }, { width: 24 }, { width: 24 }];
  const t = ws.getCell('A1'); t.value = m.title; t.font = { bold: true, size: 14, color: { argb: INK } };
  let r = 3;
  for (const ln of m.lines) { ws.mergeCells(`A${r}:F${r}`); const c = ws.getCell('A' + r); c.value = ln; c.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(r).height = 32; r++; }
  r++;
  ['Prioridade', 'Prazo de resposta', 'Prazo de resolução'].forEach((h, i) => {
    const c = ws.getRow(r).getCell(i + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
  });
  for (const row of m.table) { r++; row.forEach((v, i) => { const c = ws.getRow(r).getCell(i + 1); c.value = v; if (!i) c.font = { bold: true, color: { argb: argb(PRIO_HEX[String(v).slice(0, 2)]) } }; }); }
}
