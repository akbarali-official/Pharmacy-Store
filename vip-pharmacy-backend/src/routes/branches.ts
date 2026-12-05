import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, D, currentTenantId } from '../db';
import { auth, GROUPS, wrap, audit, HttpError } from '../middleware';
import { takeFromBatch, todayDate } from '../stock';

export const r = Router();
const sc = prisma as any;
const num = (v: any) => Number(v ?? 0);
const OWNER = ['OWNER'];
const STAFF_VIEW = ['OWNER', 'MANAGER'];
const TRANSFER = ['OWNER', 'MANAGER', 'INVENTORY'];
const dayStart = (s?: any) => { const d = s ? new Date(String(s) + 'T00:00:00') : new Date(); d.setHours(0, 0, 0, 0); return d; };

// ---------- Branches (GET /branches already exists in settings.ts) ----------
r.get('/branches/current', auth(...GROUPS.all), wrap(async (req: any, res: any) => {
  const b = await prisma.branch.findUnique({ where: { id: req.user.branchId } });
  res.json({ id: req.user.branchId, name: b?.name || '' });
}));

const branchSchema = z.object({ name: z.string().trim().min(2).max(80), address: z.string().trim().max(200).optional().nullable(), phone: z.string().trim().max(30).optional().nullable() });

r.post('/branches', auth(...OWNER), wrap(async (req: any, res: any) => {
  const b = branchSchema.parse(req.body);
  const row = await prisma.branch.create({ data: { name: b.name, address: b.address || null, phone: b.phone || null } });
  await audit(req, 'CREATE', 'Branch', row.id, { name: b.name });
  res.json(row);
}));

r.patch('/branches/:id', auth(...OWNER), wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  const b = branchSchema.partial().extend({ active: z.boolean().optional() }).parse(req.body);
  if (b.active === false) {
    const [others, staff] = await Promise.all([prisma.branch.count({ where: { active: true, id: { not: id } } }), prisma.user.count({ where: { branchId: id, active: true } })]);
    if (others === 0) throw new HttpError(409, 'You cannot deactivate the only active branch');
    if (staff > 0) throw new HttpError(409, 'Move or disable the staff of this branch first');
    const open = await sc.stockTransfer.count({ where: { status: 'IN_TRANSIT', OR: [{ fromBranchId: id }, { toBranchId: id }] } });
    if (open > 0) throw new HttpError(409, 'This branch has stock transfers in transit');
  }
  const row = await prisma.branch.update({ where: { id }, data: { name: b.name, address: b.address === undefined ? undefined : b.address || null, phone: b.phone === undefined ? undefined : b.phone || null, active: b.active } });
  await audit(req, 'UPDATE', 'Branch', id, b);
  res.json(row);
}));

// ---------- Staff <-> branch ----------
r.get('/branches/users', auth(...STAFF_VIEW), wrap(async (_req: any, res: any) => {
  const users = await prisma.user.findMany({ orderBy: { id: 'asc' }, include: { branch: { select: { name: true } } } });
  res.json(users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, branchId: u.branchId, branchName: u.branch.name })));
}));
r.patch('/branches/users/:id', auth(...OWNER), wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  const b = z.object({ branchId: z.number().int() }).parse(req.body);
  const br = await prisma.branch.findFirst({ where: { id: b.branchId, active: true } });
  if (!br) throw new HttpError(400, 'Choose an active branch');
  await prisma.user.update({ where: { id }, data: { branchId: b.branchId } });
  await audit(req, 'MOVE_STAFF', 'User', id, { branchId: b.branchId });
  res.json({ ok: true });
}));

