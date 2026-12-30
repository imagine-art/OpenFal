# Running the console

With Node 22.23 or later in the 22.x series, run `npm ci`, `npm ci --prefix runtime` and `npm start` from the repository root. In a second terminal run `node runtime/server.mjs`. Open the URL printed by Vite and select **Dashboard** in Products. Use **Choose model → Advanced connection settings** to pair with the private session token. The static build works under a Pages project path with hash navigation. The runner binds only to 127.0.0.1 on port 8789.

![Usage after a browser render](screens/ops-dashboard.jpg)

## Try an end-to-end run

1. Choose **Deployments**, keep the Landscape Studio CPU engine, give the endpoint a name such as `my-studio` and deploy. This renderer uses procedural graphics. Select ComfyUI instead to run an installed image checkpoint on a GPU. Review the sample prompt. Activation renders a sample on each selected computer.
2. Submit a prompt. Inspect the job in Local queue and save the resulting image to Assets. Pausing blocks new submissions and holds waiting jobs until resume. Only waiting jobs can be cancelled.
3. Deploy the same name with a different prefix. The old revision remains available for rollback. Jobs retain their original revision. For a lost worker connection, wait for the original worker to reconnect before retrying.
4. To let another local process submit to the endpoint, issue a scoped key. Keep it outside source control. Revoke it in API keys or restart the runner. Inspect jobs using the owner session.

```sh
curl http://127.0.0.1:8789/control \
  -H "Authorization: Bearer $SUBMISSION_KEY" -H 'Content-Type: application/json' \
  -d '{"action":"submit","name":"my-studio","input":{"prompt":"Sunset over a mountain lake"}}'
```

## Screen map

