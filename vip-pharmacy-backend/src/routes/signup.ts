import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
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
  res.json({ ok: true, status, slug });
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
