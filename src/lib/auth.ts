// Auth: email OTP (deep-link scheme ecoscan://), Sign in with Apple, and the
// useSession hook. Feed browsing works signed-out (anon read via RLS); the
// Scan tab prompts auth at capture time.
import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';

import { supabase } from './supabase';
import type { Session, User } from '@supabase/supabase-js';

// Send the OTP email. User then pastes the 6-digit code into verifyOtp.
export async function signUpEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: 'ecoscan://auth',
      shouldCreateUser: true,
    },
  });
  if (error) throw error;
}

export async function verifyOtp(email: string, token: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });
  if (error) throw error;
}

// native Apple ID flow -> Supabase signInWithIdToken. Throws when the user
// cancels (AppleAuthenticationError code 'ERR_REQUEST_CANCELED').
export async function signInWithApple(): Promise<void> {
  const nonce = await randomNonce();

  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce,
  });
  if (!credential.identityToken) {
    throw new Error('Apple sign-in returned no identity token');
  }

  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce,
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// Raw nonce for the Apple request; Supabase hashes it server-side to match
// the token's nonce claim.
async function randomNonce(): Promise<string> {
  const bytes = new Uint8Array(16);
  const { getRandomValues } = await import('expo-crypto');
  getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function useSession(): {
  session: Session | null;
  user: User | null;
  loading: boolean;
} {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, user: session?.user ?? null, loading };
}
