import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import Auth from './Auth';
import { GuestEmergency } from './Emergency';
import {
  OwnerHome, VetHome, ShelterHome, SellerHome, StaffHome, AdminHome, Waiting,
} from './Homes';
import './App.css';

const HOMES = {
  owner: OwnerHome,
  vet: VetHome,
  shelter: ShelterHome,
  seller: SellerHome,
  staff: StaffHome,
  admin: AdminHome,
};

// The navigation bar for each role. Roles without an entry have no bar yet.
const NAV = {
  owner: [
    { id: 'home', label: 'Home' },
    { id: 'pets', label: 'My pets' },
    { id: 'vets', label: 'Find a vet' },
    { id: 'boarding', label: 'Boarding' },
    { id: 'bookings', label: 'My bookings' },
    { id: 'shop', label: 'Shop' },
    { id: 'messages', label: 'Messages' },
  ],
};
// Pages that are reached from the bell icon or the account menu instead of the bar.
const EXTRA_PAGES = { owner: ['notifications', 'profile'], vet: ['notifications'], shelter: ['notifications'] };

function readPage() {
  return window.location.hash.replace(/^#\/?/, '') || 'home';
}

function PawIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="11" r="1.7" />
      <circle cx="10" cy="6.5" r="1.7" />
      <circle cx="14" cy="6.5" r="1.7" />
      <circle cx="18" cy="11" r="1.7" />
      <path d="M12 12c-3 0-5.5 3-5.5 5.2 0 1.6 1.2 2.3 2.4 2.3 1 0 1.9-.5 3.1-.5s2.1.5 3.1.5c1.2 0 2.4-.7 2.4-2.3C17.5 15 15 12 12 12z" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}

function UserMenu({ email, initial, onProfile, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button type="button" className="avatar-btn" aria-label="Account menu"
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {initial}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          <p className="menu-email">{email}</p>
          {onProfile && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onProfile(); }}>
              My profile
            </button>
          )}
          <button type="button" role="menuitem" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(readPage);
  const [unread, setUnread] = useState({ notes: 0, chats: 0 });
  const userId = session?.user.id;
  const isGuest = Boolean(session?.user.is_anonymous);

  // 1. Find out if someone is logged in.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // 2. When someone is logged in, ask the database for their role.
  useEffect(() => {
    if (!userId || isGuest) {
      setProfile(null);
      return;
    }
    supabase
      .from('profiles')
      .select('full_name, role, approval_status, business_name, address_line, city')
      .eq('id', userId)
      .single()
      .then(({ data }) => setProfile(data));
  }, [userId, isGuest]);

  // 3. The page lives in the address bar (#/pets), so refresh and the Back button work.
  useEffect(() => {
    function onHashChange() {
      setPage(readPage());
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Count unread notifications and messages (checked every 15 seconds).
  const refreshUnread = useCallback(async () => {
    const [n, m] = await Promise.all([
      supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
      supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null),
    ]);
    setUnread({ notes: n.count || 0, chats: m.count || 0 });
  }, []);
  const signedInReal = Boolean(userId) && !isGuest && Boolean(profile);
  useEffect(() => {
    if (!signedInReal) return undefined;
    refreshUnread();
    const timer = setInterval(refreshUnread, 15000);
    return () => clearInterval(timer);
  }, [signedInReal, refreshUnread, page]);

  function go(id) {
    window.location.hash = '/' + id;
  }

  if (loading) return <p className="center">Loading...</p>;
  if (!session) return <Auth />;
  if (isGuest) {
    return <GuestEmergency user={session.user} onLeave={() => supabase.auth.signOut()} />;
  }

  const role = profile?.role;
  const approved = profile?.approval_status === 'approved';
  const nav = approved ? NAV[role] : undefined;
  const allowedPages = approved ? [...(nav ? nav.map((n) => n.id) : []), ...(EXTRA_PAGES[role] || [])] : [];
  const current = allowedPages.includes(page) ? page : 'home';

  let content;
  if (!profile) {
    content = <p>Loading your profile...</p>;
  } else if (!approved) {
    content = <Waiting profile={profile} />;
  } else {
    const Home = HOMES[role];
    content = <Home user={session.user} profile={profile} page={current} go={go} onRead={refreshUnread} />;
  }

  const initial = ((profile?.full_name || session.user.email || '?').trim()[0] || '?').toUpperCase();

  return (
    <div className="shell">
      <header className={'topbar' + (nav ? ' has-nav' : '')}>
        <div className="topbar-inner">
          <div className="brand"><PawIcon /> PetCare</div>
          <div className="user">
            {approved && EXTRA_PAGES[role] && (
              <button type="button" className={'icon-btn bell' + (current === 'notifications' ? ' active' : '')}
                aria-label={unread.notes ? 'Notifications, ' + unread.notes + ' unread' : 'Notifications'}
                onClick={() => go('notifications')}>
                <BellIcon />
                {unread.notes > 0 && <span className="badge">{unread.notes > 9 ? '9+' : unread.notes}</span>}
              </button>
            )}
            <UserMenu
              email={session.user.email}
              initial={initial}
              onProfile={nav ? () => go('profile') : undefined}
              onSignOut={() => supabase.auth.signOut()}
            />
          </div>
        </div>
        {nav && (
          <nav className="topnav" aria-label="Main">
            {nav.map((item) => (
              <button key={item.id} type="button" className={current === item.id ? 'active' : ''}
                aria-current={current === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
                {item.label}
                {item.id === 'messages' && unread.chats > 0 && <span className="badge">{unread.chats}</span>}
              </button>
            ))}
          </nav>
        )}
      </header>
      <main className="page">{content}</main>
    </div>
  );
}
