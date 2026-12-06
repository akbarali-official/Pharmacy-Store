// tenant-notify.js  --  e-mail to you on every signup + approve from the e-mail (no SQL)
// Run from the Pharmacy-Store folder:  node tenant-notify.js
// Needs tenant-signup.js to have been run first. Database change: NO. Only src/routes/signup.ts changes.
//
// How it works
//  1. Someone signs up  ->  you get an e-mail (to PLATFORM_ADMIN_EMAILS) with their pharmacy, name, e-mail, phone
//  2. The e-mail has a "Review and approve" link  ->  opens a page with ONE button (Approve)
//     (a button, not an automatic click, so e-mail scanners cannot approve by accident)
//  3. You press it -> the pharmacy becomes ACTIVE (and the owner gets an e-mail if your mail setup can reach them)
// The link is signed, works for 14 days and only you receive it.
//
// Vercel (backend project) environment variables needed:
//   NOTIFY_RESEND_API_KEY   your Resend API key (re_...)          [falls back to RESEND_API_KEY]
//   NOTIFY_MAIL_FROM        onboarding@resend.dev                 [falls back to MAIL_FROM]
//   APP_URL                 https://YOUR-FRONTEND.vercel.app      (used in the "you are approved" e-mail)
// Atomic: if an anchor is not found nothing is written. Backup: _update_backup/<timestamp>/.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const FILE = path.join(ROOT, 'vip-pharmacy-backend', 'src', 'routes', 'signup.ts');
const fail = (m) => { console.error('\nERROR: ' + m + '\nNothing was changed.'); process.exit(1); };
if (!fs.existsSync(FILE)) fail('Could not find ' + FILE + '. Run tenant-signup.js first (and run this inside the Pharmacy-Store folder).');

const HELPERS = `// ---------------- e-mail to the platform administrator + one-click decision ----------------
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const notifyKey = () => process.env.NOTIFY_RESEND_API_KEY || process.env.RESEND_API_KEY || '';
const notifyFrom = () => process.env.NOTIFY_MAIL_FROM || process.env.MAIL_FROM || '';
const appBase = () => (process.env.APP_URL || '').replace(/\\/$/, '');

async function sendMail(to: string[], subject: string, html: string) {
  if (!notifyKey() || !notifyFrom() || !to.length) return false;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + notifyKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: notifyFrom(), to, subject, html }),
    });
    clearTimeout(timer);
    return resp.ok;
  } catch { return false; }
}

const decisionToken = (tenantId: number, act: 'approve' | 'suspend') =>
  jwt.sign({ purpose: 'tenant-decision', tid: tenantId, act }, config.jwtSecret, { expiresIn: '14d' });
const readDecision = (t: any): any => {
  try { const p: any = jwt.verify(String(t || ''), config.jwtSecret); return p && p.purpose === 'tenant-decision' ? p : null; } catch { return null; }
};
const apiBase = (req: any) => req.protocol + '://' + req.get('host') + '/api/v1';
const page = (title: string, body: string) =>
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) +
  '</title></head><body style="font-family:system-ui,sans-serif;max-width:480px;margin:40px auto;padding:0 16px;line-height:1.5">' + body + '</body></html>';

async function notifyAdmins(req: any, tenant: any, b: any, status: string) {
  const to = adminEmails();
  if (!to.length) return;
  const rows = [['Pharmacy', b.storeName], ['Owner', b.ownerName], ['Email', b.email], ['Phone', b.phone || '-'], ['Status', status], ['Shop link name', tenant.slug]];
  const table = rows.map(([k, v]) => '<tr><td style="padding:4px 14px 4px 0;color:#555">' + k + '</td><td><b>' + esc(v) + '</b></td></tr>').join('');
  const link = apiBase(req) + '/platform/decide?t=' + encodeURIComponent(decisionToken(tenant.id, 'approve'));
  const html = '<p>A new pharmacy signed up.</p><table>' + table + '</table>' +
    (status === 'PENDING'
      ? '<p>Check their licence first, then:</p><p><a href="' + link + '" style="background:#0f5c4d;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Review and approve</a></p>'
      : '<p>This account is already active (open sign-up).</p>') +
    '<p style="color:#777;font-size:12px">The link opens a page with one button. Nothing changes until you press it. It works for 14 days.</p>';
  await sendMail(to, 'New pharmacy signup: ' + b.storeName, html);
}

// Opened from the e-mail. GET only shows a confirmation page; POST (the button) does the change.
r.get('/platform/decide', wrap(async (req: any, res: any) => {
  const p = readDecision(req.query.t);
  if (!p) return res.status(400).type('html').send(page('Link expired', '<h2>This link is invalid or has expired.</h2>'));
  const t = await prismaGlobal.tenant.findUnique({ where: { id: p.tid } });
  if (!t) return res.status(404).type('html').send(page('Not found', '<h2>This pharmacy no longer exists.</h2>'));
  const word = p.act === 'approve' ? 'Approve' : 'Suspend';
  res.type('html').send(page(word + ' ' + t.name,
    '<h2>' + word + ' "' + esc(t.name) + '"?</h2><p>Current status: <b>' + esc(t.status) + '</b></p>' +
    '<form method="post" action="' + esc(req.originalUrl) + '"><button style="font-size:1rem;padding:10px 20px">' + word + '</button></form>'));
}));

r.post('/platform/decide', wrap(async (req: any, res: any) => {
  const p = readDecision(req.query.t);
  if (!p) return res.status(400).type('html').send(page('Link expired', '<h2>This link is invalid or has expired.</h2>'));
  if (p.tid === 1) return res.status(400).type('html').send(page('Not allowed', '<h2>Pharmacy #1 cannot be changed from here.</h2>'));
  const status = p.act === 'approve' ? 'ACTIVE' : 'SUSPENDED';
  const t = await prismaGlobal.tenant.update({ where: { id: p.tid }, data: { status } });
  await prismaGlobal.auditLog.create({ data: { tenantId: t.id, action: 'TENANT_DECISION', entity: 'Tenant', entityId: String(t.id), meta: { status, via: 'email-link' } } }).catch(() => {});
  if (status === 'ACTIVE') {
    const owner = await prismaGlobal.user.findFirst({ where: { tenantId: t.id, role: 'OWNER' }, orderBy: { id: 'asc' } });
    if (owner) {
      const where = appBase() ? ' You can sign in at <a href="' + esc(appBase()) + '/staff">' + esc(appBase()) + '/staff</a>.' : '';
      await sendMail([owner.email], 'Your pharmacy account is active', '<p>Hello ' + esc(owner.name) + ',</p><p>Your pharmacy account <b>' + esc(t.name) + '</b> is now active.' + where + '</p>');
    }
  }
  res.type('html').send(page('Done', '<h2>Done</h2><p>' + esc(t.name) + ' is now <b>' + status + '</b>.</p>'));
}));

`;

