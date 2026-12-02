import { useState } from 'react';
import { api, qs } from '../api';
import { can, useAuth } from '../auth';
import { confirmBox, dOnly, dt, Field, fmt, Modal, run, State, Tabs, today, useLoad } from '../ui';

export default function Branches() {
  const { user } = useAuth();
  const owner = can(user, ['OWNER']);
  const [tab, setTab] = useState(owner ? 'overview' : 'transfers');
  return (
    <>
      <div className="top"><h1>Branches</h1></div>
      <Tabs value={tab} onChange={setTab} tabs={owner ? [['overview', 'Overview'], ['branches', 'Branches & staff'], ['transfers', 'Transfers']] : [['transfers', 'Transfers']]} />
      {tab === 'overview' && owner && <Overview />}
      {tab === 'branches' && owner && <Manage />}
      {tab === 'transfers' && <Transfers />}
    </>
  );
}

function Overview() {
  const [from, setFrom] = useState(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today());
  const { data, loading, error } = useLoad(() => api('/branches/summary?' + qs({ from, to })), [from, to]);
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 10 }}>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 160 }} aria-label="From" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 160 }} aria-label="To" />
        <span className="grow" /><button className="btn sm" onClick={() => window.print()}>Print</button>
      </div>
      <State loading={loading} error={error} />
      {data && (
        <>
          <div className="stats">
            <div className="card stat"><b>{fmt(data.totals.netSales)}</b><span>Net sales — all branches</span></div>
            <div className="card stat"><b>{data.totals.invoices}</b><span>Invoices</span></div>
            <div className="card stat"><b>{fmt(data.totals.stockValue)}</b><span>Stock value at cost</span></div>
          </div>
          <div className="scroll"><table className="tbl">
            <thead><tr><th>Branch</th><th className="right">Invoices</th><th className="right">Gross sales</th><th className="right">Refunds</th><th className="right">Net sales</th><th className="right">Stock value (cost)</th></tr></thead>
            <tbody>{data.rows.map((x: any) => <tr key={x.id}><td>{x.name}</td><td className="right">{x.invoices}</td><td className="right">{fmt(x.grossSales)}</td><td className="right">{fmt(x.refunds)}</td><td className="right"><b>{fmt(x.netSales)}</b></td><td className="right">{fmt(x.stockValue)}</td></tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="right">{data.totals.invoices}</td><td className="right">{fmt(data.totals.grossSales)}</td><td></td><td className="right"><b>{fmt(data.totals.netSales)}</b></td><td className="right">{fmt(data.totals.stockValue)}</td></tr></tfoot>
          </table></div>
        </>
      )}
    </>
  );
}

