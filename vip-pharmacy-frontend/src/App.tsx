import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Receipt,
  ChartNoAxesCombined,
  Pill,
  Package,
  ClipboardList,
  Truck,
  Wallet,
  Users,
  BookOpen,
  ShoppingCart,
  Banknote,
  FileChartColumn,
  FileSpreadsheet,
  BriefcaseBusiness,
  Settings,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { api, getToken, setToken } from './api';
import { AuthCtx, can } from './auth';
import { Toasts } from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import POS from './pages/POS';
import Medicines from './pages/Medicines';
import Inventory from './pages/Inventory';
import StockCount from './pages/StockCount';
import Purchases from './pages/Purchases';
import Payables from './pages/Payables';
import Sales from './pages/Sales';
import Customers from './pages/Customers';
import Credit from './pages/Credit';
import Finance from './pages/Finance';
import Reports from './pages/Reports';
import OrderAlerts from './pages/OrderAlerts';
import Analytics from './pages/Analytics';
import Prescriptions from './pages/Prescriptions';
import Security from './pages/Security';
import IdleGuard from './pages/IdleGuard';
import Branches from './pages/Branches';
import BranchSwitcher from './pages/BranchSwitcher';
import DataTools from './pages/DataTools';
import Tools from './pages/Tools';
import Orders from './pages/Orders';
import Admin from './pages/Admin';
import Shop from './pages/Shop';

const ALL = ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER', 'INVENTORY', 'ACCOUNTANT'];
const SELL = ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER'];
const STOCK = ['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY'];
const BUY = ['OWNER', 'MANAGER', 'INVENTORY', 'ACCOUNTANT'];
const MONEY = ['OWNER', 'MANAGER', 'ACCOUNTANT'];

const NAV: [string, string, string[], typeof LayoutDashboard][] = [
  ['/staff', 'Dashboard', ALL, LayoutDashboard],
  ['/staff/pos', 'POS / Billing', SELL, Receipt],
  ['/staff/sales', 'Sales & Returns', [...SELL, 'ACCOUNTANT'], ChartNoAxesCombined],
  ['/staff/medicines', 'Medicines', ALL, Pill],
  ['/staff/inventory', 'Inventory', ALL, Package],
  ['/staff/prescriptions', 'Prescription Register', ['OWNER', 'MANAGER', 'PHARMACIST', 'ACCOUNTANT'],ClipboardList],
  ['/staff/branches', 'Branches', ['OWNER', 'MANAGER', 'INVENTORY'], Package],
  ['/staff/stockcount', 'Stock Count', ['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY', 'ACCOUNTANT'], ClipboardList],
  ['/staff/purchases', 'Suppliers & Purchases', BUY, Truck],
  ['/staff/payables', 'Supplier Accounts', ['OWNER', 'MANAGER', 'ACCOUNTANT', 'INVENTORY'], Wallet],
  ['/staff/customers', 'Customers', [...SELL, 'ACCOUNTANT'], Users],
  ['/staff/credit', 'Customer Credit', ['OWNER', 'MANAGER', 'ACCOUNTANT', 'PHARMACIST', 'CASHIER'], BookOpen],
  ['/staff/orders', 'Online Orders', SELL, ShoppingCart],
  ['/staff/finance', 'Cash & Expenses', [...SELL, 'ACCOUNTANT'], Banknote],
  ['/staff/reports', 'Reports', MONEY, FileChartColumn],
  ['/staff/analytics', 'Analytics', ['OWNER', 'MANAGER', 'ACCOUNTANT'], ChartNoAxesCombined],
  ['/staff/security', 'My Security', ['OWNER', 'MANAGER', 'PHARMACIST', 'CASHIER', 'INVENTORY', 'ACCOUNTANT'], ShieldCheck],
  ['/staff/data', 'Import & Export', ['OWNER', 'MANAGER', 'INVENTORY'], FileSpreadsheet],
  ['/staff/tools', 'Business Tools', ['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY', 'ACCOUNTANT'], BriefcaseBusiness],
  ['/staff/admin', 'Staff & Settings', ['OWNER', 'MANAGER'], Settings],
];

