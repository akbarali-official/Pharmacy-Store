import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { auth, wrap } from '../middleware';
import { todayDate } from '../stock';
import { getSettings } from './settings';

export const r = Router();
const ROLES = ['OWNER', 'MANAGER', 'ACCOUNTANT'];
const num = (v: any) => Number(v ?? 0);
const dayStart = (s?: any) => { const d = s ? new Date(String(s) + 'T00:00:00') : new Date(); d.setHours(0, 0, 0, 0); return d; };
const range = (q: any) => ({
  from: q.from ? dayStart(q.from) : new Date(dayStart().getTime() - 29 * 86400000),
  to: new Date(dayStart(q.to).getTime() + 86400000),
});
const csvCell = (v: any) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const sendCsv = (res: any, name: string, header: string[], rows: any[][]) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('\uFEFF' + [header.join(','), ...rows.map((x) => x.map(csvCell).join(','))].join('\n'));
};

// ---- Profit by medicine (net of returns; item prices before bill-level discounts) ----
async function products(branchId: number, from: Date, to: Date) {
  const rows = await prisma.$queryRaw<any[]>(Prisma.sql`
    SELECT si."medicineId" AS id, MAX(si."nameSnap") AS name,
           SUM(si."qty" - COALESCE(r.q, 0)) AS qty,
           SUM((si."qty" - COALESCE(r.q, 0)) * si."unitPrice") AS revenue,
           SUM((si."qty" - COALESCE(r.q, 0)) * si."costPrice") AS cost
    FROM "SaleItem" si
    JOIN "Sale" s ON s.id = si."saleId"
    LEFT JOIN (SELECT "saleItemId", SUM("qty") AS q FROM "SaleReturnItem" GROUP BY 1) r ON r."saleItemId" = si.id
    WHERE s."branchId" = ${branchId} AND s."createdAt" >= ${from} AND s."createdAt" < ${to}
    GROUP BY si."medicineId"
    HAVING SUM(si."qty" - COALESCE(r.q, 0)) > 0
    ORDER BY SUM((si."qty" - COALESCE(r.q, 0)) * (si."unitPrice" - si."costPrice")) DESC
    LIMIT 300`);
  return rows.map((x) => { const revenue = num(x.revenue), cost = num(x.cost), profit = revenue - cost; return { id: x.id, name: x.name, qty: num(x.qty), revenue, cost, profit, margin: revenue ? (profit / revenue) * 100 : 0 }; });
}
r.get('/analytics/products', auth(...ROLES), wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const items = await products(req.user.branchId, from, to);
  res.json({ items, totals: { revenue: items.reduce((s, x) => s + x.revenue, 0), profit: items.reduce((s, x) => s + x.profit, 0), qty: items.reduce((s, x) => s + x.qty, 0) } });
}));
r.get('/analytics/products.csv', auth(...ROLES), wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const items = await products(req.user.branchId, from, to);
  sendCsv(res, 'profit-by-medicine.csv', ['Medicine', 'Qty sold', 'Revenue', 'Cost', 'Profit', 'Margin %'], items.map((x) => [x.name, x.qty, x.revenue.toFixed(2), x.cost.toFixed(2), x.profit.toFixed(2), x.margin.toFixed(1)]));
}));

// ---- Dead stock: stock on the shelf that has not sold for N days ----
async function dead(branchId: number, days: number) {
  const cutoff = new Date(Date.now() - days * 86400000);
  const rows = await prisma.$queryRaw<any[]>(Prisma.sql`
    SELECT m.id, m.name, m.strength, SUM(b."availableQty") AS qty, SUM(b."availableQty" * b."costPrice") AS value, MAX(ls."lastSold") AS "lastSold"
    FROM "Batch" b
    JOIN "Medicine" m ON m.id = b."medicineId"
    LEFT JOIN (SELECT si."medicineId", MAX(s."createdAt") AS "lastSold" FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" WHERE s."branchId" = ${branchId} GROUP BY 1) ls ON ls."medicineId" = m.id
    WHERE b."branchId" = ${branchId} AND b."availableQty" > 0 AND b."expiryDate" >= ${todayDate()} AND b."status" = 'ACTIVE'
    GROUP BY m.id, m.name, m.strength
    HAVING MAX(ls."lastSold") IS NULL OR MAX(ls."lastSold") < ${cutoff}
    ORDER BY SUM(b."availableQty" * b."costPrice") DESC
    LIMIT 300`);
  return rows.map((x) => ({ id: x.id, name: x.name + (x.strength ? ' ' + x.strength : ''), qty: num(x.qty), value: num(x.value), lastSold: x.lastSold }));
}
const daysOf = (q: any) => Math.min(730, Math.max(7, Number(q.days) || 90));
r.get('/analytics/dead-stock', auth(...ROLES), wrap(async (req: any, res: any) => {
  const items = await dead(req.user.branchId, daysOf(req.query));
  res.json({ items, totalValue: items.reduce((s, x) => s + x.value, 0) });
}));
r.get('/analytics/dead-stock.csv', auth(...ROLES), wrap(async (req: any, res: any) => {
  const items = await dead(req.user.branchId, daysOf(req.query));
  sendCsv(res, 'dead-stock.csv', ['Medicine', 'Qty on shelf', 'Value at cost', 'Last sold'], items.map((x) => [x.name, x.qty, x.value.toFixed(2), x.lastSold ? new Date(x.lastSold).toISOString().slice(0, 10) : 'never']));
}));

// ---- When do we sell? hour of day and day of week (store time zone) ----
r.get('/analytics/patterns', auth(...ROLES), wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const tz = (await getSettings()).timezone;
  const branchId = req.user.branchId;
  const [hours, days] = await Promise.all([
    prisma.$queryRaw<any[]>(Prisma.sql`SELECT EXTRACT(HOUR FROM ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${tz}))::int AS k, COUNT(*) AS c, COALESCE(SUM("total"),0) AS t FROM "Sale" WHERE "branchId" = ${branchId} AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY 1`),
    prisma.$queryRaw<any[]>(Prisma.sql`SELECT EXTRACT(DOW FROM ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${tz}))::int AS k, COUNT(*) AS c, COALESCE(SUM("total"),0) AS t FROM "Sale" WHERE "branchId" = ${branchId} AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY 1`),
  ]);
  const fill = (rows: any[], n: number) => Array.from({ length: n }, (_, k) => { const x = rows.find((y) => num(y.k) === k); return { k, invoices: num(x?.c), total: num(x?.t) }; });
  res.json({ hours: fill(hours, 24), weekdays: fill(days, 7) });
}));

// ---- Sales by category ----
r.get('/analytics/categories', auth(...ROLES), wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const branchId = req.user.branchId;
  const rows = await prisma.$queryRaw<any[]>(Prisma.sql`
    SELECT COALESCE(c."name", 'Uncategorised') AS name, SUM(si."qty") AS qty, SUM(si."lineTotal") AS revenue, SUM(si."lineTotal" - si."costPrice" * si."qty") AS profit
    FROM "SaleItem" si
    JOIN "Sale" s ON s.id = si."saleId"
    JOIN "Medicine" m ON m.id = si."medicineId"
    LEFT JOIN "Category" c ON c.id = m."categoryId"
    WHERE s."branchId" = ${branchId} AND s."createdAt" >= ${from} AND s."createdAt" < ${to}
    GROUP BY 1 ORDER BY SUM(si."lineTotal") DESC`);
  res.json(rows.map((x) => ({ name: x.name, qty: num(x.qty), revenue: num(x.revenue), profit: num(x.profit) })));
}));