const MARK = '// ---------------- platform administrator (you) ----------------';
const EDITS = [
  { find: "import { randomBytes } from 'crypto';",
    repl: ["import { randomBytes } from 'crypto';", "import jwt from 'jsonwebtoken';", "import { config } from '../config';"].join('\n') },
  { find: 'res.json({ ok: true, status, slug });',
    repl: ['await notifyAdmins(req, tenant, b, status).catch(() => {});', '  res.json({ ok: true, status, slug });'].join('\n') },
  { find: MARK, repl: HELPERS + MARK },
];

const raw = fs.readFileSync(FILE, 'utf8');
const crlf = raw.includes('\r\n');
let text = raw.replace(/\r\n/g, '\n');
let applied = 0, skipped = 0;
for (const e of EDITS) {
  if (text.includes(e.repl)) { skipped++; continue; }
  const count = text.split(e.find).length - 1;
  if (count !== 1) fail('In src/routes/signup.ts I expected to find this exactly once, but found it ' + count + ' time(s):\n  ' + e.find.slice(0, 90) + '\nPlease send me this file.');
  text = text.replace(e.find, () => e.repl);
  applied++;
}
if (!applied) { console.log('Already installed. Nothing to do.'); process.exit(0); }

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(ROOT, '_update_backup', stamp, 'src', 'routes', 'signup.ts');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(FILE, dest);
fs.writeFileSync(FILE, crlf ? text.replace(/\n/g, '\r\n') : text);

console.log('\nDONE. ' + applied + ' change(s) applied, ' + skipped + ' already present.');
console.log('File changed: vip-pharmacy-backend/src/routes/signup.ts');
console.log('Backup: _update_backup/' + stamp + '/src/routes/signup.ts');
console.log('\nDatabase change: NO.\n');
