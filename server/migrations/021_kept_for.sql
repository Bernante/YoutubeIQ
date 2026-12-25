-- Drafts and Feed cards of a channel that isn't mine at the moment: they wait here until I connect it again.
ALTER TABLE drafts ADD COLUMN kept_for TEXT;     -- that channel's ID; NULL: it belongs to my channel now
ALTER TABLE feed_cards ADD COLUMN kept_for TEXT; -- the same
