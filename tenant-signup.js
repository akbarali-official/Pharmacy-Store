// tenant-signup.js  --  Phase 2: sign-up for new pharmacies + platform admin API
// Run from the Pharmacy-Store folder:   node tenant-signup.js            (auto-detects your backend URL)
//                                    or node tenant-signup.js https://YOUR-BACKEND.vercel.app
// Needs tenant-code.js and tenant-harden.js to have been run first. Database change: NO.
//
// Sign-up stays CLOSED until you set the environment variable SIGNUP_MODE on the backend project:
//   closed (default)  nobody can register
//   approval          people can register, but the account stays PENDING until you activate it
//   open              accounts are active immediately
//
//  * middleware.ts : every request checks that the pharmacy is ACTIVE (suspended / pending pharmacies are blocked)
//  * security.ts   : login says so clearly (after the password is verified)
//  * routes/signup.ts (new): POST /signup, GET /signup/config, GET+PATCH /platform/tenants (you only)
//  * app.ts        : mounts the new routes
//  * vip-pharmacy-frontend/public/signup.html + signup.js (new): standalone sign-up page, served at /signup.html
// Atomic: if ANY anchor is not found nothing is written. Backups: _update_backup/<timestamp>/.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const BE = path.join(ROOT, 'vip-pharmacy-backend');
const FE = path.join(ROOT, 'vip-pharmacy-frontend');
const SRC = path.join(BE, 'src');

function fail(msg) { console.error('\nERROR: ' + msg + '\nNothing was changed.'); process.exit(1); }
if (!fs.existsSync(SRC)) fail('Could not find ' + SRC + '. Run this script inside the Pharmacy-Store folder.');

// ---------------- the new backend route file ----------------
const SIGNUP_TS = `import { Router } from 'express';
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
  .refine((p) => /[A-Za-z]/.test(p) && /\\d/.test(p), 'Use letters and at least one number')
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
`;

