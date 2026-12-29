import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream';
import { HttpError } from './errors.ts';
import { contentType } from './files.ts';
import { json, readJson } from './http.ts';
import type { Job, Route } from './types.ts';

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
  // pipeline closes the file when the client gives up, which browsers do on every seek. There is
  // no one left to tell about an error: the response is destroyed with it.
  else pipeline(createReadStream(path, { start, end }), res, () => {});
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
    method: 'DELETE',
    path: '/v1/jobs/:id',
    handler: (_req, res, { app, params }) => {
      app.jobs.remove(params.id!);
      json(res, 200, { id: params.id, deleted: true });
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
    json(res, 200, { name: 'OpenFal', endpoints: ['GET /v1/models', 'POST /v1/jobs', 'GET /v1/jobs', 'GET /v1/jobs/:id', 'POST /v1/jobs/:id/cancel', 'DELETE /v1/jobs/:id'] }),
};
