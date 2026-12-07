import { openDb } from './db.js';
import { Store } from './store.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 5518;
const HOST = process.env.HOST || '0.0.0.0';

const store = new Store(openDb());
createApp(store).listen(PORT, HOST, () => {
  console.log(`Developer Attack Vinicius — servidor em http://localhost:${PORT}`);
});
