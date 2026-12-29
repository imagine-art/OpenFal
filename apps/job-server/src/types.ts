import type { IncomingMessage, ServerResponse } from 'node:http';
import type { App } from './app.ts';

export interface Field {
  type: 'string' | 'number' | 'boolean' | 'file';
  description?: string;
  required?: boolean;
  default?: string | number | boolean;
  options?: string[];
  min?: number;
  max?: number;
  multiline?: boolean;
}

export type Input = Record<string, string | number | boolean>;

export interface OutputFile {
  url: string;
  name: string;
  contentType: string;
  bytes: number;
}

export interface RunContext {
  jobId: string;
  /** Aborted when the job is cancelled or the server stops. */
  signal: AbortSignal;
  /** Empty scratch folder, deleted after the job. */
  workDir: string;
  /** Publish a result file and return its public description. */
  saveFile(name: string, data: Buffer | string): OutputFile;
  /** Read a file input: a data: URL or a /files/ URL from this server. */
  readFile(ref: string): Buffer;
}

export interface Output {
  files?: OutputFile[];
  [key: string]: unknown;
}

export interface Model {
  id: string;
  title: string;
  description?: string;
  inputs: Record<string, Field>;
  /**
   * For work done somewhere else, such as another machine or a hosted API. Models in the same
   * lane share its slots, and none of the slots set by OPENFAL_CONCURRENCY.
   */
  lane?: Lane;
  run(input: Input, ctx: RunContext): Promise<Output>;
}

export interface Lane {
  name: string;
  /** Jobs from this lane that run at once. */
  jobs: number;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  model: string;
  input: Input;
  status: JobStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  output?: Output;
  error?: string;
  requestKey?: string;
}

export interface RouteContext {
  url: URL;
  params: Record<string, string>;
  app: App;
}

export interface Route {
  method: string;
  /** Path with optional :name segments, for example /v1/jobs/:id */
  path: string;
  handler(req: IncomingMessage, res: ServerResponse, ctx: RouteContext): void | Promise<void>;
}

/** A module is a folder in modules/ whose index.ts default-exports this. */
export interface Module {
  id: string;
  models?: Model[];
  routes?: Route[];
  /** Runs before every request. Return true after answering the request yourself. */
  guard?(req: IncomingMessage, res: ServerResponse, url: URL): boolean | Promise<boolean>;
  /** Set up: read config, add models, subscribe to job changes. */
  init?(app: App): void | Promise<void>;
  /** Runs after every module is initialised, before the queue starts. */
  start?(app: App): void | Promise<void>;
  close?(): void | Promise<void>;
}
