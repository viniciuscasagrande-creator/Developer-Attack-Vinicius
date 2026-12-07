// Acesso ao banco com a mesma interface para dois motores:
//  - SQLite nativo do Node (node:sqlite): padrão local, arquivo em server/data/painel.db.
//  - Postgres (pg): usado quando DATABASE_URL/POSTGRES_URL existe (ex.: Neon na Vercel).
// Interface: all(sql, params), get(sql, params), run(sql, params), exec(sql), tx(async t => ...).
// O SQL usa "?" como marcador; no Postgres ele vira $1, $2…
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SEED_DIR = join(here, '..', 'seed');

const SCHEMA = dialect => {
  const ID = dialect === 'pg' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return `
    CREATE TABLE IF NOT EXISTS etapas (
      id INTEGER PRIMARY KEY, n TEXT NOT NULL, s TEXT, e TEXT, v TEXT, val TEXT NOT NULL DEFAULT 'pendente'
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, tela TEXT, tipo TEXT, imp INTEGER, urg INTEGER, etapa INTEGER,
      t TEXT NOT NULL, d TEXT, ref TEXT, status TEXT NOT NULL, resp TEXT, due TEXT,
      opened_at BIGINT, responded_at BIGINT, resolved_at BIGINT, pause_start BIGINT,
      paused_ms BIGINT NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS subtasks (
      id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      t TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS logs (
      id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      at BIGINT NOT NULL, txt TEXT NOT NULL, author TEXT
    );
    CREATE TABLE IF NOT EXISTS ac (id INTEGER PRIMARY KEY, t TEXT NOT NULL, links TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, at BIGINT);
    CREATE TABLE IF NOT EXISTS pd (id INTEGER PRIMARY KEY, q TEXT NOT NULL, c TEXT, links TEXT NOT NULL, dec TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS cfg (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (id ${ID}, at BIGINT NOT NULL, author TEXT, kind TEXT, task_id TEXT, txt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS snapshots (id ${ID}, at BIGINT NOT NULL, label TEXT, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS logs_task ON logs(task_id, at);
    CREATE INDEX IF NOT EXISTS subs_task ON subtasks(task_id, pos);
  `;
};

/** Fila simples: garante uma transação por vez numa conexão única. */
function mutex() {
  let last = Promise.resolve();
  return fn => {
    const run = last.then(fn, fn);
    last = run.catch(() => {});
    return run;
  };
}

const num = row => {
  if (!row) return row;
  for (const k in row) if (typeof row[k] === 'bigint') row[k] = Number(row[k]);
  return row;
};

// ---------- SQLite ----------
async function openSqlite(file) {
  const { DatabaseSync } = await import('node:sqlite');
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const ops = {
    all: async (sql, p = []) => raw.prepare(sql).all(...p).map(r => num({ ...r })),
    get: async (sql, p = []) => { const r = raw.prepare(sql).get(...p); return r ? num({ ...r }) : undefined; },
    run: async (sql, p = []) => { raw.prepare(sql).run(...p); },
    exec: async sql => { raw.exec(sql); },
  };
  const lock = mutex();
  return {
    dialect: 'sqlite',
    ...ops,
    tx: fn => lock(async () => {
      raw.exec('BEGIN');
      try { const r = await fn(ops); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    }),
    close: async () => raw.close(),
  };
}

// ---------- Postgres ----------
const toPg = sql => { let i = 0; return sql.replace(/\?/g, () => '$' + ++i); };

/**
 * client: algo com query(text, params) → {rows}. Se tiver connect() (pg.Pool), cada transação usa
 * uma conexão própria; senão (PGlite, conexão única) as transações entram numa fila.
 */
export function pgAdapter(client) {
  const wrap = q => ({
    all: async (sql, p = []) => (await q.query(toPg(sql), p)).rows.map(num),
    get: async (sql, p = []) => num((await q.query(toPg(sql), p)).rows[0]),
    run: async (sql, p = []) => { await q.query(toPg(sql), p); },
    exec: async sql => { if (q.exec) await q.exec(sql); else await q.query(sql); },
  });
  const lock = mutex();
  return {
    dialect: 'pg',
    ...wrap(client),
    tx: async fn => {
      if (client.connect) {
        const c = await client.connect();
        try {
          await c.query('BEGIN');
          const r = await fn(wrap(c));
          await c.query('COMMIT');
          return r;
        } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
      }
      return lock(async () => {
        await client.query('BEGIN');
        try { const r = await fn(wrap(client)); await client.query('COMMIT'); return r; } catch (e) { await client.query('ROLLBACK'); throw e; }
      });
    },
    close: async () => client.end?.() ?? client.close?.(),
  };
}

async function openPostgres(url) {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(20, v => (v === null ? null : Number(v))); // BIGINT → number
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX) || 3,
    idleTimeoutMillis: 5000,
    ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
  });
  return pgAdapter(pool);
}

/** Abre o banco certo para o ambiente e cria as tabelas. */
export async function openDb(opts = {}) {
  const url = opts.url ?? (process.env.DATABASE_URL || process.env.POSTGRES_URL);
  const db = opts.adapter || (url
    ? await openPostgres(url)
    : await openSqlite(opts.file || process.env.DB_FILE || join(here, '..', 'data', 'painel.db')));
  await db.exec(SCHEMA(db.dialect));
  return db;
}

export function readSeed() {
  return {
    state: JSON.parse(readFileSync(join(SEED_DIR, 'seed.json'), 'utf8')),
    ata: readFileSync(join(SEED_DIR, 'ata.md'), 'utf8'),
    transcricao: readFileSync(join(SEED_DIR, 'transcricao.txt'), 'utf8'),
  };
}
