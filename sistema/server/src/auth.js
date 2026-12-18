// Acesso por senha única da equipe (APP_PASSWORD).
// Depois do login, um cookie assinado (HMAC) vale por 30 dias. Trocar a senha da equipe não derruba as sessões
// (use SESSION_SECRET novo para isso); trocar a senha de uma conta própria derruba as sessões dessa conta.
import { createHash, createHmac, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto';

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
    // Sem SESSION_SECRET, o app usa um segredo aleatório guardado no banco (Store.sessionSecret).
    // Nunca derivar da senha da equipe: quem soubesse a senha conseguiria assinar a sessão de qualquer conta.
    secret: env.SESSION_SECRET || null,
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

/**
 * Sessão: "exp.sig" (senha da equipe) ou "u<id>.exp.sig" (conta individual).
 * Devolve null (sem sessão) ou { uid } — uid null quando é a senha da equipe.
 */
export function session(req, cfg) {
  const v = readCookie(req);
  if (!v) return null;
  const parts = v.split('.');
  const [uidPart, exp, sig] = parts.length === 3 ? parts : [null, ...parts];
  if (!sig || !(+exp > Date.now() / 1000)) return null;
  const payload = uidPart ? uidPart + '.' + exp : exp;
  if (!safeEq(sig, sign(cfg.secret, payload))) return null;
  if (!uidPart) return { uid: null };
  // "u<id>-<carimbo>": o carimbo vem do hash da senha; trocar a senha derruba as sessões antigas.
  const body = uidPart.slice(1), i = body.indexOf('-');
  return i < 0 ? { uid: +body, stamp: '' } : { uid: +body.slice(0, i), stamp: body.slice(i + 1) };
}

/** Carimbo curto do hash da senha da conta (vai assinado no cookie). */
export const passStamp = passHash => createHash('sha256').update('dav-pass:' + String(passHash || '')).digest('base64url').slice(0, 10);

export function isAuthed(req, cfg) {
  if (!cfg.required) return true;
  return !!session(req, cfg);
}

export function hashPassword(pw) {
  const salt = randomBytes(16).toString('base64url');
  return 'scrypt$' + salt + '$' + scryptSync(String(pw), salt, 32).toString('base64url');
}
export function verifyPassword(pw, hash) {
  const [kind, salt, h] = String(hash || '').split('$');
  if (kind !== 'scrypt' || !salt || !h) return false;
  return safeEq(scryptSync(String(pw), salt, 32).toString('base64url'), h);
}

export function checkPassword(given, cfg) {
  const h = s => createHash('sha256').update(String(s)).digest();
  return cfg.required && timingSafeEqual(h(given), h(cfg.password));
}

export function sessionCookie(cfg, uid = null, passHash = '') {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = uid ? `u${uid}-${passStamp(passHash)}.${exp}` : String(exp);
  return `${COOKIE}=${payload}.${sign(cfg.secret, payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${cfg.secure ? '; Secure' : ''}`;
}

export const clearCookie = cfg => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cfg.secure ? '; Secure' : ''}`;
