// Relatório em Excel (ExcelJS). As planilhas de dados já saem como "tabela" do Excel:
// botões de filtro em cada coluna, cabeçalho congelado e datas como datas (filtram por período).
// A planilha "SLA e ITIL" registra a metodologia em todo arquivo.
import ExcelJS from 'exceljs';
import { logoDataUrl, fmtMs, SIT } from './data.js';
import { parseRichText } from '@shared/richtext.js';

const BLUE = 'FF1D7BFF', GREEN = 'FF19B46A', INK = 'FF1D1F24', MUTED = 'FF6B7080', HEAD = 'FF182034';
const argb = h => 'FF' + h.replace('#', '').toUpperCase();
const SIT_C = Object.fromEntries(SIT.map(s => [s.n, argb(s.c)]));
const PRIO_C = { 'P1 Crítica': 'FFD4002A', 'P2 Alta': 'FFE0A020', 'P3 Média': 'FF1240E0', 'P4 Baixa': 'FF8A8F98' };
const hours = ms => Math.round(ms / 36e5 * 100) / 100;
// O Excel não tem fuso: grava a hora local como se fosse UTC (senão 18:00 em Brasília vira 21:00).
const d = ts => (ts ? new Date(+ts - new Date(+ts).getTimezoneOffset() * 6e4) : null);

