// Cliente da API do DevCentral (rota de máquina /api/central). Mesma chave nos dois sentidos: DEVCENTRAL_TOKEN.
import { HttpError } from './store.js';

export function devcentralApi(env = process.env) {
  return async (method, path, body) => {
    const token = String(env.DEVCENTRAL_TOKEN || '').trim();
    if (!token) throw new HttpError(503, 'Integração com o DevCentral não configurada.');
    const base = String(env.DEVCENTRAL_API_URL || 'https://devcentral-api.vercel.app').replace(/\/$/, '');
    let res;
    try {
      res = await fetch(base + path, {
        method, signal: AbortSignal.timeout(15000),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new HttpError(502, 'O DevCentral não respondeu.'); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(res.status === 409 ? 409 : 502, j.error || `O DevCentral recusou (HTTP ${res.status}).`);
    return j;
  };
}
