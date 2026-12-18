// A mesma bateria roda em SQLite (local) e em Postgres (PGlite, igual ao Neon da Vercel).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { openDb, pgAdapter, readSeed } from '../src/db.js';
import { Store } from '../src/store.js';
import { createApp } from '../src/app.js';
import { biz, sla, prio, H, slaLevel, projectHealth, isBlockedStatus, atWall, applyStatus, DEFAULT_STATUSES } from '../../shared/domain.js';
import { cleanDoc, toMarkdown } from '../../shared/reportdoc.js';

const ENGINES = {
  sqlite: () => openDb({ url: '', file: ':memory:' }),
  postgres: () => openDb({ adapter: pgAdapter(new PGlite()) }),
};

const listen = app => new Promise(r => { const s = app.listen(0, () => r(s)); });
const json = (method, body, headers = {}) => ({ method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const full = async (s, id) => (await s.getState()).tasks.find(t => t.id === id);

// Esquema v1 (antes dos espaços), para testar a migração automática do banco que já está em produção.
const V1 = dialect => {
  const ID = dialect === 'pg' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return [
    `CREATE TABLE etapas (id INTEGER PRIMARY KEY, n TEXT NOT NULL, s TEXT, e TEXT, v TEXT, val TEXT NOT NULL DEFAULT 'pendente')`,
    `CREATE TABLE tasks (id TEXT PRIMARY KEY, tela TEXT, tipo TEXT, imp INTEGER, urg INTEGER, etapa INTEGER, t TEXT NOT NULL, d TEXT, ref TEXT,
      status TEXT NOT NULL, resp TEXT, due TEXT, opened_at BIGINT, responded_at BIGINT, resolved_at BIGINT, pause_start BIGINT,
      paused_ms BIGINT NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE subtasks (id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, t TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE logs (id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, at BIGINT NOT NULL, txt TEXT NOT NULL, author TEXT)`,
    `CREATE TABLE ac (id INTEGER PRIMARY KEY, t TEXT NOT NULL, links TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, at BIGINT)`,
    `CREATE TABLE pd (id INTEGER PRIMARY KEY, q TEXT NOT NULL, c TEXT, links TEXT NOT NULL, dec TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE cfg (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    `CREATE TABLE docs (key TEXT PRIMARY KEY, body TEXT NOT NULL)`,
    `CREATE TABLE events (id ${ID}, at BIGINT NOT NULL, author TEXT, kind TEXT, task_id TEXT, txt TEXT NOT NULL)`,
    `CREATE TABLE snapshots (id ${ID}, at BIGINT NOT NULL, label TEXT, data TEXT NOT NULL)`,
  ];
};

test('prioridade ITIL pela matriz impacto × urgência', () => {
  assert.equal(prio({ imp: 1, urg: 1 }), 'P1');
  assert.equal(prio({ imp: 1, urg: 2 }), 'P2');
  assert.equal(prio({ imp: 2, urg: 2 }), 'P3');
  assert.equal(prio({ imp: 3, urg: 3 }), 'P4');
});

test('horas úteis ignoram noite e fim de semana', () => {
  const cfg = { h0: 9, h1: 18 };
  assert.equal(biz(atWall(2026, 11, 11, 17), atWall(2026, 11, 14, 10), cfg), 2 * H);
  assert.equal(biz(atWall(2026, 11, 12, 0), atWall(2026, 11, 13, 0), cfg), 0);
});

for (const [name, open] of Object.entries(ENGINES)) {
  describe(name, () => {
    const fresh = async () => Store.open(await open());

    test('primeira execução: espaço Radar, pasta, lista, ata e pessoas (uma vez só)', async () => {
      const db = await open();
      await Promise.all([Store.open(db), Store.open(db)]);
      const S = await (await Store.open(db)).getState();
      assert.equal(S.tasks.length, 29);
      assert.deepEqual([S.spaces.length, S.folders.length, S.lists.length], [1, 1, 1]);
      assert.equal(S.spaces[0].name, 'Radar de Talentos');
      assert.equal(S.lists[0].kind, 'radar');
      assert.equal(S.stages.length, 8);
      assert.equal(S.ac.length, 12);
      assert.equal(S.pd.length, 4);
      assert.equal(S.pages.length, 2);
      assert.deepEqual(S.users.map(u => u.name), ['Vinícius', 'Naila']);
      assert.ok(S.tags.length >= 5);
      const b1 = S.tasks.find(t => t.id === 'B1');
      assert.equal(b1.sub.length, 4);
      assert.equal(b1.tags.length, 1);
      assert.ok(S.tasks.every(t => t.assignees.length === 1));
    });

    test('migra um banco v1 (produção) sem perder andamento', async () => {
      const db = await open();
      for (const sql of V1(db.dialect)) await db.exec(sql);
      const seed = readSeed().state;
      await db.run('INSERT INTO cfg (key, value) VALUES (?, ?)', ['settings', JSON.stringify(seed.cfg)]);
      for (const e of seed.etapas) await db.run('INSERT INTO etapas (id, n, s, e, v, val) VALUES (?, ?, ?, ?, ?, ?)', [e.id, e.n, e.s, e.e, e.v || '', 'pendente']);
      await db.run(`INSERT INTO tasks (id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, due, pos) VALUES ('X9', 'Cards e Coletas', 'Incidente', 1, 1, 5, 'Tarefa antiga', '', '', 'doing', 'NA', '', 0)`);
      await db.run(`INSERT INTO logs (task_id, at, txt, author) VALUES ('X9', 1, 'Comentário: feito', 'Naila')`);
      await db.run(`INSERT INTO subtasks (task_id, t, ok, pos) VALUES ('X9', 'passo', 1, 0)`);
      await db.run(`INSERT INTO ac (id, t, links, ok) VALUES (1, 'aceite', '[]', 1)`);
      await db.run(`INSERT INTO docs (key, body) VALUES ('ata', 'ATA EDITADA')`);
      const s = await Store.open(db);
      const S = await s.getState();
      assert.equal(S.tasks.length, 1);
      const t = S.tasks[0];
      assert.deepEqual([t.status, t.list_id, t.etapa, t.assignees], ['doing', 1, 5, [2]]);
      assert.equal(S.tags.find(g => g.id === t.tags[0]).name, 'Cards e Coletas');
      assert.equal(t.log[0].author, 'Naila');
      assert.equal(t.sub[0].ok, true);
      assert.equal(S.ac[0].ok, true);
      assert.equal((await s.page(S.pages[0].id)).body, 'ATA EDITADA');
      await Store.open(db); // idempotente
      assert.equal((await s.getState()).tasks.length, 1);
    });

    test('mudar status abre o relógio, registra resposta, histórico, revisão e notifica', async () => {
      const s = await fresh();
      const r0 = (await s.meta()).rev;
      await s.setStatus('A1', 'doing', 'Naila');
      const t = await full(s, 'A1');
      assert.equal(t.status, 'doing');
      assert.ok(t.openedAt && t.respondedAt);
      assert.match(t.log[0].txt, /Backlog → Em andamento/);
      assert.equal(t.log[0].author, 'Naila');
      assert.equal((await s.feed(1))[0].author, 'Naila');
      assert.equal((await s.meta()).rev, r0 + 1);
      const notes = (await s.getState(s.db, { forUser: 1 })).notifications;
      assert.equal(notes[0].task_id, 'A1');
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
      assert.ok(!(await full(s, 'F3')).log.some(l => l.txt === 'Comentário: anotação'));
      await s.undo(null);
      assert.notEqual((await s.task('F3')).t, 'Título novo');
      assert.equal(prio(await s.task('F3')), 'P1');
    });

    test('espaços, pastas e listas com status próprios', async () => {
      const s = await fresh();
      const sp = await s.createSpace({ name: 'Marketing', color: '#e0a020' }, 'Vinícius');
      const f = await s.createFolder({ space_id: sp, name: 'Campanhas' }, null);
      const l = await s.createList({ space_id: sp, folder_id: f, name: 'Natal' }, null);
      let S = await s.getState();
      assert.equal(S.spaces.length, 2);
      assert.equal(S.lists.filter(x => x.space_id === sp).length, 2); // lista padrão + Natal
      const id = await s.createTask({ list_id: l, t: 'Post do Instagram' }, 'Vinícius');
      assert.equal((await s.task(id)).status, 'todo');
      await s.updateList(l, { statuses: [{ k: 'ideia', n: 'Ideia', type: 'open' }, { k: 'prod', n: 'Produção', type: 'active' }, { n: 'Publicado', type: 'done' }] }, null);
      assert.equal((await s.task(id)).status, 'ideia'); // status antigo sumiu → primeiro aberto
      await s.setStatus(id, 'prod', null);
      await assert.rejects(() => s.setStatus(id, 'todo', null), /Status inválido/);
      await assert.rejects(() => s.updateList(l, { statuses: [{ n: 'A', type: 'open' }] }, null), /exatamente um status/);
      await s.deleteSpace(sp, null);
      S = await s.getState();
      assert.equal(S.spaces.length, 1);
      assert.ok(!S.tasks.some(t => t.id === id));
      await assert.rejects(() => s.deleteSpace(1, null), /último espaço/);
    });

    test('tarefa completa: responsáveis, tags, campos, dependências, tempo, anexos, subtarefa, recorrência', async () => {
      const s = await fresh();
      const id = await s.createTask({ list_id: 1, t: 'Teste', due: '2026-12-10' }, 'Naila');
      assert.equal(id, 'T1');
      assert.deepEqual((await full(s, id)).assignees, [2]);
      await s.setAssignees(id, [1, 2], 'Naila');
      assert.equal((await s.getState(s.db, { forUser: 1 })).notifications.filter(x => x.kind === 'assign')[0].task_id, id);
      await s.setTags(id, [1, 2, 999], null);
      assert.deepEqual((await full(s, id)).tags, [1, 2]);
      const fid = await s.createField({ list_id: 1, name: 'Pontos', type: 'number' }, null);
      await s.setField(id, fid, '5', null);
      await assert.rejects(() => s.setField(id, fid, 'abc', null), /numérico/);
      assert.equal((await full(s, id)).fields[fid], '5');
      await s.addDep(id, 'A1', null);
      await assert.rejects(() => s.addDep('A1', id, null), /circular/);
      await assert.rejects(() => s.setStatus(id, 'done', null), /Bloqueada por A1/);
      await s.removeDep(id, 'A1', null);
      await s.startTimer(id, 'Naila');
      await s.stopTimer(id, 'Naila');
      await s.addTime(id, { minutes: 30, note: 'reunião' }, 'Naila');
      assert.equal((await full(s, id)).time.length, 2);
      const aid = await s.addAttachment(id, { name: 'a.txt', mime: 'text/plain', data: Buffer.from('olá').toString('base64') }, 'Naila');
      assert.equal(Buffer.from((await s.attachment(aid)).data, 'base64').toString(), 'olá');
      const child = await s.createTask({ parent_id: id, t: 'Filha' }, null);
      assert.equal((await s.task(child)).parent_id, id);
      await s.addSub(id, 'passo 1', null);
      const sid = (await full(s, id)).sub[0].id;
      await s.toggleSub(id, sid, true, null);
      assert.equal((await full(s, id)).sub[0].ok, true);
      await s.comment(id, 'ok @Vinícius, aprovado', 'Naila');
      assert.equal((await s.getState(s.db, { forUser: 1 })).notifications[0].kind, 'mention');
      await s.updateTask(id, { recur: { every: 'week', n: 1 } }, null);
      await s.setStatus(id, 'done', null);
      const S = await s.getState();
      const next = S.tasks.find(t => t.t === 'Teste' && t.id !== id);
      assert.equal(next.due, '2026-12-17');
      assert.equal(next.status, 'todo');
      assert.deepEqual(next.assignees.sort(), [1, 2]);
      await s.deleteTask(id, null);
      await assert.rejects(() => s.task(id), /não encontrada/);
      await assert.rejects(() => s.task(child), /não encontrada/);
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
      const st = S.stages.find(e => e.num === 1);
      assert.deepEqual([st.e, st.val], ['2026-12-09', 'validacao']);
    });

    test('exportar e importar preserva tudo; restaurar volta à ata', async () => {
      const a = await fresh();
      await a.setStatus('G1', 'done', null);
      await a.updateAc(1, true, null);
      await a.updatePd(1, { dec: 'Maior rede', done: true }, null);
      await a.createSpace({ name: 'Extra' }, null);
      const b = await fresh();
      await b.importState(JSON.parse(JSON.stringify(await a.getState())), null);
      let S = await b.getState();
      assert.equal(S.tasks.find(t => t.id === 'G1').status, 'done');
      assert.equal(S.ac[0].ok, true);
      assert.equal(S.pd[0].dec, 'Maior rede');
      assert.equal(S.spaces.length, 2);
      assert.ok(await b.createSpace({ name: 'Depois do import' }, null)); // sequências do Postgres seguem certas
      await assert.rejects(() => b.importState({ nada: 1 }, null), /não reconhecido|Cannot/);
      await b.reset(null);
      S = await b.getState();
      assert.equal(S.tasks.find(t => t.id === 'G1').status, 'todo');
      assert.equal(S.spaces.length, 1);
    });

    test('API sem senha: validação, autor, páginas e permissões', async () => {
      const s = await fresh();
      const events = [];
      s.subscribe(e => events.push(e));
      const server = await listen(createApp(() => s, { env: {} }));
      const base = `http://127.0.0.1:${server.address().port}/api`;
      const naila = { 'x-user': encodeURIComponent('Naila') };
      try {
        let r = await fetch(`${base}/tasks/A1/status`, json('POST', { status: 'xyz' }));
        assert.equal(r.status, 400);
        r = await fetch(`${base}/tasks/A1/status`, json('POST', { status: 'doing' }, naila));
        assert.equal(r.status, 200);
        assert.equal(events.at(-1).author, 'Naila');
        const S = await (await fetch(`${base}/state`, { headers: naila })).json();
        assert.equal(S.me.name, 'Naila');
        assert.equal(S.me.role, 'member');
        r = await fetch(`${base}/pages/${S.pages[0].id}`);
        assert.match((await r.json()).body, /Radar de Talentos/);
        assert.equal((await fetch(`${base}/users`, json('POST', { name: 'X' }, naila))).status, 403);
        r = await fetch(`${base}/users`, json('POST', { name: 'Convidado', role: 'guest', spaces: [1] }, { 'x-user': encodeURIComponent('Vinícius') }));
        assert.equal(r.status, 200);
        assert.equal((await fetch(`${base}/tasks`, json('POST', { t: 'x' }, { 'x-user': 'Convidado' }))).status, 403);
        assert.equal((await fetch(`${base}/tasks/A1/comments`, json('POST', { txt: 'pode?' }, { 'x-user': 'Convidado' }))).status, 200);
        const h = await (await fetch(`${base}/health`)).json();
        assert.equal(h.authRequired, false);
        assert.ok(h.rev > 1);
      } finally { server.close(); }
    });
  });
}

