import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { coreRoutes, indexRoute } from './api.ts';
import { HttpError } from './errors.ts';
import { FileStore } from './files.ts';
import { json } from './http.ts';
import { JobQueue } from './queue.ts';
import type { Model, Module, QuotaController, Route } from './types.ts';

export interface AppOptions {
  modules: Module[];
  dataDir: string;
  env?: Record<string, string | undefined>;
  host?: string;
  port?: number;
  concurrency?: number;
}

export interface App {
  env: Record<string, string | undefined>;
  dataDir: string;
  host: string;
  models: Map<string, Model>;
  jobs: JobQueue;
  files: FileStore;
  quotas?: QuotaController;
  addModel(model: Model): void;
}

export interface RunningApp extends App {
  url: string;
  server: Server;
  close(): Promise<void>;
}

/** Read modules/<name>/index.ts for every folder, in name order. */
export async function loadModules(dir: string): Promise<Module[]> {
  const modules: Module[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const index = join(dir, entry.name, 'index.ts');
    if (!entry.isDirectory() || !existsSync(index)) continue;
    const module = (await import(pathToFileURL(index).href)).default as Module | undefined;
    if (!module?.id) throw new Error(`${index} must default-export a module with an id`);
    modules.push(module);
  }
  return modules;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

function match(route: Route, method: string, path: string): Record<string, string> | undefined {
  if (route.method !== method && !(route.method === 'GET' && method === 'HEAD')) return;
  const want = route.path.split('/');
  const have = path.split('/');
  if (want.length !== have.length) return;
  const params: Record<string, string> = {};
  for (const [index, part] of want.entries()) {
    if (part.startsWith(':') && have[index]) {
      try {
        params[part.slice(1)] = decodeURIComponent(have[index]);
      } catch {
        return;
      }
    } else if (part !== have[index]) return;
  }
  return params;
}

/**
 * Block requests made by other websites in the user's browser: a foreign Origin
 * on a write, or (when bound to localhost) a foreign Host from DNS rebinding.
 */
function checkOrigin(req: IncomingMessage, host: string): void {
  const requestHost = req.headers.host ?? '';
  if (LOOPBACK.has(host) && !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(requestHost)) {
    throw new HttpError(403, 'Unexpected Host header');
  }
  const origin = req.headers.origin;
  if (origin && req.method !== 'GET' && req.method !== 'HEAD') {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      // "null" and other opaque origins stay empty
    }
    if (originHost !== requestHost) throw new HttpError(403, 'Cross-origin requests are not allowed');
  }
}

export async function startApp(options: AppOptions): Promise<RunningApp> {
  const dataDir = resolve(options.dataDir);
  const host = options.host ?? '127.0.0.1';
  const models = new Map<string, Model>();
  const files = new FileStore(join(dataDir, 'files'));
  const jobs = new JobQueue({ models, files, workDir: join(dataDir, 'work'), concurrency: options.concurrency ?? 1 });
  const app: App = {
    env: options.env ?? process.env,
    dataDir,
    host,
    models,
    jobs,
    files,
    addModel(model) {
      if (models.has(model.id)) throw new Error(`Two models are called "${model.id}"`);
      models.set(model.id, model);
    },
  };

  const { modules } = options;
  for (const module of modules) {
    for (const model of module.models ?? []) app.addModel(model);
    await module.init?.(app);
  }
  const routes = [...coreRoutes, ...modules.flatMap((module) => module.routes ?? []), indexRoute];

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    checkOrigin(req, host);
    const url = new URL(`http://localhost${req.url?.startsWith('/') ? req.url : '/'}`);
    for (const module of modules) {
      if (await module.guard?.(req, res, url)) return;
    }
    for (const route of routes) {
      const params = match(route, req.method ?? 'GET', url.pathname);
      if (params) return route.handler(req, res, { url, params, app: app });
    }
    throw new HttpError(404, 'Not found');
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (!(error instanceof HttpError)) console.error(error);
      if (res.headersSent) return void res.destroy();
      const known = error instanceof HttpError;
      if (known && error.retryAfter !== undefined) res.setHeader('retry-after', String(error.retryAfter));
      json(res, known ? error.status : 500, { error: known ? error.message : 'Internal error' });
    });
  });

  for (const module of modules) await module.start?.(app);
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(options.port ?? 4000, host, () => done());
  });
  jobs.start();

  const { port } = server.address() as AddressInfo;
  return {
    ...app,
    server,
    url: `http://${host.includes(':') ? `[${host}]` : host}:${port}`,
    async close() {
      jobs.stop();
      for (const module of modules) await module.close?.();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}
