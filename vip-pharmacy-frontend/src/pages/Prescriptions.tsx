import { useState } from 'react';
import { api, download, qs } from '../api';
import { can, useAuth } from '../auth';
import { confirmBox, dOnly, dt, Field, Modal, run, State, today, useLoad } from '../ui';

export default function Prescriptions() {
  const { user, settings } = useAuth();
  const write = can(user, ['OWNER', 'MANAGER', 'PHARMACIST']);
  const manage = can(user, ['OWNER', 'MANAGER']);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [voided, setVoided] = useState(false);
  const [page, setPage] = useState(1);
  const [add, setAdd] = useState(false);
  const [view, setView] = useState<any>(null);
  const { data, loading, error, reload } = useLoad(() => api('/rx?' + qs({ q, from, to, voided: voided ? '1' : '', page, pageSize: 25 })), [q, from, to, voided, page]);

  const doVoid = async (x: any) => {
    const reason = window.prompt('Reason for voiding this entry (required):');
    if (!reason || reason.trim().length < 3) return;
    if (await run(() => api(`/rx/${x.id}/void`, { method: 'POST', body: { reason } }), 'Entry voided')) { setView(null); reload(); }
  };

  return (
    <>
      <div className="top no-print"><h1>Prescription Register</h1>
        <div className="row">
          <input placeholder="Search patient, prescriber, invoice…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} style={{ width: 240 }} aria-label="Search" />
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} style={{ width: 150 }} aria-label="From" />
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} style={{ width: 150 }} aria-label="To" />
          <button className="btn sec sm" onClick={() => run(() => download('/rx.csv?' + qs({ from, to }), 'prescription-register.csv'))}>Export CSV</button>
          {write && <button className="btn" onClick={() => setAdd(true)}>+ New entry</button>}
        </div>
      </div>
      <label className="row no-print" style={{ marginBottom: 8 }}><input type="checkbox" checked={voided} onChange={(e) => setVoided(e.target.checked)} /> Show voided entries</label>
      <State loading={loading} error={error} />
      {data && (
        <div className="scroll"><table className="tbl">
          <thead><tr><th>#</th><th>Rx date</th><th>Patient</th><th>Prescriber</th><th>Medicines</th><th>Invoice</th><th></th></tr></thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={7} className="muted">No entries found.</td></tr>}
            {data.items.map((x: any) => (
              <tr key={x.id} style={x.voidedAt ? { opacity: .55 } : undefined}>
                <td>{x.id}</td><td>{dOnly(x.prescriptionDate)}</td>
                <td>{x.patientName}<br /><span className="muted">{x.patientPhone}</span></td>
                <td>{x.prescriberName}<br /><span className="muted">{x.prescriberRegNo}</span></td>
                <td>{(x.items as any[]).map((i) => `${i.name} × ${i.qty}`).join('; ')}</td>
                <td>{x.invoiceNo}</td>
                <td className="right">{x.voidedAt ? <span className="tag red">Voided</span> : <button className="btn sm sec" onClick={() => setView(x)}>Open</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {data && <div className="row mt no-print"><button className="btn sec sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button><span className="muted">Page {page} · total {data.total}</span><button className="btn sec sm" disabled={page * 25 >= data.total} onClick={() => setPage(page + 1)}>Next →</button></div>}
      {add && <NewEntry onClose={() => setAdd(false)} onSaved={() => { setAdd(false); reload(); }} />}
      {view && (
        <Modal title={`Prescription entry #${view.id}`} onClose={() => setView(null)}>
          <div className="print-title" style={{ display: 'block' }}><h3 style={{ margin: 0 }}>{settings.storeName} — Prescription entry #{view.id}</h3></div>
          <p><b>Patient:</b> {view.patientName} {view.patientAge && `(${view.patientAge})`} {view.patientPhone}</p>
          <p><b>Prescriber:</b> {view.prescriberName} {view.prescriberRegNo && `· Reg ${view.prescriberRegNo}`} {view.prescriberClinic && `· ${view.prescriberClinic}`}</p>
          <p><b>Prescription date:</b> {dOnly(view.prescriptionDate)} {view.invoiceNo && `· Invoice ${view.invoiceNo}`}</p>
          <ul>{(view.items as any[]).map((i, k) => <li key={k}>{i.name} × {i.qty}</li>)}</ul>
          {view.notes && <p><b>Notes:</b> {view.notes}</p>}
          <p className="muted">Recorded by {view.recordedBy} on {dt(view.createdAt)}</p>
          <div className="row no-print"><button className="btn" onClick={() => window.print()}>Print</button>{manage && <button className="btn danger" onClick={() => doVoid(view)}>Void entry</button>}</div>
        </Modal>
      )}
    </>
  );
}

function NewEntry({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({ invoiceNo: '', patientName: '', patientAge: '', patientPhone: '', prescriberName: '', prescriberRegNo: '', prescriberClinic: '', prescriptionDate: today(), notes: '' });
  const [items, setItems] = useState<any[]>([{ name: '', qty: '' }]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const upd = (i: number, k: string, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const loadInvoice = async () => {
    const r = await run(() => api('/sales?' + qs({ invoice: f.invoiceNo.trim(), pageSize: 1 })));
    const s = r?.items?.[0];
    if (!s) return run(() => Promise.reject(new Error('Invoice not found')));
    const full = await run(() => api('/sales/' + s.id));
    if (full) { setItems(full.items.map((i: any) => ({ name: i.nameSnap, qty: String(i.qty) }))); if (full.customer && !f.patientName) setF((p: any) => ({ ...p, patientName: full.customer.name, patientPhone: full.customer.phone || '' })); }
  };
  const save = async (e: any) => {
    e.preventDefault();
    const body = { ...f, items: items.filter((i) => i.name.trim()).map((i) => ({ name: i.name.trim(), qty: Number(i.qty) })) };
    if (await run(() => api('/rx', { method: 'POST', body }), 'Entry recorded')) onSaved();
  };
  return (
    <Modal title="New prescription entry" onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="row" style={{ marginBottom: 8 }}>
          <input placeholder="Invoice number (optional), e.g. INV-000123" value={f.invoiceNo} onChange={set('invoiceNo')} style={{ maxWidth: 320 }} aria-label="Invoice number" />
          <button type="button" className="btn sec sm" onClick={loadInvoice} disabled={!f.invoiceNo.trim()}>Load medicines from invoice</button>
        </div>
        <div className="grid2">
          <Field label="Patient name *"><input value={f.patientName} onChange={set('patientName')} required minLength={2} /></Field>
          <Field label="Patient age"><input value={f.patientAge} onChange={set('patientAge')} /></Field>
          <Field label="Patient phone"><input value={f.patientPhone} onChange={set('patientPhone')} /></Field>
          <Field label="Prescription date *"><input type="date" value={f.prescriptionDate} onChange={set('prescriptionDate')} required /></Field>
          <Field label="Prescriber (doctor) name *"><input value={f.prescriberName} onChange={set('prescriberName')} required minLength={2} /></Field>
          <Field label="Prescriber registration no."><input value={f.prescriberRegNo} onChange={set('prescriberRegNo')} /></Field>
        </div>
        <Field label="Clinic / hospital"><input value={f.prescriberClinic} onChange={set('prescriberClinic')} /></Field>
        <h3>Medicines dispensed</h3>
        {items.map((it, i) => (
          <div key={i} className="row" style={{ marginBottom: 6 }}>
            <input className="grow" placeholder="Medicine name and strength" value={it.name} onChange={(e) => upd(i, 'name', e.target.value)} required aria-label="Medicine" />
            <input type="number" min={1} placeholder="Qty" value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} required style={{ width: 90 }} aria-label="Quantity" />
            {items.length > 1 && <button type="button" className="btn ghost" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove">✕</button>}
          </div>
        ))}
        <button type="button" className="btn sec sm" onClick={() => setItems([...items, { name: '', qty: '' }])}>+ Add medicine</button>
        <Field label="Notes"><input value={f.notes} onChange={set('notes')} /></Field>
        <p className="muted">Entries cannot be edited or deleted after saving; a manager can void one with a reason.</p>
        <button className="btn">Save entry</button>
      </form>
    </Modal>
  );
}
