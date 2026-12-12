import { useState } from 'react';
import { supabase } from './lib/supabase';
import './auth.css';

const ROLES = [
  { id: 'owner', title: 'Pet owner', text: 'Book vets, board your pet and shop.', icon: 'paw' },
  { id: 'vet', title: 'Vet', text: 'Run your clinic and take bookings.', icon: 'vet' },
  { id: 'shelter', title: 'Shelter', text: 'Offer boarding for pets.', icon: 'shelter' },
  { id: 'seller', title: 'Seller', text: 'Sell pet food and medicine.', icon: 'bag' },
];

const SPECIES = ['Dog', 'Cat', 'Bird', 'Rabbit', 'Other'];

const emptyAccount = {
  full_name: '', email: '', password: '', phone: '', city: '',
  business_name: '', license_number: '', capacity: '',
};
const emptyPet = { name: '', species: 'Dog', breed: '', age: '', allergies: '' };

function Icon({ name }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (name === 'paw') {
    return (
      <svg {...props}>
        <circle cx="6" cy="11" r="1.7" />
        <circle cx="10" cy="6.5" r="1.7" />
        <circle cx="14" cy="6.5" r="1.7" />
        <circle cx="18" cy="11" r="1.7" />
        <path d="M12 12c-3 0-5.5 3-5.5 5.2 0 1.6 1.2 2.3 2.4 2.3 1 0 1.9-.5 3.1-.5s2.1.5 3.1.5c1.2 0 2.4-.7 2.4-2.3C17.5 15 15 12 12 12z" />
      </svg>
    );
  }
  if (name === 'vet') {
    return (
      <svg {...props}>
        <path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" />
      </svg>
    );
  }
  if (name === 'shelter') {
    return (
      <svg {...props}>
        <path d="M4 11l8-6.5 8 6.5v8.5a1 1 0 0 1-1 1h-4.5V14h-5v6.5H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M5.5 8.5h13l-1 11.5h-11z" />
      <path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" />
    </svg>
  );
}

function Shell({ children }) {
  return (
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-logo">
          <Icon name="paw" />
          PetCare
        </div>
        <div>
          <div className="ripple" aria-hidden="true">
            <span className="ring" />
            <span className="ring" />
            <span className="ring" />
            <div className="ripple-core"><Icon name="vet" /></div>
          </div>
          <p className="auth-headline">A vet is one tap away.</p>
          <p className="auth-sub">
            Send an emergency alert to the nearest clinic, book appointments, board your pet
            and shop for food and medicine.
          </p>
        </div>
        <div className="auth-brand-end" />
      </aside>
      <main className="auth-main">
        <div className="auth-panel">{children}</div>
      </main>
    </div>
  );
}

function Steps({ current, total }) {
  return (
    <div className="auth-steps">
      <p className="auth-stepno">Step {current} of {total}</p>
      <div className="auth-bar" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i < current ? 'on' : ''} />
        ))}
      </div>
    </div>
  );
}

