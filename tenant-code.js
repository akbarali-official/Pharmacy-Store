// tenant-code.js  --  Phase 1b: tenant context + automatic tenant filter (BACKEND CODE ONLY)
// Run from the Pharmacy-Store folder:  node tenant-code.js
//
// Needs tenant-db.js to have been run (and its migration applied to Neon) first.
// Database change: NO.
//
// What it does:
//  * db.ts         : rewritten. Adds tenant context + an automatic "tenantId = current pharmacy" filter
//  * middleware.ts : signed-in requests run inside their pharmacy's context; X-Branch-Id must belong to
//                    the SAME pharmacy (closes the cross-pharmacy branch switch hole)
//  * stock.ts      : invoice/order counters are per pharmacy (pharmacy #1 keeps its old counters)
//  * settings.ts   : settings are per pharmacy (pharmacy #1 keeps its old keys)
//  * store.ts      : public shop picks the pharmacy by ?shop=slug (default "main"); order numbers per pharmacy
//  * branches.ts   : cross-branch overview raw SQL filtered by pharmacy
// Atomic: if ANY anchor is not found, nothing is written. Backups go to _update_backup/<timestamp>/.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'vip-pharmacy-backend', 'src');

const DB_NEW = `import { AsyncLocalStorage } from 'async_hooks';
import { Prisma, PrismaClient } from '@prisma/client';

// ---------------------------------------------------------------
// Multi-tenant support
// Every signed-in request runs inside a "tenant context" (set in middleware.ts auth()).
// The extension below then adds  tenantId = <current pharmacy>  to every query on the
// tenant tables and stamps tenantId on every create.
// Raw SQL ($queryRaw) is NOT filtered: raw queries must filter by tenantId / branchId themselves.
// "prismaGlobal" is the UNFILTERED client: only for login, tenant lookup and platform admin code.
// ---------------------------------------------------------------
export const tenantStore = new AsyncLocalStorage<{ tenantId: number }>();
export const currentTenantId = (): number | undefined => tenantStore.getStore()?.tenantId;
export const runWithTenant = <T>(tenantId: number, fn: () => T): T => tenantStore.run({ tenantId }, fn);

// Must match the models that have a tenantId column in prisma/schema.prisma
export const TENANT_MODELS = new Set<string>([
  'Branch', 'User', 'Category', 'Medicine', 'Batch', 'StockMovement', 'Supplier', 'Purchase',
  'Customer', 'CashSession', 'Sale', 'SaleReturn', 'Expense', 'AuditLog', 'OnlineOrder',
  'SupplierPayment', 'PurchaseReturn', 'CustomerLedger', 'StockCount', 'StockTransfer', 'PrescriptionLog',
]);

export function applyTenant(model: string, operation: string, args: any, tid: number | undefined): any {
  if (tid == null || !TENANT_MODELS.has(model)) return args;
  const a: any = { ...(args || {}) };
  switch (operation) {
    case 'findFirst':
    case 'findFirstOrThrow':
    case 'findMany':
    case 'count':
    case 'aggregate':
    case 'groupBy':
    case 'updateMany':
    case 'deleteMany':
    case 'findUnique':
    case 'findUniqueOrThrow':
    case 'update':
    case 'delete':
      a.where = { ...(a.where || {}), tenantId: tid };
      break;
    case 'create':
      a.data = { ...(a.data || {}), tenantId: tid };
      break;
    case 'createMany':
    case 'createManyAndReturn':
      a.data = Array.isArray(a.data) ? a.data.map((d: any) => ({ ...d, tenantId: tid })) : { ...(a.data || {}), tenantId: tid };
      break;
    case 'upsert':
      a.where = { ...(a.where || {}), tenantId: tid };
      a.create = { ...(a.create || {}), tenantId: tid };
      break;
  }
  return a;
}

const base = new PrismaClient();
export const prismaGlobal: PrismaClient = base;
export const prisma: PrismaClient = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }: any) {
        return query(applyTenant(model, operation, args, currentTenantId()));
      },
    },
  },
}) as unknown as PrismaClient;

export const D = (v: any) => new Prisma.Decimal(v ?? 0);
export type Tx = Prisma.TransactionClient;
`;

