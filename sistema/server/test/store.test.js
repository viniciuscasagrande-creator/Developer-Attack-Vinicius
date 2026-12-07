import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { Store } from '../src/store.js';
import { createApp } from '../src/app.js';
import { biz, sla, prio, H } from '../../shared/domain.js';

const fresh = () => new Store(openDb(':memory:'));

test('carrega o conteúdo da ata na primeira execução', () => {
  const S = fresh().getState();
  assert.equal(S.tasks.length, 29);
  assert.equal(S.etapas.length, 8);
  assert.equal(S.ac.length, 12);
  assert.equal(S.pd.length, 4);
  assert.equal(S.tasks.filter(t => t.etapa !== 7).length, 25);
  assert.deepEqual(S.tasks.find(t => t.id === 'B1').sub.length, 4);
});

test('prioridade ITIL pela matriz impacto × urgência', () => {
  assert.equal(prio({ imp: 1, urg: 1 }), 'P1');
  assert.equal(prio({ imp: 1, urg: 2 }), 'P2');
  assert.equal(prio({ imp: 2, urg: 2 }), 'P3');
  assert.equal(prio({ imp: 3, urg: 3 }), 'P4');
});

test('horas úteis ignoram noite e fim de semana', () => {
  const cfg = { h0: 9, h1: 18 };
  // sexta 11/12/2026 17:00 → segunda 14/12/2026 10:00 = 1h (sex) + 1h (seg)
  assert.equal(biz(new Date(2026, 11, 11, 17), new Date(2026, 11, 14, 10), cfg), 2 * H);
  // sábado inteiro = 0
  assert.equal(biz(new Date(2026, 11, 12, 0), new Date(2026, 11, 13, 0), cfg), 0);
});

test('mudar status abre o relógio, registra resposta e histórico', () => {
  const s = fresh();
  s.setStatus('A1', 'doing', 'Vinícius');
  const t = s.task('A1');
  assert.equal(t.status, 'doing');
  assert.ok(t.openedAt && t.respondedAt);
  assert.match(t.log[0].txt, /Backlog → Em andamento/);
  assert.equal(t.log[0].author, 'Vinícius');
  assert.equal(s.feed(1)[0].author, 'Vinícius');
});

test('aguardando validação pausa o relógio e concluir resolve', () => {
  const s = fresh();
  s.setStatus('A1', 'review', null);
  assert.ok(s.task('A1').pauseStart);
  assert.equal(sla(s.task('A1'), s.cfg()).st, 'wait');
  s.setStatus('A1', 'done', null);
  const t = s.task('A1');
  assert.equal(t.pauseStart, null);
  assert.ok(t.resolvedAt);
  assert.equal(sla(t, s.cfg()).st, 'met');
});

test('desfazer volta ao estado anterior', () => {
  const s = fresh();
  s.updateTask('F3', { t: 'Título novo', imp: 3, urg: 3 }, null);
  assert.equal(s.task('F3').t, 'Título novo');
  assert.equal(prio(s.task('F3')), 'P4');
  s.undo(null);
  assert.notEqual(s.task('F3').t, 'Título novo');
  assert.equal(prio(s.task('F3')), 'P1');
});

test('criar, subtarefas, comentário e excluir', () => {
  const s = fresh();
  const id = s.createTask({ t: 'Teste' }, 'Naila');
  s.addSub(id, 'passo 1', null);
  const sid = s.task(id).sub[0].id;
  s.toggleSub(id, sid, true, null);
  assert.equal(s.task(id).sub[0].ok, true);
  s.comment(id, 'ok, aprovado', 'Naila');
  assert.match(s.task(id).log[0].txt, /Comentário: ok, aprovado/);
  s.deleteTask(id, null);
  assert.throws(() => s.task(id), /não encontrada/);
});

test('iniciar etapa move o backlog para "A fazer"', () => {
  const s = fresh();
  assert.equal(s.startEtapa(2, null), 5);
  assert.ok(s.getState().tasks.filter(t => t.etapa === 2).every(t => t.status === 'todo'));
});

test('exportar e importar preserva tudo', () => {
  const a = fresh();
  a.setStatus('G1', 'done', null);
  a.updateAc(1, true, null);
  a.updatePd(1, { dec: 'Maior rede', done: true }, null);
  const b = fresh();
  b.importState(JSON.parse(JSON.stringify(a.getState())), null);
  const S = b.getState();
  assert.equal(S.tasks.find(t => t.id === 'G1').status, 'done');
  assert.equal(S.ac[0].ok, true);
  assert.equal(S.pd[0].dec, 'Maior rede');
});

test('API: status inválido devolve 400 e mudança emite evento', async () => {
  const s = fresh();
  const server = createApp(s).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const events = [];
  s.subscribe(e => events.push(e));
  try {
    let r = await fetch(`${base}/tasks/A1/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"status":"xyz"}' });
    assert.equal(r.status, 400);
    r = await fetch(`${base}/tasks/A1/status`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-user': encodeURIComponent('Naila') }, body: '{"status":"doing"}' });
    assert.equal(r.status, 200);
    assert.equal(events.at(-1).author, 'Naila');
    r = await fetch(`${base}/docs/ata`);
    assert.match(await r.text(), /Radar de Talentos/);
  } finally {
    server.close();
  }
});
