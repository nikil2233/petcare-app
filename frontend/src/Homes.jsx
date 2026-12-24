import { useState } from 'react';
import Pets from './Pets';
import Profile from './Profile';
import Clinic from './Clinic';
import Admin from './Admin';
import FindVet from './FindVet';
import EmergencyCard from './Emergency';
import EmergencyInbox from './EmergencyInbox';
import Boarding from './Boarding';
import Shelter from './Shelter';
import Shop from './Shop';
import MyProducts from './MyProducts';
import ClinicOrders from './ClinicOrders';
import ClinicAppointments from './ClinicAppointments';
import MyBookings from './MyBookings';
import ShelterBoarding from './ShelterBoarding';
import Notifications from './Notifications';
import Messages from './Messages';
import { ShelterHandovers } from './Handoff';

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

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const OWNER_PAGES = {
  vets: { title: 'Find a vet', text: 'Browse approved vets near you and book an appointment.' },
  boarding: { title: 'Boarding', text: 'Find a shelter and board your pet while you are away.' },
  bookings: { title: 'My bookings', text: 'See your upcoming and past appointments and boarding stays.' },
  shop: { title: 'Shop', text: 'Order pet food and medicine.' },
  notifications: { title: 'Notifications', text: 'Updates about your bookings and emergencies will appear here.' },
};

const HOME_TILES = [
  { id: 'vets', title: 'Find a vet', text: 'Book an appointment with an approved vet.' },
  { id: 'boarding', title: 'Boarding', text: 'Leave your pet with a trusted shelter.' },
  { id: 'bookings', title: 'My bookings', text: 'Check your upcoming and past visits.' },
  { id: 'shop', title: 'Shop', text: 'Food and medicine for your pet.' },
];

function ComingSoonPage({ title, text }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="empty">
        <p>{text}</p>
        <span className="soon">Coming soon</span>
      </div>
    </section>
  );
}

export function OwnerHome({ user, profile, page, go, onRead }) {
  const [complete, setComplete] = useState(Boolean(profile.address_line && profile.city));
  const firstName = (profile.full_name || '').trim().split(' ')[0] || 'there';

  if (page === 'notifications') return <Notifications go={go} onRead={onRead} />;
  if (page === 'messages') return <Messages user={user} onRead={onRead} />;
  if (page === 'pets') return <Pets user={user} />;
  if (page === 'profile') return <Profile user={user} onSaved={setComplete} />;
  if (page === 'vets') return <FindVet user={user} />;
  if (page === 'boarding') return <Boarding user={user} />;
  if (page === 'shop') return <Shop user={user} />;
  if (page === 'bookings') return <MyBookings user={user} goVets={() => go('vets')} />;
  if (OWNER_PAGES[page]) return <ComingSoonPage {...OWNER_PAGES[page]} />;

  return (
    <>
      <div className="greeting">
        <h1>{greeting()}, {firstName}</h1>
        <p className="muted">Your pets, vets and bookings in one place.</p>
      </div>
      <EmergencyCard user={user} />
      {!complete && (
        <div className="banner">
          <p>Add your address and city to book normal appointments. Emergencies never need this.</p>
          <button type="button" className="secondary small" onClick={() => go('profile')}>
            Complete profile
          </button>
        </div>
      )}
      <h2>What do you need?</h2>
      <div className="tile-grid">
        {HOME_TILES.map((tile) => (
          <button type="button" key={tile.id} className="tile" onClick={() => go(tile.id)}>
            <strong>{tile.title}</strong>
            <span>{tile.text}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export function VetHome({ user, profile, page, go, onRead }) {
  const [tab, setTab] = useState('alerts');
  if (page === 'notifications') return <Notifications go={go} onRead={onRead} />;
  return (
    <>
      <h2>{profile.business_name || 'Your clinic'}</h2>
      <div className="tabs">
        <button type="button" className={tab === 'alerts' ? 'active' : ''} onClick={() => setTab('alerts')}>
          Emergency alerts
        </button>
        <button type="button" className={tab === 'appointments' ? 'active' : ''} onClick={() => setTab('appointments')}>
          Appointments
        </button>
        <button type="button" className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>
          Orders
        </button>
        <button type="button" className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>
          My products
        </button>
        <button type="button" className={tab === 'clinic' ? 'active' : ''} onClick={() => setTab('clinic')}>
          My clinic
        </button>
        <button type="button" className={tab === 'messages' ? 'active' : ''} onClick={() => setTab('messages')}>
          Messages
        </button>
        <button type="button" className={tab === 'soon' ? 'active' : ''} onClick={() => setTab('soon')}>
          Coming soon
        </button>
      </div>
      {tab === 'alerts' && <EmergencyInbox />}
      {tab === 'appointments' && <ClinicAppointments />}
      {tab === 'orders' && <ClinicOrders />}
      {tab === 'products' && <MyProducts user={user} />}
      {tab === 'clinic' && <Clinic user={user} />}
      {tab === 'messages' && <Messages user={user} onRead={onRead} />}
      {tab === 'soon' && (
        <ComingSoon
          title="Planned features"
          items={['Booking requests', 'My working hours', 'Visit notes and prescriptions']}
        />
      )}
    </>
  );
}

export function ShelterHome({ user, profile, page, go, onRead }) {
  const [tab, setTab] = useState('boarding');
  if (page === 'notifications') return <Notifications go={go} onRead={onRead} />;
  return (
    <>
      <h2>{profile.business_name || 'Your shelter'}</h2>
      <div className="tabs">
        <button type="button" className={tab === 'boarding' ? 'active' : ''} onClick={() => setTab('boarding')}>
          Boarding requests
        </button>
        <button type="button" className={tab === 'handovers' ? 'active' : ''} onClick={() => setTab('handovers')}>
          Stray handovers
        </button>
        <button type="button" className={tab === 'shelter' ? 'active' : ''} onClick={() => setTab('shelter')}>
          My shelter
        </button>
        <button type="button" className={tab === 'messages' ? 'active' : ''} onClick={() => setTab('messages')}>
          Messages
        </button>
        <button type="button" className={tab === 'soon' ? 'active' : ''} onClick={() => setTab('soon')}>
          Coming soon
        </button>
      </div>
      {tab === 'boarding' && <ShelterBoarding />}
      {tab === 'handovers' && <ShelterHandovers />}
      {tab === 'shelter' && <Shelter user={user} />}
      {tab === 'messages' && <Messages user={user} onRead={onRead} />}
      {tab === 'soon' && (
        <ComingSoon
          title="Planned features"
          items={['Reviews from owners']}
        />
      )}
    </>
  );
}

export function SellerHome() {
  return (
    <section>
      <h2>Seller accounts have moved</h2>
      <p className="muted">
        Pet food and medicine are now sold by vet clinics. To sell products, create a vet account and add your
        products under My products.
      </p>
    </section>
  );
}

export function StaffHome() {
  return (
    <section>
      <h2>Staff accounts</h2>
      <p className="muted">
        Staff accounts are created by an admin and linked to a clinic or shelter. Until yours is linked, there is
        nothing to show here.
      </p>
    </section>
  );
}

export function AdminHome() {
  return <Admin />;
}
