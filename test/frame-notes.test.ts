import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_NOTES, MAX_VISITOR_NOTES, secondText } from '../server/frame-note-rules.ts';
import type { FrameReview } from '../server/frame-notes.ts';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-28T04:00:00Z', DAY = 86_400_000;
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk');
const first = fakeVideo(mine, NOW, { id: 'firsttttttt', title: 'First cut' }), second = fakeVideo(mine, NOW, { id: 'secondddddd', title: 'Second cut' });
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

async function start(t: TestContext) {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ channels: [mine], uploads: [first, second] }) });
  t.after(h.close);
  /** One call that must work; gives the review as it is then. */
  const does = async (method: string, path: string, body?: unknown, status = 200): Promise<FrameReview> => {
    const res = await h.send(method, '/api/reviews' + path, body);
    assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const review = await does('POST', '', { name: 'Skills video', video: 'https://youtu.be/firsttttttt' }, 201);
  return { h, does, review, at: '/' + review.id, v1: review.versions[0].id };
}
type App = Awaited<ReturnType<typeof start>>;
const refused = async ({ h }: App, method: string, path: string, body: unknown, words: RegExp, status = 400) => {
  const res = await h.send(method, '/api/reviews' + path, body);
  assert.equal(res.status, status, `${method} ${path} ${JSON.stringify(body)}`);
  assert.match(res.body.error, words);
};

/** The shared page as a visitor gets it: what its script is given, or null for the page without a review. */
async function visit({ h }: App, link: string) {
  const res = await h.raw(link), html = await res.text(), data = html.match(/<script type="application\/json" id="review">(.*?)<\/script>/)?.[1];
  return { status: res.status, headers: res.headers, html, review: data ? JSON.parse(data) : null };
}
const writes = ({ h }: App, link: string, body: unknown, headers: Record<string, string> = {}) =>
  h.raw(link + '/notes', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('a time reads as on YouTube, with the tenth where there is one', () => {
  assert.deepEqual([0, 7.5, 65.3, 65, 59.96, 3_600, 3_725.1].map(secondText), ['0:00', '0:07.5', '1:05.3', '1:05', '1:00', '1:00:00', '1:02:05.1']);
});

test('notes are pinned to a time, come in the order of the video, and can be marked as done, changed and deleted', async (t) => {
  const a = await start(t), { does, at, v1 } = a;
  assert.deepEqual([a.review.name, a.review.versions, a.review.notes, a.review.share], ['Skills video', [{ id: v1, number: 1, videoId: 'firsttttttt', madeAt: '2026-12-28T04:00:00.000Z' }], [], null]);
  await does('POST', at + '/notes', { version: v1, at: 65.34, text: ' Cut this pause ' }, 201);
  let r = await does('POST', at + '/notes', { version: v1, at: 3, text: 'Louder', picture: JPG }, 201);
  assert.deepEqual(r.notes.map((n) => [n.at, n.text, n.author, n.picture, n.done]), [[3, 'Louder', null, true, false], [65.3, 'Cut this pause', null, false, false]]);

  const picture = await a.h.raw(`/api/reviews${at}/notes/${r.notes[0].id}/picture`);
  assert.deepEqual([picture.status, picture.headers.get('content-type'), picture.headers.get('x-content-type-options')], [200, 'image/jpeg', 'nosniff']);
  assert.equal((await a.h.raw(`/api/reviews${at}/notes/${r.notes[1].id}/picture`)).status, 404, 'no drawing');

  r = await does('POST', `${at}/notes/${r.notes[1].id}`, { done: true });
  r = await does('POST', `${at}/notes/${r.notes[1].id}`, { text: 'Cut from 1:05' });
  assert.deepEqual([r.notes[1].text, r.notes[1].done], ['Cut from 1:05', true]);
  assert.deepEqual((await a.h.get('/api/reviews')).body.reviews.map((x: any) => [x.name, x.versions, x.open, x.notes, x.shared]), [['Skills video', 1, 1, 2, false]]);
  r = await does('DELETE', `${at}/notes/${r.notes[0].id}`);
  assert.equal(r.notes.length, 1);
  assert.equal((await does('POST', at, { name: 'Skills, final' })).name, 'Skills, final');
  await does('DELETE', at, undefined, 204);
  assert.deepEqual([(await a.h.get('/api/reviews')).body.reviews, await a.h.app.store.all('SELECT id FROM review_notes')], [[], []]);
});

test('what cannot be a review, a version or a note is refused in plain words', async (t) => {
  const a = await start(t), { at, v1 } = a;
  await refused(a, 'POST', '', { name: '', video: first.id }, /name/i);
  await refused(a, 'POST', '', { name: 'x', video: 'not a video' }, /YouTube video link/);
  await refused(a, 'POST', '', { name: 'x', video: 'privateeeee' }, /Unlisted/, 404);
  await refused(a, 'POST', at + '/versions', { video: 'privateeeee' }, /Unlisted/, 404);
  const note = { version: v1, at: 1, text: 'x' };
  for (const [change, words] of [
    [{ at: -1 }, /at must/], [{ at: 'x' }, /at must/], [{ at: 43_201 }, /at must/], [{ text: ' ' }, /Write/], [{ text: 'x'.repeat(1_001) }, /1,?000/], [{ version: 99 }, /version/],
    [{ picture: Buffer.from('<svg>').toString('base64') }, /picture/], [{ picture: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500_000)]).toString('base64') }, /picture/],
  ] as [object, RegExp][]) await refused(a, 'POST', at + '/notes', { ...note, ...change }, words);
  for (const [method, path, body] of [['GET', '/99'], ['POST', '/99', { name: 'x' }], ['DELETE', '/99'], ['POST', '/99/notes', note], ['POST', at + '/notes/99', { done: true }], ['DELETE', at + '/notes/99'], ['DELETE', at + '/versions/99'], ['POST', '/99/share', { days: 7 }]] as const) {
    assert.equal((await a.h.send(method, '/api/reviews' + path, body)).status, 404, `${method} ${path}`);
  }
});

