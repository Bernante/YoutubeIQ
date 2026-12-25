import { TEST_ENV, type startTestApp } from './harness.ts';

/** Settings for an app on a public address, so Google sign-in is on. */
export const AUTH_ENV = {
  ...TEST_ENV,
  PUBLIC_URL: 'https://yiq.example',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  ALLOWED_EMAILS: 'Member@Gmail.com, second@gmail.com',
  OWNER_EMAIL: 'owner@gmail.com',
};

/** Fake Google: the token endpoint answers any code, user info says whoever `who.email` is (read at each call). */
export function fakeGoogle(who: { email: string; verified?: boolean }) {
  return (url: URL) => {
    if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'test-access-token', token_type: 'Bearer', expires_in: 3599 };
    if (url.href === 'https://openidconnect.googleapis.com/v1/userinfo') return { sub: '123', email: who.email, email_verified: who.verified ?? true };
    return undefined;
  };
}

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** Runs the whole Google round trip; returns the callback response. */
export async function signIn(h: TestApp, opts: { state?: string } = {}) {
  const login = await h.raw('/auth/login');
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  const stateCookie = login.setCookies.find((c) => c.startsWith('yiq_state='))!.split(';')[0];
  return h.raw(`/auth/callback?code=test-code&state=${opts.state ?? state}`, { headers: { cookie: stateCookie } });
}

export const sessionCookie = (res: { setCookies: string[] }) => res.setCookies.find((c) => c.startsWith('yiq_session='))?.split(';')[0];

/** Runs "Connect my channel" to the end and gives Google's address and our answer. */
export async function connectChannel(h: TestApp, session = '') {
  const start = await h.raw('/api/analytics/connect', { headers: { cookie: session } });
  const to = new URL(start.headers.get('location')!);
  const cookie = [session, start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0]].filter(Boolean).join('; ');
  return { to, back: await h.raw(`/api/analytics/callback?code=google-code&state=${to.searchParams.get('state')}`, { headers: { cookie } }) };
}

/** A connection from before every box at Google was needed: it reads Analytics, but may not see or change the videos. */
export async function connectReadOnly(h: TestApp) {
  await connectChannel(h);
  await h.app.store.run('UPDATE analytics_connection SET scopes = $1', ['https://www.googleapis.com/auth/yt-analytics.readonly']);
}