// ---------- Cross-branch overview (owner) ----------
r.get('/branches/summary', auth(...OWNER), wrap(async (req: any, res: any) => {
  const from = req.query.from ? dayStart(req.query.from) : new Date(dayStart().getTime() - 6 * 86400000);
  const to = new Date(dayStart(req.query.to).getTime() + 86400000);
  const [branches, sales, refunds, stock] = await Promise.all([
    prisma.branch.findMany({ where: { active: true }, orderBy: { id: 'asc' } }),
    prisma.sale.groupBy({ by: ['branchId'], where: { createdAt: { gte: from, lt: to } }, _sum: { total: true }, _count: true }),
    prisma.$queryRaw<any[]>(Prisma.sql`SELECT s."branchId" AS bid, COALESCE(SUM(r."refundAmount"),0) AS v FROM "SaleReturn" r JOIN "Sale" s ON s.id = r."saleId" WHERE r."createdAt" >= ${from} AND r."createdAt" < ${to} AND s."tenantId" = ${currentTenantId() ?? 0} GROUP BY 1`),
    prisma.$queryRaw<any[]>(Prisma.sql`SELECT "branchId" AS bid, COALESCE(SUM("availableQty" * "costPrice"),0) AS v FROM "Batch" WHERE "status" = 'ACTIVE' AND "expiryDate" >= ${todayDate()} AND "tenantId" = ${currentTenantId() ?? 0} GROUP BY 1`),
  ]);
  const rows = branches.map((b) => {
    const s = sales.find((x) => x.branchId === b.id);
    const gross = num(s?._sum.total), ref = num(refunds.find((x) => x.bid === b.id)?.v);
    return { id: b.id, name: b.name, invoices: s?._count || 0, grossSales: gross, refunds: ref, netSales: gross - ref, stockValue: num(stock.find((x) => x.bid === b.id)?.v) };
  });
  res.json({ from, to, rows, totals: { invoices: rows.reduce((t, x) => t + x.invoices, 0), grossSales: rows.reduce((t, x) => t + x.grossSales, 0), netSales: rows.reduce((t, x) => t + x.netSales, 0), stockValue: rows.reduce((t, x) => t + x.stockValue, 0) } });
}));

// ---------- Stock transfers between branches ----------
async function names() { return new Map((await prisma.branch.findMany()).map((b) => [b.id, b.name])); }

r.get('/transfers', auth(...GROUPS.all), wrap(async (req: any, res: any) => {
  const bid = req.user.branchId;
  const [rows, nm] = await Promise.all([
    sc.stockTransfer.findMany({ where: { OR: [{ fromBranchId: bid }, { toBranchId: bid }] }, orderBy: { id: 'desc' }, take: 100, include: { items: true } }),
    names(),
  ]);
  const meds = await prisma.medicine.findMany({ where: { id: { in: [...new Set(rows.flatMap((t: any) => t.items.map((i: any) => i.medicineId)))] as number[] } }, select: { id: true, name: true, strength: true } });
  const mn = new Map(meds.map((m) => [m.id, m.name + (m.strength ? ' ' + m.strength : '')]));
  res.json({
    currentBranchId: bid,
    items: rows.map((t: any) => ({
      id: t.id, status: t.status, note: t.note, createdAt: t.createdAt, receivedAt: t.receivedAt,
      fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, from: nm.get(t.fromBranchId), to: nm.get(t.toBranchId),
      lines: t.items.map((i: any) => ({ medicine: mn.get(i.medicineId) || '#' + i.medicineId, batchNo: i.batchNo, qty: i.qty })),
      value: t.items.reduce((s: number, i: any) => s + i.qty * num(i.costPrice), 0),
    })),
  });
}));

