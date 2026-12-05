import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import Auth from './Auth';
import {
  OwnerHome, VetHome, ShelterHome, SellerHome, StaffHome, AdminHome, Waiting,
} from './Homes';

const HOMES = {
  owner: OwnerHome,
  vet: VetHome,
  shelter: ShelterHome,
  seller: SellerHome,
  staff: StaffHome,
  admin: AdminHome,
};

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const userId = session?.user.id;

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
    if (!userId) {
      setProfile(null);
      return;
    }
    supabase
      .from('profiles')
      .select('full_name, role, approval_status, business_name')
      .eq('id', userId)
      .single()
      .then(({ data }) => setProfile(data));
  }, [userId]);

  if (loading) return <p className="center">Loading...</p>;

  let content;
  if (!session) {
    content = <Auth />;
  } else if (!profile) {
    content = <p>Loading your profile...</p>;
  } else if (profile.approval_status !== 'approved') {
    content = <Waiting profile={profile} />;
  } else {
    const Home = HOMES[profile.role];
    content = <Home user={session.user} profile={profile} />;
  }

  return (
    <main className="container">
      <h1>PetCare</h1>
      {session && (
        <p>
          Signed in as {session.user.email}{' '}
          <button type="button" className="link" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </p>
      )}
      {content}
    </main>
  );
}