-- YouTube units the Chrome extension's badges used on each Pacific day (extension-youtube ticket 02, DECISIONS #65).
-- A part of that day's row in quota_ledger, with a daily limit of its own.
CREATE TABLE extension_units (
  day   TEXT PRIMARY KEY,
  units INTEGER NOT NULL
);