describe('acesso (modo Vercel)', () => {
  test('senha da equipe: bloqueia sem login, aceita a senha certa e mantém a sessão', async () => {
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

  test('segurança: cabeçalhos e limite de tentativas de login', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const env = { VERCEL: '1', APP_PASSWORD: 'segredo-da-equipe' };
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const h = await fetch(`${base}/health`);
      assert.equal(h.headers.get('x-frame-options'), 'DENY');
      assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
      // 1 falha do teste anterior não conta: cada app tem o próprio contador. 10 falhas em paralelo.
      const rs = await Promise.all(Array.from({ length: 10 }, () => fetch(`${base}/login`, json('POST', { password: 'errada' }))));
      assert.ok(rs.every(r => r.status === 401));
      const r = await fetch(`${base}/login`, json('POST', { password: 'segredo-da-equipe' }));
      assert.equal(r.status, 429);
      assert.ok(+r.headers.get('retry-after') > 0);
    } finally { server.close(); }
  });

  test('conta individual: convite, senha própria, login por e-mail e autor fixo', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const env = { VERCEL: '1', APP_PASSWORD: 'segredo-da-equipe' };
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const team = { cookie: (await fetch(`${base}/login`, json('POST', { password: 'segredo-da-equipe' }))).headers.get('set-cookie').split(';')[0] };
      const adm = { ...team, 'x-user': encodeURIComponent('Vinícius') };
      const { token } = await (await fetch(`${base}/users/2/invite`, json('POST', {}, adm))).json();
      assert.ok(token);
      assert.equal((await (await fetch(`${base}/invite/${token}`)).json()).name, 'Naila');
      assert.equal((await fetch(`${base}/invite/${token}`, json('POST', { email: 'naila@exemplo.com', password: 'curta' }))).status, 400);
      let r = await fetch(`${base}/invite/${token}`, json('POST', { email: 'naila@exemplo.com', password: 'senha-forte-1' }));
      assert.equal(r.status, 200);
      assert.equal((await fetch(`${base}/invite/${token}`)).status, 404); // convite usado
      assert.equal((await fetch(`${base}/login`, json('POST', { email: 'naila@exemplo.com', password: 'errada' }))).status, 401);
      r = await fetch(`${base}/login`, json('POST', { email: 'NAILA@exemplo.com', password: 'senha-forte-1' }));
      assert.equal(r.status, 200);
      const me = { cookie: r.headers.get('set-cookie').split(';')[0], 'x-user': encodeURIComponent('Vinícius') }; // x-user é ignorado
      const S = await (await fetch(`${base}/state`, { headers: me })).json();
      assert.deepEqual([S.me.name, S.me.personal], ['Naila', true]);
      await fetch(`${base}/tasks/A1/comments`, json('POST', { txt: 'oi' }, me));
      assert.equal((await s.feed(1))[0].author, 'Naila');
      assert.equal((await fetch(`${base}/users`, json('POST', { name: 'Y' }, me))).status, 403);
      assert.ok(!JSON.stringify(S.users).includes('scrypt'));
      // Com conta própria, a senha da equipe não pode mais agir como ela.
      assert.equal((await fetch(`${base}/state`, { headers: { ...team, 'x-user': 'Naila' } })).status, 403);
      // Somente visualização: vê, mas não edita nem comenta.
      assert.equal((await fetch(`${base}/users/2`, json('PATCH', { role: 'viewer', inviteOnly: true }, adm))).status, 200);
      const S2 = await (await fetch(`${base}/state`, { headers: me })).json();
      assert.deepEqual([S2.me.role, S2.users.find(u => u.id === 2).inviteOnly], ['viewer', true]);
      assert.equal((await fetch(`${base}/tasks/A1/comments`, json('POST', { txt: 'x' }, me))).status, 403);
      assert.equal((await fetch(`${base}/tasks/A1/status`, json('POST', { status: 'done' }, me))).status, 403);
      assert.equal((await fetch(`${base}/notifications/read`, json('POST', { ids: 'all' }, me))).status, 200);
      // Só por convite, mesmo sem conta criada ainda.
      await fetch(`${base}/users`, json('POST', { name: 'Zé' }, adm));
      const ze = (await (await fetch(`${base}/state`, { headers: adm })).json()).users.find(u => u.name === 'Zé');
      await fetch(`${base}/users/${ze.id}`, json('PATCH', { inviteOnly: true }, adm));
      assert.equal((await fetch(`${base}/state`, { headers: { ...team, 'x-user': encodeURIComponent('Zé') } })).status, 403);
    } finally { server.close(); }
  });

  test('solicitação: quem só visualiza pede, admin aceita/recusa, solicitante é avisado', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') }, nai = { 'x-user': 'Naila' };
      await fetch(`${base}/users/2`, json('PATCH', { role: 'viewer' }, adm));
      let r = await (await fetch(`${base}/requests`, json('POST', { title: 'Exportar lista em Excel', body: 'na tela Descobrir' }, nai))).json();
      const rid = r.id;
      assert.ok(rid);
      await fetch(`${base}/requests`, json('POST', { title: 'Outra coisa' }, nai));
      let SA = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(SA.requests.length, 2);
      assert.match(SA.notifications[0].txt, /Naila solicitou/);
      assert.equal((await fetch(`${base}/requests/${rid}/decide`, json('POST', { accept: true }, nai))).status, 403);
      r = await (await fetch(`${base}/requests/${rid}/decide`, json('POST', { accept: true, priority: 'P2' }, adm))).json();
      const tid = r.task;
      assert.ok(tid);
      assert.equal((await fetch(`${base}/requests/${rid}/decide`, json('POST', { accept: false }, adm))).status, 409);
      const other = SA.requests.find(x => x.id !== rid);
      await fetch(`${base}/requests/${other.id}/decide`, json('POST', { accept: false, reply: 'fora do escopo' }, adm));
      await fetch(`${base}/tasks/${tid}/status`, json('POST', { status: 'doing' }, adm));
      await fetch(`${base}/tasks/${tid}/status`, json('POST', { status: 'done' }, adm));
      const SN = await (await fetch(`${base}/state`, { headers: nai })).json();
      assert.equal(SN.requests.length, 2);
      const txts = SN.notifications.map(n => n.txt).join('\n');
      assert.match(txts, /aceita e virou a tarefa/);
      assert.match(txts, /recusada: Outra coisa · Motivo: fora do escopo/);
      assert.match(txts, /foi iniciada/);
      assert.match(txts, /foi concluída/);
    } finally { server.close(); }
  });

  test('notificações por e-mail: só para quem ativou, com link da tarefa', async () => {
    const sent = [];
    const s = await Store.open(await ENGINES.sqlite(), { mailer: m => { sent.push(m); } });
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') }, nai = { 'x-user': 'Naila' };
      await fetch(`${base}/requests`, json('POST', { title: 'Antes de ativar' }, nai));
      assert.equal(sent.length, 0);
      assert.equal((await fetch(`${base}/me/notify-email`, json('POST', { on: true, email: 'nao-e-email' }, adm))).status, 400);
      assert.equal((await fetch(`${base}/me/notify-email`, json('POST', { on: true, email: 'vini@exemplo.com' }, adm))).status, 200);
      await fetch(`${base}/requests`, json('POST', { title: 'Exportar em Excel' }, nai));
      await fetch(`${base}/tasks/A1/comments`, json('POST', { txt: 'oi @Vinícius' }, nai));
      assert.equal(sent.length, 2);
      assert.equal(sent[0].to, 'vini@exemplo.com');
      assert.match(sent[0].subject, /Solicitação: Naila solicitou uma tarefa: Exportar em Excel/);
      assert.match(sent[1].html, /#\/t\/A1/);
      const S = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(S.users.find(u => u.id === 1).notifyEmail, true);
      await fetch(`${base}/me/notify-email`, json('POST', { on: false }, adm));
      await fetch(`${base}/tasks/A1/comments`, json('POST', { txt: 'de novo @Vinícius' }, nai));
      assert.equal(sent.length, 2);
    } finally { server.close(); }
  });

  test('relatório por e-mail: anexa PDF/Excel, valida destinatários e registra SLA · ITIL', async () => {
    const sent = [];
    const s = await Store.open(await ENGINES.sqlite(), { mailer: m => { sent.push(m); } });
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') };
      const pdf = { filename: 'Relatorio-Medio-geral-2026-12-08.pdf', content: Buffer.from('%PDF-1.4 teste').toString('base64') };
      const xlsx = { filename: 'Relatorio-Medio-geral-2026-12-08.xlsx', content: Buffer.from('PK teste').toString('base64') };
      const post = (b, h = adm) => fetch(`${base}/reports/email`, json('POST', b, h));
      assert.equal((await post({ to: 'nao-e-email', files: [pdf] })).status, 400);
      assert.equal((await post({ to: 'a@x.com', files: [] })).status, 400);
      assert.equal((await post({ to: 'a@x.com', files: [{ filename: 'x.exe', content: 'AAAA' }] })).status, 400);
      assert.equal((await post({ to: 'a@x.com', files: [{ filename: 'x.pdf', content: '<script>' }] })).status, 400);
      const r = await post({ to: 'naila@x.com, b@x.com', subject: 'Relatório semanal', message: 'Segue.', summary: ['25 atividades'], files: [pdf, xlsx] });
      assert.equal(r.status, 200);
      assert.equal((await r.json()).sent, 2);
      assert.equal(sent.length, 1);
      assert.deepEqual(sent[0].to, ['naila@x.com', 'b@x.com']);
      assert.equal(sent[0].attachments.length, 2);
      assert.equal(sent[0].attachments[0].content, pdf.content);
      assert.match(sent[0].subject, /Relatório semanal/);
      assert.match(sent[0].html, /SLA e ITIL/);
      assert.match(sent[0].text, /SLA \(ITIL\)/);
      // Somente visualização não envia.
      await fetch(`${base}/users`, json('POST', { name: 'Vera', role: 'viewer', email: 'vera@x.com' }, adm));
      assert.equal((await post({ to: 'a@x.com', files: [pdf] }, { 'x-user': 'Vera' })).status, 403);
    } finally { server.close(); }
  });

  test('importar documento: cria tarefas com ITIL, tags e checklist, sem duplicar', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') };
      const body = {
        source: 'Relatorio.docx', new_list: { space_id: 1, name: 'Análise 08/12' },
        tasks: [
          { key: 'RT-01', t: 'RT-01 · Spotify sem registro', d: '**Ocorrência.** Não localizado', tipo: 'Incidente', priority: 'P2', section: 'Coleta', checklist: ['Exibe o dado correto', 'Informa a falha'] },
          { key: 'RT-07', t: 'RT-07 · Botão Monitorar', tipo: 'Incidente', priority: 'P1', due: '2026-12-10', section: 'Navegação' },
          { key: 'RT-09', t: 'RT-09 · Seguidores por rede', tipo: 'Requisição de mudança', priority: 'P3', section: 'Navegação' },
        ],
      };
      const r = await (await fetch(`${base}/import/tasks`, json('POST', body, adm))).json();
      assert.equal(r.created.length, 3);
      const S = await (await fetch(`${base}/state`, { headers: adm })).json();
      const l = S.lists.find(x => x.id === r.list_id);
      assert.equal(l.name, 'Análise 08/12');
      assert.equal(l.settings.sla, true); // lista nova já nasce com SLA ITIL
      const t1 = S.tasks.find(t => t.id === r.created[0].id), t7 = S.tasks.find(t => t.id === r.created[1].id);
      assert.equal(t1.tipo, 'Incidente');
      assert.equal(prio(t7), 'P1');
      assert.equal(t7.due, '2026-12-10');
      assert.deepEqual(t1.sub.map(x => x.t), ['Exibe o dado correto', 'Informa a falha']);
      const nav = S.tags.find(g => g.name === 'Navegação' && g.space_id === 1);
      assert.ok(nav && t7.tags.includes(nav.id) && S.tasks.find(t => t.id === r.created[2].id).tags.includes(nav.id));
      assert.ok(t1.openedAt, 'relógio do SLA começa ao entrar em "A fazer"');
      // De novo: não duplica.
      const r2 = await (await fetch(`${base}/import/tasks`, json('POST', { ...body, new_list: undefined, list_id: r.list_id }, adm))).json();
      assert.equal(r2.created.length, 0);
      assert.equal(r2.skipped, 3);
      // Uma importação = um desfazer.
      await fetch(`${base}/undo`, json('POST', {}, adm));
      await fetch(`${base}/undo`, json('POST', {}, adm));
      const S2 = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(S2.tasks.filter(t => t.list_id === r.list_id).length, 0);
      await fetch(`${base}/users`, json('POST', { name: 'Vera', role: 'viewer', email: 'vera@x.com' }, adm));
      assert.equal((await fetch(`${base}/import/tasks`, json('POST', body, { 'x-user': 'Vera' }))).status, 403);
    } finally { server.close(); }
  });

  test('convidado só vê os projetos liberados', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') };
      // Projeto secreto do Vinícius, com tarefa e página.
      const sp2 = (await (await fetch(`${base}/spaces`, json('POST', { name: 'Projeto X' }, adm))).json()).id;
      let SA = await (await fetch(`${base}/state`, { headers: adm })).json();
      const l2 = SA.lists.find(l => l.space_id === sp2).id;
      const t2 = (await (await fetch(`${base}/tasks`, json('POST', { t: 'Segredo', list_id: l2 }, adm))).json()).id;
      const p2 = (await (await fetch(`${base}/pages`, json('POST', { space_id: sp2, title: 'Doc secreto' }, adm))).json()).id;
      // Convidada nova, liberada só no Radar (espaço 1).
      const ana = (await (await fetch(`${base}/users`, json('POST', { name: 'Ana', role: 'viewer', email: 'ana@x.com', spaces: [1] }, adm))).json()).id;
      const h = { 'x-user': 'Ana' };
      SA = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.deepEqual(SA.access[ana], [1]);
      assert.equal(SA.users.find(u => u.id === ana).inviteOnly, true);
      let SN = await (await fetch(`${base}/state`, { headers: h })).json();
      assert.deepEqual(SN.spaces.map(x => x.id), [1]);
      assert.ok(!SN.tasks.some(t => t.id === t2));
      assert.ok(SN.tasks.some(t => t.id === 'A1'));
      assert.ok(!SN.pages.some(p => p.id === p2));
      assert.equal(SN.users.find(u => u.name === 'Vinícius').email, '');
      assert.equal(SN.access, undefined);
      assert.equal((await fetch(`${base}/pages/${p2}`, { headers: h })).status, 404);
      assert.equal((await fetch(`${base}/requests`, json('POST', { title: 'x', list_id: l2 }, h))).status, 404);
      assert.ok(!(await (await fetch(`${base}/feed`, { headers: h })).json()).some(e => /Segredo|Projeto X/.test(e.txt)));
      assert.equal((await fetch(`${base}/export`, { headers: h })).status, 403);
      // Liberando o Projeto X, passa a ver.
      await fetch(`${base}/users/${ana}/spaces`, json('PUT', { spaces: [1, sp2] }, adm));
      SN = await (await fetch(`${base}/state`, { headers: h })).json();
      assert.ok(SN.tasks.some(t => t.id === t2));
      assert.equal((await fetch(`${base}/pages/${p2}`, { headers: h })).status, 200);
    } finally { server.close(); }
  });

  test('integração DevCentral: alerta vira tarefa, sem duplicar, e acompanha a recuperação', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: { DEVCENTRAL_TOKEN: 'chave-secreta-123' } }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const send = (alert, token = 'chave-secreta-123') => fetch(`${base}/integrations/devcentral`, json('POST', { alert }, { authorization: 'Bearer ' + token }));
    try {
      const alert = { id: 'al-1', project_name: 'radar-api', title: 'Deploy com erro na produção', evidence: 'HTTP 500 em /api', severity: 'critical', state: 'active', url: 'https://devcentral.example/telemetria' };
      assert.equal((await send(alert, 'errada-errada-errad')).status, 401);
      let r = await (await send(alert)).json();
      assert.equal(r.action, 'created');
      const tid = r.task;
      r = await (await send(alert)).json(); // repetido: não duplica
      assert.equal(r.task, tid);
      const adm = { 'x-user': encodeURIComponent('Vinícius') };
      let S = await (await fetch(`${base}/state`, { headers: adm })).json();
      const sp = S.spaces.find(x => x.name === 'DevCentral · Operações');
      assert.ok(sp);
      const t = S.tasks.find(x => x.id === tid);
      assert.equal(t.t, '[radar-api] Deploy com erro na produção');
      assert.equal(t.tipo, 'Incidente');
      assert.equal(`${t.imp}${t.urg}`, '11'); // P1
      assert.equal(S.tasks.filter(x => x.list_id === t.list_id).length, 1);
      assert.match(S.notifications[0].txt, /DevCentral · radar-api/);
      // convidada não vê o espaço de operações
      await fetch(`${base}/users/2`, json('PATCH', { role: 'viewer' }, adm));
      const SN = await (await fetch(`${base}/state`, { headers: { 'x-user': 'Naila' } })).json();
      assert.ok(!SN.spaces.some(x => x.id === sp.id));
      // recuperado → validar; volta a ocorrer → reabre
      r = await (await send({ ...alert, state: 'recovered' })).json();
      assert.equal(r.action, 'recovered');
      S = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(S.tasks.find(x => x.id === tid).status, 'review');
      r = await (await send(alert)).json();
      assert.equal(r.action, 'reopened');
      S = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(S.tasks.find(x => x.id === tid).status, 'todo');
      // recuperação de alerta desconhecido é ignorada
      assert.equal((await (await send({ id: 'outro', state: 'recovered', title: 'x' })).json()).action, 'ignored');
    } finally { server.close(); }
  });

  test('integração DevCentral: projetos, propostas viram solicitações e tarefas importadas', async () => {
    const calls = [];
    const fake = async (method, path, body) => {
      calls.push({ method, path, body });
      if (path.endsWith('resource=projects')) return { projects: [{ id: 'p1', name: 'radar-api', last_deploy_status: 'READY', alerts: [] }] };
      if (path.endsWith('resource=proposals')) return { proposals: [{ id: 'pr-1', project_name: 'radar-api', title: 'Atualizar dependências', body: 'npm audit', head: 'fix/deps', base: 'main' }] };
      if (path.endsWith('resource=tasks')) return { tasks: [
        { id: 'tk-1', projectName: 'radar-api', title: 'Revisar logs', priority: 'high', status: 'in_progress', checklist: [{ id: 'a', text: 'Ver erros', done: true }, { id: 'b', text: 'Corrigir', done: false }] },
        { id: 'tk-2', projectName: 'Geral', title: 'Backup', priority: 'low', status: 'done', dueDate: '2026-12-20' }] };
      if (path === '/api/central' && method === 'POST') return body.accept ? { ok: true, state: 'created', pr_url: 'https://github.com/x/y/pull/7' } : { ok: true, state: 'rejected' };
      throw new Error('inesperado ' + path);
    };
    const s = await Store.open(await ENGINES.sqlite(), { devcentral: fake });
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: { DEVCENTRAL_TOKEN: 'chave-secreta-123' } }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const adm = { 'x-user': encodeURIComponent('Vinícius') };
    try {
      // fase 2: projetos e vínculo com o espaço
      assert.equal((await (await fetch(`${base}/devcentral/projects`, { headers: adm })).json()).projects[0].name, 'radar-api');
      await fetch(`${base}/spaces/1/devcentral`, json('PUT', { project_id: 'p1' }, adm));
      let S = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(S.devcentral.links['1'], 'p1');
      assert.equal((await fetch(`${base}/spaces/1/devcentral`, json('PUT', { project_id: 'p1' }, { 'x-user': 'Naila' }))).status, 403);
      // fase 3: proposta (aviso automático) + sincronização não duplica
      const push = await (await fetch(`${base}/integrations/devcentral`, json('POST', { proposal: { id: 'pr-1', project_name: 'radar-api', title: 'Atualizar dependências', head: 'fix/deps', base: 'main' } }, { authorization: 'Bearer chave-secreta-123' }))).json();
      assert.equal(push.action, 'created');
      assert.equal((await (await fetch(`${base}/devcentral/sync`, json('POST', {}, adm))).json()).created, 0);
      S = await (await fetch(`${base}/state`, { headers: adm })).json();
      const rq = S.requests.find(r => r.source === 'devcentral');
      assert.match(rq.title, /\[radar-api\] Manutenção: Atualizar dependências/);
      assert.ok(S.notifications.some(x => /DevCentral propôs/.test(x.txt)));
      const dec = await (await fetch(`${base}/requests/${rq.id}/decide`, json('POST', { accept: true }, adm))).json();
      assert.deepEqual(calls.at(-1).body, { action: 'decide', id: 'pr-1', accept: true });
      S = await (await fetch(`${base}/state`, { headers: adm })).json();
      const tk = S.tasks.find(t => t.id === dec.task);
      assert.equal(tk.tipo, 'Requisição de mudança');
      assert.ok(S.tasks.find(t => t.id === dec.task));
      // fase 4: importar tarefas (duas vezes não duplica)
      let imp = await (await fetch(`${base}/devcentral/import-tasks`, json('POST', {}, adm))).json();
      assert.equal(imp.created, 2);
      imp = await (await fetch(`${base}/devcentral/import-tasks`, json('POST', {}, adm))).json();
      assert.equal(imp.created, 0); assert.equal(imp.skipped, 2);
      S = await (await fetch(`${base}/state`, { headers: adm })).json();
      const lt = S.tasks.filter(t => t.list_id === imp.list_id);
      assert.equal(lt.length, 2);
      const logs = lt.find(t => /Revisar logs/.test(t.t));
      assert.equal(logs.t, '[radar-api] Revisar logs');
      assert.equal(logs.status, 'doing');
      assert.equal(logs.sub.length, 2);
      assert.equal(lt.find(t => t.t === 'Backup').status, 'done');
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

// Relatórios de projeto (avulsos): independentes das tarefas, com versões, exportação/importação e acesso por projeto.
for (const [name, open] of Object.entries(ENGINES)) {
  describe(`relatórios de projeto · ${name}`, () => {
    test('cria, salva versões, detecta conflito, restaura, duplica e importa', async () => {
      const s = await Store.open(await open());
      const doc = {
        meta: { client: 'Diretoria', tipo: 'Incidente', imp: 1, urg: 2, tags: 'mensal, sla', summary: 'Tudo certo.' },
        sections: [
          { type: 'text', title: 'Análise', text: '# Título\n- item' },
          { type: 'items', title: 'Ocorrências', items: [{ title: 'Queda', tipo: 'Incidente', imp: 1, urg: 1, status: 'Resolvido', due: '2026-12-10' }, { title: 'x', tipo: 'Inválido', imp: 9 }] },
          { type: 'table', head: ['A', 'B'], rows: [['1', '2', 'sobra'], ['3']] },
          { type: 'desconhecido', text: 'vira texto' },
        ],
      };
      const { id, code } = await s.createReport({ title: 'Fechamento de dezembro', space_id: 1, doc }, 'Vinícius');
      assert.equal(code, 'REL-0001');
      const r = await s.report(id);
      assert.equal(r.project, 'Radar de Talentos');
      assert.equal(r.version, 1);
      assert.deepEqual(r.doc.meta.tags, ['mensal', 'sla']);
      assert.equal(r.doc.sections[1].items[1].tipo, 'Incidente'); // tipo ITIL inválido vira o padrão
      assert.equal(r.doc.sections[1].items[1].imp, 3);
      assert.deepEqual(r.doc.sections[2].rows, [['1', '2'], ['3', '']]);
      assert.equal(r.doc.sections[3].type, 'text');

      const v2 = await s.updateReport(id, { base_version: 1, title: 'Fechamento 12/2026', status: 'review', doc: { ...r.doc, meta: { ...r.doc.meta, summary: 'Revisado.' } } }, 'Naila');
      assert.equal(v2.version, 2);
      await assert.rejects(s.updateReport(id, { base_version: 1, title: 'velho' }, 'Vinícius'), e => e.status === 409);
      const vs = await s.reportVersions(id);
      assert.deepEqual(vs.map(v => v.version), [1]);
      await s.restoreReportVersion(id, vs[0].id, 'Vinícius');
      const back = await s.report(id);
      assert.equal(back.version, 3);
      assert.equal(back.title, 'Fechamento de dezembro');
      assert.equal(back.doc.meta.summary, 'Tudo certo.');
      assert.equal(back.status, 'review'); // restaurar volta o conteúdo, não o status

      const cp = await s.duplicateReport(id, {}, 'Vinícius');
      assert.equal(cp.code, 'REL-0002');
      const mod = await s.duplicateReport(id, { template: true, title: 'Modelo mensal' }, 'Vinícius');
      assert.equal(mod.code, 'MOD');
      assert.equal((await s.report(mod.id)).template, true);

      const pkg = { format: 'dav-relatorio', version: 1, report: { title: back.title, doc: back.doc } };
      const imp = await s.importReport({ package: pkg, space_id: null }, 'Vinícius');
      assert.equal((await s.report(imp.id)).space_id, null);
      await assert.rejects(s.importReport({ package: { format: 'outro' } }, 'x'), e => e.status === 400);

      const big = 'A'.repeat(1_400_000);
      const imgs = Array.from({ length: 4 }, () => ({ type: 'image', data: big, mime: 'image/png' }));
      await assert.rejects(s.createReport({ title: 'grande', doc: { sections: imgs } }, 'x'), e => e.status === 400);

      const list = await s.reportList({ role: 'admin' });
      assert.equal(list.length, 4);
      assert.equal(list.find(x => x.id === id).client, 'Diretoria');
      // Excluir o espaço mantém o relatório como geral.
      await s.createSpace({ name: 'Outro' }, 'x');
      await s.deleteSpace(1, 'x');
      assert.equal((await s.report(id)).space_id, null);
      await s.deleteReport(id, 'x');
      await assert.rejects(s.report(id), e => e.status === 404);
      assert.equal((await s.reportVersions(id)).length, 0);
    });
  });
}

describe('relatórios de projeto · acesso', () => {
  test('convidado só vê relatórios dos projetos liberados; somente visualização não edita', async () => {
    const s = await Store.open(await ENGINES.sqlite());
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const adm = { 'x-user': encodeURIComponent('Vinícius') };
      const sp2 = (await (await fetch(`${base}/spaces`, json('POST', { name: 'Projeto B' }, adm))).json()).id;
      const a = await (await fetch(`${base}/reports`, json('POST', { title: 'Do Radar', space_id: 1, doc: { sections: [{ type: 'text', text: 'oi' }] } }, adm))).json();
      const b = await (await fetch(`${base}/reports`, json('POST', { title: 'Do B', space_id: sp2 }, adm))).json();
      await fetch(`${base}/reports`, json('POST', { title: 'Geral' }, adm));
      const st = await (await fetch(`${base}/state`, { headers: adm })).json();
      assert.equal(st.reports.length, 3);
      assert.equal(st.reports.find(r => r.id === a.id).project, 'Radar de Talentos');

      const vera = (await (await fetch(`${base}/users`, json('POST', { name: 'Vera', role: 'viewer', email: 'vera@x.com' }, adm))).json()).id;
      await fetch(`${base}/users/${vera}/spaces`, json('PUT', { spaces: [1] }, adm));
      const v = { 'x-user': 'Vera' };
      const sv = await (await fetch(`${base}/state`, { headers: v })).json();
      assert.deepEqual(sv.reports.map(r => r.title), ['Do Radar']);
      assert.equal((await fetch(`${base}/reports/${a.id}`, { headers: v })).status, 200);
      assert.equal((await fetch(`${base}/reports/${b.id}`, { headers: v })).status, 404);
      assert.equal((await fetch(`${base}/reports/${a.id}`, json('PATCH', { title: 'x' }, v))).status, 403);
      assert.equal((await fetch(`${base}/reports/${a.id}/versions`, { headers: v })).status, 200);
      // Conflito de versão pela API.
      assert.equal((await fetch(`${base}/reports/${a.id}`, json('PATCH', { base_version: 1, title: 'ok' }, adm))).status, 200);
      assert.equal((await fetch(`${base}/reports/${a.id}`, json('PATCH', { base_version: 1, title: 'velho' }, adm))).status, 409);
      // E-mail aceita Word.
      const sent = [];
      s.mailer = m => { sent.push(m); };
      const docx = { filename: 'REL-0001.docx', content: Buffer.from('PK').toString('base64') };
      const r = await fetch(`${base}/reports/email`, json('POST', { to: 'a@x.com', subject: 'REL-0001', files: [docx], label: 'Relatório de projeto' }, adm));
      assert.equal(r.status, 200);
      assert.match(sent[0].html, /Relatório de projeto/);
    } finally { server.close(); }
  });
});

describe('Torre de Controle (regras)', () => {
  test('régua de SLA, bloqueio e Health Score', () => {
    assert.deepEqual([0, 0.5, 0.8, 0.95, 1.2].map(p => slaLevel(p).k), ['normal', 'obs', 'att', 'crit', 'viol']);
    assert.equal(isBlockedStatus({ k: 'blocked', type: 'pause', n: 'Bloqueado' }), true);
    assert.equal(isBlockedStatus({ k: 'review', type: 'pause', n: 'Aguardando validação' }), false);
    const T = (o = {}) => ({ done: false, started: true, blocked: false, late: false, hasDue: false, sla: { st: 'ok', p: 'P3' }, assignees: [1], ...o });
    assert.equal(projectHealth({ tasks: [] }).st, 'na');
    const good = projectHealth({ tasks: [T(), T({ done: true, sla: { st: 'met', p: 'P2' } })], ac: { ok: 2, n: 2 } });
    assert.equal(good.score, 100); assert.equal(good.st, 'ok');
    assert.equal(good.parts.prazo, null); // sem prazos: dimensão sai da conta
    const p1 = projectHealth({ tasks: [T({ sla: { st: 'breach', p: 'P1' } }), ...Array.from({ length: 9 }, () => T())] });
    assert.equal(p1.critical, true); assert.equal(p1.st, 'crit'); // P1 violado: crítico mesmo com média alta
    const mid = projectHealth({ tasks: [T({ hasDue: true, late: true }), T({ hasDue: true })] });
    assert.equal(mid.parts.prazo, 50); assert.equal(mid.st, 'att');
  });
});

describe('Torre de Controle (motor e tratamento de alertas)', () => {
  for (const [name, engine] of Object.entries(ENGINES)) test(`consolida, trata alerta e guarda histórico · ${name}`, async () => {
    const { buildTower, executiveSummary, addBiz } = await import('../../shared/tower.js');
    const s = await Store.open(await engine());
    const server = await listen(createApp(() => s, { env: {} }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const vini = { 'x-user': encodeURIComponent('Vinícius') };
    try {
      const S0 = await s.getState(undefined, { forUser: 1, role: 'admin' });
      const T = buildTower(S0, { now: Date.now() });
      assert.equal(T.projects.length, S0.spaces.filter(sp => S0.lists.some(l => l.space_id === sp.id && S0.tasks.some(t => t.list_id === l.id))).length);
      assert.ok(T.alerts.length > 0 && T.alerts.every(a => /^\d+\|[a-z-]+\|/.test(a.key) && a.deadline >= a.since));
      assert.match(executiveSummary(T), /Metodologia: gestão por SLA \(ITIL\)/);
      // prazo de tratamento em horas úteis: sexta 17h + 2 h úteis = segunda 10h
      const cfg = { h0: 9, h1: 18 };
      assert.equal(addBiz(atWall(2026, 11, 11, 17), 2, cfg), atWall(2026, 11, 14, 10));
      const key = T.alerts[0].key;
      assert.equal((await fetch(`${base}/tower/alerts/${encodeURIComponent('x|y')}`, json('PUT', { status: 'ack' }, vini))).status, 400);
      assert.equal((await fetch(`${base}/tower/alerts/${encodeURIComponent(key)}`, json('PUT', { status: 'zzz' }, vini))).status, 400);
      let r = await fetch(`${base}/tower/alerts/${encodeURIComponent(key)}`, json('PUT', { status: 'ack', note: 'em análise', title: 'Alerta' }, vini));
      assert.equal(r.status, 200);
      await fetch(`${base}/tower/alerts/${encodeURIComponent(key)}`, json('PUT', { status: 'closed', note: 'resolvido' }, vini));
      const S1 = await s.getState(undefined, { forUser: 1, role: 'admin' });
      assert.equal(S1.tower.alerts[key].st, 'closed');
      assert.deepEqual(S1.tower.alerts[key].hist.map(h => h.st), ['ack', 'closed']);
      assert.equal(buildTower(S1).alerts.find(a => a.key === key).status, 'closed');
      // convidado sem o espaço não vê nem trata
      r = await fetch(`${base}/users`, json('POST', { name: 'Visitante', role: 'guest', spaces: [] }, vini));
      assert.equal((await fetch(`${base}/tower/alerts/${encodeURIComponent(key)}`, json('PUT', { status: 'open' }, { 'x-user': 'Visitante' }))).status, 403);
      const G = await s.getState(undefined, { forUser: (await s.db.get("SELECT id FROM users WHERE name = 'Visitante'")).id, role: 'guest' });
      assert.deepEqual(G.tower.alerts, {});
      // limite WIP
      assert.equal((await fetch(`${base}/cfg`, json('PUT', { wip: 0 }, vini))).status, 400);
      assert.equal((await fetch(`${base}/cfg`, json('PUT', { wip: 3 }, vini))).status, 200);
      assert.equal((await s.cfg()).wip, 3);
    } finally { server.close(); }
  });
});

describe('varredura 18/12 (regressões)', () => {
  const cfg = { h0: 9, h1: 18, sla: { P1: { r: 1, s: 8 }, P2: { r: 4, s: 16 }, P3: { r: 8, s: 24 }, P4: { r: 16, s: 40 } } };

  test('horas úteis no horário de Brasília, com o processo em qualquer fuso (Vercel = UTC)', () => {
    const a = atWall(2026, 11, 16, 15), b = atWall(2026, 11, 16, 17); // qua 15h–17h em Brasília
    const tz = process.env.TZ;
    try {
      process.env.TZ = 'UTC'; const utc = biz(a, b, cfg);
      process.env.TZ = 'Asia/Tokyo'; const tokyo = biz(a, b, cfg);
      assert.deepEqual([utc, tokyo], [2 * H, 2 * H]);
    } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  });

  test('SLA violado continua violado ao pausar; reabrir não cobra o tempo concluído', () => {
    const t = { imp: 1, urg: 1, openedAt: atWall(2026, 11, 14, 9), pauseStart: atWall(2026, 11, 15, 17), pausedMs: 0 };
    assert.equal(sla(t, cfg, atWall(2026, 11, 16, 10)).st, 'breach');
    const r = { imp: 2, urg: 2, status: 'doing', openedAt: atWall(2026, 11, 14, 9), pausedMs: 0 };
    applyStatus(r, 'done', cfg, atWall(2026, 11, 14, 11), { settings: { statuses: DEFAULT_STATUSES } });
    applyStatus(r, 'doing', cfg, atWall(2026, 11, 16, 11), { settings: { statuses: DEFAULT_STATUSES } });
    assert.equal(sla(r, cfg, atWall(2026, 11, 16, 11)).el, 2 * H);
  });

  test('relatório: números com 3 casas não viram milhar; nulos não derrubam; Markdown traz a metodologia', () => {
    const d = cleanDoc({ meta: null, sections: [null, { type: 'chart', bars: [{ label: 'Disp.', value: 99.999 }, { label: 'x', value: '1.234' }] }] });
    assert.deepEqual(d.sections[1].bars.map(b => b.value), [99.999, 1234]);
    assert.equal(cleanDoc({ meta: { from: '2026-02-31' } }).meta.from, '');
    const md = toMarkdown({ title: 'R', code: 'REL-0001', status: 'draft', version: 1, doc: cleanDoc({}) }, cfg);
    assert.match(md, /## Metodologia: gestão por SLA \(ITIL\)/);
  });

  for (const [name, mk] of Object.entries(ENGINES)) test(`servidor: chave de alerta, ciclo de subtarefas, espaço excluído, sessão · ${name}`, async () => {
    const s = await Store.open(await mk());
    const env = { VERCEL: '1', APP_PASSWORD: 'segredo-da-equipe' };
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const team = { cookie: (await fetch(`${base}/login`, json('POST', { password: 'segredo-da-equipe' }))).headers.get('set-cookie').split(';')[0] };
      const adm = { ...team, 'x-user': encodeURIComponent('Vinícius') };
      // chave __proto__ (ou sem espaço) é recusada e nada vaza para Object.prototype
      for (const k of ['__proto__', 'qualquer-coisa', 'ab|cd|ef']) assert.equal((await fetch(`${base}/tower/alerts/${encodeURIComponent(k)}`, json('PUT', { status: 'open', title: 'X' }, adm))).status, 400);
      assert.equal(({}).title, undefined);
      // ciclo de subtarefas é recusado (e excluir não trava)
      const a = (await (await fetch(`${base}/tasks`, json('POST', { list_id: 1, t: 'A' }, adm))).json()).id;
      const b = (await (await fetch(`${base}/tasks`, json('POST', { list_id: 1, t: 'B', parent_id: a }, adm))).json()).id;
      assert.equal((await fetch(`${base}/tasks/${a}`, json('PATCH', { parent_id: b }, adm))).status, 400);
      assert.equal((await fetch(`${base}/tasks/${a}`, { method: 'DELETE', headers: adm })).status, 200);
      // id inválido é 400/404, não 500
      assert.ok([400, 404].includes((await fetch(`${base}/pages/abc`, { headers: adm })).status));
      // espaço excluído leva junto o acesso dos convidados
      const sp = (await (await fetch(`${base}/spaces`, json('POST', { name: 'Temp' }, adm))).json()).id;
      await fetch(`${base}/users`, json('POST', { name: 'Conv', role: 'guest', spaces: [sp] }, adm));
      assert.equal((await fetch(`${base}/spaces/${sp}`, { method: 'DELETE', headers: adm })).status, 200);
      // desfazer devolve o espaço com o acesso do convidado; um espaço novo nunca reaproveita o id
      assert.equal((await fetch(`${base}/undo`, json('POST', {}, adm))).status, 200);
      assert.equal((await s.db.get('SELECT COUNT(*) AS c FROM space_members WHERE space_id = ?', [sp])).c, 1);
      await fetch(`${base}/spaces/${sp}`, { method: 'DELETE', headers: adm });
      await fetch(`${base}/undo`, json('POST', {}, adm)); await fetch(`${base}/spaces/${sp}`, { method: 'DELETE', headers: adm });
      const sp2 = (await (await fetch(`${base}/spaces`, json('POST', { name: 'Outro' }, adm))).json()).id;
      assert.ok(sp2 > sp);
      // local (sem APP_PASSWORD): convite cria a conta e já entra, sem erro
      const local = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env: {} }));
      try {
        const lb = `http://127.0.0.1:${local.address().port}/api`;
        const zid = (await s.db.get("SELECT id FROM users WHERE name = 'Conv'")).id;
        const { token } = await (await fetch(`${lb}/users/${zid}/invite`, json('POST', {}, { 'x-user': encodeURIComponent('Vinícius') }))).json();
        assert.equal((await fetch(`${lb}/invite/${token}`, json('POST', { email: 'conv@exemplo.com', password: 'senha-forte-1' }))).status, 200);
        assert.equal((await fetch(`${lb}/login`, json('POST', { email: 'conv@exemplo.com', password: 'senha-forte-1' }))).status, 200);
      } finally { local.close(); }
      // sem SESSION_SECRET o segredo não sai da senha: cookie "derivado" não entra
      const { createHash, createHmac } = await import('node:crypto');
      const old = createHash('sha256').update('dav-session:segredo-da-equipe').digest('hex');
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const forged = `dav_s=u1.${exp}.${createHmac('sha256', old).update(`u1.${exp}`).digest('base64url')}`;
      assert.equal((await fetch(`${base}/me`, { headers: { cookie: forged } })).status, 401);
    } finally { server.close(); }
  });
});

