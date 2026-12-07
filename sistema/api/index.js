// Ponto de entrada na Vercel: a API Express roda como função serverless.
// O banco (Postgres, via DATABASE_URL ou POSTGRES_URL) é aberto uma vez por instância e reaproveitado.
import { openDb } from '../server/src/db.js';
import { Store } from '../server/src/store.js';
import { createApp } from '../server/src/app.js';

let ready = null;
const getStore = () => {
  if (!ready) {
    if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
      ready = Promise.reject(Object.assign(new Error('Banco não configurado: conecte um Postgres (DATABASE_URL) ao projeto na Vercel.'), { status: 503 }));
    } else {
      ready = openDb().then(db => Store.open(db));
    }
    ready.catch(() => { ready = null; }); // tenta de novo na próxima requisição
  }
  return ready;
};

export default createApp(getStore, { realtime: 'poll', serveClient: false });
