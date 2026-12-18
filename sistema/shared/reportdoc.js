// Relatórios de projeto (avulsos): documentos que não dependem de tarefas nem de ordens de serviço,
// mas pertencem a um projeto (espaço). Este arquivo é a regra única do formato, usada pelo servidor
// (validação ao salvar/importar) e pelo React (editor, modelos, PDF, Excel, Word).
// Todo relatório segue a gestão por SLA (ITIL): tipo ITIL, prioridade impacto × urgência e prazos em horas úteis.
import { prioOf, PN, TIPOS, LV, LVU } from './domain.js';

export const FORMAT = 'dav-relatorio';
export const FORMAT_VERSION = 1;

export const REPORT_STATUS = [
  { k: 'draft', n: 'Rascunho', c: '#8a8f98' },
  { k: 'review', n: 'Em revisão', c: '#e0a020' },
  { k: 'approved', n: 'Aprovado', c: '#1240e0' },
  { k: 'published', n: 'Publicado', c: '#11804a' },
  { k: 'archived', n: 'Arquivado', c: '#5d6370' },
];
export const statusInfo = k => REPORT_STATUS.find(s => s.k === k) || REPORT_STATUS[0];

export const CONFIDENTIALITY = ['Público', 'Interno', 'Confidencial', 'Restrito'];

export const ITEM_STATUS = ['Aberto', 'Em andamento', 'Aguardando', 'Resolvido', 'Cancelado'];

/** Tipos de seção. Cada uma tem um editor no React e uma forma de sair no PDF, no Excel e no Word. */
export const SECTION_TYPES = [
  { k: 'text', n: 'Texto', d: 'Parágrafos, títulos, listas e tabelas em Markdown simples.', icon: 'doc' },
  { k: 'kpis', n: 'Indicadores', d: 'Cartões com números em destaque (ex.: disponibilidade, chamados, % concluído).', icon: 'chart' },
  { k: 'table', n: 'Tabela', d: 'Tabela livre; cole direto do Excel.', icon: 'table' },
  { k: 'chart', n: 'Gráfico de barras', d: 'Barras horizontais a partir de rótulo e valor.', icon: 'chart' },
  { k: 'items', n: 'Itens ITIL', d: 'Ocorrências, achados ou pendências com tipo ITIL, prioridade e meta de SLA.', icon: 'list' },
  { k: 'checklist', n: 'Checklist', d: 'Itens marcados / não marcados.', icon: 'check' },
  { k: 'image', n: 'Imagem', d: 'Evidência, print ou diagrama com legenda.', icon: 'image' },
  { k: 'signatures', n: 'Assinaturas / aprovação', d: 'Quem elaborou, revisou e aprovou.', icon: 'user' },
  { k: 'pagebreak', n: 'Quebra de página', d: 'Começa uma nova página no PDF e no Word.', icon: 'more' },
];
export const sectionType = k => SECTION_TYPES.find(s => s.k === k);

// Limites (o banco guarda tudo como JSON; imagens em base64).
export const LIMITS = { sections: 120, text: 60000, rows: 500, cols: 12, cell: 2000, items: 300, kpis: 12, bars: 40, images: 20, imageBytes: 1_500_000, total: 4_000_000 };

const str = (v, max = 500) => String(v ?? '').slice(0, max);
const int = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const num = v => { if (v === '' || v == null) return null; if (typeof v === 'number') return Number.isFinite(v) ? v : null; const n = Number(String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
// Só datas que existem no calendário (2026-02-31 é descartada).
const day = v => { const x = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(x)) return ''; const [y, m, d] = x.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? x : ''; };
const color = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : '');
let seq = 0;
export const newKey = () => 's' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

