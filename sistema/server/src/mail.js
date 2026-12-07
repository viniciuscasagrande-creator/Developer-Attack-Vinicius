// Envio de e-mail das notificações.
// Usa Resend (RESEND_API_KEY) ou SMTP (SMTP_URL, ex.: smtps://usuario:senha@smtp.gmail.com:465).
// Sem nenhum dos dois, não envia nada (as notificações continuam no sistema).
const APP_URL = () => (process.env.APP_URL || 'https://developer-attack-vinicius.vercel.app').replace(/\/$/, '');
const FROM = () => process.env.MAIL_FROM || 'Developer Attack <onboarding@resend.dev>';

let smtp = null;
async function smtpSend(msg) {
  if (!smtp) {
    const { default: nodemailer } = await import('nodemailer');
    smtp = nodemailer.createTransport(process.env.SMTP_URL);
  }
  await smtp.sendMail({ from: FROM(), ...msg });
}

async function resendSend(msg) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM(), ...msg }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export const mailConfigured = () => !!(process.env.RESEND_API_KEY || process.env.SMTP_URL);

export async function sendMail(msg) {
  if (process.env.RESEND_API_KEY) return resendSend(msg);
  if (process.env.SMTP_URL) return smtpSend(msg);
}

const KIND = { request: 'Solicitação', assign: 'Atribuição', status: 'Status', comment: 'Comentário', mention: 'Menção' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Monta o e-mail de uma notificação. */
export function notificationMail(n, to) {
  const kind = KIND[n.kind] || 'Aviso';
  const link = APP_URL() + (n.task_id ? `/#/t/${encodeURIComponent(n.task_id)}` : '/#/inbox');
  const subject = `[Developer Attack] ${kind}: ${n.txt}`.slice(0, 180);
  const text = `${n.txt}\n\n${n.actor ? `Por: ${n.actor}\n` : ''}Abrir: ${link}\n\nVocê recebe este e-mail porque ativou as notificações por e-mail no Developer Attack.`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1d1f24">
  <div style="font-weight:800;font-size:18px;margin-bottom:4px">Developer-Attack-<span style="color:#19b46a">Vinicius</span></div>
  <div style="color:#6b7080;font-size:13px;margin-bottom:20px">Central de atividades</div>
  <div style="border:1px solid #e4e6eb;border-radius:12px;padding:18px">
    <div style="font-size:12px;color:#1d7bff;font-weight:700;text-transform:uppercase;letter-spacing:.04em">${esc(kind)}${n.task_id ? ' · ' + esc(n.task_id) : ''}</div>
    <div style="font-size:15px;margin:8px 0 14px;line-height:1.45">${esc(n.txt)}</div>
    ${n.actor ? `<div style="font-size:13px;color:#6b7080;margin-bottom:14px">Por ${esc(n.actor)}</div>` : ''}
    <a href="${esc(link)}" style="display:inline-block;background:#1d7bff;background-image:linear-gradient(90deg,#1d7bff,#19b46a);color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;font-size:14px">Abrir no sistema</a>
  </div>
  <div style="font-size:12px;color:#9aa0ac;margin-top:16px">Você recebe este e-mail porque ativou as notificações por e-mail. Para desligar, use o menu da sua foto no sistema.</div>
</div>`;
  return { to, subject, text, html };
}
