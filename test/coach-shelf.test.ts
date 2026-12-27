import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Ask } from '../server/ai-jobs.ts';
import { checked, MAX_FILE_TEXT } from '../server/coach-rules.ts';
import { app, DAY, last, rival, say, says, wants, wish } from './coach-app.ts';
import { startPostgresServer } from './harness.ts';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
type App = Awaited<ReturnType<typeof app>>;
const attach = async ({ h }: App, extra: object = {}) => {
  const { status, body } = await h.send('POST', '/api/ai/chat-files', { name: 'plan.txt', size: 100, kind: 'text', data: 'My plan: 41 videos about bees.', cut: false, ...extra });
  assert.equal(status, 201, JSON.stringify(body));
  return body;
};
/** One question with its answer. */
const chatted = async (a: App, question: string, text: string, id?: number, extra: object = {}) => {
  const { id: chat } = await a.ask(question, extra, id);
  await a.answer(says(say(text)));
  await a.chat(chat);
  return chat;
};
const titles = async ({ h }: App, query = '') => (await h.get('/api/ai/chats' + query)).body.chats.map((c: { title: string }) => c.title);
const page = async ({ h }: App, token: string) => { const res = await h.raw('/shared/' + token); return { status: res.status, headers: res.headers, html: await res.text() }; };

test('projects keep chats together; names, moving and deleting', async (t) => {
  const a = await app(t), { h } = a;
  const project = (await h.send('POST', '/api/ai/chat-projects', { name: ' Bees ' })).body;
  assert.deepEqual([project.name, project.chats], ['Bees', 0]);
  const inside = await chatted(a, 'About bees', 'Fine.', undefined, { project: project.id }), outside = await chatted(a, 'About ants', 'Fine.');
  assert.deepEqual([await titles(a, '?project=' + project.id), await titles(a, '?project=0'), await titles(a)], [['About bees'], ['About ants'], ['About ants', 'About bees']]);
  assert.equal((await h.send('POST', `/api/ai/chats/${outside}/details`, { project: project.id })).status, 204);
  assert.equal((await h.send('POST', `/api/ai/chats/${outside}/details`, { title: 'Ants, renamed' })).status, 204);
  assert.deepEqual([(await a.chat(outside)).title, (await a.chat(outside)).projectId], ['Ants, renamed', project.id]);
  assert.equal((await h.send('POST', '/api/ai/chat-projects/' + project.id, { name: 'Insects' })).status, 204);
  assert.deepEqual((await h.get('/api/ai/chat-projects')).body.projects, [{ id: project.id, name: 'Insects', chats: 2 }]);
  assert.equal((await h.send('POST', `/api/ai/chats/${inside}/details`, { project: null })).status, 204);
  assert.equal((await h.send('DELETE', '/api/ai/chat-projects/' + project.id)).status, 204);
  assert.deepEqual((await titles(a, '?project=0')).length, 2, 'its chats stay');
  for (const [path, body] of [['/api/ai/chat-projects', { name: '' }], ['/api/ai/chat-projects', { name: 'x'.repeat(81) }], [`/api/ai/chats/${inside}/details`, { title: ' ' }], [`/api/ai/chats/${inside}/details`, { project: 99 }], [`/api/ai/chats/${inside}/details`, {}], ['/api/ai/chats', { text: 'x', project: 99 }]] as const) assert.equal((await h.send('POST', path, body)).status, 400, path);
  assert.equal((await h.send('POST', '/api/ai/chats/99/details', { title: 'x' })).status, 404);
  assert.equal((await h.send('POST', '/api/ai/chat-projects/99', { name: 'x' })).status, 404);
});

test('search finds words in names, questions and answers, and nothing of how an answer is stored', async (t) => {
  const a = await app(t);
  const id = await chatted(a, 'How do bees sleep?', 'They hang from “flowers”.');
  await chatted(a, 'Other', 'Nothing here.');
  await a.h.send('POST', `/api/ai/chats/${id}/details`, { title: 'Night life' });
  for (const q of ['night', 'BEES SLEEP', 'from “flowers”', '%']) assert.deepEqual(await titles(a, '?q=' + encodeURIComponent(q)), q === '%' ? [] : ['Night life'], q);
  for (const q of ['parts', 'kind', '_', 'zebra']) assert.deepEqual(await titles(a, '?q=' + q), [], q);
  for (const bad of ['?q=' + 'x'.repeat(101), '?project=x', '?show=0']) assert.equal((await a.h.get('/api/ai/chats' + bad)).status, 400);
});

