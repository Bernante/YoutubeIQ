import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { escapeHtml, hashToken, randomToken } from './sign-in-tools.ts';
import type { Queries, Store } from './store.ts';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const RESEND = 'https://api.resend.com/emails';
const MINUTE = 60_000;
const CONFIRM_MS = 24 * 60 * MINUTE;
const RESET_MS = 60 * MINUTE;
const MAX_FAILED = 5;
const LOCK_MS = 15 * MINUTE;
const EMAIL_EVERY_MS = MINUTE; // at most one email a minute to one address
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

const MESSAGES = {
  badEmail: 'Enter a valid email address.',
  incorrect: 'Incorrect credentials. Try Google sign in instead.',
  unconfirmed: 'Please click the link in the email to verify your email address.',
  tooMany: 'Too many failed attempts, please try again later.',
  shortPassword: `Use a password with at least ${MIN_PASSWORD} characters.`,
  exists: 'An account with this email already exists. Log in instead.',
  oldLink: 'This link is old or was used already. Request a new one.',
  emailedJustNow: 'We just sent you an email. Wait a minute before asking for another one.',
  sendFailed: 'The email could not be sent. Try again in a minute.',
};

/** A refusal the visitor should read; `status` is the HTTP answer. */
export class SignInRefused extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const cleanEmail = (raw: unknown) => (typeof raw === 'string' ? raw.trim().toLowerCase() : '');
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await scrypt(password, salt, 64)).toString('base64')}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

function password(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : '';
  if (text.length < MIN_PASSWORD) throw new SignInRefused(400, MESSAGES.shortPassword);
  if (text.length > MAX_PASSWORD) throw new SignInRefused(400, `Use a password with at most ${MAX_PASSWORD} characters.`);
  return text;
}

type Account = { email: string; password_hash: string; confirmed_at: string | null };
type Purpose = 'confirm' | 'reset';

/**
 * Email + password sign-in for the team: sign up (only listed emails), confirm by email, log in, forgot / reset
 * password. Emails go out through Resend (RESEND_API_KEY, EMAIL_FROM); without them the whole feature is off.
 */
