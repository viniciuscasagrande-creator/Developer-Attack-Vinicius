// A mesma bateria roda em SQLite (local) e em Postgres (PGlite, igual ao Neon da Vercel).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { openDb, pgAdapter } from '../src/db.js';
import { Store } from '../src/store.js';
import { createApp } from '../src/app.js';
import { biz, sla, prio, H } from '../../shared/domain.js';

const ENGINES = {
  sqlite: () => openDb({ url: '', file: ':memory:' }),
  postgres: () => openDb({ adapter: pgAdapter(new PGlite()) }),
};

const listen = app => new Promise(r => { const s = app.listen(0, () => r(s)); });
const json = (method, body, headers = {}) => ({ method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('prioridade ITIL pela matriz impacto × urgência', () => {
  assert.equal(prio({ imp: 1, urg: 1 }), 'P1');
  assert.equal(prio({ imp: 1, urg: 2 }), 'P2');
  assert.equal(prio({ imp: 2, urg: 2 }), 'P3');
  assert.equal(prio({ imp: 3, urg: 3 }), 'P4');
});

test('horas úteis ignoram noite e fim de semana', () => {
  const cfg = { h0: 9, h1: 18 };
  assert.equal(biz(new Date(2026, 11, 11, 17), new Date(2026, 11, 14, 10), cfg), 2 * H);
  assert.equal(biz(new Date(2026, 11, 12, 0), new Date(2026, 11, 13, 0), cfg), 0);
});

for (const [name, open] of Object.entries(ENGINES)) {
  describe(name, () => {
    const fresh = async () => Store.open(await open());

    test('carrega o conteúdo da ata na primeira execução (uma vez só)', async () => {
      const db = await open();
      await Promise.all([Store.open(db), Store.open(db)]);
      const S = await (await Store.open(db)).getState();
      assert.equal(S.tasks.length, 29);
      assert.equal(S.etapas.length, 8);
      assert.equal(S.ac.length, 12);
      assert.equal(S.pd.length, 4);
      assert.equal(S.tasks.filter(t => t.etapa !== 7).length, 25);
      assert.equal(S.tasks.find(t => t.id === 'B1').sub.length, 4);
      assert.equal(typeof S.tasks.find(t => t.id === 'G1').openedAt, 'number');
    });

    test('mudar status abre o relógio, registra resposta, histórico e revisão', async () => {
      const s = await fresh();
      const r0 = (await s.meta()).rev;
      await s.setStatus('A1', 'doing', 'Vinícius');
      const t = await s.task('A1');
      assert.equal(t.status, 'doing');
      assert.ok(t.openedAt && t.respondedAt);
      assert.match(t.log[0].txt, /Backlog → Em andamento/);
      assert.equal(t.log[0].author, 'Vinícius');
      assert.equal((await s.feed(1))[0].author, 'Vinícius');
      assert.equal((await s.meta()).rev, r0 + 1);
    });

    test('aguardando validação pausa o relógio e concluir resolve', async () => {
      const s = await fresh();
      await s.setStatus('A1', 'review', null);
      assert.ok((await s.task('A1')).pauseStart);
      assert.equal(sla(await s.task('A1'), await s.cfg()).st, 'wait');
      await s.setStatus('A1', 'done', null);
      const t = await s.task('A1');
      assert.equal(t.pauseStart, null);
      assert.ok(t.resolvedAt);
      assert.equal(sla(t, await s.cfg()).st, 'met');
    });

    test('desfazer volta ao estado anterior, inclusive comentários', async () => {
      const s = await fresh();
      await s.updateTask('F3', { t: 'Título novo', imp: 3, urg: 3 }, null);
      await s.comment('F3', 'anotação', null);
      assert.equal(prio(await s.task('F3')), 'P4');
      await s.undo(null);
      assert.equal((await s.task('F3')).t, 'Título novo');
      assert.ok(!(await s.task('F3')).log.some(l => l.txt === 'Comentário: anotação'));
      await s.undo(null);
      assert.notEqual((await s.task('F3')).t, 'Título novo');
      assert.equal(prio(await s.task('F3')), 'P1');
    });

    test('criar, subtarefas, comentário e excluir', async () => {
      const s = await fresh();
      const id = await s.createTask({ t: 'Teste' }, 'Naila');
      assert.equal(id, 'N1');
      assert.equal((await s.feed(1))[0].task_id, 'N1');
      await s.addSub(id, 'passo 1', null);
      const sid = (await s.task(id)).sub[0].id;
      await s.toggleSub(id, sid, true, null);
      assert.equal((await s.task(id)).sub[0].ok, true);
      await s.comment(id, 'ok, aprovado', 'Naila');
      assert.match((await s.task(id)).log[0].txt, /Comentário: ok, aprovado/);
      await s.deleteTask(id, null);
      await assert.rejects(() => s.task(id), /não encontrada/);
    });

    test('iniciar etapa move o backlog para "A fazer"', async () => {
      const s = await fresh();
      assert.equal(await s.startEtapa(2, null), 5);
      assert.ok((await s.getState()).tasks.filter(t => t.etapa === 2).every(t => t.status === 'todo'));
    });

    test('SLA, aceite, pendências e etapas', async () => {
      const s = await fresh();
      await s.updateCfg({ h0: 8, sla: { P1: { r: 2, s: 10 } } }, null);
      const c = await s.cfg();
      assert.equal(c.h0, 8); assert.equal(c.sla.P1.s, 10);
      await assert.rejects(() => s.updateCfg({ h0: 20, h1: 10 }, null), /fim do expediente/);
      await s.updateAc(3, true, null);
      await s.updatePd(2, { dec: 'Sai o item X', done: true }, null);
      await s.updateEtapa(1, { e: '2026-12-09', val: 'validacao' }, null);
      const S = await s.getState();
      assert.equal(S.ac[2].ok, true);
      assert.equal(S.pd[1].dec, 'Sai o item X');
      assert.equal(S.etapas[1].e, '2026-12-09');
      assert.equal(S.etapas[1].val, 'validacao');
    });

    test('exportar e importar preserva tudo; restaurar volta à ata', async () => {
      const a = await fresh();
      await a.setStatus('G1', 'done', null);
      await a.updateAc(1, true, null);
      await a.updatePd(1, { dec: 'Maior rede', done: true }, null);
      const b = await fresh();
      await b.importState(JSON.parse(JSON.stringify(await a.getState())), null);
      let S = await b.getState();
      assert.equal(S.tasks.find(t => t.id === 'G1').status, 'done');
      assert.equal(S.ac[0].ok, true);
      assert.equal(S.pd[0].dec, 'Maior rede');
      await assert.rejects(() => b.importState({ nada: 1 }, null), /não reconhecido/);
      await b.reset(null);
      S = await b.getState();
      assert.equal(S.tasks.find(t => t.id === 'G1').status, 'todo');
      assert.match(await b.doc('ata'), /Radar de Talentos/);
    });

    test('API sem senha: validação, autor e documentos', async () => {
      const s = await fresh();
      const events = [];
      s.subscribe(e => events.push(e));
      const server = await listen(createApp(() => s, { env: {} }));
      const base = `http://127.0.0.1:${server.address().port}/api`;
      try {
        let r = await fetch(`${base}/tasks/A1/status`, json('POST', { status: 'xyz' }));
        assert.equal(r.status, 400);
        r = await fetch(`${base}/tasks/A1/status`, json('POST', { status: 'doing' }, { 'x-user': encodeURIComponent('Naila') }));
        assert.equal(r.status, 200);
        assert.equal(events.at(-1).author, 'Naila');
        r = await fetch(`${base}/docs/ata`);
        assert.match(await r.text(), /Radar de Talentos/);
        r = await fetch(`${base}/health`);
        const h = await r.json();
        assert.equal(h.authRequired, false);
        assert.ok(h.rev > 1);
      } finally { server.close(); }
    });
  });
}

describe('acesso por senha (modo Vercel)', () => {
  test('bloqueia sem login, aceita a senha certa e mantém a sessão', async () => {
    const s = await Store.open(await ENGINES.postgres());
    const env = { VERCEL: '1', APP_PASSWORD: 'segredo-da-equipe' };
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      let h = await (await fetch(`${base}/health`)).json();
      assert.deepEqual([h.authRequired, h.authed, h.realtime, h.rev], [true, false, 'poll', undefined]);
      assert.equal((await fetch(`${base}/state`)).status, 401);
      assert.equal((await fetch(`${base}/events`)).status, 401);
      assert.equal((await fetch(`${base}/login`, json('POST', { password: 'errada' }))).status, 401);
      const r = await fetch(`${base}/login`, json('POST', { password: 'segredo-da-equipe' }));
      assert.equal(r.status, 200);
      const cookie = r.headers.get('set-cookie');
      assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/);
      const c = { cookie: cookie.split(';')[0] };
      assert.equal((await fetch(`${base}/state`, { headers: c })).status, 200);
      h = await (await fetch(`${base}/health`, { headers: c })).json();
      assert.equal(h.authed, true); assert.ok(h.rev >= 1);
      assert.equal((await fetch(`${base}/state`, { headers: { cookie: 'dav_s=9999999999.falso' } })).status, 401);
    } finally { server.close(); }
  });

  test('na Vercel sem APP_PASSWORD o sistema não abre', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', env: { VERCEL: '1' } }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      assert.equal((await (await fetch(`${base}/health`)).json()).misconfigured, true);
      assert.equal((await fetch(`${base}/state`)).status, 503);
    } finally { server.close(); }
  });
});
