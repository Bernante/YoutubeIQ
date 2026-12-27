import { useEffect, useState } from 'react';
import type { JobView } from '../../server/ai-jobs.ts';
import { api } from './api.ts';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const isOpen = (job: JobView | null) => job?.state === 'waiting' || job?.state === 'working';

/** Nothing will happen soon: the laptop is off, or the plan's limit is reached. */
export const isSlow = (job: JobView | null) => job?.state === 'waiting' && (!job.worker.on || job.limitUntil !== null);

export function aiText(job: JobView): string {
  if (job.state === 'failed') return job.error ?? 'The AI could not do this.';
  if (job.state === 'working') return 'The AI is working on it…';
  if (!job.worker.on) return "Your laptop's AI is off. This waits until it is on again.";
  if (job.limitUntil) return `Your Claude plan's limit is reached. This waits and is tried again after ${time(job.limitUntil)}.`;
  return "Waiting for your laptop's AI…";
}

/** One AI job, followed while it is open: waiting, working, failed; nothing once it is done. `onEnd` gets it once, when it is done or failed. */
export function AiJobStatus({ job: first, onEnd }: { job: JobView; onEnd: (job: JobView) => void }) {
  const [job, setJob] = useState(first);
  const [lost, setLost] = useState(false);
  const [checks, setChecks] = useState(0);
  useEffect(() => { setJob(first); }, [first]);
  useEffect(() => {
    if (!isOpen(job)) return onEnd(job);
    const slow = lost || isSlow(job);
    const timer = setTimeout(() => {
      api<JobView>('GET', '/api/ai/jobs/' + job.id)
        .then((next) => { setLost(false); setJob(next); }, () => setLost(true))
        .finally(() => setChecks((n) => n + 1));
    }, slow ? 20_000 : 3_000);
    return () => clearTimeout(timer);
  }, [job.id, job.state, checks]);
  if (job.state === 'done') return null;
  return <p className={'notice kw-status' + (job.state === 'failed' ? ' notice--error' : '')} role="status">{lost ? "Can't reach youtubeIQ. Trying again…" : aiText(job)}</p>;
}
