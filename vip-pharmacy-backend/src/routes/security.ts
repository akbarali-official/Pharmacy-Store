import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { prisma, runWithTenant } from '../db';
import { config } from '../config';
import { wrap, HttpError, auth, GROUPS, audit, assertTenantActive } from '../middleware';
import { decryptSecret, encryptSecret, newRecoveryCode, newSecret, otpauthUrl, sha256, verifyTotp } from '../totp';
import { getSettings } from './settings';

// Mounted BEFORE the original auth router, so these versions of /auth/login, /auth/me and /auth/change-password take precedence.
export const r = Router();
const sc = prisma as any;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, please try again in 15 minutes' } });
const mailLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, please try again later' } });

const sign = (u: any) => jwt.sign({ uid: u.id, tv: u.tokenVersion ?? 0 }, config.jwtSecret, { expiresIn: '12h' });
const safe = (u: any) => ({ id: u.id, name: u.name, email: u.email, role: u.role, branchId: u.branchId, active: u.active, lastLoginAt: u.lastLoginAt, twoFactorEnabled: !!u.twoFactorEnabled });

const strong = z.string().min(10, 'Use at least 10 characters').max(100)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letters and at least one number')
  .refine((p) => !/^(password|12345|qwerty|abcdef|letmein)/i.test(p), 'That password is too common');

async function failLogin(user: any) {
  const fails = (user.failedLogins || 0) + 1;
  const lock = fails >= MAX_FAILS;
  await sc.user.update({ where: { id: user.id }, data: { failedLogins: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + LOCK_MS) : null } });
  await prisma.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, action: lock ? 'LOCKOUT' : 'LOGIN_FAIL', entity: 'User', entityId: String(user.id) } }).catch(() => {});
}
const lockedMinutes = (u: any) => (u.lockedUntil && u.lockedUntil > new Date() ? Math.ceil((+u.lockedUntil - Date.now()) / 60000) : 0);

// Check a 6-digit app code or a one-time recovery code. Returns 'totp' | 'recovery' | null (recovery codes are consumed).
async function checkSecondFactor(user: any, code: string): Promise<'totp' | 'recovery' | null> {
  const c = String(code || '').trim();
  if (/^\d{6}$/.test(c.replace(/\s+/g, ''))) {
    try { if (user.twoFactorSecret && verifyTotp(decryptSecret(user.twoFactorSecret), c)) return 'totp'; } catch { /* corrupted secret */ }
    return null;
  }
  const hashes: string[] = Array.isArray(user.recoveryCodes) ? user.recoveryCodes : [];
  const h = sha256(c.toLowerCase());
  if (hashes.includes(h)) {
    await sc.user.update({ where: { id: user.id }, data: { recoveryCodes: hashes.filter((x) => x !== h) } });
    return 'recovery';
  }
  return null;
}

// ================= Login (with lockout and optional 2FA) =================
r.post('/auth/login', limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await sc.user.findUnique({ where: { email: b.email.toLowerCase() } });
  if (!user || !user.active) {
    await bcrypt.compare(b.password, '$2a$12$C6UzMDM.H6dfI/f/IKcEeO5N0Ks4eH9sQ9p0b1W5Qz7XoZyJ0v1lK'); // keep timing similar
    await prisma.auditLog.create({ data: { tenantId: 0, action: 'LOGIN_FAIL', entity: 'User', meta: { email: b.email.toLowerCase() } } }).catch(() => {});
    throw new HttpError(401, 'Incorrect email or password');
  }
  const mins = lockedMinutes(user);
  if (mins) throw new HttpError(423, `This account is temporarily locked after too many failed attempts. Try again in ${mins} minute(s) or ask the owner to unlock it.`);
  if (!(await bcrypt.compare(b.password, user.passwordHash))) { await failLogin(user); throw new HttpError(401, 'Incorrect email or password'); }
  await assertTenantActive(user.tenantId ?? 1);
  if (user.twoFactorEnabled) {
    const challenge = jwt.sign({ uid: user.id, purpose: '2fa' }, config.jwtSecret, { expiresIn: '5m' });
    return res.json({ needs2fa: true, challenge });
  }
  await sc.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  res.json({ token: sign(user), user: safe(user) });
}));

