import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import AdminStats from './AdminStats';
import AdminBusinesses from './AdminBusinesses';

function Approvals() {
  const [pending, setPending] = useState([]);
  const [error, setError] = useState('');

  async function load() {
    const { data, error: loadError } = await supabase
      .from('profiles')
      .select('id, full_name, phone, role, city, business_name, license_number, capacity')
      .eq('approval_status', 'pending')
      .order('created_at', { ascending: true });
    if (loadError) setError(loadError.message);
    else setPending(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function decide(id, status) {
    setError('');
    const { error: rpcError } = await supabase.rpc('admin_set_approval', {
      target: id,
      new_status: status,
    });
    if (rpcError) setError(rpcError.message);
    else load();
  }

  return (
    <section>
      <h2>Pending approvals</h2>
      {error && <p className="error">{error}</p>}
      {pending.length === 0 && <p className="muted">Nobody is waiting for approval.</p>}
      {pending.map((p) => (
        <div className="card" key={p.id}>
          <div>
            <strong>{p.business_name || p.full_name}</strong> ({p.role})
            <div className="muted">
              {p.full_name} · {p.phone || 'no phone'} · {p.city || 'no city'}
            </div>
            {p.license_number && <div className="muted">Licence: {p.license_number}</div>}
            {p.capacity && <div className="muted">Capacity: {p.capacity} pets</div>}
          </div>
          <div>
            <button type="button" onClick={() => decide(p.id, 'approved')}>Approve</button>{' '}
            <button type="button" className="secondary" onClick={() => decide(p.id, 'rejected')}>
              Reject
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('stats');
  return (
    <>
      <h2>Admin</h2>
      <div className="tabs">
        <button type="button" className={tab === 'stats' ? 'active' : ''} onClick={() => setTab('stats')}>Overview</button>
        <button type="button" className={tab === 'approvals' ? 'active' : ''} onClick={() => setTab('approvals')}>Pending approvals</button>
        <button type="button" className={tab === 'businesses' ? 'active' : ''} onClick={() => setTab('businesses')}>Vets and shelters</button>
      </div>
      {tab === 'stats' && <AdminStats />}
      {tab === 'approvals' && <Approvals />}
      {tab === 'businesses' && <AdminBusinesses />}
    </>
  );
}
