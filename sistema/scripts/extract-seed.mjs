// Extrai do painel original (../index.html) os dados iniciais, a ata e a transcrição.
// Uso: node scripts/extract-seed.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(join(root, '..', 'index.html'), 'utf8');

const block = id => {
  const open = `<script type="text/plain" id="${id}">`;
  const a = html.indexOf(open);
  const b = html.indexOf('</script>', a);
  if (a < 0 || b < 0) throw new Error('bloco não encontrado: ' + id);
  return html.slice(a + open.length, b).trim() + '\n';
};

const start = html.indexOf('function seed(){');
const end = html.indexOf('\nlet S;', start);
if (start < 0 || end < 0) throw new Error('seed() não encontrada');
const seedSrc = html.slice(start, end);
const PL = { C: [1, 1], A: [1, 2], M: [2, 2], B: [3, 3] };
const seed = new Function('PL', seedSrc + '\nreturn seed();')(PL);

const now = Date.now();
for (const t of seed.tasks) t.log = [{ at: now, txt: 'Criada a partir da ata de 04/12/2026' }];

writeFileSync(join(root, 'server', 'seed', 'seed.json'), JSON.stringify(seed, null, 2));
writeFileSync(join(root, 'server', 'seed', 'ata.md'), block('rep-src'));
writeFileSync(join(root, 'server', 'seed', 'transcricao.txt'), block('tr-src'));
console.log(`ok: ${seed.tasks.length} atividades, ${seed.etapas.length} etapas, ${seed.ac.length} itens de aceite, ${seed.pd.length} pontos em aberto`);