// ---------------- the standalone sign-up page ----------------
const SIGNUP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Create your pharmacy account</title>
<style>
  :root { --bg:#f4f7f6; --card:#fff; --ink:#12302b; --muted:#5b6f6a; --line:#d5e0dd; --brand:#0f5c4d; --err:#b3261e; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0e1b18; --card:#14262266; --ink:#e6f2ef; --muted:#9bb3ad; --line:#2a423d; --brand:#37b39b; --err:#ff8a80; } }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--ink); }
  main { max-width: 460px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 1.4rem; margin: 8px 0 4px; }
  p { color: var(--muted); line-height: 1.5; }
  form { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px; display:grid; gap:12px; }
  label { display:grid; gap:4px; font-size:.9rem; }
  input { font:inherit; padding:10px 12px; border-radius:10px; border:1px solid var(--line); background:transparent; color:var(--ink); }
  button { font:inherit; padding:12px; border:0; border-radius:10px; background:var(--brand); color:#fff; font-weight:600; cursor:pointer; }
  button[disabled] { opacity:.6; cursor:default; }
  .small { font-size:.8rem; }
  #msg { font-weight:600; }
  #msg.err { color:var(--err); }
</style>
</head>
<body>
<main>
  <h1>Create your pharmacy account</h1>
  <p id="note">Set up your own pharmacy system in a minute.</p>
  <form id="f" hidden>
    <label>Pharmacy name<input id="storeName" required minlength="2" maxlength="80" autocomplete="organization"></label>
    <label>Your name<input id="ownerName" required minlength="2" maxlength="80" autocomplete="name"></label>
    <label>Email<input id="email" type="email" required autocomplete="email"></label>
    <label>Phone (optional)<input id="phone" type="tel" maxlength="30" autocomplete="tel"></label>
    <label>Password<input id="password" type="password" required minlength="10" autocomplete="new-password"></label>
    <label>Repeat password<input id="password2" type="password" required minlength="10" autocomplete="new-password"></label>
    <p class="small">At least 10 characters, with letters and a number.</p>
    <p class="small">By creating an account you confirm that you hold the licences and permissions required to run a pharmacy and to sell medicines in your area.</p>
    <button id="go" type="submit">Create account</button>
  </form>
  <p id="msg" role="status"></p>
</main>
<noscript><p>Please turn on JavaScript to create an account.</p></noscript>
<script src="/signup.js"></script>
</body>
</html>
`;

const SIGNUP_JS = `(function () {
  var API = '__API__';
  var note = document.getElementById('note');
  window.addEventListener('error', function (e) { if (note) note.textContent = 'Page error: ' + e.message; });
  var f = document.getElementById('f'), msg = document.getElementById('msg'), go = document.getElementById('go');
  function say(t, err) { msg.textContent = t; msg.className = err ? 'err' : ''; }
  note.textContent = 'Checking...';
  var ctl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
  fetch(API + '/signup/config', ctl ? { signal: ctl.signal } : undefined).then(function (r) { return r.json(); }).then(function (c) {
    clearTimeout(timer);
    if (c.mode === 'open' || c.mode === 'approval') { f.hidden = false; note.textContent = c.mode === 'approval' ? 'New accounts are reviewed before they are activated.' : 'Set up your own pharmacy system in a minute.'; }
    else { note.textContent = 'Sign-up is not open yet. Please check back soon.'; }
  }).catch(function () { clearTimeout(timer); note.textContent = 'Cannot reach the server right now. Please try again later.'; });
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return document.getElementById(id).value.trim(); };
    if (document.getElementById('password').value !== document.getElementById('password2').value) { say('The two passwords do not match.', true); return; }
    go.disabled = true; say('Creating your account...');
    fetch(API + '/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeName: v('storeName'), ownerName: v('ownerName'), email: v('email'), phone: v('phone') || undefined, password: document.getElementById('password').value })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok) { say(x.j.error || 'Something went wrong.', true); go.disabled = false; return; }
      f.hidden = true;
      say(x.j.status === 'ACTIVE' ? 'Your account is ready. Sign in at /staff with your email and password.' : 'Thank you! Your account was received and will be activated after review.');
    }).catch(function () { say('Cannot reach the server. Please try again.', true); go.disabled = false; });
  });
})();
`;

// ---------------- edits to existing files ----------------
const ASSERT_FN = [
  '// Blocks pharmacies that are suspended or still waiting for approval (cached for 30 seconds)',
  'const tenantStatusCache = new Map<number, { status: string; at: number }>();',
  'export async function assertTenantActive(tenantId: number) {',
  '  const hit = tenantStatusCache.get(tenantId);',
  '  let status: string | undefined = hit && Date.now() - hit.at < 30000 ? hit.status : undefined;',
  '  if (status === undefined) {',
  '    const t = await prismaGlobal.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });',
  "    status = t?.status ?? 'MISSING';",
  '    tenantStatusCache.set(tenantId, { status, at: Date.now() });',
  '  }',
  "  if (status === 'PENDING') throw new HttpError(403, 'Your pharmacy account is waiting for approval. We will let you know when it is active.');",
  "  if (status !== 'ACTIVE') throw new HttpError(403, 'This pharmacy account is not active. Please contact support.');",
  '}',
  '',
  'export function auth(...allowed: string[]) {',
].join('\n');

const EDITS = [
  { file: 'middleware.ts', find: 'export function auth(...allowed: string[]) {', repl: ASSERT_FN },
  { file: 'middleware.ts',
    find: "if (!user || !user.active) throw new HttpError(401, 'This account is disabled or does not exist');",
    repl: ["if (!user || !user.active) throw new HttpError(401, 'This account is disabled or does not exist');",
           '    await assertTenantActive((user as any).tenantId ?? 1);'].join('\n') },
  { file: 'routes/security.ts',
    find: "import { wrap, HttpError, auth, GROUPS, audit } from '../middleware';",
    repl: "import { wrap, HttpError, auth, GROUPS, audit, assertTenantActive } from '../middleware';" },
  { file: 'routes/security.ts',
    find: 'if (user.twoFactorEnabled) {',
    repl: ['await assertTenantActive(user.tenantId ?? 1);', '  if (user.twoFactorEnabled) {'].join('\n') },
  { file: 'app.ts',
    find: "import { r as toolsR } from './routes/tools';",
    repl: ["import { r as toolsR } from './routes/tools';", "import { r as signupR } from './routes/signup';"].join('\n') },
  { file: 'app.ts', find: '[securityR, creditR, authR,', repl: '[signupR, securityR, creditR, authR,' },
];

// ---------------- prerequisites ----------------
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const need = (f, text, hint) => { const p = path.join(SRC, f); if (!fs.existsSync(p) || !fs.readFileSync(p, 'utf8').includes(text)) fail('src/' + f + ' is missing "' + text + '". ' + hint); };
need('db.ts', 'tenantStore', 'Run tenant-code.js first.');
need('middleware.ts', 'prismaGlobal', 'Run tenant-harden.js first (it adds the publicTenant helper).');
need('routes/settings.ts', 'currentTenantId', 'Run tenant-code.js first.');

// ---------------- backend URL for the sign-up page ----------------
function detectApi() {
  let found;
  const take = (u) => { if (!found && u) found = u.replace(/\/+$/, ''); };
  for (const f of ['.env.production', '.env', '.env.local', '.env.development']) {
    const p = path.join(FE, f);
    if (!fs.existsSync(p)) continue;
    const m = fs.readFileSync(p, 'utf8').match(/^\s*VITE_[A-Z_]*\s*=\s*["']?(https?:\/\/[^\s"']+)/m);
    if (m) take(m[1]);
  }
  const walk = (d, depth) => {
    if (found || depth > 3 || !fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (found) return;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p, depth + 1); }
      else if (/\.(tsx?|jsx?)$/.test(e.name)) {
        const m = fs.readFileSync(p, 'utf8').match(/https?:\/\/[A-Za-z0-9.-]+\.vercel\.app(?:\/api\/v1)?/);
        if (m && !/frontend/i.test(m[0])) take(m[0]);
      }
    }
  };
  walk(path.join(FE, 'src'), 0);
  return found;
}
let api = process.argv[2] || detectApi();
if (!api) fail('I could not find your backend URL. Run again like this:\n  node tenant-signup.js https://YOUR-BACKEND.vercel.app');
api = api.replace(/\/+$/, '');
if (!/\/api\/v1$/.test(api)) api += '/api/v1';

// ---------------- apply atomically ----------------
const files = {};
function load(rel) {
  if (files[rel]) return files[rel];
  const p = path.join(SRC, rel);
  if (!fs.existsSync(p)) fail('File not found: src/' + rel);
  const raw = fs.readFileSync(p, 'utf8');
  files[rel] = { path: p, crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n'), changed: false };
  return files[rel];
}
let applied = 0, skipped = 0;
for (const e of EDITS) {
  const f = load(e.file);
  if (f.text.includes(e.repl)) { skipped++; continue; }
  const count = f.text.split(e.find).length - 1;
  if (count !== 1) fail('In src/' + e.file + ' I expected to find this exactly once, but found it ' + count + ' time(s):\n  ' + e.find.split('\n')[0] + '\nPlease send me this file.');
  f.text = f.text.replace(e.find, () => e.repl);
  f.changed = true; applied++;
}

const newFiles = [
  { p: path.join(SRC, 'routes', 'signup.ts'), text: SIGNUP_TS },
  { p: path.join(FE, 'public', 'signup.html'), text: SIGNUP_HTML.replace('__API__', api) },
  { p: path.join(FE, 'public', 'signup.js'), text: SIGNUP_JS.replace('__API__', api) },
];
const toCreate = newFiles.filter((n) => !fs.existsSync(n.p));

const changed = Object.values(files).filter((f) => f.changed);
if (!changed.length && !toCreate.length) { console.log('Already installed. Nothing to do.'); process.exit(0); }

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
for (const f of changed) {
  const dest = path.join(ROOT, '_update_backup', stamp, 'src', path.relative(SRC, f.path));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(f.path, dest);
  fs.writeFileSync(f.path, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
}
for (const n of toCreate) { fs.mkdirSync(path.dirname(n.p), { recursive: true }); fs.writeFileSync(n.p, n.text); }

console.log('\nDONE. ' + applied + ' edit(s) applied, ' + skipped + ' already present, ' + toCreate.length + ' new file(s).');
console.log('Edited : ' + (changed.map((f) => path.relative(SRC, f.path)).join(', ') || '-'));
console.log('Created: ' + (toCreate.map((n) => path.relative(ROOT, n.p)).join(', ') || '-'));
console.log('Sign-up page will call: ' + api);
console.log('\nDatabase change: NO.  Sign-up stays CLOSED until you set SIGNUP_MODE on the backend project.\n');
