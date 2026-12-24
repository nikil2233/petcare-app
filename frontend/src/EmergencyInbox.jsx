import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { HandoffBox } from './Handoff';

const WAIT_MS = 5 * 60 * 1000;

const LABELS = {
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
  no_response: 'Missed',
};
const PROBLEM_LABELS = {
  vehicle: 'Hit by a vehicle',
  bleeding: 'Bleeding',
  cannot_move: 'Cannot move',
  poisoned: 'Maybe poisoned',
  other: 'Something else',
};
const ANIMAL_LABELS = { dog: 'dog', cat: 'cat', other: 'animal' };
const DECLINE_CHOICES = [
  { id: 'closed', label: 'We are closed' },
  { id: 'no_vet', label: 'No vet available now' },
  { id: 'cannot_treat', label: 'Cannot treat this animal' },
];

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

export default function EmergencyInbox() {
  const [rows, setRows] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [decliningId, setDecliningId] = useState('');
  const [alertsOn, setAlertsOn] = useState(false);

  const audio = useRef(null); // set after the vet taps "Turn on sound"
  const seen = useRef(null); // ids we have already shown
  const originalTitle = useRef(document.title);

  function beep() {
    const ctx = audio.current;
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 0.3, 0.6].forEach((delay) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.25, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.22);
      osc.start(t + delay);
      osc.stop(t + delay + 0.25);
    });
  }

  function turnOnAlerts() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audio.current = new Ctx();
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    setAlertsOn(true);
    beep();
  }

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('vet_emergency_inbox');
    if (err) {
      setError(err.message);
      return;
    }
    setError('');
    setRows(data);

    const openRows = data.filter((r) => r.status === 'sent');
    if (seen.current === null) {
      seen.current = new Set(data.map((r) => r.id)); // the first load is not "new"
    } else {
      const fresh = openRows.filter((r) => !seen.current.has(r.id));
      fresh.forEach((r) => seen.current.add(r.id));
      if (fresh.length > 0) {
        beep();
        document.title = 'EMERGENCY ALERT';
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Emergency alert', { body: 'A new animal emergency was sent to your clinic.' });
        }
      }
    }
    if (openRows.length === 0) document.title = originalTitle.current;
  }, []);

  // New alerts appear within 5 seconds (we ask the database that often).
  useEffect(() => {
    load();
    const poll = setInterval(load, 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const title = originalTitle.current;
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      document.title = title;
    };
  }, [load]);

  async function respond(id, accept, reason) {
    setBusyId(id);
    const { error: err } = await supabase.rpc('respond_emergency', {
      p_id: id,
      p_accept: accept,
      p_reason: reason || null,
    });
    if (err) setError(err.message);
    setDecliningId('');
    await load();
    setBusyId('');
  }

  return (
    <section>
      <h2>Emergency alerts</h2>
      <p className="muted">Alerts sent to your clinic in the last 24 hours. This page updates by itself.</p>

      {alertsOn ? (
        <p className="ok">Sound and notifications are on. Keep this page open.</p>
      ) : (
        <div className="emerg-actions" style={{ marginBottom: 16 }}>
          <button type="button" className="secondary small" onClick={turnOnAlerts}>
            Turn on sound and notifications
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {rows === null && !error && <p>Loading...</p>}
      {rows && rows.length === 0 && (
        <div className="empty"><p>No alerts yet. When someone needs help, it appears here.</p></div>
      )}
      {rows && rows.map((r) => {
        const left = WAIT_MS - (now - new Date(r.created_at).getTime());
        const isOpen = r.status === 'sent' && left > 0;
        const status = r.status === 'sent' && left <= 0 ? 'no_response' : r.status;
        const title = r.kind === 'own_pet'
          ? (r.pet_name || 'A pet') + (r.pet_species ? ' (' + r.pet_species + ')' : '')
          : 'Stray ' + (ANIMAL_LABELS[r.animal] || 'animal');
        const petBits = [r.pet_breed, r.pet_age != null ? r.pet_age + ' yr' : null].filter(Boolean);
        return (
          <article key={r.id} className={'alert-card' + (isOpen ? ' open' : '')}>
            <div className="alert-head">
              <h3>{title}</h3>
              {isOpen
                ? <span className="badge-sos">Reply within {formatClock(left)}</span>
                : <span className="badge-quiet">{LABELS[status] || status}</span>}
            </div>
            {r.problems.length > 0 && (
              <p className="chips-line">
                {r.problems.map((p) => (
                  <span key={p} className="badge-quiet">{PROBLEM_LABELS[p] || p}</span>
                ))}
              </p>
            )}
            {petBits.length > 0 && <p className="muted">{petBits.join(', ')}</p>}
            {r.note && <p>{r.note}</p>}
            {r.pet_allergies && <p className="muted">Allergies: {r.pet_allergies}</p>}
            {r.pet_medications && <p className="muted">Medications: {r.pet_medications}</p>}
            {r.on_my_way_at && (
              <p className="ok">On the way, about {r.eta_minutes} min away.</p>
            )}
            <p className="alert-links">
              <a href={'tel:' + r.reporter_phone}>
                Call {r.reporter_name ? r.reporter_name + ' ' : ''}{r.reporter_phone}
              </a>
              <a href={'https://www.google.com/maps/search/?api=1&query=' + r.lat + ',' + r.lng}
                target="_blank" rel="noopener noreferrer">Where the animal is</a>
            </p>
            {status === 'accepted' && r.kind === 'stray' && <HandoffBox alert={r} />}
            {isOpen && decliningId !== r.id && (
              <div className="emerg-actions">
                <button type="button" onClick={() => respond(r.id, true)} disabled={busyId === r.id}>
                  Accept: we are preparing
                </button>
                <button type="button" className="secondary" onClick={() => setDecliningId(r.id)}
                  disabled={busyId === r.id}>
                  Decline
                </button>
              </div>
            )}
            {isOpen && decliningId === r.id && (
              <div className="emerg-actions">
                <span className="muted">Why?</span>
                {DECLINE_CHOICES.map((c) => (
                  <button key={c.id} type="button" className="secondary small"
                    onClick={() => respond(r.id, false, c.id)} disabled={busyId === r.id}>
                    {c.label}
                  </button>
                ))}
                <button type="button" className="link" onClick={() => setDecliningId('')}>Back</button>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
