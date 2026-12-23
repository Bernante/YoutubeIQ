-- The time of the counts from before 012, from the job log: the day's last daily run that went well.
UPDATE rising_views SET taken_at = run.at
FROM (SELECT ((started_at::timestamptz) AT TIME ZONE 'America/Los_Angeles')::date::text AS day, max(started_at) AS at
  FROM job_runs WHERE name = 'daily' AND status = 'ok' GROUP BY 1) AS run
WHERE run.day = rising_views.day AND rising_views.taken_at IS NULL;
