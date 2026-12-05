import { useState } from 'react';
import { supabase } from './lib/supabase';

const ROLES = [
  { id: 'owner', icon: '🐾', title: 'Pet owner', text: 'Book vets, board your pet, shop.' },
  { id: 'vet', icon: '🩺', title: 'Vet', text: 'Run your clinic and take bookings.' },
  { id: 'shelter', icon: '🏠', title: 'Shelter', text: 'Offer boarding for pets.' },
  { id: 'seller', icon: '🛒', title: 'Seller', text: 'Sell pet food and medicine.' },
];

const SPECIES = ['Dog', 'Cat', 'Bird', 'Rabbit', 'Other'];

const emptyAccount = {
  full_name: '', email: '', password: '', phone: '', city: '',
  business_name: '', license_number: '', capacity: '',
};
const emptyPet = { name: '', species: 'Dog', breed: '', age: '', allergies: '' };

export default function Auth() {
  const [mode, setMode] = useState('signin');   // 'signin' | 'signup'
  const [step, setStep] = useState('role');     // 'role' | 'details' | 'pet'
  const [role, setRole] = useState('');
  const [account, setAccount] = useState(emptyAccount);
  const [pet, setPet] = useState(emptyPet);
  const [showPassword, setShowPassword] = useState(false);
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
      email: account.email,
      password: account.password,
    });
    if (error) setMessage(error.message);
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

  // ---------- Sign in ----------
  if (mode === 'signin') {
    return (
      <form onSubmit={signIn}>
        <h2>Sign in</h2>
        <input type="email" placeholder="Email" value={account.email}
          onChange={changeAccount('email')} required />
        <input type={showPassword ? 'text' : 'password'} placeholder="Password"
          value={account.password} onChange={changeAccount('password')} required />
        <button type="button" className="link" onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? 'Hide password' : 'Show password'}
        </button>
        <button type="submit" disabled={busy}>{busy ? 'Please wait...' : 'Sign in'}</button>
        {message && <p className="error">{message}</p>}
        <button type="button" className="link" onClick={() => switchMode('signup')}>
          Create a new account
        </button>
      </form>
    );
  }

  // ---------- Sign up, step 1: choose a role ----------
  if (step === 'role') {
    return (
      <div className="signup">
        <h2>Create account</h2>
        <p className="muted">First, tell us who you are.</p>
        <div className="roles">
          {ROLES.map((r) => (
            <button type="button" key={r.id}
              className={'role-card' + (role === r.id ? ' selected' : '')}
              onClick={() => setRole(r.id)}>
              <span className="role-icon">{r.icon}</span>
              <strong>{r.title}</strong>
              <small>{r.text}</small>
            </button>
          ))}
        </div>
        <button type="button" disabled={!role} onClick={() => setStep('details')}>Continue</button>
        <button type="button" className="link" onClick={() => switchMode('signin')}>
          I already have an account
        </button>
      </div>
    );
  }

  const roleInfo = ROLES.find((r) => r.id === role);
  const isBusiness = role !== 'owner';
  const businessLabel = { vet: 'Clinic name', shelter: 'Shelter name', seller: 'Shop name' }[role];
  const licenseLabel = { vet: 'Vet licence number', shelter: 'Registration number' }[role];

  // ---------- Sign up, step 2: details ----------
  if (step === 'details') {
    return (
      <form onSubmit={submitDetails}>
        <h2>Create account</h2>
        <p className="muted">Signing up as: <strong>{roleInfo.icon} {roleInfo.title}</strong></p>
        <input placeholder="Full name" value={account.full_name}
          onChange={changeAccount('full_name')} required />
        <input type="email" placeholder="Email" value={account.email}
          onChange={changeAccount('email')} required />
        <input type={showPassword ? 'text' : 'password'} placeholder="Password (8+ characters)"
          value={account.password} onChange={changeAccount('password')} minLength={8} required />
        <button type="button" className="link" onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? 'Hide password' : 'Show password'}
        </button>
        <input placeholder="Phone" value={account.phone} onChange={changeAccount('phone')}
          required={isBusiness} />
        <input placeholder={isBusiness ? 'City' : 'City (optional)'} value={account.city}
          onChange={changeAccount('city')} required={isBusiness} />

        {isBusiness && (
          <input placeholder={businessLabel} value={account.business_name}
            onChange={changeAccount('business_name')} required />
        )}
        {licenseLabel && (
          <input placeholder={licenseLabel} value={account.license_number}
            onChange={changeAccount('license_number')} required />
        )}
        {role === 'shelter' && (
          <input type="number" min="1" placeholder="How many pets can you board?"
            value={account.capacity} onChange={changeAccount('capacity')} required />
        )}
        {isBusiness && (
          <p className="muted">An admin will check your details before you go live.</p>
        )}

        <button type="submit" disabled={busy}>
          {busy ? 'Please wait...' : role === 'owner' ? 'Continue' : 'Create account'}
        </button>
        {message && <p className={done ? 'ok' : 'error'}>{message}</p>}
        <button type="button" className="link" onClick={() => setStep('role')}>Back</button>
      </form>
    );
  }

  // ---------- Sign up, step 3 (owners only): first pet ----------
  return (
    <form onSubmit={submitPet}>
      <h2>Add your pet</h2>
      <p className="muted">Optional. You can also add pets later.</p>
      <input placeholder="Pet name" value={pet.name} onChange={changePet('name')} required />
      <select value={pet.species} onChange={changePet('species')}>
        {SPECIES.map((s) => <option key={s}>{s}</option>)}
      </select>
      <input placeholder="Breed (optional)" value={pet.breed} onChange={changePet('breed')} />
      <input type="number" min="0" placeholder="Age in years (optional)" value={pet.age}
        onChange={changePet('age')} />
      <input placeholder="Allergies (optional)" value={pet.allergies}
        onChange={changePet('allergies')} />
      <button type="submit" disabled={busy}>{busy ? 'Please wait...' : 'Create account'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => createAccount(false)}>
        Skip for now
      </button>
      {message && <p className={done ? 'ok' : 'error'}>{message}</p>}
      <button type="button" className="link" onClick={() => setStep('details')}>Back</button>
    </form>
  );
}
