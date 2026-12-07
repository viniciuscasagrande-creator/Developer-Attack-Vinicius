// API REST + eventos em tempo real (Server-Sent Events).
import express from 'express';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './store.js';

const here = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = join(here, '..', '..', 'client', 'dist');

export function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Quem fez a mudança: nome escolhido no navegador, enviado no cabeçalho X-User.
  const who = req => {
    const raw = req.get('x-user');
    if (!raw) return null;
    try { return decodeURIComponent(raw).trim().slice(0, 60) || null; } catch { return null; }
  };
  const ok = (res, extra = {}) => res.json({ ok: true, rev: store.meta.rev, ...extra });
  const h = fn => (req, res, next) => { try { fn(req, res); } catch (e) { next(e); } };

  const api = express.Router();

  api.get('/health', (_req, res) => res.json({ ok: true, rev: store.meta.rev }));
  api.get('/state', h((_req, res) => res.json(store.getState())));
  api.get('/feed', h((req, res) => res.json(store.feed(Math.min(500, parseInt(req.query.limit, 10) || 80)))));
  api.get('/docs/:key', h((req, res) => {
    const text = store.doc(req.params.key);
    if (text == null) throw new HttpError(404, 'Documento não encontrado.');
    res.type('text/plain; charset=utf-8').send(text);
  }));

  api.post('/tasks', h((req, res) => ok(res, { id: store.createTask(req.body || {}, who(req)) })));
  api.patch('/tasks/:id', h((req, res) => { store.updateTask(req.params.id, req.body || {}, who(req)); ok(res); }));
  api.delete('/tasks/:id', h((req, res) => { store.deleteTask(req.params.id, who(req)); ok(res); }));
  api.post('/tasks/:id/status', h((req, res) => { store.setStatus(req.params.id, req.body?.status, who(req)); ok(res); }));
  api.post('/tasks/:id/subtasks', h((req, res) => { store.addSub(req.params.id, req.body?.t, who(req)); ok(res); }));
  api.patch('/tasks/:id/subtasks/:sid', h((req, res) => { store.toggleSub(req.params.id, +req.params.sid, !!req.body?.ok, who(req)); ok(res); }));
  api.delete('/tasks/:id/subtasks/:sid', h((req, res) => { store.deleteSub(req.params.id, +req.params.sid, who(req)); ok(res); }));
  api.post('/tasks/:id/comments', h((req, res) => { store.comment(req.params.id, req.body?.txt, who(req)); ok(res); }));

  api.patch('/etapas/:id', h((req, res) => { store.updateEtapa(+req.params.id, req.body || {}, who(req)); ok(res); }));
  api.post('/etapas/:id/start', h((req, res) => ok(res, { moved: store.startEtapa(+req.params.id, who(req)) })));
  api.patch('/ac/:id', h((req, res) => { store.updateAc(+req.params.id, !!req.body?.ok, who(req)); ok(res); }));
  api.patch('/pd/:id', h((req, res) => { store.updatePd(+req.params.id, req.body || {}, who(req)); ok(res); }));
  api.put('/cfg', h((req, res) => { store.updateCfg(req.body || {}, who(req)); ok(res); }));

  api.post('/undo', h((req, res) => ok(res, { label: store.undo(who(req)) })));
  api.get('/export', h((_req, res) => {
    const d = new Date().toISOString().slice(0, 10);
    res.set('Content-Disposition', `attachment; filename="painel-backup-${d}.json"`);
    res.json(store.getState());
  }));
  api.post('/import', h((req, res) => { store.importState(req.body, who(req)); ok(res); }));
  api.post('/reset', h((req, res) => { store.reset(who(req)); ok(res); }));

  // Tempo real: cada navegador conectado recebe {rev, author, txt} a cada mudança.
  api.get('/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write(`event: hello\ndata: ${JSON.stringify({ rev: store.meta.rev })}\n\n`);
    const off = store.subscribe(ev => res.write(`event: change\ndata: ${JSON.stringify(ev)}\n\n`));
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { off(); clearInterval(ping); });
  });

  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  // Produção: serve o React compilado.
  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(CLIENT_DIST, 'index.html')));
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Erro interno no servidor.' : err.message });
  });
  return app;
}
