import { setTimeout as sleep } from 'node:timers/promises';
import type { App } from '../../src/app.ts';
import { contentType } from '../../src/files.ts';
import type { Input, Job, Model, Module, OutputFile, RunContext } from '../../src/types.ts';

interface Remote {
  name: string;
  base: string;
  key?: string;
}

/** Parse OPENFAL_REMOTES, for example "gpu=http://127.0.0.1:4001". */
export function parseRemotes(env: Record<string, string | undefined>): Remote[] {
  return (env.OPENFAL_REMOTES ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const split = entry.indexOf('=');
      const name = entry.slice(0, split);
      const base = entry.slice(split + 1).replace(/\/+$/, '');
      if (split < 1 || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(name) || !/^https?:$/.test(URL.parse(base)?.protocol ?? '')) {
        throw new Error(`OPENFAL_REMOTES: "${entry}" is not name=http://host:port`);
      }
      return { name, base, key: env[`OPENFAL_REMOTE_KEY_${name.toUpperCase().replaceAll('-', '_')}`] };
    });
}

function request(remote: Remote, path: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<Response> {
  const headers = new Headers(init.headers);
  if (remote.key) headers.set('authorization', `Bearer ${remote.key}`);
  const signals = [AbortSignal.timeout(timeoutMs), ...(init.signal ? [init.signal] : [])];
  return fetch(remote.base + path, { ...init, headers, redirect: 'error', signal: AbortSignal.any(signals) });
}

async function answer<T>(remote: Remote, response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(`${remote.name}: ${body.error ?? `status ${response.status}`}`);
  return body;
}

async function submit(remote: Remote, body: string): Promise<Job> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      // Sending again is safe: the request key makes the other server return the same job.
      return await answer<Job>(remote, await request(remote, '/v1/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body }));
    } catch (error) {
      const network = error instanceof TypeError || (error as Error).name === 'TimeoutError';
      if (!network || attempt >= 2) throw error;
      await sleep(1000);
    }
  }
}

/** The render is already done, so a passing network failure must not throw it away. */
async function download(remote: Remote, file: OutputFile, signal: AbortSignal, delaysMs: number[]): Promise<Buffer> {
  for (let attempt = 0; ; attempt += 1) {
    const delay = delaysMs[attempt];
    let status: number;
    try {
      const response = await request(remote, file.url, { signal }, 600_000);
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      await response.body?.cancel();
      status = response.status;
    } catch (error) {
      if (signal.aborted || delay === undefined) throw error;
      await sleep(delay, undefined, { signal });
      continue;
    }
    // Another try will not change a refusal or a missing file.
    if (delay === undefined || (status < 500 && status !== 429)) {
      throw new Error(`${remote.name}: could not download ${file.name} (status ${status})`);
    }
    await sleep(delay, undefined, { signal });
  }
}

async function runRemotely(remote: Remote, model: Model, remoteId: string, input: Input, ctx: RunContext, pollMs: number, retryDelaysMs: number[]) {
  // Files held here have to travel with the job.
  const forwarded = Object.fromEntries(
    Object.entries(input).map(([name, value]) =>
      model.inputs[name]?.type === 'file' && String(value).startsWith('/files/')
        ? [name, `data:${contentType(String(value))};base64,${ctx.readFile(String(value)).toString('base64')}`]
        : [name, value],
    ),
  );
  let job = await submit(remote, JSON.stringify({ model: remoteId, input: forwarded, requestKey: `remote-${ctx.jobId}` }));
  const path = `/v1/jobs/${encodeURIComponent(job.id)}`;

  try {
    let failures = 0;
    while (job.status === 'queued' || job.status === 'running') {
      await sleep(pollMs, undefined, { signal: ctx.signal });
      try {
        job = await answer<Job>(remote, await request(remote, path, { signal: ctx.signal }));
        failures = 0;
      } catch (error) {
        if (ctx.signal.aborted || ++failures >= 20) throw error;
        await sleep(pollMs * 4, undefined, { signal: ctx.signal });
      }
    }
  } finally {
    if (ctx.signal.aborted) {
      await request(remote, `${path}/cancel`, { method: 'POST' }, 5000).catch(() => console.warn(`remote-workers: could not cancel job on ${remote.name}`));
    }
  }
  if (job.status !== 'succeeded') throw new Error(`${remote.name}: ${job.error ?? `job was ${job.status}`}`);

  const files: OutputFile[] = [];
  for (const file of job.output?.files ?? []) {
    if (!/^\/files\/[^/?#]+\/[^/?#]+$/.test(file.url)) throw new Error(`${remote.name} returned an unexpected file link`);
    files.push(ctx.saveFile(file.name, await download(remote, file, ctx.signal, retryDelaysMs)));
  }
  return files.length ? { ...job.output, files } : { ...job.output };
}

/** Add another OpenFal server's models, listed as <name>.<model>. */
export function remoteWorkers({ pollMs = 500, retryMs = 15_000, downloadDelaysMs = [1000, 5000, 15_000] } = {}): Module {
  const closing = new AbortController();

  async function connect(app: App, remote: Remote): Promise<void> {
    const { models } = await answer<{ models: Model[] }>(remote, await request(remote, '/v1/models', { signal: closing.signal }, 5000));
    for (const listed of models) {
      const id = `${remote.name}.${listed.id}`;
      if (app.models.has(id)) continue;
      const model: Model = {
        ...listed,
        id,
        title: `${listed.title} (on ${remote.name})`,
        run: (input, ctx) => runRemotely(remote, model, listed.id, input, ctx, pollMs, downloadDelaysMs),
      };
      app.addModel(model);
    }
    console.log(`remote-workers: ${models.length} model(s) from ${remote.name}`);
  }

  /** Keep trying a server that was not reachable at startup. */
  async function retry(app: App, remote: Remote): Promise<void> {
    while (!closing.signal.aborted) {
      try {
        await sleep(retryMs, undefined, { signal: closing.signal });
        return await connect(app, remote);
      } catch {
        // still unreachable
      }
    }
  }

  return {
    id: 'remote-workers',
    async init(app) {
      for (const remote of parseRemotes(app.env)) {
        try {
          await connect(app, remote);
        } catch (error) {
          console.warn(`remote-workers: cannot reach ${remote.name} (${(error as Error).message}); will keep trying`);
          void retry(app, remote);
        }
      }
    },
    close: () => closing.abort(),
  };
}

export default remoteWorkers();
