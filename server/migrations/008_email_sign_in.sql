-- Email + password sign-in, copied from vidIQ's sign-in page (vidiq-data ticket 16). Only emails on
-- OWNER_EMAIL / ALLOWED_EMAILS can make an account; the email must be confirmed before the password works.
CREATE TABLE password_accounts (
  email          TEXT PRIMARY KEY,
  password_hash  TEXT NOT NULL,       -- scrypt$<salt>$<hash>, never the password itself
  confirmed_at   TEXT,                -- null until the confirmation link is opened
  failed_logins  INTEGER NOT NULL DEFAULT 0,  -- tries since the last right password
  locked_until   TEXT,                -- after 5 wrong passwords in a row: no logins for 15 minutes
  created_at     TEXT NOT NULL
);

-- One-time links sent by email: confirm the address (24 hours) or set a new password (1 hour).
CREATE TABLE email_links (
  token_hash TEXT PRIMARY KEY,        -- sha256 of the token in the link
  email      TEXT NOT NULL,
  purpose    TEXT NOT NULL,           -- confirm | reset
  browser_hash TEXT,                  -- confirm: sha256 of the cookie of the browser that signed up
  sent_at    TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