/** Seção vazia de cada tipo. */
export function blankSection(type) {
  const base = { key: newKey(), type, title: sectionType(type)?.n || '' };
  switch (type) {
    case 'text': return { ...base, title: '', text: '' };
    case 'kpis': return { ...base, title: 'Indicadores', kpis: [{ label: 'Indicador', value: '0', note: '', color: '#1d7bff' }] };
    case 'table': return { ...base, title: 'Tabela', head: ['Coluna 1', 'Coluna 2', 'Coluna 3'], rows: [['', '', '']] };
    case 'chart': return { ...base, title: 'Gráfico', unit: '', bars: [{ label: 'Item A', value: 10 }, { label: 'Item B', value: 6 }] };
    case 'items': return { ...base, title: 'Itens (ITIL)', items: [blankItem()] };
    case 'checklist': return { ...base, title: 'Checklist', checks: [{ t: '', ok: false }] };
    case 'image': return { ...base, title: '', caption: '', name: '', mime: '', data: '' };
    case 'signatures': return { ...base, title: 'Aprovação', signs: [{ name: '', role: 'Elaborado por', date: '' }, { name: '', role: 'Aprovado por', date: '' }] };
    case 'pagebreak': return { ...base, title: '' };
    default: return { ...base, type: 'text', text: '' };
  }
}
export const blankItem = () => ({ id: '', title: '', tipo: 'Incidente', imp: 2, urg: 2, status: 'Aberto', owner: '', due: '', desc: '' });

/** Normaliza (e limita) uma seção vinda do cliente ou de um arquivo importado. */
export function cleanSection(s) {
  s = s && typeof s === 'object' ? s : {};
  const type = sectionType(s?.type) ? s.type : 'text';
  const out = { key: str(s?.key, 40) || newKey(), type, title: str(s?.title, 200) };
  switch (type) {
    case 'text': out.text = str(s.text, LIMITS.text); break;
    case 'kpis': out.kpis = (Array.isArray(s.kpis) ? s.kpis : []).slice(0, LIMITS.kpis).map(k => ({ label: str(k?.label, 80), value: str(k?.value, 40), note: str(k?.note, 120), color: color(k?.color) || '#1d7bff' })); break;
    case 'table': {
      const head = (Array.isArray(s.head) ? s.head : []).slice(0, LIMITS.cols).map(c => str(c, 200));
      const w = Math.max(1, head.length);
      out.head = head.length ? head : ['Coluna 1'];
      out.rows = (Array.isArray(s.rows) ? s.rows : []).slice(0, LIMITS.rows).map(r => Array.from({ length: w }, (_, i) => str(Array.isArray(r) ? r[i] : '', LIMITS.cell)));
      break;
    }
    case 'chart':
      out.unit = str(s.unit, 20);
      out.bars = (Array.isArray(s.bars) ? s.bars : []).slice(0, LIMITS.bars).map(b => ({ label: str(b?.label, 80), value: num(b?.value) ?? 0 }));
      break;
    case 'items':
      out.items = (Array.isArray(s.items) ? s.items : []).slice(0, LIMITS.items).map(i => ({
        id: str(i?.id, 30), title: str(i?.title, 300), tipo: TIPOS.includes(i?.tipo) ? i.tipo : 'Incidente',
        imp: int(i?.imp, 1, 3, 2), urg: int(i?.urg, 1, 3, 2), status: ITEM_STATUS.includes(i?.status) ? i.status : 'Aberto',
        owner: str(i?.owner, 80), due: day(i?.due), desc: str(i?.desc, 4000),
      }));
      break;
    case 'checklist': out.checks = (Array.isArray(s.checks) ? s.checks : []).slice(0, LIMITS.items).map(c => ({ t: str(c?.t, 400), ok: !!c?.ok })); break;
    case 'image': {
      // Aceita base64 com quebras de linha ou com o prefixo "data:image/...;base64," (o tipo vem dele).
      const raw = typeof s.data === 'string' ? s.data : '';
      const pre = raw.match(/^data:(image\/[a-z+.-]+);base64,/i);
      const b64 = (pre ? raw.slice(pre[0].length) : raw).replace(/\s+/g, '');
      const data = /^[A-Za-z0-9+/=]*$/.test(b64) && b64.length * 0.75 <= LIMITS.imageBytes ? b64 : '';
      const mime = pre ? pre[1].toLowerCase() : s.mime;
      out.caption = str(s.caption, 300); out.name = str(s.name, 120);
      out.mime = data && /^image\/(png|jpeg|gif|webp)$/.test(mime) ? mime : data ? 'image/png' : '';
      out.data = data;
      break;
    }
    case 'signatures': out.signs = (Array.isArray(s.signs) ? s.signs : []).slice(0, 8).map(g => ({ name: str(g?.name, 80), role: str(g?.role, 80), date: day(g?.date) })); break;
    default: break;
  }
  return out;
}

