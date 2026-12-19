import { createHash, randomBytes } from 'node:crypto';

/** A one-time secret for links, cookies and sign-in states. */
export const randomToken = () => randomBytes(32).toString('base64url');

/** What the database keeps of a token: a copied database can't be used to sign in. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
