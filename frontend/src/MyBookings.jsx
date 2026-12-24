import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import BookVet from './BookVet';
import { REASONS, SLOTS, APPT_DECLINE, BOARD_DECLINE, apptStatus, boardStatus, formatDay, formatDateTime } from './bookingText';
import { money } from './shopText';

export default function MyBookings({ user, goVets }) {
  const [items, setItems] = useState(null);
  const [stays, setStays] = useState([]);
  const [confirmStay, setConfirmStay] = useState(null);
  const [message, setMessage] = useState('');
  const [confirmId, setConfirmId] = useState(null);
  const [fav, setFav] = useState(undefined); // undefined = loading, null = none chosen
  const [booking, setBooking] = useState(null);
  const [booked, setBooked] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('appointments')
      .select('id, clinic_name, pet_name, reason, note, wanted_date, wanted_slot, status, scheduled_at, decline_reason, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) setMessage(error.message);
    else setItems(data);
    const boarding = await supabase
      .from('boarding_requests')
      .select('id, shelter_name, pet_name, start_date, end_date, days, total, note, status, decline_reason')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!boarding.error) setStays(boarding.data);
  }, []);

  useEffect(() => {
    supabase.from('profiles').select('favorite_clinic_id').eq('id', user.id).single()
      .then(async ({ data }) => {
        if (!data || data.favorite_clinic_id == null) {
          setFav(null);
          return;
        }
        const clinic = await supabase.from('public_vets')
          .select('id, name, address_line, city, phone, accepts_emergency')
          .eq('id', data.favorite_clinic_id).maybeSingle();
        setFav(clinic.data || null);
      });
  }, [user.id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function removeFavorite() {
    const { error } = await supabase.rpc('set_favorite_clinic', { p_clinic_id: null });
    if (error) setMessage(error.message);
    else setFav(null);
  }

  async function cancelStay(id) {
    setMessage('');
    const { error } = await supabase.rpc('cancel_boarding', { p_id: id });
    if (error) setMessage(error.message);
    setConfirmStay(null);
    load();
  }

  async function cancel(id) {
    setMessage('');
    const { error } = await supabase.rpc('cancel_appointment', { p_id: id });
    if (error) setMessage(error.message);
    setConfirmId(null);
    load();
  }

  if (!items) return <p className={message ? 'error' : ''}>{message || 'Loading your bookings...'}</p>;

  return (
    <section>
      <h2>My bookings</h2>
      <p className="muted">Book a vet appointment, and follow your appointments below.</p>

      <div className="book-options">
        <div className="book-option fav">
          <span className="book-tag">★ My favourite vet</span>
          {fav === undefined && <p className="muted">Loading...</p>}
          {fav === null && (
            <>
              <p>The clinic you always go to. Pin it here to book in two taps.</p>
              <button type="button" className="small" onClick={goVets}>Choose my favourite vet</button>
            </>
          )}
          {fav && (
            <>
              <h3>{fav.name}</h3>
              <p className="muted">{[fav.address_line, fav.city].filter(Boolean).join(', ')}</p>
              {fav.phone && <a className="vet-phone" href={'tel:' + fav.phone}>{fav.phone}</a>}
              <div className="form-row">
                <button type="button" className="small" onClick={() => { setBooked(''); setBooking(fav); }}>
                  Book appointment
                </button>
                <button type="button" className="secondary small" onClick={goVets}>Change</button>
                <button type="button" className="secondary small" onClick={removeFavorite}>Remove</button>
              </div>
            </>
          )}
        </div>

        <div className="book-option">
          <span className="book-tag">Find another vet</span>
          <p>
            Want a different clinic? Maybe your usual vet is closed, you are travelling with your
            pet, or you are changing clinic. Find a clinic near you and book there.
          </p>
          <button type="button" className="small" onClick={goVets}>Find a vet</button>
        </div>
      </div>
      {booked && <p className="ok">Request sent to {booked}. It will show up below.</p>}

      <h3>Your appointments</h3>
      {message && <p className="error">{message}</p>}
      {items.length === 0 && (
        <div className="empty">
          <p>You have no appointments yet.</p>
        </div>
      )}
      {items.map((a) => (
        <article className="order-card" key={a.id}>
          <div className="order-head">
            <div>
              <strong>{a.clinic_name}</strong>
              <p className="muted">
                {REASONS[a.reason]}{a.pet_name ? ' for ' + a.pet_name : ''}
              </p>
            </div>
            <span className={'order-status ' + (a.status === 'requested' ? 'placed' : a.status === 'declined' ? 'cancelled' : a.status)}>
              {apptStatus(a, false)}
            </span>
          </div>
          {a.status === 'confirmed' || a.status === 'completed' ? (
            <p><strong>{formatDateTime(a.scheduled_at)}</strong></p>
          ) : (
            <p>You asked for <strong>{formatDay(a.wanted_date)}, {SLOTS[a.wanted_slot].toLowerCase()}</strong></p>
          )}
          {a.note && <p className="muted">Your note: {a.note}</p>}
          {a.status === 'declined' && a.decline_reason && <p className="error">{APPT_DECLINE[a.decline_reason]}</p>}
          {(a.status === 'requested' || a.status === 'confirmed') && (
            confirmId === a.id ? (
              <div className="form-row">
                <button type="button" className="danger small" onClick={() => cancel(a.id)}>Yes, cancel it</button>
                <button type="button" className="secondary small" onClick={() => setConfirmId(null)}>Keep it</button>
              </div>
            ) : (
              <button type="button" className="secondary small" onClick={() => setConfirmId(a.id)}>Cancel appointment</button>
            )
          )}
        </article>
      ))}
      <h3>Boarding stays</h3>
      {stays.length === 0 && (
        <div className="empty"><p>No boarding requests yet. Open Boarding to find a shelter.</p></div>
      )}
      {stays.map((b) => (
        <article className="order-card" key={'stay' + b.id}>
          <div className="order-head">
            <div>
              <strong>{b.shelter_name}</strong>
              <p className="muted">Boarding for {b.pet_name}</p>
            </div>
            <span className={'order-status ' + (b.status === 'requested' ? 'placed' : b.status === 'declined' ? 'cancelled' : b.status)}>
              {boardStatus(b, false)}
            </span>
          </div>
          <p>
            <strong>{formatDay(b.start_date)} to {formatDay(b.end_date)}</strong> · {b.days} {b.days === 1 ? 'day' : 'days'}
            {b.total != null ? ' · ' + money(b.total) : ''}
          </p>
          {b.note && <p className="muted">Your note: {b.note}</p>}
          {b.status === 'declined' && b.decline_reason && <p className="error">{BOARD_DECLINE[b.decline_reason]}</p>}
          {(b.status === 'requested' || b.status === 'accepted') && (
            confirmStay === b.id ? (
              <div className="form-row">
                <button type="button" className="danger small" onClick={() => cancelStay(b.id)}>Yes, cancel it</button>
                <button type="button" className="secondary small" onClick={() => setConfirmStay(null)}>Keep it</button>
              </div>
            ) : (
              <button type="button" className="secondary small" onClick={() => setConfirmStay(b.id)}>Cancel request</button>
            )
          )}
        </article>
      ))}

      {booking && (
        <BookVet clinic={booking} user={user} onClose={() => setBooking(null)}
          onBooked={(name) => { setBooking(null); setBooked(name); load(); }} />
      )}
    </section>
  );
}