test('versions: each has its own notes, and the last one cannot be deleted', async (t) => {
  const a = await start(t), { does, at, v1 } = a;
  await does('POST', at + '/notes', { version: v1, at: 5, text: 'Old' }, 201);
  let r = await does('POST', at + '/versions', { video: second.id }, 201);
  const v2 = r.versions[1].id;
  assert.deepEqual(r.versions.map((v) => [v.number, v.videoId]), [[1, first.id], [2, second.id]]);
  r = await does('POST', at + '/notes', { version: v2, at: 2, text: 'New' }, 201);
  assert.deepEqual(r.notes.map((n) => [n.version, n.text]), [[v1, 'Old'], [v2, 'New']]);
  r = await does('DELETE', `${at}/versions/${v1}`);
  assert.deepEqual([r.versions.map((v) => v.number), r.notes.map((n) => n.text)], [[2], ['New']]);
  await refused(a, 'DELETE', `${at}/versions/${v2}`, undefined, /only version/);
  assert.equal((await does('POST', at + '/versions', { video: first.id }, 201)).versions[1].number, 3);
});

test('a review has no link until I make one; with it anybody can look and write, without an account', async (t) => {
  const a = await start(t), { does, at, v1 } = a;
  let r = await does('POST', at + '/notes', { version: v1, at: 5, text: '</script><b>Mine</b>', picture: JPG }, 201);
  const mineId = r.notes[0].id;
  assert.equal(r.share, null);
  r = await does('POST', at + '/share', { days: null });
  const link = r.share!.path;
  assert.match(link, /^\/shared\/review\/[\w-]{43}$/);
  assert.equal(r.share!.until, null);

  const page = await visit(a, link);
  assert.equal(page.status, 200);
  assert.deepEqual([page.review.name, page.review.versions, page.review.notes], ['Skills video', [{ id: v1, number: 1, videoId: first.id }], [{ id: mineId, version: v1, at: 5, text: '</script><b>Mine</b>', author: null, picture: true, done: false }]]);
  assert.doesNotMatch(page.html, /<b>Mine/, 'nothing written in a note is HTML');
  const script = page.html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)![1];
  new Function(script); // it can be read as JavaScript
  const pageText = new Function(script.match(/const secondText=.*$/m)![0] + 'return secondText')();
  for (const x of [0, 7.5, 65.3, 59.96, 3_725.1]) assert.equal(pageText(x), secondText(x), 'times read the same as in the app');
  const policy = page.headers.get('content-security-policy')!, nonce = policy.match(/script-src 'nonce-([\w-]{20,})' https:\/\/www\.youtube\.com;/)?.[1];
  assert.ok(nonce && page.html.includes(`<script nonce="${nonce}">`), policy);
  assert.notEqual((await visit(a, link)).headers.get('content-security-policy'), policy, 'a new one each time');
  assert.deepEqual([page.headers.get('referrer-policy'), page.headers.get('x-robots-tag'), page.headers.get('cache-control')], ['strict-origin', 'noindex, nofollow, noarchive', 'no-store'], 'YouTube plays nothing on a page that hides its address; the secret part is never sent');
  assert.equal((await a.h.raw(`${link}/pictures/${mineId}`)).status, 200);

  const sent = await writes(a, link, { version: v1, at: 7.25, author: ' Sam ', text: 'Nice <i>shot</i>', picture: JPG, done: true });
  assert.equal(sent.status, 201);
  const note = JSON.parse(await sent.text());
  assert.deepEqual({ ...note, id: 0 }, { id: 0, version: v1, at: 7.3, text: 'Nice <i>shot</i>', author: 'Sam', picture: false, done: false }, 'a visitor sends words only');
  assert.deepEqual((await does('GET', at)).notes.map((n) => [n.author, n.text]), [[null, '</script><b>Mine</b>'], ['Sam', 'Nice <i>shot</i>']]);
  await refused(a, 'POST', `${at}/notes/${note.id}`, { text: 'Bad shot' }, /somebody else/);
  assert.equal((await does('POST', `${at}/notes/${note.id}`, { done: true })).notes[1].done, true, 'but I can mark it');
});

