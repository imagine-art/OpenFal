# Local API

[OpenFal manual](README.md) · [Self-hosting](self-hosting.md) · [Troubleshooting](troubleshooting.md)

Use the standalone runner to render an image, submit a job to a local deployment or call a hosted model from your own code. Start with a CPU landscape to try the queue without a provider key, model download or GPU.

## Connect a client

Follow [Run from source](getting-started.md#run-from-source) and [Pair the standalone runner](getting-started.md#pair-the-standalone-runner). The standalone API listens on `http://127.0.0.1:8789`. The desktop launcher uses a different port chosen at startup and pairs its own browser tab.

In a separate terminal at the repository root, put the runner's temporary pairing token in the client environment as `STUDIO_TOKEN`. In Bash or Zsh, run this line, paste the token at the blank prompt and press **Enter**.

```sh
read -rs STUDIO_TOKEN && export STUDIO_TOKEN
```

Check the connection without starting a job.

```sh
curl -sS -H "Authorization: Bearer $STUDIO_TOKEN" http://127.0.0.1:8789/status
```

Look for `comfy`, `models`, `providers` and `recommendation` in the JSON response. An empty model list is fine for the CPU example. Provider names indicate configured keys. The response omits their values.

Use `Authorization: Bearer <pairing token>` for the requests below. Send JSON bodies with `Content-Type: application/json`. The runner accepts up to 16 MiB per JSON body, including base64 data. Keep the token private. Stop the runner to revoke it and run `unset STUDIO_TOKEN` in the client shell when finished.

## Render a landscape

In the paired studio, open **Deployments**. Choose an unused endpoint name such as `lake-demo`, leave **Landscape Studio · CPU** selected and choose **Deploy locally**. Reusing an existing name creates a new active revision.

Run this command from the repository root in the client shell. Change `lake-demo` if you chose a different name. The [Node client](../runtime/local-client.mjs) submits to this computer, waits for completion and returns the result.

```sh
node --input-type=module <<'JS'
import { writeFile } from 'node:fs/promises'
import { localClient } from './runtime/local-client.mjs'

const { data, requestId } = await localClient().subscribe('local/lake-demo', {
  input: { prompt: 'Night over a mountain lake', seed: 27 }
})
const png = Buffer.from(data.images[0].url.split(',')[1], 'base64')
await writeFile(requestId + '.png', png, { flag: 'wx' })
console.log(requestId + '.png', 'revision', data.revision)
JS
```

Open the printed PNG filename or find the request in **Local queue**.

### Use the queue over HTTP

To submit a separate job with cURL, use the deployment name directly in the path.

```sh
curl -sS http://127.0.0.1:8789/local/lake-demo \
  -H "Authorization: Bearer $STUDIO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"Night over a mountain lake","seed":27}'
```

The body accepts a required `prompt` of up to 1,500 characters and an optional integer `seed` from 0 to 2,147,483,647. Keep the returned `request_id` and use the returned URLs with the same authorization header.

| Method and response field | What to expect |
| --- | --- |
| `GET status_url` | Poll for `IN_QUEUE`, `IN_PROGRESS` or `COMPLETED`. Add `?logs=1` for event timestamps. |
| `GET response_url` | After completion, read the data URL in `images[0].url` and the pinned `revision`. |
| `PUT cancel_url` | Waiting jobs, and jobs rendering on this computer, can be cancelled. HTTP 202 means the request was accepted; check the status to see that a render has stopped. |

The local queue returns 409 for a result requested too early, 410 for a cancelled job and 422 for a failed or interrupted one. For a client that only needs to submit to one deployment, issue a scoped key and use [`POST /control`](operator.md#try-an-end-to-end-run). Scoped keys work only on that route.

## Generate one image directly

With [ComfyUI connected](local-model.md), pick a name exactly as it appears in `GET /status` under `models`. This example uses an installed Z-Image Turbo model.

```sh
curl -sS http://127.0.0.1:8789/generate \
  -H "Authorization: Bearer $STUDIO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"provider":"comfyui","model":"Z-Image Turbo","prompt":"Blue enamel teapot","seed":27,"width":512,"height":512}'
```

This call waits for a result and returns an `image` data URL. In Playground, **Request → Copy** gives you the JSON for the current settings. Replace any reference image placeholder with a base64 PNG, JPEG or WebP data URL. Browser-only renderers use their own parameters.

For a paid text-to-image request, `POST /generate` accepts `provider` set to `fal`, `replicate` or `imagineart` and a `prompt`. [Configure the key](provider-keys.md) in the runner first. Direct API calls can spend credits without a browser confirmation.

## Use the fal catalog

These routes require `FAL_KEY`. Copy the endpoint ID and input schema from the model's **API** tab. The runner passes the following requests to fal.

| Route | JSON fields | Result |
| --- | --- | --- |
| `POST /estimate` | `endpoint`, `input` | Sends the input for a pricing estimate. |
| `POST /inference` | `action: "submit"`, `endpoint`, `input` | Submits a potentially billable job. Save `request_id`. |
| `POST /inference` | `action: "status"`, `endpoint`, `requestId` | Checks the same job. |
| `POST /inference` | `action: "result"`, `endpoint`, `requestId` | Retrieves the completed result under `data`. |
| `POST /inference` | `action: "cancel"`, `endpoint`, `requestId` | Requests cancellation. Charges may still apply. |

To check an existing request, substitute your endpoint and request ID in this body and send it to `POST /inference`. The response field `request_id` becomes `requestId` in follow-up calls.

```json
{
  "action": "status",
  "endpoint": "fal-ai/flux/schnell",
  "requestId": "YOUR_REQUEST_ID"
}
```

## More routes

- [Versioned workflows](workflow-versions.md) support schema inspection and execution at `/workflows/{name}/{revision}`.
- [Paired images](templates/README.md) support queued and streaming runs under `/templates/pair/`.
- The [runner guide](../runtime/README.md) covers ComfyUI checks, upscaling, video, prompt assistance and media jobs. The [request handler](../runtime/server.mjs) lists available routes.

## Hosted operations

The [Hosted API panel](operator.md#hosted-api) sends these requests through the paired runner. Review the method and account permissions before submitting a change.

### api.fal.ai/v1

[Official schema](https://fal.ai/docs/api-reference/platform-apis/openapi/v1.json) · 90 operations on 69 paths

| Relative path | Methods |
|---|---|
| `/models/insights` | GET |
| `/models` | GET |
| `/models/pricing` | GET |
| `/models/pricing/estimate` | POST |
| `/models/usage` | GET |
| `/models/analytics` | GET |
| `/models/billing-events` | GET |
| `/models/requests/{request_id}/payloads` | DELETE |
| `/models/requests/by-endpoint` | GET |
| `/models/requests/search` | GET |
| `/workflows` | GET, POST |
| `/workflows/{username}/{workflow_name}` | GET |
| `/assets` | GET |
| `/assets/collections` | GET, POST |
| `/assets/collections/{collection_id}` | GET, PATCH, DELETE |
| `/assets/collections/{collection_id}/hierarchy` | GET |
| `/assets/collections/{collection_id}/favorite` | POST |
| `/assets/collections/{collection_id}/unfavorite` | POST |
| `/assets/collections/{collection_id}/move` | POST |
| `/assets/collections/{collection_id}/assets` | GET, POST, DELETE |
| `/assets/characters` | GET, POST |
| `/assets/characters/{character_id}` | PATCH, GET, DELETE |
| `/assets/characters/{character_id}/favorite` | POST |
| `/assets/characters/{character_id}/unfavorite` | POST |
| `/assets/entities` | GET, POST |
| `/assets/entities/{entity_id}` | GET, PATCH, DELETE |
| `/assets/tags` | GET, POST, PUT |
| `/assets/tags/{tag_id}` | PATCH, DELETE |
| `/assets/uploads` | POST |
| `/assets/{asset_id}` | GET |
| `/assets/{asset_id}/lineage` | GET |
| `/assets/favorite` | POST |
| `/assets/unfavorite` | POST |
| `/assets/{asset_id}/tags` | GET |
| `/assets/tags/{tag_id}/assign` | POST, DELETE |
| `/storage/files/acl` | GET, PUT |
| `/storage/files/sign` | POST |
| `/storage/settings` | GET, PUT |
| `/serverless/analytics` | GET |
| `/serverless/apps` | GET |
| `/serverless/apps/{owner}/{name}/queue` | GET, DELETE |
| `/serverless/apps/{owner}/{name}/runners/history` | GET |
| `/serverless/apps/{owner}/{name}/events` | GET |
| `/serverless/apps/{owner}/{name}/revisions` | GET |
| `/serverless/files/list` | GET |
| `/serverless/files/list/{dir}` | GET |
| `/serverless/files/file/{file}` | GET |
| `/serverless/files/file/url/{file}` | POST |
| `/serverless/files/file/local/{target_path}` | POST |
| `/serverless/metrics` | GET |
| `/serverless/logs/history` | POST |
| `/serverless/logs/stream` | POST |
| `/serverless/requests/by-endpoint` | GET |
| `/serverless/usage` | GET |
| `/compute/metrics` | GET |
| `/compute/instances` | GET |
| `/compute/instances/{id}` | GET, DELETE |
| `/keys` | GET, POST |
| `/keys/{key_id}/revoke` | POST |
| `/keys/{key_id}` | DELETE (deprecated) |
| `/account/billing` | GET |
| `/account/focus` | GET |
| `/account/model-access-controls` | GET |
| `/organization/audit-events` | GET |
| `/organization/billing-events` | GET |
| `/organization/focus` | GET |
| `/organization/teams` | GET |
| `/organization/usage` | GET |
| `/meta` | GET |
