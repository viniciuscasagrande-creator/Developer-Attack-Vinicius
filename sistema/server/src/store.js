// Camada de dados: lê e grava o estado do painel no SQLite.
// Toda mudança passa por mutate(): grava um snapshot (para desfazer), aplica a mudança numa transação,
// registra o evento no feed e incrementa a revisão, que é transmitida em tempo real aos navegadores.
import {
  applyStatus, prio, statusName, STATUS_KEYS, TIPOS, TELAS, RESP, VAL, OUT_OF_SCOPE, currentStage,
} from '../../shared/domain.js';
import { readSeed } from './db.js';

const n = v => (v === undefined ? null : v);
const MAX_SNAPSHOTS = 60;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export class Store {
  constructor(db) {
    this.db = db;
    this.listeners = new Set();
    const st = this.q('SELECT value FROM cfg WHERE key = ?');
    if (!st.get('settings')) this.replaceState(readSeed().state, null, { docs: true });
    const meta = st.get('meta');
    this.meta = meta ? JSON.parse(meta.value) : { rev: 1, updatedAt: Date.now() };
  }

  q(sql) { return this.db.prepare(sql); }

  // ---------- leitura ----------
  getState() {
    const db = this.db;
    const subs = new Map(), logs = new Map();
    for (const s of db.prepare('SELECT * FROM subtasks ORDER BY task_id, pos, id').all()) {
      if (!subs.has(s.task_id)) subs.set(s.task_id, []);
      subs.get(s.task_id).push({ id: s.id, t: s.t, ok: !!s.ok });
    }
    for (const l of db.prepare('SELECT * FROM logs ORDER BY at DESC, id DESC').all()) {
      if (!logs.has(l.task_id)) logs.set(l.task_id, []);
      logs.get(l.task_id).push({ at: l.at, txt: l.txt, author: l.author });
    }
    const tasks = db.prepare('SELECT * FROM tasks ORDER BY pos, id').all().map(r => ({
      id: r.id, tela: r.tela, tipo: r.tipo, imp: r.imp, urg: r.urg, etapa: r.etapa, t: r.t, d: r.d || '', ref: r.ref || '',
      status: r.status, resp: r.resp, due: r.due || '', openedAt: r.opened_at, respondedAt: r.responded_at,
      resolvedAt: r.resolved_at, pauseStart: r.pause_start, pausedMs: r.paused_ms,
      sub: subs.get(r.id) || [], log: logs.get(r.id) || [],
    }));
    return {
      rev: this.meta?.rev ?? 1,
      updatedAt: this.meta?.updatedAt ?? 0,
      etapas: db.prepare('SELECT * FROM etapas ORDER BY id').all().map(e => ({ ...e })),
      tasks,
      ac: db.prepare('SELECT * FROM ac ORDER BY id').all().map(a => ({ id: a.id, t: a.t, links: JSON.parse(a.links), ok: !!a.ok, at: a.at })),
      pd: db.prepare('SELECT * FROM pd ORDER BY id').all().map(p => ({ id: p.id, q: p.q, c: p.c, links: JSON.parse(p.links), dec: p.dec, done: !!p.done })),
      cfg: this.cfg(),
    };
  }

  cfg() { return JSON.parse(this.q("SELECT value FROM cfg WHERE key = 'settings'").get().value); }
  doc(key) { const r = this.q('SELECT text FROM docs WHERE key = ?').get(key); return r ? r.text : null; }
  feed(limit = 80) { return this.q('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(limit).map(e => ({ ...e })); }
  task(id) {
    const t = this.getState().tasks.find(x => x.id === id);
    if (!t) throw new HttpError(404, 'Atividade não encontrada: ' + id);
    return t;
  }

  // ---------- escrita ----------
  replaceState(S, author, { docs = false } = {}) {
    const db = this.db;
    if (!S || !Array.isArray(S.tasks) || !Array.isArray(S.etapas)) throw new HttpError(400, 'Formato de backup não reconhecido.');
    db.exec('DELETE FROM logs; DELETE FROM subtasks; DELETE FROM tasks; DELETE FROM etapas; DELETE FROM ac; DELETE FROM pd;');
    const ie = db.prepare('INSERT INTO etapas (id, n, s, e, v, val) VALUES (?, ?, ?, ?, ?, ?)');
    for (const e of S.etapas) ie.run(e.id, e.n, n(e.s) || '', n(e.e) || '', n(e.v) || '', e.val || 'pendente');
    const it = db.prepare(`INSERT INTO tasks (id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, due, opened_at, responded_at,
      resolved_at, pause_start, paused_ms, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const is = db.prepare('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, ?, ?)');
    const il = db.prepare('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)');
    S.tasks.forEach((t, i) => {
      it.run(t.id, n(t.tela), n(t.tipo), +t.imp || 2, +t.urg || 2, +t.etapa || 0, t.t, n(t.d) || '', n(t.ref) || '',
        STATUS_KEYS.includes(t.status) ? t.status : 'backlog', n(t.resp), n(t.due) || '', n(t.openedAt), n(t.respondedAt),
        n(t.resolvedAt), n(t.pauseStart), +t.pausedMs || 0, i);
      (t.sub || []).forEach((s, j) => is.run(t.id, s.t, s.ok ? 1 : 0, j));
      [...(t.log || [])].reverse().forEach(l => il.run(t.id, l.at || Date.now(), l.txt, n(l.author)));
    });
    const ia = db.prepare('INSERT INTO ac (id, t, links, ok, at) VALUES (?, ?, ?, ?, ?)');
    for (const a of S.ac || []) ia.run(a.id, a.t, JSON.stringify(a.links || []), a.ok ? 1 : 0, n(a.at));
    const ip = db.prepare('INSERT INTO pd (id, q, c, links, dec, done) VALUES (?, ?, ?, ?, ?, ?)');
    for (const p of S.pd || []) ip.run(p.id, p.q, n(p.c) || '', JSON.stringify(p.links || []), p.dec || '', p.done ? 1 : 0);
    db.prepare("INSERT OR REPLACE INTO cfg (key, value) VALUES ('settings', ?)").run(JSON.stringify(S.cfg));
    if (docs) {
      const seed = readSeed();
      const id = db.prepare('INSERT OR REPLACE INTO docs (key, text) VALUES (?, ?)');
      id.run('ata', seed.ata);
      id.run('transcricao', seed.transcricao);
    }
  }

  mutate(label, author, fn, { kind = 'edit', taskId = null, snapshot = true } = {}) {
    const db = this.db;
    db.exec('BEGIN');
    try {
      if (snapshot) {
        db.prepare('INSERT INTO snapshots (at, label, json) VALUES (?, ?, ?)').run(Date.now(), label, JSON.stringify(this.getState()));
        db.prepare('DELETE FROM snapshots WHERE id <= (SELECT MAX(id) FROM snapshots) - ?').run(MAX_SNAPSHOTS);
      }
      const result = fn();
      const now = Date.now();
      db.prepare('INSERT INTO events (at, author, kind, task_id, txt) VALUES (?, ?, ?, ?, ?)').run(now, n(author), kind, n(taskId), label);
      this.meta = { rev: (this.meta?.rev ?? 1) + 1, updatedAt: now };
      db.prepare("INSERT OR REPLACE INTO cfg (key, value) VALUES ('meta', ?)").run(JSON.stringify(this.meta));
      db.exec('COMMIT');
      this.emit({ rev: this.meta.rev, at: now, author, kind, taskId, txt: label });
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  emit(ev) { for (const l of this.listeners) l(ev); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  log(taskId, txt, author, at = Date.now()) {
    this.q('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)').run(taskId, at, txt, n(author));
  }

  writeTask(t) {
    this.q(`UPDATE tasks SET tela = ?, tipo = ?, imp = ?, urg = ?, etapa = ?, t = ?, d = ?, ref = ?, status = ?, resp = ?, due = ?,
      opened_at = ?, responded_at = ?, resolved_at = ?, pause_start = ?, paused_ms = ? WHERE id = ?`).run(
      t.tela, t.tipo, t.imp, t.urg, t.etapa, t.t, t.d, t.ref, t.status, t.resp, t.due, n(t.openedAt), n(t.respondedAt),
      n(t.resolvedAt), n(t.pauseStart), t.pausedMs || 0, t.id);
  }

  // ---------- operações ----------
  setStatus(id, status, author) {
    if (!STATUS_KEYS.includes(status)) throw new HttpError(400, 'Status inválido.');
    const t = this.task(id);
    if (t.status === status) return t;
    return this.mutate(`${id}: ${statusName(t.status)} → ${statusName(status)}`, author, () => {
      const txt = applyStatus(t, status, this.cfg());
      this.writeTask(t);
      this.log(id, txt, author);
    }, { kind: 'status', taskId: id });
  }

  createTask(body, author) {
    const S = this.getState();
    let i = 1; while (S.tasks.some(t => t.id === 'N' + i)) i++;
    const id = 'N' + i, now = Date.now();
    const etapa = Number.isInteger(body.etapa) ? body.etapa : currentStage(S.etapas).id;
    const t = {
      id, tela: TELAS.includes(body.tela) ? body.tela : 'Gestão', tipo: TIPOS.includes(body.tipo) ? body.tipo : 'Requisição de mudança',
      imp: clamp(body.imp, 2), urg: clamp(body.urg, 2), etapa, t: String(body.t || 'Nova atividade').slice(0, 300), d: String(body.d || ''),
      ref: '', status: 'todo', resp: RESP[body.resp] ? body.resp : 'VC', due: '', openedAt: now,
    };
    this.mutate(`${id} criada: ${t.t}`, author, () => {
      this.q(`INSERT INTO tasks (id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, due, opened_at, paused_ms, pos)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM tasks))`).run(
        t.id, t.tela, t.tipo, t.imp, t.urg, t.etapa, t.t, t.d, t.ref, t.status, t.resp, t.due, t.openedAt);
      this.log(id, 'Criada', author, now);
    }, { kind: 'create', taskId: id });
    return id;
  }

  updateTask(id, body, author) {
    const t = this.task(id);
    const changes = [];
    const set = (k, v, label) => { if (v !== undefined && v !== t[k]) { t[k] = v; if (label !== null) changes.push(label); } };
    if (typeof body.t === 'string' && body.t.trim()) set('t', body.t.trim().slice(0, 300), 'Título alterado');
    if (typeof body.d === 'string') set('d', body.d, 'Descrição alterada');
    if (body.resp !== undefined && RESP[body.resp]) set('resp', body.resp, 'Responsável → ' + RESP[body.resp]);
    if (body.tipo !== undefined && TIPOS.includes(body.tipo)) set('tipo', body.tipo, 'Tipo → ' + body.tipo);
    if (body.tela !== undefined && TELAS.includes(body.tela)) set('tela', body.tela, 'Tela → ' + body.tela);
    if (body.due !== undefined && (body.due === '' || /^\d{4}-\d\d-\d\d$/.test(body.due))) set('due', body.due, 'Prazo próprio → ' + (body.due || 'nenhum'));
    if (body.etapa !== undefined && Number.isInteger(body.etapa) && body.etapa >= 0 && body.etapa <= OUT_OF_SCOPE) set('etapa', body.etapa, 'Etapa → ' + body.etapa);
    const pBefore = prio(t);
    if (body.imp !== undefined) set('imp', clamp(body.imp, t.imp), null);
    if (body.urg !== undefined) set('urg', clamp(body.urg, t.urg), null);
    if (prio(t) !== pBefore) changes.push('Prioridade recalculada: ' + prio(t));
    const real = changes.filter(Boolean);
    if (!real.length) return t;
    this.mutate(`${id}: ${real.join(' · ')}`, author, () => {
      this.writeTask(t);
      for (const c of real) this.log(id, c, author);
    }, { taskId: id });
    return t;
  }

  deleteTask(id, author) {
    const t = this.task(id);
    this.mutate(`${id} excluída: ${t.t}`, author, () => this.q('DELETE FROM tasks WHERE id = ?').run(id), { kind: 'delete', taskId: id });
  }

  addSub(id, text, author) {
    this.task(id);
    const v = String(text || '').trim().slice(0, 300);
    if (!v) throw new HttpError(400, 'Subtarefa vazia.');
    this.mutate(`${id}: subtarefa adicionada`, author, () => {
      this.q('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM subtasks WHERE task_id = ?))').run(id, v, id);
      this.log(id, 'Subtarefa: ' + v, author);
    }, { taskId: id });
  }

  toggleSub(id, sid, ok, author) {
    const s = this.q('SELECT * FROM subtasks WHERE id = ? AND task_id = ?').get(sid, id);
    if (!s) throw new HttpError(404, 'Subtarefa não encontrada.');
    this.mutate(`${id}: subtarefa ${ok ? 'concluída' : 'reaberta'}`, author, () => {
      this.q('UPDATE subtasks SET ok = ? WHERE id = ?').run(ok ? 1 : 0, sid);
      this.log(id, (ok ? 'Subtarefa concluída: ' : 'Subtarefa reaberta: ') + s.t, author);
    }, { taskId: id });
  }

  deleteSub(id, sid, author) {
    const s = this.q('SELECT * FROM subtasks WHERE id = ? AND task_id = ?').get(sid, id);
    if (!s) throw new HttpError(404, 'Subtarefa não encontrada.');
    this.mutate(`${id}: subtarefa removida`, author, () => {
      this.q('DELETE FROM subtasks WHERE id = ?').run(sid);
      this.log(id, 'Subtarefa removida: ' + s.t, author);
    }, { taskId: id });
  }

  comment(id, text, author) {
    this.task(id);
    const v = String(text || '').trim().slice(0, 2000);
    if (!v) throw new HttpError(400, 'Comentário vazio.');
    this.mutate(`${id}: comentário — ${v.slice(0, 80)}`, author, () => this.log(id, 'Comentário: ' + v, author), { kind: 'comment', taskId: id });
  }

  updateEtapa(id, body, author) {
    const e = this.q('SELECT * FROM etapas WHERE id = ?').get(id);
    if (!e) throw new HttpError(404, 'Etapa não encontrada.');
    const next = { ...e };
    const parts = [];
    for (const k of ['s', 'e']) if (body[k] !== undefined && (body[k] === '' || /^\d{4}-\d\d-\d\d$/.test(body[k]))) { next[k] = body[k]; parts.push((k === 's' ? 'início ' : 'entrega ') + (body[k] || '—')); }
    if (body.val !== undefined && VAL.some(([k]) => k === body.val)) { next.val = body.val; parts.push('validação: ' + VAL.find(([k]) => k === body.val)[1]); }
    if (!parts.length) return;
    this.mutate(`Etapa ${id}: ${parts.join(' · ')}`, author, () => {
      this.q('UPDATE etapas SET s = ?, e = ?, val = ? WHERE id = ?').run(next.s, next.e, next.val, id);
    }, { kind: 'etapa' });
  }

  startEtapa(id, author) {
    const S = this.getState(), cfg = S.cfg;
    const list = S.tasks.filter(t => t.etapa === id && t.status === 'backlog');
    if (!list.length) return 0;
    this.mutate(`Etapa ${id} iniciada (${list.length} atividades para "A fazer")`, author, () => {
      for (const t of list) { const txt = applyStatus(t, 'todo', cfg); this.writeTask(t); this.log(t.id, txt, author); }
    }, { kind: 'etapa' });
    return list.length;
  }

  updateAc(id, ok, author) {
    const a = this.q('SELECT * FROM ac WHERE id = ?').get(id);
    if (!a) throw new HttpError(404, 'Item de aceite não encontrado.');
    this.mutate(`Aceite ${id} ${ok ? 'aprovado' : 'reaberto'}: ${a.t}`, author, () => {
      this.q('UPDATE ac SET ok = ?, at = ? WHERE id = ?').run(ok ? 1 : 0, ok ? Date.now() : null, id);
    }, { kind: 'aceite' });
  }

  updatePd(id, body, author) {
    const p = this.q('SELECT * FROM pd WHERE id = ?').get(id);
    if (!p) throw new HttpError(404, 'Ponto em aberto não encontrado.');
    const dec = typeof body.dec === 'string' ? body.dec.slice(0, 4000) : p.dec;
    const done = body.done !== undefined ? (body.done ? 1 : 0) : p.done;
    const label = body.done !== undefined && done !== p.done
      ? `Ponto em aberto ${id} ${done ? 'resolvido' : 'reaberto'}`
      : `Ponto em aberto ${id}: decisão registrada`;
    this.mutate(label, author, () => this.q('UPDATE pd SET dec = ?, done = ? WHERE id = ?').run(dec, done, id), { kind: 'pendencia' });
  }

  updateCfg(body, author) {
    const c = this.cfg();
    if (body.h0 !== undefined) { const v = parseInt(body.h0, 10); if (v >= 0 && v < 24) c.h0 = v; }
    if (body.h1 !== undefined) { const v = parseInt(body.h1, 10); if (v > 0 && v <= 24) c.h1 = v; }
    if (c.h1 <= c.h0) throw new HttpError(400, 'O fim do expediente precisa ser depois do início.');
    for (const p of ['P1', 'P2', 'P3', 'P4']) {
      const s = body.sla?.[p];
      if (!s) continue;
      if (+s.r > 0) c.sla[p].r = +s.r;
      if (+s.s > 0) c.sla[p].s = +s.s;
    }
    this.mutate('Política de SLA alterada', author, () => {
      this.q("UPDATE cfg SET value = ? WHERE key = 'settings'").run(JSON.stringify(c));
    }, { kind: 'sla' });
  }

  undo(author) {
    const snap = this.q('SELECT * FROM snapshots ORDER BY id DESC LIMIT 1').get();
    if (!snap) throw new HttpError(409, 'Nada para desfazer.');
    this.mutate(`Desfeito: ${snap.label}`, author, () => {
      this.replaceState(JSON.parse(snap.json));
      this.q('DELETE FROM snapshots WHERE id = ?').run(snap.id);
    }, { kind: 'undo', snapshot: false });
    return snap.label;
  }

  importState(S, author) { this.mutate('Backup importado', author, () => this.replaceState(S), { kind: 'import' }); }
  reset(author) { this.mutate('Painel restaurado para o conteúdo original da ata', author, () => this.replaceState(readSeed().state, null, { docs: true }), { kind: 'import' }); }
}

function clamp(v, d) { v = parseInt(v, 10); return v >= 1 && v <= 3 ? v : d; }
