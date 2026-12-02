import { api } from '../api';
import { useAuth } from '../auth';
import { useLoad } from '../ui';

// Shown at the top of the menu. Hidden when the store has only one branch.
export default function BranchSwitcher() {
  const { user } = useAuth();
  const { data: branches } = useLoad(() => api('/branches'));
  const { data: current } = useLoad(() => api('/branches/current'));
  const active = (branches || []).filter((b: any) => b.active);
  if (!branches || !current || active.length <= 1) return null;

  const change = (e: any) => {
    const id = Number(e.target.value);
    if (id === user.branchId) localStorage.removeItem('vip_branch'); else localStorage.setItem('vip_branch', String(id));
    location.reload();
  };
  return (
    <div style={{ padding: '0 .4rem .8rem' }}>
      <div style={{ fontSize: '.72rem', opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>Branch</div>
      {user.role === 'OWNER' ? (
        <select value={current.id} onChange={change} aria-label="Switch branch" style={{ width: '100%', padding: '.35rem .5rem' }}>
          {active.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      ) : (
        <div style={{ fontWeight: 600 }}>{current.name}</div>
      )}
    </div>
  );
}
