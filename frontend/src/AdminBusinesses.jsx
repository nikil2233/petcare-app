import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const LABEL = { approved: 'Approved', pending: 'Waiting', rejected: 'Rejected' };

export default function AdminBusinesses() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('profiles')
      .select('id, full_name, phone, role, city, business_name, approval_status, license_number')
      .in('role', ['vet', 'shelter'])
      .order('created_at', { ascending: false });
    if (err) setError(err.message);
    else setItems(data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(id, status) {
    setError('');
    const { error: err } = await supabase.rpc('admin_set_approval', { target: id, new_status: status });
    if (err) setError(err.message);
    load();
  }

  if (!items) return <p className={error ? 'error' : ''}>{error || 'Loading...'}</p>;
  const shown = items.filter((p) => filter === 'all' || p.role === filter);

  return (
    <section>
      <h2>Vets and shelters</h2>
      <div className="chips">
        {['all', 'vet', 'shelter'].map((f) => (
          <button type="button" key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'vet' ? 'Vets' : 'Shelters'}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {shown.length === 0 && <p className="muted">No accounts yet.</p>}
      {shown.map((p) => (
        <div className="card" key={p.id}>
          <div>
            <strong>{p.business_name || p.full_name}</strong> ({p.role}) · <span className={'order-status ' + (p.approval_status === 'approved' ? 'completed' : p.approval_status === 'pending' ? 'placed' : 'cancelled')}>{LABEL[p.approval_status]}</span>
            <div className="muted">{p.full_name} · {p.phone || 'no phone'} · {p.city || 'no city'}</div>
            {p.license_number && <div className="muted">Licence: {p.license_number}</div>}
          </div>
          <div>
            {p.approval_status !== 'approved' && (
              <button type="button" className="small" onClick={() => decide(p.id, 'approved')}>Approve</button>
            )}{' '}
            {p.approval_status !== 'rejected' && (
              <button type="button" className="secondary small" onClick={() => decide(p.id, 'rejected')}>
                {p.approval_status === 'approved' ? 'Suspend' : 'Reject'}
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
