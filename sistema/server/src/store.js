// Camada de dados (SQLite ou Postgres, mesma lógica) — v2, estilo ClickUp:
// espaços → pastas → listas (status próprios), tarefas completas, pessoas, notificações, páginas.
// Toda mudança passa por mutate(): snapshot (desfazer) → transação → evento no feed. rev = id do último evento.
import { randomBytes } from 'node:crypto';
import { sendMail, notificationMail } from './mail.js';
import { devcentralApi } from './devcentral.js';
import {
  applyStatus, prio, statusOf, statusesOf, TIPOS, VAL, OUT_OF_SCOPE, PRIO_IMPURG, DEFAULT_STATUSES, RADAR_STATUSES, currentStage, wall,
} from '../../shared/domain.js';
import { migrate, upgradeState, userColor } from './schema.js';
import { cleanDoc, REPORT_STATUS, FORMAT } from '../../shared/reportdoc.js';

const n = v => (v === undefined ? null : v);
const MAX_SNAPSHOTS = 40;
const ROLES = ['admin', 'member', 'guest', 'viewer'];
export const RESTRICTED = ['guest', 'viewer']; // só veem os espaços liberados (space_members)
const MAX_FILE = 4 * 1024 * 1024;
const MAX_REPORT_VERSIONS = 40;
const UPSERT_CFG = 'INSERT INTO cfg (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value';
// Sinal interno para desfazer uma transação quando outra instância já fez o trabalho.
const ALREADY = Symbol('already');
const SEQ_BUMP = "INSERT INTO cfg (key, value) VALUES (?, '1') ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(cfg.value AS INTEGER) + 1 AS TEXT) RETURNING value";
const DAY = /^\d{4}-\d\d-\d\d$/;
const FIELD_TYPES = ['text', 'number', 'date', 'select', 'checkbox', 'url', 'money'];
const TAG_COLORS = ['#1d7bff', '#19b46a', '#e0a020', '#7a3cf0', '#d92d4a', '#0aa5a5', '#c2338a', '#5d6370'];
const VIEW_KINDS = ['lista', 'quadro', 'calendario', 'tabela', 'cronograma'];

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = msg => new HttpError(400, msg);
const notFound = msg => new HttpError(404, msg);
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const int = v => (v === null || v === undefined || v === '' ? null : Number.isFinite(+v) ? Math.trunc(+v) : null);

export class Store {
  constructor(db, { mailer = sendMail, devcentral = devcentralApi() } = {}) { this.db = db; this.listeners = new Set(); this.mailer = mailer; this.devcentral = devcentral; }

  static async open(db, opts) {
    const s = new Store(db, opts);
    await migrate(db, s);
    return s;
  }

  // ======================= leitura =======================
  async meta(q = this.db) {
    const r = await q.get('SELECT MAX(id) AS rev, MAX(at) AS at FROM events');
    return { rev: (r?.rev || 0) + 1, updatedAt: r?.at || 0 };
  }
  async cfg(q = this.db) { return JSON.parse((await q.get("SELECT value FROM cfg WHERE key = 'settings'")).value); }

