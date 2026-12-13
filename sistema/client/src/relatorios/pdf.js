// Relatório de projeto em PDF, no padrão Developer-Attack-Vinicius: logo na capa e no cabeçalho de todas as páginas,
// faixa azul → verde, bloco ITIL (tipo, prioridade, metas de SLA em horas úteis) e a metodologia SLA · ITIL no fim.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { parseRichText } from '@shared/richtext.js';
import { itil } from '@shared/reportdoc.js';
import { BLUE, GREEN, INK, MUTED, LINE, SOFT, M, hex, safe, ensure, section, gradientLine, cards, bars } from '../report/pdf.js';
import { PRIO_HEX, STATUS_HEX, fmtDay, stamp, sectionImage, logoDataUrl } from './common.js';

export async function projectPdf(R) {
  const logo = await logoDataUrl();
  const m = R.doc.meta;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth(), Hh = doc.internal.pageSize.getHeight(), CW = W - 2 * M;
  const accent = hex(m.accent || '#1d7bff');
  doc.setProperties({ title: safe(R.title), subject: 'Relatório de projeto - gestão por SLA (ITIL)', author: safe(m.author || R.by), creator: 'Developer-Attack-Vinicius', keywords: safe(m.tags.join(', ')) });

  // ---------- capa ----------
  doc.addImage(logo, 'PNG', M, 10, 24, 24);
  doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(17).text('Developer-Attack-', M + 29, 18);
  doc.setTextColor(...GREEN).text('Vinicius', M + 29 + doc.getTextWidth('Developer-Attack-'), 18);
  doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(9.5).text('Relatório de projeto  ·  Gestão por SLA (ITIL)', M + 29, 23.5);
  pill(doc, R.code === 'MOD' ? 'MODELO' : R.code, W - M, 15, accent);
  doc.setFontSize(7.5).setTextColor(...MUTED).text(safe(`${R.statusName} · v${R.version || 1}`), W - M, 21, { align: 'right' });
  doc.setFontSize(7).setTextColor(...hex('#d4002a')).setFont('helvetica', 'bold').text(safe(m.confidentiality.toUpperCase()), W - M, 25.5, { align: 'right' });
  gradientLine(doc, M, 38, CW);

  let y = 50;
  doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(20);
  const tl = doc.splitTextToSize(safe(R.title), CW);
  doc.text(tl, M, y); y += tl.length * 8;
  if (m.subtitle) { doc.setFont('helvetica', 'normal').setFontSize(11.5).setTextColor(...MUTED); const st = doc.splitTextToSize(safe(m.subtitle), CW); doc.text(st, M, y); y += st.length * 5.2; }
  if (m.tags.length) { y += 1; let x = M; doc.setFontSize(7.5).setFont('helvetica', 'bold'); for (const t of m.tags) { const w = doc.getTextWidth(safe(t)) + 5; if (x + w > M + CW) break; doc.setFillColor(232, 241, 255).roundedRect(x, y - 3.4, w, 5, 2.5, 2.5, 'F'); doc.setTextColor(...BLUE).text(safe(t), x + 2.5, y); x += w + 2; } y += 5; }
  y += 4;

  // dados do relatório (esquerda) + bloco ITIL (direita)
  const leftW = CW * 0.58, rightX = M + leftW + 6, rightW = CW - leftW - 6, top = y;
  doc.setFontSize(8.6);
  for (const [k, v] of R.metaRows) {
    doc.setTextColor(...MUTED).setFont('helvetica', 'normal').text(safe(k), M, y);
    const lines = doc.splitTextToSize(safe(v), leftW - 38);
    doc.setTextColor(...INK).setFont('helvetica', 'bold').text(lines, M + 38, y);
    y += Math.max(1, lines.length) * 4 + 1.6;
  }
  const pc = hex(PRIO_HEX[R.itil.p]);
  let yy = top - 4;
  const boxH = 8 + R.itilRows.length * 5.6 + 4;
  doc.setFillColor(...SOFT).setDrawColor(...LINE).setLineWidth(0.2).roundedRect(rightX, yy, rightW, boxH, 2, 2, 'FD');
  doc.setFillColor(...pc).rect(rightX, yy + 2, 1.1, boxH - 4, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...BLUE).text('CLASSIFICAÇÃO ITIL · SLA', rightX + 4, yy + 5.5);
  yy += 11;
  for (const [k, v] of R.itilRows) {
    doc.setFont('helvetica', 'normal').setFontSize(8.2).setTextColor(...MUTED).text(safe(k), rightX + 4, yy);
    doc.setFont('helvetica', 'bold').setTextColor(...(k === 'Prioridade' ? pc : INK)).text(safe(v), rightX + rightW - 3, yy, { align: 'right' });
    yy += 5.6;
  }
  y = Math.max(y, top - 4 + boxH) + 6;

  if (m.summary) {
    y = section(doc, 'Resumo executivo', y);
    y = richText(doc, m.summary, y, CW);
    y += 3;
  }
  // panorama dos itens ITIL, quando houver
  if (R.items.total) {
    y = ensure(doc, y, 40);
    y = section(doc, `Itens ITIL do relatório (${R.items.total}, ${R.items.open} em aberto)`, y);
    const half = (CW - 8) / 2;
    const y1 = bars(doc, R.items.byPrio.map(([n, v], i) => [n, v, hex(Object.values(PRIO_HEX)[i])]), M, y, half, R.items.total);
    const y2 = bars(doc, R.items.byStatus.filter(([, v]) => v).map(([n, v]) => [n, v, hex(STATUS_HEX[n] || '#8a8f98')]), M + half + 8, y, half, R.items.total);
    y = Math.max(y1, y2) + 4;
  }

  const tbl = (head, body, opt = {}) => {
    autoTable(doc, {
      startY: y, head: head ? [head.map(safe)] : undefined, body: body.map(r => r.map(c => (typeof c === 'object' && c ? { ...c, content: safe(c.content) } : safe(c)))),
      margin: { left: M, right: M, top: 24, bottom: 16 },
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: [24, 32, 52], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: SOFT },
      ...opt,
    });
    y = doc.lastAutoTable.finalY + 6;
  };

  // ---------- seções ----------
  let n = 0;
  for (const s of R.doc.sections) {
    if (s.type === 'pagebreak') { doc.addPage(); y = 26; continue; }
    if (s.title) { n++; y = ensure(doc, y, s.type === 'image' ? 60 : 22); y = section(doc, `${n}. ${s.title}`, y); }
    else y = ensure(doc, y, 12);
    if (s.type === 'text') y = richText(doc, s.text, y, CW, tbl, v => { y = v; }) + 3;
    else if (s.type === 'kpis' && s.kpis.length) {
      for (let i = 0; i < s.kpis.length; i += 4) {
        const row = s.kpis.slice(i, i + 4);
        y = ensure(doc, y, 20);
        y = cards(doc, row.map(k => [k.label + (k.note ? ` · ${k.note}` : ''), k.value || '-', hex(k.color || '#1d7bff')]), y, CW) + 3;
      }
      y += 3;
    } else if (s.type === 'table') {
      tbl(s.head, s.rows.length ? s.rows : [s.head.map(() => '')], { columnStyles: { 0: { fontStyle: 'bold' } } });
    } else if (s.type === 'chart' && s.bars.length) {
      const total = s.bars.reduce((a, b) => a + (b.value > 0 ? b.value : 0), 0);
      y = ensure(doc, y, s.bars.length * 6 + 6);
      y = bars(doc, s.bars.map((b, i) => [b.label, Number(b.value.toFixed(2)), hex(['#1d7bff', '#19b46a', '#7a3cf0', '#e0a020', '#d4002a', '#0aa5a5'][i % 6])]), M, y, CW, s.unit ? 0 : total);
      if (s.unit) { doc.setFontSize(7.5).setTextColor(...MUTED).setFont('helvetica', 'italic').text(safe(`Valores em ${s.unit}`), M, y + 1); y += 4; doc.setFont('helvetica', 'normal'); }
      y += 4;
    } else if (s.type === 'items') {
      if (!s.items.length) y = note(doc, 'Nenhum item registrado.', y);
      else tbl(['ID', 'Item', 'Tipo ITIL', 'Prioridade', 'Meta SLA', 'Status', 'Responsável', 'Prazo'], s.items.map((i, k) => {
        const x = itil(i, R.cfg);
        return [i.id || String(k + 1), { content: i.title + (i.desc ? '\n' + i.desc : '') }, i.tipo, { content: x.name, styles: { textColor: hex(PRIO_HEX[x.p]), fontStyle: 'bold' } },
          x.resol != null ? `${x.resp}h / ${x.resol}h` : '-', { content: i.status, styles: { textColor: hex(STATUS_HEX[i.status] || '#1d1f24'), fontStyle: 'bold' } }, i.owner || '-', fmtDay(i.due) || '-'];
      }), { columnStyles: { 0: { cellWidth: 12, fontStyle: 'bold' }, 1: { cellWidth: 52 }, 2: { cellWidth: 22 }, 3: { cellWidth: 18 }, 4: { cellWidth: 16 }, 5: { cellWidth: 19 }, 7: { cellWidth: 17 } } });
    } else if (s.type === 'checklist') {
      const done = s.checks.filter(c => c.ok).length;
      doc.setFontSize(8).setTextColor(...MUTED).text(`${done} de ${s.checks.length} concluídos`, M, y); y += 5;
      for (const c of s.checks) {
        const parts = doc.splitTextToSize(safe(c.t || '-'), CW - 8);
        y = ensure(doc, y, parts.length * 4.2 + 2);
        doc.setDrawColor(...(c.ok ? GREEN : MUTED)).setLineWidth(0.35).rect(M, y - 3.1, 3.4, 3.4);
        if (c.ok) { doc.setDrawColor(...GREEN).setLineWidth(0.6).line(M + 0.7, y - 1.4, M + 1.5, y - 0.5).line(M + 1.5, y - 0.5, M + 2.9, y - 2.5); }
        doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...(c.ok ? MUTED : INK)).text(parts, M + 6, y);
        y += parts.length * 4.2 + 1.4;
      }
      y += 3;
    } else if (s.type === 'image') {
      const im = await sectionImage(s).catch(() => null);
      if (!im) { y = note(doc, 'Imagem não incluída.', y); continue; }
      let w = CW, h = (im.h / im.w) * w;
      const maxH = 150;
      if (h > maxH) { h = maxH; w = (im.w / im.h) * h; }
      y = ensure(doc, y, h + 10);
      doc.setDrawColor(...LINE).setLineWidth(0.2).rect(M + (CW - w) / 2 - 0.5, y - 0.5, w + 1, h + 1);
      doc.addImage(im.dataUrl, im.fmt, M + (CW - w) / 2, y, w, h, undefined, 'FAST');
      y += h + 4;
      if (s.caption) { doc.setFont('helvetica', 'italic').setFontSize(8).setTextColor(...MUTED); const cp = doc.splitTextToSize(safe(s.caption), CW); doc.text(cp, W / 2, y, { align: 'center' }); y += cp.length * 3.6 + 2; doc.setFont('helvetica', 'normal'); }
      y += 3;
    } else if (s.type === 'signatures' && s.signs.length) {
      const cols = Math.min(3, s.signs.length), gap = 10, w = (CW - gap * (cols - 1)) / cols;
      for (let i = 0; i < s.signs.length; i += cols) {
        y = ensure(doc, y, 28);
        y += 14;
        s.signs.slice(i, i + cols).forEach((g, j) => {
          const x = M + j * (w + gap);
          doc.setDrawColor(...INK).setLineWidth(0.3).line(x, y, x + w, y);
          doc.setFont('helvetica', 'bold').setFontSize(8.8).setTextColor(...INK).text(safe(g.name || ' '), x, y + 4.5);
          doc.setFont('helvetica', 'normal').setFontSize(7.8).setTextColor(...MUTED).text(safe(`${g.role || ''}${g.date ? ' · ' + fmtDay(g.date) : ''}`), x, y + 8.5);
        });
        y += 14;
      }
    }
  }

  // ---------- metodologia SLA · ITIL (sempre) ----------
  y = ensure(doc, y, 60);
  y = section(doc, R.method.title, y);
  doc.setFontSize(8.5).setTextColor(...INK).setFont('helvetica', 'normal');
  for (const ln of R.method.lines) {
    const parts = doc.splitTextToSize(safe(ln), CW - 4);
    y = ensure(doc, y, parts.length * 4 + 2);
    doc.setFillColor(...BLUE).circle(M + 1, y - 1, 0.7, 'F');
    doc.text(parts, M + 4, y); y += parts.length * 4 + 1.5;
  }
  y += 2;
  tbl(['Prioridade', 'Prazo de resposta', 'Prazo de resolução'], R.method.table, { tableWidth: CW * 0.65 });

  // ---------- cabeçalho, rodapé e marca d'água ----------
  const pages = doc.getNumberOfPages();
  const mark = { draft: 'RASCUNHO', review: 'EM REVISÃO', archived: 'ARQUIVADO' }[R.status];
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (mark) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.07 }));
      doc.setFont('helvetica', 'bold').setFontSize(70).setTextColor(...INK).text(safe(mark), W / 2, Hh / 2 + 20, { align: 'center', angle: 35 });
      doc.restoreGraphicsState();
    }
    if (i > 1) {
      doc.addImage(logo, 'PNG', M, 7, 11, 11);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...INK).text('Developer-Attack-Vinicius', M + 14, 12);
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED).text(safe(`${R.code === 'MOD' ? 'Modelo' : R.code} · ${R.title}${R.project ? ' · ' + R.project : ''}`).slice(0, 105), M + 14, 16.3);
      doc.setFont('helvetica', 'bold').setFontSize(7.5).setTextColor(...BLUE).text('GESTÃO POR SLA · ITIL', W - M, 12, { align: 'right' });
      doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...MUTED).text(safe(m.confidentiality), W - M, 16.3, { align: 'right' });
      gradientLine(doc, M, 20, CW);
    }
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, Hh - 11, W - M, Hh - 11);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...MUTED);
    doc.text(safe(`Relatório de projeto · gestão por SLA (ITIL) · v${R.version || 1} · Gerado em ${stamp(R.generatedAt)}${R.by ? ' por ' + R.by : ''}`), M, Hh - 6.5);
    doc.text(`Página ${i} de ${pages}`, W - M, Hh - 6.5, { align: 'right' });
  }
  return doc.output('blob');
}

