-- YouTube searches the Chrome extension spent on each Pacific day (extension-youtube ticket 05, DECISIONS #68).
-- A part of that day's row in keyword_searches, with a daily limit of its own.
ALTER TABLE extension_units ADD COLUMN searches INTEGER NOT NULL DEFAULT 0;
