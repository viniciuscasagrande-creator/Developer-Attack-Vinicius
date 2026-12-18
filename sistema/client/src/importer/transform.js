// Transforma o documento lido (parse.js) em tarefas: por títulos, por tabela, por itens de lista ou por parágrafos.
// Cada tarefa recebe tipo ITIL e prioridade sugeridos (suggestItil, em @shared/domain.js), seção (vira tag),
// checklist (critérios de aceite e itens de lista), prazo encontrado no texto e as imagens (evidências).
import { suggestItil } from '@shared/domain.js';

export const STRATEGIES = { headings: 'Cada título vira uma tarefa', table: 'Cada linha da tabela vira uma tarefa', list: 'Cada item de lista vira uma tarefa', paragraphs: 'Cada parágrafo vira uma tarefa' };

const CODE = /^([A-Z]{1,6}-?\d{1,4}[a-z]?)\b/;
const LABEL = /^(Ocorr[êe]ncia|Ajuste|Aceite|Solicita[çc][ãa]o|Crit[ée]rios? de aceite|Problema|Solu[çc][ãa]o|Contexto|Objetivo|Resultado esperado|Observa[çc][ãa]o|Evid[êe]ncia|Descri[çc][ãa]o|Causa|Impacto|A[çc][ãa]o)\s*[.:]\s*/i;
const ACCEPT_LABEL = /^(Aceite|Crit[ée]rios? de aceite|Resultado esperado)$/i;
const CAPTION = /^(figura|fig\.?|imagem|foto|captura|print|anexo)\s*\d+/i;

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const cleanTitle = s => {
  const t = clean(s);
  const m = t.match(CODE);
  return m ? `${m[1]} · ${clean(t.slice(m[1].length).replace(/^[\s·:–—-]+/, ''))}`.replace(/ · $/, '') : t;
};
const sectionName = s => clean(s).replace(/^((\d+(\.\d+)*)|[IVXLC]+)[.)]?\s+/, '').slice(0, 40);
const sentences = s => clean(s).split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ"“])/).map(x => x.trim()).filter(x => x.length > 3);
const pad = n => String(n).padStart(2, '0');
function findDue(text) {
  const m = String(text).match(/(?:prazo|at[ée]|entrega|vencimento|deadline)[^.\n]{0,25}?\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/i);
  if (!m) return '';
  const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(new Date().getFullYear());
  const d = +m[1], mo = +m[2];
  return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}-${pad(d)}` : '';
}

/** doc → { strategy, title, tasks, strategies (possíveis) } */
export function toTasks(doc, force) {
  const possible = possibleStrategies(doc);
  const strategy = force && possible.includes(force) ? force : possible[0] || 'paragraphs';
  let tasks = strategy === 'table' ? byTable(doc) : strategy === 'headings' ? byHeadings(doc) : strategy === 'list' ? byList(doc) : byParagraphs(doc);
  tasks = tasks.filter(t => t.t);
  attachImages(doc, tasks, strategy);
  for (const t of tasks) finish(t, doc.name);
  return { strategy, strategies: possible, title: doc.title, tasks };
}

function possibleStrategies(doc) {
  const s = [];
  const hs = doc.blocks.filter(b => b.k === 'h');
  const byLvl = {}; for (const h of hs) byLvl[h.lvl] = (byLvl[h.lvl] || 0) + 1;
  const hasHeadings = Object.values(byLvl).some(c => c >= 2);
  const table = bestTable(doc);
  const onlyTables = doc.blocks.every(b => b.k === 'table');
  if (table && (onlyTables || !hasHeadings)) s.push('table');
  // Títulos que só agrupam itens de lista (ex.: "## Financeiro" + "- conferir notas"): os itens viram as tarefas.
  const lis = doc.blocks.filter(b => b.k === 'p' && b.li).length;
  const prose = doc.blocks.filter(b => b.k === 'p' && !b.li && !CAPTION.test(b.text)).length;
  if (hasHeadings && lis >= 2 && lis >= hs.length && prose * 2 < lis) s.push('list');
  if (hasHeadings) s.push('headings');
  if (table && !s.includes('table')) s.push('table');
  if (lis >= 2 && !s.includes('list')) s.push('list');
  if (doc.blocks.some(b => b.k === 'p')) s.push('paragraphs');
  return s;
}

const newTask = (title, section, extra = {}) => {
  const t = cleanTitle(title);
  const code = (t.match(CODE) || [])[1] || null;
  return { key: code || t.toLowerCase().slice(0, 120), code, t: t.slice(0, 300), section: section || '', lines: [], checklist: [], images: [], include: true, ...extra };
};
function addText(task, b) {
  const text = clean(b.text);
  if (!text) return;
  const m = text.match(LABEL);
  if (m) {
    const label = m[1][0].toUpperCase() + m[1].slice(1);
    const rest = text.slice(m[0].length);
    task.lines.push(`**${label}.** ${rest}`);
    if (ACCEPT_LABEL.test(m[1])) task.checklist.push(...sentences(rest));
  } else if (b.li) { task.lines.push('- ' + text); task.checklist.push(text); }
  else task.lines.push(text);
}

function byHeadings(doc) {
  const hs = doc.blocks.filter(b => b.k === 'h');
  const counts = {}; for (const h of hs) counts[h.lvl] = (counts[h.lvl] || 0) + 1;
  const levels = Object.keys(counts).map(Number).filter(l => counts[l] >= 2);
  const L = Math.max(...levels);
  const tasks = [];
  let section = '', cur = null, parent = null;
  for (const b of doc.blocks) {
    if (b.k === 'h') {
      if (b.lvl === L) { cur = newTask(b.text, section); tasks.push(cur); if (parent) parent.hasChild = true; }
      else if (b.lvl < L) {
        section = sectionName(b.text);
        // Título de nível acima sem subtítulos: vira candidata desmarcada (ex.: "Validação", "Anexo").
        parent = cur = newTask(b.text, '', { include: false, upper: true });
        tasks.push(cur);
      } else if (cur) cur.lines.push(`**${clean(b.text)}**`);
    } else if (b.k === 'p' && cur) addText(cur, b);
    else if (b.k === 'table' && cur) cur.lines.push(tableMd(b.rows));
    if (b.k === 'img') b.owner = cur;
  }
  return tasks.filter(t => !(t.upper && (t.hasChild || (!t.lines.length && !t.images.length))));
}

function byTable(doc) {
  const [head, ...rows] = bestTable(doc).rows;
  const H = head.map(h => clean(h).toLowerCase());
  const col = re => H.findIndex(h => re.test(h));
  let iT = col(TITLE_COL);
  const iD = col(/descri|detalhe|observa|coment|ocorr/);
  const iP = col(/prioridade/);
  const iDue = col(/prazo|vencimento|entrega|^data/);
  const iTipo = col(/^tipo|categoria|itil/);
  const iId = col(/^(id|c[óo]d|n[ºo°](\.|\s|$)|#|ref)/);
  const iS = col(/se[çc][ãa]o|grupo|tela|m[óo]dulo|etapa|[áa]rea|projeto/);
  const iA = col(/aceite|crit[ée]rio|resultado esperado/);
  if (iT < 0) iT = H.findIndex((_, i) => ![iD, iP, iDue, iTipo, iId, iS, iA].includes(i));
  return rows.map(r => {
    const code = iId >= 0 ? clean(r[iId]) : '';
    const title = clean(r[iT]);
    const t = newTask(code && !title.startsWith(code) ? `${code} ${title}` : title, iS >= 0 ? sectionName(r[iS]) : '');
    if (iD >= 0 && r[iD]) t.lines.push(clean(r[iD]));
    if (iA >= 0 && r[iA]) { t.lines.push(`**Aceite.** ${clean(r[iA])}`); t.checklist.push(...sentences(r[iA])); }
    H.forEach((h, i) => { if (![iT, iD, iP, iDue, iTipo, iId, iS, iA].includes(i) && clean(r[i])) t.lines.push(`**${clean(head[i])}:** ${clean(r[i])}`); });
    if (iP >= 0) t.prioText = 'prioridade: ' + clean(r[iP]);
    if (iDue >= 0) { const v = clean(r[iDue]); t.due = /^\d{4}-\d\d-\d\d$/.test(v) ? v : findDue('prazo ' + v); }
    if (iTipo >= 0) t.tipoText = clean(r[iTipo]);
    return t;
  });
}

/** A maior tabela do documento (no Excel, a planilha com mais linhas). */
const TITLE_COL = /t[íi]tulo|tarefa|atividade|^item|a[çc][ãa]o|demanda|assunto|^nome|pend[êe]ncia|ajuste/;
const tableScore = b => (b.rows[0].some(h => TITLE_COL.test(clean(h).toLowerCase())) ? 1e6 : 0) + b.rows.length;
const bestTable = doc => doc.blocks.filter(b => b.k === 'table' && b.rows.length >= 2).sort((a, b) => tableScore(b) - tableScore(a))[0];

function byList(doc) {
  const tasks = [];
  let section = '';
  for (const b of doc.blocks) {
    if (b.k === 'h' || (b.k === 'p' && !b.li && clean(b.text).length <= 80)) section = sectionName(b.text);
    else if (b.k === 'p' && b.li) tasks.push(newTask(b.text.length > 140 ? b.text.slice(0, 137) + '…' : b.text, section, { lines: b.text.length > 140 ? [clean(b.text)] : [] }));
  }
  return tasks;
}

function byParagraphs(doc) {
  const tasks = [];
  let section = '';
  for (const b of doc.blocks) {
    if (b.k === 'h') { section = sectionName(b.text); continue; }
    if (b.k !== 'p' || CAPTION.test(b.text)) continue;
    const text = clean(b.text);
    const first = sentences(text)[0] || text;
    const t = newTask(first.length > 140 ? first.slice(0, 137) + '…' : first, section);
    if (text !== first || first.length > 140) t.lines.push(text);
    tasks.push(t);
  }
  return tasks;
}

/** Imagens: pela legenda ("Figura 3 | RT-02 …" cita o código da tarefa) ou pela posição no documento. */
function attachImages(doc, tasks, strategy) {
  const codes = tasks.filter(t => t.code);
  const bl = doc.blocks;
  bl.forEach((b, i) => {
    if (b.k !== 'img') return;
    const near = [bl[i - 1], bl[i + 1]].filter(x => x?.k === 'p');
    const cap = near.find(x => CAPTION.test(x.text)) || near.find(x => clean(x.text).length <= 220);
    const caption = cap ? clean(cap.text) : '';
    const hit = codes.filter(t => new RegExp(`\\b${t.code.replace('-', '-?')}\\b`).test(caption));
    const owners = hit.length ? hit : strategy === 'headings' && b.owner && !b.owner.upper ? [b.owner] : [];
    for (const t of owners) t.images.push({ data: b.data, mime: b.mime, caption, name: imgName(caption, b.name) });
  });
  // Legendas não devem poluir a descrição da tarefa de anexo.
  for (const t of tasks) t.lines = t.lines.filter(l => !CAPTION.test(l));
}
const imgName = (caption, file) => {
  const ext = (file.match(/\.[a-z0-9]+$/i) || ['.png'])[0];
  const base = caption ? caption.replace(/[|/\\:*?"<>]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90) : file.replace(/\.[^.]+$/, '');
  return base + ext;
};

function finish(t, file) {
  const body = t.lines.join('\n\n');
  const sug = suggestItil(t.t, `${body} ${t.prioText || ''}`);
  const tipoTxt = (t.tipoText || '').toLowerCase();
  t.tipo = /incid/.test(tipoTxt) ? 'Incidente' : /problem/.test(tipoTxt) ? 'Problema' : /mudan/.test(tipoTxt) ? 'Requisição de mudança' : /servi/.test(tipoTxt) ? 'Requisição de serviço' : sug.tipo;
  t.priority = sug.priority;
  t.due = t.due || findDue(body);
  t.checklist = [...new Set(t.checklist.map(c => c.slice(0, 300)))].slice(0, 100);
  const ev = t.images.length ? `\n\n**Evidências (${t.images.length}, anexadas):**\n${t.images.map(i => '- ' + (i.caption || i.name)).join('\n')}` : '';
  t.d = `${body}${ev}\n\n_Importada de "${file}"${t.section ? ` · seção "${t.section}"` : ''}. Tipo ITIL e prioridade sugeridos pelo texto (gestão por SLA · ITIL)._`.trim();
  delete t.lines; delete t.prioText; delete t.tipoText; delete t.upper; delete t.hasChild;
}

function tableMd(rows) {
  const w = Math.max(...rows.map(r => r.length));
  const line = r => '| ' + Array.from({ length: w }, (_, i) => clean(r[i]).replace(/\|/g, '/')).join(' | ') + ' |';
  return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
}

/** Reduz a imagem para anexar (JPEG, até 1600 px). Fora do navegador devolve a original. */
export async function shrinkImage(img) {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return img;
  try {
    const bmp = await createImageBitmap(new Blob([img.data], { type: img.mime }));
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    if (!blob || blob.size >= img.data.length) return img;
    return { ...img, data: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg', name: img.name.replace(/\.[a-z0-9]+$/i, '.jpg') };
  } catch { return img; }
}
export function toBase64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
