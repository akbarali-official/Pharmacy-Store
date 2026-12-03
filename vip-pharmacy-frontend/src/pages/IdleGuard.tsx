import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';

const IDLE_MS = 30 * 60 * 1000; // sign out after 30 minutes without activity
const WARN_MS = 60 * 1000;      // warn during the last minute

export default function IdleGuard() {
  const { logout } = useAuth();
  const last = useRef(Date.now());
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const touch = () => { last.current = Date.now(); };
    const evs = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const idle = Date.now() - last.current;
      if (idle >= IDLE_MS) { clearInterval(timer); logout(); }
      else setLeft(idle >= IDLE_MS - WARN_MS ? Math.ceil((IDLE_MS - idle) / 1000) : null);
    }, 1000);
    return () => { evs.forEach((e) => window.removeEventListener(e, touch)); clearInterval(timer); };
  }, [logout]);

  if (left == null) return null;
  return (
    <div role="alertdialog" aria-live="assertive" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 120, background: '#064535', color: '#fff', padding: '.9rem 1.2rem', borderRadius: 14, boxShadow: '0 12px 32px rgba(0,0,0,.4)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <span>For your security you will be signed out in <b>{left}s</b>.</span>
      <button className="btn sm" style={{ background: '#e6b852', color: '#2b1f00' }} onClick={() => { last.current = Date.now(); setLeft(null); }}>Stay signed in</button>
    </div>
  );
}