function Staff() {
  const [user, setUser] = useState<any>(null);
  const [settings, setSettings] = useState<any>({});
  const [ready, setReady] = useState(false);

  const refreshSettings = () => api('/settings').then(setSettings).catch(() => {});
  const boot = async () => {
    if (!getToken()) return setReady(true);
    try { setUser(await api('/auth/me')); await refreshSettings(); } catch { setToken(null); }
    setReady(true);
  };
  useEffect(() => { boot(); }, []);

  if (!ready) return <p className="muted" style={{ padding: 20 }}>Loading…</p>;
  if (!user) return <Login onLogin={async (t: string, u: any) => { setToken(t); setUser(u); await refreshSettings(); }} />;

  const logout = () => { setToken(null); setUser(null); };
  const guard = (roles: string[], el: JSX.Element) => (can(user, roles) ? el : <p className="err">You do not have permission to view this page.</p>);

  return (
    <AuthCtx.Provider value={{ user, settings, logout, refreshSettings }}>
      <div className="layout">
        <nav className="side" aria-label="Main menu">
          <div className="brand">{settings.storeName || 'VIP Pharmacy POS'}</div>
          <OrderAlerts />
          <IdleGuard />
          <BranchSwitcher />
          {NAV.filter(([, , roles]) => can(user, roles)).map(([to, label, , Icon]) => (
  <NavLink
    key={to}
    to={to}
    end={to === '/staff'}
    className={({ isActive }) => (isActive ? 'active' : '')}
  >
    <Icon size={21} strokeWidth={2} />
    <span>{label}</span>
  </NavLink>
))}
          <div style={{ marginTop: 'auto', padding: '.6rem' }}>
            <div style={{ fontSize: '.85rem' }}>{user.name}<br /><span style={{ opacity: .7 }}>{user.role}</span></div>
            <button className="btn sec sm" style={{ marginTop: 8 }} onClick={logout}>Logout</button>
          </div>
        </nav>
        <main className="main">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="pos" element={guard(SELL, <POS />)} />
            <Route path="sales" element={guard([...SELL, 'ACCOUNTANT'], <Sales />)} />
            <Route path="medicines" element={<Medicines />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="prescriptions" element={guard(['OWNER', 'MANAGER', 'PHARMACIST', 'ACCOUNTANT'], <Prescriptions />)} />
            <Route path="branches" element={guard(['OWNER', 'MANAGER', 'INVENTORY'], <Branches />)} />
            <Route path="stockcount" element={guard(['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY', 'ACCOUNTANT'], <StockCount />)} />
            <Route path="purchases" element={guard(BUY, <Purchases />)} />
            <Route path="payables" element={guard(['OWNER', 'MANAGER', 'ACCOUNTANT', 'INVENTORY'], <Payables />)} />
            <Route path="customers" element={guard([...SELL, 'ACCOUNTANT'], <Customers />)} />
            <Route path="credit" element={guard(['OWNER', 'MANAGER', 'ACCOUNTANT', 'PHARMACIST', 'CASHIER'], <Credit />)} />
            <Route path="orders" element={guard(SELL, <Orders />)} />
            <Route path="finance" element={guard([...SELL, 'ACCOUNTANT'], <Finance />)} />
            <Route path="reports" element={guard(MONEY, <Reports />)} />
            <Route path="analytics" element={guard(['OWNER', 'MANAGER', 'ACCOUNTANT'], <Analytics />)} />
            <Route path="security" element={<Security />} />
            <Route path="data" element={guard(['OWNER', 'MANAGER', 'INVENTORY'], <DataTools />)} />
            <Route path="tools" element={guard(['OWNER', 'MANAGER', 'PHARMACIST', 'INVENTORY', 'ACCOUNTANT'], <Tools />)} />
            <Route path="admin" element={guard(['OWNER', 'MANAGER'], <Admin />)} />
            <Route path="*" element={<Navigate to="/staff" />} />
          </Routes>
        </main>
      </div>
    </AuthCtx.Provider>
  );
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/staff/*" element={<Staff />} />
        <Route path="/*" element={<Shop />} />
      </Routes>
      <Toasts />
    </>
  );
}
