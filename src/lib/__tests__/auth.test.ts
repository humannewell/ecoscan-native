// Unit tests for the social OAuth path in auth.ts. The supabase client,
// expo-auth-session and expo-web-browser are mocked; the mock style matches
// api.test.ts (hoisted vi.mock factories, lazy closures only).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fakeSession = { user: { id: 'user-9' }, access_token: 'jwt-9' };

vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      signInWithOAuth: vi.fn(),
      exchangeCodeForSession: vi.fn(),
      setSession: vi.fn(),
    },
  },
}));

vi.mock('expo-auth-session', () => ({
  makeRedirectUri: vi.fn(() => 'exp://192.168.1.5:8083'),
}));

vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: vi.fn(),
  openAuthSessionAsync: vi.fn(),
}));

// react-native's package entry does not load outside Metro; auth.ts only
// needs Platform.OS, so hand back a fixed native platform (the web branch
// of getAuthRedirectTo/signInWithProvider takes its platform as an argument
// and is tested directly below).
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

import * as WebBrowser from 'expo-web-browser';
import {
  OAuthCanceledError,
  OAuthExchangeError,
  getAuthRedirectTo,
  signInWithProvider,
} from '../auth';
import { supabase } from '../supabase';

const oauthMock = supabase.auth.signInWithOAuth as ReturnType<typeof vi.fn>;
const exchangeMock = supabase.auth.exchangeCodeForSession as ReturnType<typeof vi.fn>;
const setSessionMock = supabase.auth.setSession as ReturnType<typeof vi.fn>;
const browserMock = WebBrowser.openAuthSessionAsync as ReturnType<typeof vi.fn>;

const AUTH_URL = 'https://proj.supabase.co/auth/v1/authorize?provider=google';

beforeEach(() => {
  oauthMock.mockReset().mockResolvedValue({ data: { url: AUTH_URL }, error: null });
  exchangeMock
    .mockReset()
    .mockResolvedValue({ data: { session: fakeSession }, error: null });
  setSessionMock
    .mockReset()
    .mockResolvedValue({ data: { session: fakeSession }, error: null });
  browserMock.mockReset();
});

describe('signInWithProvider', () => {
  it('builds signInWithOAuth with the provider, redirect URI and skipBrowserRedirect', async () => {
    browserMock.mockResolvedValue({ type: 'success', url: 'ecoscan://auth?code=c1' });

    await signInWithProvider('google');

    expect(oauthMock).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'exp://192.168.1.5:8083', skipBrowserRedirect: true },
    });
    expect(browserMock).toHaveBeenCalledWith(AUTH_URL, 'exp://192.168.1.5:8083');
  });

  it('exchanges the pkce code from the return URL for a session', async () => {
    browserMock.mockResolvedValue({
      type: 'success',
      url: 'ecoscan://auth?code=the-code',
    });

    const session = await signInWithProvider('facebook');

    expect(oauthMock).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'facebook' })
    );
    expect(exchangeMock).toHaveBeenCalledWith('the-code');
    expect(session).toBe(fakeSession);
    expect(setSessionMock).not.toHaveBeenCalled();
  });

  it('falls back to setSession when the redirect carries implicit tokens', async () => {
    browserMock.mockResolvedValue({
      type: 'success',
      url: 'ecoscan://auth#access_token=at-1&refresh_token=rt-1',
    });

    const session = await signInWithProvider('google');

    expect(setSessionMock).toHaveBeenCalledWith({
      access_token: 'at-1',
      refresh_token: 'rt-1',
    });
    expect(exchangeMock).not.toHaveBeenCalled();
    expect(session).toBe(fakeSession);
  });

  it('rejects with OAuthCanceledError when the user dismisses the browser', async () => {
    browserMock.mockResolvedValue({ type: 'cancel' });

    await expect(signInWithProvider('google')).rejects.toMatchObject({
      name: 'OAuthCanceledError',
      code: 'ERR_OAUTH_CANCELED',
    });
    expect(exchangeMock).not.toHaveBeenCalled();
    expect(setSessionMock).not.toHaveBeenCalled();
  });

  it('wraps an exchange failure in OAuthExchangeError', async () => {
    browserMock.mockResolvedValue({ type: 'success', url: 'ecoscan://auth?code=bad' });
    exchangeMock.mockResolvedValue({
      data: { session: null },
      error: { message: 'invalid grant' },
    });

    await expect(signInWithProvider('google')).rejects.toMatchObject({
      name: 'OAuthExchangeError',
      code: 'ERR_OAUTH_EXCHANGE',
      message: 'invalid grant',
    });
  });

  it('throws OAuthExchangeError when the return URL carries no code or tokens', async () => {
    browserMock.mockResolvedValue({ type: 'success', url: 'ecoscan://auth' });

    await expect(signInWithProvider('google')).rejects.toBeInstanceOf(
      OAuthExchangeError
    );
    expect(exchangeMock).not.toHaveBeenCalled();
    expect(setSessionMock).not.toHaveBeenCalled();
  });
});

describe('getAuthRedirectTo', () => {
  it('uses the ecoscan deep link on native', () => {
    expect(getAuthRedirectTo('ios')).toBe('ecoscan://auth');
    expect(getAuthRedirectTo('android')).toBe('ecoscan://auth');
  });

  it('uses the site origin on web', () => {
    expect(getAuthRedirectTo('web', 'https://ecoscan-web.pages.dev')).toBe(
      'https://ecoscan-web.pages.dev'
    );
  });

  it('falls back to localhost on web without an origin', () => {
    expect(getAuthRedirectTo('web')).toBe('http://localhost:8081');
  });
});
