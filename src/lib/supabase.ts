// Supabase client singleton. Session persists in AsyncStorage so the app
// restores the user across launches. Keys come from EXPO_PUBLIC_* env —
// anon key only; no service-role or provider keys ever reach the client.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

import 'react-native-url-polyfill/auto';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY — check .env'
  );
}

// Exported for the api layer (the client exposes supabaseUrl as protected).
export const SUPABASE_URL: string = supabaseUrl;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // The app uses a native deep-link scheme, not web URLs.
    detectSessionInUrl: false,
  },
});
