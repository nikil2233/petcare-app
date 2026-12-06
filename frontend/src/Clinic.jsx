import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const TEXT_FIELDS = ['name', 'description', 'address_line', 'city', 'district', 'phone'];
const ALL_FIELDS = [...TEXT_FIELDS, 'lat', 'lng', 'accepts_emergency'];

export default function Clinic({ user }) {
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from('clinics')
      .select(ALL_FIELDS.join(', '))
      .eq('owner_id', user.id)
      .single()
      .then(({ data, error }) => {
        if (error) {
          setMessage(error.message);
          return;
        }
        const text = Object.fromEntries(TEXT_FIELDS.map((f) => [f, data[f] ?? '']));
        setForm({
          ...text,
          lat: data.lat,
          lng: data.lng,
          accepts_emergency: data.accepts_emergency,
        });
      });
  }, [user.id]);

  if (!form) return <p className={message ? 'error' : ''}>{message || 'Loading clinic...'}</p>;

  function change(field) {
    return (e) => {
      setSaved(false);
      setForm({ ...form, [field]: e.target.value });
    };
  }

  function findLocation() {
    setMessage('');
    if (!navigator.geolocation) {
      setMessage('Your browser cannot share your location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSaved(false);
        setForm((f) => ({
          ...f,
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        }));
      },
      (err) => setMessage('Could not get your location: ' + err.message)
    );
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setSaved(false);

    const update = Object.fromEntries(
      TEXT_FIELDS.map((f) => [f, form[f].trim() === '' ? null : form[f].trim()])
    );
    update.name = form.name.trim();   // the clinic name cannot be empty
    update.lat = form.lat;
    update.lng = form.lng;
    update.accepts_emergency = form.accepts_emergency;

    const { error } = await supabase.from('clinics').update(update).eq('owner_id', user.id);
    if (error) setMessage(error.message);
    else setSaved(true);
    setSaving(false);
  }

  const hasLocation = form.lat !== null && form.lng !== null;

  return (
    <form onSubmit={save}>
      <h2>My clinic</h2>
      <p className="muted">Owners see this information in the vet list.</p>
      {!hasLocation && (
        <p className="error">Add your clinic location so owners can find the nearest clinic.</p>
      )}

      <input placeholder="Clinic name" value={form.name} onChange={change('name')} required />
      <input placeholder="Clinic phone" value={form.phone} onChange={change('phone')} />
      <input placeholder="Address" value={form.address_line} onChange={change('address_line')} />
      <input placeholder="City" value={form.city} onChange={change('city')} />
      <input placeholder="District (optional)" value={form.district} onChange={change('district')} />
      <input
        placeholder="Short description (optional)"
        value={form.description}
        onChange={change('description')}
      />

      <button type="button" className="secondary" onClick={findLocation}>
        Use my current location (stand inside the clinic)
      </button>
      {hasLocation && (
        <p className="muted">
          Location set: {form.lat}, {form.lng} (press Save clinic to keep it)
        </p>
      )}

      <label className="check">
        <input
          type="checkbox"
          checked={form.accepts_emergency}
          onChange={(e) => {
            setSaved(false);
            setForm({ ...form, accepts_emergency: e.target.checked });
          }}
        />
        <span>We accept emergency cases.</span>
      </label>

      <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save clinic'}</button>
      {saved && <p className="ok">Saved.</p>}
      {message && <p className="error">{message}</p>}
    </form>
  );
}