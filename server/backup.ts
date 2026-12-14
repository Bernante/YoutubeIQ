import type { Telegram } from './alerts.ts';
import type { Store } from './store.ts';

// On a Google Cloud VM the metadata server hands out a token for the VM's own service account: no key file on disk.
const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const UPLOAD_URL = 'https://storage.googleapis.com/upload/storage/v1/b';

/**
 * Nightly copy of the database to a Cloud Storage bucket (BACKUP_BUCKET in .env). The bucket's own lifecycle rule
 * deletes copies older than 14 days. To be replaced by a nightly GitHub Actions copy (vercel-supabase ticket 10).
 */
export function createBackup(deps: {
  store: Store; fetch: typeof globalThis.fetch; now: () => Date; bucket: string | undefined; telegram: Telegram;
}) {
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
    const body = await deps.store.dump();
    const name = `youtubeiq-${deps.now().toISOString().slice(0, 19).replaceAll(':', '-')}Z.tar.gz`;
    const url = `${UPLOAD_URL}/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(name)}`;
    const res = await call('Cloud Storage', url, {
      method: 'POST',
      headers: { authorization: `Bearer ${await vmToken()}`, 'content-type': 'application/gzip' },
      body: body as Uint8Array<ArrayBuffer>,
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
