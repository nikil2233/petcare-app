import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { REASONS, SLOTS, todayIso } from './bookingText';

export default function BookVet({ clinic, user, onClose, onBooked }) {
  const [pets, setPets] = useState([]);
  const [petId, setPetId] = useState('');
  const [reason, setReason] = useState('checkup');
  const [date, setDate] = useState(todayIso());
  const [slot, setSlot] = useState('morning');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [minDate] = useState(todayIso);

  useEffect(() => {
    supabase.from('pets').select('id, name, species').is('deleted_at', null).order('name')
      .then(({ data }) => {
        setPets(data || []);
        if (data && data.length === 1) setPetId(String(data[0].id));
      });
    supabase.from('profiles').select('phone').eq('id', user.id).single()
      .then(({ data }) => {
        if (data && data.phone) setPhone(data.phone);
      });
  }, [user.id]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.rpc('request_appointment', {
      p_clinic_id: clinic.id,
      p_pet_id: petId === '' ? null : Number(petId),
      p_reason: reason,
      p_note: note,
      p_date: date,
      p_slot: slot,
      p_phone: phone,
    });
    if (error) {
      setMessage(error.message);
      setBusy(false);
    } else {
      onBooked(clinic.name);
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={'Book at ' + clinic.name}
        onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="secondary small modal-close" onClick={onClose}>Close</button>
        <h3>Book at {clinic.name}</h3>
        <p className="muted">Tell the clinic when you would like to come. They will confirm an exact time.</p>

        <label>
          <span className="muted">Which pet?</span>
          <select value={petId} onChange={(e) => setPetId(e.target.value)}>
            <option value="">{pets.length === 0 ? 'I have not added a pet yet' : 'Not sure or another animal'}</option>
            {pets.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.species})</option>)}
          </select>
        </label>

        <label>
          <span className="muted">Reason for the visit</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {Object.entries(REASONS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>

        <div className="two-fields">
          <label>
            <span className="muted">Day</span>
            <input type="date" value={date} min={minDate} required onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            <span className="muted">Time of day</span>
            <select value={slot} onChange={(e) => setSlot(e.target.value)}>
              {Object.entries(SLOTS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
        </div>

        <label>
          <span className="muted">Phone number the clinic can call</span>
          <input type="tel" value={phone} required onChange={(e) => setPhone(e.target.value)} />
        </label>

        <label>
          <span className="muted">Anything the vet should know? (optional)</span>
          <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {message && <p className="error">{message}</p>}
        <div className="form-row">
          <button type="submit" disabled={busy}>{busy ? 'Sending...' : 'Send request'}</button>
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
