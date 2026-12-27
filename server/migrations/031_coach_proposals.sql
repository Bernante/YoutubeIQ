-- AI Coach proposals (ai-tools ticket 10, DECISIONS #57). They go with their answer: after 30 days, and with the connection.
ALTER TABLE chat_turns ADD COLUMN proposals TEXT NOT NULL DEFAULT '{"list":[],"leftOut":[]}'; -- JSON: Proposed in server/proposal-rules.ts

-- A script the coach wrote has no question of its own.
ALTER TABLE scripts ALTER COLUMN job_id DROP NOT NULL;
