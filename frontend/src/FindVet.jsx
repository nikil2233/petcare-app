import { openStatus } from './hours';
import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import VetMap from './VetMap';
import BookVet from './BookVet';

// Straight-line distance in km between two points on Earth (haversine formula).
function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function formatKm(km) {
  return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km';
}

// `user` is optional: guests have no account, so they only get the "use my location" option.
export default function FindVet({ user }) {
  const [vets, setVets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [mode, setMode] = useState('all'); // 'all' or 'near'
  const [radius, setRadius] = useState(5); // km, used by 'near'
  const [me, setMe] = useState(null); // { lat, lng, label }
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [home, setHome] = useState(null); // saved home location of a logged-in owner
  const [booking, setBooking] = useState(null); // the clinic being booked
  const [booked, setBooked] = useState('');
  const [favId, setFavId] = useState(null); // the owner's favourite clinic

  useEffect(() => {
    supabase
      .from('public_vets')
      .select('id, name, description, address_line, city, district, phone, lat, lng, accepts_emergency, opening_hours')
      .order('name')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setVets(data);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('home_lat, home_lng, favorite_clinic_id')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (data) setFavId(data.favorite_clinic_id);
        if (data && data.home_lat != null && data.home_lng != null) {
          setHome({ lat: data.home_lat, lng: data.home_lng });
        }
      });
  }, [user]);

  async function toggleFavorite(clinicId) {
    const next = favId === clinicId ? null : clinicId;
    const { error: err } = await supabase.rpc('set_favorite_clinic', { p_clinic_id: next });
    if (err) setError(err.message);
    else setFavId(next);
  }

  function chooseMode(next) {
    setMode(next);
    if (next === 'near' && !me) locate();
  }

  function locate() {
    setLocError('');
    if (!navigator.geolocation) {
      setLocError('This browser cannot share your location.');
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

  const text = search.trim().toLowerCase();
  const matching = vets
    .filter((v) => {
      if (emergencyOnly && !v.accepts_emergency) return false;
      if (!text) return true;
      return [v.name, v.city, v.district, v.address_line]
        .filter(Boolean)
        .some((part) => part.toLowerCase().includes(text));
    })
    .map((v) => ({
      ...v,
      located: v.lat != null && v.lng != null,
      km: me && v.lat != null && v.lng != null ? distanceKm(me.lat, me.lng, v.lat, v.lng) : null,
    }));

  let shown;
  if (mode === 'near') {
    // Only clinics inside the chosen radius, closest first.
    shown = matching
      .filter((v) => v.located && me && v.km <= radius)
      .sort((a, b) => a.km - b.km);
  } else {
    shown = [...matching].sort((a, b) => a.name.localeCompare(b.name));
  }
  const mapClinics = shown.filter((v) => v.located);
  const unlocated = mode === 'all' ? matching.filter((v) => !v.located).length : 0;

  return (
    <section>
      <h2>Find a vet</h2>
      <p className="muted">Clinics run by vets we have checked and approved.</p>

      <div className="mode" role="radiogroup" aria-label="What do you want to see?">
        <button type="button" role="radio" aria-checked={mode === 'all'}
          className={mode === 'all' ? 'on' : ''} onClick={() => chooseMode('all')}>
          All clinics
        </button>
        <button type="button" role="radio" aria-checked={mode === 'near'}
          className={mode === 'near' ? 'on' : ''} onClick={() => chooseMode('near')}>
          Nearest to me
        </button>
      </div>

      {mode === 'near' && (
        <div className="near-box">
          <div>
            <strong>
              {locating ? 'Finding your location...' : me ? 'Clinics within ' + radius + ' km' : 'We need your location'}
            </strong>
            <p className="muted">
              {me
                ? 'Measured from ' + me.label + '. Tap the map to move your spot.'
                : 'We compare it with the location each clinic has saved.'}
            </p>
          </div>
          <div className="near-actions">
            <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}
              aria-label="Distance">
              {[1, 2, 5, 10, 20, 50].map((km) => (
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

      <div className="filters">
        <input
          type="search"
          placeholder="Search by clinic name or town"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search clinics"
        />
        <button
          type="button"
          className={'chip' + (emergencyOnly ? ' on' : '')}
          aria-pressed={emergencyOnly}
          onClick={() => setEmergencyOnly(!emergencyOnly)}
        >
          Takes emergencies
        </button>
      </div>

      {booked && <p className="ok">Request sent to {booked}. You can follow it in My bookings.</p>}

      {loading && <p>Loading clinics...</p>}
      {error && <p className="error">{error}</p>}

      {!loading && !error && (
        <>
          <VetMap
            clinics={mapClinics}
            me={me}
            radiusKm={mode === 'near' && me ? radius : null}
            onPick={mode === 'near'
              ? (lat, lng) => { setLocError(''); setMe({ lat, lng, label: 'the spot you picked on the map' }); }
              : undefined}
          />
          <p className="map-key">
            <span className="dot"></span> Clinic
            <span className="dot emerg"></span> Takes emergencies
            <span className="dot me"></span> You
          </p>
        </>
      )}

      {!loading && !error && mode === 'near' && me && shown.length === 0 && (
        <div className="empty">
          <p>No clinic within {radius} km of you. Try a bigger distance, or tap the map if your spot is wrong.</p>
        </div>
      )}
      {!loading && !error && mode === 'all' && shown.length === 0 && (
        <div className="empty">
          <p>{vets.length === 0 ? 'No clinics have joined yet.' : 'No clinic matches your search.'}</p>
        </div>
      )}

      <div className="vet-list">
        {shown.map((v) => {
          const place = [v.address_line, v.city, v.district].filter(Boolean).join(', ');
          return (
            <article key={v.id} className="vet-card">
              <div className="vet-head">
                <h3>{v.name}</h3>
                {v.id === favId && <span className="badge-quiet">★ Your favourite</span>}
                {v.accepts_emergency && <span className="badge-sos">Emergency</span>}
              </div>
              {v.km != null && <p className="vet-distance">{formatKm(v.km)} away</p>}
              {(() => {
                const st = openStatus(v.opening_hours);
                return st && <p className={st.open ? 'open-now' : 'closed-now'}>{st.text}</p>;
              })()}
              {place && <p className="muted">{place}</p>}
              {v.description && <p>{v.description}</p>}
              <div className="vet-actions">
                {v.phone && <a className="vet-phone" href={'tel:' + v.phone}>{v.phone}</a>}
                {user ? (
                  <>
                    <button type="button" className="small" onClick={() => { setBooked(''); setBooking(v); }}>
                      Book appointment
                    </button>
                    <button type="button" className="secondary small" aria-pressed={v.id === favId}
                      onClick={() => toggleFavorite(v.id)}>
                      {v.id === favId ? 'Remove favourite' : '☆ Make favourite'}
                    </button>
                  </>
                ) : (
                  <span className="muted">Sign in to book</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {unlocated > 0 && (
        <p className="muted">
          {unlocated} {unlocated === 1 ? 'clinic has' : 'clinics have'} not saved a location yet, so{' '}
          {unlocated === 1 ? 'it is' : 'they are'} listed but not on the map.
        </p>
      )}
      {booking && user && (
        <BookVet clinic={booking} user={user} onClose={() => setBooking(null)}
          onBooked={(name) => { setBooking(null); setBooked(name); }} />
      )}
    </section>
  );
}
