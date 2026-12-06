import { useState } from 'react';
import Pets from './Pets';
import Profile from './Profile';
import Clinic from './Clinic';
import Admin from './Admin';

function ComingSoon({ title, subtitle, items }) {
  return (
    <section>
      <h2>{title}</h2>
      {subtitle && <p className="muted">{subtitle}</p>}
      {items.map((item) => (
        <div className="card" key={item}>
          <span>{item}</span>
          <span className="muted">coming soon</span>
        </div>
      ))}
    </section>
  );
}

export function Waiting({ profile }) {
  const rejected = profile.approval_status === 'rejected';
  return (
    <section>
      <h2>{rejected ? 'Application rejected' : 'Waiting for admin approval'}</h2>
      <p>
        {rejected
          ? 'An admin could not approve your details. Please contact support.'
          : 'Thanks for signing up. An admin is checking your details. You will get access once they approve you.'}
      </p>
    </section>
  );
}

export function OwnerHome({ user, profile }) {
  const [tab, setTab] = useState('pets');
  return (
    <>
      <h2>Welcome, {profile.full_name || 'friend'}</h2>
      <div className="tabs">
        <button type="button" className={tab === 'pets' ? 'active' : ''} onClick={() => setTab('pets')}>
          My pets
        </button>
        <button type="button" className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>
          My profile
        </button>
      </div>
      {tab === 'pets' ? <Pets user={user} /> : <Profile user={user} />}
    </>
  );
}

export function VetHome({ user, profile }) {
  const [tab, setTab] = useState('clinic');
  return (
    <>
      <h2>{profile.business_name || 'Your clinic'}</h2>
      <div className="tabs">
        <button type="button" className={tab === 'clinic' ? 'active' : ''} onClick={() => setTab('clinic')}>
          My clinic
        </button>
        <button type="button" className={tab === 'soon' ? 'active' : ''} onClick={() => setTab('soon')}>
          Coming soon
        </button>
      </div>
      {tab === 'clinic' ? (
        <Clinic user={user} />
      ) : (
        <ComingSoon
          title="Planned features"
          items={['Emergency alerts', 'Booking requests', 'My working hours', 'Visit notes and prescriptions']}
        />
      )}
    </>
  );
}

export function ShelterHome({ profile }) {
  return (
    <ComingSoon
      title={profile.business_name || 'Your shelter'}
      subtitle="Shelter home"
      items={['Boarding requests', 'Spaces and daily price', 'Pets staying now']}
    />
  );
}

export function SellerHome({ profile }) {
  return (
    <ComingSoon
      title={profile.business_name || 'Your shop'}
      subtitle="Seller home"
      items={['My products', 'Incoming orders']}
    />
  );
}

export function StaffHome() {
  return (
    <ComingSoon
      title="Staff home"
      subtitle="Clinic or shelter staff"
      items={['Emergency alerts', "Today's bookings"]}
    />
  );
}

export function AdminHome() {
  return <Admin />;
}
