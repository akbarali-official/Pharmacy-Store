# Security guide

## What the system does
- Passwords are stored as bcrypt hashes. Login tokens expire after 12 hours.
- **Account lockout:** 5 wrong passwords (or 2FA codes) lock the account for 15 minutes. The owner can unlock it earlier. IP-based rate limits add a second layer.
- **Two-factor authentication (2FA):** any user can turn it on in *My Security* with an authenticator app (Google/Microsoft Authenticator, Authy, 1Password…). Eight one-time recovery codes are shown once. The 2FA secret is encrypted in the database.
- **Sign out everywhere:** changing or resetting a password signs out all other devices; users can also press *Sign out everywhere*. The owner can force-logout any staff member.
- **Idle logout:** staff are signed out after 30 minutes without activity (a warning appears first).
- **Audit trail:** failed logins, lockouts, password and 2FA changes appear under *My Security → Security events* (owner).
- **Browser protections:** the web app is served with security headers (frame blocking, content-type sniffing off, strict referrer policy, content security policy).

## Password reset by email (optional)
Create a free account at resend.com, verify your sending domain and create an API key, then set these environment variables on the **backend** (Vercel → Settings → Environment Variables) and redeploy:

| Variable | Example |
|---|---|
| `RESEND_API_KEY` | `re_xxxxxxxx` |
| `MAIL_FROM` | `Mashallah Medical Store <noreply@yourdomain.com>` |
| `APP_URL` | `https://your-frontend.vercel.app` (no trailing slash) |

Until these are set the "Forgot password?" link is hidden; the owner can still reset passwords in *Staff & Settings*.

## Recommendations
1. Turn on 2FA for every **owner** and **manager** account.
2. Use a unique password of 10+ characters for every person; never share accounts.
3. Keep `JWT_SECRET` private. **Changing it signs everyone out and disables existing 2FA enrolments** (they must be set up again).
4. Review *Security events* weekly, and take daily backups (see `BACKUP_RESTORE.md`).
5. Remove or disable accounts of staff who leave.
