import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const TEXT_FIELDS = [
  'full_name', 'phone', 'phone_2', 'address_line', 'city', 'district',
  'regular_vet', 'emergency_contact_name', 'emergency_contact_phone',
];
const ALL_FIELDS = [...TEXT_FIELDS, 'home_lat', 'home_lng', 'emergency_consent'];

export default function Profile({ user, onSaved }) {
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordOk, setPasswordOk] = useState(false);

  useEffect(() => {
    supabase
      .from('profiles')
      .select(ALL_FIELDS.join(', '))
      .eq('id', user.id)
      .single()
      .then(({ data, error }) => {
        if (error) {
          setMessage(error.message);
          return;
        }
        const text = Object.fromEntries(TEXT_FIELDS.map((f) => [f, data[f] ?? '']));
        setForm({
          ...text,
          home_lat: data.home_lat,
          home_lng: data.home_lng,
          emergency_consent: data.emergency_consent,
        });
      });
  }, [user.id]);

  if (!form) return <p className={message ? 'error' : ''}>{message || 'Loading profile...'}</p>;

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
          home_lat: Number(pos.coords.latitude.toFixed(5)),
          home_lng: Number(pos.coords.longitude.toFixed(5)),
        }));
      },
      (err) => setMessage('Could not get your location: ' + err.message)
    );
  }

  function removeLocation() {
    setSaved(false);
    setForm({ ...form, home_lat: null, home_lng: null });
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setSaved(false);

    const update = Object.fromEntries(
      TEXT_FIELDS.map((f) => [f, form[f].trim() === '' ? null : form[f].trim()])
    );
    update.full_name = form.full_name.trim();   // this column cannot be empty
    update.home_lat = form.home_lat;
    update.home_lng = form.home_lng;
    update.emergency_consent = form.emergency_consent;

    const { error } = await supabase.from('profiles').update(update).eq('id', user.id);
    if (error) setMessage(error.message);
    else {
      setSaved(true);
      if (onSaved) onSaved(Boolean(form.address_line.trim() && form.city.trim()));
    }
    setSaving(false);
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordOk(false);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPasswordMessage(error.message);
    } else {
      setPasswordOk(true);
      setPasswordMessage('Password changed.');
      setNewPassword('');
    }
  }

  const complete = Boolean(form.address_line.trim() && form.city.trim());
  const hasLocation = form.home_lat !== null && form.home_lng !== null;

  return (
    <>
      <form onSubmit={save}>
        <h2>My profile</h2>
        <p className={complete ? 'ok' : 'error'}>
          {complete
            ? 'Profile complete. You can book appointments.'
            : 'Add your address and city to book normal appointments. Emergencies never need this.'}
        </p>
        <p className="muted">
          Privacy: vets and shelters only see your details when you have a booking with them.
        </p>

        <h3>Contact</h3>
        <input placeholder="Full name" value={form.full_name} onChange={change('full_name')} required />
        <input placeholder="Phone" value={form.phone} onChange={change('phone')} />
        <input placeholder="Second phone or WhatsApp (optional)" value={form.phone_2} onChange={change('phone_2')} />

        <h3>Home</h3>
        <input placeholder="Address" value={form.address_line} onChange={change('address_line')} />
        <input placeholder="City" value={form.city} onChange={change('city')} />
        <input placeholder="District (optional)" value={form.district} onChange={change('district')} />
        <button type="button" className="secondary" onClick={findLocation}>
          Use my current location
        </button>
        {hasLocation && (
          <p className="muted">
            Location set: {form.home_lat}, {form.home_lng} (press Save profile to keep it){' '}
            <button type="button" className="link" onClick={removeLocation}>Remove</button>
          </p>
        )}

        <h3>Emergency</h3>
        <input
          placeholder="Regular vet (optional)"
          value={form.regular_vet}
          onChange={change('regular_vet')}
        />
        <input
          placeholder="Emergency contact name (optional)"
          value={form.emergency_contact_name}
          onChange={change('emergency_contact_name')}
        />
        <input
          placeholder="Emergency contact phone (optional)"
          value={form.emergency_contact_phone}
          onChange={change('emergency_contact_phone')}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={form.emergency_consent}
            onChange={(e) => {
              setSaved(false);
              setForm({ ...form, emergency_consent: e.target.checked });
            }}
          />
          <span>In an emergency, I allow the vet to start urgent treatment for my pet before reaching me.</span>
        </label>

        <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
        {saved && <p className="ok">Saved.</p>}
        {message && <p className="error">{message}</p>}
      </form>

      <form onSubmit={changePassword}>
        <h3>Change password</h3>
        <input
          type="password"
          placeholder="New password (8+ characters)"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          minLength={8}
          required
        />
        <button type="submit">Change password</button>
        {passwordMessage && <p className={passwordOk ? 'ok' : 'error'}>{passwordMessage}</p>}
      </form>
    </>
  );
}