r.post('/transfers', auth(...TRANSFER), wrap(async (req: any, res: any) => {
  const b = z.object({
    toBranchId: z.number().int(), note: z.string().max(200).optional(),
    items: z.array(z.object({ batchId: z.number().int(), qty: z.number().int().positive() })).min(1).max(100),
  }).parse(req.body);
  const from = req.user.branchId;
  if (b.toBranchId === from) throw new HttpError(400, 'Choose a different destination branch');
  const to = await prisma.branch.findFirst({ where: { id: b.toBranchId, active: true } });
  if (!to) throw new HttpError(400, 'The destination branch is not active');
  const merged = new Map<number, number>();
  b.items.forEach((i) => merged.set(i.batchId, (merged.get(i.batchId) || 0) + i.qty));

  const t = await prisma.$transaction(async (tx: any) => {
    const batches = await tx.batch.findMany({ where: { id: { in: [...merged.keys()] }, branchId: from } });
    if (batches.length !== merged.size) throw new HttpError(400, 'One of the selected batches was not found in this branch');
    const transfer = await tx.stockTransfer.create({ data: { fromBranchId: from, toBranchId: b.toBranchId, createdById: req.user.id, note: b.note } });
    for (const bt of batches) {
      const qty = merged.get(bt.id)!;
      if (bt.expiryDate < todayDate()) throw new HttpError(422, `Batch ${bt.batchNo} has expired and cannot be transferred`);
      await takeFromBatch(tx, bt.id, qty); // atomic, never negative
      await tx.stockTransferItem.create({ data: { transferId: transfer.id, batchId: bt.id, medicineId: bt.medicineId, batchNo: bt.batchNo, expiryDate: bt.expiryDate, costPrice: bt.costPrice, qty } });
      await tx.stockMovement.create({ data: { batchId: bt.id, medicineId: bt.medicineId, branchId: from, type: 'ADJUST_OUT', qty: -qty, reason: `Transfer #${transfer.id} to ${to.name}`, refType: 'TRANSFER_OUT', refId: transfer.id, userId: req.user.id } });
    }
    return transfer;
  }, { timeout: 30000 });
  await audit(req, 'CREATE', 'StockTransfer', t.id, { to: b.toBranchId, lines: merged.size });
  res.json(t);
}));

r.post('/transfers/:id/receive', auth(...TRANSFER), wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  await prisma.$transaction(async (tx: any) => {
    const flip = await tx.stockTransfer.updateMany({ where: { id, toBranchId: req.user.branchId, status: 'IN_TRANSIT' }, data: { status: 'RECEIVED', receivedAt: new Date(), receivedById: req.user.id } });
    if (flip.count === 0) throw new HttpError(409, 'This transfer cannot be received here (wrong branch, or already received/cancelled)');
    const items = await tx.stockTransferItem.findMany({ where: { transferId: id } });
    for (const i of items) {
      const exist = await tx.batch.findUnique({ where: { medicineId_branchId_batchNo: { medicineId: i.medicineId, branchId: req.user.branchId, batchNo: i.batchNo } } });
      const batch = exist
        ? await tx.batch.update({ where: { id: exist.id }, data: { availableQty: { increment: i.qty }, receivedQty: { increment: i.qty } } })
        : await tx.batch.create({ data: { medicineId: i.medicineId, branchId: req.user.branchId, batchNo: i.batchNo, expiryDate: i.expiryDate, costPrice: i.costPrice, receivedQty: i.qty, availableQty: i.qty } });
      await tx.stockMovement.create({ data: { batchId: batch.id, medicineId: i.medicineId, branchId: req.user.branchId, type: 'ADJUST_IN', qty: i.qty, reason: `Transfer #${id} received`, refType: 'TRANSFER_IN', refId: id, userId: req.user.id } });
    }
  }, { timeout: 30000 });
  await audit(req, 'RECEIVE', 'StockTransfer', id);
  res.json({ ok: true });
}));

r.post('/transfers/:id/cancel', auth(...TRANSFER), wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  await prisma.$transaction(async (tx: any) => {
    const flip = await tx.stockTransfer.updateMany({ where: { id, fromBranchId: req.user.branchId, status: 'IN_TRANSIT' }, data: { status: 'CANCELLED' } });
    if (flip.count === 0) throw new HttpError(409, 'Only the sending branch can cancel a transfer that is still in transit');
    const items = await tx.stockTransferItem.findMany({ where: { transferId: id } });
    for (const i of items) {
      await tx.batch.update({ where: { id: i.batchId }, data: { availableQty: { increment: i.qty } } });
      await tx.stockMovement.create({ data: { batchId: i.batchId, medicineId: i.medicineId, branchId: req.user.branchId, type: 'ADJUST_IN', qty: i.qty, reason: `Transfer #${id} cancelled`, refType: 'TRANSFER_CANCEL', refId: id, userId: req.user.id } });
    }
  }, { timeout: 30000 });
  await audit(req, 'CANCEL', 'StockTransfer', id);
  res.json({ ok: true });
}));
