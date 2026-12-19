import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { LOCAL_HOSTS, serverSettings } from './config.ts';

export const MIN_TOKEN_KEY = 32;

/**
 * The key that encrypts saved sign-in tokens. It comes from the settings, not the database or its backup, so a copied
 * database can't be used: TOKEN_KEY, or on the laptop (no TOKEN_KEY) one made from the Desktop client's secret. Online
 * there is no fallback: a key made from an empty secret would be one anyone can compute. `label` keeps keys apart per use.
 */
export function tokenKey(env: Record<string, string | undefined>, label: string): Buffer | null {
  const key = env.TOKEN_KEY?.trim() ?? '';
  const secret = env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const onLaptop = LOCAL_HOSTS.includes(new URL(serverSettings(env).publicUrl).hostname);
  if (key) return createHash('sha256').update(label + ' key|' + key).digest();
  return onLaptop && secret ? createHash('sha256').update(label + '|' + secret).digest() : null;
}

/** AES-256-GCM; stored as base64url(iv | tag | ciphertext). */
export function encryptText(key: Buffer, text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

/** The text, or null when it was made with another key. */
export function decryptText(key: Buffer, stored: string): string | null {
  const raw = Buffer.from(stored, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  try {
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