r.post('/auth/login/2fa', limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ challenge: z.string(), code: z.string().min(6).max(20) }).parse(req.body);
  let p: any;
  try { p = jwt.verify(b.challenge, config.jwtSecret); } catch { throw new HttpError(401, 'The sign-in step expired. Please sign in again.'); }
  if (p.purpose !== '2fa') throw new HttpError(401, 'Invalid sign-in step');
  const user = await sc.user.findUnique({ where: { id: p.uid } });
  if (!user || !user.active || !user.twoFactorEnabled) throw new HttpError(401, 'Please sign in again');
  const mins = lockedMinutes(user);
  if (mins) throw new HttpError(423, `This account is temporarily locked. Try again in ${mins} minute(s).`);
  const how = await checkSecondFactor(user, b.code);
  if (!how) { await failLogin(user); throw new HttpError(401, 'That code is not correct'); }
  await sc.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  if (how === 'recovery') await prisma.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, action: '2FA_RECOVERY_USED', entity: 'User', entityId: String(user.id) } }).catch(() => {});
  res.json({ token: sign(user), user: safe(user) });
}));

r.get('/auth/me', auth(), wrap(async (req: any, res: any) => res.json(safe(req.user))));

r.post('/auth/change-password', auth(), limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ oldPassword: z.string(), newPassword: strong }).parse(req.body);
  if (!(await bcrypt.compare(b.oldPassword, req.user.passwordHash))) throw new HttpError(400, 'Your current password is not correct');
  const u = await sc.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(b.newPassword, 12), tokenVersion: { increment: 1 }, passwordChangedAt: new Date() } });
  await audit(req, 'PASSWORD_CHANGE', 'User', req.user.id);
  res.json({ ok: true, token: sign(u) }); // other devices are signed out; this device continues with the new token
}));

// ================= Forgot / reset password (email) =================
const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
async function sendMail(to: string, subject: string, html: string) {
  if (!mailReady()) return false;
  try {
    const resp = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html }) });
    return resp.ok;
  } catch { return false; }
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const appUrl = () => (process.env.APP_URL || config.corsOrigins[0] || '').replace(/\/$/, '');

r.get('/security/config', wrap(async (_req: any, res: any) => res.json({ resetEnabled: mailReady() && !!appUrl() })));

r.post('/auth/forgot', mailLimiter, wrap(async (req: any, res: any) => {
  const b = z.object({ email: z.string().email() }).parse(req.body);
  const generic = { ok: true, message: 'If that email belongs to a staff account, a reset link has been sent.' };
  if (!mailReady() || !appUrl()) throw new HttpError(503, 'Password reset by email is not set up on this system. Please ask the store owner to reset your password.');
  const user = await sc.user.findUnique({ where: { email: b.email.toLowerCase() } });
  if (!user || !user.active) return res.json(generic);
  const token = randomBytes(32).toString('hex');
  await sc.passwordReset.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }); // invalidate older links
  await sc.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
  const store = esc((await runWithTenant(user.tenantId ?? 1, () => getSettings())).storeName || 'Pharmacy');
  const link = `${appUrl()}/staff?reset=${token}`;
  await sendMail(user.email, `${store}: reset your password`, `<p>Hello ${esc(user.name)},</p><p>We received a request to reset your password. This link works once and expires in 30 minutes:</p><p><a href="${link}">Reset my password</a></p><p>If you did not ask for this, you can ignore this email — your password will not change.</p>`);
  await prisma.auditLog.create({ data: { tenantId: user.tenantId, userId: user.id, action: 'PASSWORD_RESET_REQUEST', entity: 'User', entityId: String(user.id) } }).catch(() => {});
  res.json(generic);
}));

r.post('/auth/reset', limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ token: z.string().min(20).max(200), password: strong }).parse(req.body);
  const row = await sc.passwordReset.findUnique({ where: { tokenHash: sha256(b.token) } });
  if (!row || row.usedAt || row.expiresAt < new Date()) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');
  const claim = await sc.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claim.count === 0) throw new HttpError(400, 'This reset link has already been used.');
  const ru = await sc.user.update({ where: { id: row.userId }, data: { passwordHash: await bcrypt.hash(b.password, 12), tokenVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null, passwordChangedAt: new Date() } });
  await prisma.auditLog.create({ data: { tenantId: ru.tenantId, userId: row.userId, action: 'PASSWORD_RESET', entity: 'User', entityId: String(row.userId) } }).catch(() => {});
  res.json({ ok: true });
}));