test('the link lets nobody do more than look and write, and stops when it is switched off or over', async (t) => {
  const a = await start(t), { h, does, at, v1 } = a, note = { version: v1, at: 1, author: 'Sam', text: 'Hi' };
  const other = await does('POST', '', { name: 'Another', video: second.id }, 201);
  const hidden = (await does('POST', `/${other.id}/notes`, { version: other.versions[0].id, at: 1, text: 'Secret', picture: JPG }, 201)).notes[0].id;
  const link = (await does('POST', at + '/share', { days: 7 })).share!;
  assert.equal(link.until, '2027-01-04T04:00:00.000Z');
  for (const [change, status] of [[{ version: other.versions[0].id }, 400], [{ author: '' }, 400], [{ author: 'x'.repeat(41) }, 400], [{ text: '' }, 400], [{ at: null }, 400]] as const) assert.equal((await writes(a, link.path, { ...note, ...change })).status, status, JSON.stringify(change));
  assert.equal((await h.raw(`${link.path}/pictures/${hidden}`)).status, 404, 'a picture of another review');
  assert.equal((await writes(a, link.path, note, { host: 'evil.example' })).status, 403);
  assert.equal((await writes(a, link.path, note, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await h.raw(link.path + '/notes', { method: 'DELETE' })).status, 404);

  assert.deepEqual((await does('POST', at + '/share', { days: 30 })).share, { path: link.path, until: '2027-01-27T04:00:00.000Z' }, 'the same link, longer');
  h.clock.advance(30 * DAY);
  for (const [path, body] of [['', null], ['/notes', note]] as const) assert.equal((body ? await writes(a, link.path, body) : await h.raw(link.path + path)).status, 404);
  assert.equal((await does('GET', at)).share, null, 'over is the same as off');
  const next = (await does('POST', at + '/share', { days: null })).share!;
  assert.notEqual(next.path, link.path, 'a link that is over never comes back');
  await does('DELETE', at + '/share');
  assert.equal((await visit(a, next.path)).review, null);
  assert.equal((await writes(a, next.path, note)).status, 404);
  assert.equal((await visit(a, '/shared/review/' + 'x'.repeat(43))).status, 404);
  assert.equal((await visit(a, '/shared/review/short')).status, 404);
  await refused(a, 'POST', at + '/share', { days: 5 }, /days/);
});

test('visitors cannot flood a review: 20 notes in 10 minutes, and never more than it can hold', async (t) => {
  const a = await start(t), { h, does, at, v1 } = a, note = { version: v1, at: 1, author: 'Sam', text: 'Hi' };
  const link = (await does('POST', at + '/share', { days: null })).share!.path;
  for (let i = 0; i < 20; i++) assert.equal((await writes(a, link, note)).status, 201);
  const full = await writes(a, link, note);
  assert.equal(full.status, 429);
  assert.match(JSON.parse(await full.text()).error, /minutes/);
  assert.equal((await does('POST', at + '/notes', { version: v1, at: 1, text: 'I still can' }, 201)).notes.length, 21);
  h.clock.advance(11 * 60_000);
  assert.equal((await writes(a, link, note)).status, 201);
  await h.app.store.run("INSERT INTO review_notes (version_id, at_second, text, author, made_at) SELECT $1, 1, 'x', 'Sam', $2 FROM generate_series(1, $3::int)", [v1, NOW, MAX_VISITOR_NOTES - 22]);
  assert.equal((await writes(a, link, note)).status, 400);
  await does('POST', at + '/notes', { version: v1, at: 1, text: 'There is room left for mine' }, 201);
  await h.app.store.run("INSERT INTO review_notes (version_id, at_second, text, made_at) SELECT $1, 1, 'x', $2 FROM generate_series(1, $3::int)", [v1, NOW, MAX_NOTES - MAX_VISITOR_NOTES - 1]);
  await refused(a, 'POST', at + '/notes', { version: v1, at: 1, text: 'x' }, /500 notes/);
});
