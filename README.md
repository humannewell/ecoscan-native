# ecoscan-native

Native iOS-first recycling app — scan, identify, points, and a follow-based
activity feed. Expo SDK 58 + expo-router (New Architecture, React Compiler),
Supabase backend (postgres + RLS + edge functions).

## Setup

```sh
npm install
cp .env.example .env   # fill in EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY
npm start
```

Supabase project: `cwruvcrjlnafgksssxpi` (shared with the PWA). AI
identification runs server-side in a Supabase edge function — provider keys
never ship to the client.

## Layout

- `src/app/` — expo-router routes; `(tabs)` holds Feed / Scan / Profile / History
- `src/lib/` — supabase client, auth, api layer (added by T5)
- `supabase/` — migrations + edge functions (added by T2–T4)

Slug `ecoscan-native` and the repo name are placeholders until the app is named.
