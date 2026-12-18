// Encrypts and decrypts the nightly database backup (.github/workflows/backup.yml, docs/restore.md):
//   BACKUP_KEY=... node server/backup-crypt.ts encrypt|decrypt <input file> <output file>
// AES-256-GCM with a key made from BACKUP_KEY by scrypt: a wrong key or a changed byte fails, never decrypts to junk.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const MAGIC = Buffer.from('YIQBAK1'); // file format version; a new name when the format changes
const SALT = 16, NONCE = 12, TAG = 16;
const MIN_KEY = 32;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function keyFrom(secret: string, salt: Buffer): Buffer {
  if (secret.length < MIN_KEY) throw new Error(`BACKUP_KEY must be at least ${MIN_KEY} characters.`);
  return scryptSync(secret, salt, 32, SCRYPT);
}

/** MAGIC | salt | nonce | tag | encrypted dump. */
export function encryptBackup(plain: Buffer, secret: string): Buffer {
  const salt = randomBytes(SALT), nonce = randomBytes(NONCE);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret, salt), nonce);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, nonce, cipher.getAuthTag(), body]);
}

export function decryptBackup(sealed: Buffer, secret: string): Buffer {
  if (sealed.length < MAGIC.length + SALT + NONCE + TAG || !sealed.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('This is not a youtubeIQ backup file (or it was made by a newer version).');
  }
  let at = MAGIC.length;
  const take = (n: number) => sealed.subarray(at, (at += n));
  const [salt, nonce, tag] = [take(SALT), take(NONCE), take(TAG)];
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret, salt), nonce);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(sealed.subarray(at)), decipher.final()]);
  } catch {
    throw new Error('Could not decrypt: wrong BACKUP_KEY or a damaged file.');
  }
}

if (import.meta.main) {
  const [mode, input, output] = process.argv.slice(2);
  const secret = process.env.BACKUP_KEY ?? '';
  if (!['encrypt', 'decrypt'].includes(mode) || !input || !output) {
    console.error('Usage: BACKUP_KEY=... node server/backup-crypt.ts encrypt|decrypt <input file> <output file>');
    process.exit(2);
  }
  try {
    // shortcut: whole file in memory; fine up to Supabase free's 500 MB, stream it if the database ever outgrows that.
    const data = readFileSync(input);
    writeFileSync(output, mode === 'encrypt' ? encryptBackup(data, secret) : decryptBackup(data, secret));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