/** Markdown simples (títulos, listas, tabelas) no PDF. Devolve o novo y. */
function richText(doc, src, y, CW, tbl, setY) {
  for (const bk of parseRichText(src)) {
    if (bk.type === 'gap') { y += 2; continue; }
    if (bk.type === 'hr') { y = ensure(doc, y, 4); doc.setDrawColor(...LINE).setLineWidth(0.3).line(M, y - 1, M + CW, y - 1); y += 3; continue; }
    if (bk.type === 'table') {
      y = ensure(doc, y, 16);
      if (tbl) { setY(y); tbl(bk.head, bk.rows, { styles: { font: 'helvetica', fontSize: 7.6, cellPadding: 1.4, textColor: INK, lineColor: LINE, lineWidth: 0.1, overflow: 'linebreak' } }); y = doc.lastAutoTable.finalY + 6; }
      else autoTable(doc, { startY: y, head: [bk.head.map(safe)], body: bk.rows.map(r => r.map(safe)), margin: { left: M, right: M, top: 24, bottom: 16 }, styles: { fontSize: 7.6 }, headStyles: { fillColor: [24, 32, 52] } }), y = doc.lastAutoTable.finalY + 6;
      continue;
    }
    const h = bk.type === 'h', li = bk.type === 'li';
    const size = h ? (bk.level <= 1 ? 12 : bk.level === 2 ? 10.8 : 10) : 9.3;
    const x = M + (li ? 4 + bk.depth * 4 : 0), lh = size * 0.47;
    doc.setFontSize(size).setTextColor(...INK).setFont('helvetica', h ? 'bold' : 'normal');
    const parts = doc.splitTextToSize(safe(bk.text), M + CW - x);
    if (h) y += 1.5;
    y = ensure(doc, y, parts.length * lh + 2);
    if (li) doc.text(bk.n ? bk.n + '.' : '-', x - 3.5, y);
    doc.text(parts, x, y);
    y += parts.length * lh + (h ? 1.5 : 1);
  }
  doc.setFont('helvetica', 'normal');
  return y;
}
function note(doc, t, y) { y = ensure(doc, y, 8); doc.setFontSize(8.5).setTextColor(...MUTED).setFont('helvetica', 'italic').text(safe(t), M, y); doc.setFont('helvetica', 'normal'); return y + 7; }
function pill(doc, txt, right, y, color) {
  doc.setFont('helvetica', 'bold').setFontSize(9);
  const w = doc.getTextWidth(safe(txt)) + 7;
  doc.setFillColor(...color).roundedRect(right - w, y - 4.3, w, 6.4, 3.2, 3.2, 'F');
  doc.setTextColor(255, 255, 255).text(safe(txt), right - w + 3.5, y);
}
