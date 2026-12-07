import type { DatabaseSync } from 'node:sqlite';
import { pacificDay } from './pacific.ts';
import type { createQuotaLedger } from './quota.ts';
import type { Tracker } from './tracker.ts';

// Alert rule (DECISIONS #10): 3x the channel median and 1,000+ views; 5 per Pacific day, strongest first.
const MIN_SCORE = 3;
const MIN_VIEWS = 1_000;
const MAX_PER_DAY = 5;

const fmt = (x: number | null) => (x === null ? '–' : x.toLocaleString('en-US'));
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

export type Telegram = { send: (text: string) => Promise<void> };

/** Sends a plain-text message to the configured chat through the Bot API; throws when Telegram refuses it. */
export function createTelegram(deps: { fetch: typeof globalThis.fetch; token: string; chatId: string }): Telegram {
  return {
    async send(text) {
      let res: Response;
      try {
        res = await deps.fetch(`https://api.telegram.org/bot${deps.token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: deps.chatId, text }),
        });
      } catch (err) {
        // The URL holds the bot token, some runtimes put it in the error, and this text goes into the job log.
        throw new Error(`can't reach Telegram (${reason(err).replaceAll(deps.token, '<token>')})`);
      }
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) throw new Error(`Telegram refused the message: ${body?.description ?? `HTTP ${res.status}`}`);
    },
  };
}

export function createAlerts(deps: {
  db: DatabaseSync; tracker: Pick<Tracker, 'videos'>; quota: Pick<ReturnType<typeof createQuotaLedger>, 'status'>;
  telegram: Telegram; now: () => Date; warnAt: number;
}) {
  const { db } = deps;
  const record = db.prepare('INSERT INTO alerts (video_id, day, status, at) VALUES (?, ?, ?, ?)');

  /**
   * Alerts today's new breakouts, strongest first, up to 5 a day. Candidates past today's 5 are marked dropped
   * so they never arrive late. A failed send stops this round; the unsent ones are tried again next run.
   */
  async function sendOutlierAlerts(): Promise<string[]> {
    const at = deps.now().toISOString();
    const day = pacificDay(deps.now());
    const seen = db.prepare('SELECT 1 FROM alerts WHERE video_id = ? UNION ALL SELECT 1 FROM alert_history WHERE video_id = ?');
    const candidates = deps.tracker.videos()
      .filter((v) => v.outlierScore !== null && v.outlierScore >= MIN_SCORE && v.views >= MIN_VIEWS && !seen.get(v.id, v.id))
      .sort((a, b) => b.outlierScore! - a.outlierScore! || b.views - a.views);
    let left = MAX_PER_DAY - (db.prepare(`SELECT COUNT(*) AS n FROM alerts WHERE day = ? AND status = 'sent'`).get(day) as { n: number }).n;
    for (const v of candidates) {
      if (left <= 0) {
        record.run(v.id, day, 'dropped', at);
        continue;
      }
      try {
        await deps.telegram.send([
          `Outlier ${v.outlierScore!.toFixed(1)}x`, v.title, v.channelTitle,
          `${fmt(v.views)} views · ${fmt(v.vph)} VPH`, `https://www.youtube.com/watch?v=${v.id}`,
        ].join('\n'));
      } catch (err) {
        return [`Telegram alert for "${v.title}": ${reason(err)}`];
      }
      // shortcut: sent first, recorded second; if this write fails (DB busy 5 s) the alert repeats next hour. Rare; accepted.
      record.run(v.id, day, 'sent', at);
      left--;
    }
    return [];
  }

  /** One message per Pacific day once today's units pass the warning level; a failed send is retried next run. */
  async function sendQuotaWarning(): Promise<string[]> {
    const { used, limit, day, resetsAt } = deps.quota.status();
    if (used <= deps.warnAt || db.prepare('SELECT 1 FROM quota_warnings WHERE day = ?').get(day)) return [];
    try {
      await deps.telegram.send(`youtubeIQ quota warning: ${fmt(used)} of ${fmt(limit)} YouTube units used today. `
        + `It resets ${new Date(resetsAt).toUTCString()}.`);
    } catch (err) {
      return [`Telegram quota warning: ${reason(err)}`];
    }
    db.prepare('INSERT INTO quota_warnings (day, sent_at) VALUES (?, ?)').run(day, deps.now().toISOString());
    return [];
  }

  return { sendOutlierAlerts, sendQuotaWarning };
}

export type Alerts = ReturnType<typeof createAlerts>;