  /** Estado completo do espaço de trabalho (sem senhas, sem conteúdo de anexos e páginas). */
  async getState(q = this.db, { forUser = null, role = null } = {}) {
    const [tasks, subs, logs, asg, ttags, fvals, deps, times, atts, spaces, folders, lists, stages, tags, fields, views, ac, pd, pages, users, cfg, meta] = await Promise.all([
      q.all('SELECT * FROM tasks ORDER BY pos, id'),
      q.all('SELECT * FROM subtasks ORDER BY task_id, pos, id'),
      q.all('SELECT * FROM logs ORDER BY at DESC, id DESC'),
      q.all('SELECT * FROM task_assignees'),
      q.all('SELECT * FROM task_tags'),
      q.all('SELECT * FROM field_values'),
      q.all('SELECT * FROM task_deps'),
      q.all('SELECT * FROM time_entries ORDER BY start_at'),
      q.all('SELECT id, task_id, name, mime, size, user_name, at FROM attachments ORDER BY at'),
      q.all('SELECT * FROM spaces ORDER BY pos, id'),
      q.all('SELECT * FROM folders ORDER BY pos, id'),
      q.all('SELECT * FROM lists ORDER BY pos, id'),
      q.all('SELECT * FROM stages ORDER BY list_id, num'),
      q.all('SELECT * FROM tags ORDER BY name'),
      q.all('SELECT * FROM fields ORDER BY list_id, pos, id'),
      q.all('SELECT * FROM views ORDER BY pos, id'),
      q.all('SELECT * FROM ac ORDER BY id'),
      q.all('SELECT * FROM pd ORDER BY id'),
      q.all('SELECT id, space_id, title, updated_at, updated_by, pos FROM pages ORDER BY pos, id'),
      q.all('SELECT id, name, email, role, color, active, pass_hash, invite_only, notify_email FROM users ORDER BY id'),
      this.cfg(q),
      this.meta(q),
    ]);
    const group = (rows, key = 'task_id') => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };
    const gS = group(subs), gL = group(logs), gA = group(asg), gT = group(ttags), gF = group(fvals), gD = group(deps), gTi = group(times), gAt = group(atts);
    const out = {
      v: 2, ...meta,
      users: users.map(u => ({ id: u.id, name: u.name, email: u.email || '', role: u.role, color: u.color, active: !!u.active, hasLogin: !!u.pass_hash, inviteOnly: !!u.invite_only, notifyEmail: !!u.notify_email })),
      spaces: spaces.map(s => ({ id: s.id, name: s.name, color: s.color, pos: s.pos })),
      folders: folders.map(f => ({ id: f.id, space_id: f.space_id, name: f.name, pos: f.pos })),
      lists: lists.map(l => ({ id: l.id, space_id: l.space_id, folder_id: l.folder_id, name: l.name, pos: l.pos, statuses: JSON.parse(l.statuses), kind: l.kind, settings: JSON.parse(l.settings || '{}') })),
      stages: stages.map(e => ({ id: e.id, list_id: e.list_id, num: e.num, n: e.n, s: e.s || '', e: e.e || '', v: e.v || '', val: e.val })),
      tags: tags.map(t => ({ id: t.id, space_id: t.space_id, name: t.name, color: t.color })),
      fields: fields.map(f => ({ id: f.id, list_id: f.list_id, name: f.name, type: f.type, options: JSON.parse(f.options || '[]'), pos: f.pos })),
      views: views.map(v => ({ id: v.id, list_id: v.list_id, name: v.name, kind: v.kind, config: JSON.parse(v.config || '{}'), pos: v.pos })),
      pages,
      tasks: tasks.map(r => ({
        id: r.id, list_id: r.list_id, parent_id: r.parent_id, tela: r.tela, tipo: r.tipo, imp: r.imp, urg: r.urg, etapa: r.etapa,
        t: r.t, d: r.d || '', ref: r.ref || '', status: r.status, resp: r.resp, start: r.start_date || '', due: r.due || '',
        recur: r.recur ? JSON.parse(r.recur) : null,
        openedAt: r.opened_at, respondedAt: r.responded_at, resolvedAt: r.resolved_at, pauseStart: r.pause_start, pausedMs: r.paused_ms || 0,
        created_at: r.created_at, creator: r.creator, pos: r.pos,
        sub: (gS.get(r.id) || []).map(s => ({ id: s.id, t: s.t, ok: !!s.ok })),
        log: (gL.get(r.id) || []).map(l => ({ at: l.at, txt: l.txt, author: l.author })),
        assignees: (gA.get(r.id) || []).map(a => a.user_id),
        tags: (gT.get(r.id) || []).map(a => a.tag_id),
        fields: Object.fromEntries((gF.get(r.id) || []).map(f => [f.field_id, f.value])),
        deps: (gD.get(r.id) || []).map(d => d.depends_on),
        time: (gTi.get(r.id) || []).map(e => ({ id: e.id, user_id: e.user_id, start: e.start_at, end: e.end_at, note: e.note || '' })),
        attachments: (gAt.get(r.id) || []).map(a => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, by: a.user_name, at: a.at })),
      })),
      ac: ac.map(a => ({ id: a.id, list_id: a.list_id, t: a.t, links: JSON.parse(a.links), ok: !!a.ok, at: a.at })),
      pd: pd.map(p => ({ id: p.id, list_id: p.list_id, q: p.q, c: p.c, links: JSON.parse(p.links), dec: p.dec, done: !!p.done })),
      cfg,
    };
    if (RESTRICTED.includes(role)) {
      // Convidado: só os projetos liberados para ele, sem e-mail dos outros.
      const sp = await this.allowedSpaces({ id: forUser, role });
      const ls = new Set(out.lists.filter(l => sp.has(+l.space_id)).map(l => l.id));
      out.spaces = out.spaces.filter(s => sp.has(+s.id));
      out.folders = out.folders.filter(f => sp.has(+f.space_id));
      out.lists = out.lists.filter(l => ls.has(l.id));
      out.tags = out.tags.filter(t => sp.has(+t.space_id));
      out.pages = out.pages.filter(p => sp.has(+p.space_id));
      for (const k of ['stages', 'fields', 'views', 'ac', 'pd', 'tasks']) out[k] = out[k].filter(x => ls.has(x.list_id));
      out.users = out.users.map(u => (u.id === forUser ? u : { ...u, email: '' }));
    } else if (forUser) {
      out.access = {};
      for (const r of await q.all('SELECT space_id, user_id FROM space_members')) (out.access[r.user_id] ||= []).push(+r.space_id);
      // DevCentral: espaço de operações e vínculo espaço → projeto (só administrador e membro).
      const dc = await q.get("SELECT value FROM cfg WHERE key = 'devcentral'");
      const dl = await q.get("SELECT value FROM cfg WHERE key = 'devcentral_links'");
      out.devcentral = { ...(dc ? JSON.parse(dc.value) : {}), links: dl ? JSON.parse(dl.value) : {} };
    }
    // Torre de Controle: tratamento dos alertas (aberto/em tratamento/encerrado + histórico), só dos espaços visíveis.
    const ta = await this.towerAlerts(q), vis = new Set(out.spaces.map(s => +s.id));
    out.tower = { alerts: Object.fromEntries(Object.entries(ta).filter(([k]) => vis.has(+k.split('|')[0]))) };
    if (forUser) {
      out.notifications = (await q.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 200', [forUser]))
        .map(x => ({ id: x.id, at: x.at, kind: x.kind, task_id: x.task_id, txt: x.txt, actor: x.actor, read: !!x.read }));
      // Solicitações: o administrador vê todas; os demais, só as próprias.
      out.requests = (await (role === 'admin'
        ? q.all('SELECT * FROM requests ORDER BY id DESC LIMIT 300')
        : q.all('SELECT * FROM requests WHERE requester_id = ? ORDER BY id DESC LIMIT 300', [forUser])))
        .map(r => ({ id: r.id, title: r.title, body: r.body, list_id: r.list_id, requester_id: r.requester_id, status: r.status, reply: r.reply,
          task_id: r.task_id, created_at: r.created_at, decided_at: r.decided_at, decided_by: r.decided_by, source: r.source || null }));
    }
    return out;
  }

  /** Lê o formato v1 (antes da migração). */
  async readLegacyState(q) {
    const [tasks, subs, logs, etapas, ac, pd] = await Promise.all([
      q.all('SELECT * FROM tasks ORDER BY pos, id'), q.all('SELECT * FROM subtasks ORDER BY task_id, pos, id'),
      q.all('SELECT * FROM logs ORDER BY at DESC, id DESC'), q.all('SELECT * FROM etapas ORDER BY id'),
      q.all('SELECT * FROM ac ORDER BY id'), q.all('SELECT * FROM pd ORDER BY id'),
    ]);
    const cfg = JSON.parse((await q.get("SELECT value FROM cfg WHERE key = 'settings'")).value);
    return {
      etapas: etapas.map(e => ({ id: e.id, n: e.n, s: e.s, e: e.e, v: e.v, val: e.val })),
      tasks: tasks.map(r => ({
        id: r.id, tela: r.tela, tipo: r.tipo, imp: r.imp, urg: r.urg, etapa: r.etapa, t: r.t, d: r.d || '', ref: r.ref || '', status: r.status,
        resp: r.resp, due: r.due || '', openedAt: r.opened_at, respondedAt: r.responded_at, resolvedAt: r.resolved_at, pauseStart: r.pause_start,
        pausedMs: r.paused_ms || 0,
        sub: subs.filter(s => s.task_id === r.id).map(s => ({ t: s.t, ok: !!s.ok })),
        log: logs.filter(l => l.task_id === r.id).map(l => ({ at: l.at, txt: l.txt, author: l.author })),
      })),
      ac: ac.map(a => ({ id: a.id, t: a.t, links: JSON.parse(a.links), ok: !!a.ok, at: a.at })),
      pd: pd.map(p => ({ id: p.id, q: p.q, c: p.c, links: JSON.parse(p.links), dec: p.dec, done: !!p.done })),
      cfg,
    };
  }

  async feed(limit = 80, user = null) {
    const allowed = await this.allowedSpaces(user);
    if (!allowed) return this.db.all('SELECT * FROM events ORDER BY id DESC LIMIT ?', [limit]);
    // Convidado: só eventos de tarefas dos projetos liberados.
    const rows = await this.db.all('SELECT e.*, l.space_id FROM events e JOIN tasks t ON t.id = e.task_id JOIN lists l ON l.id = t.list_id ORDER BY e.id DESC LIMIT ?', [limit * 4]);
    return rows.filter(r => allowed.has(r.space_id)).slice(0, limit).map(({ space_id, ...e }) => e);
  }

  // ======================= integração DevCentral =======================
  /** Lista "Alertas" do espaço "DevCentral · Operações" (só do administrador); cria na primeira vez. */
  async devcentralList(author) {
    const row = await this.db.get("SELECT value FROM cfg WHERE key = 'devcentral'");
    if (row) {
      const c = JSON.parse(row.value);
      if (await this.db.get('SELECT id FROM lists WHERE id = ?', [c.list_id])) return c.list_id;
    }
    const statuses = [
      { k: 'todo', n: 'Novo alerta', c: '#d92d4a', type: 'open' },
      { k: 'doing', n: 'Investigando', c: '#1d7bff', type: 'active' },
      { k: 'review', n: 'Recuperado · validar', c: '#e0a020', type: 'pause' },
      { k: 'done', n: 'Concluído', c: '#11804a', type: 'done' },
    ];
    let lid;
    await this.mutate('Espaço DevCentral · Operações criado', author, async q => {
      // Trava (linha em cfg) para dois alertas simultâneos não criarem dois espaços; depois confere de novo.
      await q.run(UPSERT_CFG, ['devcentral_lock', String(Date.now())]);
      const again = await q.get("SELECT value FROM cfg WHERE key = 'devcentral'");
      if (again) {
        const c = JSON.parse(again.value);
        if (await q.get('SELECT id FROM lists WHERE id = ?', [c.list_id])) { lid = c.list_id; throw ALREADY; }
      }
      const sid = (await q.get("INSERT INTO spaces (name, color, pos) VALUES ('DevCentral · Operações', '#19b46a', (SELECT COALESCE(MAX(pos), 0) + 1 FROM spaces)) RETURNING id")).id;
      lid = (await q.get(`INSERT INTO lists (space_id, folder_id, name, pos, statuses, kind, settings) VALUES (?, NULL, 'Alertas', 0, ?, 'simple', ?) RETURNING id`,
        [sid, JSON.stringify(statuses), JSON.stringify({ sla: true })])).id;
      await q.run('INSERT INTO cfg (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', ['devcentral', JSON.stringify({ space_id: sid, list_id: lid })]);
    }, { kind: 'workspace', snapshot: false }).catch(e => { if (e !== ALREADY) throw e; });
    return lid;
  }

  /**
   * Alerta do DevCentral → tarefa. Idempotente pelo id do alerta:
   * novo e ativo cria a tarefa (P1 crítico, P2 aviso); recuperado comenta e manda para validação;
   * ativo de novo comenta e reabre.
   */
  async ingestDevcentralAlert(a = {}) {
    const author = 'DevCentral';
    const id = str(a.id, 200); if (!id) throw bad('Alerta sem id.');
    const state = a.state === 'recovered' ? 'recovered' : 'active';
    const title = str(a.title, 220) || 'Alerta operacional';
    const proj = str(a.project_name, 80);
    const evidence = str(a.evidence, 3000);
    const url = /^https:\/\//.test(String(a.url || '')) ? str(a.url, 500) : '';
    const link = await this.db.get('SELECT task_id FROM external_links WHERE source = ? AND external_id = ?', ['devcentral', id]);
    const task = link ? await this.db.get('SELECT id, status, list_id FROM tasks WHERE id = ?', [link.task_id]) : null;

    if (!task) {
      if (state === 'recovered') return { task: null, action: 'ignored' };
      const listId = await this.devcentralList(author);
      const admins = (await this.db.all("SELECT id FROM users WHERE role = 'admin' AND active = 1")).map(u => u.id);
      const sev = a.severity === 'critical' ? 'Crítico' : 'Aviso';
      const d = [`**Projeto:** ${proj || '—'}`, `**Gravidade:** ${sev}`, evidence && `**Evidência:** ${evidence}`, url && `[Abrir no DevCentral](${url})`,
        `_Criada automaticamente pelo DevCentral (alerta ${id})._`].filter(Boolean).join('\n\n');
      // Sem responsáveis até o vínculo entrar: se outra entrega do mesmo alerta vencer, ninguém é avisado à toa.
      const tid = await this.createTask({ t: `${proj ? `[${proj}] ` : ''}${title}`, d, list_id: listId, priority: a.severity === 'critical' ? 'P1' : 'P2', tipo: 'Incidente', assignees: [] }, author);
      // Reenvio simultâneo do mesmo alerta: só um vínculo entra; o outro desfaz a tarefa criada e devolve a vencedora.
      let winner = null;
      await this.mutate(`${tid}: alerta do DevCentral`, author, async q => {
        const ins = await q.get('INSERT INTO external_links (source, external_id, task_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (source, external_id) DO NOTHING RETURNING task_id', ['devcentral', id, tid, Date.now()]);
        if (!ins) { winner = (await q.get('SELECT task_id FROM external_links WHERE source = ? AND external_id = ?', ['devcentral', id])).task_id; throw ALREADY; }
        for (const u of admins) await q.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [tid, u]);
        await this.notify(q, tid, 'assign', `🚨 DevCentral${proj ? ` · ${proj}` : ''}: ${title}`, author);
      }, { kind: 'edit', taskId: tid, snapshot: false }).catch(e => { if (e !== ALREADY) throw e; });
      if (winner) { await this.deleteTask(tid, author, { snapshot: false }); return { task: winner, action: 'unchanged' }; }
      return { task: tid, action: 'created' };
    }

    const list = await this.list(task.list_id);
    const type = statusOf(list, task.status)?.type;
    if (state === 'recovered') {
      await this.comment(task.id, `✅ DevCentral: alerta recuperado.${evidence ? ` ${evidence.slice(0, 500)}` : ''}`, author);
      const target = statusesOf(list).find(s => s.type === 'pause');
      if (target && type !== 'done' && task.status !== target.k) await this.setStatus(task.id, target.k, author);
      return { task: task.id, action: 'recovered' };
    }
    // Reenvio do mesmo alerta com a tarefa ainda aberta: nada a fazer.
    if (type !== 'done' && type !== 'pause') return { task: task.id, action: 'unchanged' };
    await this.comment(task.id, `🚨 DevCentral: o alerta voltou a ocorrer.${evidence ? ` ${evidence.slice(0, 500)}` : ''}`, author);
    const open = statusesOf(list).find(s => s.type === 'open');
    if (open) await this.setStatus(task.id, open.k, author);
    return { task: task.id, action: 'reopened' };
  }

  /** Proposta de manutenção do DevCentral → solicitação na Caixa do administrador (sem duplicar). */
  async ingestDevcentralProposal(p = {}) {
    const author = 'DevCentral';
    const id = str(p.id, 200); if (!id) throw bad('Proposta sem id.');
    const old = await this.db.get("SELECT id FROM requests WHERE source = 'devcentral' AND external_id = ?", [id]);
    if (old) return { request: old.id, action: 'unchanged' };
    const listId = await this.devcentralList(author);
    const proj = str(p.project_name, 80);
    const title = `${proj ? `[${proj}] ` : ''}Manutenção: ${str(p.title, 200) || 'proposta'}`;
    const repo = /^https:\/\//.test(String(p.repo_url || '')) ? str(p.repo_url, 300) : '';
    const body = [`**Proposta de manutenção do DevCentral**`, `**Projeto:** ${proj || '—'}`,
      `**Branch:** \`${str(p.head, 130)}\` → \`${str(p.base, 130)}\``, repo && `**Repositório:** ${repo}`, str(p.body, 6000),
      `_Aceitar aprova a proposta no DevCentral e abre o pull request (draft) da branch. Recusar descarta._`].filter(Boolean).join('\n\n');
    let rid;
    await this.mutate(`Proposta do DevCentral: ${title}`, author, async q => {
      rid = (await q.get('INSERT INTO requests (title, body, list_id, requester_id, status, created_at, source, external_id) VALUES (?, ?, ?, 0, ?, ?, ?, ?) RETURNING id',
        [title.slice(0, 300), body.slice(0, 20000), listId, 'pending', Date.now(), 'devcentral', id])).id;
      for (const a of await q.all("SELECT id FROM users WHERE role = 'admin' AND active = 1"))
        await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [a.id, Date.now(), 'request', null, `🔧 DevCentral propôs uma manutenção: ${title}`, author]);
    }, { kind: 'request', snapshot: false });
    return { request: rid, action: 'created' };
  }

  /** Busca no DevCentral as propostas pendentes (as que não chegaram pelo aviso automático). */
  async syncDevcentral() {
    const { proposals = [] } = await this.devcentral('GET', '/api/central?resource=proposals');
    let created = 0;
    for (const p of proposals) if ((await this.ingestDevcentralProposal(p)).action === 'created') created++;
    return { proposals: proposals.length, created };
  }

  /** Projetos do DevCentral com deploy, último commit e alertas ativos. */
  async devcentralProjects() {
    const { projects = [] } = await this.devcentral('GET', '/api/central?resource=projects');
    return projects;
  }

  /** Liga (ou desliga, com projectId vazio) um espaço da Central a um projeto do DevCentral. */
  async setSpaceDevcentral(spaceId, projectId, author) {
    if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [int(spaceId)]))) throw notFound('Espaço não encontrado.');
    const row = await this.db.get("SELECT value FROM cfg WHERE key = 'devcentral_links'");
    const links = row ? JSON.parse(row.value) : {};
    const pid = str(projectId, 200);
    if (pid) links[int(spaceId)] = pid; else delete links[int(spaceId)];
    await this.mutate(pid ? 'Espaço ligado a um projeto do DevCentral' : 'Espaço desligado do DevCentral', author,
      q => q.run(UPSERT_CFG, ['devcentral_links', JSON.stringify(links)]), { kind: 'workspace', snapshot: false });
  }

  /** Traz as tarefas do DevCentral para a lista "Tarefas do DevCentral" (sem duplicar; pode rodar de novo). */
  async importDevcentralTasks(author) {
    const { tasks = [] } = await this.devcentral('GET', '/api/central?resource=tasks');
    await this.devcentralList(author);
    const c = JSON.parse((await this.db.get("SELECT value FROM cfg WHERE key = 'devcentral'")).value);
    let listId = c.tasks_list_id && (await this.db.get('SELECT id FROM lists WHERE id = ?', [c.tasks_list_id])) ? c.tasks_list_id : null;
    if (!listId) {
      listId = await this.createList({ space_id: c.space_id, name: 'Tarefas do DevCentral' }, author);
      await this.db.run(UPSERT_CFG, ['devcentral', JSON.stringify({ ...c, tasks_list_id: listId })]);
    }
    const list = await this.list(listId);
    const sts = statusesOf(list);
    const byType = type => (sts.find(s => s.type === type) || sts[0]).k;
    const PR = { high: 'P2', medium: 'P3', low: 'P4' };
    const me = await this.userByName(author);
    let created = 0, skipped = 0;
    for (const t of tasks) {
      const ext = str(t.id, 200);
      if (!ext || await this.db.get("SELECT task_id FROM external_links WHERE source = 'devcentral-task' AND external_id = ?", [ext])) { skipped++; continue; }
      const proj = str(t.projectName, 80);
      const d = [proj && `**Projeto:** ${proj}`, str(t.notes, 15000), t.issueUrl && /^https:\/\//.test(t.issueUrl) && `**Issue:** ${str(t.issueUrl, 500)}`,
        t.assignee && t.assignee !== 'Admin' && `**Responsável no DevCentral:** ${str(t.assignee, 80)}`,
        `_Importada do DevCentral (tarefa ${ext})._`].filter(Boolean).join('\n\n');
      const status = t.status === 'done' ? byType('done') : t.status === 'in_progress' ? byType('active') : byType('open');
      const tid = await this.createTask({ t: `${proj && proj !== 'Geral' ? `[${proj}] ` : ''}${str(t.title, 260)}`, d, list_id: listId, status,
        priority: PR[t.priority] || 'P3', due: DAY.test(t.dueDate || '') ? t.dueDate : '', assignees: me ? [me.id] : [] }, author);
      await this.mutate(`${tid}: importada do DevCentral`, author, async q => {
        await q.run('INSERT INTO external_links (source, external_id, task_id, created_at) VALUES (?, ?, ?, ?)', ['devcentral-task', ext, tid, Date.now()]);
        let pos = 0;
        for (const it of Array.isArray(t.checklist) ? t.checklist.slice(0, 100) : []) {
          const txt = str(it?.text, 300); if (!txt) continue;
          await q.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, ?, ?)', [tid, txt, it.done ? 1 : 0, pos++]);
        }
      }, { kind: 'edit', taskId: tid, snapshot: false });
      created++;
    }
    return { total: tasks.length, created, skipped, list_id: listId };
  }

  /**
   * Importa tarefas extraídas de um documento (Word, PDF, Excel, texto) numa única mudança (um "desfazer").
   * body: { list_id } ou { new_list: { space_id, name } } (lista nova com SLA ITIL), source (nome do arquivo),
   * tasks: [{ key, t, d, tipo, priority, due, section, checklist: [] }]. Não duplica: (arquivo + chave) fica em external_links.
   */
  async importTasks(body, author) {
    const items = (Array.isArray(body.tasks) ? body.tasks : []).slice(0, 300).filter(x => str(x?.t, 300));
    if (!items.length) throw bad('Nenhuma tarefa para importar.');
    const source = str(body.source, 200) || 'documento';
    let listId = int(body.list_id);
    if (!listId && body.new_list) listId = await this.createList({ ...body.new_list, template: 'radar' }, author);
    const list = await this.list(listId);
    const statuses = statusesOf(list);
    const status = (statuses.find(s => s.type === 'open') || statuses[0]).k;
    const me = await this.userByName(author);
    const cfg = await this.cfg();
    const out = [];
    let skipped = 0;
    await this.mutate(`Importação: ${items.length} tarefa(s) de "${source}"`, author, async q => {
      const tags = new Map((await q.all('SELECT id, name FROM tags WHERE space_id = ?', [list.space_id])).map(g => [g.name.toLowerCase(), g.id]));
      const now = Date.now();
      let pos = 0;
      for (const x of items) {
        const ext = `${source}#${str(x.key || x.t, 160)}`.slice(0, 200);
        if (await q.get("SELECT task_id FROM external_links WHERE source = 'doc-import' AND external_id = ?", [ext])) { skipped++; continue; }
        const id = await this.nextTaskId(q);
        const [imp, urg] = PRIO_IMPURG[x.priority] || [2, 2];
        const t = { tipo: TIPOS.includes(x.tipo) ? x.tipo : 'Requisição de serviço', status: 'backlog', openedAt: null, respondedAt: null, resolvedAt: null, pauseStart: null, pausedMs: 0 };
        applyStatus(t, status, cfg, now, list);
        await q.run(`INSERT INTO tasks (id, list_id, parent_id, tipo, imp, urg, etapa, t, d, ref, status, start_date, due, opened_at, responded_at, resolved_at, pause_start,
          paused_ms, pos, created_at, creator) VALUES (?, ?, NULL, ?, ?, ?, NULL, ?, ?, '', ?, '', ?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM tasks), ?, ?)`, [
          id, listId, t.tipo, imp, urg, str(x.t, 300), String(x.d || '').slice(0, 20000), t.status, DAY.test(x.due || '') ? x.due : '',
          n(t.openedAt), n(t.respondedAt), n(t.resolvedAt), n(t.pauseStart), now + pos++, n(author)]);
        if (me) await q.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)', [id, me.id]);
        const sec = str(x.section, 40);
        if (sec) {
          let gid = tags.get(sec.toLowerCase());
          if (!gid) { gid = (await q.get('INSERT INTO tags (space_id, name, color) VALUES (?, ?, ?) RETURNING id', [list.space_id, sec, TAG_COLORS[tags.size % TAG_COLORS.length]])).id; tags.set(sec.toLowerCase(), gid); }
          await q.run('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)', [id, gid]);
        }
        let cp = 0;
        for (const it of Array.isArray(x.checklist) ? x.checklist.slice(0, 100) : []) {
          const txt = str(it, 300); if (txt) await q.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, 0, ?)', [id, txt, cp++]);
        }
        await q.run('INSERT INTO external_links (source, external_id, task_id, created_at) VALUES (?, ?, ?, ?)', ['doc-import', ext, id, now]);
        await this.log(q, id, `Importada de "${source}"`, author, now);
        out.push({ key: x.key || null, id });
      }
    }, { kind: 'create' });
    return { list_id: listId, created: out, skipped };
  }

  // ======================= acesso por projeto =======================
  /** Espaços que a pessoa pode ver: null = todos (administrador e membro). */
  async allowedSpaces(user) {
    if (!user || !RESTRICTED.includes(user.role)) return null;
    if (!user.id) return new Set();
    return new Set((await this.db.all('SELECT space_id FROM space_members WHERE user_id = ?', [user.id])).map(r => +r.space_id));
  }
  async assertSpace(user, spaceId) {
    const allowed = await this.allowedSpaces(user);
    if (allowed && !allowed.has(+spaceId)) throw notFound('Não encontrado.');
  }
  async assertTask(user, taskId) {
    const allowed = await this.allowedSpaces(user);
    if (!allowed) return;
    const r = await this.db.get('SELECT l.space_id FROM tasks t JOIN lists l ON l.id = t.list_id WHERE t.id = ?', [String(taskId)]);
    if (!r || !allowed.has(+r.space_id)) throw notFound('Tarefa não encontrada.');
  }
  async setSpaceMembers(userId, spaceIds, author) {
    const u = await this.db.get('SELECT name FROM users WHERE id = ?', [int(userId)]); if (!u) throw notFound('Pessoa não encontrada.');
    const ids = [...new Set((Array.isArray(spaceIds) ? spaceIds : []).map(Number).filter(Number.isFinite))];
    await this.mutate(`Projetos de ${u.name} atualizados`, author, async q => {
      await q.run('DELETE FROM space_members WHERE user_id = ?', [int(userId)]);
      for (const s of ids) if (await q.get('SELECT id FROM spaces WHERE id = ?', [s])) await q.run('INSERT INTO space_members (space_id, user_id) VALUES (?, ?)', [s, int(userId)]);
    }, { kind: 'edit', snapshot: false });
  }
  async page(id) { const p = await this.db.get('SELECT * FROM pages WHERE id = ?', [id]); if (!p) throw notFound('Página não encontrada.'); return p; }
  async attachment(id) { const a = await this.db.get('SELECT * FROM attachments WHERE id = ?', [id]); if (!a) throw notFound('Anexo não encontrado.'); return a; }

  async task(id, q = this.db) {
    const r = await q.get('SELECT * FROM tasks WHERE id = ?', [id]);
    if (!r) throw notFound('Tarefa não encontrada: ' + id);
    return {
      id: r.id, list_id: r.list_id, parent_id: r.parent_id, tela: r.tela, tipo: r.tipo, imp: r.imp, urg: r.urg, etapa: r.etapa, t: r.t, d: r.d || '',
      ref: r.ref || '', status: r.status, resp: r.resp, start: r.start_date || '', due: r.due || '', recur: r.recur ? JSON.parse(r.recur) : null,
      openedAt: r.opened_at, respondedAt: r.responded_at, resolvedAt: r.resolved_at, pauseStart: r.pause_start, pausedMs: r.paused_ms || 0,
      created_at: r.created_at, creator: r.creator,
    };
  }
  async list(id, q = this.db) {
    const l = await q.get('SELECT * FROM lists WHERE id = ?', [id]);
    if (!l) throw notFound('Lista não encontrada.');
    return { ...l, statuses: JSON.parse(l.statuses), settings: JSON.parse(l.settings || '{}') };
  }
  async userByName(name, q = this.db) { return name ? q.get('SELECT * FROM users WHERE name = ?', [name]) : null; }

  // ======================= escrita: base =======================
  /** Substitui todo o conteúdo do espaço de trabalho (desfazer, importar, restaurar). Não mexe em pessoas nem anexos. */
  async replaceState(t, S) {
    S = upgradeState(S);
    if (!S || !Array.isArray(S.tasks) || !Array.isArray(S.lists) || !Array.isArray(S.spaces) || !S.spaces.length || !S.cfg?.sla) throw bad('Formato de backup não reconhecido.');
    const noId = [['espaço', S.spaces], ['lista', S.lists], ['tarefa', S.tasks]].find(([, a]) => a.some(x => !x || x.id == null || x.id === ''));
    if (noId) throw bad(`Backup inválido: há ${noId[0]} sem identificador.`);
    for (const tb of ['logs', 'subtasks', 'task_assignees', 'task_tags', 'field_values', 'task_deps', 'time_entries', 'tasks',
      'stages', 'lists', 'folders', 'spaces', 'tags', 'fields', 'views', 'ac', 'pd']) await t.run(`DELETE FROM ${tb}`);
    const users = new Set((await t.all('SELECT id FROM users')).map(u => u.id));
    for (const s of S.spaces) await t.run('INSERT INTO spaces (id, name, color, pos) VALUES (?, ?, ?, ?)', [s.id, s.name, n(s.color), s.pos || 0]);
    for (const f of S.folders || []) await t.run('INSERT INTO folders (id, space_id, name, pos) VALUES (?, ?, ?, ?)', [f.id, f.space_id, f.name, f.pos || 0]);
    for (const l of S.lists) {
      await t.run('INSERT INTO lists (id, space_id, folder_id, name, pos, statuses, kind, settings) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [l.id, l.space_id, n(l.folder_id), l.name, l.pos || 0, JSON.stringify(l.statuses || DEFAULT_STATUSES), l.kind || 'simple', JSON.stringify(l.settings || {})]);
    }
    for (const e of S.stages || []) {
      await t.run('INSERT INTO stages (id, list_id, num, n, s, e, v, val) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [e.id, e.list_id, e.num, e.n, e.s || '', e.e || '', e.v || '', e.val || 'pendente']);
    }
    for (const g of S.tags || []) await t.run('INSERT INTO tags (id, space_id, name, color) VALUES (?, ?, ?, ?)', [g.id, g.space_id, g.name, n(g.color)]);
    for (const f of S.fields || []) {
      await t.run('INSERT INTO fields (id, list_id, name, type, options, pos) VALUES (?, ?, ?, ?, ?, ?)', [f.id, f.list_id, f.name, f.type, JSON.stringify(f.options || []), f.pos || 0]);
    }
    for (const v of S.views || []) {
      await t.run('INSERT INTO views (id, list_id, name, kind, config, pos) VALUES (?, ?, ?, ?, ?, ?)', [v.id, n(v.list_id), v.name, v.kind, JSON.stringify(v.config || {}), v.pos || 0]);
    }
    let i = 0;
    for (const x of S.tasks) {
      await t.run(`INSERT INTO tasks (id, list_id, parent_id, tela, tipo, imp, urg, etapa, t, d, ref, status, resp, start_date, due, recur, opened_at,
        responded_at, resolved_at, pause_start, paused_ms, pos, created_at, creator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        x.id, x.list_id, n(x.parent_id), n(x.tela), n(x.tipo), +x.imp || 2, +x.urg || 2, x.etapa ?? null, x.t, x.d || '', x.ref || '', x.status || 'todo',
        n(x.resp), x.start || '', x.due || '', x.recur ? JSON.stringify(x.recur) : null, n(x.openedAt), n(x.respondedAt), n(x.resolvedAt), n(x.pauseStart),
        +x.pausedMs || 0, x.pos ?? i, n(x.created_at), n(x.creator)]);
      i++;
    }
    for (const x of S.tasks) {
      let j = 0;
      for (const s of x.sub || []) await t.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, ?, ?)', [x.id, s.t, s.ok ? 1 : 0, j++]);
      for (const l of [...(x.log || [])].reverse()) await t.run('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)', [x.id, l.at || Date.now(), l.txt, n(l.author)]);
      for (const u of new Set(x.assignees || [])) if (users.has(u)) await t.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)', [x.id, u]);
      for (const g of new Set(x.tags || [])) if (g) await t.run('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)', [x.id, g]);
      for (const [fid, val] of Object.entries(x.fields || {})) await t.run('INSERT INTO field_values (task_id, field_id, value) VALUES (?, ?, ?)', [x.id, +fid, n(val)]);
      for (const d of new Set(x.deps || [])) await t.run('INSERT INTO task_deps (task_id, depends_on) VALUES (?, ?)', [x.id, d]);
      for (const e of x.time || []) await t.run('INSERT INTO time_entries (task_id, user_id, start_at, end_at, note) VALUES (?, ?, ?, ?, ?)', [x.id, n(e.user_id), e.start, n(e.end), e.note || '']);
    }
    for (const a of S.ac || []) await t.run('INSERT INTO ac (id, list_id, t, links, ok, at) VALUES (?, ?, ?, ?, ?, ?)', [a.id, n(a.list_id), a.t, JSON.stringify(a.links || []), a.ok ? 1 : 0, n(a.at)]);
    for (const p of S.pd || []) await t.run('INSERT INTO pd (id, list_id, q, c, links, dec, done) VALUES (?, ?, ?, ?, ?, ?, ?)', [p.id, n(p.list_id), p.q, p.c || '', JSON.stringify(p.links || []), p.dec || '', p.done ? 1 : 0]);
    await t.run(UPSERT_CFG, ['settings', JSON.stringify(S.cfg)]);
    // Acesso a espaços que não existem mais não pode valer para um espaço futuro.
    await t.run('DELETE FROM space_members WHERE space_id NOT IN (SELECT id FROM spaces)');
    if (this.db.dialect === 'pg') {
      // Nunca volta a sequência para trás: ids de itens excluídos não são reaproveitados (como no AUTOINCREMENT do SQLite).
      for (const tb of ['spaces', 'folders', 'lists', 'stages', 'tags', 'fields', 'views']) {
        await t.run(`SELECT setval(pg_get_serial_sequence('${tb}', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ${tb}), 0), COALESCE(pg_sequence_last_value(pg_get_serial_sequence('${tb}', 'id')::regclass), 0), 1))`);
      }
    }
  }

  async mutate(label, author, fn, { kind = 'edit', taskId = null, snapshot = true } = {}) {
    const ev = await this.db.tx(async t => {
      const notifBefore = (await t.get('SELECT COALESCE(MAX(id), 0) AS m FROM notifications')).m;
      if (snapshot) {
        const S = await this.getState(t);
        delete S.users; delete S.pages;
        await t.run('INSERT INTO snapshots (at, label, data) VALUES (?, ?, ?)', [Date.now(), label, JSON.stringify(S)]);
        await t.run('DELETE FROM snapshots WHERE id <= (SELECT MAX(id) FROM snapshots) - ?', [MAX_SNAPSHOTS]);
      }
      const result = await fn(t);
      const at = Date.now();
      const row = await t.get('INSERT INTO events (at, author, kind, task_id, txt) VALUES (?, ?, ?, ?, ?) RETURNING id', [at, n(author), kind, n(taskId), label]);
      return { result, rev: row.id + 1, at, notifBefore };
    });
    this.emit({ rev: ev.rev, at: ev.at, author, kind, taskId, txt: label });
    await this.mailNotifications(ev.notifBefore);
    return ev.result;
  }
  emit(ev) { for (const l of this.listeners) l(ev); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  log(q, taskId, txt, author, at = Date.now()) {
    return q.run('INSERT INTO logs (task_id, at, txt, author) VALUES (?, ?, ?, ?)', [taskId, at, txt, n(author)]);
  }
  writeTask(q, x) {
    return q.run(`UPDATE tasks SET list_id = ?, parent_id = ?, tela = ?, tipo = ?, imp = ?, urg = ?, etapa = ?, t = ?, d = ?, ref = ?, status = ?, resp = ?,
      start_date = ?, due = ?, recur = ?, opened_at = ?, responded_at = ?, resolved_at = ?, pause_start = ?, paused_ms = ? WHERE id = ?`, [
      x.list_id, n(x.parent_id), n(x.tela), n(x.tipo), x.imp, x.urg, x.etapa ?? null, x.t, x.d, x.ref, x.status, n(x.resp), x.start || '', x.due || '',
      x.recur ? JSON.stringify(x.recur) : null, n(x.openedAt), n(x.respondedAt), n(x.resolvedAt), n(x.pauseStart), x.pausedMs || 0, x.id]);
  }

  /** Envia por e-mail as notificações criadas depois de `after`, para quem ativou. Falha de envio não desfaz nada. */
  async mailNotifications(after) {
    if (!this.mailer) return;
    let rows;
    try {
      rows = await this.db.all(`SELECT n.id, n.kind, n.task_id, n.txt, n.actor, u.email FROM notifications n JOIN users u ON u.id = n.user_id
        WHERE n.id > ? AND u.notify_email = 1 AND u.active = 1 AND u.email IS NOT NULL ORDER BY n.id`, [after]);
    } catch { return; }
    await Promise.all(rows.map(r => Promise.resolve(this.mailer(notificationMail(r, r.email)))
      .catch(e => console.error('e-mail não enviado:', e.message))));
  }

  /** Notifica responsáveis (menos quem fez) e mencionados. */
  async notify(q, taskId, kind, txt, author, { extraUsers = [] } = {}) {
    const actor = await this.userByName(author, q);
    const ids = new Set([...(await q.all('SELECT user_id FROM task_assignees WHERE task_id = ?', [taskId])).map(r => r.user_id), ...extraUsers]);
    if (actor) ids.delete(actor.id);
    const at = Date.now();
    for (const uid of ids) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [uid, at, kind, taskId, txt, n(author)]);
  }

  // ======================= espaços, pastas, listas =======================
  async createSpace(body, author) {
    const name = str(body.name, 80); if (!name) throw bad('Dê um nome ao espaço.');
    let id;
    await this.mutate(`Espaço criado: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO spaces (name, color, pos) VALUES (?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM spaces)) RETURNING id', [name, str(body.color, 20) || '#7b68ee'])).id;
      const lid = (await q.get(`INSERT INTO lists (space_id, folder_id, name, pos, statuses, kind, settings) VALUES (?, NULL, 'Lista', 0, ?, 'simple', '{}') RETURNING id`,
        [id, JSON.stringify(DEFAULT_STATUSES)])).id;
      void lid;
    }, { kind: 'workspace' });
    return id;
  }
  async updateSpace(id, body, author) {
    const s = await this.db.get('SELECT * FROM spaces WHERE id = ?', [id]); if (!s) throw notFound('Espaço não encontrado.');
    const name = body.name !== undefined ? str(body.name, 80) || s.name : s.name, color = body.color !== undefined ? str(body.color, 20) : s.color;
    await this.mutate(`Espaço atualizado: ${name}`, author, q => q.run('UPDATE spaces SET name = ?, color = ? WHERE id = ?', [name, color, id]), { kind: 'workspace' });
  }
  async deleteSpace(id, author) {
    const s = await this.db.get('SELECT * FROM spaces WHERE id = ?', [id]); if (!s) throw notFound('Espaço não encontrado.');
    if ((await this.db.get('SELECT COUNT(*) AS c FROM spaces')).c <= 1) throw bad('O último espaço não pode ser excluído.');
    await this.mutate(`Espaço excluído: ${s.name}`, author, async q => {
      for (const l of await q.all('SELECT id FROM lists WHERE space_id = ?', [id])) await this.dropList(q, l.id);
      await q.run('DELETE FROM folders WHERE space_id = ?', [id]);
      await q.run('DELETE FROM tags WHERE space_id = ?', [id]);
      await q.run('DELETE FROM pages WHERE space_id = ?', [id]);
      await q.run('UPDATE reports SET space_id = NULL WHERE space_id = ?', [id]); // relatórios ficam como gerais
      // Acesso de convidados e vínculo com o DevCentral ficam: "Desfazer" devolve o espaço com eles. Não há risco de
      // herança, porque ids de espaço nunca são reaproveitados (AUTOINCREMENT no SQLite; sequência que não volta no Postgres).
      await q.run('DELETE FROM spaces WHERE id = ?', [id]);
    }, { kind: 'delete' });
  }
  async createFolder(body, author) {
    const name = str(body.name, 80); if (!name) throw bad('Dê um nome à pasta.');
    const sid = int(body.space_id); if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [sid]))) throw notFound('Espaço não encontrado.');
    let id;
    await this.mutate(`Pasta criada: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO folders (space_id, name, pos) VALUES (?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM folders)) RETURNING id', [sid, name])).id;
    }, { kind: 'workspace' });
    return id;
  }
  async updateFolder(id, body, author) {
    const f = await this.db.get('SELECT * FROM folders WHERE id = ?', [id]); if (!f) throw notFound('Pasta não encontrada.');
    const name = str(body.name, 80) || f.name;
    await this.mutate(`Pasta renomeada: ${name}`, author, q => q.run('UPDATE folders SET name = ? WHERE id = ?', [name, id]), { kind: 'workspace' });
  }
  async deleteFolder(id, author) {
    const f = await this.db.get('SELECT * FROM folders WHERE id = ?', [id]); if (!f) throw notFound('Pasta não encontrada.');
    await this.mutate(`Pasta excluída: ${f.name}`, author, async q => {
      for (const l of await q.all('SELECT id FROM lists WHERE folder_id = ?', [id])) await this.dropList(q, l.id);
      await q.run('DELETE FROM folders WHERE id = ?', [id]);
    }, { kind: 'delete' });
  }
  async createList(body, author) {
    const name = str(body.name, 80); if (!name) throw bad('Dê um nome à lista.');
    const sid = int(body.space_id); if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [sid]))) throw notFound('Espaço não encontrado.');
    const fid = int(body.folder_id);
    if (fid && !(await this.db.get('SELECT id FROM folders WHERE id = ? AND space_id = ?', [fid, sid]))) throw notFound('Pasta não encontrada.');
    const statuses = body.template === 'radar' ? RADAR_STATUSES : DEFAULT_STATUSES;
    const settings = body.template === 'radar' ? { sla: true, stages: false } : {};
    let id;
    await this.mutate(`Lista criada: ${name}`, author, async q => {
      id = (await q.get(`INSERT INTO lists (space_id, folder_id, name, pos, statuses, kind, settings) VALUES (?, ?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM lists), ?, 'simple', ?) RETURNING id`,
        [sid, fid, name, JSON.stringify(statuses), JSON.stringify(settings)])).id;
    }, { kind: 'workspace' });
    return id;
  }
  async updateList(id, body, author) {
    const l = await this.list(id);
    const next = { name: body.name !== undefined ? str(body.name, 80) || l.name : l.name, folder_id: l.folder_id, statuses: l.statuses, settings: l.settings };
    if (body.folder_id !== undefined) {
      const fid = int(body.folder_id);
      if (fid && !(await this.db.get('SELECT id FROM folders WHERE id = ? AND space_id = ?', [fid, l.space_id]))) throw notFound('Pasta não encontrada.');
      next.folder_id = fid;
    }
    let remap = null;
    if (body.statuses !== undefined) {
      next.statuses = validStatuses(body.statuses);
      const keys = new Set(next.statuses.map(s => s.k));
      const fallback = next.statuses.find(s => s.type !== 'done')?.k || next.statuses[0].k;
      remap = { keys, fallback };
    }
    if (body.settings !== undefined && typeof body.settings === 'object') {
      next.settings = { ...l.settings, sla: !!body.settings.sla, stages: !!body.settings.stages };
    }
    await this.mutate(`Lista atualizada: ${next.name}`, author, async q => {
      await q.run('UPDATE lists SET name = ?, folder_id = ?, statuses = ?, settings = ? WHERE id = ?', [next.name, n(next.folder_id), JSON.stringify(next.statuses), JSON.stringify(next.settings), id]);
      if (remap) {
        // Tarefas com um status que deixou de existir vão para o primeiro status aberto.
        for (const t of await q.all('SELECT id, status FROM tasks WHERE list_id = ?', [id])) {
          if (!remap.keys.has(t.status)) await q.run('UPDATE tasks SET status = ? WHERE id = ?', [remap.fallback, t.id]);
        }
      }
    }, { kind: 'workspace' });
  }
  async dropList(q, id) {
    for (const t of await q.all('SELECT id FROM tasks WHERE list_id = ?', [id])) await q.run('DELETE FROM attachments WHERE task_id = ?', [t.id]);
    await q.run('DELETE FROM tasks WHERE list_id = ?', [id]);
    for (const tb of ['stages', 'fields', 'views', 'ac', 'pd']) await q.run(`DELETE FROM ${tb} WHERE list_id = ?`, [id]);
    await q.run('DELETE FROM lists WHERE id = ?', [id]);
  }
  async deleteList(id, author) {
    const l = await this.list(id);
    if ((await this.db.get('SELECT COUNT(*) AS c FROM lists')).c <= 1) throw bad('A última lista não pode ser excluída.');
    await this.mutate(`Lista excluída: ${l.name}`, author, q => this.dropList(q, id), { kind: 'delete' });
  }

  // ======================= tags, campos, visões, páginas =======================
  async createTag(body, author) {
    const name = str(body.name, 40); if (!name) throw bad('Dê um nome à tag.');
    const sid = int(body.space_id); if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [sid]))) throw notFound('Espaço não encontrado.');
    let id;
    await this.mutate(`Tag criada: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO tags (space_id, name, color) VALUES (?, ?, ?) RETURNING id', [sid, name, str(body.color, 20) || '#7b68ee'])).id;
    }, { kind: 'workspace' });
    return id;
  }
  async updateTag(id, body, author) {
    const g = await this.db.get('SELECT * FROM tags WHERE id = ?', [id]); if (!g) throw notFound('Tag não encontrada.');
    await this.mutate(`Tag atualizada: ${g.name}`, author, q => q.run('UPDATE tags SET name = ?, color = ? WHERE id = ?',
      [str(body.name, 40) || g.name, body.color !== undefined ? str(body.color, 20) : g.color, id]), { kind: 'workspace' });
  }
  async deleteTag(id, author) {
    const g = await this.db.get('SELECT * FROM tags WHERE id = ?', [id]); if (!g) throw notFound('Tag não encontrada.');
    await this.mutate(`Tag excluída: ${g.name}`, author, async q => { await q.run('DELETE FROM task_tags WHERE tag_id = ?', [id]); await q.run('DELETE FROM tags WHERE id = ?', [id]); }, { kind: 'delete' });
  }
  async createField(body, author) {
    const name = str(body.name, 60); if (!name) throw bad('Dê um nome ao campo.');
    const type = FIELD_TYPES.includes(body.type) ? body.type : 'text';
    const lid = int(body.list_id); await this.list(lid);
    const options = type === 'select' ? (Array.isArray(body.options) ? body.options : []).map(o => ({ k: str(o.k || o.n, 40) || Math.random().toString(36).slice(2, 8), n: str(o.n, 40), c: str(o.c, 20) || '#7b68ee' })).filter(o => o.n) : [];
    let id;
    await this.mutate(`Campo criado: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO fields (list_id, name, type, options, pos) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM fields)) RETURNING id', [lid, name, type, JSON.stringify(options)])).id;
    }, { kind: 'workspace' });
    return id;
  }
  async updateField(id, body, author) {
    const f = await this.db.get('SELECT * FROM fields WHERE id = ?', [id]); if (!f) throw notFound('Campo não encontrado.');
    const options = f.type === 'select' && Array.isArray(body.options)
      ? JSON.stringify(body.options.map(o => ({ k: str(o.k, 40) || Math.random().toString(36).slice(2, 8), n: str(o.n, 40), c: str(o.c, 20) || '#7b68ee' })).filter(o => o.n))
      : f.options;
    await this.mutate(`Campo atualizado: ${f.name}`, author, q => q.run('UPDATE fields SET name = ?, options = ? WHERE id = ?', [str(body.name, 60) || f.name, options, id]), { kind: 'workspace' });
  }
  async deleteField(id, author) {
    const f = await this.db.get('SELECT * FROM fields WHERE id = ?', [id]); if (!f) throw notFound('Campo não encontrado.');
    await this.mutate(`Campo excluído: ${f.name}`, author, async q => { await q.run('DELETE FROM field_values WHERE field_id = ?', [id]); await q.run('DELETE FROM fields WHERE id = ?', [id]); }, { kind: 'delete' });
  }
  async createView(body, author) {
    const name = str(body.name, 60); if (!name) throw bad('Dê um nome à visão.');
    const kind = VIEW_KINDS.includes(body.kind) ? body.kind : 'lista';
    const lid = body.list_id == null ? null : int(body.list_id);
    if (lid) await this.list(lid);
    let id;
    await this.mutate(`Visão salva: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO views (list_id, name, kind, config, pos) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM views)) RETURNING id',
        [lid, name, kind, JSON.stringify(body.config && typeof body.config === 'object' ? body.config : {})])).id;
    }, { kind: 'workspace', snapshot: false });
    return id;
  }
  async deleteView(id, author) {
    const v = await this.db.get('SELECT * FROM views WHERE id = ?', [id]); if (!v) throw notFound('Visão não encontrada.');
    await this.mutate(`Visão removida: ${v.name}`, author, q => q.run('DELETE FROM views WHERE id = ?', [id]), { kind: 'workspace', snapshot: false });
  }
  async createPage(body, author) {
    const sid = int(body.space_id); if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [sid]))) throw notFound('Espaço não encontrado.');
    const title = str(body.title, 120) || 'Página sem título';
    let id;
    await this.mutate(`Página criada: ${title}`, author, async q => {
      id = (await q.get('INSERT INTO pages (space_id, title, body, updated_at, updated_by, pos) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM pages)) RETURNING id',
        [sid, title, String(body.body || '').slice(0, 500000), Date.now(), n(author)])).id;
    }, { kind: 'page', snapshot: false });
    return id;
  }
  async updatePage(id, body, author) {
    const p = await this.page(id);
    const title = body.title !== undefined ? str(body.title, 120) || p.title : p.title;
    const text = body.body !== undefined ? String(body.body).slice(0, 500000) : p.body;
    await this.mutate(`Página editada: ${title}`, author, q => q.run('UPDATE pages SET title = ?, body = ?, updated_at = ?, updated_by = ? WHERE id = ?', [title, text, Date.now(), n(author), id]), { kind: 'page', snapshot: false });
  }
  async deletePage(id, author) {
    const p = await this.page(id);
    await this.mutate(`Página excluída: ${p.title}`, author, q => q.run('DELETE FROM pages WHERE id = ?', [id]), { kind: 'delete', snapshot: false });
  }

  // ======================= tarefas =======================
  /** Próximo número de uma sequência em cfg, incrementado e travado na mesma instrução (seguro com várias instâncias). */
  async bumpSeq(q, key) {
    return +(await q.get(SEQ_BUMP, [key])).value;
  }
  async nextTaskId(q) {
    let id;
    do { id = 'T' + await this.bumpSeq(q, 'task_seq'); } while (await q.get('SELECT id FROM tasks WHERE id = ?', [id]));
    return id;
  }

  async createTask(body, author) {
    let listId = int(body.list_id);
    let parent = null;
    if (body.parent_id) { parent = await this.task(String(body.parent_id)); listId = parent.list_id; }
    if (!listId) listId = (await this.db.get('SELECT id FROM lists ORDER BY pos, id LIMIT 1')).id;
    const list = await this.list(listId);
    const statuses = statusesOf(list);
    const status = statuses.some(s => s.k === body.status) ? body.status : (statuses.find(s => s.type === 'open') || statuses[0]).k;
    const [imp, urg] = PRIO_IMPURG[body.priority] || [clamp(body.imp, 2), clamp(body.urg, 2)];
    const title = str(body.t, 300) || 'Nova tarefa';
    const now = Date.now();
    let etapa = Number.isInteger(body.etapa) ? body.etapa : null;
    if (etapa === null && list.settings.stages) {
      const st = (await this.db.all('SELECT * FROM stages WHERE list_id = ? ORDER BY num', [listId])).map(e => ({ ...e, id: e.num }));
      if (st.length) etapa = currentStage(st).id;
    }
    const me = await this.userByName(author);
    const assignees = Array.isArray(body.assignees) ? body.assignees.map(Number) : me ? [me.id] : [];
    let id;
    await this.mutate(`Tarefa criada: ${title}`, author, async q => {
      id = await this.nextTaskId(q);
      const t = { id, list_id: listId, parent_id: parent?.id || null, tela: null, tipo: TIPOS.includes(body.tipo) ? body.tipo : 'Requisição de mudança', imp, urg, etapa, t: title,
        d: String(body.d || '').slice(0, 20000), ref: '', status: 'backlog', resp: null, start: DAY.test(body.start || '') ? body.start : '', due: DAY.test(body.due || '') ? body.due : '',
        recur: null, openedAt: null, respondedAt: null, resolvedAt: null, pauseStart: null, pausedMs: 0 };
      applyStatus(t, status, await this.cfg(q), now, list);
      if (t.status !== status) t.status = status;
      await q.run(`INSERT INTO tasks (id, list_id, parent_id, tipo, imp, urg, etapa, t, d, ref, status, start_date, due, opened_at, responded_at, resolved_at, pause_start,
        paused_ms, pos, created_at, creator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM tasks), ?, ?)`, [
        id, listId, t.parent_id, t.tipo, imp, urg, etapa, title, t.d, t.status, t.start, t.due, n(t.openedAt), n(t.respondedAt), n(t.resolvedAt), n(t.pauseStart), now, n(author)]);
      for (const u of new Set(assignees)) if (await q.get('SELECT id FROM users WHERE id = ?', [u])) await q.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)', [id, u]);
      await this.log(q, id, parent ? `Criada como subtarefa de ${parent.id}` : 'Criada', author, now);
      await this.notify(q, id, 'assign', `Você é responsável por ${id}: ${title}`, author);
    }, { kind: 'create' });
    return id;
  }

  async setStatus(id, status, author) {
    const t = await this.task(id);
    const list = await this.list(t.list_id);
    if (!statusesOf(list).some(s => s.k === status)) throw bad('Status inválido para esta lista.');
    if (t.status === status) return;
    const cfg = await this.cfg();
    // Dependências: não deixa concluir se algo que bloqueia ainda está aberto.
    if (statusOf(list, status).type === 'done') {
      const open = await this.db.all(`SELECT d.depends_on AS id FROM task_deps d JOIN tasks x ON x.id = d.depends_on WHERE d.task_id = ? AND x.status <> 'done'`, [id]);
      if (open.length) throw new HttpError(409, `Bloqueada por ${open.map(o => o.id).join(', ')}: conclua essas tarefas antes.`);
    }
    await this.mutate(`${id}: ${statusOf(list, t.status).n} → ${statusOf(list, status).n}`, author, async q => {
      const cur = await this.task(id, q);
      const txt = applyStatus(cur, status, cfg, Date.now(), list);
      if (!txt) return;
      await this.writeTask(q, cur);
      await this.log(q, id, txt, author);
      await this.notify(q, id, 'status', `${id} ${txt.toLowerCase()}`, author);
      const req = await q.get("SELECT requester_id FROM requests WHERE task_id = ? AND status = 'accepted'", [id]);
      const from = statusOf(list, t.status).type, to = statusOf(list, status).type;
      if (req) {
        const msg = to === 'done' ? `Sua solicitação foi concluída: ${id} (${cur.t})`
          : to === 'active' && !['active', 'pause', 'done'].includes(from) ? `Sua solicitação foi iniciada: ${id} (${cur.t})` : null;
        if (msg) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [req.requester_id, Date.now(), 'request', id, msg, n(author)]);
      }
      if (statusOf(list, status).type === 'done' && cur.recur) await this.spawnRecurrence(q, cur, list, author);
    }, { kind: 'status', taskId: id });
  }

  /** Tarefa recorrente concluída: cria a próxima ocorrência com as datas deslocadas. */
  async spawnRecurrence(q, t, list, author) {
    const add = (s, r) => {
      if (!DAY.test(s || '')) return '';
      const [y, m, d] = s.split('-').map(Number);
      const x = new Date(y, m - 1, d);
      if (r.every === 'day') x.setDate(x.getDate() + r.n);
      else if (r.every === 'week') x.setDate(x.getDate() + 7 * r.n);
      else x.setMonth(x.getMonth() + r.n);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    };
    const id = await this.nextTaskId(q);
    const first = (statusesOf(list).find(s => s.type === 'open') || statusesOf(list)[0]).k;
    const now = Date.now();
    const today = wall(now), todayStr = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`; // hoje em Brasília
    const base = add(t.due, t.recur) || add(todayStr, t.recur);
    await q.run(`INSERT INTO tasks (id, list_id, parent_id, tipo, imp, urg, etapa, t, d, ref, status, start_date, due, recur, opened_at, paused_ms, pos, created_at, creator)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM tasks), ?, ?)`, [
      id, t.list_id, n(t.parent_id), n(t.tipo), t.imp, t.urg, t.etapa ?? null, t.t, t.d, first, add(t.start, t.recur), base, JSON.stringify(t.recur), now, now, n(author)]);
    for (const a of await q.all('SELECT user_id FROM task_assignees WHERE task_id = ?', [t.id])) await q.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)', [id, a.user_id]);
    for (const g of await q.all('SELECT tag_id FROM task_tags WHERE task_id = ?', [t.id])) await q.run('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)', [id, g.tag_id]);
    for (const s of await q.all('SELECT t, pos FROM subtasks WHERE task_id = ?', [t.id])) await q.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, 0, ?)', [id, s.t, s.pos]);
    await q.run('UPDATE tasks SET recur = NULL WHERE id = ?', [t.id]);
    await this.log(q, id, `Próxima ocorrência de ${t.id} (recorrente)`, author, now);
    await this.log(q, t.id, `Recorrência continua em ${id}`, author, now);
  }

  async updateTask(id, body, author) {
    const t = await this.task(id);
    const changes = [];
    const set = (k, v, label) => { if (v !== undefined && JSON.stringify(v) !== JSON.stringify(t[k])) { t[k] = v; if (label) changes.push(label); } };
    if (typeof body.t === 'string' && body.t.trim()) set('t', str(body.t, 300), 'Título alterado');
    if (typeof body.d === 'string') set('d', body.d.slice(0, 20000), 'Descrição alterada');
    if (body.tipo !== undefined && TIPOS.includes(body.tipo)) set('tipo', body.tipo, 'Tipo → ' + body.tipo);
    for (const k of ['due', 'start']) if (body[k] !== undefined && (body[k] === '' || DAY.test(body[k]))) set(k, body[k], (k === 'due' ? 'Prazo → ' : 'Início → ') + (body[k] || 'nenhum'));
    if (body.etapa !== undefined && (body.etapa === null || (Number.isInteger(body.etapa) && body.etapa >= 0 && body.etapa <= OUT_OF_SCOPE))) set('etapa', body.etapa, 'Etapa → ' + (body.etapa ?? 'nenhuma'));
    const pBefore = prio(t);
    if (body.priority && PRIO_IMPURG[body.priority]) { set('imp', PRIO_IMPURG[body.priority][0]); set('urg', PRIO_IMPURG[body.priority][1]); }
    if (body.imp !== undefined) set('imp', clamp(body.imp, t.imp));
    if (body.urg !== undefined) set('urg', clamp(body.urg, t.urg));
    if (prio(t) !== pBefore) changes.push('Prioridade → ' + prio(t));
    if (body.recur !== undefined) {
      const r = body.recur && ['day', 'week', 'month'].includes(body.recur.every) ? { every: body.recur.every, n: Math.max(1, Math.min(365, int(body.recur.n) || 1)) } : null;
      set('recur', r, r ? `Recorrência: a cada ${r.n} ${{ day: 'dia(s)', week: 'semana(s)', month: 'mês(es)' }[r.every]}` : 'Recorrência removida');
    }
    if (body.list_id !== undefined && int(body.list_id) !== t.list_id) {
      const to = await this.list(int(body.list_id));
      const ok = statusesOf(to).some(s => s.k === t.status);
      t.list_id = to.id;
      if (!ok) t.status = (statusesOf(to).find(s => s.type === 'open') || statusesOf(to)[0]).k;
      changes.push('Movida para a lista ' + to.name);
    }
    if (body.parent_id !== undefined) {
      const pid = body.parent_id ? String(body.parent_id) : null;
      if (pid === id) throw bad('Uma tarefa não pode ser subtarefa dela mesma.');
      if (pid) {
        await this.task(pid);
        // Sem ciclos: subindo pelos pais a partir do novo pai, não pode chegar nesta tarefa.
        const seen = new Set();
        for (let cur = pid; cur && !seen.has(cur); cur = (await this.db.get('SELECT parent_id FROM tasks WHERE id = ?', [cur]))?.parent_id) {
          if (cur === id) throw bad('Isso criaria um ciclo de subtarefas.');
          seen.add(cur);
        }
      }
      set('parent_id', pid, pid ? `Agora é subtarefa de ${pid}` : 'Deixou de ser subtarefa');
    }
    if (!changes.length) return;
    await this.mutate(`${id}: ${changes.join(' · ')}`, author, async q => {
      await this.writeTask(q, t);
      for (const c of changes) await this.log(q, id, c, author);
    }, { taskId: id });
  }

  async deleteTask(id, author, { snapshot = true } = {}) {
    const t = await this.task(id);
    await this.mutate(`${id} excluída: ${t.t}`, author, async q => {
      const ids = [id], seen = new Set(ids);
      for (let i = 0; i < ids.length; i++) for (const c of await q.all('SELECT id FROM tasks WHERE parent_id = ?', [ids[i]])) if (!seen.has(c.id)) { seen.add(c.id); ids.push(c.id); }
      for (const x of ids) {
        await q.run('DELETE FROM attachments WHERE task_id = ?', [x]);
        await q.run('DELETE FROM task_deps WHERE depends_on = ?', [x]);
        await q.run('DELETE FROM tasks WHERE id = ?', [x]);
      }
    }, { kind: 'delete', taskId: id, snapshot });
  }

  async setAssignees(id, userIds, author) {
    await this.task(id);
    const valid = new Set((await this.db.all('SELECT id FROM users')).map(u => u.id));
    const next = [...new Set((Array.isArray(userIds) ? userIds : []).map(Number))].filter(u => valid.has(u));
    const prev = (await this.db.all('SELECT user_id FROM task_assignees WHERE task_id = ?', [id])).map(r => r.user_id);
    const added = next.filter(u => !prev.includes(u));
    const names = Object.fromEntries((await this.db.all('SELECT id, name FROM users')).map(u => [u.id, u.name]));
    await this.mutate(`${id}: responsáveis → ${next.map(u => names[u]).join(', ') || 'ninguém'}`, author, async q => {
      await q.run('DELETE FROM task_assignees WHERE task_id = ?', [id]);
      for (const u of next) await q.run('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)', [id, u]);
      await this.log(q, id, 'Responsáveis: ' + (next.map(u => names[u]).join(', ') || 'ninguém'), author);
      const t = await this.task(id, q);
      const actor = await this.userByName(author, q);
      for (const u of added) if (!actor || actor.id !== u) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [u, Date.now(), 'assign', id, `Você é responsável por ${id}: ${t.t}`, n(author)]);
    }, { taskId: id });
  }

  async setTags(id, tagIds, author) {
    const t = await this.task(id);
    const list = await this.list(t.list_id);
    const valid = await this.db.all('SELECT id, name FROM tags WHERE space_id = ?', [list.space_id]);
    const next = [...new Set((Array.isArray(tagIds) ? tagIds : []).map(Number))].filter(g => valid.some(v => v.id === g));
    await this.mutate(`${id}: tags → ${next.map(g => valid.find(v => v.id === g).name).join(', ') || 'nenhuma'}`, author, async q => {
      await q.run('DELETE FROM task_tags WHERE task_id = ?', [id]);
      for (const g of next) await q.run('INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)', [id, g]);
    }, { taskId: id });
  }

  async setField(id, fieldId, value, author) {
    const t = await this.task(id);
    const f = await this.db.get('SELECT * FROM fields WHERE id = ? AND list_id = ?', [fieldId, t.list_id]);
    if (!f) throw notFound('Campo não encontrado nesta lista.');
    let v = value === null || value === undefined || value === '' ? null : String(value).slice(0, 2000);
    if (v !== null && (f.type === 'number' || f.type === 'money') && !Number.isFinite(+v)) throw bad('Valor numérico inválido.');
    if (v !== null && f.type === 'date' && !DAY.test(v)) throw bad('Data inválida.');
    if (v !== null && f.type === 'checkbox') v = v === 'true' || v === '1' ? '1' : null;
    if (v !== null && f.type === 'select' && !JSON.parse(f.options).some(o => o.k === v)) throw bad('Opção inválida.');
    await this.mutate(`${id}: ${f.name} atualizado`, author, async q => {
      await q.run('DELETE FROM field_values WHERE task_id = ? AND field_id = ?', [id, fieldId]);
      if (v !== null) await q.run('INSERT INTO field_values (task_id, field_id, value) VALUES (?, ?, ?)', [id, fieldId, v]);
    }, { taskId: id });
  }

  async addDep(id, dependsOn, author) {
    await this.task(id); await this.task(dependsOn);
    if (id === dependsOn) throw bad('Uma tarefa não pode depender dela mesma.');
    // Evita ciclo: dependsOn não pode (direta ou indiretamente) depender de id.
    const seen = new Set([dependsOn]), stack = [dependsOn];
    while (stack.length) {
      for (const r of await this.db.all('SELECT depends_on FROM task_deps WHERE task_id = ?', [stack.pop()])) {
        if (r.depends_on === id) throw bad('Isso criaria uma dependência circular.');
        if (!seen.has(r.depends_on)) { seen.add(r.depends_on); stack.push(r.depends_on); }
      }
    }
    await this.mutate(`${id} agora depende de ${dependsOn}`, author, async q => {
      await q.run('INSERT INTO task_deps (task_id, depends_on) VALUES (?, ?) ON CONFLICT DO NOTHING', [id, dependsOn]);
      await this.log(q, id, `Bloqueada por ${dependsOn}`, author);
    }, { taskId: id });
  }
  async removeDep(id, dependsOn, author) {
    await this.mutate(`${id} não depende mais de ${dependsOn}`, author, async q => {
      await q.run('DELETE FROM task_deps WHERE task_id = ? AND depends_on = ?', [id, dependsOn]);
      await this.log(q, id, `Dependência removida: ${dependsOn}`, author);
    }, { taskId: id });
  }

  async addAttachment(id, body, author) {
    await this.task(id);
    const name = str(body.name, 200); if (!name) throw bad('Arquivo sem nome.');
    const data = String(body.data || '');
    const size = Math.floor(data.length * 3 / 4);
    if (!data || size > MAX_FILE) throw bad('Arquivo vazio ou maior que 4 MB.');
    let aid;
    await this.mutate(`${id}: anexo ${name}`, author, async q => {
      aid = (await q.get('INSERT INTO attachments (task_id, name, mime, size, data, user_name, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        [id, name, str(body.mime, 100) || 'application/octet-stream', size, data, n(author), Date.now()])).id;
      await this.log(q, id, 'Anexo: ' + name, author);
    }, { taskId: id, snapshot: false });
    return aid;
  }
  async deleteAttachment(aid, author) {
    const a = await this.attachment(aid);
    await this.mutate(`${a.task_id}: anexo removido ${a.name}`, author, async q => {
      await q.run('DELETE FROM attachments WHERE id = ?', [aid]);
      await this.log(q, a.task_id, 'Anexo removido: ' + a.name, author);
    }, { taskId: a.task_id, snapshot: false });
  }

  async startTimer(id, author) {
    await this.task(id);
    const me = await this.userByName(author);
    const now = Date.now();
    await this.mutate(`${id}: cronômetro iniciado`, author, async q => {
      // Um cronômetro por pessoa: para o que estiver rodando.
      if (me) await q.run('UPDATE time_entries SET end_at = ? WHERE user_id = ? AND end_at IS NULL', [now, me.id]);
      await q.run('INSERT INTO time_entries (task_id, user_id, start_at, end_at, note) VALUES (?, ?, ?, NULL, ?)', [id, me?.id ?? null, now, '']);
    }, { taskId: id, kind: 'time', snapshot: false });
  }
  async stopTimer(id, author) {
    const me = await this.userByName(author);
    await this.mutate(`${id}: cronômetro parado`, author, async q => {
      await q.run(`UPDATE time_entries SET end_at = ? WHERE task_id = ? AND end_at IS NULL ${me ? 'AND user_id = ?' : ''}`, me ? [Date.now(), id, me.id] : [Date.now(), id]);
    }, { taskId: id, kind: 'time', snapshot: false });
  }
  async addTime(id, body, author) {
    await this.task(id);
    const minutes = int(body.minutes);
    if (!minutes || minutes <= 0 || minutes > 24 * 60) throw bad('Informe os minutos (1 a 1440).');
    const me = await this.userByName(author);
    const end = Date.now();
    await this.mutate(`${id}: ${minutes} min registrados`, author, q => q.run('INSERT INTO time_entries (task_id, user_id, start_at, end_at, note) VALUES (?, ?, ?, ?, ?)',
      [id, me?.id ?? null, end - minutes * 60000, end, str(body.note, 200)]), { taskId: id, kind: 'time' });
  }
  async deleteTime(eid, author) {
    const e = await this.db.get('SELECT * FROM time_entries WHERE id = ?', [eid]); if (!e) throw notFound('Registro não encontrado.');
    await this.mutate(`${e.task_id}: registro de tempo removido`, author, q => q.run('DELETE FROM time_entries WHERE id = ?', [eid]), { taskId: e.task_id, kind: 'time' });
  }

  // ----- checklist (tabela "subtasks", mantida por compatibilidade) -----
  async addSub(id, text, author) {
    await this.task(id);
    const v = str(text); if (!v) throw bad('Item vazio.');
    await this.mutate(`${id}: item de checklist adicionado`, author, async q => {
      await q.run('INSERT INTO subtasks (task_id, t, ok, pos) VALUES (?, ?, 0, (SELECT COALESCE(MAX(pos), 0) + 1 FROM subtasks WHERE task_id = ?))', [id, v, id]);
      await this.log(q, id, 'Checklist: ' + v, author);
    }, { taskId: id });
  }
  async sub(id, sid) {
    const s = await this.db.get('SELECT * FROM subtasks WHERE id = ? AND task_id = ?', [sid, id]);
    if (!s) throw notFound('Item não encontrado.');
    return s;
  }
  async toggleSub(id, sid, ok, author) {
    const s = await this.sub(id, sid);
    await this.mutate(`${id}: checklist ${ok ? 'marcado' : 'desmarcado'}`, author, async q => {
      await q.run('UPDATE subtasks SET ok = ? WHERE id = ?', [ok ? 1 : 0, sid]);
      await this.log(q, id, (ok ? 'Checklist concluído: ' : 'Checklist reaberto: ') + s.t, author);
    }, { taskId: id });
  }
  async deleteSub(id, sid, author) {
    const s = await this.sub(id, sid);
    await this.mutate(`${id}: item de checklist removido`, author, async q => {
      await q.run('DELETE FROM subtasks WHERE id = ?', [sid]);
      await this.log(q, id, 'Checklist removido: ' + s.t, author);
    }, { taskId: id });
  }

  async comment(id, text, author) {
    const t = await this.task(id);
    const v = String(text || '').trim().slice(0, 4000);
    if (!v) throw bad('Comentário vazio.');
    const users = await this.db.all('SELECT id, name FROM users WHERE active = 1');
    const mentioned = users.filter(u => new RegExp('@' + u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'iu').test(v)).map(u => u.id);
    await this.mutate(`${id}: comentário — ${v.slice(0, 80)}`, author, async q => {
      await this.log(q, id, 'Comentário: ' + v, author);
      const actor = await this.userByName(author, q);
      const at = Date.now();
      for (const u of mentioned) if (!actor || actor.id !== u) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [u, at, 'mention', id, `${author || 'Alguém'} mencionou você em ${id}: ${v.slice(0, 140)}`, n(author)]);
      const assignees = (await q.all('SELECT user_id FROM task_assignees WHERE task_id = ?', [id])).map(r => r.user_id).filter(u => !mentioned.includes(u) && (!actor || actor.id !== u));
      for (const u of assignees) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [u, at, 'comment', id, `${author || 'Alguém'} comentou em ${id} (${t.t}): ${v.slice(0, 120)}`, n(author)]);
    }, { kind: 'comment', taskId: id });
  }

  // ======================= etapas (listas com cronograma) =======================
  async stage(listId, num) {
    const e = await this.db.get('SELECT * FROM stages WHERE list_id = ? AND num = ?', [listId, num]);
    if (!e) throw notFound('Etapa não encontrada.');
    return e;
  }
  async updateEtapa(num, body, author, listId = 1) {
    const e = await this.stage(listId, num);
    const next = { ...e };
    const parts = [];
    for (const k of ['s', 'e']) if (body[k] !== undefined && (body[k] === '' || DAY.test(body[k]))) { next[k] = body[k]; parts.push((k === 's' ? 'início ' : 'entrega ') + (body[k] || '—')); }
    if (body.n !== undefined && str(body.n, 120)) { next.n = str(body.n, 120); parts.push('nome'); }
    if (body.val !== undefined && VAL.some(([k]) => k === body.val)) { next.val = body.val; parts.push('validação: ' + VAL.find(([k]) => k === body.val)[1]); }
    if (!parts.length) return;
    await this.mutate(`Etapa ${num}: ${parts.join(' · ')}`, author, q => q.run('UPDATE stages SET n = ?, s = ?, e = ?, val = ? WHERE id = ?', [next.n, next.s, next.e, next.val, e.id]), { kind: 'etapa' });
  }
  async startEtapa(num, author, listId = 1) {
    await this.stage(listId, num);
    const list = await this.list(listId);
    const backlog = await this.db.all("SELECT id FROM tasks WHERE list_id = ? AND etapa = ? AND status = 'backlog'", [listId, num]);
    if (!backlog.length) return 0;
    const open = (statusesOf(list).find(s => s.type === 'open') || statusesOf(list)[0]).k;
    const cfg = await this.cfg();
    await this.mutate(`Etapa ${num} iniciada (${backlog.length} tarefas para "A fazer")`, author, async q => {
      for (const { id } of backlog) {
        const t = await this.task(id, q);
        const txt = applyStatus(t, open, cfg, Date.now(), list);
        await this.writeTask(q, t);
        await this.log(q, id, txt, author);
      }
    }, { kind: 'etapa' });
    return backlog.length;
  }

  // ======================= aceite, pendências, SLA =======================
  async updateAc(id, ok, author) {
    const a = await this.db.get('SELECT * FROM ac WHERE id = ?', [id]); if (!a) throw notFound('Item de aceite não encontrado.');
    await this.mutate(`Aceite ${id} ${ok ? 'aprovado' : 'reaberto'}: ${a.t}`, author, q => q.run('UPDATE ac SET ok = ?, at = ? WHERE id = ?', [ok ? 1 : 0, ok ? Date.now() : null, id]), { kind: 'aceite' });
  }
  async updatePd(id, body, author) {
    const p = await this.db.get('SELECT * FROM pd WHERE id = ?', [id]); if (!p) throw notFound('Ponto em aberto não encontrado.');
    const dec = typeof body.dec === 'string' ? body.dec.slice(0, 4000) : p.dec;
    const done = body.done !== undefined ? (body.done ? 1 : 0) : p.done;
    const label = body.done !== undefined && done !== p.done ? `Ponto em aberto ${id} ${done ? 'resolvido' : 'reaberto'}` : `Ponto em aberto ${id}: decisão registrada`;
    await this.mutate(label, author, q => q.run('UPDATE pd SET dec = ?, done = ? WHERE id = ?', [dec, done, id]), { kind: 'pendencia' });
  }
  /** Segredo das sessões quando não há SESSION_SECRET: aleatório, criado uma vez e igual em todas as instâncias. */
  async sessionSecret() {
    await this.db.run("INSERT INTO cfg (key, value) VALUES ('session_secret', ?) ON CONFLICT (key) DO NOTHING", [randomBytes(32).toString('hex')]);
    return (await this.db.get("SELECT value FROM cfg WHERE key = 'session_secret'")).value;
  }

  // ======================= Torre de Controle =======================
  async towerAlerts(q = this.db) {
    const r = await q.get("SELECT value FROM cfg WHERE key = 'tower_alerts'");
    return r ? JSON.parse(r.value) : {};
  }
  /** Muda o tratamento de um alerta. Chave: "<espaço>|<origem>|<referência>". status: open | ack (em tratamento) | closed. */
  async setTowerAlert(key, body, author, actor) {
    key = str(key, 140);
    const m = /^(\d+)\|[a-z-]{2,20}\|[\w.:-]{1,100}$/.exec(key);
    if (!m) throw bad('Alerta inválido.');
    await this.assertSpace(actor, +m[1]);
    const st = body?.status;
    if (!['open', 'ack', 'closed'].includes(st)) throw bad('Status do alerta inválido.');
    const note = str(body?.note, 500), title = str(body?.title, 200);
    const lab = { open: 'reaberto', ack: 'em tratamento', closed: 'encerrado' }[st];
    await this.mutate(`Alerta ${lab}: ${title || key}`, author, async q => {
      const all = await this.towerAlerts(q), at = Date.now();
      const cur = Object.hasOwn(all, key) ? all[key] : { hist: [] };
      cur.hist = [...(cur.hist || []), { at, by: author || null, st, note }].slice(-20);
      Object.assign(cur, { st, note, by: author || null, at, title: title || cur.title || '' });
      all[key] = cur;
      const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 500);
      await q.run(UPSERT_CFG, ['tower_alerts', JSON.stringify(Object.fromEntries(keep))]);
    }, { kind: 'tower', snapshot: false });
  }

  async updateCfg(body, author) {
    const c = await this.cfg();
    if (body.wip !== undefined) { const v = parseInt(body.wip, 10); if (!(v >= 1 && v <= 50)) throw bad('O limite WIP vai de 1 a 50.'); c.wip = v; }
    if (body.h0 !== undefined) { const v = parseInt(body.h0, 10); if (v >= 0 && v < 24) c.h0 = v; }
    if (body.h1 !== undefined) { const v = parseInt(body.h1, 10); if (v > 0 && v <= 24) c.h1 = v; }
    if (c.h1 <= c.h0) throw bad('O fim do expediente precisa ser depois do início.');
    for (const p of ['P1', 'P2', 'P3', 'P4']) {
      const s = body.sla?.[p]; if (!s) continue;
      if (+s.r > 0) c.sla[p].r = +s.r;
      if (+s.s > 0) c.sla[p].s = +s.s;
    }
    await this.mutate(Object.keys(body).every(k => k === 'wip') ? 'Limite de tarefas simultâneas (WIP) alterado' : 'Política de SLA alterada', author, q => q.run(UPSERT_CFG, ['settings', JSON.stringify(c)]), { kind: 'sla' });
  }

  // ======================= notificações =======================
  async markRead(userId, ids) {
    if (!userId) return;
    if (ids === 'all') await this.db.run('UPDATE notifications SET read = 1 WHERE user_id = ?', [userId]);
    else for (const id of (Array.isArray(ids) ? ids : []).map(Number)) await this.db.run('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?', [id, userId]);
  }

  // ======================= desfazer, importar, restaurar =======================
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
  async importState(S, author) {
    // Backup malformado vira 400 com o motivo (nada é gravado: a transação volta atrás).
    try { await this.mutate('Backup importado', author, q => this.replaceState(q, S), { kind: 'import' }); }
    catch (e) { if (e instanceof HttpError) throw e; throw bad('Backup inválido: ' + String(e.message || e).slice(0, 200)); }
  }
  async reset(author) {
    const { readSeed } = await import('./db.js');
    await this.mutate('Restaurado o conteúdo original da ata', author, q => this.replaceState(q, readSeed().state), { kind: 'import' });
  }

  // ======================= relatórios de projeto (avulsos) =======================
  // Documentos independentes de tarefas, ligados a um projeto (espaço) ou gerais (space_id nulo).
  // Cada gravação guarda a versão anterior em report_versions (até MAX_REPORT_VERSIONS por relatório).
  reportRow(r, spaces) {
    return {
      id: +r.id, code: r.code, space_id: r.space_id == null ? null : +r.space_id, project: r.space_id == null ? '' : spaces?.get(+r.space_id) || '',
      title: r.title, status: r.status, template: !!r.template, kind: r.kind || '', version: +r.version,
      created_at: r.created_at, created_by: r.created_by, updated_at: r.updated_at, updated_by: r.updated_by,
    };
  }
  /** Lista (sem o conteúdo) do que a pessoa pode ver: convidado só vê relatórios dos projetos liberados. */
  async reportList(user) {
    const allowed = await this.allowedSpaces(user);
    const spaces = new Map((await this.db.all('SELECT id, name FROM spaces')).map(s => [+s.id, s.name]));
    const rows = await this.db.all('SELECT id, code, space_id, title, status, template, kind, version, created_at, created_by, updated_at, updated_by, doc FROM reports ORDER BY updated_at DESC, id DESC');
    return rows
      .filter(r => !allowed || (r.space_id != null && allowed.has(+r.space_id) && !r.template))
      .map(r => {
        let meta = {};
        try { meta = JSON.parse(r.doc).meta || {}; } catch { /* documento antigo */ }
        return { ...this.reportRow(r, spaces), client: meta.client || '', tipo: meta.tipo || '', imp: meta.imp, urg: meta.urg, tags: meta.tags || [], from: meta.from || '', to: meta.to || '' };
      });
  }
  async report(id, user) {
    const r = await this.db.get('SELECT * FROM reports WHERE id = ?', [int(id)]);
    if (!r) throw notFound('Relatório não encontrado.');
    const allowed = await this.allowedSpaces(user);
    if (allowed && (r.space_id == null || !allowed.has(+r.space_id) || r.template)) throw notFound('Relatório não encontrado.');
    const sp = r.space_id == null ? null : await this.db.get('SELECT name FROM spaces WHERE id = ?', [r.space_id]);
    return { ...this.reportRow(r, new Map(sp ? [[+r.space_id, sp.name]] : [])), doc: JSON.parse(r.doc) };
  }
  async reportSpace(v) {
    const sid = int(v);
    if (sid == null) return null;
    if (!(await this.db.get('SELECT id FROM spaces WHERE id = ?', [sid]))) throw notFound('Projeto (espaço) não encontrado.');
    return sid;
  }
  async nextReportCode(q) {
    return 'REL-' + String(await this.bumpSeq(q, 'report_seq')).padStart(4, '0');
  }
  async createReport(body, author) {
    const title = str(body.title, 160) || 'Relatório sem título';
    const space = await this.reportSpace(body.space_id);
    const doc = cleanDoc(body.doc || {});
    const status = REPORT_STATUS.some(s => s.k === body.status) ? body.status : 'draft';
    const template = body.template ? 1 : 0;
    let id, code;
    await this.mutate(`${template ? 'Modelo de relatório' : 'Relatório'} criado: ${title}`, author, async q => {
      code = template ? 'MOD' : await this.nextReportCode(q);
      const now = Date.now();
      id = (await q.get(`INSERT INTO reports (code, space_id, title, status, template, kind, doc, version, created_at, created_by, updated_at, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?) RETURNING id`, [code, space, title, status, template, str(body.kind, 30) || null, JSON.stringify(doc), now, n(author), now, n(author)])).id;
    }, { kind: 'report', snapshot: false });
    return { id: +id, code };
  }
  /** Grava título/projeto/status/conteúdo. base_version evita sobrescrever a edição de outra pessoa. */
  async updateReport(id, body, author) {
    const r = await this.db.get('SELECT * FROM reports WHERE id = ?', [int(id)]);
    if (!r) throw notFound('Relatório não encontrado.');
    if (body.base_version != null && +body.base_version !== +r.version) {
      throw new HttpError(409, `${r.updated_by || 'Outra pessoa'} salvou este relatório enquanto você editava (versão ${r.version}). Recarregue para ver a versão atual.`);
    }
    const title = body.title !== undefined ? str(body.title, 160) || r.title : r.title;
    const space = body.space_id !== undefined ? await this.reportSpace(body.space_id) : r.space_id;
    const status = body.status !== undefined ? (REPORT_STATUS.some(s => s.k === body.status) ? body.status : r.status) : r.status;
    const doc = body.doc !== undefined ? JSON.stringify(cleanDoc(body.doc)) : r.doc;
    const version = +r.version + 1;
    const what = status !== r.status ? ` → ${REPORT_STATUS.find(s => s.k === status).n}` : '';
    await this.mutate(`Relatório ${r.code} salvo (v${version})${what}: ${title}`, author, async q => {
      // Só grava se ninguém salvou depois da leitura (dois "Salvar" ao mesmo tempo: o segundo recebe 409).
      const upd = await q.get('UPDATE reports SET title = ?, space_id = ?, status = ?, doc = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ? RETURNING id',
        [title, space, status, doc, version, Date.now(), n(author), r.id, r.version]);
      if (!upd) throw new HttpError(409, 'Outra pessoa salvou este relatório enquanto você editava. Recarregue para ver a versão atual.');
      await q.run('INSERT INTO report_versions (report_id, version, at, author, title, status, doc) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.version, r.updated_at, n(r.updated_by), r.title, r.status, r.doc]);
      await q.run('DELETE FROM report_versions WHERE report_id = ? AND version <= ?', [r.id, version - 1 - MAX_REPORT_VERSIONS]);
    }, { kind: 'report', snapshot: false });
    return { version };
  }
  async deleteReport(id, author) {
    const r = await this.db.get('SELECT id, code, title FROM reports WHERE id = ?', [int(id)]);
    if (!r) throw notFound('Relatório não encontrado.');
    await this.mutate(`Relatório excluído: ${r.code} ${r.title}`, author, async q => {
      await q.run('DELETE FROM report_versions WHERE report_id = ?', [r.id]);
      await q.run('DELETE FROM reports WHERE id = ?', [r.id]);
    }, { kind: 'delete', snapshot: false });
  }
  /** Cópia (novo código, versão 1). Com template=true vira modelo; de um modelo sai um relatório. */
  async duplicateReport(id, body, author) {
    const r = await this.report(id);
    return this.createReport({
      title: str(body.title, 160) || (r.template && !body.template ? r.title : `${r.title} (cópia)`),
      space_id: body.space_id !== undefined ? body.space_id : r.space_id, doc: r.doc, kind: r.kind, template: !!body.template,
    }, author);
  }
  async reportVersions(id) {
    return (await this.db.all('SELECT id, version, at, author, title, status FROM report_versions WHERE report_id = ? ORDER BY version DESC', [int(id)]))
      .map(v => ({ id: +v.id, version: +v.version, at: v.at, author: v.author, title: v.title, status: v.status }));
  }
  async reportVersion(id, vid) {
    const v = await this.db.get('SELECT * FROM report_versions WHERE report_id = ? AND id = ?', [int(id), int(vid)]);
    if (!v) throw notFound('Versão não encontrada.');
    return { id: +v.id, version: +v.version, at: v.at, author: v.author, title: v.title, status: v.status, doc: JSON.parse(v.doc) };
  }
  /** Volta o conteúdo de uma versão anterior (vira uma versão nova; nada se perde). */
  async restoreReportVersion(id, vid, author) {
    const v = await this.reportVersion(id, vid);
    return this.updateReport(id, { title: v.title, doc: v.doc }, author);
  }
  /** Pacote exportado (.dav-relatorio.json) → relatório novo. O projeto é escolhido por quem importa. */
  async importReport(body, author) {
    const pkg = body.package || {};
    if (pkg.format !== FORMAT) throw bad('Arquivo não é um relatório exportado pelo sistema (.dav-relatorio.json).');
    const rep = pkg.report || {};
    return this.createReport({ title: rep.title, space_id: body.space_id ?? null, status: 'draft', kind: rep.kind, doc: rep.doc, template: !!body.template }, author);
  }

  // ======================= pessoas (contas) =======================
  // ======================= solicitações de tarefa =======================
  async request(id) {
    const r = await this.db.get('SELECT * FROM requests WHERE id = ?', [int(id)]);
    if (!r) throw notFound('Solicitação não encontrada.');
    return r;
  }
  async createRequest(body, requester) {
    if (!requester?.id) throw bad('Entre com a sua conta para solicitar.');
    const title = str(body.title, 300); if (!title) throw bad('Descreva a tarefa que você quer pedir.');
    const listId = int(body.list_id);
    const list = listId ? await this.db.get('SELECT id, space_id FROM lists WHERE id = ?', [listId]) : null;
    if (list) await this.assertSpace(requester, list.space_id);
    let id;
    await this.mutate(`Solicitação: ${title}`, requester.name, async q => {
      id = (await q.get('INSERT INTO requests (title, body, list_id, requester_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        [title, String(body.body || '').slice(0, 20000), list?.id ?? null, requester.id, 'pending', Date.now()])).id;
      for (const a of await q.all("SELECT id FROM users WHERE role = 'admin' AND active = 1 AND id <> ?", [requester.id]))
        await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [a.id, Date.now(), 'request', null, `${requester.name} solicitou uma tarefa: ${title}`, requester.name]);
    }, { kind: 'request', snapshot: false });
    return id;
  }
  async decideRequest(id, body, author) {
    const r = await this.request(id);
    if (r.status !== 'pending') throw new HttpError(409, 'Essa solicitação já foi respondida.');
    const accept = !!body.accept;
    const reply = String(body.reply || '').trim().slice(0, 2000) || null;
    let taskId = null;
    // Proposta de manutenção do DevCentral: a decisão vai primeiro para lá (aceitar abre o pull request draft).
    let dc = null;
    if (r.source === 'devcentral') dc = await this.devcentral('POST', '/api/central', { action: 'decide', id: r.external_id, accept });
    if (accept) {
      taskId = await this.createTask({ t: str(body.title, 300) || r.title, d: r.body, list_id: int(body.list_id) || r.list_id, priority: body.priority, due: body.due,
        ...(dc ? { tipo: 'Requisição de mudança' } : {}) }, author);
      await this.addLogRaw(taskId, `Criada a partir da solicitação #${r.id}`, author);
      if (dc?.pr_url) await this.comment(taskId, `🔀 Pull request (draft) aberto pelo DevCentral: ${dc.pr_url}`, 'DevCentral');
      else if (dc) await this.comment(taskId, `⚠️ Proposta aprovada no DevCentral, mas o pull request não foi aberto (${dc.error || 'erro'}). Abra pela tela de Operações do DevCentral.`, 'DevCentral');
    }
    await this.mutate(`Solicitação ${accept ? 'aceita' : 'recusada'}: ${r.title}`, author, async q => {
      await q.run('UPDATE requests SET status = ?, reply = ?, task_id = ?, decided_at = ?, decided_by = ? WHERE id = ?', [accept ? 'accepted' : 'rejected', reply, taskId, Date.now(), n(author), r.id]);
      const txt = accept ? `Sua solicitação foi aceita e virou a tarefa ${taskId}: ${r.title}${reply ? ` · ${reply}` : ''}`
        : `Sua solicitação foi recusada: ${r.title}${reply ? ` · Motivo: ${reply}` : ''}`;
      if (r.requester_id) await q.run('INSERT INTO notifications (user_id, at, kind, task_id, txt, actor) VALUES (?, ?, ?, ?, ?, ?)', [r.requester_id, Date.now(), 'request', taskId, txt, n(author)]);
    }, { kind: 'request', snapshot: false, taskId });
    return taskId;
  }
  async addLogRaw(taskId, txt, author) {
    await this.db.tx(q => this.log(q, taskId, txt, author));
  }

  async createUser(body, author) {
    const name = str(body.name, 60); if (!name) throw bad('Informe o nome.');
    if (await this.db.get('SELECT id FROM users WHERE name = ?', [name])) throw bad('Já existe alguém com esse nome.');
    const email = str(body.email, 120).toLowerCase() || null;
    if (email && (await this.db.get('SELECT id FROM users WHERE email = ?', [email]))) throw bad('Esse e-mail já está em uso.');
    const role = ROLES.includes(body.role) ? body.role : 'viewer';
    const count = (await this.db.get('SELECT COUNT(*) AS c FROM users')).c;
    let id;
    await this.mutate(`Pessoa adicionada: ${name}`, author, async q => {
      id = (await q.get('INSERT INTO users (name, email, role, color, created_at, invite_only) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        [name, email, role, userColor(count), Date.now(), RESTRICTED.includes(role) ? 1 : 0])).id;
      for (const s of (Array.isArray(body.spaces) ? body.spaces : []).map(Number)) if (await q.get('SELECT id FROM spaces WHERE id = ?', [s])) await q.run('INSERT INTO space_members (space_id, user_id) VALUES (?, ?)', [s, id]);
    }, { kind: 'people', snapshot: false });
    return id;
  }
  async updateUser(id, body, author) {
    const u = await this.db.get('SELECT * FROM users WHERE id = ?', [id]); if (!u) throw notFound('Pessoa não encontrada.');
    const next = { name: u.name, email: u.email, role: u.role, active: u.active, invite_only: u.invite_only || 0, notify_email: u.notify_email || 0 };
    if (body.name !== undefined && str(body.name, 60)) {
      const nm = str(body.name, 60);
      if (nm !== u.name && (await this.db.get('SELECT id FROM users WHERE name = ?', [nm]))) throw bad('Já existe alguém com esse nome.');
      next.name = nm;
    }
    if (body.email !== undefined) {
      const em = str(body.email, 120).toLowerCase() || null;
      if (em && em !== u.email && (await this.db.get('SELECT id FROM users WHERE email = ?', [em]))) throw bad('Esse e-mail já está em uso.');
      next.email = em;
    }
    if (body.role !== undefined && ROLES.includes(body.role)) next.role = body.role;
    if (body.inviteOnly !== undefined) next.invite_only = body.inviteOnly ? 1 : 0;
    if (body.notifyEmail !== undefined) next.notify_email = body.notifyEmail ? 1 : 0;
    if (body.active !== undefined) next.active = body.active ? 1 : 0;
    if (u.role === 'admin' && (next.role !== 'admin' || !next.active)) {
      const admins = (await this.db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND active = 1")).c;
      if (admins <= 1) throw bad('Precisa existir pelo menos um administrador ativo.');
    }
    await this.mutate(`Pessoa atualizada: ${next.name}`, author, async q => {
      await q.run('UPDATE users SET name = ?, email = ?, role = ?, active = ?, invite_only = ?, notify_email = ? WHERE id = ?', [next.name, next.email, next.role, next.active, next.invite_only, next.notify_email, id]);
      if (next.name !== u.name) await q.run('UPDATE logs SET author = ? WHERE author = ?', [next.name, u.name]);
    }, { kind: 'people', snapshot: false });
  }
  async setPasswordHash(id, hash) { await this.db.run('UPDATE users SET pass_hash = ? WHERE id = ?', [hash, id]); }
  async createInvite(userId, author) {
    const u = await this.db.get('SELECT * FROM users WHERE id = ?', [userId]); if (!u) throw notFound('Pessoa não encontrada.');
    const { randomBytes } = await import('node:crypto');
    const token = randomBytes(24).toString('base64url');
    const now = Date.now();
    await this.db.tx(async q => {
      await q.run('DELETE FROM invites WHERE user_id = ?', [userId]);
      await q.run('INSERT INTO invites (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [token, userId, now, now + 7 * 864e5]);
    });
    void author;
    return token;
  }
  async inviteUser(token) {
    const inv = await this.db.get('SELECT * FROM invites WHERE token = ?', [String(token || '')]);
    if (!inv || inv.expires_at < Date.now()) throw notFound('Convite inválido ou expirado. Peça um novo link.');
    const u = await this.db.get('SELECT id, name, email FROM users WHERE id = ?', [inv.user_id]);
    if (!u) throw notFound('Convite inválido.');
    return u;
  }
  async consumeInvite(token) { await this.db.run('DELETE FROM invites WHERE token = ?', [String(token || '')]); }
}

function validStatuses(arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 20) throw bad('Informe de 1 a 20 status.');
  const types = ['backlog', 'open', 'active', 'pause', 'done'];
  const seen = new Set();
  const out = arr.map((s, i) => {
    const n = str(s.n, 40); if (!n) throw bad('Todo status precisa de nome.');
    const type = types.includes(s.type) ? s.type : 'active';
    let k = type === 'done' ? 'done' : str(s.k, 30).replace(/[^\w-]/g, '') || 's' + (i + 1);
    if (seen.has(k)) k = k + '-' + (i + 1);
    seen.add(k);
    return { k, n, c: str(s.c, 20) || '#8a8f98', type };
  });
  if (out.filter(s => s.type === 'done').length !== 1) throw bad('A lista precisa de exatamente um status do tipo "Concluído".');
  return out;
}
function clamp(v, d) { v = parseInt(v, 10); return v >= 1 && v <= 3 ? v : d; }
