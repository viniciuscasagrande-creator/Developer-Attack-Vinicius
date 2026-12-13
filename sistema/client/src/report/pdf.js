// Relatório em PDF (jsPDF + autotable). A logo é obrigatória: vai na capa e no cabeçalho de todas as páginas.
// Todo PDF registra a metodologia (SLA · ITIL) no cabeçalho, no rodapé e numa seção própria.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoDataUrl, fmtMs } from './data.js';
import { parseRichText } from '@shared/richtext.js';

export const BLUE = [29, 123, 255], GREEN = [25, 180, 106], INK = [29, 31, 36], MUTED = [107, 112, 128], LINE = [228, 230, 235], SOFT = [246, 247, 249];
export const M = 14; // margem (mm)
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// As fontes padrão do PDF só têm Latin-1: troca o que estiver fora.
export const safe = s => String(s ?? '').replace(/[—–]/g, '-').replace(/→/g, '->').replace(/[−‑]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/≈/g, '~').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...')
  .replace(/[^\x00-\xFF]/g, '');

export async function reportPdf(rep) {
  const logo = await logoDataUrl();
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth(), Hh = doc.internal.pageSize.getHeight();
  const CW = W - 2 * M;
  doc.setProperties({ title: safe(rep.title), subject: 'Relatório de atividades - gestão por SLA (ITIL)', author: safe(rep.by), creator: 'Developer-Attack-Vinicius' });

  // ---------- capa / cabeçalho da 1ª página ----------
  doc.addImage(logo, 'PNG', M, 10, 24, 24);
  doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(17).text('Developer-Attack-', M + 29, 18);
  doc.setTextColor(...GREEN).text('Vinicius', M + 29 + doc.getTextWidth('Developer-Attack-'), 18);
  doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(9.5).text('Central de atividades  ·  Gestão por SLA (ITIL)', M + 29, 23.5);
  doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(13).text(safe(rep.title), M + 29, 31);
  badge(doc, `Relatório ${rep.levelName}`, W - M, 15);
  gradientLine(doc, M, 38, CW);

  let y = 43;
  const meta = [['Escopo', rep.scope], ['Período', rep.period], ['Responsável', rep.who], ['Conteúdo', rep.content],
    ['Gerado em', new Date(rep.generatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })], ['Por', rep.by || '-']];
  doc.setFontSize(8.5);
  meta.forEach(([k, v], i) => {
    const x = M + (i % 3) * (CW / 3), yy = y + Math.floor(i / 3) * 5.5;
    doc.setTextColor(...MUTED).setFont('helvetica', 'normal').text(k + ':', x, yy);
    doc.setTextColor(...INK).setFont('helvetica', 'bold').text(safe(doc.splitTextToSize(safe(v), CW / 3 - 22)[0] || '-'), x + 20, yy);
  });
  y += 14;

  const tbl = (head, body, opt = {}) => {
    autoTable(doc, {
      startY: y, head: [head.map(safe)], body: body.map(r => r.map(c => safe(c))), margin: { left: M, right: M, top: 24, bottom: 16 },
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow: 'linebreak' },
      headStyles: { fillColor: [24, 32, 52], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: SOFT },
      ...opt,
    });
    y = doc.lastAutoTable.finalY + 6;
  };
  const sub = (title, need = 22) => { y = ensure(doc, y, need); y = section(doc, title, y); };

  // ---------- observações (mensagem da janela de relatórios; aceita Markdown simples) ----------
  if (rep.message) {
    y = section(doc, 'Observações', y);
    for (const bk of parseRichText(rep.message)) {
      if (bk.type === 'gap') { y += 2; continue; }
      if (bk.type === 'hr') { y = ensure(doc, y, 4); doc.setDrawColor(...LINE).setLineWidth(0.3).line(M, y - 1, M + CW, y - 1); y += 3; continue; }
      if (bk.type === 'table') {
        y = ensure(doc, y, 16);
        tbl(bk.head, bk.rows, {
          styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.3, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow: 'linebreak' },
          headStyles: { fillColor: [24, 32, 52], textColor: 255, fontStyle: 'bold', fontSize: 7 },
        });
        continue;
      }
      const h = bk.type === 'h', li = bk.type === 'li';
      const size = h ? (bk.level <= 1 ? 11 : bk.level === 2 ? 10 : 9.5) : 8.8;
      const x = M + 1 + (li ? 4 + bk.depth * 4 : 0), lh = size * 0.45;
      doc.setFontSize(size).setTextColor(...INK).setFont('helvetica', h ? 'bold' : 'normal');
      const parts = doc.splitTextToSize(safe(bk.text), M + CW - x);
      if (h) y += 1.5;
      y = ensure(doc, y, parts.length * lh + 2);
      if (li) doc.text(bk.n ? bk.n + '.' : '-', x - 3.5, y);
      doc.text(parts, x, y);
      y += parts.length * lh + (h ? 1.5 : 1);
    }
    doc.setFont('helvetica', 'normal');
    y += 4;
  }

  // ---------- indicadores ----------
  const k = rep.kpi;
  y = section(doc, 'Indicadores', y);
  const cards1 = [['Total', k.total, INK], ['Concluídas', k.done, hex('#11804a')], ['Em andamento', k.active, hex('#1240e0')],
    ['Pendentes', k.pending, MUTED], ['Aguardando / bloq.', k.pause, hex('#b07a00')], ['Atrasadas', k.late, hex('#d4002a')]];
  const cards2 = [['% concluído', k.pctDone + '%', GREEN], ['Concluídas no prazo', k.doneWithDue ? `${k.onTimeDone}/${k.doneWithDue}` : '-', hex('#11804a')],
    ['Vencem em 7 dias', k.dueSoon, hex('#b07a00')], ['SLA cumprido', k.slaCompliance == null ? '-' : k.slaCompliance + '%', BLUE],
    ['Resposta no prazo', k.respTotal ? `${k.respOk}/${k.respTotal}` : '-', BLUE], ['Tempo registrado', fmtMs(k.timeMs), INK]];
  y = cards(doc, cards1, y, CW) + 2;
  y = cards(doc, cards2, y, CW) + 4;

  // barra de progresso
  doc.setFillColor(...LINE).roundedRect(M, y, CW, 3.2, 1.6, 1.6, 'F');
  if (k.pctDone) { doc.setFillColor(...GREEN).roundedRect(M, y, Math.max(3.2, CW * k.pctDone / 100), 3.2, 1.6, 1.6, 'F'); }
  doc.setFontSize(8).setTextColor(...MUTED).setFont('helvetica', 'normal')
    .text(`${k.done} de ${k.total} concluídas · ${k.open} em aberto · ${k.doneInPeriod} concluídas no período · ${k.createdInPeriod} criadas no período`, M, y + 7.5);
  y += 13;

  // ---------- situação e prioridade (gráficos de barras) ----------
  y = ensure(doc, y, 52);
  y = section(doc, 'Situação das atividades e prioridade ITIL', y);
  const half = (CW - 8) / 2;
  const y1 = bars(doc, rep.bySit.map(([n, v, c]) => [n, v, hex(c)]), M, y, half, k.total);
  const y2 = bars(doc, rep.byPrio.map(([n, v], i) => [n, v, hex(['#d4002a', '#e0a020', '#1240e0', '#8a8f98'][i])]), M + half + 8, y, half, k.total);
  y = Math.max(y1, y2) + 4;

  // ---------- SLA ----------
  if (k.slaTotal) {
    y = ensure(doc, y, 40);
    y = section(doc, 'Cumprimento do SLA', y);
    const order = ['met', 'late', 'breach', 'risk', 'ok', 'wait', 'na'];
    const names = { met: 'Cumprido', late: 'Resolvido fora do SLA', breach: 'Violado (em aberto)', risk: 'Em risco (>= 75%)', ok: 'No prazo', wait: 'Pausado', na: 'Não iniciado' };
    const cols = { met: '#11804a', late: '#d4002a', breach: '#d4002a', risk: '#e0a020', ok: '#1240e0', wait: '#8a8f98', na: '#b8bcc6' };
    y = bars(doc, order.filter(s => k.sla[s]).map(s => [names[s], k.sla[s], hex(cols[s])]), M, y, CW, k.slaTotal) + 4;
  }

  // ---------- análises (médio e completo) ----------
  if (rep.level !== 'summary') {
    if (rep.people.length) {
      sub('Por responsável');
      tbl(['Responsável', 'Total', 'Concluídas', 'Em aberto', 'Atrasadas', '% concluído', 'Tempo'],
        rep.people.map(p => [p.name, p.total, p.done, p.open, p.late, p.total ? Math.round(p.done / p.total * 100) + '%' : '-', fmtMs(p.timeMs)]),
        { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } } });
    }
    if (rep.lists.length > 1) {
      sub('Por lista');
      tbl(['Espaço / lista', 'Total', 'Concluídas', 'Em aberto', 'Atrasadas', '% concluído'],
        rep.lists.map(p => [p.name, p.total, p.done, p.open, p.late, p.total ? Math.round(p.done / p.total * 100) + '%' : '-']),
        { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } });
    }
    if (rep.stages.length) {
      sub('Por etapa do cronograma');
      tbl(['Etapa', 'Total', 'Concluídas', 'Em aberto', 'Atrasadas'], rep.stages.map(p => [p.name, p.total, p.done, p.open, p.late]));
    }
    if (rep.byTipo.length && rep.byTipo.some(([n]) => n !== '—')) {
      sub('Por tipo ITIL');
      tbl(['Tipo ITIL', 'Atividades'], rep.byTipo.map(([n, v]) => [n === '—' ? 'Sem tipo' : n, v]), { tableWidth: CW / 2 });
    }
  }

  // ---------- listas de atenção ----------
  const short = r => [r.id, r.title, r.assigneeNames.join(', ') || '-', r.prioName, r.status, r.dueTxt, r.prazo, r.slaLab || '-'];
  const shortHead = ['ID', 'Atividade', 'Responsável', 'Prioridade', 'Status', 'Prazo', 'Situação do prazo', 'SLA'];
  const shortCols = { 0: { cellWidth: 14, fontStyle: 'bold' }, 1: { cellWidth: 48 }, 3: { cellWidth: 17 }, 5: { cellWidth: 17 } };
  const lateRows = rep.rows.filter(r => r.late);
  if (rep.level === 'summary') {
    sub(`Atividades atrasadas (${lateRows.length})`);
    if (lateRows.length) tbl(shortHead, lateRows.slice(0, 15).map(short), { columnStyles: shortCols, bodyStyles: { textColor: INK } });
    else note('Nenhuma atividade atrasada.');
    if (lateRows.length > 15) note(`... e mais ${lateRows.length - 15}. Veja o relatório médio ou completo.`);
  } else {
    const groups = [
      ['Atrasadas', lateRows],
      ['Vencendo nos próximos 7 dias', rep.rows.filter(r => r.sit !== 'done' && !r.late && r.dueTs && r.dueTs - rep.generatedAt <= 7 * 864e5)],
      ['Em andamento', rep.rows.filter(r => r.sit === 'active')],
      ['Aguardando validação / bloqueadas', rep.rows.filter(r => r.sit === 'pause')],
      ['Pendentes (não iniciadas)', rep.rows.filter(r => r.sit === 'pending')],
      ['Concluídas', rep.rows.filter(r => r.sit === 'done')],
    ];
    for (const [title, list] of groups) {
      if (!list.length) continue;
      sub(`${title} (${list.length})`);
      tbl(shortHead, list.map(short), { columnStyles: shortCols });
    }
  }

  // ---------- detalhe completo ----------
  if (rep.level === 'full' && rep.rows.length) {
    doc.addPage(); y = 26;
    y = section(doc, `Detalhe das atividades (${rep.rows.length})`, y);
    tbl(['ID', 'Atividade e descrição', 'Lista / etapa', 'ITIL', 'Status', 'Datas', 'SLA', 'Tempo · checklist'],
      rep.rows.map(r => [
        r.id + (r.parent ? `\n(sub de ${r.parent})` : ''),
        r.title + (r.desc ? '\n' + r.desc.slice(0, 600) + (r.desc.length > 600 ? '...' : '') : '') + (r.tags ? `\nTags: ${r.tags}` : ''),
        r.path + (r.etapa ? `\nEtapa ${r.etapa}` : ''),
        `${r.prioName}\n${r.tipo || '-'}\nImp. ${r.impacto || '-'} · Urg. ${r.urgencia || '-'}`,
        `${r.status}${r.sitName !== r.status ? `\n${r.sitName}` : ''}\n${r.assigneeNames.join(', ') || 'Sem responsável'}`,
        `Prazo: ${r.dueTxt}\n${r.prazo}\nInício: ${r.openedTxt}\nFim: ${r.resolvedTxt}`,
        r.slaLab ? `${r.slaLab}\nMeta ${r.slaTarget}${r.slaPct != null ? `\nUsado ${r.slaPct}%` : ''}` : '-',
        `${r.timeTxt}${r.checklist ? `\nChecklist ${r.checklist}` : ''}${r.subtasks ? `\nSubtarefas ${r.subtasks}` : ''}`,
      ]),
      { styles: { fontSize: 6.8, cellPadding: 1.4, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow: 'linebreak', valign: 'top' },
        columnStyles: { 0: { cellWidth: 12, fontStyle: 'bold' }, 1: { cellWidth: 51 }, 2: { cellWidth: 22 }, 3: { cellWidth: 20 }, 4: { cellWidth: 21 }, 5: { cellWidth: 23 }, 6: { cellWidth: 17 }, 7: { cellWidth: 16 } } });

    if (rep.timeLog.length) {
      sub(`Registro de tempo (${rep.timeLog.length})`);
      tbl(['Data', 'Pessoa', 'ID', 'Atividade', 'Duração', 'Nota'],
        rep.timeLog.slice(0, 400).map(e => [new Date(e.start).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), e.who, e.id, e.title, fmtMs(e.ms), e.note]),
        { columnStyles: { 0: { cellWidth: 26 }, 2: { cellWidth: 14 }, 4: { cellWidth: 16, halign: 'right' } } });
    }
  }

  // ---------- metodologia SLA · ITIL (sempre) ----------
  sub(rep.method.title, 60);
  doc.setFontSize(8.5).setTextColor(...INK).setFont('helvetica', 'normal');
  for (const ln of rep.method.lines) {
    const parts = doc.splitTextToSize(safe(ln), CW - 4);
    y = ensure(doc, y, parts.length * 4 + 2);
    doc.setFillColor(...BLUE).circle(M + 1, y - 1, 0.7, 'F');
    doc.text(parts, M + 4, y); y += parts.length * 4 + 1.5;
  }
  y += 2;
  tbl(['Prioridade', 'Prazo de resposta', 'Prazo de resolução'], rep.method.table, { tableWidth: CW * 0.65 });

  // ---------- cabeçalho e rodapé em todas as páginas ----------
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.addImage(logo, 'PNG', M, 7, 11, 11);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...INK).text('Developer-Attack-Vinicius', M + 14, 12);
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED).text(safe(`${rep.title} · ${rep.levelName} · ${rep.scope}`).slice(0, 110), M + 14, 16.3);
      doc.setFont('helvetica', 'bold').setFontSize(7.5).setTextColor(...BLUE).text('GESTÃO POR SLA · ITIL', W - M, 12, { align: 'right' });
      gradientLine(doc, M, 20, CW);
    }
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, Hh - 11, W - M, Hh - 11);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...MUTED);
    doc.text(safe(`Sistema de gestão de atividades por SLA (ITIL) · Gerado em ${new Date(rep.generatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${rep.by ? ' por ' + rep.by : ''}`), M, Hh - 6.5);
    doc.text(`Página ${i} de ${pages}`, W - M, Hh - 6.5, { align: 'right' });
  }
  return doc.output('blob');

  // ----- auxiliares que usam o estado do documento -----
  function note(t) { y = ensure(doc, y, 8); doc.setFontSize(8.5).setTextColor(...MUTED).setFont('helvetica', 'italic').text(safe(t), M, y); doc.setFont('helvetica', 'normal'); y += 7; }
}