function Manage() {
  const br = useLoad(() => api('/branches'));
  const us = useLoad(() => api('/branches/users'));
  const [f, setF] = useState<any>(null);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async (e: any) => {
    e.preventDefault();
    const { id, ...body } = f;
    if (await run(() => api(id ? '/branches/' + id : '/branches', { method: id ? 'PATCH' : 'POST', body: { name: body.name, address: body.address || '', phone: body.phone || '' } }), 'Branch saved')) { setF(null); br.reload(); }
  };
  const toggle = async (b: any) => { if (confirmBox(`${b.active ? 'Deactivate' : 'Reactivate'} ${b.name}?`) && (await run(() => api('/branches/' + b.id, { method: 'PATCH', body: { active: !b.active } }), 'Branch updated'))) br.reload(); };
  const move = async (u: any, branchId: string) => { if (await run(() => api('/branches/users/' + u.id, { method: 'PATCH', body: { branchId: Number(branchId) } }), 'Staff member moved')) us.reload(); };
  const active = (br.data || []).filter((b: any) => b.active);
  return (
    <>
      <button className="btn" onClick={() => setF({ name: '', address: '', phone: '' })}>+ New branch</button>
      <State loading={br.loading} error={br.error} />
      {br.data && <div className="scroll mt"><table className="tbl">
        <thead><tr><th>Branch</th><th>Address</th><th>Phone</th><th>Status</th><th></th></tr></thead>
        <tbody>{br.data.map((b: any) => (
          <tr key={b.id}><td>{b.name}</td><td>{b.address}</td><td>{b.phone}</td><td><span className={b.active ? 'tag' : 'tag red'}>{b.active ? 'Active' : 'Inactive'}</span></td>
            <td className="right"><button className="btn sm sec" onClick={() => setF({ ...b })}>Edit</button>{' '}<button className="btn sm ghost" onClick={() => toggle(b)}>{b.active ? 'Deactivate' : 'Reactivate'}</button></td></tr>
        ))}</tbody>
      </table></div>}
      <h2 className="mt">Staff by branch</h2>
      <State loading={us.loading} error={us.error} />
      {us.data && <div className="scroll"><table className="tbl">
        <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Branch</th></tr></thead>
        <tbody>{us.data.map((u: any) => (
          <tr key={u.id}><td>{u.name} {!u.active && <span className="tag red">disabled</span>}</td><td>{u.role}</td><td>{u.email}</td>
            <td><select value={u.branchId} onChange={(e) => move(u, e.target.value)} style={{ width: 200 }} aria-label={'Branch for ' + u.name}>{active.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td></tr>
        ))}</tbody>
      </table></div>}
      {f && (
        <Modal title={f.id ? 'Edit branch' : 'New branch'} onClose={() => setF(null)}>
          <form onSubmit={save}>
            <Field label="Branch name *"><input value={f.name} onChange={set('name')} required minLength={2} /></Field>
            <Field label="Address"><input value={f.address || ''} onChange={set('address')} /></Field>
            <Field label="Phone"><input value={f.phone || ''} onChange={set('phone')} /></Field>
            <button className="btn">Save</button>
          </form>
        </Modal>
      )}
    </>
  );
}

function Transfers() {
  const { user } = useAuth();
  const canMove = can(user, ['OWNER', 'MANAGER', 'INVENTORY']);
  const { data, loading, error, reload } = useLoad(() => api('/transfers'));
  const [open, setOpen] = useState(false);
  const act = async (t: any, what: 'receive' | 'cancel') => {
    if (!confirmBox(what === 'receive' ? `Receive transfer #${t.id} into this branch?` : `Cancel transfer #${t.id}? The stock returns to ${t.from}.`)) return;
    if (await run(() => api(`/transfers/${t.id}/${what}`, { method: 'POST' }), what === 'receive' ? 'Stock received' : 'Transfer cancelled')) reload();
  };
  return (
    <>
      {canMove && <button className="btn" onClick={() => setOpen(true)}>+ New transfer</button>}
      <State loading={loading} error={error} />
      {data && (
        <div className="scroll mt"><table className="tbl">
          <thead><tr><th>#</th><th>Date</th><th>From → To</th><th>Items</th><th className="right">Value (cost)</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={7} className="muted">No transfers yet.</td></tr>}
            {data.items.map((t: any) => (
              <tr key={t.id}>
                <td>{t.id}</td><td>{dt(t.createdAt)}</td><td>{t.from} → {t.to}</td>
                <td>{t.lines.map((l: any) => `${l.medicine} (batch ${l.batchNo}) × ${l.qty}`).join('; ')}</td>
                <td className="right">{fmt(t.value)}</td>
                <td><span className={t.status === 'RECEIVED' ? 'tag' : t.status === 'IN_TRANSIT' ? 'tag amber' : 'tag red'}>{t.status === 'IN_TRANSIT' ? 'In transit' : t.status === 'RECEIVED' ? 'Received' : 'Cancelled'}</span></td>
                <td className="right">{canMove && t.status === 'IN_TRANSIT' && <>
                  {t.toBranchId === data.currentBranchId && <button className="btn sm" onClick={() => act(t, 'receive')}>Receive</button>}{' '}
                  {t.fromBranchId === data.currentBranchId && <button className="btn sm ghost" onClick={() => act(t, 'cancel')}>Cancel</button>}</>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {open && <NewTransfer onClose={() => setOpen(false)} onSaved={() => { setOpen(false); reload(); }} />}
    </>
  );
}

function NewTransfer({ onClose, onSaved }: any) {
  const branches = useLoad(() => api('/branches'));
  const current = useLoad(() => api('/branches/current'));
  const batches = useLoad(() => api('/inventory/batches?filter=instock&pageSize=500'));
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [items, setItems] = useState<any[]>([{ batchId: '', qty: '' }]);
  const list: any[] = (batches.data?.items || []).filter((b: any) => b.expiryDate.slice(0, 10) >= today());
  const upd = (i: number, k: string, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const dest = (branches.data || []).filter((b: any) => b.active && b.id !== current.data?.id);
  const save = async (e: any) => {
    e.preventDefault();
    const body = { toBranchId: Number(to), note: note || undefined, items: items.map((i) => ({ batchId: Number(i.batchId), qty: Number(i.qty) })) };
    if (await run(() => api('/transfers', { method: 'POST', body }), 'Transfer created — stock is now in transit')) onSaved();
  };
  return (
    <Modal title={`New transfer from ${current.data?.name || 'this branch'}`} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="grid2">
          <Field label="Send to *"><select value={to} onChange={(e) => setTo(e.target.value)} required><option value="">—</option>{dest.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
          <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        {items.map((it, i) => {
          const b = list.find((x) => String(x.id) === it.batchId);
          return (
            <div key={i} className="card" style={{ marginBottom: 8 }}>
              <Field label="Batch"><select value={it.batchId} onChange={(e) => upd(i, 'batchId', e.target.value)} required><option value="">—</option>{list.map((x) => <option key={x.id} value={x.id}>{x.medicine.name} {x.medicine.strength} · batch {x.batchNo} · exp {dOnly(x.expiryDate)} · qty {x.availableQty}</option>)}</select></Field>
              <Field label={`Quantity${b ? ` (max ${b.availableQty})` : ''}`}><input type="number" min={1} max={b?.availableQty} value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} required /></Field>
              {items.length > 1 && <button type="button" className="btn sm ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          );
        })}
        <button type="button" className="btn sec sm" onClick={() => setItems([...items, { batchId: '', qty: '' }])}>+ Add item</button>
        <p className="muted mt">Stock leaves this branch immediately and stays “in transit” until the other branch presses Receive.</p>
        <button className="btn">Send stock</button>
      </form>
    </Modal>
  );
}
