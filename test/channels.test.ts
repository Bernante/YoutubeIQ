import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeYouTube } from './fake-youtube.ts';

const nate = fakeChannel(1, '@nateherk', 'Nate Herk | AI Automation');
const mine = fakeChannel(2, '@AgentDesk', 'Agent Desk');

async function app() {
  return startTestApp({ fixtures: fakeYouTube([nate, mine]) });
}

test('adding a channel by its YouTube URL tracks it with its stats', async (t) => {
  const h = await app();
  t.after(h.close);
  const added = await h.send('POST', '/api/channels', { input: 'https://www.youtube.com/@nateherk/videos' });
  assert.equal(added.status, 201);
  const { body } = await h.get('/api/channels');
  assert.deepEqual(body.channels.map((c: any) => ({ ...c, addedAt: undefined, statsAt: undefined })), [{
    id: nate.id, title: 'Nate Herk | AI Automation', handle: '@nateherk', thumbnail: `https://yt3.example/${nate.id}.jpg`,
    subscribers: 1000, views: 50_000, videoCount: 10, isMine: false, addedAt: undefined, statsAt: undefined,
  }]);
});

test('a channel can also be added by @handle, bare handle or channel ID, each costing 1 unit', async (t) => {
  for (const input of ['@NateHerk', 'nateherk', nate.id, `https://www.youtube.com/channel/${nate.id}`]) {
    const h = await app();
    t.after(h.close);
    const added = await h.send('POST', '/api/channels', { input });
    assert.equal(added.status, 201, input);
    assert.equal(added.body.channel.id, nate.id);
    assert.equal((await h.get('/api/quota')).body.used, 1);
  }
});

test('my own channel (AGENT_DESK_HANDLE) is marked as mine', async (t) => {
  const h = await app();
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.send('POST', '/api/channels', { input: '@nateherk' });
  const { body } = await h.get('/api/channels');
  assert.deepEqual(body.channels.map((c: any) => [c.handle, c.isMine]), [['@agentdesk', true], ['@nateherk', false]]);
});

test('adding a channel already tracked does nothing and says so, without spending quota', async (t) => {
  const h = await app();
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@nateherk' });
  const again = await h.send('POST', '/api/channels', { input: 'https://youtube.com/@NateHerk' });
  assert.equal(again.status, 200);
  assert.equal(again.body.status, 'already');
  assert.equal((await h.get('/api/channels')).body.channels.length, 1);
  assert.equal((await h.get('/api/quota')).body.used, 1);
});

test('an unknown channel gives a clear "not found" error', async (t) => {
  const h = await app();
  t.after(h.close);
  const res = await h.send('POST', '/api/channels', { input: '@nobody_here' });
  assert.equal(res.status, 404);
  assert.match(res.body.error, /Channel not found: @nobody_here/);
  assert.equal((await h.get('/api/channels')).body.channels.length, 0);
});

test('input that is not a channel is refused without calling YouTube', async (t) => {
  const h = await app();
  t.after(h.close);
  for (const input of ['https://www.youtube.com/watch?v=abc123', 'not a channel!', '']) {
    const res = await h.send('POST', '/api/channels', { input });
    assert.equal(res.status, 400, input);
  }
  assert.equal(h.calls.length, 0);
});

test('removing a channel stops tracking it and deletes its data', async (t) => {
  const h = await app();
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@nateherk' });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  assert.equal((await h.send('DELETE', `/api/channels/${nate.id}`)).status, 204);
  assert.deepEqual((await h.get('/api/channels')).body.channels.map((c: any) => c.id), [mine.id]);
  assert.equal((await h.send('DELETE', `/api/channels/${nate.id}`)).status, 404);
});

test('bulk add takes one channel per line and reports each line', async (t) => {
  const h = await app();
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  const text = '@nateherk\n\n  @agentdesk  \n@nobody_here\nnot a channel!\r\n';
  const res = await h.send('POST', '/api/channels/bulk', { text });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    added: ['@nateherk'],
    alreadyTracked: ['@agentdesk'],
    failed: [
      { line: '@nobody_here', error: 'Channel not found: @nobody_here' },
      { line: 'not a channel!', error: 'Not a channel URL, @handle or channel ID: not a channel!' },
    ],
  });
  assert.equal((await h.get('/api/channels')).body.channels.length, 2);
});

test('when the daily quota is used up, adding is refused with "quota used up"', async (t) => {
  const h = await app();
  t.after(h.close);
  await h.app.quota.charge(10_000);
  const res = await h.send('POST', '/api/channels', { input: '@nateherk' });
  assert.equal(res.status, 429);
  assert.match(res.body.error, /quota used up/);
  assert.equal(h.calls.length, 0);
});

test('a YouTube API error is passed on with its message', async (t) => {
  const h = await startTestApp({
    fixtures: () => Response.json({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }, { status: 400 }),
  });
  t.after(h.close);
  const res = await h.send('POST', '/api/channels', { input: '@nateherk' });
  assert.equal(res.status, 502);
  assert.match(res.body.error, /API key not valid/);
});

test('malformed requests get a 400, not a server error', async (t) => {
  const h = await app();
  t.after(h.close);
  assert.equal((await h.send('POST', '/api/channels', { input: 'https://www.youtube.com/%' })).status, 400);
  assert.equal((await h.send('POST', '/api/channels', null)).status, 400);
  assert.equal((await h.send('POST', '/api/channels/bulk', null)).status, 400);
});

test('other websites cannot call the API: non-JSON posts and foreign hosts are refused', async (t) => {
  const h = await app();
  t.after(h.close);
  // What a hidden form on another site can send without a CORS preflight.
  const form = await h.raw('/api/channels/bulk', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"text":"@nateherk"}' });
  assert.equal(form.status, 415);
  // DNS-rebinding: a page on evil.example resolved to 127.0.0.1 sends its own Host.
  const rebind = await h.raw('/api/channels', { headers: { host: 'evil.example:4545' } });
  assert.equal(rebind.status, 403);
  assert.equal(h.calls.length, 0);
});

test('bulk add takes at most 100 lines', async (t) => {
  const h = await app();
  t.after(h.close);
  const res = await h.send('POST', '/api/channels/bulk', { text: Array.from({ length: 101 }, (_, i) => `@ch${i}xx`).join('\n') });
  assert.equal(res.status, 400);
  assert.equal(h.calls.length, 0);
});

test('when YouTube cannot be reached, the error says so', async (t) => {
  const h = await startTestApp({ fixtures: () => { throw new TypeError('fetch failed'); } });
  t.after(h.close);
  const res = await h.send('POST', '/api/channels', { input: '@nateherk' });
  assert.equal(res.status, 502);
  assert.match(res.body.error, /Can't reach YouTube/);
});

test('two adds of the same new channel at once end with one tracked channel', async (t) => {
  const h = await app();
  t.after(h.close);
  const [a, b] = await Promise.all([
    h.send('POST', '/api/channels', { input: '@nateherk' }),
    h.send('POST', '/api/channels', { input: nate.id }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.equal((await h.get('/api/channels')).body.channels.length, 1);
});
