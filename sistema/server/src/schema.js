// Esquema v2 (estilo ClickUp) e migração automática a partir do v1 (painel único do Radar).
// Roda na abertura do banco, numa transação; no Postgres usa trava (advisory lock) para várias instâncias.
import { readSeed } from './db.js';
import { RADAR_STATUSES, TCOL } from '../../shared/domain.js';

export const SCHEMA_VERSION = 9;

// Relatórios de projeto (avulsos, sem ligação com tarefas) e as versões anteriores de cada um.
const REPORT_TABLES = ID => [
  `CREATE TABLE IF NOT EXISTS reports (id ${ID}, code TEXT NOT NULL, space_id BIGINT, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
    template INTEGER NOT NULL DEFAULT 0, kind TEXT, doc TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    created_at BIGINT, created_by TEXT, updated_at BIGINT, updated_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS report_versions (id ${ID}, report_id BIGINT NOT NULL, version INTEGER NOT NULL, at BIGINT, author TEXT,
    title TEXT, status TEXT, doc TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS report_versions_r ON report_versions(report_id, version)',
];

const T = dialect => {
  const ID = dialect === 'pg' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  return [
    ...REPORT_TABLES(ID),
    `CREATE TABLE IF NOT EXISTS cfg (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS users (id ${ID}, name TEXT NOT NULL, email TEXT UNIQUE, pass_hash TEXT, role TEXT NOT NULL DEFAULT 'member',
      color TEXT, active INTEGER NOT NULL DEFAULT 1, created_at BIGINT, invite_only INTEGER NOT NULL DEFAULT 0, notify_email INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, user_id BIGINT NOT NULL, created_at BIGINT, expires_at BIGINT)`,
    `CREATE TABLE IF NOT EXISTS spaces (id ${ID}, name TEXT NOT NULL, color TEXT, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS folders (id ${ID}, space_id BIGINT NOT NULL, name TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS lists (id ${ID}, space_id BIGINT NOT NULL, folder_id BIGINT, name TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0,
      statuses TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'simple', settings TEXT NOT NULL DEFAULT '{}')`,
    `CREATE TABLE IF NOT EXISTS stages (id ${ID}, list_id BIGINT NOT NULL, num INTEGER NOT NULL, n TEXT NOT NULL, s TEXT, e TEXT, v TEXT,
      val TEXT NOT NULL DEFAULT 'pendente')`,
    `CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, list_id BIGINT, parent_id TEXT, tela TEXT, tipo TEXT, imp INTEGER, urg INTEGER,
      etapa INTEGER, t TEXT NOT NULL, d TEXT, ref TEXT, status TEXT NOT NULL, resp TEXT, start_date TEXT, due TEXT, recur TEXT,
      opened_at BIGINT, responded_at BIGINT, resolved_at BIGINT, pause_start BIGINT, paused_ms BIGINT NOT NULL DEFAULT 0,
      pos INTEGER NOT NULL DEFAULT 0, created_at BIGINT, creator TEXT)`,
    `CREATE TABLE IF NOT EXISTS subtasks (id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      t TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS logs (id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      at BIGINT NOT NULL, txt TEXT NOT NULL, author TEXT)`,
    `CREATE TABLE IF NOT EXISTS task_assignees (task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id BIGINT NOT NULL,
      PRIMARY KEY (task_id, user_id))`,
    `CREATE TABLE IF NOT EXISTS tags (id ${ID}, space_id BIGINT NOT NULL, name TEXT NOT NULL, color TEXT)`,
    `CREATE TABLE IF NOT EXISTS task_tags (task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, tag_id BIGINT NOT NULL,
      PRIMARY KEY (task_id, tag_id))`,
    `CREATE TABLE IF NOT EXISTS fields (id ${ID}, list_id BIGINT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, options TEXT NOT NULL DEFAULT '[]',
      pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS field_values (task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, field_id BIGINT NOT NULL,
      value TEXT, PRIMARY KEY (task_id, field_id))`,
    `CREATE TABLE IF NOT EXISTS task_deps (task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, depends_on TEXT NOT NULL,
      PRIMARY KEY (task_id, depends_on))`,
    `CREATE TABLE IF NOT EXISTS time_entries (id ${ID}, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id BIGINT,
      start_at BIGINT NOT NULL, end_at BIGINT, note TEXT)`,
    // Anexos e notificações não têm chave estrangeira: o "desfazer" recria tarefas sem apagar esses dados.
    `CREATE TABLE IF NOT EXISTS attachments (id ${ID}, task_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT, size INTEGER, data TEXT NOT NULL,
      user_name TEXT, at BIGINT)`,
    `CREATE TABLE IF NOT EXISTS requests (id ${ID}, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', list_id BIGINT, requester_id BIGINT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', reply TEXT, task_id TEXT, created_at BIGINT NOT NULL, decided_at BIGINT, decided_by TEXT,
      source TEXT, external_id TEXT)`,
    `CREATE TABLE IF NOT EXISTS external_links (source TEXT NOT NULL, external_id TEXT NOT NULL, task_id TEXT NOT NULL, created_at BIGINT, PRIMARY KEY (source, external_id))`,
    `CREATE TABLE IF NOT EXISTS space_members (space_id BIGINT NOT NULL, user_id BIGINT NOT NULL, PRIMARY KEY (space_id, user_id))`,
    `CREATE TABLE IF NOT EXISTS notifications (id ${ID}, user_id BIGINT NOT NULL, at BIGINT NOT NULL, kind TEXT, task_id TEXT, txt TEXT NOT NULL,
      actor TEXT, read INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS views (id ${ID}, list_id BIGINT, name TEXT NOT NULL, kind TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}',
      pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS pages (id ${ID}, space_id BIGINT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      updated_at BIGINT, updated_by TEXT, pos INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS ac (id INTEGER PRIMARY KEY, list_id BIGINT, t TEXT NOT NULL, links TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, at BIGINT)`,
    `CREATE TABLE IF NOT EXISTS pd (id INTEGER PRIMARY KEY, list_id BIGINT, q TEXT NOT NULL, c TEXT, links TEXT NOT NULL, dec TEXT NOT NULL DEFAULT '',
      done INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS events (id ${ID}, at BIGINT NOT NULL, author TEXT, kind TEXT, task_id TEXT, txt TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS snapshots (id ${ID}, at BIGINT NOT NULL, label TEXT, data TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS logs_task ON logs(task_id, at)`,
    `CREATE INDEX IF NOT EXISTS subs_task ON subtasks(task_id, pos)`,
    `CREATE INDEX IF NOT EXISTS tasks_list ON tasks(list_id, pos)`,
    `CREATE INDEX IF NOT EXISTS notif_user ON notifications(user_id, read, at)`,
    `CREATE INDEX IF NOT EXISTS att_task ON attachments(task_id)`,
  ];
};

const USER_COLORS = ['#1240e0', '#b5338a', '#0aa5a5', '#e0a020', '#7a3cf0', '#11804a', '#d4002a', '#5d6370'];
export const userColor = i => USER_COLORS[i % USER_COLORS.length];

/** Converte o estado v1 (painel único) para o formato v2 (espaço Radar de Talentos). */
export function upgradeState(S) {
  if (S && S.v === 2) return S;
  const tasks = (S.tasks || []).map(t => ({
    ...t, list_id: 1, parent_id: null, start: '', recur: null, assignees: t.resp === 'NA' ? [2] : t.resp === 'VC' ? [1] : [],
    tags: t.tela ? [tagIdOf(t.tela)] : [], fields: {}, deps: [], time: [], created_at: t.log?.at(-1)?.at || null, creator: null,
  }));
  return {
    v: 2,
    spaces: [{ id: 1, name: 'Radar de Talentos', color: '#1240e0', pos: 0 }],
    folders: [{ id: 1, space_id: 1, name: 'Ajustes da reunião de 04/12', pos: 0 }],
    lists: [{ id: 1, space_id: 1, folder_id: 1, name: 'Atividades', pos: 0, statuses: RADAR_STATUSES, kind: 'radar', settings: { sla: true, stages: true } }],
    stages: (S.etapas || []).map((e, i) => ({ id: i + 1, list_id: 1, num: e.id, n: e.n, s: e.s || '', e: e.e || '', v: e.v || '', val: e.val || 'pendente' })),
    tags: Object.keys(TCOL).map((name, i) => ({ id: i + 1, space_id: 1, name, color: TCOL[name] })),
    fields: [], views: [],
    tasks,
    ac: (S.ac || []).map(a => ({ ...a, list_id: 1 })),
    pd: (S.pd || []).map(p => ({ ...p, list_id: 1 })),
    cfg: S.cfg,
  };
}
const tagIdOf = tela => Object.keys(TCOL).indexOf(tela) + 1 || null;

/** Cria/atualiza o esquema e migra dados antigos. Idempotente. */
export async function migrate(db, store) {
  const has = async table => {
    const q = db.dialect === 'pg'
      ? 'SELECT 1 AS x FROM information_schema.tables WHERE table_name = ?'
      : "SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?";
    return !!(await db.get(q, [table]));
  };
  const cols = async table => db.dialect === 'pg'
    ? (await db.all('SELECT column_name AS name FROM information_schema.columns WHERE table_name = ?', [table])).map(r => r.name)
    : (await db.all(`PRAGMA table_info(${table})`)).map(r => r.name);

  const readVersion = async () => {
    if (!(await has('cfg'))) return 0;
    const r = await db.get("SELECT value FROM cfg WHERE key = 'schema'");
    if (r) return +r.value;
    return (await db.get("SELECT key FROM cfg WHERE key = 'settings'")) ? 1 : 0;
  };
  if ((await readVersion()) >= SCHEMA_VERSION) return;

  await db.tx(async t => {
    if (db.dialect === 'pg') await t.run('SELECT pg_advisory_xact_lock(424242)');
    const has2 = async table => (db.dialect === 'pg'
      ? !!(await t.get('SELECT 1 AS x FROM information_schema.tables WHERE table_name = ?', [table]))
      : !!(await t.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", [table])));
    let version = 0;
    if (await has2('cfg')) {
      const r = await t.get("SELECT value FROM cfg WHERE key = 'schema'");
      version = r ? +r.value : (await t.get("SELECT key FROM cfg WHERE key = 'settings'")) ? 1 : 0;
    }
    if (version >= SCHEMA_VERSION) return; // outra instância migrou enquanto esperávamos a trava

    // v2 → v3: pessoa que só entra pela própria conta (convite), nunca pela senha da equipe.
    // v3 → v4: solicitações de tarefa (quem só visualiza pede; o administrador aceita ou recusa).
    // v4 → v5: notificações também por e-mail (users.notify_email).
    // v5 → v6: convidados só veem os projetos (espaços) liberados (space_members).
    // v6 → v7: vínculo com sistemas externos (alerta do DevCentral → tarefa).
    // v7 → v8: solicitações vindas de sistemas externos (proposta de manutenção do DevCentral).
    // v8 → v9: relatórios de projeto (avulsos) e as versões de cada um.
    if (version >= 2 && version <= 8) {
      for (const sql of REPORT_TABLES(db.dialect === 'pg' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT')) await t.exec(sql);
      await t.exec('CREATE TABLE IF NOT EXISTS external_links (source TEXT NOT NULL, external_id TEXT NOT NULL, task_id TEXT NOT NULL, created_at BIGINT, PRIMARY KEY (source, external_id))');
      await t.exec('CREATE TABLE IF NOT EXISTS space_members (space_id BIGINT NOT NULL, user_id BIGINT NOT NULL, PRIMARY KEY (space_id, user_id))');
      // Quem já era convidado continua vendo o que via (todos os espaços existentes).
      if (version <= 5) await t.run("INSERT INTO space_members (space_id, user_id) SELECT s.id, u.id FROM spaces s, users u WHERE u.role IN ('guest', 'viewer') ON CONFLICT DO NOTHING");
      await t.exec(`CREATE TABLE IF NOT EXISTS requests (id ${db.dialect === 'pg' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'}, title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '', list_id BIGINT, requester_id BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reply TEXT, task_id TEXT,
        created_at BIGINT NOT NULL, decided_at BIGINT, decided_by TEXT)`);
      const has3 = db.dialect === 'pg'
        ? (await t.all("SELECT column_name AS name FROM information_schema.columns WHERE table_name = 'users'")).map(r => r.name)
        : (await t.all('PRAGMA table_info(users)')).map(r => r.name);
      if (!has3.includes('invite_only')) await t.exec('ALTER TABLE users ADD COLUMN invite_only INTEGER NOT NULL DEFAULT 0');
      if (!has3.includes('notify_email')) await t.exec('ALTER TABLE users ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 0');
      const rq = db.dialect === 'pg'
        ? (await t.all("SELECT column_name AS name FROM information_schema.columns WHERE table_name = 'requests'")).map(r => r.name)
        : (await t.all('PRAGMA table_info(requests)')).map(r => r.name);
      if (!rq.includes('source')) await t.exec('ALTER TABLE requests ADD COLUMN source TEXT');
      if (!rq.includes('external_id')) await t.exec('ALTER TABLE requests ADD COLUMN external_id TEXT');
      await t.run('INSERT INTO cfg (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', ['schema', String(SCHEMA_VERSION)]);
      return;
    }

    // v1 → lê o estado antigo antes de alterar tabelas.
    let legacy = null, docs = null;
    if (version === 1) {
      legacy = await store.readLegacyState(t);
      docs = {};
      for (const r of await t.all('SELECT * FROM docs')) docs[r.key] = r.body ?? r.text;
    }

    // Tabelas do v1 que mudam de forma: recria a partir do zero (os dados estão em "legacy").
    if (version === 1) {
      for (const tb of ['logs', 'subtasks', 'tasks', 'etapas', 'ac', 'pd', 'docs']) await t.exec(`DROP TABLE IF EXISTS ${tb}`);
    }
    for (const sql of T(db.dialect)) await t.exec(sql);

    // Pessoas: Vinícius e Naila (login individual é configurado depois, na tela de Membros).
    if (!(await t.get('SELECT id FROM users LIMIT 1'))) {
      await t.run('INSERT INTO users (name, role, color, created_at) VALUES (?, ?, ?, ?)', ['Vinícius', 'admin', userColor(0), Date.now()]);
      await t.run('INSERT INTO users (name, role, color, created_at) VALUES (?, ?, ?, ?)', ['Naila', 'member', userColor(1), Date.now()]);
    }

    const seed = readSeed();
    const state = upgradeState(legacy || seed.state);
    await store.replaceState(t, state);
    const ata = docs?.ata || seed.ata, tr = docs?.transcricao || seed.transcricao;
    if (!(await t.get('SELECT id FROM pages LIMIT 1'))) {
      await t.run('INSERT INTO pages (space_id, title, body, updated_at, pos) VALUES (1, ?, ?, ?, 0)', ['Ata e regras de negócio (04/12)', ata, Date.now()]);
      await t.run('INSERT INTO pages (space_id, title, body, updated_at, pos) VALUES (1, ?, ?, ?, 1)', ['Transcrição da reunião (04/12)', tr, Date.now()]);
    }
    await t.run('INSERT INTO cfg (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', ['schema', String(SCHEMA_VERSION)]);
    // Snapshots antigos têm o formato v1: não servem mais para desfazer.
    await t.run('DELETE FROM snapshots');
  });
  void cols;
}
