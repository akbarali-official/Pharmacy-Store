import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../ui';

const SELL = ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER'];
const POLL_MS = 30000;

function beep() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(ctx.destination);
    o.start(); setTimeout(() => { o.frequency.value = 1180; }, 180); setTimeout(() => { o.stop(); ctx.close(); }, 420);
  } catch { /* sound is optional (browsers block it until the first click) */ }
}

// Watches for new online orders and tells the staff straight away (sound, title and a floating button).
export default function OrderAlerts() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [count, setCount] = useState(0);
  const known = useRef<Set<number> | null>(null);
  const baseTitle = useRef(document.title);

  useEffect(() => {
    if (!SELL.includes(user.role)) return;
    let stop = false;
    const tick = async () => {
      try {
        const rows: any[] = await api('/orders?status=NEW');
        if (stop) return;
        setCount(rows.length);
        if (known.current === null) known.current = new Set(rows.map((o) => o.id));
        else {
          const fresh = rows.filter((o) => !known.current!.has(o.id));
          if (fresh.length) { beep(); toast(`New online order: ${fresh.map((o) => o.orderNo).join(', ')}`); fresh.forEach((o) => known.current!.add(o.id)); }
        }
      } catch { /* offline or logged out: try again next time */ }
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => { stop = true; clearInterval(t); };
  }, [user.role]);

  useEffect(() => {
    if (count > 0) document.title = `(${count}) New online orders`;
    else if (document.title.startsWith('(')) document.title = baseTitle.current;
  }, [count]);

  if (!SELL.includes(user.role) || count === 0) return null;
  return (
    <button className="no-print" onClick={() => nav('/staff/orders')} aria-label={`${count} new online orders`}
      style={{ position: 'fixed', left: 16, bottom: 16, zIndex: 90, border: 0, cursor: 'pointer', background: '#c9962b', color: '#2b1f00', fontWeight: 700, padding: '.7rem 1rem', borderRadius: 14, boxShadow: '0 10px 28px rgba(0,0,0,.3)' }}>
      🛒 {count} new online order{count > 1 ? 's' : ''} — open
    </button>
  );
}