// ---------- edits to existing files (exact text anchors) ----------
const EDITS = [
  // middleware.ts
  { file: 'middleware.ts',
    find: "import { prisma } from './db';",
    repl: "import { prisma, tenantStore } from './db';" },
  { file: 'middleware.ts',
    find: "const br = await prisma.branch.findFirst({ where: { id: hb, active: true } });",
    repl: "const br = await prisma.branch.findFirst({ where: { id: hb, active: true, tenantId: (user as any).tenantId ?? 1 } as any });" },
  { file: 'middleware.ts',
    find: ["      if (br) req.user = { ...user, branchId: hb };", "    }", "    next();"].join('\n'),
    repl: ["      if (br) req.user = { ...user, branchId: hb };", "    }", "    tenantStore.run({ tenantId: (user as any).tenantId ?? 1 }, () => next());"].join('\n') },

  // stock.ts
  { file: 'stock.ts',
    find: "import { prisma, Tx } from './db';",
    repl: "import { prisma, Tx, currentTenantId } from './db';" },
  { file: 'stock.ts',
    find: "const c = await tx.counter.upsert({ where: { key }, update: { value: { increment: 1 } }, create: { key, value: 1 } });",
    repl: ["const tid = currentTenantId();",
           "  const k = tid && tid !== 1 ? 't' + tid + ':' + key : key; // pharmacy #1 keeps its old counters",
           "  const c = await tx.counter.upsert({ where: { key: k }, update: { value: { increment: 1 } }, create: { key: k, value: 1 } });"].join('\n') },

  // settings.ts
  { file: 'settings.ts',
    find: "import { prisma } from '../db';",
    repl: "import { prisma, currentTenantId } from '../db';" },
  { file: 'settings.ts',
    find: "const rows = await prisma.setting.findMany();",
    repl: ["const p = currentTenantId() && currentTenantId() !== 1 ? 't' + currentTenantId() + ':' : '';",
           "  const rows = (await prisma.setting.findMany()).filter((r) => (p ? r.key.startsWith(p) : !r.key.includes(':')));"].join('\n') },
  { file: 'settings.ts',
    find: "rows.forEach((r) => (s[r.key] = r.value));",
    repl: "rows.forEach((r) => (s[r.key.slice(p.length)] = r.value));" },
  { file: 'settings.ts',
    find: "await prisma.setting.upsert({ where: { key }, update: { value: String(value) }, create: { key, value: String(value) } });",
    repl: ["const k = currentTenantId() && currentTenantId() !== 1 ? 't' + currentTenantId() + ':' + key : key;",
           "    await prisma.setting.upsert({ where: { key: k }, update: { value: String(value) }, create: { key: k, value: String(value) } });"].join('\n') },

  // store.ts
  { file: 'store.ts',
    find: "import { prisma, D } from '../db';",
    repl: "import { prisma, prismaGlobal, tenantStore, currentTenantId, D } from '../db';" },
  { file: 'store.ts',
    find: "export const r = Router();",
    repl: ["export const r = Router();",
           "",
           "// Public shop: the pharmacy is chosen by ?shop=<slug> (or header x-shop). Default: \"main\" (pharmacy #1).",
           "r.use('/store', wrap(async (req: any, _res: any, next: any) => {",
           "  const slug = String(req.headers['x-shop'] || req.query.shop || 'main').toLowerCase().slice(0, 60);",
           "  const t = await prismaGlobal.tenant.findUnique({ where: { slug } });",
           "  if (!t || t.status !== 'ACTIVE') throw new HttpError(404, 'This pharmacy was not found');",
           "  tenantStore.run({ tenantId: t.id }, () => next());",
           "}));"].join('\n') },
  { file: 'store.ts',
    find: "orderNo: 'WEB-' + String(num).padStart(5, '0')",
    repl: "orderNo: (currentTenantId() && currentTenantId() !== 1 ? 'W' + currentTenantId() + '-' : 'WEB-') + String(num).padStart(5, '0')" },

  // branches.ts
  { file: 'branches.ts',
    find: "import { prisma, D } from '../db';",
    repl: "import { prisma, D, currentTenantId } from '../db';" },
  { file: 'branches.ts',
    find: 'r."createdAt" < ${to} GROUP BY 1',
    repl: 'r."createdAt" < ${to} AND s."tenantId" = ${currentTenantId() ?? 0} GROUP BY 1' },
  { file: 'branches.ts',
    find: '"expiryDate" >= ${todayDate()} GROUP BY 1',
    repl: '"expiryDate" >= ${todayDate()} AND "tenantId" = ${currentTenantId() ?? 0} GROUP BY 1' },
];

