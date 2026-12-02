// Auth: email OTP, social OAuth (Google/Facebook via the Supabase hosted
// auth page in an in-app browser), and the useSession hook. Feed browsing
// works signed-out (anon read via RLS); the Scan tab prompts auth at capture
// time.
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import type { Session, User } from '@supabase/supabase-js';

// Where auth providers return to. Native: the app deep link. Web: the site
// origin (Supabase redirect-allowlist must include every deployed origin).
export function getAuthRedirectTo(
  platform: string,
  origin?: string
): string {
  if (platform === 'web') return origin ?? 'http://localhost:8081';
  return 'ecoscan://auth';
}

// Send the OTP email. User then pastes the 6-digit code into verifyOtp.
export async function signUpEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: getAuthRedirectTo(
        Platform.OS,
        Platform.OS === 'web' ? window.location.origin : undefined
      ),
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

// User closed the in-app browser without completing the flow. Callers treat
// this as a normal outcome, not an error to surface.
export class OAuthCanceledError extends Error {
  code = 'ERR_OAUTH_CANCELED';
  constructor() {
    super('Sign-in was canceled');
    this.name = 'OAuthCanceledError';
  }
}

// The provider redirect came back but turning it into a session failed.
export class OAuthExchangeError extends Error {
  code = 'ERR_OAUTH_EXCHANGE';
  constructor(message: string) {
    super(message);
    this.name = 'OAuthExchangeError';
  }
}

// Social OAuth (google/facebook) via the Supabase hosted auth page. Shape:
// signInWithOAuth with skipBrowserRedirect returns the auth URL, we open it
// in an in-app browser with makeRedirectUri() as the return URL (exp://...
// in Expo Go, ecoscan:// in dev client/build), then exchange the ?code= (or
// implicit tokens) from the return URL for a session.
export async function signInWithProvider(
  provider: 'google' | 'facebook'
): Promise<Session> {
  if (Platform.OS === 'web') {
    // Web: plain browser redirect to the Supabase hosted page; supabase-js
    // picks the session up on return from window.location. This call does
    // not resolve on web — the page navigates away.
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: getAuthRedirectTo(
          'web',
          typeof window !== 'undefined' ? window.location.origin : undefined
        ),
      },
    });
    if (error) throw new OAuthExchangeError(error.message);
    return null as unknown as Session; // unreachable on web
  }

  const redirectTo = makeRedirectUri();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) {
    throw new OAuthExchangeError(`${provider} sign-in could not be started`);
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') {
    throw new OAuthCanceledError();
  }

  const params = authParams(result.url);
  const code = params.get('code');
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');

  if (code) {
    const { data: sessionData, error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) throw new OAuthExchangeError(exchangeError.message);
    if (!sessionData?.session) {
      throw new OAuthExchangeError(`${provider} sign-in returned no session`);
    }
    return sessionData.session;
  }

  if (accessToken && refreshToken) {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (sessionError) throw new OAuthExchangeError(sessionError.message);
    if (!sessionData.session) {
      throw new OAuthExchangeError(`${provider} sign-in returned no session`);
    }
    return sessionData.session;
  }

  throw new OAuthExchangeError(`${provider} sign-in returned no code or tokens`);
}

// Query params of a return URL. Same job as expo-auth-session's
// QueryParams.getQueryParams, which SDK 58 does not export from the package
// root (react-native-url-polyfill, loaded with supabase.ts, backs URL).
// PKCE puts ?code= in the query; the implicit flow puts tokens in the
// fragment, so both are merged (query entries win).
function authParams(url: string): URLSearchParams {
  const parsed = new URL(url);
  const merged = new URLSearchParams(parsed.search);
  const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  for (const [key, value] of new URLSearchParams(hash)) {
    merged.append(key, value);
  }
  return merged;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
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
