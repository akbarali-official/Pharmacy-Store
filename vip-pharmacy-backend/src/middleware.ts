import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma, prismaGlobal, tenantStore } from './db';
import { config } from './config';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const wrap = (fn: any) => (req: Request, res: Response, next: NextFunction) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Role groups (server-side permission checks)
export const GROUPS = {
  all: ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER', 'INVENTORY', 'ACCOUNTANT'],
  sell: ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER'],
  stock: ['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY'],
  buy: ['OWNER', 'MANAGER', 'INVENTORY'],
  money: ['OWNER', 'MANAGER', 'ACCOUNTANT'],
  boss: ['OWNER', 'MANAGER'],
  owner: ['OWNER'],
};

// Blocks pharmacies that are suspended or still waiting for approval (cached for 30 seconds)
const tenantStatusCache = new Map<number, { status: string; at: number }>();
export async function assertTenantActive(tenantId: number) {
  const hit = tenantStatusCache.get(tenantId);
  let status: string | undefined = hit && Date.now() - hit.at < 30000 ? hit.status : undefined;
  if (status === undefined) {
    const t = await prismaGlobal.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });
    status = t?.status ?? 'MISSING';
    tenantStatusCache.set(tenantId, { status, at: Date.now() });
  }
  if (status === 'PENDING') throw new HttpError(403, 'Your pharmacy account is waiting for approval. We will let you know when it is active.');
  if (status !== 'ACTIVE') throw new HttpError(403, 'This pharmacy account is not active. Please contact support.');
}

export function auth(...allowed: string[]) {
  return wrap(async (req: any, _res: Response, next: NextFunction) => {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) throw new HttpError(401, 'Please sign in');
    let payload: any;
    try {
      payload = jwt.verify(h.slice(7), config.jwtSecret);
    } catch {
      throw new HttpError(401, 'Your session has expired, please sign in again');
    }
    const user = await prisma.user.findUnique({ where: { id: payload.uid } });
    if (!user || !user.active) throw new HttpError(401, 'This account is disabled or does not exist');
    await assertTenantActive((user as any).tenantId ?? 1);
    if ((payload.tv ?? 0) !== ((user as any).tokenVersion ?? 0)) throw new HttpError(401, 'Your session has ended, please sign in again');
    if (allowed.length && !allowed.includes(user.role)) throw new HttpError(403, 'You do not have permission to do this');
    req.user = user;
    const hb = Number(req.headers['x-branch-id']);
    if (hb && hb !== user.branchId && user.role === 'OWNER') {
      const br = await prisma.branch.findFirst({ where: { id: hb, active: true, tenantId: (user as any).tenantId ?? 1 } as any });
      if (br) req.user = { ...user, branchId: hb };
    }
    tenantStore.run({ tenantId: (user as any).tenantId ?? 1 }, () => next());
  });
}

export const audit = (req: any, action: string, entity: string, entityId?: any, meta?: any) =>
  prisma.auditLog
    .create({ data: { userId: req.user?.id ?? null, action, entity, entityId: entityId != null ? String(entityId) : null, meta: meta ?? undefined } })
    .catch(() => {});

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError)
    return res.status(400).json({ error: 'Invalid data: ' + err.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ') });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'This record already exists (duplicate)' });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Record not found' });
    if (err.code === 'P2003') return res.status(409).json({ error: 'This record is linked to other records' });
  }
  console.error('ERROR:', err?.message); // request bodies and passwords are never logged
  res.status(500).json({ error: 'Something went wrong on the server' });
}

// Public GET routes used by both staff and customers: use the signed-in user's pharmacy if a valid token is sent,
// otherwise the shop chosen by ?shop=<slug> (or header x-shop). Default: "main" (pharmacy #1).
export const publicTenant = wrap(async (req: any, _res: Response, next: NextFunction) => {
  let tenantId: number | undefined;
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try {
      const payload: any = jwt.verify(h.slice(7), config.jwtSecret);
      const u = await prismaGlobal.user.findUnique({ where: { id: payload.uid }, select: { tenantId: true, active: true } });
      if (u && u.active) tenantId = u.tenantId;
    } catch { /* not signed in: fall back to the shop slug */ }
  }
  if (tenantId == null) {
    const slug = String(req.headers['x-shop'] || req.query.shop || 'main').toLowerCase().slice(0, 60);
    const t = await prismaGlobal.tenant.findUnique({ where: { slug } });
    if (!t || t.status !== 'ACTIVE') throw new HttpError(404, 'This pharmacy was not found');
    tenantId = t.id;
  }
  tenantStore.run({ tenantId }, () => next());
});

export const pageOf = (q: any) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(500, Math.max(1, Number(q.pageSize) || 25));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};
