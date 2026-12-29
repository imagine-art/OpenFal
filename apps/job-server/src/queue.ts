import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { HttpError } from './errors.ts';
import type { FileStore } from './files.ts';
import type { Input, Job, Model, RunContext } from './types.ts';
import { validateInput } from './validate.ts';

export type JobListener = (job: Job) => void;

export interface QueueOptions {
  models: Map<string, Model>;
  files: FileStore;
  workDir: string;
  concurrency: number;
}

/** An in-process job queue. Jobs run in the order they were submitted. */
export class JobQueue {
  #jobs = new Map<string, Job>();
  #requestKeys = new Map<string, string>();
  #waiting: string[] = [];
  #running = new Map<string, AbortController>();
  #listeners: JobListener[] = [];
  #started = false;
  #stopped = false;
  #options: QueueOptions;

  constructor(options: QueueOptions) {
    this.#options = options;
  }

  /** Called with a job every time its status changes. */
  onChange(listener: JobListener): void {
    this.#listeners.push(listener);
  }

  get(id: string): Job | undefined {
    return this.#jobs.get(id);
  }

  /** Newest first. */
  list(): Job[] {
    return [...this.#jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Add a job. Repeating a requestKey with the same model and input returns the
   * first job instead of starting the work twice.
   */
  submit(modelId: string, rawInput: unknown, requestKey?: string): { job: Job; created: boolean } {
    const model = this.#options.models.get(modelId);
    if (!model) throw new HttpError(404, `Unknown model "${modelId}"`);
    const input: Input = validateInput(model, rawInput);
    if (requestKey) {
      if (requestKey.length > 200) throw new HttpError(400, 'Request key is longer than 200 characters');
      const existing = this.#jobs.get(this.#requestKeys.get(requestKey) ?? '');
      if (existing) {
        if (existing.model !== modelId || !isDeepStrictEqual(existing.input, input)) {
          throw new HttpError(409, 'This request key was already used with a different model or input');
        }
        return { job: existing, created: false };
      }
    }
    const job: Job = { id: randomUUID(), model: modelId, input, status: 'queued', createdAt: new Date().toISOString(), requestKey };
    this.#add(job);
    this.#waiting.push(job.id);
    this.#emit(job);
    this.#pump();
    return { job, created: true };
  }

  /** Put back a job saved earlier. Queued jobs are queued again. */
  restore(job: Job): void {
    this.#add(job);
    if (job.status === 'queued') {
      this.#waiting.push(job.id);
      this.#pump();
    }
  }

  /** Give up on a restored job that was running when the server stopped. */
  fail(id: string, reason: string): void {
    const job = this.#jobs.get(id);
    if (!job || job.status !== 'running' || this.#running.has(id)) return;
    job.error = reason;
    this.#finish(job, 'failed');
  }

  cancel(id: string): Job {
    const job = this.#jobs.get(id);
    if (!job) throw new HttpError(404, 'Job not found');
    if (job.status !== 'queued' && job.status !== 'running') throw new HttpError(409, `Job already ${job.status}`);
    this.#waiting = this.#waiting.filter((other) => other !== id);
    this.#finish(job, 'cancelled');
    this.#running.get(id)?.abort();
    return job;
  }

  start(): void {
    this.#started = true;
    this.#pump();
  }

  /** Abort running jobs without recording a result for them. */
  stop(): void {
    this.#stopped = true;
    for (const controller of this.#running.values()) controller.abort();
  }

  #add(job: Job): void {
    this.#jobs.set(job.id, job);
    if (job.requestKey) this.#requestKeys.set(job.requestKey, job.id);
  }

  #emit(job: Job): void {
    for (const listener of this.#listeners) {
      try {
        listener(job);
      } catch (error) {
        console.error('Job listener failed:', error);
      }
    }
  }

  #finish(job: Job, status: 'succeeded' | 'failed' | 'cancelled'): void {
    job.status = status;
    job.finishedAt = new Date().toISOString();
    this.#emit(job);
  }

  #pump(): void {
    while (this.#started && !this.#stopped && this.#running.size < this.#options.concurrency) {
      const id = this.#waiting.shift();
      if (!id) return;
      void this.#run(this.#jobs.get(id)!);
    }
  }

  async #run(job: Job): Promise<void> {
    const controller = new AbortController();
    this.#running.set(job.id, controller);
    const workDir = join(this.#options.workDir, job.id);
    job.status = 'running';
    job.startedAt = new Date().toISOString();
    this.#emit(job);
    try {
      const model = this.#options.models.get(job.model);
      if (!model) throw new Error(`Model "${job.model}" is not available on this server`);
      mkdirSync(workDir, { recursive: true });
      const files = this.#options.files;
      const context: RunContext = {
        jobId: job.id,
        signal: controller.signal,
        workDir,
        saveFile: (name, data) => files.save(job.id, name, data),
        readFile: (ref) => files.read(ref),
      };
      const output = await model.run(job.input, context);
      // A cancelled or stopped job keeps its state even if the model finishes late.
      if (!controller.signal.aborted) {
        job.output = output;
        this.#finish(job, 'succeeded');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        job.error = error instanceof Error ? error.message : String(error);
        this.#finish(job, 'failed');
      }
    } finally {
      rmSync(workDir, { recursive: true, force: true });
      this.#running.delete(job.id);
      this.#pump();
    }
  }
}
