import { useEffect, useState } from 'react';
import { api } from '../api';
import { Field, run, toast } from '../ui';

type Mode = 'login' | 'twofa' | 'forgot' | 'reset' | 'setup';

export default function Login({ onLogin }: { onLogin: (token: string, user: any) => void }) {
  const resetToken = new URLSearchParams(location.search).get('reset') || '';
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [resetEnabled, setResetEnabled] = useState(false);
  const [brand, setBrand] = useState('Pharmacy POS');
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [f, setF] = useState<any>({ name: '', email: '', password: '', storeName: 'Mashallah Medical Store', code: '', newPassword: '' });
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    api('/auth/status').then((s) => { setNeedsSetup(s.needsSetup); if (s.needsSetup) setMode('setup'); }).catch(() => setNeedsSetup(false));
    api('/store/info').then((i) => i.storeName && setBrand(i.storeName)).catch(() => {});
    api('/security/config').then((c) => setResetEnabled(!!c.resetEnabled)).catch(() => {});
  }, []);

  const go = async (fn: () => Promise<any>, after: (r: any) => void) => { setBusy(true); const r = await run(fn); setBusy(false); if (r) after(r); };

  const submit = (e: any) => {
    e.preventDefault();
    if (mode === 'setup') return go(() => api('/auth/setup', { method: 'POST', body: { name: f.name, email: f.email, password: f.password, storeName: f.storeName } }), (r) => onLogin(r.token, r.user));
    if (mode === 'login') return go(() => api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } }), (r) => { if (r.needs2fa) { setChallenge(r.challenge); setMode('twofa'); } else onLogin(r.token, r.user); });
    if (mode === 'twofa') return go(() => api('/auth/login/2fa', { method: 'POST', body: { challenge, code: f.code } }), (r) => onLogin(r.token, r.user));
    if (mode === 'forgot') return go(() => api('/auth/forgot', { method: 'POST', body: { email: f.email } }), () => setSent(true));
    if (mode === 'reset') return go(() => api('/auth/reset', { method: 'POST', body: { token: resetToken, password: f.newPassword } }), () => { toast('Password changed. Please sign in.'); history.replaceState(null, '', '/staff'); setF({ ...f, password: '', newPassword: '' }); setMode('login'); });
  };

  if (needsSetup === null) return <div className="login"><div className="login-brand"><div className="skeleton" style={{ height: 60, width: 260 }} /></div><div className="login-form" /></div>;

  const title = { setup: 'Set up your store', login: 'Welcome back', twofa: 'Two-step verification', forgot: 'Reset your password', reset: 'Choose a new password' }[mode];
  const sub = { setup: 'Create the owner account. Use a strong password (minimum 10 characters, letters and numbers) and do not share it.', login: 'Sign in to continue.', twofa: 'Open your authenticator app and enter the 6-digit code. You can also use one of your recovery codes.', forgot: 'Enter your staff email and we will send you a link to reset your password.', reset: 'Use at least 10 characters with letters and at least one number.' }[mode];
  return (
    <div className="login">
      <div className="login-brand">
        <div className="login-logo">✚</div>
        <h1>{brand}</h1>
        <p>Point of sale, inventory and online orders — everything your pharmacy needs, in one place.</p>
        <ul className="login-pts"><li>Fast billing with barcode support</li><li>Batch and expiry tracking (FEFO)</li><li>Secure sign-in with optional two-step verification</li></ul>
      </div>
      <div className="login-form">
        <form onSubmit={submit}>
          <h2 style={{ fontSize: '1.5rem' }}>{title}</h2>
          <p className="muted">{sub}</p>
          {mode === 'setup' && <Field label="Store name"><input value={f.storeName} onChange={set('storeName')} required /></Field>}
          {mode === 'setup' && <Field label="Your name"><input value={f.name} onChange={set('name')} required /></Field>}
          {(mode === 'setup' || mode === 'login' || mode === 'forgot') && <Field label="Email"><input type="email" value={f.email} onChange={set('email')} required autoComplete="username" /></Field>}
          {(mode === 'setup' || mode === 'login') && <Field label="Password"><input type="password" value={f.password} onChange={set('password')} required minLength={mode === 'setup' ? 8 : 1} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} /></Field>}
          {mode === 'twofa' && <Field label="Authentication code"><input value={f.code} onChange={set('code')} required autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="123456" /></Field>}
          {mode === 'reset' && <Field label="New password"><input type="password" value={f.newPassword} onChange={set('newPassword')} required minLength={10} autoComplete="new-password" /></Field>}
          {mode === 'forgot' && sent && <p className="card" style={{ background: '#eef8f2' }}>If that email belongs to a staff account, a reset link has been sent. It works once and expires in 30 minutes.</p>}
          <button className="btn" disabled={busy || (mode === 'forgot' && sent)} style={{ width: '100%', padding: '.7rem' }}>
            {busy ? 'Please wait…' : { setup: 'Create owner account', login: 'Sign in', twofa: 'Verify and sign in', forgot: 'Send reset link', reset: 'Change password' }[mode]}
          </button>
          <div className="row mt" style={{ justifyContent: 'space-between' }}>
            {mode === 'login' && resetEnabled && <a href="#" onClick={(e) => { e.preventDefault(); setSent(false); setMode('forgot'); }}>Forgot password?</a>}
            {(mode === 'forgot' || mode === 'twofa' || mode === 'reset') && <a href="#" onClick={(e) => { e.preventDefault(); history.replaceState(null, '', '/staff'); setMode('login'); }}>← Back to sign in</a>}
          </div>
        </form>
      </div>
    </div>
  );
}
