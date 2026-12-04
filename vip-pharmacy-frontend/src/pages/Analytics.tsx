import { useState } from 'react';
import { api, download, qs } from '../api';
import { dt, fmt, run, State, Tabs, today, useLoad } from '../ui';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

function Range({ from, to, setFrom, setTo }: any) {
  return (
    <>
      <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 160 }} aria-label="From" />
      <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 160 }} aria-label="To" />
    </>
  );
}

export default function Analytics() {
  const [tab, setTab] = useState('products');
  return (
    <>
      <div className="top no-print"><h1>Analytics</h1></div>
      <div className="no-print"><Tabs value={tab} onChange={setTab} tabs={[['products', 'Profit by medicine'], ['dead', 'Dead stock'], ['patterns', 'Busy times'], ['categories', 'Categories']]} /></div>
      {tab === 'products' && <Products />}
      {tab === 'dead' && <Dead />}
      {tab === 'patterns' && <Patterns />}
      {tab === 'categories' && <Categories />}
    </>
  );
}

function usePeriod() {
  const [from, setFrom] = useState(new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today());
  return { from, to, setFrom, setTo };
}

function Products() {
  const p = usePeriod();
  const { data, loading, error } = useLoad(() => api('/analytics/products?' + qs({ from: p.from, to: p.to })), [p.from, p.to]);
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 10 }}>
        <Range {...p} /><span className="grow" />
        <button className="btn sec sm" onClick={() => run(() => download('/analytics/products.csv?' + qs({ from: p.from, to: p.to }), 'profit-by-medicine.csv'))}>Export CSV</button>
        <button className="btn sm" onClick={() => window.print()}>Print</button>
      </div>
      <div className="print-title" style={{ display: 'block' }}><h3 style={{ margin: 0 }}>Profit by medicine — {p.from} to {p.to}</h3></div>
      <State loading={loading} error={error} />
      {data && (
        <>
          <div className="stats">
            <div className="card stat"><b>{fmt(data.totals.revenue)}</b><span>Revenue</span></div>
            <div className="card stat"><b>{fmt(data.totals.profit)}</b><span>Gross profit</span></div>
            <div className="card stat"><b>{data.totals.qty}</b><span>Units sold</span></div>
          </div>
          <div className="scroll"><table className="tbl">
            <thead><tr><th>#</th><th>Medicine</th><th className="right">Qty</th><th className="right">Revenue</th><th className="right">Cost</th><th className="right">Profit</th><th className="right">Margin</th></tr></thead>
            <tbody>
              {data.items.length === 0 && <tr><td colSpan={7} className="muted">No sales in this period.</td></tr>}
              {data.items.map((x: any, i: number) => (
                <tr key={x.id}><td>{i + 1}</td><td>{x.name}</td><td className="right">{x.qty}</td><td className="right">{fmt(x.revenue)}</td><td className="right">{fmt(x.cost)}</td>
                  <td className="right"><b className={x.profit < 0 ? 'err' : ''}>{fmt(x.profit)}</b></td><td className="right">{x.margin.toFixed(1)}%</td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="muted">Net of returns. Uses item prices before any bill-level discount, so it slightly overstates profit when discounts are given.</p>
        </>
      )}
    </>
  );
}

function Dead() {
  const [days, setDays] = useState('90');
  const { data, loading, error } = useLoad(() => api('/analytics/dead-stock?days=' + days), [days]);
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 10 }}>
        <select value={days} onChange={(e) => setDays(e.target.value)} style={{ width: 240 }} aria-label="Not sold for">
          <option value="30">Not sold for 30 days</option><option value="60">Not sold for 60 days</option><option value="90">Not sold for 90 days</option><option value="180">Not sold for 180 days</option><option value="365">Not sold for a year</option>
        </select>
        <span className="grow" />
        <button className="btn sec sm" onClick={() => run(() => download('/analytics/dead-stock.csv?days=' + days, 'dead-stock.csv'))}>Export CSV</button>
        <button className="btn sm" onClick={() => window.print()}>Print</button>
      </div>
      <div className="print-title" style={{ display: 'block' }}><h3 style={{ margin: 0 }}>Dead stock — not sold for {days} days</h3></div>
      <State loading={loading} error={error} />
      {data && (
        <>
          <div className="stats"><div className="card stat warn"><b>{fmt(data.totalValue)}</b><span>Money tied up (at cost)</span></div><div className="card stat"><b>{data.items.length}</b><span>Medicines</span></div></div>
          <div className="scroll"><table className="tbl">
            <thead><tr><th>Medicine</th><th className="right">Qty on shelf</th><th className="right">Value (cost)</th><th>Last sold</th></tr></thead>
            <tbody>
              {data.items.length === 0 && <tr><td colSpan={4} className="muted">Nothing here — everything in stock has sold recently.</td></tr>}
              {data.items.map((x: any) => <tr key={x.id}><td>{x.name}</td><td className="right">{x.qty}</td><td className="right">{fmt(x.value)}</td><td>{x.lastSold ? dt(x.lastSold) : <span className="tag amber">Never sold</span>}</td></tr>)}
            </tbody>
          </table></div>
          <p className="muted">Ideas: discount these items, return them to the supplier before expiry, stop reordering them, or move them to a busier branch.</p>
        </>
      )}
    </>
  );
}

