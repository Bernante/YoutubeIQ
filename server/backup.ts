import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { Telegram } from './alerts.ts';

// On a Google Cloud VM the metadata server hands out a token for the VM's own service account: no key file on disk.
const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const UPLOAD_URL = 'https://storage.googleapis.com/upload/storage/v1/b';

/**
 * Nightly copy of the database to a Cloud Storage bucket (BACKUP_BUCKET in .env). The bucket's own lifecycle rule
 * deletes copies older than 14 days (deploy/backup-lifecycle.json).
 */
export function createBackup(deps: {
  db: DatabaseSync; fetch: typeof globalThis.fetch; now: () => Date; bucket: string | undefined; telegram: Telegram;
}) {
  /** A consistent copy taken while the app keeps running: SQLite's VACUUM INTO reads one snapshot, never a half-written file. */
  async function snapshot(): Promise<Buffer> {
    const dir = await mkdtemp(join(tmpdir(), 'youtubeiq-backup-'));
    try {
      const file = join(dir, 'youtubeiq.db');
      deps.db.prepare('VACUUM INTO ?').run(file);
      return await promisify(gzip)(await readFile(file));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** fetch, but a network failure names the step ("fetch failed" alone doesn't say what failed). */
  async function call(step: string, url: string, init: RequestInit): Promise<Response> {
    try {
      return await deps.fetch(url, init);
    } catch (err) {
      throw new Error(`can't reach ${step} (${err instanceof Error ? err.message : String(err)}).`);
    }
  }

  async function vmToken(): Promise<string> {
    const res = await call('the server\'s Google token service', TOKEN_URL, { headers: { 'metadata-flavor': 'Google' } });
    if (!res.ok) throw new Error(`no Google token from the server (HTTP ${res.status}).`);
    return ((await res.json()) as { access_token: string }).access_token;
  }

  /** Makes the copy and uploads it. */
  async function upload(): Promise<void> {
    const bucket = deps.bucket?.trim();
    if (!bucket) throw new Error('BACKUP_BUCKET is not set in .env.');
    const body = await snapshot();
    const name = `youtubeiq-${deps.now().toISOString().slice(0, 19).replaceAll(':', '-')}Z.db.gz`;
    const url = `${UPLOAD_URL}/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(name)}`;
    const res = await call('Cloud Storage', url, {
      method: 'POST',
      headers: { authorization: `Bearer ${await vmToken()}`, 'content-type': 'application/gzip' },
      // A view of the same bytes, not a copy: the server has only 1 GB of memory.
      body: new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.byteLength),
    });
    if (!res.ok) throw new Error(`Cloud Storage refused the upload (HTTP ${res.status}).`);
  }

  /** The nightly job: back up, and on failure send one Telegram message. Returns the problems for the job log. */
  async function run(): Promise<string[]> {
    try {
      await upload();
      return [];
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      const problems = [`Backup failed: ${why}`];
      try {
        await deps.telegram.send(`⚠️ youtubeIQ backup failed: ${why}`);
      } catch (sendErr) {
        problems.push(`Telegram: ${sendErr instanceof Error ? sendErr.message : String(sendErr)}`);
      }
      return problems;
    }
  }

  return { run };
}
export type Backup = ReturnType<typeof createBackup>;