| Route | Controls and data | Execution |
|---|---|---|
| [#dashboard](screens/ops-dashboard.jpg) | Filter the period, examine requests, download JSON | Browser |
| #requests | Search IDs, filter status, inspect errors, delete logs, reopen supported inputs or recover a hosted job | Browser, optional runner |
| [#assets](screens/ops-assets.jpg) | Import, organize, tag, reuse, edit, download and export images | Browser |
| [#agent](screens/ops-agent.jpg) | Projects, suggestions, prompt review, optional local Ollama refinement and approved render | Browser or runner |
| [#editor](asset-editor/README.md) | Combine images, crop, add text and masks, save a linked project or download a PNG, PSD or JSON file | Browser |
| [#training](screens/ops-training.jpg) | Caption pictures, export a dataset, train a style and reuse the saved weights | [AI Toolkit](../runtime/control/training/vendor/ai-toolkit/UPSTREAM.md) on a paired Linux NVIDIA machine, mflux on Apple Silicon, or confirmed paid FLUX training with your fal key |
| #serverless | Inspect worker health and jobs, drain or resume machines, submit requests | Runner |
| #runners | Follow machine events and logs, filter them and copy a link to one event | Runner, fal account for hosted machines |
| [#deployments](screens/ops-deployments.jpg) | Test revisions, activate or roll back, pause and resume | Runner and selected workers |
| #local | Watch live requests, cancel waiting jobs, retry and save outputs to Assets | Runner |
| #compute | Check local models, inspect fal machines and metrics, manage Lambda rentals | Runner, separate provider credentials |
| #cluster | [Blur a picture or run a custom model](cog-containers.md) and manage workloads | Paired runner with Cog and Docker for the example, an approved Cog service for custom models, or kubectl for cluster management |
| #usage | Filter requests, inspect timings and costs, export JSON | Browser or paired workers |
| #platform | Search models and manage hosted resources | Paired runner, account key for private actions |
| #estimate | Estimate one request using the [fal pricing API](https://fal.ai/docs/documentation/model-apis/pricing) | Runner with FAL_KEY |
| [#spending](screens/ops-spending.jpg) | Set a per-provider reserve, period, threshold and optional lock | Browser only |
| #teams | Manage local members, permissions, limits, activity and audit exports | Runner database |
| #keys | Issue, copy once and revoke submit-only endpoint credentials | Runner memory |
| #hooks | Select events, inspect delivery attempts, replay or review signed results | Runner |
| #mcp | Grant endpoint access to JavaScript, Python, the command line and MCP | Runner and private client |

## Hosted API

Pair the runner, open **Hosted API → Models → Search models** and try “upscale”. The model search and webhook address lookup work without a provider key. For private operations choose fal in **Start with provider**, or set `FAL_KEY` privately before starting the runner. Choose **Area** and **Action**, then check **Advanced** for permissions and accepted fields. Some actions require an enabled organization, compute access or enterprise billing. **Access keys → Create access key** opens the provider dashboard for sign-in. Existing keys cannot create other keys.

Use **Load current settings** before replacing file access or storage settings. Paste the original upload URL without extra parameters. Local file uploads in the serverless section accept up to 11 MiB. Review changes before sending them. **Stop waiting** ends the local connection. Check the hosted resource before retrying a change. Log streams run for up to ten minutes and keep the most recent 100,000 characters on screen.

## Workers and cloud machines

Use **Deployments** with no remote workers selected to run on this computer. To add a trusted machine, start the same runner there. Forward its loopback port privately, for example with `ssh -N -L 127.0.0.1:8791:127.0.0.1:8789 user@host`. On the coordinating computer set `OPENFAL_WORKERS` to a JSON array like `[{"name":"east","port":8791,"token":"<private peer pairing token>"}]`. Supply the actual token through the local environment. Use unique names and ports for up to 12 peers. Update the token when the peer restarts.

Restart the coordinator, reconnect and check **Serverless**. Health checks run every 15 seconds and do not block startup. `workers` in a deployment is a candidate pool: new jobs use a healthy, idle worker, and ComfyUI jobs additionally require the selected model to be reported by that worker. A worker that fails a health or run request is temporarily suppressed with a short circuit-breaker backoff (up to two minutes) while other compatible workers remain eligible; the next health check can restore it. Each worker handles one job at a time. **Drain** lets active work finish. After a disconnect the coordinator asks the original worker for the result without resubmitting. Workers keep up to 32 recovery images for up to 24 hours.

The coordinator never retries a `workerRun` after it has been sent: a lost response may mean the worker accepted and completed the request. The job keeps its original worker and dispatch ID for receipt recovery, so retry manually only after checking the request state. Cancelling still applies only to queued jobs; it does not cancel or fail over a running remote request.

**Compute** reads fal machine and cluster measurements with the matching permission. For Lambda Cloud, register a public SSH key and set `LAMBDA_API_KEY` on the runner. Only enable `LAMBDA_MCP_ALLOW_WRITE=1` to permit rentals and termination. Review the region, hourly price and attached storage before approving. The hourly limit applies to the machine price alone. Closing OpenFal leaves the rental running. Confirm termination and check the provider account for remaining charges.

For **Cluster workloads**, see **Advanced → Connect your Kubernetes cluster**. Configure `OPENFAL_CLUSTER_PROFILES` privately with a trusted context, namespace and pinned image. Knative services and KEDA workers need the corresponding controllers in that cluster.

## Client and team access

Use **Teams & access** to create a local team and member, select a role and issue a key for one app. Team keys work with `POST /control`. A submitter can start work. A creator can also inspect and cancel their own jobs. A reader can inspect their own jobs. Role changes and revocation apply to existing keys. Alerts and optional blocks count accepted team requests per UTC period, including failures and cancellations. Pausing a team leaves existing jobs running. These counts are separate from provider bills.

Use **MCP server** to grant access to one local deployment or hosted endpoint. Set a submission limit and choose whether to allow cancellation. Review the maximum number of paid submissions for a hosted grant. Each token can retrieve only its own requests and expires when revoked or the runner stops. Give the client `OPENFAL_SDK_TOKEN` privately and set `OPENFAL_SDK_PORT` to the displayed port. Keep the provider key on the runner.

The screen supplies JavaScript, Python, command-line and MCP examples for the chosen endpoint. In an activated Python 3.11+ virtual environment, run `python3 -m pip install -r runtime/sdk/requirements.txt` from the repository root, then `python3 runtime/sdk/openfal.py info` to inspect the grant without submitting work. For MCP, download the scoped configuration and set the token separately in the client environment.

## Module boundaries and sources

The router in [console/index.js](../web/src/console/index.js) accepts overrides keyed by route. Each replacement supplies a version, contract 1 and a mount function receiving the scoped renderer, abort signal and runner. The data store is independent of views. To replace a runner adapter, inject it through [selectModules](../runtime/modules.mjs) with the same contract and methods, then run the adapter and browser tests. Update the two lockfiles independently. The registries accept trusted installed code only.

| Component | Upstream | Role |
|---|---|---|
| Console | [Lit](https://github.com/lit/lit), [Lucide](https://github.com/lucide-icons/lucide), [Chart.js](https://github.com/chartjs/Chart.js) | Rendering, icons and charts |
| Storage and export | [Dexie](https://github.com/dexie/Dexie.js), [fflate](https://github.com/101arrowz/fflate) | IndexedDB and dataset ZIPs |
| Editor | [miniPaint](../vendor/minipaint/UPSTREAM.md) | Layer editing, masks and project export |
| CPU renderer | [Canvas](https://github.com/Brooooooklyn/canvas), [simplex-noise](https://github.com/jwagner/simplex-noise.js) | Shared landscape algorithm in Node and the browser |
| Control service | Node SQLite, [Zod](https://github.com/colinhacks/zod), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | Queue, schemas and stdio tools |
| Providers | [fal JS](https://github.com/fal-ai/fal-js), [Ollama](https://github.com/ollama/ollama), [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | Hosted operations, local prompt refinement and GPU rendering |

The npm lockfiles identify exact packages and versions. See the [browser notices](../web/public/third-party-notices.txt) and the licenses shipped with installed packages. The wrapper code, route contracts and local job service live here.

## Data and operational limits

* Browser records include prompts, previews and generated assets. Deleting a request leaves saved assets and project copies intact. Clear site data to erase IndexedDB. The playground's quick list resets on reload. Hosted results can expire.
* The runner uses `~/.openfal/control.sqlite` unless `OPENFAL_DB` is set. Protect it like your prompts and images. Stop the runner before backing up the database directory. The queue holds up to 32 waiting jobs. The console shows the latest 200 jobs. There is no automatic retention policy.
* The local spending lock uses user-supplied estimates for recorded requests in this browser. Failed attempts count. Deleting records changes the calculation. OpenFal training submissions use the fal reserve. Other clients and direct API calls are outside that lock. Check provider billing before retrying.
* For optional notifications set `OPENFAL_HOOK` to a trusted HTTPS receiver or HTTP on 127.0.0.1. Open **Webhooks** to select events, inspect attempts and retry delivery. The receiver gets only identifiers, time and state. Set `OPENFAL_HOOK_SECRET` to a shared base64 secret of 32 random bytes to sign deliveries with [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks). Without it, outgoing messages remain unsigned. Deduplicate by `webhook-id` and review interrupted sends before replay. No destination can be set by an incoming job.
* For [signed fal queue callbacks](https://fal.ai/docs/documentation/model-apis/inference/webhooks), set `OPENFAL_HOOK_USER` to your fal user ID. Forward only `POST /webhooks/fal` on your own public HTTPS receiver to the loopback runner with its local Host header. Set `OPENFAL_CALLBACK` to that public URL, restart and submit a queued request. The [Sokosumi verifier](https://github.com/masumi-network/sokosumi/blob/bfaf8fca1eefd57dd401318cd9452594c4498d9c/apps/core/src/lib/image-studio/fal-webhook.ts) checks signatures before SQLite records a response. The first signed JSON result up to 2 MiB is saved per account and original request ID until you delete it. Delivery history retains IDs after deletion to ignore repeats. For larger results use Queue recovery. Hosted notifications are excluded from outbound delivery until selected.
* For full owner access from a trusted MCP client, configure it to launch Node with the absolute path to `runtime/mcp.mjs`. Supply the owner token through the host's `STUDIO_TOKEN` environment. Never publish it. Use `endpoints`, `submit` and `result` for local jobs. The offline `search_models` tool works without pairing. The [connection guide](creator-workflows.md#use-a-local-agent) covers configuration and examples.
* The optional `/agent` adapter uses Ollama on port 11434 for local prompts. Hosted agent access requires a fal key with Agent permission. The shared `/media` adapter requires confirmation for paid jobs.

## Queue HTTP interface

Each local deployment also supports a subset of the [fal queue protocol](https://fal.ai/docs/documentation/model-apis/inference/queue). Use a private Node process on this computer with the owner pairing token in `STUDIO_TOKEN`. The [local client](../runtime/local-client.mjs) routes the [fal JavaScript SDK](https://github.com/fal-ai/fal-js) to loopback and rejects cloud endpoints. It uses the same deployments, revision pins and SQLite jobs as the console.

After deploying `my-studio`, run this from the repository root.

```sh
node --input-type=module <<'JS'
import { localClient } from './runtime/local-client.mjs'
import { writeFile } from 'node:fs/promises'
const studio = localClient()
const { data, requestId } = await studio.subscribe('local/my-studio', {
  input: { prompt: 'Evening at the lake', seed: 27 }
})
const image = data.images[0]
await writeFile(requestId + '.png', Buffer.from(image.url.split(',')[1], 'base64'))
console.log(requestId, data.revision)
JS
```

| Method and path | Behavior |
| --- | --- |
| `POST /local/{name}` | Submit a prompt and optional seed. Returns a request ID and three URLs. |
| `GET /local/{name}/requests/{id}/status?logs=1` | Read state, position while waiting, timestamps and completed processing time. |
| `GET /local/{name}/requests/{id}` | Retrieve the image data URL and pinned revision after completion. |
| `PUT /local/{name}/requests/{id}/cancel` | Cancel a waiting job. A running or finished job returns HTTP 409. |
| `GET /local/{name}/requests/{id}/status/stream` | Follow a submitted job using server-sent events. |
| `POST /local/{name}/stream` | Submit and receive status and the completed image. Add `?chunks=1` to transfer the image in parts. |
| `WS /local/{name}/realtime` | Send a private first frame containing the owner token, then one prompt at a time. |

HTTP paths accept `Authorization: Bearer <owner>` or `Authorization: Key <owner>`. For WebSockets, send `{"token":"<owner>"}` within five seconds, wait for `READY` and send `{"prompt":"Evening at the lake"}`. Use JSON text or MessagePack binary frames. Keep credentials out of URLs, browser bundles and logs. Closing a stream leaves the job in the queue. Use the request ID to retrieve its output or cancel while it is still waiting. The local CPU renderer produces procedural images.
