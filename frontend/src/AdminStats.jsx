import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { money } from './shopText';

function Tile({ label, value, sub }) {
  return (
    <div className="stat-tile">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      {sub && <span className="muted">{sub}</span>}
    </div>
  );
}

export default function AdminStats() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.rpc('admin_stats').then(({ data, error: err }) => {
      if (err) setError(err.message);
      else setStats(data);
    });
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!stats) return <p>Loading statistics...</p>;

  const peak = Math.max(1, ...stats.days.map((d) => d.appointments + d.orders + d.boarding));

  return (
    <section>
      <h2>Overview</h2>
      <div className="stat-grid">
        <Tile label="Pet owners" value={stats.owners} sub={stats.pets + ' pets'} />
        <Tile label="Approved vets" value={stats.vets} sub={stats.products + ' products listed'} />
        <Tile label="Approved shelters" value={stats.shelters} />
        <Tile label="Waiting for approval" value={stats.pending} />
        <Tile label="Appointments" value={stats.appointments} sub={stats.appointments_open + ' open'} />
        <Tile label="Orders" value={stats.orders} sub={money(stats.orders_sales) + ' completed'} />
        <Tile label="Boarding requests" value={stats.boarding} sub={stats.boarding_open + ' open'} />
        <Tile label="Emergency alerts" value={stats.emergencies} sub={stats.emergencies_accepted + ' accepted'} />
        <Tile label="Messages sent" value={stats.messages} />
      </div>
      <h3>Last 7 days</h3>
      <div className="day-bars" role="img" aria-label="Appointments, orders and boarding requests per day">
        {stats.days.map((d) => {
          const total = d.appointments + d.orders + d.boarding;
          return (
            <div className="day-col" key={d.day}>
              <span className="day-num">{total}</span>
              <div className="day-bar" style={{ height: Math.round((total / peak) * 90) + 4 + 'px' }}
                title={d.appointments + ' appointments, ' + d.orders + ' orders, ' + d.boarding + ' boarding'} />
              <span className="muted">{new Date(d.day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
