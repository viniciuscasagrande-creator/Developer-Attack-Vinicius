// Acesso por senha única da equipe (APP_PASSWORD).
// Depois do login, um cookie assinado (HMAC) vale por 30 dias. Trocar a senha derruba todas as sessões.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'dav_s';
const MAX_AGE = 30 * 24 * 3600;

export function authConfig(env = process.env) {
  const password = env.APP_PASSWORD || '';
  const onVercel = !!env.VERCEL;
  return {
    required: !!password,
    // Na Vercel, sem senha configurada o sistema não abre: evita publicar um painel editável por qualquer um.
    misconfigured: onVercel && !password,
    password,
    secret: env.SESSION_SECRET || createHash('sha256').update('dav-session:' + password).digest('hex'),
    secure: onVercel || env.NODE_ENV === 'production',
  };
}

const sign = (secret, exp) => createHmac('sha256', secret).update(String(exp)).digest('base64url');

const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function readCookie(req, name = COOKIE) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export function isAuthed(req, cfg) {
  if (!cfg.required) return true;
  const v = readCookie(req);
  if (!v) return false;
  const [exp, sig] = v.split('.');
  return +exp > Date.now() / 1000 && !!sig && safeEq(sig, sign(cfg.secret, exp));
}

export function checkPassword(given, cfg) {
  const h = s => createHash('sha256').update(String(s)).digest();
  return cfg.required && timingSafeEqual(h(given), h(cfg.password));
}

export function sessionCookie(cfg) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${COOKIE}=${exp}.${sign(cfg.secret, exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${cfg.secure ? '; Secure' : ''}`;
}

export const clearCookie = cfg => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cfg.secure ? '; Secure' : ''}`;
