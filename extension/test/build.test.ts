import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { tempDir } from '../../test/harness.ts';
import { buildExtension, zip } from '../build.ts';
import { EXTENSION_ID, PUBLIC_KEY, SITE } from '../src/about.ts';

let folder = '', told: any;
before(async () => {
  folder = await buildExtension(join(tempDir('yiq-extension-'), 'built'));
  told = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));
});

test('it asks Chrome only for YouTube, our own address and its own storage', () => {
  assert.equal(SITE, 'https://youtube-iq-azure.vercel.app');
  assert.equal(told.manifest_version, 3);
  assert.deepEqual(told.permissions, ['storage']);
  assert.deepEqual(told.host_permissions, [SITE + '/*']);
  assert.deepEqual(told.content_scripts.flatMap((s: any) => s.matches), ['https://www.youtube.com/*']);
  assert.deepEqual(told.externally_connectable, { matches: [SITE + '/'] }, 'and only our own page may talk to it');
  for (const more of ['optional_permissions', 'optional_host_permissions', 'web_accessible_resources', 'content_security_policy']) assert.equal(told[more], undefined, more);
});

test('its ID is the one our page looks for', () => {
  const hash = createHash('sha256').update(Buffer.from(PUBLIC_KEY, 'base64')).digest('hex').slice(0, 32);
  assert.equal([...hash].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(''), EXTENSION_ID);
});

test('the script on YouTube holds no way to our server, and nothing is loaded from elsewhere', () => {
  const content = readFileSync(join(folder, 'content.js'), 'utf8');
  for (const never of ['fetch(', 'XMLHttpRequest', 'authorization', '/api/', '/youtubei/', 'innerHTML', 'storage.local']) assert.ok(!content.includes(never), never);
  assert.doesNotMatch(readFileSync(join(folder, 'background.js'), 'utf8'), /youtubei\/|youtube\.com\//);
  for (const page of ['popup.html', 'settings.html']) assert.doesNotMatch(readFileSync(join(folder, page), 'utf8'), /(src|href)="(https?:)?\/\//);
  for (const file of ['background.js', 'content.js']) assert.doesNotMatch(readFileSync(join(folder, file), 'utf8'), /^\s*(import|export)\b/m, 'plain scripts');
});

test('the built script runs on a page of YouTube as Chrome runs it', async (t) => {
  const { window } = new JSDOM(readFileSync(new URL('pages/channel-videos.html', import.meta.url), 'utf8'), { url: 'https://www.youtube.com/@somebody/videos', runScripts: 'outside-only' });
  t.after(() => window.close());
  const event = { addListener() {}, removeListener() {} };
  Object.assign(window, { chrome: { runtime: { sendMessage: async ({ type }: { type: string }) => (type === 'state' ? 'ok' : undefined) }, storage: { sync: { get: async () => ({}), set: async () => {} }, onChanged: event } } });
  window.eval(readFileSync(join(folder, 'content.js'), 'utf8'));
  await new Promise((done) => setTimeout(done, 300));
  assert.ok(window.document.querySelector('youtubeiq-filters'));
});

test('the zip holds every file as it is', () => {
  const bytes = zip(folder), files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  assert.deepEqual(bytes, zip(folder), 'the same files give the same zip');
  let at = bytes.readUInt32LE(bytes.length - 6), seen = 0;
  while (bytes.readUInt32LE(at) === 0x02014b50) {
    const size = bytes.readUInt32LE(at + 20), length = bytes.readUInt16LE(at + 28), start = bytes.readUInt32LE(at + 42), name = bytes.toString('utf8', at + 46, at + 46 + length);
    assert.equal(bytes.readUInt32LE(start), 0x04034b50);
    assert.deepEqual(inflateRawSync(bytes.subarray(start + 30 + length, start + 30 + length + size)), readFileSync(join(folder, name)), name);
    at += 46 + length;
    seen++;
  }
  assert.equal(seen, files.length);
});
