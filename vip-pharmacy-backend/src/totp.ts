import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { config } from './config';

// ---- RFC 4648 base32 + RFC 6238 TOTP (SHA-1, 6 digits, 30 s) — compatible with Google/Microsoft Authenticator, Authy, 1Password ----
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const toBase32 = (buf: Buffer) => {
  let bits = '', out = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
};
export const fromBase32 = (s: string) => {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase().replace(/\s+/g, '')) { const v = ALPHABET.indexOf(c); if (v < 0) throw new Error('bad base32'); bits += v.toString(2).padStart(5, '0'); }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
};
export const newSecret = () => toBase32(randomBytes(20));

export function hotp(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const code = (((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000;
  return String(code).padStart(6, '0');
}
export function verifyTotp(base32: string, token: string, now = Date.now()): boolean {
  const t = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(t)) return false;
  const secret = fromBase32(base32);
  const step = Math.floor(now / 30000);
  let ok = false;
  for (const d of [-1, 0, 1]) { // allow one step of clock drift
    const exp = Buffer.from(hotp(secret, step + d)), got = Buffer.from(t);
    if (exp.length === got.length && timingSafeEqual(exp, got)) ok = true;
  }
  return ok;
}
export const otpauthUrl = (account: string, issuer: string, secret: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// ---- encrypt the 2FA secret at rest (AES-256-GCM, key derived from JWT_SECRET) ----
const key = () => createHash('sha256').update('vip-2fa:' + config.jwtSecret).digest();
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv.toString('hex'), c.getAuthTag().toString('hex'), enc.toString('hex')].join(':');
}
export function decryptSecret(stored: string): string {
  const [iv, tag, enc] = stored.split(':');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'hex'));
  d.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([d.update(Buffer.from(enc, 'hex')), d.final()]).toString('utf8');
}
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newRecoveryCode = () => { const h = randomBytes(5).toString('hex'); return h.slice(0, 5) + '-' + h.slice(5); };
