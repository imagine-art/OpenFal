import { HttpError } from '../../src/errors.ts';
import type { Module } from '../../src/types.ts';

const DAY = 24 * 60 * 60 * 1000;

/** With OPENFAL_RETENTION_DAYS set, delete jobs and their files that long after they finish. */
export function retention(everyMs = 60 * 60 * 1000): Module {
  let first: NodeJS.Timeout | undefined;
  let next: NodeJS.Timeout | undefined;
  let days = 0;

  return {
    id: 'retention',
    init(app) {
      const value = app.env.OPENFAL_RETENTION_DAYS;
      if (!value) return;
      days = Number(value);
      // Refuse to start on a typing mistake: guessing here would delete the wrong jobs, or none.
      if (!Number.isFinite(days) || days <= 0) throw new Error('OPENFAL_RETENTION_DAYS must be a number above 0');
    },
    start(app) {
      if (!days) return;
      const sweep = () => {
        const cutoff = Date.now() - days * DAY;
        let removed = 0;
        for (const job of app.jobs.list()) {
          if (!job.finishedAt || Date.parse(job.finishedAt) > cutoff) continue;
          try {
            app.jobs.remove(job.id);
            removed += 1;
          } catch (error) {
            // 409 means a job still needs this one. It goes in a later sweep.
            if (!(error instanceof HttpError)) console.warn(`retention: could not delete job ${job.id}: ${(error as Error).message}`);
          }
        }
        if (removed) console.log(`retention: deleted ${removed} job(s) older than ${days} day(s)`);
      };
      // Deferred, so that saved jobs are loaded first whatever order the modules start in.
      first = setTimeout(sweep, 0);
      next = setInterval(sweep, everyMs).unref();
    },
    close() {
      clearTimeout(first);
      clearInterval(next);
    },
  };
}

export default retention();
