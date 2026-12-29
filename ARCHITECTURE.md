# OpenFal architecture

OpenFal uses the same web app on GitHub Pages and in the desktop download. The browser can edit files, run small models and export results on its own. A Node.js process called the **runner** connects it to local services and provider accounts.

```mermaid
flowchart LR
    UI[Browser studio] -->|Edit or render| Browser[Canvas, workers and ONNX Runtime Web]
    UI -->|Online search and schemas| Catalog[Public fal catalog]
    UI -->|Session token| Runner[Local runner]
    Runner -->|Local generation| Comfy[ComfyUI]
    Runner -->|Provider credentials| Cloud[fal, Replicate or ImagineArt]
    Runner -->|Deployments and jobs| DB[(SQLite)]
```

## Starting a session

[Vite](package.json) builds [web/index.html](web/index.html) and [app.js](web/src/app.js) into a static site. The [desktop launcher](runtime/launch.mjs) serves that site on loopback and gives it a temporary pairing token and the runner's address. Starting [server.mjs](runtime/server.mjs) directly uses `127.0.0.1:8789` and prints a token for manual pairing.

The [browser client](web/src/runner.js) keeps the token in memory. Provider keys come from the runner environment or the [masked launcher prompt](runtime/provider-prompt.mjs). The token lets its holder submit work that can incur charges. Restarting the runner replaces it.

## Following a request

| Action | Code path |
| --- | --- |
| Browse models | The [catalog adapter](web/src/models/fal.js) reads the bundled index for local search. Online search sends the query to fal. The [schema reader](web/src/models/schema.js) turns OpenAPI input definitions into form fields. |
| Edit a file | [Photo and video tools](web/src/tools/) work with browser files and canvases. Some operations, such as [subject cutout](web/src/tools/subject-worker.js), load weights on demand and run in a worker. |
| Generate a picture | `/generate` uses [providers.mjs](runtime/providers.mjs) to select ComfyUI or the chosen hosted service. [modules.mjs](runtime/modules.mjs) checks each adapter's ID, version and required methods. |
| Track a queued job | [Queue history](web/src/history/queue.js) uses an endpoint and request ID to retrieve progress or results. For `/inference`, [the runner](runtime/server.mjs) checks `local/` endpoints against its local queue. It sends hosted requests to the [fal queue adapter](runtime/adapters/fal-queue.mjs). |

## Following a workflow

In [Alpine postcard](web/src/workflows/alpine-postcard.json), a landscape feeds an upscaler. Its output goes to both an image download and a captioned clip. Changing only the caption lets **Run changes** reuse the landscape and upscaled picture during the same session.

1. [graph.js](web/src/workflows/graph.js) validates connections and orders the steps.
2. [execute.js](web/src/workflows/execute.js) checks the cache, calls the [node implementations](web/src/workflows/nodes.js) and skips steps whose inputs failed.
3. Publishing a version [records the required modules](web/src/workflows/release.js). The [private workflow API](runtime/control/workflow-api.mjs) uses the same planner and executor with a smaller set of supported nodes.

## Where work is saved

- **Browser** — [IndexedDB](web/src/console/store.js) holds runs, assets and workflow versions. Local storage holds saved graphs and favorites. The public site and desktop app have different origins, so they have separate libraries.
- **Runner** — SQLite stores [local deployments and jobs](runtime/control/platform.mjs) and published endpoints in `~/.openfal/control.sqlite` by default. Set `OPENFAL_DB` to change the path.
- **Generation service** — ComfyUI keeps its own model and media files. A hosted request sends its inputs to the selected provider. Deleting a browser record only affects that browser's copy.
