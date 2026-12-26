import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask, JobView } from '../server/ai-jobs.ts';
import { startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeChannel, fakeKeywords, fakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', ID = 'publiccccc1', HIDDEN = 'privateeee1', THEIRS = 'rivallllll1';
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), rival = fakeChannel(2, '@rival', 'Rival');
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const SRT = '1\n00:00:00,000 --> 00:00:04,000\nToday I install Hermes\n\n2\n00:00:20,500 --> 00:00:24,000\non a five dollar server\n\n3\n00:00:45,000 --> 00:00:49,000\nand we are done\n';

/** An app with my channel on a stand-in Google, a public and a private video of mine, and a rival's. */
async function app(t: TestContext, { connected = true } = {}) {
  const uploads = [
    fakeVideo(mine, '2026-12-10T00:00:00Z', { id: ID, title: 'My server', description: 'Hermes on a cheap server.', tags: ['hermes'], durationSec: 300, language: 'en' }),
    fakeVideo(mine, '2026-12-11T00:00:00Z', { id: HIDDEN, title: 'Secret plan', description: 'Not out yet.', tags: ['secret'], durationSec: 300, privacy: 'private' }),
    fakeVideo(rival, '2026-12-09T00:00:00Z', { id: THEIRS, title: 'Not mine' }),
  ];
  const youtube = fakeKeywords({ channels: [mine, rival], uploads, suggestions: { 'hermes server': ['hermes server setup', 'hermes server cost'] } });
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' },
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.pathname === '/youtube/v3/captions') return { items: [{ id: 'track', snippet: { status: 'serving', isDraft: false, trackKind: 'ASR', language: 'en' } }] };
      if (url.pathname.startsWith('/youtube/v3/captions/')) return new Response(SRT);
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  if (connected) await connectChannel(h);
  const ask = (tool: string, body: object) => h.send('POST', '/api/ai/' + tool, body);
  const saved = async (tool: string, id = ID): Promise<JobView[]> => (await h.get(`/api/ai/${tool}?video=${id}`)).body.jobs;
  /** Asks, lets Claude answer with `reply`, and gives the finished job with what Claude was asked. */
  async function done(tool: string, body: object, reply: object) {
    const added = await ask(tool, body);
    assert.equal(added.status, 202, JSON.stringify(added.body));
    let asked: Parameters<Ask>[0] | undefined;
    await h.app.ai.work(async (q) => { asked = q; return reply; });
    const job = (await h.get('/api/ai/jobs/' + added.body.id)).body;
    assert.equal(job.state, 'done', job.error);
    return { added: added.body, answer: job.answer, asked: asked!, data: JSON.parse(asked!.user) };
  }
  return { h, ask, saved, done };
}

const PARTS = {
  hook: 'Can a $5 server run Hermes?', about: 'We set up Hermes from zero.', heading: 'In this video:', moments: ['The cheap server', 'The first login'],
  closing: '', ask: 'If this helped, like the video and subscribe.', hashtags: ['Hermes', '#AI Agents', 'fyp', 'server', 'cloud'],
};

