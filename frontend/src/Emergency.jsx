import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import VetMap from './VetMap';
import { distanceKm, formatKm } from './geo';

const WAIT_MS = 5 * 60 * 1000; // a clinic has 5 minutes to reply
const SUGGEST_MS = 2 * 60 * 1000; // after 2 minutes we suggest another clinic
const RECENT_MS = 2 * 60 * 60 * 1000; // an alert stays on screen for 2 hours
const PHONE_OK = /^[0-9+ ()-]{7,20}$/;

const ANIMALS = [
  { id: 'dog', label: 'Dog' },
  { id: 'cat', label: 'Cat' },
  { id: 'other', label: 'Other animal' },
];
const PROBLEMS = [
  { id: 'vehicle', label: 'Hit by a vehicle' },
  { id: 'bleeding', label: 'Bleeding' },
  { id: 'cannot_move', label: 'Cannot move' },
  { id: 'poisoned', label: 'Maybe poisoned' },
  { id: 'other', label: 'Something else' },
];
const REASONS = {
  closed: 'is closed right now',
  no_vet: 'has no vet available right now',
  cannot_treat: 'cannot treat this animal',
};

// The database only changes an alert to "no_response" when someone asks again,
// so the screen works it out from the time.
function effectiveStatus(request, now) {
  const age = now - new Date(request.created_at).getTime();
  return request.status === 'sent' && age > WAIT_MS ? 'no_response' : request.status;
}

function isShown(request, now, dismissedId) {
  if (!request || request.id === dismissedId) return false;
  if (request.status === 'cancelled') return false;
  return now - new Date(request.created_at).getTime() < RECENT_MS;
}

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share your location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function speciesToAnimal(species) {
  const s = (species || '').toLowerCase();
  return s === 'dog' || s === 'cat' ? s : 'other';
}

async function fetchLatest(userId) {
  const { data } = await supabase
    .from('emergency_requests')
    .select('id, clinic_id, status, decline_reason, created_at, lat, lng, eta_minutes')
    .eq('reporter_id', userId)
    .order('created_at', { ascending: false })
    .limit(1);
  return data && data[0] ? data[0] : null;
}

function FirstAid() {
  return (
    <details className="firstaid" open>
      <summary>While you wait: first aid for the animal</summary>
      <ul>
        <li>Stay calm and keep yourself safe. A hurt animal may bite, even a gentle one.</li>
        <li>Do not give food or water.</li>
        <li>Keep the animal still and warm. A towel or blanket helps, and a board or blanket can carry a large animal.</li>
        <li>Press a clean cloth on any bleeding. Do not pull out anything stuck in a wound.</li>
        <li>Move the animal only if it is in danger from traffic.</li>
      </ul>
    </details>
  );
}