/** Campos do cabeçalho do relatório (metadados). */
export function cleanMeta(m) {
  m = m && typeof m === 'object' ? m : {};
  return {
    subtitle: str(m.subtitle, 200),
    client: str(m.client, 120),            // destinatário / cliente / área
    author: str(m.author, 80),
    reviewer: str(m.reviewer, 80),
    from: day(m.from), to: day(m.to),       // período coberto
    tipo: TIPOS.includes(m.tipo) ? m.tipo : 'Requisição de serviço',
    imp: int(m.imp, 1, 3, 3), urg: int(m.urg, 1, 3, 3),
    confidentiality: CONFIDENTIALITY.includes(m.confidentiality) ? m.confidentiality : 'Interno',
    tags: (Array.isArray(m.tags) ? m.tags : String(m.tags || '').split(',')).map(t => str(t, 30).trim()).filter(Boolean).slice(0, 12),
    summary: str(m.summary, 4000),          // resumo executivo (vai na capa)
    accent: color(m.accent) || '#1d7bff',
  };
}

/** Documento completo { meta, sections }, com limite de tamanho. */
export function cleanDoc(d = {}) {
  const sections = (Array.isArray(d.sections) ? d.sections : []).slice(0, LIMITS.sections).map(cleanSection);
  let imgs = 0;
  for (const s of sections) if (s.type === 'image' && s.data && ++imgs > LIMITS.images) { s.data = ''; s.mime = ''; }
  const doc = { meta: cleanMeta(d.meta), sections };
  if (JSON.stringify(doc).length > LIMITS.total) throw Object.assign(new Error('Relatório grande demais (máx. 4 MB). Reduza ou remova imagens.'), { status: 400 });
  return doc;
}

/** Prioridade ITIL e metas de SLA (horas úteis) do relatório ou de um item. */
export function itil(x, cfg) {
  const p = prioOf(x.imp, x.urg);
  const pol = cfg?.sla?.[p] || {};
  return { p, name: PN[p], impName: LV[x.imp] || '-', urgName: LVU[x.urg] || '-', resp: pol.r ?? null, resol: pol.s ?? null };
}

/** Resumo dos itens ITIL de todas as seções (para a capa e o Excel). */
export function itemsSummary(doc, cfg) {
  const all = doc.sections.filter(s => s.type === 'items').flatMap(s => s.items.map(i => ({ ...i, section: s.title })));
  const by = (f, keys) => keys.map(k => [k, all.filter(i => f(i) === k).length]);
  return {
    all,
    total: all.length,
    open: all.filter(i => !['Resolvido', 'Cancelado'].includes(i.status)).length,
    byPrio: by(i => itil(i, cfg).p, ['P1', 'P2', 'P3', 'P4']).map(([p, n]) => [PN[p], n]),
    byTipo: by(i => i.tipo, TIPOS),
    byStatus: by(i => i.status, ITEM_STATUS),
  };
}

