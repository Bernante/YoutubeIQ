import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import type { Chat } from '../server/coach.ts';
import type { Part } from '../server/coach-rules.ts';
import { startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeComments, type FakeThread } from './fake-comments.ts';
import { fakeChannel, fakeKeywords, fakeVideo } from './fake-youtube.ts';

export const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
export const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), rival = fakeChannel(2, '@rival', 'Rival'), stranger = fakeChannel(7, '@stranger', 'Stranger');
const before = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
export const own = fakeVideo(mine, before(9), { id: 'mineeeeeeee', title: 'Claude Skills Explained', views: 9_137, likes: 400 });
export const hit = fakeVideo(rival, before(5), { id: 'hittttttttt', title: 'I Let Agents Run My Inbox', views: 40_000, likes: 2_000 });
export const LOOKUPS = ['channel-audit', 'my-videos', 'my-analytics', 'video', 'comments', 'calendar', 'best-time', 'milestones', 'competitors', 'channel-videos', 'outliers', 'keywords'];

export const wish = (name: string, extra: object = {}) => ({ name, id: '', phrase: '', days: 28, type: 'any', ...extra });
export const say = (text: string, from: number[] = [], kind: Part['kind'] = 'text'): Part => ({ kind, text, from });
export const wants = (...lookups: object[]) => ({ lookups, parts: [] });
export const says = (...parts: Part[]) => ({ lookups: [], parts });

/** An app of the owner on a stand-in YouTube, Google and Claude. */
export async function app(t: TestContext, { connected = false, env = {}, telegram }: { connected?: boolean; env?: object; /** What Telegram answers; without it every send succeeds. */ telegram?: (text: string) => unknown } = {}) {
  const plain = Array.from({ length: 6 }, (_, i) => fakeVideo(rival, before(40 + i), { title: `Plain ${i}`, views: 1_000, likes: 50 }));
  const youtube = fakeKeywords({ channels: [mine, rival, stranger], uploads: [own, hit, ...plain, fakeVideo(stranger, before(20), { title: 'Agents for claude skills', views: 900 })] });
  const thread: FakeThread = { id: 'ask1', author: '@sam', text: 'How do I connect it?', video: own.id, on: mine.id, replies: [] }, comments = fakeComments([thread], mine);
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret', ...env },
    fixtures: (url, init) => {
      if (url.hostname === 'api.telegram.org') return telegram?.(JSON.parse(String(init!.body)).text);
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.href.startsWith('https://oauth2.googleapis.com/revoke')) return {};
      if (url.origin === 'https://youtubeanalytics.googleapis.com') return url.searchParams.get('dimensions') === 'insightTrafficSourceDetail'
        ? { columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }], rows: [['claude skills', 777, 1]] } : { columnHeaders: [], rows: [] };
      return comments(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  assert.equal((await h.send('POST', '/api/channels', { input: rival.handle })).status, 201);
  await h.app.jobs.run('hourly');
  if (connected) { await connectChannel(h); await h.app.jobs.run('hourly'); }
  await h.app.ai.seen();
  await h.app.store.run('DELETE FROM ai_jobs');
  const chat = async (id: number): Promise<Chat> => (await h.get('/api/ai/chats/' + id)).body;
  const ask = async (text: string, extra: object = {}, id?: number): Promise<Chat> => {
    const res = await h.send('POST', '/api/ai/chats' + (id ? '/' + id : ''), { text, ...extra });
    assert.equal(res.status, 202 - (id ? 2 : 0), JSON.stringify(res.body));
    return res.body;
  };
  /** Claude answers the question that waits; gives what it was asked. */
  async function answer(with_: object) {
    let asked: Parameters<Ask>[0] | undefined;
    assert.ok(await h.app.ai.work(async (q) => { asked = q; return { ...('parts' in with_ ? { proposals: [], scripts: [] } : {}), ...with_ }; }), 'a question waits');
    return { ...asked!, data: JSON.parse(asked!.user) };
  }
  const searches = () => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;
  return { h, chat, ask, answer, searches };
}
export const last = (c: Chat) => c.turns.at(-1)!;