describe('pendências da varredura (regressões)', () => {
  const cfg = { h0: 9, h1: 18, sla: { P1: { r: 1, s: 8 }, P2: { r: 4, s: 16 }, P3: { r: 8, s: 24 }, P4: { r: 16, s: 40 } } };

  test('voltar para o Backlog pausa o relógio do SLA', () => {
    const list = { statuses: DEFAULT_STATUSES.map(x => x).concat([{ k: 'backlog', n: 'Backlog', type: 'backlog' }]) };
    const t = { imp: 2, urg: 2, status: 'todo', pausedMs: 0 };
    applyStatus(t, 'doing', cfg, atWall(2026, 11, 14, 9), list);
    applyStatus(t, 'backlog', cfg, atWall(2026, 11, 14, 10), list);
    const s = sla(t, cfg, atWall(2026, 11, 16, 10));
    assert.deepEqual([s.st, s.el], ['wait', 1 * H]);
    applyStatus(t, 'doing', cfg, atWall(2026, 11, 16, 10), list);
    assert.equal(sla(t, cfg, atWall(2026, 11, 16, 11)).el, 2 * H);
  });

  for (const [name, mk] of Object.entries(ENGINES)) test(`senha da equipe, DevCentral simultâneo e backup malformado · ${name}`, async () => {
    const s = await Store.open(await mk());
    const env = { VERCEL: '1', APP_PASSWORD: 'segredo-da-equipe', DEVCENTRAL_TOKEN: 'chave-secreta-123' };
    const server = await listen(createApp(() => s, { realtime: 'poll', serveClient: false, env }));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    try {
      const team = { cookie: (await fetch(`${base}/login`, json('POST', { password: 'segredo-da-equipe' }))).headers.get('set-cookie').split(';')[0] };
      // nome que não está cadastrado lê, mas não grava
      const ghost = { ...team, 'x-user': 'Ninguém' };
      assert.equal((await fetch(`${base}/state`, { headers: ghost })).status, 200);
      assert.equal((await fetch(`${base}/tasks`, json('POST', { list_id: 1, t: 'x' }, ghost))).status, 403);
      // o mesmo alerta chegando duas vezes ao mesmo tempo vira uma tarefa só
      const send = () => fetch(`${base}/integrations/devcentral`, json('POST', { alert: { id: 'al-dup', state: 'active', severity: 'critical', title: 'API fora', project_name: 'radar' } }, { authorization: 'Bearer chave-secreta-123' })).then(r => r.json());
      const [a, b] = await Promise.all([send(), send()]);
      assert.equal(a.task, b.task);
      assert.equal((await s.db.get("SELECT COUNT(*) AS c FROM tasks WHERE t LIKE '%API fora%'")).c, 1);
      assert.equal((await s.db.get("SELECT COUNT(*) AS c FROM spaces WHERE name = 'DevCentral · Operações'")).c, 1);
      // backup malformado: 400 com motivo, nada muda
      const adm = { ...team, 'x-user': encodeURIComponent('Vinícius') };
      const before = (await s.getState()).tasks.length;
      assert.equal((await fetch(`${base}/import`, json('POST', { v: 2, spaces: [{ id: 1, name: 'x' }], tasks: 'nada', lists: [], cfg: { sla: {} } }, adm))).status, 400);
      assert.equal((await fetch(`${base}/import`, json('POST', { v: 2, spaces: [{ name: 'x' }], tasks: [], lists: [], cfg: { sla: {} } }, adm))).status, 400);
      assert.equal((await s.getState()).tasks.length, before);
    } finally { server.close(); }
  });
});