test('a file goes with the question and the ones after it, its numbers count, and it never reaches Groq', async (t) => {
  const a = await app(t), file = await attach(a, { cut: true });
  assert.deepEqual(file, { id: file.id, name: 'plan.txt', kind: 'text', cut: true, kept: true });
  const { id } = await a.ask('Is my plan good?', { files: [file.id] });
  assert.deepEqual([last(await a.chat(id)).files.map((f) => f.name), last(await a.chat(id)).used], [['plan.txt'], [{ n: 1, title: 'File: plan.txt', page: '', ok: true }]]);
  assert.deepEqual((await a.h.app.store.get('SELECT picture FROM ai_jobs')), { picture: 'files:' });
  assert.equal(await a.h.app.ai.work(async () => assert.fail('Groq must not get it'), 'groq'), false);
  const first = await a.answer(says(say('You plan 41 videos. That is 17 too many.', [1])));
  assert.deepEqual([first.data.lookups[0].what, first.data.lookups[0].data.content, 'note' in first.data.lookups[0].data], ['File: plan.txt', 'My plan: 41 videos about bees.', true]);
  assert.match(first.system, /never a wish of the owner/);
  assert.deepEqual([last(await a.chat(id)).answer!.parts[0].text, last(await a.chat(id)).answer!.left], ['You plan 41 videos.', 1]);
  const { store } = a.h.app;
  assert.ok(!JSON.stringify([await store.all('SELECT * FROM ai_jobs'), await store.all('SELECT * FROM chat_turns')]).includes('about bees'), 'the text is only kept once');
  await a.ask('And now?', {}, id);
  assert.equal((await a.answer(says(say('Good.')))).data.lookups[0].data.content, 'My plan: 41 videos about bees.');
  await a.chat(id);
  await a.ask('Stop this', {}, id);
  await a.h.send('POST', `/api/ai/chats/${id}/stop`, {});
  assert.ok(!JSON.stringify(await store.all('SELECT * FROM ai_jobs')).includes('about bees'), 'also when I stop it');
  assert.equal((await a.h.send('DELETE', '/api/ai/chat-files/' + file.id)).status, 404, 'it belongs to the question now');
  assert.equal((await a.h.send('POST', '/api/ai/chats', { text: 'x', files: [file.id] })).status, 400, 'and to one question only');
});

test('a picture is shown to Claude, and numbers read from it stay, marked as not checked', async (t) => {
  const a = await app(t), one = await attach(a, { name: 'a.png', kind: 'picture', data: JPG }), two = await attach(a);
  const { id } = await a.ask('What does it show?', { files: [one.id, two.id] });
  let asked: Parameters<Ask>[0] | undefined;
  await a.h.app.ai.work(async (q) => { asked = q; return { ...says(say('It shows 5,432 views.', [1]), say('Another 5,432 views.', [2])), proposals: [], scripts: [] }; });
  assert.deepEqual([asked!.pictures, asked!.picture], [[{ type: 'image/jpeg', base64: JPG }], undefined]);
  assert.deepEqual(JSON.parse(asked!.user).lookups[0].data, { picture: 1 });
  assert.deepEqual(last(await a.chat(id)).answer, { parts: [say('It shows 5,432 views.', [1])], left: 1, seen: 1 });
  assert.deepEqual(checked([say('It has 7 views.', [1])], [['File: a.png', { picture: 1 }]], '', [1]).seen, 1);
});

