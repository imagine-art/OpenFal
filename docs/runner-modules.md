# Changing one runner backend

The [registry](../runtime/modules.mjs) selects nine adapters at startup. Each adapter exports a plain object with a stable `id`, an interface name and major version in `contract`, a numeric `version` such as `1.0.0` for the implementation, and the methods below. A new implementation can keep the same contract. An incompatible contract, wrong ID, malformed version or missing method stops startup before the runner listens.

| Adapter | Contract | Methods and results |
| --- | --- | --- |
| [comfyui](../runtime/adapters/comfyui.mjs) | `local-image/1` | `inventory()` returns availability, device info and checkpoint names. `generate(input, pause)` returns a local ComfyUI image URL. |
| [fal](../runtime/adapters/fal.mjs) | `hosted-image/1` | `generate(prompt, api, pause)` returns a hosted image URL from fal. |
| [replicate](../runtime/adapters/replicate.mjs) | `hosted-image/1` | The same method submits and polls a Replicate prediction. |
| [imagineart](../runtime/adapters/imagineart.mjs) | `hosted-image/1` | The same method submits and polls an ImagineArt generation. |
| [fal-queue](../runtime/adapters/fal-queue.mjs) | `queue/1` | `createQueue(credentials)` returns a [fal JS](https://github.com/fal-ai/fal-js) client with run, submit, status, streamStatus, result and cancel. A lost submission response never triggers a second paid POST. |
| [huggingface](../runtime/adapters/huggingface.mjs) | `checkpoint/1` | `download(model)` streams the pinned checkpoint from [Hugging Face Hub](https://github.com/huggingface/huggingface.js). |
| [media](../runtime/adapters/media.mjs) | `fal-media/1` | `run(input, env)` submits a confirmed media job, checks a request ID or requests cancellation with the fal JS SDK. |
| [agent](../runtime/adapters/agent.mjs) | `local-chat/1` | `run(input, env)` uses loopback Ollama by default. Hosted actions select the separate [Agent SDK](../runtime/LICENSE-agent-sdk.txt) with an authorized key. |
| [score](../runtime/adapters/score.mjs) | `local-score/1` | `run(input, env)` submits an original track description to a local ACE-Step instance or polls for an MP3. |

All four runners share `/status`, `/generate`, `/install`, `/media`, `/agent` and `/score`. OpenFal includes the additional catalog, pricing and deployment routes and handles hardware detection in the model helper. Run only one listener on port 8789. Each checkout keeps its own lockfile and may upgrade independently.

The image adapters use milliseconds for `pause`. Hosted adapters get an authenticated `api(path, body?)` function that accepts paths on one provider origin. Omitting the body performs a GET. The runner fetches the resulting image without API credentials and checks its host, MIME type and size. The installer verifies bytes and SHA-256 before publishing a file. The browser keeps the same paired routes and provider IDs.

## Serving modules and credits

These modules connect to the [operator screens](operator.md). The registry above controls the shared image adapters. For the additional routes, change the corresponding module imported by [the runner](../runtime/server.mjs). Keep its request contract, permission checks and tests together.

| Module | Connection and upstream notices |
| --- | --- |
| [Hosted image jobs](../runtime/adapters/hosted-image.mjs) | Price, submit, recover and retrieve with [fal JS](../runtime/adapters/LICENSE-fal-client.txt), [Replicate](../runtime/adapters/LICENSE-replicate.txt) and [ImagineArt](../runtime/adapters/LICENSE-imagine-js.txt). The runner keeps provider credentials. |
| [Hosted API](../runtime/control/platform-api.mjs) | [openapi-fetch, Ajv and ajv-formats](../runtime/control/LICENSE-platform.txt) use the [shared operation list](../runtime/control/platform-api.json). Run `node scripts/platform-schema.mjs --check` to compare it with the published schema. Review changes to permissions, paths and required fields before regenerating. |
| [Workers](../runtime/control/replicas.mjs) | [PQueue](../runtime/control/LICENSE-p-queue.txt) limits each machine to one job. [Zod](../runtime/control/LICENSE-zod.txt) validates settings and worker health. [Worker receipts](../runtime/control/worker-receipts.mjs) preserve interrupted results. |
| [Cloud machines](../runtime/control/lambda.mjs) and [cluster profiles](../runtime/control/cluster.mjs) | [Lambda Cloud MCP](../runtime/control/LICENSE-lambda.txt) supplies the instance operations. Cluster changes use the operator's [kubectl](../runtime/control/LICENSE-kubectl.txt). |
| [Live requests](../runtime/control/streams.mjs) | [eventsource-encoder](../runtime/control/LICENSE-eventsource-encoder.txt), [eventsource-parser](../web/public/LICENSE-eventsource-parser.txt), [ws](../runtime/control/LICENSE-ws.txt) and [MessagePack](../runtime/control/LICENSE-msgpack.txt) carry state and image data. |
| [Webhooks](../runtime/control/webhooks.mjs) | [Standard Webhooks](../runtime/control/hooks/LICENSE-standardwebhooks.txt) signs outgoing notifications. The [Sokosumi verifier](../runtime/control/hooks/LICENSE-sokosumi.txt) checks incoming provider callbacks. |
| [Team permissions](../runtime/control/teams.mjs) and [usage](../web/src/console/activity.js) | [CASL](../runtime/control/LICENSE-teams.txt) checks roles and job ownership. [Simple Statistics](../web/public/LICENSE-simple-statistics.txt) summarizes recorded jobs. |
| [Scoped gateway](../runtime/sdk/gateway.mjs) | [JavaScript](../runtime/sdk/client.mjs) uses the [fal SDK](../runtime/LICENSE-fal-client.txt). [Python and CLI](../runtime/sdk/openfal.py) use [fal-client](../runtime/sdk/LICENSE-fal.txt), [HTTPX](../runtime/sdk/LICENSE-httpx.txt) and [Click](../runtime/sdk/LICENSE-click.txt). [MCP tools](../runtime/sdk/tools.mjs) use the [TypeScript SDK](../runtime/sdk/LICENSE-mcp.txt). |

## Upgrade or roll back

1. Use a clean working tree. Replace only the selected adapter with its reviewed version, or change its static import in `runtime/modules.mjs` to a second local implementation. Keep the existing ID and contract. The ComfyUI deployment stays separate from its HTTP adapter.
2. For an SDK change, pin just that package. For example, `npm install --prefix runtime --save-exact --ignore-scripts @fal-ai/client@1.11.0` selects the original queue SDK. Review the changes to both package files. The downloader uses its own `@huggingface/hub` pin.
3. Run the checks below from the repository root in a separate checkout. For a rollback, restore the individual adapter from a known good revision and pin the previous SDK version if it changed. Run the checks again.
4. Start the verified runner when outstanding jobs are done and pair with the new token. A running process retains its selected modules.

```sh
npm ci --prefix runtime --ignore-scripts
npm test --prefix runtime
```

The tests use local fixtures, mock requests and a temporary loopback port. See [the contributing guide](../CONTRIBUTING.md#check-your-change) for the full set of studio and runner checks.

## Override one module in an embedding application

Pass a reviewed adapter directly when constructing a server. This example assumes a custom entry point in `runtime/` that already holds a private pairing token.

```js
import { runner } from './server.mjs'
import replicate from './adapters/replicate.mjs'

const server = runner(token, { modules: { replicate } })
server.listen(8789, '127.0.0.1')
```

Only trusted local code should supply modules. They run with the runner's process permissions. HTTP input cannot select files, install code or set module versions. See [the runner guide](../runtime/README.md) for pairing, keys and local model setup.
