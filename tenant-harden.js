// tenant-harden.js  --  Phase 1c: close cross-pharmacy holes found in security.ts and pos.ts
// Run from the Pharmacy-Store folder:  node tenant-harden.js
// Needs tenant-code.js to have been run first. Database change: NO.
//
//  security.ts : login/lockout/reset audit-log rows are stamped with the right pharmacy
//                (otherwise pharmacy #1's owner would see other pharmacies' failed logins),
//                unknown-email attempts get tenant 0 (visible to nobody),
//                reset e-mails use the user's own pharmacy name
//  pos.ts      : a sale can only be linked to a customer of the SAME pharmacy
// Atomic: if ANY anchor is not found nothing is written. Backups: _update_backup/<timestamp>/.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'vip-pharmacy-backend', 'src');

const EDITS = [
  // ---- security.ts ----
  { file: 'security.ts',
    find: "import { prisma } from '../db';",
    repl: "import { prisma, runWithTenant } from '../db';" },
  { file: 'security.ts', count: 3,
    find: 'data: { userId: user.id, action:',
    repl: 'data: { tenantId: user.tenantId, userId: user.id, action:' },
  { file: 'security.ts',
    find: "data: { action: 'LOGIN_FAIL', entity: 'User', meta:",
    repl: "data: { tenantId: 0, action: 'LOGIN_FAIL', entity: 'User', meta:" },
  { file: 'security.ts',
    find: 'await sc.user.update({ where: { id: row.userId }, data: { passwordHash:',
    repl: 'const ru = await sc.user.update({ where: { id: row.userId }, data: { passwordHash:' },
  { file: 'security.ts',
    find: "data: { userId: row.userId, action: 'PASSWORD_RESET',",
    repl: "data: { tenantId: ru.tenantId, userId: row.userId, action: 'PASSWORD_RESET'," },
  { file: 'security.ts',
    find: "esc((await getSettings()).storeName || 'Pharmacy')",
    repl: "esc((await runWithTenant(user.tenantId ?? 1, () => getSettings())).storeName || 'Pharmacy')" },

  // ---- pos.ts ----
  { file: 'pos.ts',
    find: "if (meds.length !== merged.size) throw new HttpError(400, 'A medicine is missing or inactive');",
    repl: ["if (meds.length !== merged.size) throw new HttpError(400, 'A medicine is missing or inactive');",
           "    if (b.customerId != null && !(await tx.customer.findFirst({ where: { id: b.customerId } }))) throw new HttpError(400, 'Customer not found');"].join('\n') },
];

function fail(msg) {
  console.error('\nERROR: ' + msg + '\nNothing was changed.');
  process.exit(1);
}

if (!fs.existsSync(SRC)) fail('Could not find ' + SRC + '. Run this script inside the Pharmacy-Store folder.');
const dbPath = path.join(SRC, 'db.ts');
if (!fs.existsSync(dbPath) || !fs.readFileSync(dbPath, 'utf8').includes('tenantStore'))
  fail('src/db.ts has no tenant support. Run tenant-code.js first.');

const routeFiles = new Set(['security.ts', 'pos.ts']);
const fileOf = (name) => (routeFiles.has(name) ? 'routes/' + name : name);
const files = {};
function load(name) {
  if (files[name]) return files[name];
  const p = path.join(SRC, name);
  if (!fs.existsSync(p)) fail('File not found: src/' + name);
  const raw = fs.readFileSync(p, 'utf8');
  files[name] = { path: p, crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n'), changed: false };
  return files[name];
}

let applied = 0, skipped = 0;
for (const e of EDITS) {
  const f = load(fileOf(e.file));
  if (f.text.includes(e.repl)) { skipped++; continue; }
  const expected = e.count || 1;
  const count = f.text.split(e.find).length - 1;
  if (count !== expected)
    fail('In src/' + fileOf(e.file) + ' I expected to find this ' + expected + ' time(s), but found it ' + count + ' time(s):\n  ' + e.find.split('\n')[0] + '\nPlease send me this file.');
  f.text = f.text.split(e.find).join(e.repl);
  f.changed = true;
  applied++;
}

const changedFiles = Object.values(files).filter((f) => f.changed);
if (!changedFiles.length) {
  console.log('Already installed. Nothing to do.');
  process.exit(0);
}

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
