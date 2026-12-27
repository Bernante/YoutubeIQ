import { useEffect, useState } from 'react';
import type { JobView } from '../../server/ai-jobs.ts';
import { api, quotaChanged } from './api.ts';

export type VideoAi = ReturnType<typeof useVideoAi>;

/**
 * The questions of one AI tool about one of my videos (or of one I plan), or drafts for one comment: earlier ones, looked for once the tab is open, and new ones. A
 * question goes on while another tab is open (`hidden`) and is found again when the video is opened later.
 */
export function useVideoAi(tool: 'titles' | 'description' | 'tags' | 'chapters' | 'comment-replies' | 'video-review', id: string, hidden: boolean, key: 'video' | 'draft' | 'id' = tool === 'comment-replies' ? 'id' : 'video') {
  const [jobs, setJobs] = useState<JobView[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const at = '/api/ai/' + tool;
  useEffect(() => {
    if (hidden || jobs) return;
    api<{ jobs: JobView[] }>('GET', `${at}?${key}=${encodeURIComponent(id)}`).then(({ jobs: found }) => setJobs(found), (err: Error) => { setJobs([]); setFailed(`Couldn't look for earlier answers: ${err.message}`); });
  }, [hidden]);

  async function ask(body: object) {
    setAsking(true);
    setFailed(null);
    setNotice(null);
    try {
      const { notice: said, ...job } = await api<JobView & { notice?: string | null }>('POST', at, { [key]: key === 'draft' ? Number(id) : id, ...body });
      setJobs((all) => [job, ...all ?? []]);
      setNotice(said ?? null);
    } catch (err) {
      setFailed((err as Error).message);
    } finally {
      setAsking(false);
      quotaChanged();
    }
  }
  const open = jobs?.find((j) => j.state === 'waiting' || j.state === 'working');
  return {
    jobs, asking, notice, failed, ask, open,
    busy: asking || !jobs || open !== undefined,
    followed: open ?? jobs?.[0],
    /** The newest question that was answered. */
    done: jobs?.find((j) => j.state === 'done'),
    ended: (job: JobView) => setJobs((all) => all && all.map((j) => (j.id === job.id ? job : j))),
  };
}
