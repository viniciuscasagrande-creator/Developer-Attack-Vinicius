// Camada de dados do painel (SQLite ou Postgres, mesma lógica).
// Toda mudança passa por mutate(): snapshot (para desfazer) → mudança numa transação → evento no feed.
// A revisão ("rev") é o id do último evento: funciona mesmo com várias instâncias do servidor (Vercel).
import {
  applyStatus, prio, statusName, STATUS_KEYS, TIPOS, TELAS, RESP, VAL, OUT_OF_SCOPE, currentStage,
} from '../../shared/domain.js';
import { readSeed } from './db.js';

const n = v => (v === undefined ? null : v);
const MAX_SNAPSHOTS = 60;
const UPSERT_CFG = 'INSERT INTO cfg (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value';
const UPSERT_DOC = 'INSERT INTO docs (key, body) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET body = excluded.body';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export class Store {
  constructor(db) {
    this.db = db;
    this.listeners = new Set();
  }

  /** Cria o conteúdo inicial na primeira execução (seguro com várias instâncias subindo juntas). */
  static async open(db) {
    const s = new Store(db);
    if (!(await db.get("SELECT key FROM cfg WHERE key = 'settings'"))) {
      await db.tx(async t => {
        const seed = readSeed();
        // Quem conseguir gravar 'settings' primeiro faz a carga; os outros saem sem fazer nada.
        const claimed = await t.get("INSERT INTO cfg (key, value) VALUES ('settings', ?) ON CONFLICT (key) DO NOTHING RETURNING key", [JSON.stringify(seed.state.cfg)]);
        if (!claimed) return;
        await s.replaceState(t, seed.state);
        await t.run(UPSERT_DOC, ['ata', seed.ata]);
        await t.run(UPSERT_DOC, ['transcricao', seed.transcricao]);
      });
    }
    return s;
  }

  // ---------- leitura ----------
  async meta(q = this.db) {
    const r = await q.get('SELECT MAX(id) AS rev, MAX(at) AS at FROM events');
    return { rev: (r?.rev || 0) + 1, updatedAt: r?.at || 0 };
  }

  async getState(q = this.db) {
    const [taskRows, subRows, logRows, etapas, acRows, pdRows, cfg, meta] = await Promise.all([
      q.all('SELECT * FROM tasks ORDER BY pos, id'),
      q.all('SELECT * FROM subtasks ORDER BY task_id, pos, id'),
      q.all('SELECT * FROM logs ORDER BY at DESC, id DESC'),
      q.all('SELECT * FROM etapas ORDER BY id'),
      q.all('SELECT * FROM ac ORDER BY id'),
      q.all('SELECT * FROM pd ORDER BY id'),
      this.cfg(q),
      this.meta(q),
    ]);
    const subs = new Map(), logs = new Map();
    for (const s of subRows) {
      if (!subs.has(s.task_id)) subs.set(s.task_id, []);
      subs.get(s.task_id).push({ id: s.id, t: s.t, ok: !!s.ok });
    }
    for (const l of logRows) {
      if (!logs.has(l.task_id)) logs.set(l.task_id, []);
      logs.get(l.task_id).push({ at: l.at, txt: l.txt, author: l.author });
    }
    return {
      ...meta,
      etapas: etapas.map(e => ({ id: e.id, n: e.n, s: e.s || '', e: e.e || '', v: e.v || '', val: e.val })),
      tasks: taskRows.map(r => ({
        id: r.id, tela: r.tela, tipo: r.tipo, imp: r.imp, urg: r.urg, etapa: r.etapa, t: r.t, d: r.d || '', ref: r.ref || '',
        status: r.status, resp: r.resp, due: r.due || '', openedAt: r.opened_at, respondedAt: r.responded_at,
        resolvedAt: r.resolved_at, pauseStart: r.pause_start, pausedMs: r.paused_ms || 0,
        sub: subs.get(r.id) || [], log: logs.get(r.id) || [],
      })),
      ac: acRows.map(a => ({ id: a.id, t: a.t, links: JSON.parse(a.links), ok: !!a.ok, at: a.at })),
      pd: pdRows.map(p => ({ id: p.id, q: p.q, c: p.c, links: JSON.parse(p.links), dec: p.dec, done: !!p.done })),
      cfg,
    };
  }

  async cfg(q = this.db) { return JSON.parse((await q.get("SELECT value FROM cfg WHERE key = 'settings'")).value); }
  async doc(key) { const r = await this.db.get('SELECT body FROM docs WHERE key = ?', [key]); return r ? r.body : null; }
  async feed(limit = 80) { return this.db.all('SELECT * FROM events ORDER BY id DESC LIMIT ?', [limit]); }
  async task(id, q = this.db) {
    const t = (await this.getState(q)).tasks.find(x => x.id === id);
    if (!t) throw new HttpError(404, 'Atividade não encontrada: ' + id);
    return t;
  }

  // ---------- escrita ----------
  async replaceState(t, S) {
    if (!S || !Array.isArray(S.tasks) || !Array.isArray(S.etapas) || !S.cfg?.sla) throw new HttpError(400, 'Formato de backup não reconhecido.');
    for (const tb of ['logs', 'subtasks', 'tasks', 'etapas', 'ac', 'pd']) await t.run(`DELETE FROM ${tb}`);
    for (const e of S.etapas) {
      await t.run('INSERT INTO etapas (id, n, s, e, v, val) VALUES (?, ?, ?, ?, ?, ?)', [e.id, e.n, e.s || '', e.e || '', e.v || '', e.val || 'pendente']);
    }
    let i = 0;
    for (const x of S.tasks) {
      await t.run(`INSERT INTO tasks (id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, due, opened_at, responded_at,
        resolved_at, pause_start, paused_ms, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        x.id, n(x.tela), n(x.tipo), +x.imp || 2, +x.urg || 2, +x.etapa || 0, x.t, x.d || '', x.ref || '',
        STATUS_KEYS.includes(x.status) ? x.status : 'backlog', n(x.resp), x.due || '', n(x.openedAt), n(x.respondedAt),
        n(x.resolvedAt), n(x.pauseStart), +x.pausedMs || 0, i++]);
      let j = 0;
      for (const s of x.sub || []) await t.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, ?, ?)', [x.id, s.t, s.ok ? 1 : 0, j++]);
      for (const l of [...(x.log || [])].reverse()) await t.run('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)', [x.id, l.at || Date.now(), l.txt, n(l.author)]);
    }
    for (const a of S.ac || []) await t.run('INSERT INTO ac (id, t, links, ok, at) VALUES (?, ?, ?, ?, ?)', [a.id, a.t, JSON.stringify(a.links || []), a.ok ? 1 : 0, n(a.at)]);
    for (const p of S.pd || []) await t.run('INSERT INTO pd (id, q, c, links, dec, done) VALUES (?, ?, ?, ?, ?, ?)', [p.id, p.q, p.c || '', JSON.stringify(p.links || []), p.dec || '', p.done ? 1 : 0]);
    await t.run(UPSERT_CFG, ['settings', JSON.stringify(S.cfg)]);
  }

  async mutate(label, author, fn, { kind = 'edit', taskId = null, snapshot = true } = {}) {
    const ev = await this.db.tx(async t => {
      if (snapshot) {
        await t.run('INSERT INTO snapshots (at, label, data) VALUES (?, ?, ?)', [Date.now(), label, JSON.stringify(await this.getState(t))]);
        await t.run('DELETE FROM snapshots WHERE id <= (SELECT MAX(id) FROM snapshots) - ?', [MAX_SNAPSHOTS]);
      }
      const result = await fn(t);
      const at = Date.now();
      const row = await t.get('INSERT INTO events (at, author, kind, task_id, txt) VALUES (?, ?, ?, ?, ?) RETURNING id', [at, n(author), kind, n(taskId), label]);
      return { result, rev: row.id + 1, at };
    });
    this.emit({ rev: ev.rev, at: ev.at, author, kind, taskId, txt: label });
    return ev.result;
  }

  emit(ev) { for (const l of this.listeners) l(ev); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  log(t, taskId, txt, author, at = Date.now()) {
    return t.run('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)', [taskId, at, txt, n(author)]);
  }

  writeTask(q, x) {
    return q.run(`UPDATE tasks SET tela = ?, tipo = ?, imp = ?, urg = ?, etapa = ?, t = ?, d = ?, ref = ?, status = ?, resp = ?, due = ?,
      opened_at = ?, responded_at = ?, resolved_at = ?, pause_start = ?, paused_ms = ? WHERE id = ?`, [
      x.tela, x.tipo, x.imp, x.urg, x.etapa, x.t, x.d, x.ref, x.status, x.resp, x.due, n(x.openedAt), n(x.respondedAt),
      n(x.resolvedAt), n(x.pauseStart), x.pausedMs || 0, x.id]);
  }

  // ---------- operações ----------
  async setStatus(id, status, author) {
    if (!STATUS_KEYS.includes(status)) throw new HttpError(400, 'Status inválido.');
    const t = await this.task(id);
    if (t.status === status) return;
    const cfg = await this.cfg();
    await this.mutate(`${id}: ${statusName(t.status)} → ${statusName(status)}`, author, async q => {
      const cur = await this.task(id, q);
      const txt = applyStatus(cur, status, cfg);
      if (!txt) return;
      await this.writeTask(q, cur);
      await this.log(q, id, txt, author);
    }, { kind: 'status', taskId: id });
  }

  async createTask(body, author) {
    const S = await this.getState();
    const now = Date.now();
    const etapa = Number.isInteger(body.etapa) ? body.etapa : currentStage(S.etapas).id;
    const ids = new Set(S.tasks.map(r => r.id));
    let i = 1; while (ids.has('N' + i)) i++;
    const id = 'N' + i;
    const title = String(body.t || 'Nova atividade').slice(0, 300);
    await this.mutate(`${id} criada: ${title}`, author, async q => {
      await q.run(`INSERT INTO tasks (id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, due, opened_at, paused_ms, pos)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'todo', ?, '', ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM tasks))`, [
        id, TELAS.includes(body.tela) ? body.tela : 'Gestão', TIPOS.includes(body.tipo) ? body.tipo : 'Requisição de mudança',
        clamp(body.imp, 2), clamp(body.urg, 2), etapa, title, String(body.d || ''),
        RESP[body.resp] ? body.resp : 'VC', now]);
      await this.log(q, id, 'Criada', author, now);
    }, { kind: 'create', taskId: id });
    return id;
  }

  async updateTask(id, body, author) {
    const t = await this.task(id);
    const changes = [];
    const set = (k, v, label) => { if (v !== undefined && v !== t[k]) { t[k] = v; if (label !== null) changes.push(label); } };
    if (typeof body.t === 'string' && body.t.trim()) set('t', body.t.trim().slice(0, 300), 'Título alterado');
    if (typeof body.d === 'string') set('d', body.d.slice(0, 10000), 'Descrição alterada');
    if (body.resp !== undefined && RESP[body.resp]) set('resp', body.resp, 'Responsável → ' + RESP[body.resp]);
    if (body.tipo !== undefined && TIPOS.includes(body.tipo)) set('tipo', body.tipo, 'Tipo → ' + body.tipo);
    if (body.tela !== undefined && TELAS.includes(body.tela)) set('tela', body.tela, 'Tela → ' + body.tela);
    if (body.due !== undefined && (body.due === '' || /^\d{4}-\d\d-\d\d$/.test(body.due))) set('due', body.due, 'Prazo próprio → ' + (body.due || 'nenhum'));
    if (body.etapa !== undefined && Number.isInteger(body.etapa) && body.etapa >= 0 && body.etapa <= OUT_OF_SCOPE) set('etapa', body.etapa, 'Etapa → ' + body.etapa);
    const pBefore = prio(t);
    if (body.imp !== undefined) set('imp', clamp(body.imp, t.imp), null);
    if (body.urg !== undefined) set('urg', clamp(body.urg, t.urg), null);
    if (prio(t) !== pBefore) changes.push('Prioridade recalculada: ' + prio(t));
    if (!changes.length) return;
    await this.mutate(`${id}: ${changes.join(' · ')}`, author, async q => {
      await this.writeTask(q, t);
      for (const c of changes) await this.log(q, id, c, author);
    }, { taskId: id });
  }

  async deleteTask(id, author) {
    const t = await this.task(id);
    await this.mutate(`${id} excluída: ${t.t}`, author, q => q.run('DELETE FROM tasks WHERE id = ?', [id]), { kind: 'delete', taskId: id });
  }

  async addSub(id, text, author) {
    await this.task(id);
    const v = String(text || '').trim().slice(0, 300);
    if (!v) throw new HttpError(400, 'Subtarefa vazia.');
    await this.mutate(`${id}: subtarefa adicionada`, author, async q => {
      await q.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM subtasks WHERE task_id = ?))', [id, v, id]);
      await this.log(q, id, 'Subtarefa: ' + v, author);
    }, { taskId: id });
  }

  async sub(id, sid) {
    const s = await this.db.get('SELECT * FROM subtasks WHERE id = ? AND task_id = ?', [sid, id]);
    if (!s) throw new HttpError(404, 'Subtarefa não encontrada.');
    return s;
  }

  async toggleSub(id, sid, ok, author) {
    const s = await this.sub(id, sid);
    await this.mutate(`${id}: subtarefa ${ok ? 'concluída' : 'reaberta'}`, author, async q => {
      await q.run('UPDATE subtasks SET ok = ? WHERE id = ?', [ok ? 1 : 0, sid]);
      await this.log(q, id, (ok ? 'Subtarefa concluída: ' : 'Subtarefa reaberta: ') + s.t, author);
    }, { taskId: id });
  }

  async deleteSub(id, sid, author) {
    const s = await this.sub(id, sid);
    await this.mutate(`${id}: subtarefa removida`, author, async q => {
      await q.run('DELETE FROM subtasks WHERE id = ?', [sid]);
      await this.log(q, id, 'Subtarefa removida: ' + s.t, author);
    }, { taskId: id });
  }

  async comment(id, text, author) {
    await this.task(id);
    const v = String(text || '').trim().slice(0, 2000);
    if (!v) throw new HttpError(400, 'Comentário vazio.');
    await this.mutate(`${id}: comentário — ${v.slice(0, 80)}`, author, q => this.log(q, id, 'Comentário: ' + v, author), { kind: 'comment', taskId: id });
  }

  async updateEtapa(id, body, author) {
    const e = await this.db.get('SELECT * FROM etapas WHERE id = ?', [id]);
    if (!e) throw new HttpError(404, 'Etapa não encontrada.');
    const next = { ...e };
    const parts = [];
    for (const k of ['s', 'e']) {
      if (body[k] !== undefined && (body[k] === '' || /^\d{4}-\d\d-\d\d$/.test(body[k]))) { next[k] = body[k]; parts.push((k === 's' ? 'início ' : 'entrega ') + (body[k] || '—')); }
    }
    if (body.val !== undefined && VAL.some(([k]) => k === body.val)) { next.val = body.val; parts.push('validação: ' + VAL.find(([k]) => k === body.val)[1]); }
    if (!parts.length) return;
    await this.mutate(`Etapa ${id}: ${parts.join(' · ')}`, author, q => q.run('UPDATE etapas SET s = ?, e = ?, val = ? WHERE id = ?', [next.s, next.e, next.val, id]), { kind: 'etapa' });
  }

  async startEtapa(id, author) {
    const S = await this.getState();
    const count = S.tasks.filter(t => t.etapa === id && t.status === 'backlog').length;
    if (!count) return 0;
    await this.mutate(`Etapa ${id} iniciada (${count} atividades para "A fazer")`, author, async q => {
      const cur = await this.getState(q);
      for (const t of cur.tasks.filter(x => x.etapa === id && x.status === 'backlog')) {
        const txt = applyStatus(t, 'todo', cur.cfg);
        await this.writeTask(q, t);
        await this.log(q, t.id, txt, author);
      }
    }, { kind: 'etapa' });
    return count;
  }

  async updateAc(id, ok, author) {
    const a = await this.db.get('SELECT * FROM ac WHERE id = ?', [id]);
    if (!a) throw new HttpError(404, 'Item de aceite não encontrado.');
    await this.mutate(`Aceite ${id} ${ok ? 'aprovado' : 'reaberto'}: ${a.t}`, author,
      q => q.run('UPDATE ac SET ok = ?, at = ? WHERE id = ?', [ok ? 1 : 0, ok ? Date.now() : null, id]), { kind: 'aceite' });
  }

  async updatePd(id, body, author) {
    const p = await this.db.get('SELECT * FROM pd WHERE id = ?', [id]);
    if (!p) throw new HttpError(404, 'Ponto em aberto não encontrado.');
    const dec = typeof body.dec === 'string' ? body.dec.slice(0, 4000) : p.dec;
    const done = body.done !== undefined ? (body.done ? 1 : 0) : p.done;
    const label = body.done !== undefined && done !== p.done ? `Ponto em aberto ${id} ${done ? 'resolvido' : 'reaberto'}` : `Ponto em aberto ${id}: decisão registrada`;
    await this.mutate(label, author, q => q.run('UPDATE pd SET dec = ?, done = ? WHERE id = ?', [dec, done, id]), { kind: 'pendencia' });
  }

  async updateCfg(body, author) {
    const c = await this.cfg();
    if (body.h0 !== undefined) { const v = parseInt(body.h0, 10); if (v >= 0 && v < 24) c.h0 = v; }
    if (body.h1 !== undefined) { const v = parseInt(body.h1, 10); if (v > 0 && v <= 24) c.h1 = v; }
    if (c.h1 <= c.h0) throw new HttpError(400, 'O fim do expediente precisa ser depois do início.');
    for (const p of ['P1', 'P2', 'P3', 'P4']) {
      const s = body.sla?.[p];
      if (!s) continue;
      if (+s.r > 0) c.sla[p].r = +s.r;
      if (+s.s > 0) c.sla[p].s = +s.s;
    }
    await this.mutate('Política de SLA alterada', author, q => q.run(UPSERT_CFG, ['settings', JSON.stringify(c)]), { kind: 'sla' });
  }

  async undo(author) {
    const snap = await this.db.get('SELECT id, label FROM snapshots ORDER BY id DESC LIMIT 1');
    if (!snap) throw new HttpError(409, 'Nada para desfazer.');
    await this.mutate(`Desfeito: ${snap.label}`, author, async q => {
      const row = await q.get('SELECT data FROM snapshots WHERE id = ?', [snap.id]);
      if (!row) throw new HttpError(409, 'Essa mudança já foi desfeita.');
      await this.replaceState(q, JSON.parse(row.data));
      await q.run('DELETE FROM snapshots WHERE id = ?', [snap.id]);
    }, { kind: 'undo', snapshot: false });
    return snap.label;
  }

  async importState(S, author) { await this.mutate('Backup importado', author, q => this.replaceState(q, S), { kind: 'import' }); }

  async reset(author) {
    const seed = readSeed();
    await this.mutate('Painel restaurado para o conteúdo original da ata', author, async q => {
      await this.replaceState(q, seed.state);
      await q.run(UPSERT_DOC, ['ata', seed.ata]);
      await q.run(UPSERT_DOC, ['transcricao', seed.transcricao]);
    }, { kind: 'import' });
  }
}

function clamp(v, d) { v = parseInt(v, 10); return v >= 1 && v <= 3 ? v : d; }
