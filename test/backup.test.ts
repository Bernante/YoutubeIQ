import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { startTestApp, tempDir, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeYouTube } from './fake-youtube.ts';

const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const UPLOAD_URL = 'https://storage.googleapis.com/upload/storage/v1/b/yiq-backups/o';
const BACKUP_ENV = { ...TEST_ENV, BACKUP_BUCKET: 'yiq-backups' };

const nate = fakeChannel(1, '@nateherk', 'Nate Herk | AI Automation');
const mine = fakeChannel(2, '@AgentDesk', 'Agent Desk');

type Upload = { name: string; auth: string | null; type: string | null; body: Buffer };

/** Fake Google Cloud: the VM's metadata server hands out a token; Cloud Storage keeps what is uploaded. */
function fakeCloud(opts: { tokenStatus?: number; uploadStatus?: number; onUpload?: () => void } = {}) {
  const uploads: Upload[] = [];
  const youtube = fakeYouTube([nate, mine]);
  const responder = (url: URL, init?: RequestInit) => {
    if (url.href === TOKEN_URL) {
      if (new Headers(init?.headers).get('metadata-flavor') !== 'Google') return new Response('missing header', { status: 403 });
      if (opts.tokenStatus) return new Response('no token', { status: opts.tokenStatus });
      return { access_token: 'vm-token', expires_in: 3599, token_type: 'Bearer' };
    }
    if (url.origin + url.pathname === UPLOAD_URL) {
      if (opts.uploadStatus) return Response.json({ error: { message: 'Access denied.' } }, { status: opts.uploadStatus });
      const headers = new Headers(init?.headers);
      const body = Buffer.from(init?.body as Uint8Array);
      const name = url.searchParams.get('name')!;
      uploads.push({ name, auth: headers.get('authorization'), type: headers.get('content-type'), body });
      opts.onUpload?.();
      return { bucket: 'yiq-backups', name, size: String(body.length) };
    }
    return youtube(url, init);
  };
  return { uploads, responder };
}

/** A real database file in a fresh folder (the backup must work on the file the app uses, not an in-memory copy). */
function tempDb(t: { after: (fn: () => void) => void }) {
  const dir = tempDir('yiq-backup-');
  return { dir, dbPath: join(dir, 'youtubeiq.db') };
}

/** Opens an uploaded backup the way the restore steps do: unzip, then open it as a database. */
function openBackup(t: { after: (fn: () => void) => void }, upload: Upload) {
  const { dir } = tempDb(t);
  const file = join(dir, 'restored.db');
  writeFileSync(file, gunzipSync(upload.body));
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  return db;
}

test('the backup job uploads a zipped copy of the database to the bucket with the server\'s own Google token', async (t) => {
  const cloud = fakeCloud();
  const h = await startTestApp({ env: BACKUP_ENV, dbPath: tempDb(t).dbPath, fixtures: cloud.responder, now: '2026-12-18T18:30:00Z' });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@nateherk' });

  const result = await h.app.jobs.run('backup');
  assert.equal(result.status, 'ok', result.detail ?? '');
  assert.equal(cloud.uploads.length, 1);
  const [upload] = cloud.uploads;
  assert.equal(upload.name, 'youtubeiq-2026-12-18T18-30-00Z.db.gz');
  assert.equal(upload.auth, 'Bearer vm-token');
  assert.equal(upload.type, 'application/gzip');

  const copy = openBackup(t, upload);
  assert.equal((copy.prepare('PRAGMA integrity_check').get() as any).integrity_check, 'ok');
  assert.deepEqual(copy.prepare('SELECT title FROM channels').all().map((r: any) => r.title), ['Nate Herk | AI Automation']);
  assert.equal(h.telegram.length, 0);
});

test('a backup taken while the database is being written to is complete and readable, and holds only finished writes', async (t) => {
  const { dbPath } = tempDb(t);
  const writer = new DatabaseSync(dbPath);
  t.after(() => writer.close());
  // The other process finishes (gives up) its write only once the copy has reached the bucket.
  const cloud = fakeCloud({ onUpload: () => writer.exec('ROLLBACK') });
  const h = await startTestApp({ env: BACKUP_ENV, dbPath, fixtures: cloud.responder });
  t.after(h.close);
  // Saved by the app moments ago: still in SQLite's write-ahead log, not yet in the main file.
  await h.send('POST', '/api/channels', { input: '@nateherk' });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });

  const running = h.app.jobs.run('backup');
  // While the backup runs (the job log says running), another process is halfway through writing.
  for (let i = 0; !(await h.app.jobs.recentRuns()).some((r) => r.status === 'running'); i++) {
    assert.ok(i < 1_000, 'the backup run never started');
  }
  writer.exec('BEGIN IMMEDIATE');
  writer.exec("UPDATE channels SET title = 'half-written' WHERE handle = '@nateherk'");
  const result = await running;
  assert.equal(result.status, 'ok', result.detail ?? '');

  const copy = openBackup(t, cloud.uploads[0]);
  assert.equal((copy.prepare('PRAGMA integrity_check').get() as any).integrity_check, 'ok');
  assert.deepEqual(copy.prepare('SELECT title FROM channels ORDER BY title').all().map((r: any) => r.title), ['Agent Desk', 'Nate Herk | AI Automation']);
});

test('a failed backup is logged as an error and sends exactly one Telegram message saying why', async (t) => {
  const cases = [
    { why: 'no bucket set', env: TEST_ENV, cloud: {}, expect: /BACKUP_BUCKET/ },
    { why: 'no token from the VM', env: BACKUP_ENV, cloud: { tokenStatus: 404 }, expect: /token.*404/ },
    { why: 'upload refused', env: BACKUP_ENV, cloud: { uploadStatus: 403 }, expect: /Cloud Storage.*403/ },
  ];
  for (const c of cases) {
    const cloud = fakeCloud(c.cloud);
    const h = await startTestApp({ env: c.env, dbPath: tempDb(t).dbPath, fixtures: cloud.responder });
    t.after(h.close);

    const result = await h.app.jobs.run('backup');
    assert.equal(result.status, 'error', c.why);
    assert.match(result.detail ?? '', c.expect, c.why);
    assert.equal(cloud.uploads.length, 0, c.why);
    assert.equal(h.telegram.length, 1, c.why);
    const message = (h.telegram[0] as { text: string }).text;
    assert.match(message, /backup failed/i, c.why);
    assert.match(message, c.expect, c.why);
  }
});

test('when the server has no network, the backup message says which step could not be reached', async (t) => {
  const h = await startTestApp({
    env: BACKUP_ENV, dbPath: tempDb(t).dbPath,
    fixtures: (url) => { if (url.hostname === 'metadata.google.internal') throw new TypeError('fetch failed'); return undefined; },
  });
  t.after(h.close);
  const result = await h.app.jobs.run('backup');
  assert.equal(result.status, 'error');
  assert.match(result.detail ?? '', /can't reach the server's Google token service \(fetch failed\)/);
  assert.equal(h.telegram.length, 1);
});
