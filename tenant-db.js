// tenant-db.js  --  Phase 1a: multi-tenant foundation (DATABASE ONLY)
// Run from the Pharmacy-Store folder:  node tenant-db.js
//
// What it does (safe + idempotent):
//  1. Backs up prisma/schema.prisma to _update_backup/<timestamp>/
//  2. Adds a Tenant model and a tenantId column (default 1) to every tenant-owned table
//  3. Makes sku / barcode / names / phone / invoiceNo unique PER TENANT instead of globally
//  4. Writes prisma/migrations/<stamp>_tenant_foundation/migration.sql
// Your existing data becomes Tenant #1. The running app keeps working unchanged.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const BE = path.join(ROOT, 'vip-pharmacy-backend');
const SCHEMA = path.join(BE, 'prisma', 'schema.prisma');
const MIGS = path.join(BE, 'prisma', 'migrations');
const MIG_NAME = '20261205235900_tenant_foundation';

// Tables that are created directly (not as nested children) and belong to one pharmacy
const SCOPED = [
  'Branch', 'User', 'Category', 'Medicine', 'Batch', 'StockMovement', 'Supplier', 'Purchase',
  'Customer', 'CashSession', 'Sale', 'SaleReturn', 'Expense', 'AuditLog', 'OnlineOrder',
  'SupplierPayment', 'PurchaseReturn', 'CustomerLedger', 'StockCount', 'StockTransfer', 'PrescriptionLog',
];
// Global @unique fields that must become unique per tenant
const UNIQUES = {
  Branch: ['name'],
  Category: ['name'],
  Medicine: ['sku', 'barcode'],
  Supplier: ['name'],
  Customer: ['phone'],
  Sale: ['invoiceNo'],
};

function fail(msg) {
  console.error('\nERROR: ' + msg + '\nNothing was changed.');
  process.exit(1);
}

if (!fs.existsSync(SCHEMA)) fail('Could not find ' + SCHEMA + '. Run this script inside the Pharmacy-Store folder.');

const original = fs.readFileSync(SCHEMA, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';

const migrationExists =
  fs.existsSync(MIGS) && fs.readdirSync(MIGS).some((d) => d.endsWith('_tenant_foundation'));

if (/^model\s+Tenant\s*\{/m.test(original) || migrationExists) {
  console.log('Already installed (Tenant model or tenant_foundation migration exists). Nothing to do.');
  process.exit(0);
}

// ---------- patch schema ----------
const lines = original.split(/\r?\n/);
const out = [];
const foundModels = new Set();
const removedUnique = new Set(); // "Model.field"
let cur = null;
let pendingUnique = [];

for (let line of lines) {
  const m = line.match(/^model\s+(\w+)\s*\{/);
  if (m) {
    cur = m[1];
    pendingUnique = [];
    out.push(line);
    if (SCOPED.includes(cur)) {
      foundModels.add(cur);
      out.push('  tenantId Int @default(1)');
    }
    continue;
  }
  if (cur && line.trim() === '}') {
    if (SCOPED.includes(cur)) {
      pendingUnique.forEach((f) => out.push(`  @@unique([tenantId, ${f}])`));
      out.push('  @@index([tenantId])');
    }
    cur = null;
    out.push(line);
    continue;
  }
  if (cur && UNIQUES[cur]) {
    for (const f of UNIQUES[cur]) {
      if (new RegExp('^\\s*' + f + '\\s').test(line) && /@unique\b/.test(line)) {
        line = line.replace(/\s+@unique\b/, '');
        pendingUnique.push(f);
        removedUnique.add(cur + '.' + f);
      }
    }
  }
  out.push(line);
}

const missingModels = SCOPED.filter((x) => !foundModels.has(x));
if (missingModels.length) fail('These models were not found in schema.prisma: ' + missingModels.join(', '));
const wantedUnique = Object.entries(UNIQUES).flatMap(([mdl, fs_]) => fs_.map((f) => mdl + '.' + f));
const missingUnique = wantedUnique.filter((x) => !removedUnique.has(x));
if (missingUnique.length) fail('Could not find @unique on: ' + missingUnique.join(', '));

let patched = out.join(eol).replace(/\s+$/, '') + eol;
patched +=
  eol +
  ['// ---- Multi-tenant: one row per pharmacy business ----',
   'model Tenant {',
   '  id        Int      @id @default(autoincrement())',
   '  name      String',
   '  slug      String   @unique',
   '  status    String   @default("ACTIVE")',
   '  createdAt DateTime @default(now())',
   '}'].join(eol) + eol;

// ---------- migration SQL ----------
const sql = [];
sql.push('-- Phase 1a: tenant foundation. Existing data becomes Tenant #1.');
sql.push('CREATE TABLE "Tenant" (');
sql.push('  "id" SERIAL NOT NULL,');
sql.push('  "name" TEXT NOT NULL,');
sql.push('  "slug" TEXT NOT NULL,');
sql.push(`  "status" TEXT NOT NULL DEFAULT 'ACTIVE',`);
sql.push('  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,');
sql.push('  CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")');
sql.push(');');
sql.push('CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");');
sql.push(
  `INSERT INTO "Tenant" ("id","name","slug") VALUES (1, COALESCE((SELECT "value" FROM "Setting" WHERE "key" = 'storeName' LIMIT 1), 'My Pharmacy'), 'main');`
);
sql.push(`SELECT setval(pg_get_serial_sequence('"Tenant"','id'), 1, true);`);
sql.push('');
for (const t of SCOPED) sql.push(`ALTER TABLE "${t}" ADD COLUMN "tenantId" INTEGER NOT NULL DEFAULT 1;`);
sql.push('');
sql.push('-- Global unique rules become per-tenant rules (no table or row is dropped)');
for (const [mdl, fl] of Object.entries(UNIQUES)) {
  for (const f of fl) {
    sql.push(`DROP INDEX IF EXISTS "${mdl}_${f}_key";`);
    sql.push(`CREATE UNIQUE INDEX "${mdl}_tenantId_${f}_key" ON "${mdl}"("tenantId", "${f}");`);
  }
}
sql.push('');
for (const t of SCOPED) sql.push(`CREATE INDEX "${t}_tenantId_idx" ON "${t}"("tenantId");`);
sql.push('');

// ---------- write everything ----------
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const bdir = path.join(ROOT, '_update_backup', stamp);
fs.mkdirSync(bdir, { recursive: true });
fs.writeFileSync(path.join(bdir, 'schema.prisma'), original);

fs.writeFileSync(SCHEMA, patched);
const mdir = path.join(MIGS, MIG_NAME);
fs.mkdirSync(mdir, { recursive: true });
fs.writeFileSync(path.join(mdir, 'migration.sql'), sql.join('\n'));

console.log('\nDONE.');
console.log('  Backup of schema : _update_backup/' + stamp + '/schema.prisma');
console.log('  Schema patched   : vip-pharmacy-backend/prisma/schema.prisma');
console.log('  Migration written: vip-pharmacy-backend/prisma/migrations/' + MIG_NAME + '/migration.sql');
console.log('\nDatabase change: YES (not applied yet). Next: apply it to Neon, then push.\n');
