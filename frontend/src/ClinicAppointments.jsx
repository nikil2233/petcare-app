import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { REASONS, SLOTS, SLOT_START, APPT_DECLINE, apptStatus, formatDay, formatDateTime } from './bookingText';

const ORDER = { requested: 0, confirmed: 1, completed: 2, declined: 3, cancelled: 4 };

export default function ClinicAppointments() {
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState(null); // { id, kind: 'confirm' | 'decline' }
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('fully_booked');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('appointments')
      .select('id, customer_name, phone, pet_name, pet_species, pet_breed, pet_age, pet_allergies, pet_medications, reason, note, wanted_date, wanted_slot, status, scheduled_at, decline_reason, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) setMessage(error.message);
    else setItems(data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(id, action, extra) {
    setMessage('');
    const { error } = await supabase.rpc('respond_appointment', {
      p_id: id,
      p_action: action,
      p_scheduled_at: extra && extra.at ? extra.at : null,
      p_reason: extra && extra.reason ? extra.reason : null,
    });
    if (error) setMessage(error.message);
    setMode(null);
    load();
  }

  function startConfirm(a) {
    setWhen(a.wanted_date + 'T' + SLOT_START[a.wanted_slot]);
    setMode({ id: a.id, kind: 'confirm' });
  }

  if (!items) return <p className={message ? 'error' : ''}>{message || 'Loading appointments...'}</p>;

  const sorted = [...items].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  return (
    <section>
      <h2>Appointments</h2>
      <p className="muted">Requests from pet owners. This page updates by itself.</p>
      {message && <p className="error">{message}</p>}
      {sorted.length === 0 && <div className="empty"><p>No appointment requests yet.</p></div>}
      {sorted.map((a) => (
        <article className={'order-card' + (a.status === 'requested' ? ' new' : '')} key={a.id}>
          <div className="order-head">
            <div>
              <strong>{a.pet_name ? a.pet_name + ' (' + a.pet_species + ')' : 'Pet not chosen'}</strong>
              <p className="muted">{REASONS[a.reason]} · {a.customer_name || 'Customer'}</p>
            </div>
            <span className={'order-status ' + (a.status === 'requested' ? 'placed' : a.status === 'declined' ? 'cancelled' : a.status)}>
              {apptStatus(a, true)}
            </span>
          </div>
          {a.scheduled_at && (a.status === 'confirmed' || a.status === 'completed')
            ? <p><strong>{formatDateTime(a.scheduled_at)}</strong></p>
            : <p>Wants <strong>{formatDay(a.wanted_date)}, {SLOTS[a.wanted_slot].toLowerCase()}</strong></p>}
          {a.pet_name && (
            <p className="muted">
              {[a.pet_breed, a.pet_age != null ? a.pet_age + ' yr' : null].filter(Boolean).join(', ')}
              {a.pet_allergies ? ' · Allergies: ' + a.pet_allergies : ''}
              {a.pet_medications ? ' · Medication: ' + a.pet_medications : ''}
            </p>
          )}
          {a.note && <p>Note: {a.note}</p>}
          <p><a className="vet-phone" href={'tel:' + a.phone}>Call {a.phone}</a></p>
          {a.status === 'declined' && <p className="muted">You declined: {APPT_DECLINE[a.decline_reason]}</p>}

          {a.status === 'requested' && mode?.id !== a.id && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => startConfirm(a)}>Confirm a time</button>
              <button type="button" className="secondary small" onClick={() => { setReason('fully_booked'); setMode({ id: a.id, kind: 'decline' }); }}>Decline</button>
            </div>
          )}
          {a.status === 'confirmed' && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => act(a.id, 'complete')}>Mark completed</button>
            </div>
          )}
          {mode?.id === a.id && mode.kind === 'confirm' && (
            <div className="form-row">
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Appointment time" />
              <button type="button" className="small" disabled={!when}
                onClick={() => act(a.id, 'confirm', { at: new Date(when).toISOString() })}>Confirm</button>
              <button type="button" className="secondary small" onClick={() => setMode(null)}>Back</button>
            </div>
          )}
          {mode?.id === a.id && mode.kind === 'decline' && (
            <div className="form-row">
              <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                {Object.entries(APPT_DECLINE).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
              <button type="button" className="danger small" onClick={() => act(a.id, 'decline', { reason })}>Decline</button>
              <button type="button" className="secondary small" onClick={() => setMode(null)}>Back</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