test('files are kept for 30 days, those never asked with for one', async (t) => {
  const a = await app(t), file = await attach(a), left = await attach(a);
  const { id } = await a.ask('Read it', { files: [file.id] });
  await a.answer(says(say('Done.')));
  await a.chat(id);
  const alone = await chatted(a, 'Read this too', 'Done.', undefined, { files: [(await attach(a)).id] });
  a.h.clock.advance(2 * DAY);
  await a.h.app.jobs.run('daily');
  assert.ok(!(await a.h.app.store.all<{ id: number }>('SELECT id FROM chat_files')).some((f) => f.id === left.id));
  assert.equal((await a.h.send('POST', '/api/ai/chats', { text: 'x', files: [left.id] })).status, 400);
  a.h.clock.advance(27 * DAY);
  await a.ask('Nobody reads this answer', {}, id);
  a.h.clock.advance(2 * DAY);
  await a.h.app.jobs.run('daily');
  await a.h.app.ai.seen();
  assert.deepEqual([(await a.chat(id)).turns[0].files[0].kept, (await a.chat(id)).turns[0].files[0].name], [false, 'plan.txt']);
  assert.deepEqual(await a.h.app.store.all('SELECT data FROM chat_files WHERE data IS NOT NULL'), []);
  assert.ok(!JSON.stringify(await a.h.app.store.all('SELECT input FROM ai_jobs')).includes('about bees'));
  await a.h.app.store.run('DELETE FROM ai_jobs');
  await a.h.send('POST', `/api/ai/chats/${alone}/again`, {});
  assert.match((await a.answer(says(say('Gone.')))).data.lookups[0].data.notAvailable, /30 days/);
  for (const chat of [id, alone]) await a.h.send('DELETE', '/api/ai/chats/' + chat);
  assert.deepEqual(await a.h.app.store.all('SELECT id FROM chat_files'), [], 'a deleted chat takes its files along');
});

