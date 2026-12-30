# OpenFal job server

One address for image, video and audio jobs. Send a job, disconnect, and come back for the result with its ID. It runs on your computer and needs Node 22.18 or newer, with nothing to install.

```bash
cd apps/job-server
npm start
```

Open `http://127.0.0.1:4000` to pick a model, fill in its inputs and watch the queue. Or send a job from a terminal:

```bash
curl -s http://127.0.0.1:4000/v1/models
curl -s -X POST http://127.0.0.1:4000/v1/jobs \
  -H 'content-type: application/json' -H 'idempotency-key: my-first-job' \
  -d '{"model":"test-card","input":{"text":"Hello"}}'
curl -s http://127.0.0.1:4000/v1/jobs
```

| Request | What it does |
| --- | --- |
| `GET /v1/models` | List models and their inputs. |
| `POST /v1/jobs` | Submit `{model, input}`. Repeating an `Idempotency-Key` returns the first job. |
| `GET /v1/jobs`, `GET /v1/jobs/:id` | Read job status, result files and errors. |
| `POST /v1/jobs/:id/cancel` | Cancel a queued or running job. |
| `POST /v1/batches` | Submit `{model, items: [{id, input, requestKey?}]}`. Each item becomes an ordinary job; invalid items are returned as item errors while valid items are queued. |
| `GET /v1/batches/:id` | Read aggregate `counts`, fractional `progress`, overall `status`, and each item's job ID/status/error. |
| `POST /v1/batches/:id/cancel` | Cancel every queued or running job in the batch. |

### Batch submissions

Item IDs are required, unique within a batch, and are stable idempotency keys for that model. Repeating an item ID with the same validated input returns the existing job instead of doing the work again; changing its input returns an item error. Use `requestKey` when an ID should be reused for separate client-side names. A batch-level `Idempotency-Key` (or `requestKey` body field) safely replays the complete submission.

For example:

```bash
curl -s -X POST http://127.0.0.1:4000/v1/batches \
  -H 'content-type: application/json' -H 'idempotency-key: morning-set-1' \
  -d '{"model":"test-card","items":[{"id":"first","input":{"text":"One"}},{"id":"second","input":{"text":"Two"}}]}'
```

The response includes `items`, `counts` (`queued`, `running`, `succeeded`, `failed`, `cancelled`), `progress` from 0 to 1, and an aggregate `status`. Validation failures count as `failed` but do not prevent valid items from being submitted. Every successful item has a `jobId`, which can also be read through the existing job endpoints.

## What is included

| Module | What it adds |
| --- | --- |
| [Playground](modules/playground/README.md) | A web page with a form for every model. |
| [Job history](modules/history/README.md) | Jobs and results that survive a restart. |
| [Your own programs](modules/commands/README.md) | Run a Python script or any local program as a queued model. |
| [Image generation](modules/image-api/README.md) | Any OpenAI-style image API, with your own key. |
| [Another machine](modules/remote-workers/README.md) | Use the models of a second computer with a GPU. |
| [Video tools](modules/video-tools/README.md) | Turn a picture into a clip, add sound or save a frame. Needs `ffmpeg`. |
| [Text to speech](modules/speech/README.md) | The voices already on your computer. |
| [Webhooks](modules/webhooks/README.md) | Call your app when a job finishes. |
| [Access keys](modules/access-keys/README.md) | Ask for a key on every request. |

The server listens on this computer only. Set up access keys before you change `OPENFAL_HOST`. Other settings are `OPENFAL_PORT`, `OPENFAL_DATA_DIR` and `OPENFAL_CONCURRENCY` (jobs run at once, 1 by default).

## Add a module

Each folder in `modules/` with an `index.ts` loads at startup. It exports a `Module` (see [the types](src/types.ts)) that can add models, routes, a request guard and job listeners. Start from [`modules/test-card`](modules/test-card/index.ts), then run `npm install && npm run check`.

Licensed under [Apache-2.0](../../LICENSE).