function Field({ id, label, hint, children }) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="auth-hint">{hint}</p>}
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete, minLength }) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-pw">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        minLength={minLength}
        required
      />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setShow(!show)}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export default function Auth() {
  const [mode, setMode] = useState('signin');   // 'signin' | 'signup'
  const [step, setStep] = useState('role');     // 'role' | 'details' | 'pet'
  const [role, setRole] = useState('');
  const [account, setAccount] = useState(emptyAccount);
  const [pet, setPet] = useState(emptyPet);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  function changeAccount(field) {
    return (e) => setAccount({ ...account, [field]: e.target.value });
  }
  function changePet(field) {
    return (e) => setPet({ ...pet, [field]: e.target.value });
  }

  function switchMode(newMode) {
    setMode(newMode);
    setStep('role');
    setRole('');
    setMessage('');
    setDone(false);
  }

  async function signIn(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithPassword({
      email: account.email.trim(),
      password: account.password,
    });
    if (error) setMessage(error.message);
    setBusy(false);
  }

  // Guests get a temporary anonymous account, so the emergency alert can be tracked.
  async function startGuest() {
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInAnonymously();
    if (error) setMessage('Emergency help without an account is not available right now. Please sign in.');
    setBusy(false);
  }

  async function createAccount(includePet) {
    setBusy(true);
    setMessage('');
    setDone(false);

    const data = {
      role,
      full_name: account.full_name.trim(),
      phone: account.phone.trim(),
      city: account.city.trim(),
    };
    if (role !== 'owner') {
      data.business_name = account.business_name.trim();
      data.license_number = account.license_number.trim();
    }
    if (role === 'shelter') data.capacity = account.capacity;
    if (role === 'owner' && includePet && pet.name.trim()) data.first_pet = pet;

    const { data: result, error } = await supabase.auth.signUp({
      email: account.email.trim(),
      password: account.password,
      options: { data },
    });

    if (error) setMessage(error.message);
    else if (!result.session) {
      setDone(true);
      setMessage('Account created. Check your email to confirm it, then sign in.');
    }
    setBusy(false);
  }

  function submitDetails(event) {
    event.preventDefault();
    if (role === 'owner') setStep('pet');
    else createAccount(false);
  }

  function submitPet(event) {
    event.preventDefault();
    createAccount(true);
  }

  const messageBox = message && (
    <p className={done ? 'auth-success' : 'auth-error'} role={done ? 'status' : 'alert'}>
      {message}
    </p>
  );

  // ---------- Sign in ----------
  if (mode === 'signin') {
    return (
      <Shell>
        <h1 className="auth-title">Welcome back</h1>
        <p className="auth-lead">Sign in to your PetCare account.</p>
        <form onSubmit={signIn}>
          <Field id="email" label="Email">
            <input id="email" type="email" autoComplete="email" value={account.email}
              onChange={changeAccount('email')} required />
          </Field>
          <Field id="password" label="Password">
            <PasswordInput id="password" autoComplete="current-password"
              value={account.password} onChange={changeAccount('password')} />
          </Field>
          {messageBox}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <div className="auth-sos">
          <p><strong>Found a hurt animal?</strong> You do not need an account.</p>
          <button type="button" className="btn-danger" onClick={startGuest} disabled={busy}>
            Get emergency help
          </button>
        </div>
        <p className="auth-switch">
          New to PetCare?{' '}
          <button type="button" className="link" onClick={() => switchMode('signup')}>
            Create an account
          </button>
        </p>
      </Shell>
    );
  }

  const roleInfo = ROLES.find((r) => r.id === role);
  const isBusiness = role !== 'owner';
  const totalSteps = role && role !== 'owner' ? 2 : 3;
  const businessLabel = { vet: 'Clinic name', shelter: 'Shelter name', seller: 'Shop name' }[role];
  const licenseLabel = { vet: 'Vet licence number', shelter: 'Registration number' }[role];

  // ---------- Sign up, step 1: choose a role ----------
  if (step === 'role') {
    return (
      <Shell>
        <Steps current={1} total={totalSteps} />
        <h1 className="auth-title">Create your account</h1>
        <p className="auth-lead">Who are you joining as?</p>
        <div className="auth-roles">
          {ROLES.map((r) => (
            <button type="button" key={r.id} className="role"
              aria-pressed={role === r.id} onClick={() => setRole(r.id)}>
              <span className="role-icon"><Icon name={r.icon} /></span>
              <span className="role-title">{r.title}</span>
              <span className="role-text">{r.text}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn" disabled={!role} onClick={() => setStep('details')}>
          Continue
        </button>
        <p className="auth-switch">
          Already have an account?{' '}
          <button type="button" className="link" onClick={() => switchMode('signin')}>
            Sign in
          </button>
        </p>
      </Shell>
    );
  }

  // ---------- Sign up, step 2: details ----------
  if (step === 'details') {
    return (
      <Shell>
        <Steps current={2} total={totalSteps} />
        <h1 className="auth-title">Your details</h1>
        <div className="auth-joining">
          <span className="auth-joining-who">
            <span className="role-icon"><Icon name={roleInfo.icon} /></span>
            Joining as {roleInfo.title.toLowerCase()}
          </span>
          <button type="button" className="link" onClick={() => setStep('role')}>Change</button>
        </div>
        <form onSubmit={submitDetails}>
          <Field id="full_name" label="Full name">
            <input id="full_name" autoComplete="name" value={account.full_name}
              onChange={changeAccount('full_name')} required />
          </Field>
          <Field id="email" label="Email">
            <input id="email" type="email" autoComplete="email" value={account.email}
              onChange={changeAccount('email')} required />
          </Field>
          <Field id="password" label="Password" hint="At least 8 characters.">
            <PasswordInput id="password" autoComplete="new-password" minLength={8}
              value={account.password} onChange={changeAccount('password')} />
          </Field>
          <div className="auth-row">
            <Field id="phone" label={isBusiness ? 'Phone' : 'Phone (optional)'}>
              <input id="phone" type="tel" autoComplete="tel" value={account.phone}
                onChange={changeAccount('phone')} required={isBusiness} />
            </Field>
            <Field id="city" label={isBusiness ? 'City' : 'City (optional)'}>
              <input id="city" autoComplete="address-level2" value={account.city}
                onChange={changeAccount('city')} required={isBusiness} />
            </Field>
          </div>

          {isBusiness && (
            <Field id="business_name" label={businessLabel}>
              <input id="business_name" autoComplete="organization" value={account.business_name}
                onChange={changeAccount('business_name')} required />
            </Field>
          )}
          {licenseLabel && (
            <Field id="license_number" label={licenseLabel}>
              <input id="license_number" value={account.license_number}
                onChange={changeAccount('license_number')} required />
            </Field>
          )}
          {role === 'shelter' && (
            <Field id="capacity" label="How many pets can you board?">
              <input id="capacity" type="number" min="1" value={account.capacity}
                onChange={changeAccount('capacity')} required />
            </Field>
          )}
          {isBusiness && (
            <p className="auth-note">An admin checks your details before your profile goes live.</p>
          )}

          {messageBox}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Creating account...' : role === 'owner' ? 'Continue' : 'Create account'}
          </button>
          <button type="button" className="btn-text" onClick={() => setStep('role')}>Back</button>
        </form>
      </Shell>
    );
  }

  // ---------- Sign up, step 3 (owners only): first pet ----------
  return (
    <Shell>
      <Steps current={3} total={3} />
      <h1 className="auth-title">Add your first pet</h1>
      <p className="auth-lead">Optional. You can add more pets later.</p>
      <form onSubmit={submitPet}>
        <Field id="pet_name" label="Pet name">
          <input id="pet_name" value={pet.name} onChange={changePet('name')} required />
        </Field>
        <div className="auth-field">
          <label id="species_label">Species</label>
          <div className="auth-chips" role="group" aria-labelledby="species_label">
            {SPECIES.map((s) => (
              <button type="button" key={s} className="chip" aria-pressed={pet.species === s}
                onClick={() => setPet({ ...pet, species: s })}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="auth-row">
          <Field id="pet_breed" label="Breed (optional)">
            <input id="pet_breed" value={pet.breed} onChange={changePet('breed')} />
          </Field>
          <Field id="pet_age" label="Age in years (optional)">
            <input id="pet_age" type="number" min="0" value={pet.age} onChange={changePet('age')} />
          </Field>
        </div>
        <Field id="pet_allergies" label="Allergies (optional)">
          <input id="pet_allergies" value={pet.allergies} onChange={changePet('allergies')} />
        </Field>

        {messageBox}
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Creating account...' : 'Create account'}
        </button>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => createAccount(false)}>
          Skip and create account
        </button>
        <button type="button" className="btn-text" onClick={() => setStep('details')}>Back</button>
      </form>
    </Shell>
  );
}