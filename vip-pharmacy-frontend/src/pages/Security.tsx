import { useState } from 'react';
import { api, setToken } from '../api';
import { can, useAuth } from '../auth';
import { confirmBox, dt, Field, Modal, run, State, toast, useLoad } from '../ui';

export default function Security() {
  const { user } = useAuth();
  const owner = can(user, ['OWNER']);
  return (
    <>
      <div className="top"><h1>My Security</h1></div>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <ChangePassword />
        <TwoFactor />
      </div>
      <SignOutEverywhere />
      {owner && <StaffSecurity />}
      {owner && <Events />}
    </>
  );
}

function ChangePassword() {
  const [o, setO] = useState('');
  const [n, setN] = useState('');
  const save = async (e: any) => {
    e.preventDefault();
    const r = await run(() => api('/auth/change-password', { method: 'POST', body: { oldPassword: o, newPassword: n } }), 'Password changed. Other devices were signed out.');
    if (r) { if (r.token) setToken(r.token); setO(''); setN(''); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>Change password</h2>
      <Field label="Current password"><input type="password" value={o} onChange={(e) => setO(e.target.value)} required autoComplete="current-password" /></Field>
      <Field label="New password (10+ characters, letters and a number)"><input type="password" value={n} onChange={(e) => setN(e.target.value)} required minLength={10} autoComplete="new-password" /></Field>
      <button className="btn">Change password</button>
    </form>
  );
}

function TwoFactor() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState<boolean>(!!user.twoFactorEnabled);
  const [setup, setSetup] = useState<any>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [off, setOff] = useState(false);
  const [pw, setPw] = useState('');

  const start = async () => { const r = await run(() => api('/security/2fa/setup', { method: 'POST' })); if (r) setSetup(r); };
  const enable = async (e: any) => { e.preventDefault(); const r = await run(() => api('/security/2fa/enable', { method: 'POST', body: { code } }), 'Two-step verification is on'); if (r) { setEnabled(true); setSetup(null); setCode(''); setCodes(r.recoveryCodes); } };
  const disable = async (e: any) => { e.preventDefault(); if (await run(() => api('/security/2fa/disable', { method: 'POST', body: { password: pw, code } }), 'Two-step verification is off')) { setEnabled(false); setOff(false); setPw(''); setCode(''); } };

  return (
    <div className="card">
      <h2>Two-step verification {enabled ? <span className="tag">On</span> : <span className="tag amber">Off</span>}</h2>
      <p className="muted">Adds a 6-digit code from an authenticator app to every sign-in, so a stolen password alone is not enough. Strongly recommended for owners and managers.</p>
      {!enabled && !setup && <button className="btn" onClick={start}>Set up</button>}
      {setup && (
        <form onSubmit={enable}>
          <ol style={{ paddingLeft: '1.2rem' }}>
            <li>Install an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…).</li>
            <li>Add an account and choose <b>Enter a setup key</b>. Key: <code style={{ userSelect: 'all', fontSize: '1rem', background: '#eef4f1', padding: '.15rem .4rem', borderRadius: 6 }}>{setup.secret}</code> (time-based).</li>
            <li>Type the 6-digit code the app shows:</li>
          </ol>
          <Field label="6-digit code"><input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" placeholder="123456" /></Field>
          <button className="btn">Turn on</button>{' '}<button type="button" className="btn ghost" onClick={() => setSetup(null)}>Cancel</button>
        </form>
      )}
      {enabled && !off && <button className="btn sec" onClick={() => setOff(true)}>Turn off</button>}
      {enabled && off && (
        <form onSubmit={disable}>
          <Field label="Your password"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
          <Field label="Code from your app (or a recovery code)"><input value={code} onChange={(e) => setCode(e.target.value)} required /></Field>
          <button className="btn danger">Turn off</button>{' '}<button type="button" className="btn ghost" onClick={() => setOff(false)}>Cancel</button>
        </form>
      )}
      {codes && (
        <Modal title="Save your recovery codes" onClose={() => setCodes(null)}>
          <p>If you lose your phone, each of these codes can be used <b>once</b> instead of the app code. They are shown <b>only now</b> — print or save them somewhere safe.</p>
          <pre style={{ fontSize: '1.05rem' }}>{codes.join('\n')}</pre>
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(codes.join('\n')).then(() => toast('Copied')); }}>Copy</button>{' '}
          <button className="btn sec" onClick={() => setCodes(null)}>I have saved them</button>
        </Modal>
      )}
    </div>
  );
}

function SignOutEverywhere() {
  const go = async () => {
    if (!confirmBox('Sign out of every device? This device stays signed in.')) return;
    const r = await run(() => api('/security/logout-all', { method: 'POST' }), 'Signed out of all other devices');
    if (r?.token) setToken(r.token);
  };
  return (
    <div className="card mt">
      <h2>Sessions</h2>
      <p className="muted">If you used a shared computer or think someone else knows your password, sign out everywhere (then change your password).</p>
      <button className="btn sec" onClick={go}>Sign out of all other devices</button>
    </div>
  );
}

function StaffSecurity() {
  const { data, loading, error, reload } = useLoad(() => api('/security/users'));
  const act = async (id: number, what: string, msg: string) => { if (confirmBox(msg) && (await run(() => api(`/security/users/${id}/${what}`, { method: 'POST' }), 'Done'))) reload(); };
  return (
    <>
      <h2 className="mt">Staff security (owner)</h2>
      <State loading={loading} error={error} />
      {data && <div className="scroll"><table className="tbl">
        <thead><tr><th>Name</th><th>Role</th><th>2FA</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>{data.map((u: any) => (
          <tr key={u.id}><td>{u.name}<br /><span className="muted">{u.email}</span></td><td>{u.role}</td>
            <td>{u.twoFactorEnabled ? <span className="tag">On</span> : <span className="tag amber">Off</span>}</td>
            <td>{!u.active ? <span className="tag red">Disabled</span> : u.lockedUntil ? <span className="tag red">Locked until {dt(u.lockedUntil)}</span> : <span className="tag">OK</span>}</td>
            <td>{dt(u.lastLoginAt)}</td>
            <td className="right">
              {u.lockedUntil && <button className="btn sm" onClick={() => act(u.id, 'unlock', `Unlock ${u.name}?`)}>Unlock</button>}{' '}
              {u.twoFactorEnabled && <button className="btn sm sec" onClick={() => act(u.id, 'reset-2fa', `Remove two-step verification for ${u.name}? They can set it up again.`)}>Reset 2FA</button>}{' '}
              <button className="btn sm ghost" onClick={() => act(u.id, 'force-logout', `Sign ${u.name} out of all devices?`)}>Force logout</button>
            </td></tr>
        ))}</tbody>
      </table></div>}
    </>
  );
}

function Events() {
  const { data, loading, error } = useLoad(() => api('/security/events'));
  return (
    <>
      <h2 className="mt">Security events</h2>
      <State loading={loading} error={error} />
      {data && <div className="scroll"><table className="tbl">
        <thead><tr><th>Time</th><th>Event</th><th>User #</th><th>Details</th></tr></thead>
        <tbody>
          {data.length === 0 && <tr><td colSpan={4} className="muted">No events yet.</td></tr>}
          {data.map((e: any) => <tr key={e.id}><td>{dt(e.createdAt)}</td><td>{e.action}</td><td>{e.userId ?? '-'}</td><td className="muted">{e.meta ? JSON.stringify(e.meta) : ''}</td></tr>)}
        </tbody>
      </table></div>}
    </>
  );
}
