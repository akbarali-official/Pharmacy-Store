import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { prismaGlobal, runWithTenant } from '../db';
import { auth, GROUPS, wrap, audit, HttpError } from '../middleware';
import { setSettings } from './settings';

export const r = Router();

// closed (default) | approval | open
const mode = () => (process.env.SIGNUP_MODE || 'closed').toLowerCase();
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-up attempts, please try again later' } });
const RESERVED = new Set(['main', 'admin', 'api', 'www', 'staff', 'shop', 'platform', 'signup', 'login', 'app', 'test']);
const strong = z.string().min(10, 'Use at least 10 characters').max(100)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letters and at least one number')
  .refine((p) => !/^(password|12345|qwerty|abcdef|letmein)/i.test(p), 'That password is too common');
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

r.get('/signup/config', wrap(async (_req: any, res: any) => res.json({ mode: mode() })));

r.post('/signup', limiter, wrap(async (req: any, res: any) => {
  const m = mode();
  if (m !== 'open' && m !== 'approval') throw new HttpError(403, 'Sign-up is not open yet.');
  const b = z.object({
    storeName: z.string().trim().min(2).max(80),
    ownerName: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(120),
    phone: z.string().trim().max(30).optional(),
    password: strong,
  }).parse(req.body);
  const email = b.email.toLowerCase();
  if (await prismaGlobal.user.findUnique({ where: { email } })) throw new HttpError(409, 'This email is already registered');
  let slug = slugify(b.storeName) || 'pharmacy';
  if (RESERVED.has(slug) || (await prismaGlobal.tenant.findUnique({ where: { slug } }))) slug = slug + '-' + randomBytes(2).toString('hex');
  const status = m === 'open' ? 'ACTIVE' : 'PENDING';
  const passwordHash = await bcrypt.hash(b.password, 12);
  const tenant = await prismaGlobal.$transaction(async (tx) => {
    const t = await tx.tenant.create({ data: { name: b.storeName, slug, status } });
    const br = await tx.branch.create({ data: { name: 'Main Branch', tenantId: t.id } });
    const u = await tx.user.create({ data: { name: b.ownerName, email, passwordHash, role: 'OWNER', branchId: br.id, tenantId: t.id } });
    await tx.auditLog.create({ data: { tenantId: t.id, userId: u.id, action: 'SIGNUP', entity: 'Tenant', entityId: String(t.id) } });
    return t;
  });
  await runWithTenant(tenant.id, () => setSettings({ storeName: b.storeName, ...(b.phone ? { phone: b.phone } : {}) }));
  await notifyAdmins(req, tenant, b, status).catch(() => {});
  res.json({ ok: true, status, slug });
}));

// ---------------- e-mail to the platform administrator + one-click decision ----------------
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const notifyKey = () => process.env.NOTIFY_RESEND_API_KEY || process.env.RESEND_API_KEY || '';
const notifyFrom = () => process.env.NOTIFY_MAIL_FROM || process.env.MAIL_FROM || '';
const appBase = () => (process.env.APP_URL || '').replace(/\/$/, '');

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

// ---------------- platform administrator (you) ----------------
// Only users whose e-mail is listed in PLATFORM_ADMIN_EMAILS (comma separated) AND who own pharmacy #1.
const adminEmails = () => (process.env.PLATFORM_ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
const platformOnly = [
  auth(...GROUPS.owner),
  (req: any, _res: any, next: any) =>
    adminEmails().includes(String(req.user.email).toLowerCase()) && req.user.tenantId === 1 ? next() : next(new HttpError(403, 'Platform administrators only')),
];

r.get('/platform/tenants', ...platformOnly, wrap(async (_req: any, res: any) => {
  const [tenants, users, branches, owners] = await Promise.all([
    prismaGlobal.tenant.findMany({ orderBy: { id: 'asc' } }),
    prismaGlobal.user.groupBy({ by: ['tenantId'], _count: { _all: true } }),
    prismaGlobal.branch.groupBy({ by: ['tenantId'], _count: { _all: true } }),
    prismaGlobal.user.findMany({ where: { role: 'OWNER' }, orderBy: { id: 'asc' }, select: { tenantId: true, name: true, email: true } }),
  ]);
  const uc = new Map(users.map((x: any) => [x.tenantId, x._count._all]));
  const bc = new Map(branches.map((x: any) => [x.tenantId, x._count._all]));
  const owner = new Map<number, any>();
  owners.forEach((o: any) => { if (!owner.has(o.tenantId)) owner.set(o.tenantId, o); });
  res.json(tenants.map((t: any) => ({ id: t.id, name: t.name, slug: t.slug, status: t.status, createdAt: t.createdAt, users: uc.get(t.id) || 0, branches: bc.get(t.id) || 0, owner: owner.get(t.id) || null })));
}));

r.patch('/platform/tenants/:id', ...platformOnly, wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  const b = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING']) }).parse(req.body);
  if (id === req.user.tenantId && b.status !== 'ACTIVE') throw new HttpError(400, 'You cannot deactivate your own pharmacy');
  const t = await prismaGlobal.tenant.update({ where: { id }, data: { status: b.status } });
  await audit(req, 'TENANT_STATUS', 'Tenant', id, { status: b.status });
  res.json(t);
}));