// The whole emergency screen: details, nearby clinics, and the status of the alert.
// `user` is a signed-in owner or a guest (an anonymous account).
export function EmergencyFlow({ user, isGuest, onClose }) {
  const [loaded, setLoaded] = useState(false);
  const [latest, setLatest] = useState(null);
  const [clinic, setClinic] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedId, setDismissedId] = useState(null);
  const [view, setView] = useState(null); // null = decide from the latest alert, or 'details' / 'clinics'

  const [kind, setKind] = useState('stray');
  const [animal, setAnimal] = useState('');
  const [problems, setProblems] = useState([]);
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState('');
  const [pets, setPets] = useState([]);
  const [petId, setPetId] = useState('');
  const [home, setHome] = useState(null);

  const [me, setMe] = useState(null);
  const [locating, setLocating] = useState(false);
  const [vets, setVets] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadLatest = useCallback(async () => {
    setLatest(await fetchLatest(user.id));
    setLoaded(true);
  }, [user.id]);

  useEffect(() => {
    loadLatest();
  }, [loadLatest]);

  // Owners: fill in the phone number and pets from their profile.
  useEffect(() => {
    if (isGuest) return;
    supabase
      .from('profiles')
      .select('phone, home_lat, home_lng')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (!data) return;
        setPhone((p) => p || data.phone || '');
        if (data.home_lat != null && data.home_lng != null) setHome({ lat: data.home_lat, lng: data.home_lng });
      });
    supabase
      .from('pets')
      .select('id, name, species')
      .is('deleted_at', null)
      .order('name')
      .then(({ data }) => {
        setPets(data || []);
        if (data && data[0]) setPetId(String(data[0].id));
      });
  }, [isGuest, user.id]);

  const clinicId = latest?.clinic_id;
  useEffect(() => {
    if (!clinicId) {
      setClinic(null);
      return;
    }
    supabase
      .from('public_vets')
      .select('name, phone, lat, lng, address_line, city')
      .eq('id', clinicId)
      .single()
      .then(({ data }) => setClinic(data));
  }, [clinicId]);

  const status = latest ? effectiveStatus(latest, now) : null;
  const waiting = status === 'sent';

  // While an alert is waiting: tick the countdown every second, ask the database every 5 seconds.
  useEffect(() => {
    if (!waiting) return undefined;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(loadLatest, 5000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [waiting, loadLatest]);

  const detailsReady =
    PHONE_OK.test(phone.trim()) && (kind === 'own_pet' ? Boolean(petId) : Boolean(animal));
  const chosenAnimal = kind === 'own_pet'
    ? speciesToAnimal(pets.find((p) => String(p.id) === petId)?.species)
    : animal;

  async function findLocation() {
    setLocating(true);
    try {
      const pos = await getPosition();
      setMe({ ...pos, label: 'your current location' });
    } catch {
      if (home) setMe({ ...home, label: 'your saved home location' });
      else setError('We could not find your location. Tap the map to show where you are.');
    }
    setLocating(false);
  }

  async function showClinics() {
    setError('');
    setView('clinics');
    if (!vets) {
      const { data } = await supabase
        .from('public_vets')
        .select('id, name, address_line, city, phone, lat, lng, accepts_emergency, treats_strays');
      setVets(data || []);
    }
    if (!me) findLocation();
  }

  const candidates = (vets || [])
    .filter((v) => v.accepts_emergency && v.lat != null && v.lng != null)
    .filter((v) => kind === 'own_pet' || v.treats_strays !== false)
    .map((v) => ({ ...v, km: me ? distanceKm(me.lat, me.lng, v.lat, v.lng) : null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
    .slice(0, 8);

  async function alertClinic(id) {
    if (!me) return;
    setBusy(true);
    setError('');
    const { error: err } = await supabase.rpc('send_emergency', {
      p_clinic_id: id,
      p_kind: kind,
      p_animal: chosenAnimal,
      p_problems: problems,
      p_note: note.trim() || null,
      p_phone: phone.trim(),
      p_lat: me.lat,
      p_lng: me.lng,
      p_pet_id: kind === 'own_pet' ? Number(petId) : null,
    });
    if (err) {
      setError(err.message);
    } else {
      setView(null);
      setNow(() => Date.now());
      await loadLatest();
    }
    setBusy(false);
  }

  async function cancel() {
    setBusy(true);
    await supabase.rpc('cancel_emergency', { p_id: latest.id });
    await loadLatest();
    setBusy(false);
  }

  async function onMyWay() {
    setBusy(true);
    const km = clinic?.lat != null ? distanceKm(latest.lat, latest.lng, clinic.lat, clinic.lng) : 5;
    const minutes = Math.max(1, Math.ceil((km / 30) * 60)); // about 30 km/h in town traffic
    await supabase.rpc('on_my_way', { p_id: latest.id, p_minutes: minutes });
    await loadLatest();
    setBusy(false);
  }

  function dismiss() {
    setDismissedId(latest.id);
    setView(null);
    if (onClose) onClose(latest.id);
  }

  function chooseAnother() {
    setError('');
    if (detailsReady) showClinics();
    else setView('details');
  }

  function toggleProblem(id) {
    setProblems((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }

  if (!loaded) return <p>Loading...</p>;

  const clinicName = clinic?.name || 'the clinic';
  const screen = view || (isShown(latest, now, dismissedId) ? 'status' : 'details');

  // ---------- Screen 1: quick details ----------
  if (screen === 'details') {
    return (
      <section className="emerg-panel">
        <h2>Report an emergency</h2>
        <p className="muted">Three quick answers, then you choose a nearby clinic.</p>

        {!isGuest && (
          <div className="mode" role="radiogroup" aria-label="Which animal?">
            <button type="button" role="radio" aria-checked={kind === 'stray'}
              className={kind === 'stray' ? 'on' : ''} onClick={() => setKind('stray')}>
              Stray or found animal
            </button>
            <button type="button" role="radio" aria-checked={kind === 'own_pet'}
              className={kind === 'own_pet' ? 'on' : ''} onClick={() => setKind('own_pet')}
              disabled={pets.length === 0}>
              My pet
            </button>
          </div>
        )}

        {kind === 'own_pet' ? (
          <label className="field">
            <span>Which pet?</span>
            <select value={petId} onChange={(e) => setPetId(e.target.value)}>
              {pets.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.species})</option>
              ))}
            </select>
          </label>
        ) : (
          <div className="field">
            <span>What animal is it?</span>
            <div className="big-choices">
              {ANIMALS.map((a) => (
                <button key={a.id} type="button" aria-pressed={animal === a.id}
                  className={'big-choice' + (animal === a.id ? ' on' : '')}
                  onClick={() => setAnimal(a.id)}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <span>What is wrong? (optional)</span>
          <div className="chips">
            {PROBLEMS.map((p) => (
              <button key={p.id} type="button" aria-pressed={problems.includes(p.id)}
                className={'chip' + (problems.includes(p.id) ? ' on' : '')}
                onClick={() => toggleProblem(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Your phone number (so the clinic can call you)</span>
          <input type="tel" inputMode="tel" autoComplete="tel" placeholder="07X XXX XXXX"
            value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>

        <label className="field">
          <span>Anything else? (optional)</span>
          <input maxLength={300} placeholder="For example: brown dog, near the bus stand"
            value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {error && <p className="error">{error}</p>}
        <div className="emerg-actions">
          <button type="button" className="danger" onClick={showClinics} disabled={!detailsReady}>
            Show nearby clinics
          </button>
          {!isGuest && onClose && (
            <button type="button" className="secondary" onClick={() => onClose(null)}>Not now</button>
          )}
        </div>
      </section>
    );
  }

  // ---------- Screen 2: choose a clinic ----------
  if (screen === 'clinics') {
    return (
      <section className="emerg-panel">
        <h2>Choose a clinic to alert</h2>
        <p className="muted">
          {me
            ? 'Distance from ' + me.label + '. Is it wrong? Tap the map where you are.'
            : locating ? 'Finding your location...' : 'Tap the map where you are.'}
        </p>
        <VetMap
          clinics={candidates}
          me={me}
          radiusKm={null}
          onPick={(lat, lng) => {
            setError('');
            setMe({ lat, lng, label: 'the spot you picked' });
          }}
        />
        {error && <p className="error">{error}</p>}
        {vets && me && candidates.length === 0 && (
          <div className="empty">
            <p>
              No clinic that takes {kind === 'stray' ? 'stray animals in ' : ''}emergencies has shared
              its location yet. Please call a vet or an animal rescue group directly.
            </p>
          </div>
        )}
        <div className="vet-list">
          {candidates.map((v, i) => (
            <article key={v.id} className="vet-card">
              <div className="vet-head">
                <h3>{v.name}</h3>
                {i === 0 && <span className="badge-quiet">Nearest</span>}
              </div>
              {v.km != null && <p className="vet-distance">{formatKm(v.km)} away</p>}
              <p className="muted">{[v.address_line, v.city].filter(Boolean).join(', ')}</p>
              <div className="vet-actions">
                {v.phone && <a className="vet-phone" href={'tel:' + v.phone}>{v.phone}</a>}
                <button type="button" className="danger small" onClick={() => alertClinic(v.id)}
                  disabled={busy || !me}>
                  {busy ? 'Sending...' : 'Alert this clinic'}
                </button>
              </div>
            </article>
          ))}
        </div>
        <div className="emerg-actions">
          <button type="button" className="secondary" onClick={() => setView('details')}>Back</button>
        </div>
      </section>
    );
  }

  // ---------- Screen 3: what happened to the alert ----------
  if (status === 'sent') {
    const left = WAIT_MS - (now - new Date(latest.created_at).getTime());
    const slow = now - new Date(latest.created_at).getTime() > SUGGEST_MS;
    return (
      <section className="emerg-panel waiting">
        <h2>Alert sent to {clinicName}</h2>
        <p>
          {slow
            ? 'No reply yet. Try another clinic, or call them.'
            : 'Waiting for the clinic to reply. They have ' + formatClock(left) + ' left.'}
        </p>
        {clinic?.phone && (
          <p>Call now if it is urgent: <a href={'tel:' + clinic.phone}>{clinic.phone}</a></p>
        )}
        <div className="emerg-actions">
          <button type="button" className={slow ? 'danger' : 'secondary'} onClick={chooseAnother}>
            Choose another clinic
          </button>
          <button type="button" className="link" onClick={cancel} disabled={busy}>Cancel alert</button>
        </div>
        <FirstAid />
      </section>
    );
  }

  if (status === 'accepted') {
    return (
      <section className="emerg-panel accepted">
        <h2>{clinicName} is getting ready for you</h2>
        <p>Take the animal there now.</p>
        {clinic && (clinic.address_line || clinic.city) && (
          <p className="muted">{[clinic.address_line, clinic.city].filter(Boolean).join(', ')}</p>
        )}
        <div className="emerg-actions">
          {clinic?.lat != null && (
            <a className="btn-link"
              href={'https://www.google.com/maps/dir/?api=1&destination=' + clinic.lat + ',' + clinic.lng}
              target="_blank" rel="noopener noreferrer">
              Get directions
            </a>
          )}
          {clinic?.phone && <a className="btn-link secondary" href={'tel:' + clinic.phone}>Call {clinic.phone}</a>}
        </div>
        {latest.eta_minutes ? (
          <p className="ok">The clinic knows you are coming, in about {latest.eta_minutes} min.</p>
        ) : (
          <div className="emerg-actions">
            <button type="button" onClick={onMyWay} disabled={busy}>I am on my way</button>
          </div>
        )}
        <FirstAid />
        <div className="emerg-actions">
          <button type="button" className="link" onClick={dismiss}>Close</button>
        </div>
      </section>
    );
  }

  // declined or no reply
  return (
    <section className="emerg-panel failed">
      <h2>
        {status === 'declined'
          ? clinicName + ' ' + (REASONS[latest.decline_reason] || 'cannot take this case right now')
          : clinicName + ' has not replied'}
      </h2>
      <p>You can alert another nearby clinic.</p>
      <div className="emerg-actions">
        <button type="button" className="danger" onClick={chooseAnother}>Choose another clinic</button>
        <button type="button" className="link" onClick={dismiss}>Close</button>
      </div>
    </section>
  );
}

// The big red card on the owner's home page.
export default function EmergencyCard({ user }) {
  const [open, setOpen] = useState(false);
  const [latest, setLatest] = useState(null);
  const [hiddenId, setHiddenId] = useState(null);

  useEffect(() => {
    fetchLatest(user.id).then(setLatest);
  }, [user.id]);

  const [loadedAt] = useState(() => Date.now());
  const active = isShown(latest, loadedAt, hiddenId);

  if (open || active) {
    return (
      <EmergencyFlow
        user={user}
        isGuest={false}
        onClose={(id) => {
          setOpen(false);
          if (id) setHiddenId(id);
        }}
      />
    );
  }

  return (
    <section className="sos">
      <div className="sos-pulse" aria-hidden="true">
        <span className="sos-ring" />
        <span className="sos-ring" />
        <span className="sos-ring" />
        <div className="sos-core">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" />
          </svg>
        </div>
      </div>
      <div className="sos-text">
        <h2>Is an animal hurt?</h2>
        <p>Your pet or a stray you found. Pick a nearby clinic and it gets an alert at once.</p>
      </div>
      <div className="sos-action">
        <button type="button" onClick={() => setOpen(true)}>Get emergency help</button>
        <p className="sos-note">Only for real emergencies</p>
      </div>
    </section>
  );
}

// What a guest (no account) sees after tapping "Get emergency help" on the sign-in page.
export function GuestEmergency({ user, onLeave }) {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">PetCare emergency</div>
          <button type="button" className="secondary small" onClick={onLeave}>Leave</button>
        </div>
      </header>
      <main className="page">
        <EmergencyFlow user={user} isGuest />
      </main>
    </div>
  );
}