function fail(msg) {
  console.error('\nERROR: ' + msg + '\nNothing was changed.');
  process.exit(1);
}

if (!fs.existsSync(SRC)) fail('Could not find ' + SRC + '. Run this script inside the Pharmacy-Store folder.');

// the database part must be installed first
const schemaPath = path.join(ROOT, 'vip-pharmacy-backend', 'prisma', 'schema.prisma');
if (!fs.existsSync(schemaPath) || !/^model\s+Tenant\s*\{/m.test(fs.readFileSync(schemaPath, 'utf8')))
  fail('schema.prisma has no Tenant model. Run tenant-db.js first (and apply its migration to Neon).');

// ---- load files (normalise line endings, remember the original ones) ----
const files = {};
function load(name) {
  if (files[name]) return files[name];
  const p = path.join(SRC, name);
  if (!fs.existsSync(p)) fail('File not found: src/' + name);
  const raw = fs.readFileSync(p, 'utf8');
  files[name] = { path: p, crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n'), changed: false };
  return files[name];
}
const sub = (name) => (name.includes('/') ? name : name);
const routeFiles = new Set(['settings.ts', 'store.ts', 'branches.ts']);
const fileOf = (name) => (routeFiles.has(name) ? 'routes/' + name : name);

// ---- db.ts ----
const dbf = load('db.ts');
let applied = 0, skipped = 0;
if (dbf.text.includes('tenantStore')) skipped++;
else {
  if (!dbf.text.includes('new PrismaClient()')) fail('src/db.ts does not look like the expected file (no "new PrismaClient()").');
  dbf.text = DB_NEW;
  dbf.changed = true;
  applied++;
}

// ---- the other edits ----
for (const e of EDITS) {
  const f = load(fileOf(e.file));
  if (f.text.includes(e.repl)) { skipped++; continue; }
  const count = f.text.split(e.find).length - 1;
  if (count !== 1)
    fail('In src/' + fileOf(e.file) + ' I expected to find this exactly once, but found it ' + count + ' time(s):\n  ' + e.find.split('\n')[0] + '\nPlease send me this file.');
  f.text = f.text.replace(e.find, () => e.repl);
  f.changed = true;
  applied++;
}

const changedFiles = Object.values(files).filter((f) => f.changed);
if (!changedFiles.length) {
  console.log('Already installed. Nothing to do.');
  process.exit(0);
}

// ---- backup + write ----
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
for (const f of changedFiles) {
  const rel = path.relative(SRC, f.path);
  const dest = path.join(ROOT, '_update_backup', stamp, 'src', rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(f.path, dest);
  fs.writeFileSync(f.path, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
}

console.log('\nDONE. ' + applied + ' change(s) applied, ' + skipped + ' already present.');
console.log('Files changed: ' + changedFiles.map((f) => path.relative(SRC, f.path)).join(', '));
console.log('Backup: _update_backup/' + stamp + '/src/');
console.log('\nDatabase change: NO.\n');
