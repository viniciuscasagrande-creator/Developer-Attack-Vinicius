// Partes comuns das exportações dos relatórios de projeto (PDF, Excel, Word): nomes de arquivo,
// imagens prontas para cada formato, textos de cabeçalho e o bloco de metodologia SLA · ITIL.
import { itil, statusInfo, itemsSummary } from '@shared/reportdoc.js';
import { methodology } from '../report/data.js';

export const PRIO_HEX = { P1: '#d4002a', P2: '#e0a020', P3: '#1240e0', P4: '#8a8f98' };
export const STATUS_HEX = { Aberto: '#1240e0', 'Em andamento': '#7a3cf0', Aguardando: '#e0a020', Resolvido: '#11804a', Cancelado: '#8a8f98' };

const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'relatorio';
export const fileName = (R, ext) => `${R.code && R.code !== 'MOD' ? R.code + '-' : ''}${slug(R.title)}-v${R.version || 1}.${ext}`;

export const fmtDay = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
export const periodText = m => (m.from || m.to ? `${fmtDay(m.from) || '...'} a ${fmtDay(m.to) || '...'}` : 'Não informado');
export const stamp = ts => new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Tudo o que as exportações precisam, calculado uma vez. */
export function prepare(report, S) {
  const doc = report.doc;
  const x = itil(doc.meta, S.cfg);
  return {
    ...report,
    doc,
    cfg: S.cfg,
    by: S.me?.name || '',
    generatedAt: Date.now(),
    itil: x,
    statusName: statusInfo(report.status).n,
    items: itemsSummary(doc, S.cfg),
    method: methodology(S.cfg),
    metaRows: [
      ['Código', report.code === 'MOD' ? 'Modelo' : report.code],
      ['Projeto', report.project || 'Geral (sem projeto)'],
      ['Cliente / destinatário', doc.meta.client || '-'],
      ['Período', periodText(doc.meta)],
      ['Elaborado por', doc.meta.author || report.created_by || '-'],
      ['Revisado por', doc.meta.reviewer || '-'],
      ['Status', statusInfo(report.status).n],
      ['Versão', `v${report.version || 1}${report.updated_at ? ' · ' + stamp(report.updated_at) : ''}`],
      ['Classificação', doc.meta.confidentiality],
    ],
    itilRows: [
      ['Tipo ITIL', doc.meta.tipo],
      ['Prioridade', x.name],
      ['Impacto × urgência', `${x.impName} × ${x.urgName}`],
      ['Meta de resposta', x.resp != null ? `${x.resp} h úteis` : '-'],
      ['Meta de resolução', x.resol != null ? `${x.resol} h úteis` : '-'],
    ],
  };
}

const cache = new Map();
async function urlBytes(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => new Uint8Array(b)));
  return cache.get(url);
}
export const logoBytes = () => urlBytes('/brand/shield-192.png');
export const bytesB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const logoDataUrl = async () => 'data:image/png;base64,' + bytesB64(await logoBytes());

/**
 * Imagem de uma seção pronta para exportar: PNG ou JPEG (o que PDF e Word aceitam), com largura e altura.
 * WebP/GIF são redesenhados em PNG.
 */
export async function sectionImage(s) {
  if (!s.data) return null;
  const src = `data:${s.mime || 'image/png'};base64,${s.data}`;
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Imagem inválida: ' + (s.name || s.caption || ''))); i.src = src; });
  const w = img.naturalWidth || 800, h = img.naturalHeight || 600;
  if (s.mime === 'image/png' || s.mime === 'image/jpeg') {
    return { dataUrl: src, bytes: b64bytes(s.data), w, h, fmt: s.mime === 'image/png' ? 'PNG' : 'JPEG', ext: s.mime === 'image/png' ? 'png' : 'jpg' };
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0);
  const dataUrl = c.toDataURL('image/png');
  return { dataUrl, bytes: b64bytes(dataUrl.split(',')[1]), w, h, fmt: 'PNG', ext: 'png' };
}
export const b64bytes = b64 => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
export const blobB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
export const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };

/** Gera o arquivo no formato pedido. Os geradores pesados só carregam quando usados. */
export async function exportReport(kind, R) {
  if (kind === 'pdf') { const { projectPdf } = await import('./pdf.js'); return { blob: await projectPdf(R), name: fileName(R, 'pdf'), type: 'application/pdf' }; }
  if (kind === 'xlsx') { const { projectXlsx } = await import('./xlsx.js'); return { blob: await projectXlsx(R), name: fileName(R, 'xlsx'), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }; }
  if (kind === 'docx') { const { projectDocx } = await import('./docx.js'); return { blob: await projectDocx(R), name: fileName(R, 'docx'), type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }; }
  const { packageBlob, markdownBlob } = await import('./io.js');
  if (kind === 'json') return { blob: packageBlob(R), name: fileName(R, 'dav-relatorio.json'), type: 'application/json' };
  if (kind === 'md') return { blob: markdownBlob(R), name: fileName(R, 'md'), type: 'text/markdown' };
  throw new Error('Formato desconhecido: ' + kind);
}
export const EXPORTS = [
  { k: 'pdf', n: 'PDF', d: 'Para enviar e imprimir (com logo em todas as páginas).', icon: 'doc' },
  { k: 'docx', n: 'Word', d: 'Para editar no Word ou Google Docs.', icon: 'doc' },
  { k: 'xlsx', n: 'Excel', d: 'Tabelas, itens ITIL e indicadores com filtros.', icon: 'table' },
  { k: 'json', n: 'Pacote do sistema', d: '.dav-relatorio.json: importa de volta igualzinho (com imagens).', icon: 'files' },
  { k: 'md', n: 'Markdown', d: 'Texto simples, para wiki, Git ou e-mail.', icon: 'doc' },
];
