import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { distanceKm, formatKm } from './geo';
import { HANDOFF_DECLINE, handoffStatus } from './bookingText';
import { ANIMAL_LABELS } from './shelterText';

// Shown on an accepted stray alert in the clinic's inbox.
export function HandoffBox({ alert }) {
  const [list, setList] = useState(null);
  const [shelters, setShelters] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [shelterId, setShelterId] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('stray_handoffs')
      .select('id, shelter_name, status, decline_reason, created_at')
      .eq('emergency_id', alert.id).order('created_at', { ascending: false });
    setList(data || []);
  }, [alert.id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  async function openChooser() {
    setChoosing(true);
    setMessage('');
    const { data } = await supabase.from('public_shelters')
      .select('id, name, city, lat, lng, animals, capacity');
    const rows = (data || [])
      .filter((s) => s.animals.includes(alert.animal))
      .map((s) => ({
        ...s,
        km: s.lat != null && s.lng != null ? distanceKm(alert.lat, alert.lng, s.lat, s.lng) : null,
      }))
      .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
    setShelters(rows);
  }

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.rpc('request_handoff', {
      p_emergency: alert.id, p_shelter: Number(shelterId), p_note: note,
    });
    if (error) setMessage(error.message);
    else {
      setChoosing(false);
      setNote('');
      setShelterId('');
    }
    setBusy(false);
    load();
  }

  async function cancel(id) {
    const { error } = await supabase.rpc('cancel_handoff', { p_id: id });
    if (error) setMessage(error.message);
    load();
  }

  if (!list) return null;
  const live = list.find((h) => h.status === 'requested' || h.status === 'accepted');

  return (
    <div className="handoff-box">
      {list.map((h) => (
        <p key={h.id} className={h.status === 'declined' || h.status === 'cancelled' ? 'muted' : 'ok'}>
          Handover to {h.shelter_name}: {handoffStatus(h, false)}
          {h.decline_reason ? ' (' + HANDOFF_DECLINE[h.decline_reason] + ')' : ''}
          {(h.status === 'requested' || h.status === 'accepted') && (
            <> <button type="button" className="link" onClick={() => cancel(h.id)}>Cancel</button></>
          )}
        </p>
      ))}
      {!live && !choosing && (
        <button type="button" className="secondary small" onClick={openChooser}>Hand over to a shelter</button>
      )}
      {choosing && (
        <form onSubmit={send} className="handoff-form">
          {shelters === null && <p className="muted">Finding shelters...</p>}
          {shelters && shelters.length === 0 && (
            <p className="error">No shelter takes {ANIMAL_LABELS[alert.animal] || 'this animal'} yet.</p>
          )}
          {shelters && shelters.length > 0 && (
            <select value={shelterId} required onChange={(e) => setShelterId(e.target.value)}>
              <option value="">Choose a shelter (nearest first)</option>
              {shelters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.city ? ', ' + s.city : ''}{s.km != null ? ' · ' + formatKm(s.km) : ''}
                </option>
              ))}
            </select>
          )}
          <textarea rows={2} maxLength={400} value={note} placeholder="Condition, treatment given, what the shelter should know"
            onChange={(e) => setNote(e.target.value)} />
          <div className="form-row">
            <button type="submit" className="small" disabled={busy || !shelterId}>{busy ? 'Sending...' : 'Send handover'}</button>
            <button type="button" className="secondary small" onClick={() => setChoosing(false)}>Back</button>
          </div>
        </form>
      )}
      {message && <p className="error">{message}</p>}
    </div>
  );
}

// The shelter's "Stray handovers" tab.
export function ShelterHandovers() {
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState('');
  const [declining, setDeclining] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('stray_handoffs')
      .select('id, clinic_name, clinic_phone, animal, problems, alert_note, note, status, decline_reason, created_at')
      .order('created_at', { ascending: false }).limit(50);
    if (error) setMessage(error.message);
    else setItems(data);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(id, action, reason) {
    setMessage('');
    const { error } = await supabase.rpc('respond_handoff', { p_id: id, p_action: action, p_reason: reason ?? null });
    if (error) setMessage(error.message);
    setDeclining(null);
    load();
  }

  if (!items) return <p className={message ? 'error' : ''}>{message || 'Loading...'}</p>;

  return (
    <section>
      <h2>Stray handovers</h2>
      <p className="muted">Clinics that treated a stray animal and ask you to take it in.</p>
      {message && <p className="error">{message}</p>}
      {items.length === 0 && <div className="empty"><p>No handovers yet.</p></div>}
      {items.map((h) => (
        <article key={h.id} className={'order-card' + (h.status === 'requested' ? ' new' : '')}>
          <div className="order-head">
            <div>
              <strong>Stray {(ANIMAL_LABELS[h.animal] || 'animal').toLowerCase().replace(/s$/, '')}</strong>
              <p className="muted">From {h.clinic_name}</p>
            </div>
            <span className={'order-status ' + (h.status === 'requested' ? 'placed' : h.status === 'declined' ? 'cancelled' : h.status)}>
              {handoffStatus(h, true)}
            </span>
          </div>
          {h.note && <p>{h.note}</p>}
          {h.alert_note && <p className="muted">Found: {h.alert_note}</p>}
          {h.clinic_phone && <p><a className="vet-phone" href={'tel:' + h.clinic_phone}>Call the clinic {h.clinic_phone}</a></p>}
          {h.status === 'declined' && <p className="muted">You declined: {HANDOFF_DECLINE[h.decline_reason]}</p>}
          {h.status === 'requested' && declining !== h.id && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => act(h.id, 'accept')}>Accept</button>
              <button type="button" className="secondary small" onClick={() => setDeclining(h.id)}>Decline</button>
            </div>
          )}
          {declining === h.id && (
            <div className="form-row">
              {Object.entries(HANDOFF_DECLINE).map(([v, label]) => (
                <button key={v} type="button" className="secondary small" onClick={() => act(h.id, 'decline', v)}>{label}</button>
              ))}
              <button type="button" className="link" onClick={() => setDeclining(null)}>Back</button>
            </div>
          )}
          {h.status === 'accepted' && (
            <div className="form-row">
              <button type="button" className="small" onClick={() => act(h.id, 'complete')}>Animal arrived</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
