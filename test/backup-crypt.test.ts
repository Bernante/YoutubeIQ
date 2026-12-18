import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decryptBackup, encryptBackup } from '../server/backup-crypt.ts';

const KEY = 'a long random backup key, only in GitHub secrets';
const dump = Buffer.from('PGDMP custom-format dump: channels, videos, saved_keywords... '.repeat(200));

test('a backup comes back exactly with its key', () => {
  const sealed = encryptBackup(dump, KEY);
  assert.deepEqual(decryptBackup(sealed, KEY), dump);
});

test('a backup can\'t be read without its key: a wrong key fails, and nothing of the dump shows in the file', () => {
  const sealed = encryptBackup(dump, KEY);
  assert.throws(() => decryptBackup(sealed, KEY + 'x'), /wrong BACKUP_KEY or a damaged file/);
  assert.equal(sealed.includes(Buffer.from('PGDMP')), false);
  assert.equal(sealed.includes(Buffer.from('saved_keywords')), false);
  assert.notDeepEqual(encryptBackup(dump, KEY), sealed); // a fresh salt and nonce every time
});

test('a changed byte is caught, and a short key or a file that is not a backup is refused', () => {
  const sealed = encryptBackup(dump, KEY);
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => decryptBackup(sealed, KEY), /wrong BACKUP_KEY or a damaged file/);
  assert.throws(() => encryptBackup(dump, 'short'), /BACKUP_KEY must be at least 32 characters/);
  assert.throws(() => decryptBackup(dump, KEY), /not a youtubeIQ backup/);
});
