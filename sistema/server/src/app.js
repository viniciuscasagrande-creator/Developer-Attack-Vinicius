// API REST + tempo real.
// Tempo real: SSE (/api/events) quando o servidor é um processo único; na Vercel (várias instâncias)
// o navegador consulta /api/health a cada poucos segundos e recarrega quando a revisão muda.
import express from 'express';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './store.js';
import { authConfig, isAuthed, checkPassword, sessionCookie, clearCookie } from './auth.js';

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
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  const who = req => {
    const raw = req.get('x-user');
    if (!raw) return null;
    try { return decodeURIComponent(raw).trim().slice(0, 60) || null; } catch { return null; }
  };
  // Encaminha erros de handlers assíncronos para o tratador de erros.
  const h = fn => async (req, res, next) => {
    try { await fn(req, res, await getStore()); } catch (e) { next(e); }
  };
  const ok = async (res, store, extra = {}) => res.json({ ok: true, rev: (await store.meta()).rev, ...extra });

  const api = express.Router();

  // ---------- abertas ----------
  api.get('/health', h(async (req, res, store) => {
    const authed = isAuthed(req, auth);
    const base = { ok: true, realtime, authRequired: auth.required, authed, misconfigured: auth.misconfigured };
    res.json(authed && !auth.misconfigured ? { ...base, ...(await store.meta()) } : base);
  }));

  api.post('/login', async (req, res) => {
    if (auth.misconfigured) return res.status(503).json({ error: 'Defina APP_PASSWORD nas variáveis de ambiente.' });
    if (!auth.required) return res.json({ ok: true });
    if (!checkPassword(req.body?.password || '', auth)) {
      await new Promise(r => setTimeout(r, 600)); // freia tentativas em sequência
      return res.status(401).json({ error: 'Senha incorreta.' });
    }
    res.set('Set-Cookie', sessionCookie(auth)).json({ ok: true });
  });
  api.post('/logout', (_req, res) => res.set('Set-Cookie', clearCookie(auth)).json({ ok: true }));

  // ---------- protegidas ----------
  api.use((req, res, next) => {
    if (auth.misconfigured) return res.status(503).json({ error: 'Sistema sem senha configurada (APP_PASSWORD).' });
    if (!isAuthed(req, auth)) return res.status(401).json({ error: 'login' });
    next();
  });

  api.get('/state', h(async (_req, res, store) => res.json(await store.getState())));
  api.get('/feed', h(async (req, res, store) => res.json(await store.feed(Math.min(500, parseInt(req.query.limit, 10) || 80)))));
  api.get('/docs/:key', h(async (req, res, store) => {
    const text = await store.doc(req.params.key);
    if (text == null) throw new HttpError(404, 'Documento não encontrado.');
    res.type('text/plain; charset=utf-8').send(text);
  }));

  api.post('/tasks', h(async (req, res, store) => ok(res, store, { id: await store.createTask(req.body || {}, who(req)) })));
  api.patch('/tasks/:id', h(async (req, res, store) => { await store.updateTask(req.params.id, req.body || {}, who(req)); await ok(res, store); }));
  api.delete('/tasks/:id', h(async (req, res, store) => { await store.deleteTask(req.params.id, who(req)); await ok(res, store); }));
  api.post('/tasks/:id/status', h(async (req, res, store) => { await store.setStatus(req.params.id, req.body?.status, who(req)); await ok(res, store); }));
  api.post('/tasks/:id/subtasks', h(async (req, res, store) => { await store.addSub(req.params.id, req.body?.t, who(req)); await ok(res, store); }));
  api.patch('/tasks/:id/subtasks/:sid', h(async (req, res, store) => { await store.toggleSub(req.params.id, +req.params.sid, !!req.body?.ok, who(req)); await ok(res, store); }));
  api.delete('/tasks/:id/subtasks/:sid', h(async (req, res, store) => { await store.deleteSub(req.params.id, +req.params.sid, who(req)); await ok(res, store); }));
  api.post('/tasks/:id/comments', h(async (req, res, store) => { await store.comment(req.params.id, req.body?.txt, who(req)); await ok(res, store); }));

  api.patch('/etapas/:id', h(async (req, res, store) => { await store.updateEtapa(+req.params.id, req.body || {}, who(req)); await ok(res, store); }));
  api.post('/etapas/:id/start', h(async (req, res, store) => ok(res, store, { moved: await store.startEtapa(+req.params.id, who(req)) })));
  api.patch('/ac/:id', h(async (req, res, store) => { await store.updateAc(+req.params.id, !!req.body?.ok, who(req)); await ok(res, store); }));
  api.patch('/pd/:id', h(async (req, res, store) => { await store.updatePd(+req.params.id, req.body || {}, who(req)); await ok(res, store); }));
  api.put('/cfg', h(async (req, res, store) => { await store.updateCfg(req.body || {}, who(req)); await ok(res, store); }));

  api.post('/undo', h(async (req, res, store) => ok(res, store, { label: await store.undo(who(req)) })));
  api.get('/export', h(async (_req, res, store) => {
    res.set('Content-Disposition', `attachment; filename="painel-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(await store.getState());
  }));
  api.post('/import', h(async (req, res, store) => { await store.importState(req.body, who(req)); await ok(res, store); }));
  api.post('/reset', h(async (req, res, store) => { await store.reset(who(req)); await ok(res, store); }));

  if (realtime === 'sse') {
    api.get('/events', h(async (req, res, store) => {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      res.write(`event: hello\ndata: ${JSON.stringify(await store.meta())}\n\n`);
      const off = store.subscribe(ev => res.write(`event: change\ndata: ${JSON.stringify(ev)}\n\n`));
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
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status === 500) console.error(err);
    // 503 = configuração pendente (banco, senha): a mensagem explica o que fazer.
    res.status(status).json({ error: status === 500 ? 'Erro interno no servidor.' : err.message });
  });
  return app;
}