export async function reportXlsx(rep) {
  const wb = new ExcelJS.Workbook();
  wb.creator = rep.by || 'Developer-Attack-Vinicius';
  wb.title = rep.title;
  wb.subject = 'Relatório de atividades - gestão por SLA (ITIL)';
  wb.created = new Date(rep.generatedAt);
  const logo = wb.addImage({ base64: await logoDataUrl(), extension: 'png' });

  summarySheet(wb, rep, logo);
  if (rep.message) notesSheet(wb, rep);
  activitiesSheet(wb, rep);
  if (rep.level !== 'summary' && rep.people.length) {
    tableSheet(wb, 'Por responsável', 'Responsaveis', [
      ['Responsável', 28], ['Total', 10], ['Concluídas', 12], ['Em aberto', 12], ['Atrasadas', 12], ['% concluído', 13, '0%'], ['Tempo (h)', 12, '0.00'],
    ], rep.people.map(p => [p.name, p.total, p.done, p.open, p.late, p.total ? p.done / p.total : 0, hours(p.timeMs)]));
  }
  if (rep.level !== 'summary' && rep.lists.length) {
    tableSheet(wb, 'Por lista', 'Listas', [
      ['Espaço / lista', 46], ['Total', 10], ['Concluídas', 12], ['Em aberto', 12], ['Atrasadas', 12], ['% concluído', 13, '0%'],
    ], rep.lists.map(p => [p.name, p.total, p.done, p.open, p.late, p.total ? p.done / p.total : 0]));
  }
  if (rep.level === 'full' && rep.timeLog.length) {
    tableSheet(wb, 'Registro de tempo', 'Tempo', [
      ['Início', 18, 'dd/mm/yyyy hh:mm'], ['Fim', 18, 'dd/mm/yyyy hh:mm'], ['Pessoa', 20], ['ID', 10], ['Atividade', 50], ['Duração (h)', 12, '0.00'], ['Nota', 40],
    ], rep.timeLog.map(e => [d(e.start), d(e.end), e.who, e.id, e.title, hours(e.ms), e.note]));
  }
  methodSheet(wb, rep);

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function summarySheet(wb, rep, logo) {
  const ws = wb.addWorksheet('Resumo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: BLUE } } });
  ws.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
  ws.addImage(logo, { tl: { col: 0.15, row: 0.2 }, ext: { width: 74, height: 74 } });
  for (let r = 1; r <= 4; r++) ws.getRow(r).height = 16;
  const put = (addr, v, font = {}) => { const c = ws.getCell(addr); c.value = v; c.font = { name: 'Calibri', ...font }; return c; };
  put('B1', 'Developer-Attack-Vinicius', { bold: true, size: 16, color: { argb: INK } });
  put('B2', 'Central de atividades · Gestão por SLA (ITIL)', { size: 10, color: { argb: GREEN }, bold: true });
  put('B3', rep.title, { bold: true, size: 13, color: { argb: INK } });
  put('B4', `Relatório ${rep.levelName}`, { size: 10, color: { argb: BLUE }, bold: true });

  let r = 6;
  const meta = [['Escopo', rep.scope], ['Período', rep.period], ['Responsável', rep.who], ['Conteúdo', rep.content],
    ['Gerado em', d(rep.generatedAt)], ['Por', rep.by || '-']];
  for (const [k, v] of meta) {
    put('A' + r, k, { color: { argb: MUTED } });
    const c = put('B' + r, v, { bold: true });
    if (v instanceof Date) c.numFmt = 'dd/mm/yyyy hh:mm';
    ws.mergeCells(`B${r}:G${r}`); c.alignment = { horizontal: 'left' };
    r++;
  }
  if (rep.message) {
    put('A' + r, 'Observações', { color: { argb: MUTED } });
    const c = put('B' + r, 'Veja a planilha "Observações"', { bold: true, color: { argb: BLUE }, underline: true });
    c.value = { text: 'Veja a planilha "Observações"', hyperlink: "#'Observações'!A1" };
    ws.mergeCells(`B${r}:G${r}`);
    r++;
  }

  const k = rep.kpi;
  r = block(ws, r + 1, 'Indicadores', ['Indicador', 'Valor'], [
    ['Total de atividades', k.total], ['Concluídas', k.done], ['Em aberto', k.open], ['Em andamento', k.active],
    ['Aguardando validação / bloqueadas', k.pause], ['Pendentes (não iniciadas)', k.pending], ['Atrasadas', k.late],
    ['Vencem nos próximos 7 dias', k.dueSoon], ['% concluído', { v: k.pctDone / 100, fmt: '0%' }],
    ['Concluídas no período', k.doneInPeriod], ['Criadas no período', k.createdInPeriod],
    ['Concluídas dentro do prazo', k.doneWithDue ? `${k.onTimeDone} de ${k.doneWithDue}` : '-'],
    ['SLA cumprido (resolvidas)', k.slaCompliance == null ? '-' : { v: k.slaCompliance / 100, fmt: '0%' }],
    ['Primeira resposta no prazo', k.respTotal ? `${k.respOk} de ${k.respTotal}` : '-'],
    ['Tempo registrado', fmtMs(k.timeMs)],
  ]);
  r = block(ws, r, 'Situação', ['Situação', 'Atividades', '%'], rep.bySit.map(([n, v]) => [n, v, { v: k.total ? v / k.total : 0, fmt: '0%' }]), (row, i) => {
    row.getCell(1).font = { bold: true, color: { argb: argb(rep.bySit[i][2]) } };
  });
  r = block(ws, r, 'Prioridade ITIL (impacto × urgência)', ['Prioridade', 'Atividades', '%'], rep.byPrio.map(([n, v]) => [n, v, { v: k.total ? v / k.total : 0, fmt: '0%' }]), (row, i) => {
    row.getCell(1).font = { bold: true, color: { argb: PRIO_C[rep.byPrio[i][0]] } };
  });
  if (k.slaTotal) {
    const names = { met: 'Cumprido', late: 'Resolvido fora do SLA', breach: 'Violado (em aberto)', risk: 'Em risco (≥ 75%)', ok: 'No prazo', wait: 'Pausado', na: 'Não iniciado' };
    r = block(ws, r, 'Cumprimento do SLA', ['Situação do SLA', 'Atividades'], Object.entries(names).filter(([s]) => k.sla[s]).map(([s, n]) => [n, k.sla[s]]));
  }
  if (rep.byTipo.length) r = block(ws, r, 'Tipo ITIL', ['Tipo', 'Atividades'], rep.byTipo.map(([n, v]) => [n === '—' ? 'Sem tipo' : n, v]));
  if (rep.stages.length) r = block(ws, r, 'Etapas do cronograma', ['Etapa', 'Total', 'Concluídas', 'Em aberto', 'Atrasadas'], rep.stages.map(s => [s.name, s.total, s.done, s.open, s.late]));
  put('A' + (r + 1), 'Este sistema trabalha sobre SLA e ITIL. Veja a planilha "SLA e ITIL". Use os filtros da planilha "Atividades" para recortar por situação, prazo, responsável e SLA.', { italic: true, size: 9, color: { argb: MUTED } });
  ws.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
  ws.headerFooter.oddFooter = '&LGestão por SLA (ITIL) · Developer-Attack-Vinicius&RPágina &P de &N';
}

/** Observações digitadas na janela (Markdown simples): títulos, listas e tabelas de verdade. */
function notesSheet(wb, rep) {
  const blocks = parseRichText(rep.message);
  const ncol = Math.max(6, ...blocks.filter(b => b.type === 'table').map(b => b.head.length));
  const ws = wb.addWorksheet('Observações', { views: [{ showGridLines: false }], properties: { tabColor: { argb: GREEN } } });
  const widths = [14, 30, 40, 48, 14, 14, 14, 14].slice(0, ncol);
  while (widths.length < ncol) widths.push(16);
  ws.columns = widths.map(width => ({ width }));
  const total = widths.reduce((s, w) => s + w, 0);
  const last = String.fromCharCode(64 + ncol);
  const t = ws.getCell('A1');
  t.value = 'Observações'; t.font = { bold: true, size: 14, color: { argb: INK } };
  ws.getCell('A2').value = `${rep.title} · ${rep.scope} · gestão por SLA (ITIL)`;
  ws.getCell('A2').font = { size: 9, color: { argb: MUTED } };
  let r = 4, blank = true;
  const line = (text, font = {}, indent = 0) => {
    const c = ws.getCell('A' + r);
    c.value = text; c.font = { name: 'Calibri', ...font };
    c.alignment = { wrapText: true, vertical: 'top', horizontal: 'left', indent };
    ws.mergeCells(`A${r}:${last}${r}`);
    ws.getRow(r).height = Math.max(15, Math.ceil(String(text).length / (total * 1.1)) * 15);
    r++;
  };
  for (const b of blocks) {
    if (b.type === 'gap' || b.type === 'hr') { if (!blank) { r++; blank = true; } continue; }
    blank = false;
    if (b.type === 'h') { line(b.text, { bold: true, size: b.level <= 1 ? 13 : 12, color: { argb: INK } }); continue; }
    if (b.type === 'li') { line(`${b.n ? b.n + '.' : '•'} ${b.text}`, {}, 1 + b.depth); continue; }
    if (b.type === 'p') { line(b.text); continue; }
    // tabela
    const hr = ws.getRow(r);
    b.head.forEach((h, i) => {
      const c = hr.getCell(i + 1);
      c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
      c.alignment = { wrapText: true, vertical: 'middle' };
    });
    r++;
    for (const row of b.rows) {
      const x = ws.getRow(r);
      let tallest = 1;
      row.forEach((v, i) => {
        const c = x.getCell(i + 1);
        c.value = v; c.alignment = { wrapText: true, vertical: 'top' };
        c.border = { bottom: { style: 'thin', color: { argb: 'FFE4E6EB' } } };
        if (i === 0) c.font = { bold: true };
        tallest = Math.max(tallest, Math.ceil(String(v).length / (widths[i] * 1.1)));
      });
      x.height = Math.max(15, tallest * 15);
      r++;
    }
    r++; blank = true;
  }
  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.headerFooter.oddFooter = '&LGestão por SLA (ITIL) · Developer-Attack-Vinicius&RPágina &P de &N';
}

function block(ws, r, title, head, rows, decorate) {
  const t = ws.getCell('A' + r);
  t.value = title; t.font = { bold: true, size: 12, color: { argb: INK } };
  t.border = { bottom: { style: 'medium', color: { argb: BLUE } } };
  r++;
  const hr = ws.getRow(r);
  head.forEach((h, i) => {
    const c = hr.getCell(i + 1);
    c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
    c.alignment = { horizontal: i ? 'right' : 'left' };
  });
  r++;
  rows.forEach((vals, i) => {
    const row = ws.getRow(r);
    vals.forEach((v, j) => {
      const c = row.getCell(j + 1);
      if (v && typeof v === 'object' && 'v' in v) { c.value = v.v; c.numFmt = v.fmt; } else c.value = v;
      c.alignment = { horizontal: j ? 'right' : 'left' };
      if (i % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F7F9' } };
      c.border = { bottom: { style: 'thin', color: { argb: 'FFE4E6EB' } } };
    });
    decorate?.(row, i);
    r++;
  });
  return r + 1;
}

function activitiesSheet(wb, rep) {
  const L = rep.level;
  const cols = [
    ['ID', 10, r => r.id],
    ['Atividade', 50, r => r.title],
    ['Espaço', 18, r => r.space],
    ['Lista', 22, r => r.list],
    ['Situação', 22, r => r.sitName],
    ['Status', 20, r => r.status],
    ['Prioridade', 13, r => r.prioName],
    ['Responsáveis', 24, r => r.assigneeNames.join(', ') || 'Sem responsável'],
    ['Prazo', 12, r => d(r.dueTs), 'dd/mm/yyyy'],
    ['Situação do prazo', 26, r => r.prazo],
    ['Atrasada', 10, r => (r.late ? 'Sim' : 'Não')],
    ['SLA', 20, r => r.slaName || '-'],
    ...(L !== 'summary' ? [
      ['Tipo ITIL', 22, r => r.tipo || '-'],
      ['Impacto', 10, r => r.impacto || '-'],
      ['Urgência', 10, r => r.urgencia || '-'],
      ['Etapa', 28, r => r.etapa || '-'],
      ['Tags', 20, r => r.tags],
      ['Aberta em', 17, r => d(r.createdTs), 'dd/mm/yyyy hh:mm'],
      ['Concluída em', 17, r => d(r.resolvedTs), 'dd/mm/yyyy hh:mm'],
      ['SLA usado', 11, r => (r.slaPct == null ? null : r.slaPct / 100), '0%'],
    ] : []),
    ...(L === 'full' ? [
      ['SLA (detalhe)', 26, r => r.slaLab || '-'],
      ['Meta SLA (resp./resol.)', 18, r => r.slaTarget || '-'],
      ['Resposta no prazo', 12, r => (r.respOk == null ? '-' : r.respOk ? 'Sim' : 'Não')],
      ['Tempo (h)', 11, r => hours(r.timeMs), '0.00'],
      ['Checklist', 11, r => r.checklist || '-'],
      ['Subtarefas', 11, r => r.subtasks || '-'],
      ['Tarefa-mãe', 12, r => r.parent || '-'],
      ['Descrição', 70, r => r.desc],
    ] : []),
  ];
  const ws = tableSheet(wb, 'Atividades', 'Atividades', cols.map(([n, w, , f]) => [n, w, f]), rep.rows.map(r => cols.map(c => c[2](r))), GREEN);
  // Cores da situação e da prioridade.
  const iSit = cols.findIndex(c => c[0] === 'Situação') + 1, iPrio = cols.findIndex(c => c[0] === 'Prioridade') + 1, iPz = cols.findIndex(c => c[0] === 'Situação do prazo') + 1;
  rep.rows.forEach((r, i) => {
    const row = ws.getRow(i + 2);
    row.getCell(iSit).font = { bold: true, color: { argb: SIT_C[r.sitName] || INK } };
    row.getCell(iPrio).font = { bold: true, color: { argb: PRIO_C[r.prioName] || INK } };
    if (r.late) row.getCell(iPz).font = { bold: true, color: { argb: 'FFD4002A' } };
    if (L === 'full') row.getCell(cols.length).alignment = { wrapText: true, vertical: 'top' };
  });
}

/** Planilha com uma tabela do Excel (filtro em cada coluna) e cabeçalho congelado. */
function tableSheet(wb, name, tname, cols, rows, tab = BLUE) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, xSplit: name === 'Atividades' ? 2 : 0 }], properties: { tabColor: { argb: tab } } });
  ws.addTable({
    name: tname, ref: 'A1', headerRow: true,
    style: { theme: 'TableStyleMedium2', showRowStripes: true },
    columns: cols.map(([n]) => ({ name: n, filterButton: true })),
    rows: rows.length ? rows : [cols.map(() => null)],
  });
  cols.forEach(([, w, fmt], i) => {
    const c = ws.getColumn(i + 1); c.width = w;
    if (fmt) c.eachCell((cell, rn) => { if (rn > 1) cell.numFmt = fmt; });
  });
  ws.getRow(1).height = 20;
  ws.getRow(1).alignment = { vertical: 'middle' };
  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };
  ws.headerFooter.oddFooter = '&LGestão por SLA (ITIL) · Developer-Attack-Vinicius&RPágina &P de &N';
  return ws;
}

function methodSheet(wb, rep) {
  const m = rep.method;
  const ws = wb.addWorksheet('SLA e ITIL', { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FF7A3CF0' } } });
  ws.columns = [{ width: 26 }, { width: 24 }, { width: 24 }];
  const t = ws.getCell('A1'); t.value = m.title; t.font = { bold: true, size: 14, color: { argb: INK } };
  let r = 3;
  for (const ln of m.lines) {
    ws.mergeCells(`A${r}:F${r}`);
    const c = ws.getCell('A' + r); c.value = ln; c.alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = 32; r++;
  }
  r++;
  ['Prioridade', 'Prazo de resposta', 'Prazo de resolução'].forEach((h, i) => {
    const c = ws.getRow(r).getCell(i + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
  });
  for (const row of m.table) { r++; row.forEach((v, i) => { const c = ws.getRow(r).getCell(i + 1); c.value = v; if (!i) c.font = { bold: true, color: { argb: PRIO_C[v] || INK } }; }); }
  for (let i = 4; i <= 6; i++) ws.getColumn(i).width = 24;
}