function Bars({ rows, label, value, color = '#0a6b50' }: { rows: any[]; label: (r: any) => string; value: (r: any) => number; color?: string }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} className="hbar"><span style={{ width: 90, fontSize: '.85rem' }}>{label(r)}</span><div className="t"><i style={{ width: `${(value(r) / max) * 100}%`, background: color }} /></div><b style={{ minWidth: 80, textAlign: 'right' }}>{fmt(value(r))}</b></div>
      ))}
    </div>
  );
}

function Patterns() {
  const p = usePeriod();
  const { data, loading, error } = useLoad(() => api('/analytics/patterns?' + qs({ from: p.from, to: p.to })), [p.from, p.to]);
  const busiest = data ? [...data.hours].sort((a: any, b: any) => b.total - a.total)[0] : null;
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 10 }}><Range {...p} /></div>
      <State loading={loading} error={error} />
      {data && (
        <>
          {busiest && busiest.total > 0 && <p className="card">Your busiest hour is <b>{hourLabel(busiest.k)}–{hourLabel((busiest.k + 1) % 24)}</b> ({fmt(busiest.total)} in sales over this period). Make sure your best staff are on the counter then.</p>}
          <div className="grid2" style={{ alignItems: 'start' }}>
            <div className="card"><h2>Sales by hour of day</h2><Bars rows={data.hours.filter((h: any) => h.k >= 6 || h.total > 0)} label={(r) => hourLabel(r.k)} value={(r) => r.total} /></div>
            <div className="card"><h2>Sales by day of week</h2><Bars rows={data.weekdays} label={(r) => WEEK[r.k]} value={(r) => r.total} color="#1f7a8c" /></div>
          </div>
          <p className="muted">Times use the store time zone from Settings.</p>
        </>
      )}
    </>
  );
}

function Categories() {
  const p = usePeriod();
  const { data, loading, error } = useLoad(() => api('/analytics/categories?' + qs({ from: p.from, to: p.to })), [p.from, p.to]);
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 10 }}><Range {...p} /></div>
      <State loading={loading} error={error} />
      {data && (
        <div className="grid2" style={{ alignItems: 'start' }}>
          <div className="card"><h2>Revenue by category</h2>{data.length === 0 ? <p className="muted">No sales in this period.</p> : <Bars rows={data} label={(r) => r.name} value={(r) => r.revenue} />}</div>
          <div className="scroll"><table className="tbl"><thead><tr><th>Category</th><th className="right">Qty</th><th className="right">Revenue</th><th className="right">Profit</th></tr></thead>
            <tbody>{data.map((x: any) => <tr key={x.name}><td>{x.name}</td><td className="right">{x.qty}</td><td className="right">{fmt(x.revenue)}</td><td className="right">{fmt(x.profit)}</td></tr>)}</tbody></table></div>
        </div>
      )}
    </>
  );
}
