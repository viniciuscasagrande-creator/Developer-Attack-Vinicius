// Banco SQLite nativo do Node (node:sqlite). Arquivo em server/data/painel.db.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SEED_DIR = join(here, '..', 'seed');

export function openDb(file = process.env.DB_FILE || join(here, '..', 'data', 'painel.db')) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS etapas (
      id INTEGER PRIMARY KEY, n TEXT NOT NULL, s TEXT, e TEXT, v TEXT, val TEXT NOT NULL DEFAULT 'pendente'
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, tela TEXT, tipo TEXT, imp INTEGER, urg INTEGER, etapa INTEGER,
      t TEXT NOT NULL, d TEXT, ref TEXT, status TEXT NOT NULL, resp TEXT, due TEXT,
      opened_at INTEGER, responded_at INTEGER, resolved_at INTEGER, pause_start INTEGER,
      paused_ms INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS subtasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      t TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      at INTEGER NOT NULL, txt TEXT NOT NULL, author TEXT
    );
    CREATE TABLE IF NOT EXISTS ac (
      id INTEGER PRIMARY KEY, t TEXT NOT NULL, links TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, at INTEGER
    );
    CREATE TABLE IF NOT EXISTS pd (
      id INTEGER PRIMARY KEY, q TEXT NOT NULL, c TEXT, links TEXT NOT NULL, dec TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS cfg (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, text TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, author TEXT, kind TEXT, task_id TEXT, txt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, label TEXT, json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS logs_task ON logs(task_id, at DESC);
    CREATE INDEX IF NOT EXISTS subs_task ON subtasks(task_id, pos);
  `);
  return db;
}

export function readSeed() {
  return {
    state: JSON.parse(readFileSync(join(SEED_DIR, 'seed.json'), 'utf8')),
    ata: readFileSync(join(SEED_DIR, 'ata.md'), 'utf8'),
    transcricao: readFileSync(join(SEED_DIR, 'transcricao.txt'), 'utf8'),
  };
}
