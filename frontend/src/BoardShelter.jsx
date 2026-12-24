import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { todayIso, addDaysIso, nightsBetween } from './bookingText';
import { money } from './shopText';

export default function BoardShelter({ shelter, user, onClose, onBooked }) {
  const [pets, setPets] = useState(null);
  const [petId, setPetId] = useState('');
  const [minDate] = useState(todayIso);
  const [start, setStart] = useState(() => addDaysIso(todayIso(), 1));
  const [end, setEnd] = useState(() => addDaysIso(todayIso(), 4));
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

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

  const datesOk = start && end && end >= start;
  const nights = datesOk ? nightsBetween(start, end) : 0;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.rpc('request_boarding', {
      p_shelter_id: shelter.id,
      p_pet_id: petId === '' ? null : Number(petId),
      p_start: start,
      p_end: end,
      p_note: note,
      p_phone: phone,
    });
    if (error) {
      setMessage(error.message);
      setBusy(false);
    } else {
      onBooked(shelter.name);
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={'Board at ' + shelter.name}
        onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="secondary small modal-close" onClick={onClose}>Close</button>
        <h3>Board your pet at {shelter.name}</h3>
        <p className="muted">The shelter will accept or decline. You pay the shelter directly.</p>

        {pets && pets.length === 0 ? (
          <p className="error">Add your pet first in My pets, then come back to request boarding.</p>
        ) : (
          <label>
            <span className="muted">Which pet?</span>
            <select value={petId} required onChange={(e) => setPetId(e.target.value)}>
              <option value="">Choose a pet</option>
              {(pets || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.species})</option>)}
            </select>
          </label>
        )}

        <div className="two-fields">
          <label>
            <span className="muted">Drop-off day</span>
            <input type="date" value={start} min={minDate} required
              onChange={(e) => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value); }} />
          </label>
          <label>
            <span className="muted">Pick-up day</span>
            <input type="date" value={end} min={start || minDate} required onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>

        {datesOk && (
          <p className="estimate">
            {nights} {nights === 1 ? 'day' : 'days'}
            {shelter.price_per_day != null
              ? ' × ' + money(shelter.price_per_day) + ' = ' + money(shelter.price_per_day * nights)
              : '. Ask the shelter for the price.'}
          </p>
        )}

        <label>
          <span className="muted">Phone number the shelter can call</span>
          <input type="tel" value={phone} required onChange={(e) => setPhone(e.target.value)} />
        </label>

        <label>
          <span className="muted">Anything the shelter should know? (optional)</span>
          <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {message && <p className="error">{message}</p>}
        <div className="form-row">
          <button type="submit" disabled={busy || !datesOk || (pets && pets.length === 0)}>
            {busy ? 'Sending...' : 'Send request'}
          </button>
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