/** Modelos prontos. O corpo é um documento { meta, sections } sem chaves (geradas ao criar). */
export const TEMPLATES = [
  {
    k: 'blank', n: 'Em branco', d: 'Só o cabeçalho e uma seção de texto.',
    doc: { meta: {}, sections: [{ type: 'text', title: 'Conteúdo', text: '' }] },
  },
  {
    k: 'status', n: 'Status do projeto', d: 'Resumo executivo, indicadores, entregas, riscos, próximos passos e aprovação.',
    doc: {
      meta: { tipo: 'Requisição de serviço', imp: 3, urg: 3 },
      sections: [
        { type: 'kpis', title: 'Indicadores do período', kpis: [
          { label: '% concluído', value: '0%', color: '#19b46a' }, { label: 'Entregas no prazo', value: '0', color: '#1d7bff' },
          { label: 'Pendências', value: '0', color: '#e0a020' }, { label: 'Riscos abertos', value: '0', color: '#d4002a' }] },
        { type: 'text', title: 'Entregas realizadas', text: '- \n' },
        { type: 'items', title: 'Riscos e pendências (ITIL)', items: [] },
        { type: 'text', title: 'Próximos passos', text: '1. \n' },
        { type: 'signatures', title: 'Aprovação', signs: [{ role: 'Elaborado por' }, { role: 'Aprovado por' }] },
      ],
    },
  },
  {
    k: 'incident', n: 'Relatório de incidente (ITIL)', d: 'Linha do tempo, impacto, causa raiz, ações corretivas e lições aprendidas.',
    doc: {
      meta: { tipo: 'Incidente', imp: 1, urg: 1 },
      sections: [
        { type: 'text', title: 'Descrição do incidente', text: '' },
        { type: 'table', title: 'Linha do tempo', head: ['Data/hora', 'Evento', 'Responsável'], rows: [['', 'Incidente detectado', ''], ['', 'Contorno aplicado', ''], ['', 'Serviço restabelecido', '']] },
        { type: 'kpis', title: 'Impacto', kpis: [{ label: 'Tempo fora do ar', value: '0 min', color: '#d4002a' }, { label: 'Usuários afetados', value: '0', color: '#e0a020' }, { label: 'SLA de resolução', value: '-', color: '#1d7bff' }] },
        { type: 'text', title: 'Causa raiz', text: '' },
        { type: 'items', title: 'Ações corretivas e preventivas', items: [] },
        { type: 'text', title: 'Lições aprendidas', text: '- \n' },
        { type: 'signatures', title: 'Aprovação', signs: [{ role: 'Analista' }, { role: 'Gestor do serviço' }] },
      ],
    },
  },
  {
    k: 'technical', n: 'Relatório técnico / análise', d: 'Objetivo, escopo, análise, evidências, achados, recomendações e conclusão.',
    doc: {
      meta: { tipo: 'Problema', imp: 2, urg: 2 },
      sections: [
        { type: 'text', title: 'Objetivo e escopo', text: '' },
        { type: 'text', title: 'Análise', text: '' },
        { type: 'image', title: 'Evidência', caption: '' },
        { type: 'items', title: 'Achados', items: [] },
        { type: 'text', title: 'Recomendações', text: '1. \n' },
        { type: 'text', title: 'Conclusão', text: '' },
      ],
    },
  },
  {
    k: 'meeting', n: 'Ata de reunião', d: 'Participantes, pauta, decisões, encaminhamentos e checklist.',
    doc: {
      meta: { tipo: 'Requisição de serviço', imp: 3, urg: 3 },
      sections: [
        { type: 'table', title: 'Participantes', head: ['Nome', 'Papel', 'Presente'], rows: [['', '', 'Sim']] },
        { type: 'text', title: 'Pauta', text: '1. \n' },
        { type: 'text', title: 'Decisões', text: '- \n' },
        { type: 'items', title: 'Encaminhamentos', items: [] },
        { type: 'checklist', title: 'Pendências da reunião', checks: [{ t: '', ok: false }] },
      ],
    },
  },
  {
    k: 'monthly', n: 'Fechamento mensal / SLA', d: 'Indicadores de SLA, chamados por prioridade, gráfico, ocorrências e plano de ação.',
    doc: {
      meta: { tipo: 'Requisição de serviço', imp: 2, urg: 3 },
      sections: [
        { type: 'kpis', title: 'SLA do mês', kpis: [
          { label: 'SLA cumprido', value: '0%', color: '#19b46a' }, { label: 'Chamados', value: '0', color: '#1d7bff' },
          { label: 'Violações', value: '0', color: '#d4002a' }, { label: 'Disponibilidade', value: '0%', color: '#7a3cf0' }] },
        { type: 'chart', title: 'Chamados por prioridade', unit: '', bars: [{ label: 'P1 Crítica', value: 0 }, { label: 'P2 Alta', value: 0 }, { label: 'P3 Média', value: 0 }, { label: 'P4 Baixa', value: 0 }] },
        { type: 'items', title: 'Ocorrências relevantes', items: [] },
        { type: 'text', title: 'Plano de ação', text: '- \n' },
        { type: 'signatures', title: 'Aprovação', signs: [{ role: 'Responsável técnico' }, { role: 'Cliente' }] },
      ],
    },
  },
];

/** Documento novo a partir de um modelo (chaves novas, campos completos). */
export function fromTemplate(k, extraMeta = {}) {
  const t = TEMPLATES.find(x => x.k === k) || TEMPLATES[0];
  return {
    meta: cleanMeta({ ...t.doc.meta, ...extraMeta }),
    sections: t.doc.sections.map(s => cleanSection({ ...blankSection(s.type), ...s, key: newKey() })),
  };
}

