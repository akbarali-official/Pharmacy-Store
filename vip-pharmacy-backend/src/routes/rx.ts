import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { auth, wrap, audit, HttpError, pageOf } from '../middleware';

export const r = Router();
const sc = prisma as any;
const WRITE = ['OWNER', 'MANAGER', 'PHARMACIST'];
const VIEW = [...WRITE, 'ACCOUNTANT'];
const csvCell = (v: any) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

const entry = z.object({
  invoiceNo: z.string().trim().max(30).optional().or(z.literal('')),
  patientName: z.string().trim().min(2).max(100),
  patientAge: z.string().trim().max(20).optional().or(z.literal('')),
  patientPhone: z.string().trim().max(30).optional().or(z.literal('')),
  prescriberName: z.string().trim().min(2).max(100),
  prescriberRegNo: z.string().trim().max(60).optional().or(z.literal('')),
  prescriberClinic: z.string().trim().max(150).optional().or(z.literal('')),
  prescriptionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'prescription date must be YYYY-MM-DD'),
  items: z.array(z.object({ name: z.string().trim().min(1).max(150), qty: z.number().int().positive().max(100000) })).min(1).max(50),
  notes: z.string().trim().max(300).optional().or(z.literal('')),
});
const clean = (s?: string) => (s && s.trim() ? s.trim() : null);

r.get('/rx', auth(...VIEW), wrap(async (req: any, res: any) => {
  const { q, from, to, voided } = req.query;
  const { page, pageSize, skip, take } = pageOf(req.query);
  const where: any = { branchId: req.user.branchId };
  if (voided !== '1') where.voidedAt = null;
  if (q) { const s = String(q); where.OR = ['patientName', 'prescriberName', 'invoiceNo', 'prescriberRegNo', 'patientPhone'].map((f) => ({ [f]: { contains: s, mode: 'insensitive' } })); }
  if (from || to) where.prescriptionDate = { ...(from ? { gte: new Date(from + 'T00:00:00') } : {}), ...(to ? { lte: new Date(to + 'T00:00:00') } : {}) };
  const [total, items] = await Promise.all([sc.prescriptionLog.count({ where }), sc.prescriptionLog.findMany({ where, orderBy: { id: 'desc' }, skip, take })]);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(items.map((x: any) => x.userId))] as number[] } }, select: { id: true, name: true } });
  const nm = new Map(users.map((u) => [u.id, u.name]));
  res.json({ total, page, pageSize, items: items.map((x: any) => ({ ...x, recordedBy: nm.get(x.userId) || '' })) });
}));

r.post('/rx', auth(...WRITE), wrap(async (req: any, res: any) => {
  const b = entry.parse(req.body);
  const row = await sc.prescriptionLog.create({
    data: {
      branchId: req.user.branchId, userId: req.user.id, invoiceNo: clean(b.invoiceNo), patientName: b.patientName, patientAge: clean(b.patientAge), patientPhone: clean(b.patientPhone),
      prescriberName: b.prescriberName, prescriberRegNo: clean(b.prescriberRegNo), prescriberClinic: clean(b.prescriberClinic), prescriptionDate: new Date(b.prescriptionDate),
      items: b.items, notes: clean(b.notes),
    },
  });
  await audit(req, 'CREATE', 'PrescriptionLog', row.id, { invoiceNo: b.invoiceNo || null });
  res.json(row);
}));

// Entries are never deleted (audit trail). A manager can void one with a reason.
r.post('/rx/:id/void', auth('OWNER', 'MANAGER'), wrap(async (req: any, res: any) => {
  const id = Number(req.params.id);
  const b = z.object({ reason: z.string().trim().min(3).max(200) }).parse(req.body);
  const x = await sc.prescriptionLog.updateMany({ where: { id, branchId: req.user.branchId, voidedAt: null }, data: { voidedAt: new Date(), voidReason: b.reason, voidedById: req.user.id } });
  if (!x.count) throw new HttpError(404, 'Entry not found or already voided');
  await audit(req, 'VOID', 'PrescriptionLog', id, { reason: b.reason });
  res.json({ ok: true });
}));

r.get('/rx.csv', auth(...VIEW), wrap(async (req: any, res: any) => {
  const { from, to } = req.query;
  const where: any = { branchId: req.user.branchId, voidedAt: null };
  if (from || to) where.prescriptionDate = { ...(from ? { gte: new Date(from + 'T00:00:00') } : {}), ...(to ? { lte: new Date(to + 'T00:00:00') } : {}) };
  const rows = await sc.prescriptionLog.findMany({ where, orderBy: { id: 'asc' } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="prescription-register.csv"');
  res.send('\uFEFF' + ['Entry,Recorded,Prescription date,Invoice,Patient,Age,Phone,Prescriber,Reg no,Clinic,Medicines,Notes',
    ...rows.map((x: any) => [x.id, x.createdAt.toISOString().slice(0, 10), x.prescriptionDate.toISOString().slice(0, 10), x.invoiceNo, x.patientName, x.patientAge, x.patientPhone, x.prescriberName, x.prescriberRegNo, x.prescriberClinic,
      (x.items as any[]).map((i) => `${i.name} x${i.qty}`).join('; '), x.notes].map(csvCell).join(','))].join('\n'));
}));