export function ensure(doc, y, need) {
  const H = doc.internal.pageSize.getHeight();
  if (y + need > H - 16) { doc.addPage(); return 26; }
  return y;
}
export function section(doc, title, y) {
  doc.setFillColor(...BLUE).rect(M, y - 3.6, 1.2, 4.6, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...INK).text(safe(title), M + 3.5, y);
  return y + 5;
}
export function gradientLine(doc, x, y, w) {
  const n = 40;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    doc.setFillColor(...BLUE.map((c, j) => Math.round(c + (GREEN[j] - c) * t)));
    doc.rect(x + w * i / n, y, w / n + 0.05, 0.8, 'F');
  }
}
function badge(doc, txt, right, y) {
  doc.setFont('helvetica', 'bold').setFontSize(8);
  const w = doc.getTextWidth(safe(txt)) + 6;
  doc.setFillColor(232, 241, 255).roundedRect(right - w, y - 4, w, 6, 3, 3, 'F');
  doc.setTextColor(...BLUE).text(safe(txt), right - w + 3, y);
  doc.setFontSize(7).setTextColor(...GREEN).text('SLA · ITIL', right - 3, y + 6, { align: 'right' });
}
export function cards(doc, items, y, CW) {
  const gap = 2.5, w = (CW - gap * (items.length - 1)) / items.length, h = 15;
  items.forEach(([label, val, color], i) => {
    const x = M + i * (w + gap);
    doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.2).roundedRect(x, y, w, h, 2, 2, 'FD');
    doc.setFillColor(...color).rect(x, y + 2, 0.9, h - 4, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...color).text(safe(String(val)), x + 3.5, y + 7.5);
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...MUTED).text(safe(label), x + 3.5, y + 12);
  });
  return y + h;
}
export function bars(doc, items, x, y, w, total) {
  const lab = w * 0.42, bw = w - lab - 19;
  const max = Math.max(1, ...items.map(i => i[1]));
  doc.setFontSize(8);
  for (const [name, v, c] of items) {
    doc.setFont('helvetica', 'normal').setTextColor(...INK).text(safe(name), x, y + 3);
    doc.setFillColor(...SOFT).rect(x + lab, y, bw, 4, 'F');
    if (v) doc.setFillColor(...c).rect(x + lab, y, Math.max(0.8, bw * v / max), 4, 'F');
    doc.setFont('helvetica', 'bold').text(`${v}${total ? ` (${Math.round(v / total * 100)}%)` : ''}`, x + w, y + 3, { align: 'right' });
    y += 6;
  }
  return y;
}
