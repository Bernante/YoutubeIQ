import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { TestContext } from 'node:test';
import { startTestApp, type Responder } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

export const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-18T12:00:00Z');
export const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
export const own = fakeChannel(1, '@agentdesk'), followed = fakeChannel(20, '@followed'), stranger = fakeChannel(3, '@stranger'), shy = { ...fakeChannel(4, '@shy'), hidden: true };

/** The site with an owner signed in and an extension connected for them. */
export async function site(t: TestContext, videos: FakeVideo[], env: Record<string, string> = {}, youtube: Responder = fakeYouTube([own, followed, stranger, shy], videos)) {
  const who = { email: 'owner@gmail.com' }, google = fakeGoogle(who), net = { down: false };
  const fixtures: Responder = (url, init) => google(url) ?? (net.down && url.hostname === 'www.googleapis.com' ? new Response('{}', { status: 500 }) : youtube(url, init));
  const h = await startTestApp({ env: { ...AUTH_ENV, ...env }, fixtures });
  t.after(h.close);
  const ask = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
    const res = await h.raw(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const as = async (email: string) => { who.email = email; return { cookie: sessionCookie(await signIn(h))! }; };
  const verifier = 'v'.repeat(43), challenge = createHash('sha256').update(verifier).digest('base64url');
  const connect = async (session: Record<string, string>) => {
    const { code } = (await ask('POST', '/api/extension/connect', session, { challenge })).body;
    return { authorization: `Bearer ${(await ask('POST', '/api/extension/key', {}, { code, verifier })).body.key}` };
  };
  const owner = await as('owner@gmail.com'), key = await connect(owner);
  const spent = async () => (await ask('GET', '/api/quota', owner)).body.used as number;
  return {
    h, ask, as, connect, owner, key, net, spent,
    badges: async (ids: unknown) => (await ask('POST', '/api/extension/videos', key, { ids })).body,
    panel: async (id: unknown) => (await ask('POST', '/api/extension/video', key, { id })).body,
    score: async (id: unknown) => (await ask('POST', '/api/extension/score', key, { id })).body,
    units: async () => (await ask('GET', '/api/extension/me', key)).body.badges as { used: number; limit: number; resetsAt: string },
    limit: (units: unknown, session = owner) => ask('POST', '/api/extension/limit', session, { units }),
    /** How often YouTube was asked for something. */
    asked: (what: string) => h.calls.filter(({ url }) => url.includes(`/youtube/v3/${what}?`)).length,
    follow: async () => { assert.ok((await ask('POST', '/api/channels', owner, { input: '@followed' })).status < 300); await h.app.jobs.run('hourly'); },
  };
}
