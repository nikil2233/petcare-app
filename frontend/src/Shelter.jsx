import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import VetMap from './VetMap';
import { ANIMAL_LABELS, FACILITY_OPTIONS } from './shelterText';

const TEXT_FIELDS = ['name', 'description', 'address_line', 'city', 'district', 'phone', 'opening_hours'];
const ALL_FIELDS = [...TEXT_FIELDS, 'lat', 'lng', 'capacity', 'price_per_day', 'animals', 'facilities', 'photos'];
const MAX_PHOTOS = 8;

function toggle(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

// The path of a photo inside the storage bucket, or null for photos kept elsewhere.
function storagePath(url) {
  const marker = '/shelter-photos/';
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURIComponent(url.slice(at + marker.length));
}

export default function Shelter({ user }) {
  const [form, setForm] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [message, setMessage] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    supabase
      .from('shelters')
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
          capacity: data.capacity ?? '',
          price_per_day: data.price_per_day ?? '',
          animals: data.animals ?? [],
          facilities: data.facilities ?? [],
        });
        setPhotos(data.photos ?? []);
      });
  }, [user.id]);

  const pinLat = form ? form.lat : null;
  const pinLng = form ? form.lng : null;
  const pinName = form ? form.name : '';
  const pinCity = form ? form.city : '';
  const pin = useMemo(
    () => (pinLat != null && pinLng != null
      ? [{ id: 'mine', name: pinName || 'Your shelter', city: pinCity, lat: pinLat, lng: pinLng }]
      : []),
    [pinLat, pinLng, pinName, pinCity],
  );

  if (!form) return <p className={message ? 'error' : ''}>{message || 'Loading shelter...'}</p>;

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
      (err) => setMessage('Could not get your location: ' + err.message),
    );
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setSaved(false);

    const update = Object.fromEntries(
      TEXT_FIELDS.map((f) => [f, form[f].trim() === '' ? null : form[f].trim()]),
    );
    update.name = form.name.trim();
    update.lat = form.lat;
    update.lng = form.lng;
    update.capacity = form.capacity === '' ? null : Number(form.capacity);
    update.price_per_day = form.price_per_day === '' ? null : Number(form.price_per_day);
    update.animals = form.animals;
    update.facilities = form.facilities;

    const { error } = await supabase.from('shelters').update(update).eq('owner_id', user.id);
    if (error) setMessage(error.message);
    else setSaved(true);
    setSaving(false);
  }

  async function savePhotos(next) {
    const { error } = await supabase.from('shelters').update({ photos: next }).eq('owner_id', user.id);
    if (error) {
      setPhotoMessage(error.message);
      return false;
    }
    setPhotos(next);
    return true;
  }

  async function addPhotos(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;
    setPhotoMessage('');
    if (photos.length + files.length > MAX_PHOTOS) {
      setPhotoMessage('You can add up to ' + MAX_PHOTOS + ' photos.');
      return;
    }
    setUploading(true);
    const added = [];
    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setPhotoMessage('Only JPG, PNG or WebP photos are allowed.');
        continue;
      }
      if (file.size > 3 * 1024 * 1024) {
        setPhotoMessage('Each photo must be smaller than 3 MB.');
        continue;
      }
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = user.id + '/' + crypto.randomUUID() + '.' + ext;
      const { error } = await supabase.storage.from('shelter-photos').upload(path, file);
      if (error) {
        setPhotoMessage(error.message);
        continue;
      }
      added.push(supabase.storage.from('shelter-photos').getPublicUrl(path).data.publicUrl);
    }
    if (added.length > 0) await savePhotos([...photos, ...added]);
    setUploading(false);
  }

  async function removePhoto(url) {
    setPhotoMessage('');
    const ok = await savePhotos(photos.filter((p) => p !== url));
    const path = storagePath(url);
    if (ok && path) await supabase.storage.from('shelter-photos').remove([path]);
  }

  const hasLocation = form.lat !== null && form.lng !== null;

  return (
    <div>
      <form onSubmit={save}>
        <h2>My shelter</h2>
        <p className="muted">Owners see this when they look for a place to board their pet.</p>
        {!hasLocation && (
          <p className="error">Add your shelter location so owners near you can find it.</p>
        )}

        <input placeholder="Shelter name" value={form.name} onChange={change('name')} required />
        <input placeholder="Shelter phone" value={form.phone} onChange={change('phone')} />
        <input placeholder="Address" value={form.address_line} onChange={change('address_line')} />
        <input placeholder="City" value={form.city} onChange={change('city')} />
        <input placeholder="District (optional)" value={form.district} onChange={change('district')} />
        <textarea
          placeholder="Tell owners about your shelter: how animals are looked after, staff, rules"
          rows={4}
          value={form.description}
          onChange={change('description')}
        />
        <input placeholder="Opening hours, for example 8 am to 6 pm every day"
          value={form.opening_hours} onChange={change('opening_hours')} />

        <div className="two-fields">
          <label>
            <span className="muted">How many animals can you take?</span>
            <input type="number" min="0" max="9999" value={form.capacity} onChange={change('capacity')} />
          </label>
          <label>
            <span className="muted">Price per animal per day (Rs.)</span>
            <input type="number" min="0" max="1000000" value={form.price_per_day} onChange={change('price_per_day')} />
          </label>
        </div>

        <fieldset className="check-group">
          <legend>Which animals do you take?</legend>
          {Object.entries(ANIMAL_LABELS).map(([value, label]) => (
            <label className="check" key={value}>
              <input type="checkbox" checked={form.animals.includes(value)}
                onChange={() => { setSaved(false); setForm({ ...form, animals: toggle(form.animals, value) }); }} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="check-group">
          <legend>What do you offer?</legend>
          {FACILITY_OPTIONS.map((value) => (
            <label className="check" key={value}>
              <input type="checkbox" checked={form.facilities.includes(value)}
                onChange={() => { setSaved(false); setForm({ ...form, facilities: toggle(form.facilities, value) }); }} />
              <span>{value}</span>
            </label>
          ))}
        </fieldset>

        <button type="button" className="secondary" onClick={findLocation}>
          Use my current location (stand inside the shelter)
        </button>
        <p className="muted">
          {hasLocation
            ? 'Location set. Press Save shelter to keep it. Not exact? Tap the map on your shelter.'
            : 'Or tap the map exactly where your shelter is.'}
        </p>
        <VetMap
          kind="shelter"
          clinics={pin}
          me={null}
          radiusKm={null}
          onPick={(lat, lng) => {
            setSaved(false);
            setForm((f) => ({ ...f, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) }));
          }}
        />

        <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save shelter'}</button>
        {saved && <p className="ok">Saved.</p>}
        {message && <p className="error">{message}</p>}
      </form>

      <h3>Photos of your boarding area</h3>
      <p className="muted">
        Show owners where their pet will stay. Up to {MAX_PHOTOS} photos, JPG, PNG or WebP, 3 MB each.
        Photos are saved as soon as they upload.
      </p>
      <div className="photo-grid">
        {photos.map((url) => (
          <div className="photo-tile" key={url}>
            <img src={url} alt="Boarding area" />
            <button type="button" className="secondary small" onClick={() => removePhoto(url)}>Remove</button>
          </div>
        ))}
      </div>
      {photos.length < MAX_PHOTOS && (
        <label className="upload-btn">
          {uploading ? 'Uploading...' : 'Add photos'}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple
            onChange={addPhotos} disabled={uploading} />
        </label>
      )}
      {photoMessage && <p className="error">{photoMessage}</p>}
    </div>
  );
}
