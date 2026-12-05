import Pets from './Pets';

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
  return (
    <>
      <h2>Welcome, {profile.full_name || 'friend'}</h2>
      <Pets user={user} />
    </>
  );
}

export function VetHome({ profile }) {
  return (
    <ComingSoon
      title={profile.business_name || 'Your clinic'}
      subtitle="Vet home"
      items={['Emergency alerts', 'Booking requests', 'My working hours', 'Visit notes and prescriptions']}
    />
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
  return (
    <ComingSoon
      title="Admin home"
      subtitle="Platform admin"
      items={['Pending approvals', 'Suspend users']}
    />
  );
}