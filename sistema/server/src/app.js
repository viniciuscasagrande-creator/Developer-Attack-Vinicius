// API REST + tempo real.
// Tempo real: SSE (/api/events) quando o servidor é um processo único; na Vercel (várias instâncias)
// o navegador consulta /api/health a cada poucos segundos e recarrega quando a revisão muda.
import { mailConfigured, sendMail, reportMail } from './mail.js';
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './store.js';
import { authConfig, isAuthed, session, checkPassword, sessionCookie, clearCookie, hashPassword, verifyPassword, passStamp } from './auth.js';

const here = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = join(here, '..', '..', 'client', 'dist');

/**
 * getStore: função que devolve (uma promessa de) Store. Permite iniciar o banco sob demanda na Vercel.
 * opts.realtime: 'sse' (processo único) ou 'poll' (serverless). opts.serveClient: servir o React compilado.
 */
export function createApp(getStore, { realtime = process.env.VERCEL ? 'poll' : 'sse', serveClient = !process.env.VERCEL, env = process.env } = {}) {
  const auth = authConfig(env);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
    });
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  // Limite de tentativas de login/convite por IP: 10 falhas em 15 min bloqueiam por 15 min.
  // Em memória (por instância): na Vercel cada instância conta à parte, o que ainda freia força bruta.
  const FAILS = new Map(), WIN = 15 * 60 * 1000, MAXF = 10;
  const failKey = req => req.ip || req.socket?.remoteAddress || '?';
  const blocked = req => {
    const f = FAILS.get(failKey(req));
    if (!f) return 0;
    if (Date.now() - f.t > WIN) { FAILS.delete(failKey(req)); return 0; }
    return f.n >= MAXF ? Math.ceil((f.t + WIN - Date.now()) / 60000) : 0;
  };
  const fail = req => {
    const k = failKey(req), f = FAILS.get(k);
    if (!f || Date.now() - f.t > WIN) FAILS.set(k, { n: 1, t: Date.now() }); else f.n++;
    if (FAILS.size > 5000) for (const [kk, v] of FAILS) if (Date.now() - v.t > WIN) FAILS.delete(kk);
  };
  const tooMany = (req, res) => {
    const m = blocked(req);
    if (!m) return false;
    res.set('Retry-After', String(m * 60)).status(429).json({ error: `Muitas tentativas. Tente de novo em ${m} min.` });
    return true;
  };

  // Quem está agindo: conta individual (cookie) ou, com a senha da equipe/local, o nome escolhido (cabeçalho x-user).
  const actor = async (req, store) => {
    const ses = auth.required ? session(req, auth) : null;
    if (ses?.uid) {
      const u = await store.db.get('SELECT id, name, role, active, pass_hash FROM users WHERE id = ?', [ses.uid]);
      if (u && u.active && u.pass_hash && ses.stamp === passStamp(u.pass_hash)) { delete u.pass_hash; return { ...u, personal: true }; }
      return null;
    }
    const raw = req.get('x-user');
    let name = null;
    try { name = raw ? decodeURIComponent(raw).trim().slice(0, 60) || null : null; } catch { name = null; }
    const u = name ? await store.db.get('SELECT id, name, role, active, invite_only, pass_hash FROM users WHERE name = ?', [name]) : null;
    // Quem entra só por convite (ou já tem conta própria) não pode ser usado com a senha da equipe.
    if (u && auth.required && (u.invite_only || u.pass_hash)) throw new HttpError(403, `${u.name} entra só com a própria conta (link de convite).`);
    if (u && !u.active) throw new HttpError(403, `${u.name} está desativado.`);
    if (u) { delete u.pass_hash; delete u.invite_only; }
    return u ? { ...u, personal: false } : { id: null, name, role: 'member', personal: false };
  };
  // Encaminha erros de handlers assíncronos para o tratador de erros. need: 'member' | 'admin'.
  const RANK = { viewer: -1, guest: 0, member: 1, admin: 2 };
  const h = (fn, need = null) => async (req, res, next) => {
    try {
      const store = await getStore();
      req.actor = await actor(req, store);
      if (!req.actor) return res.status(401).json({ error: 'login' });
      // Com a senha da equipe, um nome que não está cadastrado só lê: para gravar é preciso ser uma pessoa da lista.
      if (need && auth.required && !req.actor.id) throw new HttpError(403, 'Escolha quem você é (Trocar de pessoa) para fazer alterações.');
      if (need && RANK[req.actor.role] < RANK[need]) {
        throw new HttpError(403, req.actor.role === 'viewer' ? 'Seu acesso é somente para visualização.' : need === 'admin' ? 'Só administradores podem fazer isso.' : 'Convidados só podem ver e comentar.');
      }
      await fn(req, res, store);
    } catch (e) { next(e); }
  };
  const who = req => req.actor?.name || null;
  const ok = async (res, store, extra = {}) => res.json({ ok: true, rev: (await store.meta()).rev, ...extra });
  const M = 'member', A = 'admin';

  const api = express.Router();

  // Segredo das sessões: SESSION_SECRET, ou um aleatório guardado no banco (igual em todas as instâncias).
  api.use(async (_req, _res, next) => {
    if (auth.secret || auth.misconfigured) return next(); // local (sem senha) também: convite e login por e-mail assinam o cookie
    try { auth.secret = await (await getStore()).sessionSecret(); next(); } catch (e) { next(e); }
  });

  // ---------- abertas ----------
  api.get('/health', async (req, res, next) => {
    try {
      const authed = isAuthed(req, auth);
      const base = { ok: true, realtime, authRequired: auth.required, authed, misconfigured: auth.misconfigured };
      if (!authed || auth.misconfigured) return res.json(base);
      const store = await getStore();
      res.json({ ...base, ...(await store.meta()) });
    } catch (e) { next(e); }
  });

  // Login: { email, password } (conta individual) ou { password } (senha da equipe).
  api.post('/login', async (req, res, next) => {
    try {
      if (auth.misconfigured) return res.status(503).json({ error: 'Defina APP_PASSWORD nas variáveis de ambiente.' });
      if (tooMany(req, res)) return;
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (email) {
        const store = await getStore();
        const u = await store.db.get('SELECT id, name, pass_hash, active FROM users WHERE email = ?', [email]);
        if (!u || !u.active || !verifyPassword(password, u.pass_hash)) {
          fail(req);
          await new Promise(r => setTimeout(r, 600));
          return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        }
        return res.set('Set-Cookie', sessionCookie(auth, u.id, u.pass_hash)).json({ ok: true, user: { id: u.id, name: u.name } });
      }
      if (!auth.required) return res.json({ ok: true });
      if (!checkPassword(password, auth)) {
        fail(req);
        await new Promise(r => setTimeout(r, 600)); // freia tentativas em sequência
        return res.status(401).json({ error: 'Senha incorreta.' });
      }
      res.set('Set-Cookie', sessionCookie(auth)).json({ ok: true });
    } catch (e) { next(e); }
  });
  api.post('/logout', (_req, res) => res.set('Set-Cookie', clearCookie(auth)).json({ ok: true }));

  // Convite: o link /convite/<token> mostra o nome e deixa a pessoa criar a própria senha.
  api.get('/invite/:token', async (req, res, next) => {
    try {
      if (tooMany(req, res)) return;
      let u;
      try { u = await (await getStore()).inviteUser(req.params.token); } catch (e) { fail(req); throw e; }
      res.json({ name: u.name, email: u.email || '' }); } catch (e) { next(e); }
  });
  api.post('/invite/:token', async (req, res, next) => {
    try {
      if (tooMany(req, res)) return;
      const store = await getStore();
      let u;
      try { u = await store.inviteUser(req.params.token); } catch (e) { fail(req); throw e; }
      const password = String(req.body?.password || '');
      if (password.length < 8) throw new HttpError(400, 'A senha precisa de pelo menos 8 caracteres.');
      const email = String(req.body?.email || u.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Informe um e-mail válido.');
      const other = await store.db.get('SELECT id FROM users WHERE email = ? AND id <> ?', [email, u.id]);
      if (other) throw new HttpError(400, 'Esse e-mail já está em uso.');
      const ph = hashPassword(password);
      await store.db.run('UPDATE users SET email = ?, pass_hash = ? WHERE id = ?', [email, ph, u.id]);
      await store.consumeInvite(req.params.token);
      res.set('Set-Cookie', sessionCookie(auth, u.id, ph)).json({ ok: true, user: { id: u.id, name: u.name } });
    } catch (e) { next(e); }
  });

  // Integração DevCentral: alerta → tarefa. Autenticada pela chave DEVCENTRAL_TOKEN (Bearer), não pelo login.
  api.post('/integrations/devcentral', async (req, res, next) => {
    try {
      const token = String(env.DEVCENTRAL_TOKEN || '').trim();
      if (!token) throw new HttpError(503, 'Integração com o DevCentral não configurada.');
      const got = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim());
      const want = Buffer.from(token);
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'Chave de integração inválida.');
      const store = await getStore();
      // Alerta → tarefa; proposta de manutenção → solicitação na Caixa do administrador.
      res.json({ ok: true, ...(req.body?.proposal ? await store.ingestDevcentralProposal(req.body.proposal) : await store.ingestDevcentralAlert(req.body?.alert || {})) });
    } catch (e) { next(e); }
  });

  // ---------- protegidas ----------
  api.use((req, res, next) => {
    if (auth.misconfigured) return res.status(503).json({ error: 'Sistema sem senha configurada (APP_PASSWORD).' });
    if (!isAuthed(req, auth)) return res.status(401).json({ error: 'login' });
    next();
  });

  api.get('/me', h(async (req, res) => res.json({ id: req.actor.id, name: req.actor.name, role: req.actor.role, personal: req.actor.personal })));
  api.get('/state', h(async (req, res, store) => res.json({
    ...(await store.getState(store.db, { forUser: req.actor.id, role: req.actor.role })),
    reports: await store.reportList(req.actor),
    me: { id: req.actor.id, name: req.actor.name, role: req.actor.role, personal: req.actor.personal },
  })));
  api.get('/feed', h(async (req, res, store) => res.json(await store.feed(Math.min(500, parseInt(req.query.limit, 10) || 80), req.actor))));
  api.get('/pages/:id', h(async (req, res, store) => { const p = await store.page(+req.params.id); await store.assertSpace(req.actor, p.space_id); res.json(p); }));
  api.get('/attachments/:id', h(async (req, res, store) => {
    const a = await store.attachment(+req.params.id);
    await store.assertTask(req.actor, a.task_id);
    const safe = a.name.replace(/[^\w.\- ]/g, '_');
    res.set({ 'Content-Type': a.mime || 'application/octet-stream', 'Content-Disposition': `${req.query.dl ? 'attachment' : 'inline'}; filename="${safe}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'" });
    res.send(Buffer.from(a.data, 'base64'));
  }));

  // espaços / pastas / listas
  api.post('/spaces', h(async (req, res, store) => ok(res, store, { id: await store.createSpace(req.body || {}, who(req)) }), M));
  api.patch('/spaces/:id', h(async (req, res, store) => { await store.updateSpace(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/spaces/:id', h(async (req, res, store) => { await store.deleteSpace(+req.params.id, who(req)); await ok(res, store); }, A));
  // DevCentral: status dos projetos, vínculo espaço → projeto, propostas pendentes e importação de tarefas.
  api.get('/devcentral/projects', h(async (req, res, store) => res.json({ projects: await store.devcentralProjects() }), M));
  api.put('/spaces/:id/devcentral', h(async (req, res, store) => { await store.setSpaceDevcentral(+req.params.id, req.body?.project_id, who(req)); await ok(res, store); }, A));
  api.post('/devcentral/sync', h(async (req, res, store) => ok(res, store, await store.syncDevcentral()), A));
  api.post('/devcentral/import-tasks', h(async (req, res, store) => ok(res, store, await store.importDevcentralTasks(who(req))), A));
  api.post('/folders', h(async (req, res, store) => ok(res, store, { id: await store.createFolder(req.body || {}, who(req)) }), M));
  api.patch('/folders/:id', h(async (req, res, store) => { await store.updateFolder(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/folders/:id', h(async (req, res, store) => { await store.deleteFolder(+req.params.id, who(req)); await ok(res, store); }, A));
  api.post('/lists', h(async (req, res, store) => ok(res, store, { id: await store.createList(req.body || {}, who(req)) }), M));
  api.patch('/lists/:id', h(async (req, res, store) => { await store.updateList(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/lists/:id', h(async (req, res, store) => { await store.deleteList(+req.params.id, who(req)); await ok(res, store); }, A));
  api.post('/tags', h(async (req, res, store) => ok(res, store, { id: await store.createTag(req.body || {}, who(req)) }), M));
  api.patch('/tags/:id', h(async (req, res, store) => { await store.updateTag(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/tags/:id', h(async (req, res, store) => { await store.deleteTag(+req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/fields', h(async (req, res, store) => ok(res, store, { id: await store.createField(req.body || {}, who(req)) }), M));
  api.patch('/fields/:id', h(async (req, res, store) => { await store.updateField(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/fields/:id', h(async (req, res, store) => { await store.deleteField(+req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/views', h(async (req, res, store) => ok(res, store, { id: await store.createView(req.body || {}, who(req)) }), M));
  api.delete('/views/:id', h(async (req, res, store) => { await store.deleteView(+req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/requests', h(async (req, res, store) => ok(res, store, { id: await store.createRequest(req.body || {}, req.actor) })));
  api.post('/requests/:id/decide', h(async (req, res, store) => ok(res, store, { task: await store.decideRequest(req.params.id, req.body || {}, who(req)) }), A));
  api.post('/pages', h(async (req, res, store) => ok(res, store, { id: await store.createPage(req.body || {}, who(req)) }), M));
  api.patch('/pages/:id', h(async (req, res, store) => { await store.updatePage(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/pages/:id', h(async (req, res, store) => { await store.deletePage(+req.params.id, who(req)); await ok(res, store); }, M));

  // tarefas
  api.post('/tasks', h(async (req, res, store) => ok(res, store, { id: await store.createTask(req.body || {}, who(req)) }), M));
  api.patch('/tasks/:id', h(async (req, res, store) => { await store.updateTask(req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/tasks/:id', h(async (req, res, store) => { await store.deleteTask(req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/status', h(async (req, res, store) => { await store.setStatus(req.params.id, req.body?.status, who(req)); await ok(res, store); }, M));
  api.put('/tasks/:id/assignees', h(async (req, res, store) => { await store.setAssignees(req.params.id, req.body?.users, who(req)); await ok(res, store); }, M));
  api.put('/tasks/:id/tags', h(async (req, res, store) => { await store.setTags(req.params.id, req.body?.tags, who(req)); await ok(res, store); }, M));
  api.put('/tasks/:id/fields/:fid', h(async (req, res, store) => { await store.setField(req.params.id, +req.params.fid, req.body?.value, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/deps', h(async (req, res, store) => { await store.addDep(req.params.id, String(req.body?.depends_on || ''), who(req)); await ok(res, store); }, M));
  api.delete('/tasks/:id/deps/:dep', h(async (req, res, store) => { await store.removeDep(req.params.id, req.params.dep, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/attachments', h(async (req, res, store) => ok(res, store, { id: await store.addAttachment(req.params.id, req.body || {}, who(req)) }), M));
  api.delete('/attachments/:id', h(async (req, res, store) => { await store.deleteAttachment(+req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/timer/start', h(async (req, res, store) => { await store.startTimer(req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/timer/stop', h(async (req, res, store) => { await store.stopTimer(req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/time', h(async (req, res, store) => { await store.addTime(req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.delete('/time/:id', h(async (req, res, store) => { await store.deleteTime(+req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/subtasks', h(async (req, res, store) => { await store.addSub(req.params.id, req.body?.t, who(req)); await ok(res, store); }, M));
  api.patch('/tasks/:id/subtasks/:sid', h(async (req, res, store) => { await store.toggleSub(req.params.id, +req.params.sid, !!req.body?.ok, who(req)); await ok(res, store); }, M));
  api.delete('/tasks/:id/subtasks/:sid', h(async (req, res, store) => { await store.deleteSub(req.params.id, +req.params.sid, who(req)); await ok(res, store); }, M));
  api.post('/tasks/:id/comments', h(async (req, res, store) => { await store.assertTask(req.actor, req.params.id); await store.comment(req.params.id, req.body?.txt, who(req)); await ok(res, store); }, 'guest'));

  // etapas, aceite, pendências, SLA
  api.patch('/lists/:lid/stages/:num', h(async (req, res, store) => { await store.updateEtapa(+req.params.num, req.body || {}, who(req), +req.params.lid); await ok(res, store); }, M));
  api.post('/lists/:lid/stages/:num/start', h(async (req, res, store) => ok(res, store, { moved: await store.startEtapa(+req.params.num, who(req), +req.params.lid) }), M));
  api.patch('/etapas/:id', h(async (req, res, store) => { await store.updateEtapa(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.post('/etapas/:id/start', h(async (req, res, store) => ok(res, store, { moved: await store.startEtapa(+req.params.id, who(req)) }), M));
  api.patch('/ac/:id', h(async (req, res, store) => { await store.updateAc(+req.params.id, !!req.body?.ok, who(req)); await ok(res, store); }, M));
  api.patch('/pd/:id', h(async (req, res, store) => { await store.updatePd(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, M));
  api.put('/tower/alerts/:key', h(async (req, res, store) => { await store.setTowerAlert(req.params.key, req.body || {}, who(req), req.actor); await ok(res, store); }, M));
  api.put('/cfg', h(async (req, res, store) => { await store.updateCfg(req.body || {}, who(req)); await ok(res, store); }, A));

  // notificações
  api.post('/notifications/read', h(async (req, res, store) => { await store.markRead(req.actor.id, req.body?.ids === 'all' ? 'all' : req.body?.ids); res.json({ ok: true }); }));

  // pessoas
  api.post('/users', h(async (req, res, store) => ok(res, store, { id: await store.createUser(req.body || {}, who(req)) }), A));
  api.patch('/users/:id', h(async (req, res, store) => { await store.updateUser(+req.params.id, req.body || {}, who(req)); await ok(res, store); }, A));
  api.post('/users/:id/invite', h(async (req, res, store) => res.json({ ok: true, token: await store.createInvite(+req.params.id, who(req)) }), A));
  // Cada pessoa liga/desliga o próprio aviso por e-mail (e informa o e-mail, se ainda não tiver).
  api.post('/me/notify-email', h(async (req, res, store) => {
    if (!req.actor.id) throw new HttpError(400, 'Escolha quem você é para configurar.');
    const body = { notifyEmail: !!req.body?.on };
    if (req.body?.email !== undefined) body.email = req.body.email;
    const cur = await store.db.get('SELECT email FROM users WHERE id = ?', [req.actor.id]);
    if (body.notifyEmail && !(body.email || cur?.email)) throw new HttpError(400, 'Informe um e-mail.');
    if (body.email !== undefined && body.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(body.email).trim())) throw new HttpError(400, 'Informe um e-mail válido.');
    await store.updateUser(req.actor.id, body, who(req));
    await ok(res, store, { mail: mailConfigured() });
  }));
  // Documento (Word, PDF, Excel, texto) lido no navegador e transformado em tarefas.
  api.post('/import/tasks', h(async (req, res, store) => {
    const b = req.body || {};
    if (b.list_id) await store.assertSpace(req.actor, (await store.list(+b.list_id)).space_id);
    if (b.new_list?.space_id) await store.assertSpace(req.actor, +b.new_list.space_id);
    await ok(res, store, await store.importTasks(b, who(req)));
  }, M));
  // Relatórios de projeto (avulsos): documento próprio, com versões, exportação e importação.
  const canSeeReport = async (req, store) => store.report(req.params.id, req.actor); // convidado: só dos projetos liberados
  api.get('/reports', h(async (req, res, store) => res.json(await store.reportList(req.actor))));
  api.get('/reports/:id', h(async (req, res, store) => res.json(await canSeeReport(req, store))));
  api.post('/reports', h(async (req, res, store) => ok(res, store, await store.createReport(req.body || {}, who(req))), M));
  api.patch('/reports/:id', h(async (req, res, store) => ok(res, store, await store.updateReport(req.params.id, req.body || {}, who(req))), M));
  api.delete('/reports/:id', h(async (req, res, store) => { await store.deleteReport(req.params.id, who(req)); await ok(res, store); }, M));
  api.post('/reports/:id/duplicate', h(async (req, res, store) => ok(res, store, await store.duplicateReport(req.params.id, req.body || {}, who(req))), M));
  api.get('/reports/:id/versions', h(async (req, res, store) => { await canSeeReport(req, store); res.json(await store.reportVersions(req.params.id)); }));
  api.get('/reports/:id/versions/:vid', h(async (req, res, store) => { await canSeeReport(req, store); res.json(await store.reportVersion(req.params.id, req.params.vid)); }));
  api.post('/reports/:id/versions/:vid/restore', h(async (req, res, store) => ok(res, store, await store.restoreReportVersion(req.params.id, req.params.vid, who(req))), M));
  api.post('/reports-import', h(async (req, res, store) => ok(res, store, await store.importReport(req.body || {}, who(req))), M));

  // Relatório (PDF/Excel/Word gerado no navegador) enviado por e-mail como anexo.
  api.post('/reports/email', h(async (req, res, store) => {
    const b = req.body || {};
    const to = [...new Set((Array.isArray(b.to) ? b.to : String(b.to || '').split(/[,;\s]+/)).map(x => String(x).trim()).filter(Boolean))];
    if (!to.length) throw new HttpError(400, 'Informe pelo menos um e-mail.');
    if (to.length > 10) throw new HttpError(400, 'No máximo 10 destinatários.');
    const bad = to.find(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (bad) throw new HttpError(400, `E-mail inválido: ${bad}`);
    const files = (Array.isArray(b.files) ? b.files : []).filter(f => f && /\.(pdf|xlsx|docx)$/i.test(String(f.filename || '')) && typeof f.content === 'string');
    if (!files.length) throw new HttpError(400, 'Nenhum arquivo para anexar.');
    if (files.length > 3 || files.some(f => !/^[A-Za-z0-9+/=]+$/.test(f.content))) throw new HttpError(400, 'Anexo inválido.');
    if (files.reduce((s, f) => s + f.content.length * 0.75, 0) > 3 * 1024 * 1024) throw new HttpError(400, 'Relatório grande demais para e-mail (máx. 3 MB). Baixe o arquivo e envie por outro meio.');
    if (store.mailer === sendMail && !mailConfigured()) throw new HttpError(400, 'O envio de e-mail não está configurado no servidor (RESEND_API_KEY ou SMTP_URL).');
    const files2 = files.map(f => ({ filename: String(f.filename).replace(/[^\w.\-]+/g, '_').slice(0, 120), content: f.content }));
    try {
      await store.mailer(reportMail({ to, subject: b.subject, message: b.message, summary: Array.isArray(b.summary) ? b.summary : [], files: files2, sender: who(req), label: b.label }));
    } catch (e) { throw new HttpError(502, 'Não foi possível enviar o e-mail: ' + e.message); }
    res.json({ ok: true, sent: to.length });
  }, M));
  api.post('/me/password', h(async (req, res, store) => {
    if (!req.actor.personal) throw new HttpError(400, 'Entre com a sua conta para trocar a senha.');
    const u = await store.db.get('SELECT pass_hash FROM users WHERE id = ?', [req.actor.id]);
    if (!verifyPassword(String(req.body?.current || ''), u.pass_hash)) throw new HttpError(400, 'Senha atual incorreta.');
    if (String(req.body?.password || '').length < 8) throw new HttpError(400, 'A nova senha precisa de pelo menos 8 caracteres.');
    const ph = hashPassword(req.body.password);
    await store.setPasswordHash(req.actor.id, ph);
    // As outras sessões desta conta caem; esta continua com um cookie novo.
    res.set('Set-Cookie', sessionCookie(auth, req.actor.id, ph)).json({ ok: true });
  }));

  api.post('/undo', h(async (req, res, store) => ok(res, store, { label: await store.undo(who(req)) }), M));
  api.put('/users/:id/spaces', h(async (req, res, store) => { await store.setSpaceMembers(+req.params.id, req.body?.spaces, who(req)); await ok(res, store); }, A));
  api.get('/export', h(async (_req, res, store) => {
    res.set('Content-Disposition', `attachment; filename="painel-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    const S = await store.getState(); delete S.users;
    res.json(S);
  }, M));
  api.post('/import', h(async (req, res, store) => { await store.importState(req.body, who(req)); await ok(res, store); }, A));
  api.post('/reset', h(async (req, res, store) => { await store.reset(who(req)); await ok(res, store); }, A));

  if (realtime === 'sse') {
    api.get('/events', h(async (req, res, store) => {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      res.write(`event: hello\ndata: ${JSON.stringify(await store.meta())}\n\n`);
      // Convidado recebe só o aviso de mudança (sem o texto, que pode ser de outro projeto).
      const restricted = ['guest', 'viewer'].includes(req.actor.role);
      const off = store.subscribe(ev => res.write(`event: change\ndata: ${JSON.stringify(restricted ? { rev: ev.rev, at: ev.at } : ev)}\n\n`));
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { off(); clearInterval(ping); });
    }));
  }

  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  if (serveClient && existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(CLIENT_DIST, 'index.html')));
  }

  app.use((err, _req, res, _next) => {
    // Postgres recusa id que não é número ou fora da faixa (22P02 / 22003): é pedido inválido, não erro do servidor.
    const badId = ['22P02', '22003'].includes(err.code);
    const status = err.status || (err.type === 'entity.parse.failed' || badId ? 400 : 500);
    if (status === 500) console.error(err);
    // 503 = configuração pendente (banco, senha): a mensagem explica o que fazer.
    res.status(status).json({ error: status === 500 ? 'Erro interno no servidor.' : badId ? 'Identificador inválido.' : err.message });
  });
  return app;
}
