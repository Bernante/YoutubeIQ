import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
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

/** A real database folder (the backup must work on the database the app uses, not an in-memory copy). */
const tempDb = () => join(tempDir('yiq-backup-'), 'pglite');

/** Opens an uploaded backup the way the restore steps do: load the copied data folder into Postgres. */
async function openBackup(t: { after: (fn: () => Promise<void>) => void }, upload: Upload) {
  const db = new PGlite({ loadDataDir: new Blob([new Uint8Array(upload.body)]) });
  t.after(() => db.close());
  return db;
}

test('the backup job uploads a zipped copy of the database to the bucket with the server\'s own Google token', async (t) => {
  const cloud = fakeCloud();
  const h = await startTestApp({ env: BACKUP_ENV, dataDir: tempDb(), fixtures: cloud.responder, now: '2026-12-18T18:30:00Z' });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@nateherk' });

  const result = await h.app.jobs.run('backup');
  assert.equal(result.status, 'ok', result.detail ?? '');
  assert.equal(cloud.uploads.length, 1);
  const [upload] = cloud.uploads;
  assert.equal(upload.name, 'youtubeiq-2026-12-18T18-30-00Z.tar.gz');
  assert.equal(upload.auth, 'Bearer vm-token');
  assert.equal(upload.type, 'application/gzip');

  const copy = await openBackup(t, upload);
  assert.deepEqual((await copy.query<{ title: string }>('SELECT title FROM channels')).rows.map((r) => r.title), ['Nate Herk | AI Automation']);
  assert.equal(h.telegram.length, 0);
});

test('a failed backup is logged as an error and sends exactly one Telegram message saying why', async (t) => {
  const cases = [
    { why: 'no bucket set', env: TEST_ENV, cloud: {}, expect: /BACKUP_BUCKET/ },
    { why: 'no token from the VM', env: BACKUP_ENV, cloud: { tokenStatus: 404 }, expect: /token.*404/ },
    { why: 'upload refused', env: BACKUP_ENV, cloud: { uploadStatus: 403 }, expect: /Cloud Storage.*403/ },
  ];
  for (const c of cases) {
    const cloud = fakeCloud(c.cloud);
    const h = await startTestApp({ env: c.env, dataDir: tempDb(), fixtures: cloud.responder });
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
    env: BACKUP_ENV, dataDir: tempDb(),
    fixtures: (url) => { if (url.hostname === 'metadata.google.internal') throw new TypeError('fetch failed'); return undefined; },
  });
  t.after(h.close);
  const result = await h.app.jobs.run('backup');
  assert.equal(result.status, 'error');
  assert.match(result.detail ?? '', /can't reach the server's Google token service \(fetch failed\)/);
  assert.equal(h.telegram.length, 1);
});