// ================= Two-factor authentication (self service) =================
r.post('/security/2fa/setup', auth(), wrap(async (req: any, res: any) => {
  if (req.user.twoFactorEnabled) throw new HttpError(409, 'Two-factor authentication is already on. Turn it off first to set it up again.');
  const secret = newSecret();
  await sc.user.update({ where: { id: req.user.id }, data: { twoFactorSecret: encryptSecret(secret) } });
  const issuer = (await getSettings()).storeName || 'Pharmacy POS';
  res.json({ secret, otpauth: otpauthUrl(req.user.email, issuer, secret) });
}));

r.post('/security/2fa/enable', auth(), limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ code: z.string().min(6).max(8) }).parse(req.body);
  if (req.user.twoFactorEnabled) throw new HttpError(409, 'Two-factor authentication is already on');
  if (!req.user.twoFactorSecret) throw new HttpError(400, 'Start the setup first');
  let ok = false;
  try { ok = verifyTotp(decryptSecret(req.user.twoFactorSecret), b.code); } catch { /* ignore */ }
  if (!ok) throw new HttpError(400, 'That code is not correct. Check the time on your phone and try again.');
  const codes = Array.from({ length: 8 }, newRecoveryCode);
  await sc.user.update({ where: { id: req.user.id }, data: { twoFactorEnabled: true, recoveryCodes: codes.map((c) => sha256(c.toLowerCase())) } });
  await audit(req, '2FA_ENABLE', 'User', req.user.id);
  res.json({ ok: true, recoveryCodes: codes }); // shown once
}));

r.post('/security/2fa/disable', auth(), limiter, wrap(async (req: any, res: any) => {
  const b = z.object({ password: z.string(), code: z.string().min(6).max(20) }).parse(req.body);
  if (!req.user.twoFactorEnabled) throw new HttpError(409, 'Two-factor authentication is not on');
  if (!(await bcrypt.compare(b.password, req.user.passwordHash))) throw new HttpError(400, 'Your password is not correct');
  if (!(await checkSecondFactor(req.user, b.code))) throw new HttpError(400, 'That code is not correct');
  await sc.user.update({ where: { id: req.user.id }, data: { twoFactorEnabled: false, twoFactorSecret: null, recoveryCodes: null } });
  await audit(req, '2FA_DISABLE', 'User', req.user.id);
  res.json({ ok: true });
}));

r.post('/security/logout-all', auth(), wrap(async (req: any, res: any) => {
  const u = await sc.user.update({ where: { id: req.user.id }, data: { tokenVersion: { increment: 1 } } });
  await audit(req, 'LOGOUT_ALL', 'User', req.user.id);
  res.json({ ok: true, token: sign(u) });
}));

// ================= Owner tools =================
r.get('/security/users', auth(...GROUPS.owner), wrap(async (_req: any, res: any) => {
  const users = await sc.user.findMany({ orderBy: { id: 'asc' } });
  res.json(users.map((u: any) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, twoFactorEnabled: !!u.twoFactorEnabled, failedLogins: u.failedLogins, lockedUntil: u.lockedUntil && u.lockedUntil > new Date() ? u.lockedUntil : null, lastLoginAt: u.lastLoginAt })));
}));
const ownerAction = (path: string, action: string, data: (u: any) => any) =>
  r.post(path, auth(...GROUPS.owner), wrap(async (req: any, res: any) => {
    const id = Number(req.params.id);
    const u = await sc.user.findUnique({ where: { id } });
    if (!u) throw new HttpError(404, 'Staff member not found');
    await sc.user.update({ where: { id }, data: data(u) });
    await audit(req, action, 'User', id);
    res.json({ ok: true });
  }));
ownerAction('/security/users/:id/unlock', 'UNLOCK', () => ({ failedLogins: 0, lockedUntil: null }));
ownerAction('/security/users/:id/reset-2fa', '2FA_RESET', () => ({ twoFactorEnabled: false, twoFactorSecret: null, recoveryCodes: null }));
ownerAction('/security/users/:id/force-logout', 'FORCE_LOGOUT', () => ({ tokenVersion: { increment: 1 } }));

r.get('/security/events', auth(...GROUPS.owner), wrap(async (_req: any, res: any) => {
  const actions = ['LOGIN_FAIL', 'LOCKOUT', 'UNLOCK', 'PASSWORD_CHANGE', 'PASSWORD_RESET_REQUEST', 'PASSWORD_RESET', '2FA_ENABLE', '2FA_DISABLE', '2FA_RESET', '2FA_RECOVERY_USED', 'LOGOUT_ALL', 'FORCE_LOGOUT'];
  res.json(await prisma.auditLog.findMany({ where: { action: { in: actions } }, orderBy: { id: 'desc' }, take: 100 }));
}));
