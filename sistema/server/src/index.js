// Servidor local / VPS: processo único, tempo real por SSE.
import { openDb } from './db.js';
import { Store } from './store.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 5518;
const HOST = process.env.HOST || '0.0.0.0';

const db = await openDb();
const store = await Store.open(db);
createApp(() => store).listen(PORT, HOST, () => {
  console.log(`Developer Attack Vinicius — servidor em http://localhost:${PORT} (banco: ${db.dialect === 'pg' ? 'Postgres' : 'SQLite'})`);
  if (!process.env.APP_PASSWORD) console.log('Aviso: sem APP_PASSWORD, qualquer pessoa com acesso ao endereço pode editar.');
});
