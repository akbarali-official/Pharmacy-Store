import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { confirmBox, dt, fmt, run, State, useLoad } from '../ui';

const NEXT: Record<string, [string, string][]> = {
  NEW: [['CONFIRMED', 'Confirm (deducts stock)'], ['REJECTED', 'Reject']],
  CONFIRMED: [['DISPATCHED', 'Dispatch'], ['CANCELLED', 'Cancel']],
  DISPATCHED: [['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancel']],
};

// Local numbers (starting with 0) are converted using the store's phone country code (default 92)
const waNum = (p: string, cc: string) => { let d = (p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = cc + d.slice(1); return d; };

export default function Orders() {
  const { settings } = useAuth();
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useLoad(() => api('/orders' + (status ? '?status=' + status : '')), [status]);
  const store = settings.storeName || 'our store';
  const cc = settings.countryCode || '92';

  const message = (o: any) => {
    const total = fmt(o.total), hi = `Hello ${o.customerName},`;
    switch (o.status) {
      case 'NEW': return `${hi} we received your order ${o.orderNo} (total ${total}, cash on delivery). We will confirm it shortly. — ${store}`;
      case 'CONFIRMED': return `${hi} your order ${o.orderNo} is confirmed and is being prepared. Total ${total} (cash on delivery). — ${store}`;
      case 'DISPATCHED': return `${hi} your order ${o.orderNo} is on its way. Please keep ${total} ready for the delivery. — ${store}`;
      case 'DELIVERED': return `${hi} thank you for shopping with ${store}! Your order ${o.orderNo} has been delivered. We hope you feel better soon.`;
      default: return `${hi} sorry, we could not complete your order ${o.orderNo}.${settings.phone ? ` Please call us on ${settings.phone}.` : ''} — ${store}`;
    }
  };

  const move = async (o: any, s: string) => {
    if (['REJECTED', 'CANCELLED'].includes(s) && !confirmBox(`Mark order ${o.orderNo} as ${s}?`)) return;
    if (await run(() => api(`/orders/${o.id}/status`, { method: 'PATCH', body: { status: s } }), 'Status updated')) reload();
  };

  return (
    <>
      <div className="top"><h1>Online Orders</h1>
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 180 }} aria-label="Status filter"><option value="">All</option>{['NEW', 'CONFIRMED', 'DISPATCHED', 'DELIVERED', 'CANCELLED', 'REJECTED'].map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <p className="muted">Payment is currently Cash on Delivery only. Confirming an order deducts stock using FEFO, so POS and online sales cannot oversell. Cancelling restores the stock. Use <b>WhatsApp customer</b> to send the customer a ready-made update.</p>
      <State loading={loading} error={error} />
      {data && data.length === 0 && <p className="muted">No orders.</p>}
      {data && data.map((o: any) => (
        <div key={o.id} className="card" style={{ marginBottom: 10 }}>
          <div className="row"><b className="grow">{o.orderNo}</b><span className={o.status === 'NEW' ? 'tag amber' : ['CANCELLED', 'REJECTED'].includes(o.status) ? 'tag red' : 'tag'}>{o.status}</span></div>
          <div className="muted">{dt(o.createdAt)} · {o.customerName} · {o.phone}</div>
          <div>{o.address}</div>
          {o.note && <div className="muted">Note: {o.note}</div>}
          <ul>{o.items.map((i: any) => <li key={i.id}>{i.nameSnap} × {i.qty} — {fmt(Number(i.unitPrice) * i.qty)}</li>)}</ul>
          <div className="row"><span className="grow muted">Delivery {fmt(o.deliveryFee)}</span><b>Total {fmt(o.total)} (COD)</b></div>
          <div className="row mt">
            {(NEXT[o.status] || []).map(([s, l]) => <button key={s} className={'btn sm' + (['REJECTED', 'CANCELLED'].includes(s) ? ' danger' : '')} onClick={() => move(o, s)}>{l}</button>)}
            <span className="grow" />
            <a className="btn sm sec" target="_blank" rel="noreferrer" href={`https://wa.me/${waNum(o.phone, cc)}?text=${encodeURIComponent(message(o))}`}>💬 WhatsApp customer</a>
            <a className="btn sm sec" href={`tel:${o.phone}`}>📞 Call</a>
          </div>
        </div>
      ))}
    </>
  );
}
