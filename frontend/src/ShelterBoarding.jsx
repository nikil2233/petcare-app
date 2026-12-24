import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { BOARD_DECLINE, boardStatus, formatDay, todayIso } from './bookingText';
import { money } from './shopText';

const ORDER = { requested: 0, accepted: 1, completed: 2, declined: 3, cancelled: 4 };

export default function ShelterBoarding() {
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState('');
  const [declining, setDeclining] = useState(null);
  const [reason, setReason] = useState('full');
  const [today] = useState(todayIso);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('boarding_requests')
      .select('id, customer_name, phone, pet_name, pet_species, pet_breed, pet_age, pet_allergies, pet_medications, pet_feeding, pet_notes, start_date, end_date, days, total, note, status, decline_reason, created_at')
      .order('start_date', { ascending: true })
      .limit(100);
    if (error) setMessage(error.message);
    else setItems(data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(id, action, why) {
    setMessage('');
    const { error } = await supabase.rpc('respond_boarding', { p_id: id, p_action: action, p_reason: why ?? null });
    if (error) setMessage(error.message);
    setDeclining(null);
    load();
  }

  if (!items) return <p className={message ? 'error' : ''}>{message || 'Loading boarding requests...'}</p>;

  const staying = items.filter((b) => b.status === 'accepted' && b.start_date <= today && b.end_date >= today);
  const sorted = [...items].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  return (
    <section>
      <h2>Boarding requests</h2>
      <p className="muted">Owners who want to board a pet with you. This page updates by itself.</p>
      {message && <p className="error">{message}</p>}
      <p className="staying-now">
        <strong>Staying with you today:</strong>{' '}
        {staying.length === 0 ? 'nobody' : staying.map((b) => b.pet_name + ' (' + b.pet_species + ')').join(', ')}
      </p>
      {sorted.length === 0 && <div className="empty"><p>No boarding requests yet.</p></div>}
      {sorted.map((b) => (
        <article className={'order-card' + (b.status === 'requested' ? ' new' : '')} key={b.id}>
          <div className="order-head">
            <div>
              <strong>{b.pet_name} ({b.pet_species})</strong>
              <p className="muted">{b.customer_name || 'Customer'}</p>
            </div>
            <span className={'order-status ' + (b.status === 'requested' ? 'placed' : b.status === 'declined' ? 'cancelled' : b.status)}>
              {boardStatus(b, true)}
            </span>
          </div>
          <p>
            <strong>{formatDay(b.start_date)} to {formatDay(b.end_date)}</strong> · {b.days} {b.days === 1 ? 'day' : 'days'}
            {b.total != null ? ' · ' + money(b.total) : ''}
          </p>
          <p className="muted">
            {[b.pet_breed, b.pet_age != null ? b.pet_age + ' yr' : null].filter(Boolean).join(', ')}
            {b.pet_allergies ? ' · Allergies: ' + b.pet_allergies : ''}
            {b.pet_medications ? ' · Medication: ' + b.pet_medications : ''}
            {b.pet_feeding ? ' · Feeding: ' + b.pet_feeding : ''}
            {b.pet_notes ? ' · Notes: ' + b.pet_notes : ''}
          </p>
          {b.note && <p>Note: {b.note}</p>}
          <p><a className="vet-phone" href={'tel:' + b.phone}>Call {b.phone}</a></p>
          {b.status === 'declined' && <p className="muted">You declined: {BOARD_DECLINE[b.decline_reason]}</p>}

          {b.status === 'requested' && declining !== b.id && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => act(b.id, 'accept')}>Accept</button>
              <button type="button" className="secondary small" onClick={() => { setReason('full'); setDeclining(b.id); }}>Decline</button>
            </div>
          )}
          {b.status === 'accepted' && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => act(b.id, 'complete')}>Mark stay completed</button>
            </div>
          )}
          {declining === b.id && (
            <div className="form-row">
              <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                {Object.entries(BOARD_DECLINE).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
              <button type="button" className="danger small" onClick={() => act(b.id, 'decline', reason)}>Decline</button>
              <button type="button" className="secondary small" onClick={() => setDeclining(null)}>Back</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
