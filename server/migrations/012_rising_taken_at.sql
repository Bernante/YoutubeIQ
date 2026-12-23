-- When a day's views were counted (keyword-extras ticket 03): the daily job can start hours late, and views per hour needs
-- the real hours between two counts. Empty on counts from before: those read as noon Pacific.
ALTER TABLE rising_views ADD COLUMN taken_at TEXT;
