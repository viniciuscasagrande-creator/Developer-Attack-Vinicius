// Markdown simples das observações dos relatórios (títulos, listas, tabelas, negrito, código, links)
// transformado em blocos. Usado pelo PDF e pelo Excel (cliente) e pelo e-mail (servidor).

/** Texto de linha sem marcação: **negrito**, `código`, [texto](link) → texto. Links file:/// viram só o nome. */
export function inline(s) {
  return String(s ?? '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, (_, t, u) => t || u.split('/').pop())
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .trim();
}

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c));
const isSep = line => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/**
 * Blocos: {type:'h', level, text} · {type:'p', text} · {type:'li', text, depth, n?} · {type:'table', head, rows} · {type:'hr'} · {type:'gap'}.
 * Texto sem marcação vira parágrafos linha a linha (preserva o que a pessoa digitou).
 */
export function parseRichText(src) {
  const lines = String(src ?? '').replace(/\r/g, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], line = raw.trim();
    if (!line) { if (out.length && out.at(-1).type !== 'gap') out.push({ type: 'gap' }); continue; }
    if (line.startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line), rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i++; }
      i--;
      out.push({ type: 'table', head, rows: rows.map(r => head.map((_, k) => r[k] ?? '')) });
      continue;
    }
    let m;
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { out.push({ type: 'h', level: m[1].length, text: inline(m[2]) }); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { out.push({ type: 'hr' }); continue; }
    const depth = Math.floor((raw.match(/^\s*/)[0].replace(/\t/g, '  ').length) / 2);
    if ((m = line.match(/^[-*+•]\s+(.*)$/))) { out.push({ type: 'li', depth, text: inline(m[1]) }); continue; }
    if ((m = line.match(/^(\d+)[.)]\s+(.*)$/))) { out.push({ type: 'li', depth, n: m[1], text: inline(m[2]) }); continue; }
    out.push({ type: 'p', text: inline(line.replace(/^>\s?/, '')) });
  }
  while (out.length && out.at(-1).type === 'gap') out.pop();
  return out;
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** HTML para e-mail (estilos inline). */
export function richTextHtml(src) {
  return parseRichText(src).map(b => {
    if (b.type === 'gap') return '<div style="height:6px"></div>';
    if (b.type === 'hr') return '<hr style="border:0;border-top:1px solid #e4e6eb;margin:10px 0">';
    if (b.type === 'h') return `<div style="font-weight:700;font-size:${b.level <= 1 ? 16 : b.level === 2 ? 15 : 14}px;margin:10px 0 4px">${esc(b.text)}</div>`;
    if (b.type === 'li') return `<div style="margin:2px 0 2px ${10 + b.depth * 14}px">${b.n ? esc(b.n) + '.' : '•'} ${esc(b.text)}</div>`;
    if (b.type === 'table') {
      const td = 'border:1px solid #e4e6eb;padding:5px 7px;vertical-align:top;font-size:12px';
      return `<table style="border-collapse:collapse;width:100%;margin:6px 0"><tr>${b.head.map(h => `<th style="${td};background:#1d2433;color:#fff;text-align:left">${esc(h)}</th>`).join('')}</tr>${
        b.rows.map(r => `<tr>${r.map(c => `<td style="${td}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
    }
    return `<div style="margin:2px 0">${esc(b.text)}</div>`;
  }).join('\n');
}
