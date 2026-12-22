-- The YouTube picture an AI question is about (own-data ticket 05): the worker reads it and shows it to Claude. Groq can't see pictures.
ALTER TABLE ai_jobs ADD COLUMN picture TEXT;
