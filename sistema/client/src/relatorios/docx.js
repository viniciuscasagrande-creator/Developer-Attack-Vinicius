// Relatório de projeto em Word (.docx), editável: logo e marca no cabeçalho de todas as páginas, rodapé com
// página X de Y, capa com dados e classificação ITIL, seções e a metodologia SLA · ITIL no fim.
import {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, HeadingLevel, AlignmentType,
  PageNumber, Header, Footer, PageBreak, ShadingType, BorderStyle,
} from 'docx';
import { parseRichText } from '@shared/richtext.js';
import { itil } from '@shared/reportdoc.js';
import { PRIO_HEX, STATUS_HEX, fmtDay, stamp, sectionImage, logoBytes } from './common.js';

const C = { blue: '1D7BFF', green: '19B46A', ink: '1D1F24', muted: '6B7080', head: '182034', line: 'E4E6EB', soft: 'F6F7F9' };
const hx = h => String(h || '').replace('#', '').toUpperCase();
const FONT = 'Calibri';
const run = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: FONT, size: o.size || 21, bold: o.bold, italics: o.italics, color: o.color || C.ink });
const para = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], spacing: { after: o.after ?? 80, before: o.before ?? 0 }, alignment: o.align, indent: o.indent, heading: o.heading, keepNext: o.keepNext });
const border = { style: BorderStyle.SINGLE, size: 4, color: C.line };
const borders = { top: border, bottom: border, left: border, right: border };

function table(head, rows, { widths, firstBold = false, colors, titleCol = -1 } = {}) {
  const cols = (head || rows[0] || []).length || 1;
  const cell = (txt, o = {}) => new TableCell({
    children: String(txt ?? '').split('\n').map((ln, i) => para(run(ln, { size: 18, bold: !!(o.bold || (i === 0 && o.firstLineBold)), color: o.color }), { after: 20 })),
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    borders, margins: { top: 50, bottom: 50, left: 80, right: 80 },
    width: widths ? { size: widths[o.i] || Math.round(100 / cols), type: WidthType.PERCENTAGE } : undefined,
  });
  const out = [];
  if (head) out.push(new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { bold: true, color: 'FFFFFF', fill: C.head, i })) }));
  rows.forEach((r, ri) => out.push(new TableRow({
    children: Array.from({ length: cols }, (_, i) => cell(r[i], { i, bold: firstBold && i === 0, fill: ri % 2 ? C.soft : undefined, color: colors?.(ri, i), firstLineBold: i === titleCol })),
  })));
  return new Table({ rows: out, width: { size: 100, type: WidthType.PERCENTAGE } });
}

function heading(text, level = 1) {
  return new Paragraph({
    heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
    keepNext: true, spacing: { before: level === 1 ? 280 : 180, after: 100 },
    border: level === 1 ? { left: { style: BorderStyle.SINGLE, size: 18, color: C.blue, space: 6 } } : undefined,
    children: [run(text, { size: level === 1 ? 28 : level === 2 ? 24 : 22, bold: true })],
  });
}

function rich(src) {
  const out = [];
  for (const b of parseRichText(src)) {
    if (b.type === 'gap') continue;
    if (b.type === 'hr') { out.push(new Paragraph({ border: { bottom: border }, spacing: { after: 100 }, children: [] })); continue; }
    if (b.type === 'h') { out.push(heading(b.text, Math.min(3, b.level + 1))); continue; }
    if (b.type === 'table') { out.push(table(b.head, b.rows), para(run(''), { after: 60 })); continue; }
    if (b.type === 'li') { out.push(para([run(`${b.n ? b.n + '.' : '•'}  `, { color: C.blue, bold: true }), run(b.text)], { indent: { left: 360 + b.depth * 360, hanging: 240 }, after: 40 })); continue; }
    out.push(para(run(b.text), { after: 100 }));
  }
  return out;
}