/** Documento em Markdown (exportação legível, também serve para importar de volta). */
export function toMarkdown(r, cfg) {
  const m = r.doc.meta, x = itil(m, cfg), L = [];
  L.push(`# ${r.title}`);
  if (m.subtitle) L.push(`_${m.subtitle}_`);
  L.push('', `| Campo | Valor |`, `| --- | --- |`);
  const per = m.from || m.to ? `${m.from || '...'} a ${m.to || '...'}` : '-';
  for (const [k, v] of [['Código', r.code], ['Projeto', r.project || '-'], ['Cliente / destinatário', m.client || '-'], ['Autor', m.author || '-'], ['Período', per],
    ['Tipo ITIL', m.tipo], ['Prioridade', `${x.name} (impacto ${x.impName} × urgência ${x.urgName})`], ['Meta de SLA', `${x.resp ?? '-'} h úteis resposta / ${x.resol ?? '-'} h úteis resolução`],
    ['Classificação', m.confidentiality], ['Status', statusInfo(r.status).n], ['Versão', String(r.version || 1)]]) L.push(`| ${k} | ${String(v).replace(/\|/g, '/')} |`);
  if (m.summary) L.push('', '## Resumo executivo', '', m.summary);
  const cell = v => String(v ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
  for (const s of r.doc.sections) {
    if (s.type === 'pagebreak') { L.push('', '---'); continue; }
    L.push('');
    if (s.title) L.push(`## ${s.title}`, '');
    // Títulos de dentro do texto descem dois níveis: "##" fica reservado às seções (e a importação volta igual).
    if (s.type === 'text') L.push(s.text.replace(/^(#{1,4})\s/gm, (_, h) => '#'.repeat(h.length + 2) + ' '));
    if (s.type === 'kpis') for (const k of s.kpis) L.push(`- **${k.label}:** ${k.value}${k.note ? ` (${k.note})` : ''}`);
    if (s.type === 'table') { L.push(`| ${s.head.map(cell).join(' | ')} |`, `|${' --- |'.repeat(s.head.length)}`); for (const row of s.rows) L.push(`| ${row.map(cell).join(' | ')} |`); }
    if (s.type === 'chart') { L.push(`| Item | Valor${s.unit ? ` (${s.unit})` : ''} |`, '| --- | --- |'); for (const b of s.bars) L.push(`| ${cell(b.label)} | ${b.value} |`); }
    if (s.type === 'items') {
      L.push('| ID | Item | Tipo ITIL | Prioridade | Status | Responsável | Prazo | Descrição |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const i of s.items) L.push(`| ${cell(i.id)} | ${cell(i.title)} | ${i.tipo} | ${itil(i, cfg).name} | ${i.status} | ${cell(i.owner)} | ${i.due || '-'} | ${cell(i.desc)} |`);
    }
    if (s.type === 'checklist') for (const c of s.checks) L.push(`- [${c.ok ? 'x' : ' '}] ${c.t}`);
    if (s.type === 'image') L.push(`_Imagem: ${s.caption || s.name || 'sem legenda'}_`);
    if (s.type === 'signatures') for (const g of s.signs) L.push(`- ${g.role}: ${g.name || '________________'}${g.date ? ` · ${g.date}` : ''}`);
  }
  // Metodologia obrigatória em toda exportação (a importação pula esta seção).
  const hh = n => String(n ?? '').padStart(2, '0');
  L.push('', '## Metodologia: gestão por SLA (ITIL)', '',
    '- Toda atividade tem tipo ITIL (Incidente, Problema, Requisição de mudança, Requisição de serviço), prioridade pela matriz impacto × urgência e prazos de resposta e resolução em horas úteis.',
    '- Prioridade (impacto × urgência, 1 alto a 3 baixo): soma até 2 = P1; 3 = P2; 4 = P3; 5 ou mais = P4.',
    `- Horário comercial: ${hh(cfg?.h0 ?? 9)}:00 às ${hh(cfg?.h1 ?? 18)}:00, dias úteis. O relógio do SLA pausa em "Aguardando validação" e "Bloqueado".`,
    '', '| Prioridade | Resposta | Resolução |', '| --- | --- | --- |',
    ...['P1', 'P2', 'P3', 'P4'].map(p => `| ${p} | ${cfg?.sla?.[p]?.r ?? '-'} h úteis | ${cfg?.sla?.[p]?.s ?? '-'} h úteis |`));
  L.push('', '---', '_Gestão por SLA (ITIL) · Developer-Attack-Vinicius_');
  return L.join('\n');
}
