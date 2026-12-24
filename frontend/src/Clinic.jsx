import { useEffect, useMemo, useState } from 'react';
import { DAYS } from './hours';
import { supabase } from './lib/supabase';
import VetMap from './VetMap';

const TEXT_FIELDS = ['name', 'description', 'address_line', 'city', 'district', 'phone'];
const ALL_FIELDS = [...TEXT_FIELDS, 'lat', 'lng', 'accepts_emergency', 'treats_strays', 'opening_hours'];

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
          treats_strays: data.treats_strays,
          opening_hours: data.opening_hours || {},
        });
      });
  }, [user.id]);

  // The pin shown on the map (kept stable so the map does not jump while typing).
  const pinLat = form ? form.lat : null;
  const pinLng = form ? form.lng : null;
  const pinName = form ? form.name : '';
  const pinCity = form ? form.city : '';
  const pinEmergency = form ? form.accepts_emergency : false;
  const clinicPin = useMemo(
    () => (pinLat != null && pinLng != null
      ? [{ id: 'mine', name: pinName || 'Your clinic', city: pinCity, lat: pinLat, lng: pinLng, accepts_emergency: pinEmergency }]
      : []),
    [pinLat, pinLng, pinName, pinCity, pinEmergency],
  );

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
    update.treats_strays = form.treats_strays;
    update.opening_hours = Object.keys(form.opening_hours).length ? form.opening_hours : null;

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
      <p className="muted">
        {hasLocation
          ? 'Location set. Press Save clinic to keep it. Not exact? Tap the map on your clinic.'
          : 'Or tap the map exactly where your clinic is.'}
      </p>
      <VetMap
        clinics={clinicPin}
        me={null}
        radiusKm={null}
        onPick={(lat, lng) => {
          setSaved(false);
          setForm((f) => ({ ...f, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) }));
        }}
      />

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

      <label className="check">
        <input
          type="checkbox"
          checked={form.treats_strays}
          onChange={(e) => {
            setSaved(false);
            setForm({ ...form, treats_strays: e.target.checked });
          }}
        />
        <span>We treat stray animals that people bring in.</span>
      </label>

      <h3>Opening hours</h3>
      <p className="muted">Sri Lanka time. Owners see "Open now" or "Closed" in Find a vet.</p>
      <div className="hours-grid">
        {DAYS.map((d) => {
          const h = form.opening_hours[d.id];
          const setDay = (value) => {
            setSaved(false);
            const next = { ...form.opening_hours };
            if (value) next[d.id] = value;
            else delete next[d.id];
            setForm({ ...form, opening_hours: next });
          };
          return (
            <div className="hours-row" key={d.id}>
              <label className="check">
                <input type="checkbox" checked={Boolean(h)} onChange={(e) => setDay(e.target.checked ? ['09:00', '17:00'] : null)} />
                <span>{d.label}</span>
              </label>
              {h ? (
                <span className="hours-times">
                  <input type="time" value={h[0]} aria-label={d.label + ' opens'} onChange={(e) => setDay([e.target.value, h[1]])} />
                  <span>to</span>
                  <input type="time" value={h[1]} aria-label={d.label + ' closes'} onChange={(e) => setDay([h[0], e.target.value])} />
                </span>
              ) : (
                <span className="muted">Closed</span>
              )}
            </div>
          );
        })}
      </div>

      <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save clinic'}</button>
      {saved && <p className="ok">Saved.</p>}
      {message && <p className="error">{message}</p>}
    </form>
  );
}