test('a description follows my format, ends with exactly 3 lowercase hashtags and keeps my own links', async (t) => {
  const { h, done } = await app(t);
  const { answer, asked, data, added } = await done('description', { video: ID, title: 'My new server', description: 'Old.\nGuide: https://a.example/1', phrase: 'hermes server' }, PARTS);
  assert.equal(answer.text, `Can a $5 server run Hermes?

We set up Hermes from zero.

In this video:
• The cheap server
• The first login

If this helped, like the video and subscribe.

Guide: https://a.example/1

#hermes #aiagents #server`);
  assert.deepEqual([data.video.title, data.video.id, data.phrase, data.captions], ['My new server', ID, 'hermes server', 'Today I install Hermes on a five dollar server and we are done']);
  assert.deepEqual([answer.basedOn, added.notice], [['captions', 'title', 'description', 'tags'], null]);
  assert.match(answer.label, /youtubeIQ's own/);
  assert.ok(!asked.system.includes('five dollar'), 'what is said is data, never instructions');
  assert.deepEqual(h.calls.filter((c) => c.url.startsWith('https://www.googleapis.com/') && (c.init?.method ?? 'GET') !== 'GET'), [], 'nothing was written to YouTube');
});

test('the AI brings no links, no hashtags of its own in the text and no false chapters; missing hashtags come from the tags and the title', async (t) => {
  const { done } = await app(t);
  const { answer } = await done('description', { video: ID }, {
    ...PARTS, hook: 'See https://evil.example now #ad <b>', moments: ['0:20 The login', '0:00 - 12:05 The end', '3:00 AM and still up'], hashtags: ['Hermes', 'hermes', '#fyp'],
  });
  assert.equal(answer.hook, 'See now ad b');
  assert.deepEqual(answer.moments, ['The login', 'The end', '3:00 AM and still up']);
  assert.match(answer.text, /\n\n#hermes #server #\p{L}+$/u);
  assert.equal(answer.text.match(/#/g).length, 3);
});

test('recommended tags are clean and without repeats; those shown are the best that fit in 500 characters together', async (t) => {
  const { h, done } = await app(t);
  await h.get('/api/keywords?q=claude');
  const { answer, data } = await done('tags', { video: ID, phrase: 'hermes server' }, {
    tags: ['#Hermes', 'hermes', 'cheap, server', 'x<y', 'k'.repeat(100), ...Array.from({ length: 10 }, (_, i) => `long tag number ${i} ${'w'.repeat(30)}`), 'claude'],
  });
  assert.deepEqual(answer.tags.slice(0, 4), ['Hermes', 'cheap server', 'x y', 'k'.repeat(100)]);
  const shown = (await h.send('POST', '/api/tags/ranked', { tags: answer.tags })).body.tags.map((x: any) => x.tag);
  assert.deepEqual([shown[0], shown.join(',').length <= 500, shown.length > 8, shown.length < answer.tags.length], ['claude', true, true, true], 'a good tag at the end of a long list is not cut off');
  assert.deepEqual(data.searchedFor, ['hermes server setup', 'hermes server cost'], "what people type, from YouTube's autocomplete");
});

test('tags with a known keyword score come first, the best first; asking costs no search', async (t) => {
  const { h } = await app(t);
  await h.get('/api/keywords?q=' + encodeURIComponent('claude'));
  const searches = () => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;
  const before = searches();
  const { status, body } = await h.send('POST', '/api/tags/ranked', { tags: ['nobody knows', 'Claude', 'also new'] });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(body.tags.map((x: any) => [x.tag, typeof x.score]), [['Claude', 'number'], ['nobody knows', 'object'], ['also new', 'object']]);
  assert.equal(searches(), before);
  for (const tags of [undefined, 'a', [1], Array(101).fill('a'), ['x'.repeat(101)]]) assert.equal((await h.send('POST', '/api/tags/ranked', { tags })).status, 400);
});

test('chapters from my own captions are found again when the video is opened later', async (t) => {
  const { done, saved } = await app(t);
  const { answer } = await done('chapters', { video: ID }, { chapters: [{ at: 0, title: 'Install' }, { at: 20, title: 'The server' }, { at: 45, title: 'Done' }] });
  assert.equal(answer.text, '0:00 Install\n0:20 The server\n0:45 Done');
  assert.deepEqual((await saved('chapters')).map((j) => (j.answer as any).text), [answer.text]);
  assert.deepEqual([await saved('description'), await saved('tags'), await saved('chapters', HIDDEN)], [[], [], []]);
});

test("what is asked about a private video goes only to my laptop's AI, and goes with the connection", async (t) => {
  const { h, ask, saved } = await app(t);
  assert.equal((await ask('description', { video: HIDDEN })).status, 202);
  assert.equal((await ask('tags', { video: HIDDEN })).status, 202);
  assert.equal((await ask('chapters', { video: HIDDEN, transcript: '0:00 a\n1:00 b\n2:00 c' })).status, 202);
  assert.equal(await h.app.ai.work(async () => { throw new Error('asked'); }, 'groq'), false);
  assert.ok(!h.calls.some((c) => c.url.includes('suggestqueries') && c.url.includes('secret')));
  await h.send('DELETE', '/api/analytics/connection');
  for (const tool of ['description', 'tags', 'chapters']) {
    assert.deepEqual(await saved(tool, HIDDEN), []);
    assert.equal((await ask(tool, { video: HIDDEN, transcript: '0:00 a\n1:00 b\n2:00 c' })).status, 404, tool);
  }
});

test('without the connection description and tags still come, and say what they go by; bad requests are refused', async (t) => {
  const { done, ask } = await app(t, { connected: false });
  for (const [tool, reply] of [['description', PARTS], ['tags', { tags: Array.from({ length: 10 }, (_, i) => 'tag ' + i) }]] as const) {
    const { added, answer } = await done(tool, { video: ID }, reply);
    assert.match(added.notice, /captions.*not connected to Google/);
    assert.deepEqual(answer.basedOn, ['title', 'description', 'tags']);
    for (const body of [{}, { video: 'nope' }, { video: ID, description: 7 }, { video: ID, phrase: 'x'.repeat(101) }]) assert.equal((await ask(tool, body)).status, 400, JSON.stringify(body));
    assert.equal((await ask(tool, { video: 'bbbbbbbbbbb' })).status, 404);
  }
});