export async function projectDocx(R) {
  const m = R.doc.meta;
  const logo = await logoBytes();
  const pc = hx(PRIO_HEX[R.itil.p]);
  const body = [];

  // ---------- capa ----------
  body.push(
    para([run(R.code === 'MOD' ? 'MODELO' : R.code, { bold: true, color: C.blue, size: 20 }), run(`   ·   ${R.statusName}   ·   v${R.version || 1}   ·   ${m.confidentiality}`, { color: C.muted, size: 20 })], { after: 160 }),
    para(run(R.title, { size: 44, bold: true }), { after: 80, heading: HeadingLevel.TITLE }),
  );
  if (m.subtitle) body.push(para(run(m.subtitle, { size: 26, color: C.muted }), { after: 120 }));
  if (m.tags.length) body.push(para(run(m.tags.map(t => '#' + t).join('   '), { color: C.blue, size: 18, bold: true }), { after: 200 }));
  body.push(table(null, R.metaRows, { widths: [32, 68], firstBold: true }), para(run(''), { after: 120 }));
  body.push(heading('Classificação ITIL e metas de SLA', 2));
  body.push(table(null, R.itilRows, { widths: [40, 60], firstBold: true, colors: (r, i) => (i === 1 && R.itilRows[r][0] === 'Prioridade' ? pc : undefined) }));
  if (m.summary) { body.push(heading('Resumo executivo', 1), ...rich(m.summary)); }
  if (R.items.total) {
    body.push(heading(`Itens ITIL do relatório (${R.items.total}, ${R.items.open} em aberto)`, 2));
    body.push(table(['Prioridade', 'Itens', 'Status', 'Itens'], Array.from({ length: Math.max(4, R.items.byStatus.length) }, (_, i) => [
      R.items.byPrio[i]?.[0] || '', R.items.byPrio[i] ? String(R.items.byPrio[i][1]) : '', R.items.byStatus[i]?.[0] || '', R.items.byStatus[i] ? String(R.items.byStatus[i][1]) : '',
    ]), { widths: [30, 20, 30, 20] }));
  }

  // ---------- seções ----------
  let n = 0;
  for (const s of R.doc.sections) {
    if (s.type === 'pagebreak') { body.push(new Paragraph({ children: [new PageBreak()] })); continue; }
    if (s.title) body.push(heading(`${++n}. ${s.title}`, 1));
    if (s.type === 'text') body.push(...rich(s.text));
    else if (s.type === 'kpis' && s.kpis.length) {
      body.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: chunk(s.kpis, 4).map(row => new TableRow({
          children: row.map(k => new TableCell({
            borders: { ...borders, left: { style: BorderStyle.SINGLE, size: 24, color: hx(k.color) } }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.soft },
            margins: { top: 80, bottom: 80, left: 140, right: 80 }, width: { size: 25, type: WidthType.PERCENTAGE },
            children: [para(run(k.value || '-', { size: 32, bold: true, color: hx(k.color) }), { after: 20 }), para(run(k.label, { size: 17, color: C.muted }), { after: 0 }), ...(k.note ? [para(run(k.note, { size: 15, italics: true, color: C.muted }), { after: 0 })] : [])],
          })),
        })),
      }), para(run(''), { after: 80 }));
    } else if (s.type === 'table') body.push(table(s.head, s.rows.length ? s.rows : [s.head.map(() => '')], { firstBold: true }), para(run(''), { after: 80 }));
    else if (s.type === 'chart' && s.bars.length) {
      const max = Math.max(1, ...s.bars.map(b => b.value));
      body.push(table(['Item', `Valor${s.unit ? ` (${s.unit})` : ''}`, ''], s.bars.map(b => [b.label, String(b.value), '█'.repeat(Math.max(0, Math.round((b.value / max) * 30)))]),
        { widths: [35, 15, 50], firstBold: true, colors: (r, i) => (i === 2 ? C.blue : undefined) }), para(run(''), { after: 80 }));
    } else if (s.type === 'items') {
      if (!s.items.length) body.push(para(run('Nenhum item registrado.', { italics: true, color: C.muted })));
      else {
        const rows = s.items.map((i, k) => { const x = itil(i, R.cfg); return [i.id || String(k + 1), i.title + (i.desc ? '\n' + i.desc : ''), i.tipo, x.name, x.resol != null ? `${x.resp}h / ${x.resol}h` : '-', i.status, i.owner || '-', fmtDay(i.due) || '-']; });
        body.push(table(['ID', 'Item', 'Tipo ITIL', 'Prioridade', 'Meta SLA', 'Status', 'Responsável', 'Prazo'], rows, {
          widths: [7, 29, 13, 11, 10, 10, 11, 9], firstBold: true, titleCol: 1,
          colors: (r, i) => (i === 3 ? hx(PRIO_HEX[itil(s.items[r], R.cfg).p]) : i === 5 ? hx(STATUS_HEX[s.items[r].status]) : undefined),
        }), para(run(''), { after: 80 }));
      }
    } else if (s.type === 'checklist') {
      body.push(para(run(`${s.checks.filter(c => c.ok).length} de ${s.checks.length} concluídos`, { size: 18, color: C.muted })));
      for (const c of s.checks) body.push(para([run(c.ok ? '☑  ' : '☐  ', { color: c.ok ? C.green : C.muted, bold: true }), run(c.t || '-', { color: c.ok ? C.muted : C.ink })], { indent: { left: 200 }, after: 40 }));
    } else if (s.type === 'image') {
      const im = await sectionImage(s).catch(() => null);
      if (im) {
        let w = 600, h = Math.round((im.h / im.w) * w);
        if (h > 700) { h = 700; w = Math.round((im.w / im.h) * h); }
        body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new ImageRun({ type: im.ext === 'png' ? 'png' : 'jpg', data: im.bytes, transformation: { width: w, height: h } })] }));
        if (s.caption) body.push(para(run(s.caption, { italics: true, size: 18, color: C.muted }), { align: AlignmentType.CENTER, after: 160 }));
      }
    } else if (s.type === 'signatures' && s.signs.length) {
      body.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: chunk(s.signs, 3).map(row => new TableRow({
          children: row.map(g => new TableCell({
            borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
            margins: { top: 600, bottom: 120, left: 120, right: 240 }, width: { size: 33, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 6, color: C.ink, space: 4 } }, children: [run(g.name || ' ', { bold: true, size: 19 })] }),
              para(run(`${g.role || ''}${g.date ? ' · ' + fmtDay(g.date) : ''}`, { size: 17, color: C.muted }))],
          })),
        })),
      }));
    }
  }

  // ---------- metodologia SLA · ITIL (sempre) ----------
  body.push(heading(R.method.title, 1));
  for (const ln of R.method.lines) body.push(para([run('•  ', { color: C.blue, bold: true }), run(ln, { size: 19 })], { indent: { left: 300, hanging: 220 }, after: 40 }));
  body.push(para(run(''), { after: 60 }), table(['Prioridade', 'Prazo de resposta', 'Prazo de resolução'], R.method.table, { widths: [34, 33, 33], firstBold: true }));

  const header = new Header({
    children: [
      new Paragraph({
        spacing: { after: 60 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: C.green, space: 4 } },
        children: [
          new ImageRun({ type: 'png', data: logo, transformation: { width: 34, height: 34 } }),
          run('   Developer-Attack-', { bold: true, size: 24 }), run('Vinicius', { bold: true, size: 24, color: C.green }),
          run(`     ${R.code === 'MOD' ? 'Modelo' : R.code} · ${R.project || 'Geral'} · Gestão por SLA (ITIL)`, { size: 16, color: C.muted }),
        ],
      }),
    ],
  });
  const footer = new Footer({
    children: [new Paragraph({
      border: { top: border },
      children: [
        run(`Relatório de projeto · ${m.confidentiality} · v${R.version || 1} · gerado em ${stamp(R.generatedAt)}${R.by ? ' por ' + R.by : ''}    ·    Página `, { size: 15, color: C.muted }),
        new TextRun({ children: [PageNumber.CURRENT], size: 15, color: C.muted, font: FONT }),
        run(' de ', { size: 15, color: C.muted }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: C.muted, font: FONT }),
      ],
    })],
  });

  const d = new Document({
    creator: m.author || R.by || 'Developer-Attack-Vinicius',
    title: R.title, subject: 'Relatório de projeto - gestão por SLA (ITIL)', keywords: m.tags.join(', '),
    description: `${R.code} · ${R.project || 'Geral'}`,
    styles: { default: { document: { run: { font: FONT, size: 21, color: C.ink } } } },
    sections: [{ properties: { page: { margin: { top: 1300, bottom: 1100, left: 1000, right: 1000 } } }, headers: { default: header }, footers: { default: footer }, children: body }],
  });
  return Packer.toBlob(d);
}

const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
