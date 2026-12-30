import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { HttpError } from './errors.ts';
import type { FileStore } from './files.ts';
import type { Batch, BatchItem, Input, Job, Model, RunContext } from './types.ts';
import { validateInput } from './validate.ts';

export type JobListener = (job: Job) => void;

export interface QueueOptions {
  models: Map<string, Model>;
  files: FileStore;
  workDir: string;
  concurrency: number;
}

export interface BatchSubmissionItem {
  id: string;
  input: unknown;
  requestKey?: string;
}

/** An in-process job queue. Jobs run in the order they were submitted. */
export class JobQueue {
  #jobs = new Map<string, Job>();
  #batches = new Map<string, Batch>();
  #batchKeys = new Map<string, { batchId: string; model: string; items: BatchSubmissionItem[] }>();
  #batchItemKeys = new Map<string, { jobId: string; model: string; input: Input }>();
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

  getBatch(id: string): Batch | undefined {
    const batch = this.#batches.get(id);
    if (!batch) return;
    return {
      ...batch,
      items: batch.items.map((item) => {
        if (!item.jobId) return { ...item };
        const job = this.#jobs.get(item.jobId);
        return job ? { ...item, status: job.status, error: job.error } : { ...item };
      }),
    };
  }

  /** Submit independent jobs while retaining item-level errors and progress. */
  submitBatch(modelId: string, items: unknown, requestKey?: string): { batch: Batch; created: boolean } {
    if (!this.#options.models.has(modelId)) throw new HttpError(404, `Unknown model "${modelId}"`);
    if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, '"items" must be a non-empty array');
    if (items.length > 500) throw new HttpError(400, 'A batch cannot contain more than 500 items');
    if (requestKey !== undefined && (requestKey.length === 0 || requestKey.length > 200)) {
      throw new HttpError(400, 'Request key must be between 1 and 200 characters');
    }

    const seen = new Set<string>();
    if (requestKey) {
      const existing = this.#batchKeys.get(requestKey);
      if (existing) {
        if (existing.model !== modelId || !isDeepStrictEqual(existing.items, items)) {
          throw new HttpError(409, 'This request key was already used with a different batch');
        }
        return { batch: this.getBatch(existing.batchId)!, created: false };
      }
    }

    const batch: Batch = { id: randomUUID(), model: modelId, items: [], createdAt: new Date().toISOString(), requestKey };
    for (const raw of items) {
      const item = raw as Record<string, unknown> | null;
      const id = item && typeof item.id === 'string' ? item.id : '';
      if (!id || id.length > 200) {
        batch.items.push({ id: id || `item-${batch.items.length}`, status: 'failed', error: 'Item "id" must be a non-empty string of at most 200 characters' });
        continue;
      }
      if (seen.has(`done:${id}`)) {
        batch.items.push({ id, status: 'failed', error: 'Item ids must be unique within a batch' });
        continue;
      }
      seen.add(`done:${id}`);
      const itemRecord = item!;
      const itemRequestKey = itemRecord.requestKey;
      if (itemRequestKey !== undefined && typeof itemRequestKey !== 'string') {
        batch.items.push({ id, status: 'failed', error: 'Item "requestKey" must be a string' });
        continue;
      }
      if (typeof itemRequestKey === 'string' && (itemRequestKey.length === 0 || itemRequestKey.length > 200)) {
        batch.items.push({ id, status: 'failed', error: 'Item "requestKey" must be between 1 and 200 characters' });
        continue;
      }
      let input: Input;
      try {
        input = validateInput(this.#options.models.get(modelId)!, itemRecord.input);
      } catch (error) {
        batch.items.push({ id, status: 'failed', error: error instanceof HttpError ? error.message : String(error) });
        continue;
      }
      const key = `${modelId}:${itemRequestKey ?? id}`;
      const previous = this.#batchItemKeys.get(key);
      if (previous) {
        if (previous.model !== modelId || !isDeepStrictEqual(previous.input, input)) {
          batch.items.push({ id, status: 'failed', error: 'This item idempotency key was already used with different input' });
        } else {
          batch.items.push({ id, jobId: previous.jobId, status: this.#jobs.get(previous.jobId)!.status });
        }
        continue;
      }
      const submitted = this.submit(modelId, input);
      this.#batchItemKeys.set(key, { jobId: submitted.job.id, model: modelId, input });
      batch.items.push({ id, jobId: submitted.job.id, status: submitted.job.status });
    }
    this.#batches.set(batch.id, batch);
    if (requestKey) this.#batchKeys.set(requestKey, { batchId: batch.id, model: modelId, items: items as BatchSubmissionItem[] });
    return { batch, created: true };
  }

  cancelBatch(id: string): Batch {
    const batch = this.#batches.get(id);
    if (!batch) throw new HttpError(404, 'Batch not found');
    for (const item of batch.items) {
      const job = item.jobId ? this.#jobs.get(item.jobId) : undefined;
      if (job && (job.status === 'queued' || job.status === 'running')) this.cancel(job.id);
    }
    return this.getBatch(id)!;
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
