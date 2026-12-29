import { createHmac, randomUUID } from 'node:crypto';
import type { Job, Module } from '../../src/types.ts';

/** The value of the OpenFal-Signature header for a request body. */
export function sign(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

/** Tell your app when a job ends, so it does not have to poll. */
export function webhooks(retryDelaysMs = [1000, 5000, 30_000]): Module {
  const closing = new AbortController();

  async function deliver(url: string, secret: string | undefined, job: Job): Promise<void> {
    // Inputs are left out: they can hold whole uploaded files.
    const { id, model, status, output, error, requestKey, createdAt, finishedAt } = job;
    const body = JSON.stringify({ id, model, status, output, error, requestKey, createdAt, finishedAt });
    const delivery = randomUUID();

    for (let attempt = 0; ; attempt += 1) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      let problem: string;
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'openfal-delivery': delivery,
            'openfal-timestamp': timestamp,
            ...(secret ? { 'openfal-signature': sign(secret, timestamp, body) } : {}),
          },
          body,
          redirect: 'manual',
          signal: AbortSignal.any([closing.signal, AbortSignal.timeout(10_000)]),
        });
        await response.body?.cancel();
        if (response.ok) return;
        problem = `status ${response.status}`;
      } catch (failure) {
        problem = (failure as Error).message;
      }
      if (closing.signal.aborted) return;
      const delay = retryDelaysMs[attempt];
      if (delay === undefined) {
        console.warn(`webhooks: gave up on job ${id} after ${attempt + 1} attempts (${problem})`);
        return;
      }
      await new Promise<void>((done) => {
        const timer = setTimeout(done, delay);
        closing.signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
      });
      if (closing.signal.aborted) return;
    }
  }

  return {
    id: 'webhooks',
    init(app) {
      const url = app.env.OPENFAL_WEBHOOK_URL;
      if (!url) return;
      if (!/^https?:$/.test(URL.parse(url)?.protocol ?? '')) throw new Error('OPENFAL_WEBHOOK_URL must be an http or https URL');
      const secret = app.env.OPENFAL_WEBHOOK_SECRET;
      app.jobs.onChange((job) => {
        if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') void deliver(url, secret, job);
      });
    },
    close: () => closing.abort(),
  };
}

export default webhooks();
