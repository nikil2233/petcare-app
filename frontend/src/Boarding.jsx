import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import VetMap from './VetMap';
import BoardShelter from './BoardShelter';
import { distanceKm, formatKm } from './geo';
import { ANIMAL_LABELS, price } from './shelterText';

function Gallery({ photos, name }) {
  const [index, setIndex] = useState(0);
  const [broken, setBroken] = useState({});
  const usable = photos.filter((url) => !broken[url]);
  if (usable.length === 0) {
    return <div className="gallery-empty">This shelter has not added photos yet.</div>;
  }
  const current = usable[Math.min(index, usable.length - 1)];
  function markBroken(url) {
    setBroken((b) => ({ ...b, [url]: true }));
  }
  return (
    <div className="gallery">
      <img className="gallery-main" src={current} alt={'Boarding area at ' + name}
        onError={() => markBroken(current)} />
      {usable.length > 1 && (
        <div className="gallery-thumbs">
          {usable.map((url, i) => (
            <button type="button" key={url} aria-label={'Show photo ' + (i + 1)}
              className={url === current ? 'on' : ''} onClick={() => setIndex(i)}>
              <img src={url} alt="" onError={() => markBroken(url)} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ShelterDetail({ shelter, signedIn, onRequest, onClose }) {
  const place = [shelter.address_line, shelter.city, shelter.district].filter(Boolean).join(', ');
  const animals = (shelter.animals || []).map((a) => ANIMAL_LABELS[a] || a);
  return (
    <article className="shelter-detail" aria-live="polite">
      <div className="detail-head">
        <div>
          <h3>{shelter.name}</h3>
          {shelter.km != null && <p className="vet-distance">{formatKm(shelter.km)} away</p>}
          {place && <p className="muted">{place}</p>}
        </div>
        <button type="button" className="secondary small" onClick={onClose}>Close</button>
      </div>

      <Gallery key={shelter.id} photos={shelter.photos || []} name={shelter.name} />

      {shelter.description && <p>{shelter.description}</p>}

      <dl className="facts">
        <div><dt>Price</dt><dd>{price(shelter.price_per_day)}</dd></div>
        <div><dt>Space for</dt><dd>{shelter.capacity != null ? shelter.capacity + ' animals' : 'Ask the shelter'}</dd></div>
        <div><dt>Takes</dt><dd>{animals.length ? animals.join(', ') : 'Ask the shelter'}</dd></div>
        <div><dt>Open</dt><dd>{shelter.opening_hours || 'Ask the shelter'}</dd></div>
      </dl>

      {shelter.facilities && shelter.facilities.length > 0 && (
        <>
          <h4>What they offer</h4>
          <ul className="chip-list">
            {shelter.facilities.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </>
      )}

      <div className="vet-actions">
        {shelter.phone && <a className="vet-phone" href={'tel:' + shelter.phone}>{shelter.phone}</a>}
        {shelter.lat != null && (
          <a className="vet-phone"
            href={'https://www.google.com/maps/dir/?api=1&destination=' + shelter.lat + ',' + shelter.lng}
            target="_blank" rel="noopener noreferrer">
            Get directions
          </a>
        )}
        {signedIn ? (
          <button type="button" className="small" onClick={onRequest}>Request boarding</button>
        ) : (
          <span className="muted">Sign in to request boarding</span>
        )}
      </div>
    </article>
  );
}

export default function Boarding({ user }) {
  const [shelters, setShelters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('near'); // 'near' or 'all'
  const [radius, setRadius] = useState(5);
  const [me, setMe] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [home, setHome] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [requesting, setRequesting] = useState(null);
  const [requested, setRequested] = useState('');

  useEffect(() => {
    supabase
      .from('public_shelters')
      .select('id, name, description, address_line, city, district, phone, lat, lng, capacity, price_per_day, animals, facilities, opening_hours, photos')
      .order('name')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setShelters(data);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('home_lat, home_lng')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (data && data.home_lat != null && data.home_lng != null) {
          setHome({ lat: data.home_lat, lng: data.home_lng });
        }
      });
  }, [user]);

  function locate() {
    setLocError('');
    if (!navigator.geolocation) {
      setLocError('This browser cannot share your location. Tap the map to show where you are.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'your current location' });
        setLocating(false);
      },
      () => {
        setLocError('We could not get your location. Allow location access in the browser, or tap the map to show where you are.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // Ask for the location once when the page opens.
  useEffect(() => {
    locate();
  }, []);

  const withDistance = shelters.map((s) => ({
    ...s,
    located: s.lat != null && s.lng != null,
    km: me && s.lat != null && s.lng != null ? distanceKm(me.lat, me.lng, s.lat, s.lng) : null,
  }));

  let shown;
  if (mode === 'near') {
    shown = withDistance.filter((s) => s.located && me && s.km <= radius).sort((a, b) => a.km - b.km);
  } else {
    shown = [...withDistance].sort((a, b) => a.name.localeCompare(b.name));
  }
  const mapShelters = shown.filter((s) => s.located);
  const selected = shown.find((s) => s.id === selectedId) || null;
  const unlocated = mode === 'all' ? withDistance.filter((s) => !s.located).length : 0;

  function pickSpot(lat, lng) {
    setLocError('');
    setMe({ lat, lng, label: 'the spot you picked on the map' });
  }

  return (
    <section className="boarding">
      <div className="board-hero">
        <h2>Boarding</h2>
        <p>
          Going away for a few days? Leave your pet with a shelter that an admin has checked.
          This page shows the shelters close to you on a map. Tap a shelter to see its photos
          of the boarding area, the daily price, how much space it has, which animals it takes
          and how to reach it.
        </p>
        <ol className="how-steps">
          <li><strong>Find</strong><span>See shelters within your distance.</span></li>
          <li><strong>Look</strong><span>Tap a pin to see photos and details.</span></li>
          <li><strong>Contact</strong><span>Call the shelter or get directions.</span></li>
        </ol>
      </div>

      <div className="mode" role="radiogroup" aria-label="Which shelters?">
        <button type="button" role="radio" aria-checked={mode === 'near'}
          className={mode === 'near' ? 'on' : ''} onClick={() => setMode('near')}>
          Near me
        </button>
        <button type="button" role="radio" aria-checked={mode === 'all'}
          className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>
          All shelters
        </button>
      </div>

      {mode === 'near' && (
        <div className="near-box">
          <div>
            <strong>
              {locating ? 'Finding your location...' : me ? 'Shelters within ' + radius + ' km' : 'We need your location'}
            </strong>
            <p className="muted">
              {me
                ? 'Measured from ' + me.label + '. Tap the map to move your spot.'
                : 'We compare it with the location each shelter has saved.'}
            </p>
          </div>
          <div className="near-actions">
            <select value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Distance">
              {[1, 2, 5, 10, 20, 50, 100, 150].map((km) => (
                <option key={km} value={km}>Within {km} km</option>
              ))}
            </select>
            <button type="button" className="small" onClick={locate} disabled={locating}>
              {me ? 'Update my location' : 'Use my location'}
            </button>
            {home && (
              <button type="button" className="secondary small"
                onClick={() => setMe({ ...home, label: 'your saved home location' })}>
                Use my home
              </button>
            )}
          </div>
        </div>
      )}
      {locError && mode === 'near' && <p className="error">{locError}</p>}

      {loading && <p>Loading shelters...</p>}
      {error && <p className="error">{error}</p>}

      {!loading && !error && (
        <>
          <VetMap
            kind="shelter"
            clinics={mapShelters}
            me={me}
            radiusKm={mode === 'near' && me ? radius : null}
            onPick={mode === 'near' ? pickSpot : undefined}
            onSelect={(s) => setSelectedId(s.id)}
            selectedId={selectedId}
          />
          <p className="map-key">
            <span className="dot shelter"></span> Shelter
            <span className="dot me"></span> You
          </p>
        </>
      )}

      {requested && <p className="ok">Request sent to {requested}. You can follow it in My bookings.</p>}
      {selected && (
        <ShelterDetail shelter={selected} signedIn={Boolean(user)}
          onRequest={() => { setRequested(''); setRequesting(selected); }}
          onClose={() => setSelectedId(null)} />
      )}
      {requesting && user && (
        <BoardShelter shelter={requesting} user={user} onClose={() => setRequesting(null)}
          onBooked={(name) => { setRequesting(null); setRequested(name); }} />
      )}

      {!loading && !error && mode === 'near' && me && shown.length === 0 && (
        <div className="empty">
          <p>No shelter within {radius} km of you. Try a bigger distance, or tap the map if your spot is wrong.</p>
        </div>
      )}
      {!loading && !error && mode === 'all' && shown.length === 0 && (
        <div className="empty"><p>No shelters have joined yet.</p></div>
      )}

      {!selected && shown.length > 0 && <p className="muted">Tap a pin on the map, or a shelter below, to see its photos and details.</p>}

      <div className="vet-list">
        {shown.map((s) => {
          const place = [s.city, s.district].filter(Boolean).join(', ');
          return (
            <article key={s.id} className={'vet-card pickable' + (s.id === selectedId ? ' selected' : '')}>
              <div className="vet-head">
                <h3>{s.name}</h3>
              </div>
              {s.km != null && <p className="vet-distance">{formatKm(s.km)} away</p>}
              {place && <p className="muted">{place}</p>}
              <p className="muted">{price(s.price_per_day)}</p>
              <div className="vet-actions">
                <button type="button" className="small" onClick={() => setSelectedId(s.id)}>
                  See photos and details
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {unlocated > 0 && (
        <p className="muted">
          {unlocated} {unlocated === 1 ? 'shelter has' : 'shelters have'} not saved a location yet, so{' '}
          {unlocated === 1 ? 'it is' : 'they are'} listed but not on the map.
        </p>
      )}
    </section>
  );
}