export function createEmailSignIn(deps: {
  store: Store; env: Record<string, string | undefined>; now: () => Date; fetch: typeof globalThis.fetch;
  publicUrl: string; isAllowed: (email: string) => boolean;
}) {
  const apiKey = deps.env.RESEND_API_KEY?.trim() ?? '';
  const from = deps.env.EMAIL_FROM?.trim() ?? '';
  const enabled = Boolean(apiKey && from);
  const { store, now } = deps;
  const later = (ms: number) => new Date(now().getTime() + ms).toISOString();

  async function send(to: string, subject: string, intro: string, link: string, button: string) {
    const html = `<div style="font:16px/24px Helvetica,Arial,sans-serif;color:#111">`
      + `<p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 16px;border-radius:999px;background:#2fe0a0;color:#0b0f14;font-weight:700;text-decoration:none">${escapeHtml(button)}</a></p>`
      + `<p style="color:#666;font-size:14px">If you didn't ask for this, ignore this email.</p></div>`;
    let res: Response;
    try {
      res = await deps.fetch(RESEND, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html }),
      });
    } catch {
      throw new SignInRefused(502, MESSAGES.sendFailed);
    }
    if (!res.ok) {
      console.error(`Resend refused an email (${res.status}): ${(await res.text()).slice(0, 300)}`);
      throw new SignInRefused(502, MESSAGES.sendFailed);
    }
  }

  const emailedJustNow = async (email: string) => Boolean(await store.get('SELECT 1 AS x FROM email_links WHERE email = $1 AND sent_at > $2', [email, later(-EMAIL_EVERY_MS)]));

  /** A new one-time link; older links of the same purpose for that email stop working. */
  async function newLink(tx: Queries, email: string, purpose: Purpose, path: string, ms: number, browser: string | null): Promise<string> {
    const token = randomToken();
    await tx.run('DELETE FROM email_links WHERE email = $1 AND purpose = $2', [email, purpose]);
    await tx.run('INSERT INTO email_links (token_hash, email, purpose, browser_hash, sent_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [hashToken(token), email, purpose, browser && hashToken(browser), later(0), later(ms)]);
    return `${deps.publicUrl}${path}?token=${token}`;
  }

  /** Can this link open the new-password page? (Looking doesn't use it up.) */
  async function linkValid(token: string): Promise<boolean> {
    return Boolean(await store.get('SELECT 1 AS x FROM email_links WHERE token_hash = $1 AND expires_at > $2', [hashToken(token), later(0)]));
  }

  function allowedEmail(raw: unknown): string {
    const email = cleanEmail(raw);
    if (!validEmail(email)) throw new SignInRefused(400, MESSAGES.badEmail);
    if (!deps.isAllowed(email)) throw new SignInRefused(403, `${email} has no access to youtubeIQ. Ask the owner to add it.`);
    return email;
  }

  /** Sends the confirmation email; returns the secret this browser keeps, so the link confirms only in it. */
  async function signUp(body: Record<string, unknown>): Promise<string> {
    const email = allowedEmail(body.email);
    const hash = await hashPassword(password(body.password));
    if (await emailedJustNow(email)) throw new SignInRefused(429, MESSAGES.emailedJustNow);
    const browser = randomToken();
    const link = await store.transaction(async (tx) => {
      // A second sign-up before confirming replaces the password; a confirmed account is never touched.
      const saved = await tx.run(`INSERT INTO password_accounts (email, password_hash, created_at) VALUES ($1, $2, $3)
        ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash WHERE password_accounts.confirmed_at IS NULL`, [email, hash, later(0)]);
      if (saved === 0) throw new SignInRefused(409, MESSAGES.exists);
      return newLink(tx, email, 'confirm', '/auth/confirm-email', CONFIRM_MS, browser);
    });
    await send(email, 'Confirm your email for youtubeIQ', 'Confirm your email address to finish creating your youtubeIQ account.', link, 'Confirm email');
    return browser;
  }

  /**
   * Confirms the email when the link is opened in the browser that signed up; null otherwise. Anyone can sign up with
   * someone else's email, so in another browser the link must not switch on the password typed at sign-up: the caller
   * shows the new-password page instead.
   */
  async function confirm(token: string, browser: string | undefined): Promise<string | null> {
    if (!browser) return null;
    return store.transaction(async (tx) => {
      const link = await tx.get<{ email: string }>(
        `DELETE FROM email_links WHERE token_hash = $1 AND purpose = 'confirm' AND browser_hash = $2 AND expires_at > $3 RETURNING email`,
        [hashToken(token), hashToken(browser), later(0)]);
      if (!link) return null;
      await tx.run('UPDATE password_accounts SET confirmed_at = $1 WHERE email = $2 AND confirmed_at IS NULL', [later(0), link.email]);
      return link.email;
    });
  }

  /** The email a correct password belongs to; refuses wrong ones. */
  async function logIn(body: Record<string, unknown>): Promise<string> {
    const email = cleanEmail(body.email);
    const given = typeof body.password === 'string' ? body.password.slice(0, MAX_PASSWORD) : '';
    // The try is counted before the password is checked, in one statement, so guesses sent at the same time all count.
    const account = !deps.isAllowed(email) ? undefined : await store.get<Account>(`UPDATE password_accounts SET
        failed_logins = CASE WHEN locked_until IS NULL THEN failed_logins + 1 ELSE 1 END,
        locked_until = CASE WHEN locked_until IS NULL AND failed_logins + 1 >= ${MAX_FAILED} THEN $2 ELSE NULL END
      WHERE email = $1 AND (locked_until IS NULL OR locked_until <= $3) RETURNING email, password_hash, confirmed_at`, [email, later(LOCK_MS), later(0)]);
    if (!account) {
      if (deps.isAllowed(email) && await store.get('SELECT 1 AS x FROM password_accounts WHERE email = $1', [email])) throw new SignInRefused(429, MESSAGES.tooMany);
      await hashPassword(given); // same work as a real check, so timing doesn't tell which emails have accounts
      throw new SignInRefused(401, MESSAGES.incorrect);
    }
    if (!(await checkPassword(given, account.password_hash))) throw new SignInRefused(401, MESSAGES.incorrect);
    await store.run('UPDATE password_accounts SET failed_logins = 0, locked_until = NULL WHERE email = $1', [email]);
    if (!account.confirmed_at) throw new SignInRefused(403, MESSAGES.unconfirmed);
    return email;
  }

  /** Sends a reset link when the email has an account; answers the same either way. */
  async function forgot(body: Record<string, unknown>) {
    const email = cleanEmail(body.email);
    if (!validEmail(email)) throw new SignInRefused(400, MESSAGES.badEmail);
    if (!deps.isAllowed(email) || !(await store.get('SELECT 1 AS x FROM password_accounts WHERE email = $1', [email])) || await emailedJustNow(email)) return;
    const link = await store.transaction((tx) => newLink(tx, email, 'reset', '/auth/reset-password', RESET_MS, null));
    await send(email, 'Reset your youtubeIQ password', 'Someone asked to set a new password for your youtubeIQ account. The link works for 1 hour.', link, 'Set a new password');
  }

  /** Sets the new password and ends every old session, the access of every app and the keys of the extension: whoever had the old password may have given it; the link reached the email, so it is confirmed too. Returns the email. */
  async function reset(body: Record<string, unknown>): Promise<string> {
    const hash = await hashPassword(password(body.password));
    const token = typeof body.token === 'string' ? body.token : '';
    return store.transaction(async (tx) => {
      const link = await tx.get<{ email: string }>('DELETE FROM email_links WHERE token_hash = $1 AND expires_at > $2 RETURNING email', [hashToken(token), later(0)]);
      if (!link) throw new SignInRefused(400, MESSAGES.oldLink);
      await tx.run(`UPDATE password_accounts SET password_hash = $1, confirmed_at = COALESCE(confirmed_at, $2), failed_logins = 0, locked_until = NULL
        WHERE email = $3`, [hash, later(0), link.email]);
      await tx.run('DELETE FROM sessions WHERE email = $1', [link.email]);
      await tx.run('DELETE FROM app_access WHERE email = $1', [link.email]);
      await tx.run('DELETE FROM extension_keys WHERE email = $1', [link.email]);
      return link.email;
    });
  }

  return { enabled, signUp, confirm, logIn, forgot, reset, linkValid };
}
