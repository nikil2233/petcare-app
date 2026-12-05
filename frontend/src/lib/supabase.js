import { createClient } from '@supabase/supabase-js';

// The publishable key is safe in the browser: RLS is what protects the data.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);