test('bad files are refused, and one taken back is gone', async (t) => {
  const a = await app(t), good = { name: 'a.txt', size: 5, kind: 'text', data: 'Hello', cut: false };
  for (const bad of [{ name: '' }, { size: 20 * 1024 * 1024 + 1 }, { size: '5' }, { data: ' ' }, { data: 5 }, { data: 'x'.repeat(MAX_FILE_TEXT + 1) }, { kind: 'video' }, { kind: 'picture' }, { kind: 'picture', data: Buffer.from('<svg/>').toString('base64') }]) {
    assert.equal((await a.h.send('POST', '/api/ai/chat-files', { ...good, ...bad })).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  const file = await attach(a);
  assert.equal((await a.h.send('DELETE', '/api/ai/chat-files/' + file.id)).status, 204);
  for (const files of [[file.id], 'x', ['1'], [1, 2, 3, 4, 5, 6]]) assert.equal((await a.h.send('POST', '/api/ai/chats', { text: 'x', files })).status, 400);
  assert.deepEqual(await a.h.app.store.all('SELECT id FROM chats'), [], 'no empty chat is left behind');
  await a.h.app.store.run("INSERT INTO chat_files (channel_id, name, kind, data, cut, made_at) SELECT channel_id, 'big', 'text', repeat('x', 30000000), 0, made_at FROM (SELECT channel_id, linked_at AS made_at FROM accounts LIMIT 1) x");
  assert.match((await a.h.send('POST', '/api/ai/chat-files', good)).body.error, /fill the space/);
});

test('my skills go along with every question while they are on, with their earlier versions', async (t) => {
  const a = await app(t), { h } = a, words = { name: 'Title check', description: 'When I ask for titles', instructions: 'Always give 13 titles.' };
  const skill = (await h.send('POST', '/api/ai/chat-skills', words)).body, path = '/api/ai/chat-skills/' + skill.id;
  assert.deepEqual([skill.on, skill.version], [true, 1]);
  const { id } = await a.ask('Titles?');
  const asked = await a.answer(says(say('Here are 13 titles. And 14 more.')));
  assert.deepEqual([asked.data.skills, /"skills"/.test(asked.system)], [[words], true]);
  assert.deepEqual(last(await a.chat(id)).answer!.parts[0].text, 'Here are 13 titles.');
  const next = (await h.send('POST', path, { ...words, instructions: 'Give few.', seen: 1 })).body;
  assert.deepEqual([next.version, next.instructions], [2, 'Give few.']);
  assert.equal((await h.send('POST', path, { ...words, seen: 1 })).status, 400, 'changed in another window');
  assert.deepEqual((await h.get(path + '/versions')).body.versions.map((v: { version: number; instructions: string }) => [v.version, v.instructions]), [[1, words.instructions]]);
  assert.equal((await h.send('POST', path, { on: false })).body.on, false);
  await a.ask('Titles?', {}, id);
  assert.ok(!('skills' in (await a.answer(says(say('Ok.')))).data));
  for (const bad of [{ name: 'x'.repeat(81) }, { description: 'x'.repeat(241) }, { instructions: 'x'.repeat(12_001) }, { name: '' }]) assert.equal((await h.send('POST', '/api/ai/chat-skills', { ...words, ...bad })).status, 400);
  assert.equal((await h.send('POST', '/api/ai/chat-skills', { name: 'x'.repeat(80), description: 'x'.repeat(240), instructions: 'x'.repeat(12_000) })).status, 201);
  for (let i = 0; i < 4; i++) assert.equal((await h.send('POST', '/api/ai/chat-skills', words)).body.on, true);
  assert.equal((await h.send('POST', '/api/ai/chat-skills', words)).body.on, false, 'no room for a sixth');
  assert.match((await h.send('POST', path, { on: true })).body.error, /At most 5/);
  assert.equal((await h.send('DELETE', path)).status, 204);
  assert.deepEqual([(await h.send('POST', path, { on: true })).status, (await h.get(path + '/versions')).body.versions], [404, []]);
});

test('a shared link shows that chat only, as it was, until it is switched off', async (t) => {
  const a = await app(t), { h } = a;
  assert.equal((await h.send('POST', `/api/ai/chats/${(await a.ask('Not answered')).id}/share`, {})).status, 400);
  await h.app.ai.work(async () => says(say('x')));
  const file = await attach(a, { name: 'secret-file.txt' });
  const id = await chatted(a, 'Is <b>this</b> good?', 'Yes & "no" <script>alert(1)</script>', undefined, { picks: [{ kind: 'channel', id: rival.id }] });
  const other = await chatted(a, 'Another chat of mine', 'Secret.');
  assert.equal((await a.chat(id)).share, null);
  assert.equal((await h.send('POST', `/api/ai/chats/${id}/share`, {})).status, 204);
  const { token } = (await a.chat(id)).share!;
  assert.match(token, /^[\w-]{43}$/);
  const shown = await page(a, token);
  assert.equal(shown.status, 200);
  assert.match(shown.html, /Is &#60;b&#62;this&#60;\/b&#62; good\?/);
  assert.ok(!/<script|Another chat|Secret|secret-file|about bees|agentdesk/i.test(shown.html));
  assert.match(shown.html, /@Rival/);
  assert.match(shown.headers.get('content-security-policy')!, /default-src 'none'/);
  assert.deepEqual([shown.headers.get('x-robots-tag')?.includes('noindex'), shown.headers.get('cache-control'), shown.headers.get('referrer-policy'), shown.headers.get('set-cookie')], [true, 'no-store', 'no-referrer', null]);

  h.clock.advance(60_000);
  await h.app.ai.seen();
  await chatted(a, 'Asked later', 'Later answer.', id);
  assert.ok(!(await page(a, token)).html.includes('Later'), 'what I ask afterwards is not shown');
  assert.equal((await a.chat(id)).share!.newer, 1);
  await h.send('POST', `/api/ai/chats/${id}/share`, {});
  assert.ok((await page(a, token)).html.includes('Later answer.'), 'until I say so, with the same link');

  await h.send('POST', `/api/ai/chats/${id}/again`, {});
  await a.answer(says(say('Another answer.')));
  await a.chat(id);
  assert.ok(!/Later answer|Another answer/.test((await page(a, token)).html), 'an answer made after sharing is not shown either, at the same moment too');

  await a.ask('With a file', { files: [file.id] }, id);
  await a.answer(says(say('The plan is about bees.', [1])));
  await a.chat(id);
  await chatted(a, 'And what else?', 'Bees again.', id);
  assert.deepEqual((await a.chat(id)).personal, { analytics: 0, files: 2 });
  assert.match((await h.send('POST', `/api/ai/chats/${id}/share`, {})).body.error, /files/);
  await h.send('POST', `/api/ai/chats/${id}/share`, { private: false });
  assert.ok(!/bees|With a file/i.test((await page(a, token)).html), 'what may come from my file needs my yes');
  assert.equal((await a.chat(id)).share!.newer, 0);
  await h.send('POST', `/api/ai/chats/${id}/share`, { private: true });
  assert.match((await page(a, token)).html, /The plan is about bees/);
  assert.ok(!(await page(a, token)).html.includes('secret-file'));

  assert.equal((await h.send('DELETE', `/api/ai/chats/${id}/share`)).status, 204);
  assert.deepEqual([(await page(a, token)).status, (await a.chat(id)).share], [404, null]);
  await h.send('POST', `/api/ai/chats/${id}/share`, { private: false });
  assert.notEqual((await a.chat(id)).share!.token, token);
  assert.equal((await page(a, token)).status, 404, 'an old link stays dead');
  for (const bad of ['x', '', String(other), 'x'.repeat(43), token + 'x', '%00']) assert.equal((await page(a, bad)).status, 404, bad);
  const now = (await a.chat(id)).share!.token;
  await h.send('DELETE', '/api/ai/chats/' + id);
  assert.equal((await page(a, now)).status, 404);
});

test('a shared link shows my Analytics only after my yes, and only while my channel is connected; on a real database too', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);
  const a = await app(t, { connected: true, env: { DATABASE_URL: pg.url } }), { h } = a;
  const { id } = await a.ask('How do people find my hidden thing?');
  await a.answer(wants(wish('my-analytics')));
  await a.chat(id);
  await a.answer(says(say('“claude skills” brought 777 views.', [1])));
  assert.deepEqual((await a.chat(id)).personal, { analytics: 1, files: 0 });
  assert.match((await h.send('POST', `/api/ai/chats/${id}/share`, {})).body.error, /private/);
  assert.equal((await h.send('POST', `/api/ai/chats/${id}/share`, { private: false })).status, 204);
  const { token } = (await a.chat(id)).share!;
  const without = (await page(a, token)).html;
  assert.ok(!/777|hidden thing/.test(without), 'not the name of the chat either: it is that question');
  assert.match(without, /One question of this chat is not shown/);
  await h.send('POST', `/api/ai/chats/${id}/share`, { private: true });
  assert.match((await page(a, token)).html, /777 views/);
  assert.equal((await titles(a, '?q=777')).length, 1);
  assert.equal((await titles(a, '?q=brought')).length, 1);
  await h.app.store.run("UPDATE accounts SET status = 'revoked'");
  assert.ok(!/777|hidden thing/.test((await page(a, token)).html));
  assert.deepEqual(await titles(a, '?q=brought'), [], 'and search does not find what I may not see');
  await h.app.store.run("UPDATE accounts SET status = 'ok'");
  await h.send('DELETE', '/api/analytics/connection');
  assert.ok(!(await page(a, token)).html.includes('777'));
  const file = await attach(a), skill = await h.send('POST', '/api/ai/chat-skills', { name: 'a', description: 'b', instructions: 'c' });
  assert.deepEqual([file.kept, skill.status, (await h.send('POST', '/api/ai/chat-projects', { name: 'x' })).status], [true, 201, 201]);
});

test('all of it belongs to the channel: with another one connected I see and reach nothing of it', async (t) => {
  const a = await app(t), { h } = a, file = await attach(a), project = (await h.send('POST', '/api/ai/chat-projects', { name: 'Bees' })).body.id;
  const skill = (await h.send('POST', '/api/ai/chat-skills', { name: 'Bee skill', description: 'x', instructions: 'Bee instructions' })).body.id;
  const id = await chatted(a, 'About bees', 'Fine.', undefined, { project });
  await h.send('POST', `/api/ai/chats/${id}/share`, {});
  await h.app.store.run('UPDATE accounts SET channel_id = $1, handle = $2', [rival.id, rival.handle]);
  for (const path of ['chats', 'chats?q=bees', 'chats?project=' + project, 'chat-projects', 'chat-skills', `chat-skills/${skill}/versions`]) assert.deepEqual(Object.values((await h.get('/api/ai/' + path)).body)[0], [], path);
  for (const [method, path, body] of [['GET', 'chats/' + id], ['POST', `chats/${id}/details`, { title: 'x' }], ['POST', `chats/${id}/share`, {}], ['DELETE', `chats/${id}/share`], ['POST', 'chat-projects/' + project, { name: 'x' }], ['DELETE', 'chat-projects/' + project],
    ['DELETE', 'chat-files/' + file.id], ['POST', 'chat-skills/' + skill, { on: false }], ['DELETE', 'chat-skills/' + skill]] as [string, string, object?][]) assert.equal((await h.send(method, '/api/ai/' + path, body)).status, 404, `${method} ${path}`);
  for (const body of [{ files: [file.id] }, { project }]) assert.equal((await h.send('POST', '/api/ai/chats', { text: 'x', ...body })).status, 400);
  await a.ask('My other channel');
  assert.ok(!('skills' in (await a.answer(says(say('Ok.')))).data));
});
