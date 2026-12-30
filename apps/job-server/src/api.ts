import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError } from './errors.ts';
import { contentType } from './files.ts';
import { json, readJson } from './http.ts';
import type { Batch, Job, Route } from './types.ts';

/** Long data: URLs are shortened so job listings stay readable. */
export function publicJob(job: Job): Job {
  const input = Object.fromEntries(
    Object.entries(job.input).map(([name, value]) =>
      typeof value === 'string' && value.startsWith('data:') && value.length > 200
        ? [name, `${value.slice(0, value.indexOf(',') + 1)}[${value.length} characters]`]
        : [name, value],
    ),
  );
  return { ...job, input };
}

export function publicBatch(batch: Batch): Batch & { counts: Record<string, number>; progress: number; status: string } {
  const counts: Record<string, number> = { queued: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0 };
  for (const item of batch.items) counts[item.status]++;
  const done = counts.succeeded + counts.failed + counts.cancelled;
  const status = done === batch.items.length ? (counts.failed ? 'failed' : counts.cancelled ? 'cancelled' : 'succeeded') : counts.running ? 'running' : 'queued';
  return { ...batch, counts, progress: batch.items.length ? done / batch.items.length : 0, status };
}

function serveFile(req: IncomingMessage, res: ServerResponse, path: string): void {
  let size: number;
  try {
    const stats = statSync(path);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    throw new HttpError(404, 'File not found');
  }
  const headers: Record<string, string | number> = {
    'content-type': contentType(path),
    'x-content-type-options': 'nosniff',
    // Result files are untrusted: an SVG must not run scripts on this origin.
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'accept-ranges': 'bytes',
  };
  // Browsers ask for byte ranges when playing and seeking video.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end || start >= size) {
      res.writeHead(416, { 'content-range': `bytes */${size}` });
      res.end();
      return;
    }
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['content-length'] = size === 0 ? 0 : end - start + 1;
  res.writeHead(headers['content-range'] ? 206 : 200, headers);
  if (req.method === 'HEAD' || size === 0) res.end();
  else createReadStream(path, { start, end }).pipe(res);
}

export const coreRoutes: Route[] = [
  {
    method: 'GET',
    path: '/v1/models',
    handler: (_req, res, { app }) =>
      json(res, 200, {
        models: [...app.models.values()].map(({ id, title, description, inputs }) => ({ id, title, description, inputs })),
      }),
  },
  {
    method: 'POST',
    path: '/v1/jobs',
    handler: async (req, res, { app }) => {
      const body = await readJson(req);
      if (typeof body.model !== 'string') throw new HttpError(400, '"model" is required');
      const requestKey = req.headers['idempotency-key'] ?? body.requestKey;
      if (requestKey !== undefined && typeof requestKey !== 'string') throw new HttpError(400, '"requestKey" must be a string');
      const { job, created } = app.jobs.submit(body.model, body.input, requestKey);
      json(res, created ? 201 : 200, publicJob(job));
    },
  },
  {
    method: 'POST',
    path: '/v1/batches',
    handler: async (req, res, { app }) => {
      const body = await readJson(req);
      if (typeof body.model !== 'string') throw new HttpError(400, '"model" is required');
      const requestKey = req.headers['idempotency-key'] ?? body.requestKey;
      if (requestKey !== undefined && typeof requestKey !== 'string') throw new HttpError(400, '"requestKey" must be a string');
      const result = app.jobs.submitBatch(body.model, body.items, requestKey);
      json(res, result.created ? 201 : 200, publicBatch(app.jobs.getBatch(result.batch.id)!));
    },
  },
  {
    method: 'GET',
    path: '/v1/batches/:id',
    handler: (_req, res, { app, params }) => {
      const batch = app.jobs.getBatch(params.id!);
      if (!batch) throw new HttpError(404, 'Batch not found');
      json(res, 200, publicBatch(batch));
    },
  },
  {
    method: 'POST',
    path: '/v1/batches/:id/cancel',
    handler: (_req, res, { app, params }) => {
      const batch = app.jobs.cancelBatch(params.id!);
      json(res, 200, publicBatch(batch));
    },
  },
  {
    method: 'GET',
    path: '/v1/jobs',
    handler: (_req, res, { app, url }) => {
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 500);
      json(res, 200, { jobs: app.jobs.list().slice(0, limit).map(publicJob) });
    },
  },
  {
    method: 'GET',
    path: '/v1/jobs/:id',
    handler: (_req, res, { app, params }) => {
      const job = app.jobs.get(params.id!);
      if (!job) throw new HttpError(404, 'Job not found');
      json(res, 200, publicJob(job));
    },
  },
  {
    method: 'POST',
    path: '/v1/jobs/:id/cancel',
    handler: (_req, res, { app, params }) => json(res, 200, publicJob(app.jobs.cancel(params.id!))),
  },
  {
    method: 'GET',
    path: '/files/:folder/:name',
    handler: (req, res, { app, params }) => serveFile(req, res, app.files.path(params.folder!, params.name!)),
  },
];

/** Shown at / when no module provides a page there. */
export const indexRoute: Route = {
  method: 'GET',
  path: '/',
  handler: (_req, res) =>
    json(res, 200, { name: 'OpenFal', endpoints: ['GET /v1/models', 'POST /v1/jobs', 'GET /v1/jobs', 'GET /v1/jobs/:id', 'POST /v1/jobs/:id/cancel'] }),
};
