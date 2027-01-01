# Reuse a workflow as a form or a local API

1. Open [Workflows](https://imagine-art.github.io/OpenFal/#workflows) and select **Campaign sizes**.
2. Select **Versions**, choose **This browser** and press **Publish version**. Nothing is uploaded. Give the first version a short name such as `lake`.
3. Change the prompt in the version form and select **Run this version**. The original stays unchanged. This example returns square and vertical images made with the built-in landscape renderer.
4. Open **Versions** again. Select the published entry, choose **Edit a copy**, change a step and publish under the same name to make another version.
5. **Withdraw version** removes the selected definition. The version number stays retired. Copies already downloaded or imported remain available to their holders.

A browser version stores the typed graph, the default prompts and the module versions on this device. Each prompt becomes a required string. Generated results are separate. **Save ZIP** carries reference pictures to another device. Browser versions need their original asset records in Assets. If a module has changed, review the graph before making a fresh version.

## Call the paired computer

Use **Local API** in Versions to publish an image workflow on the computer running OpenFal. This creates a private loopback endpoint. It requires the runner's session token. The app sends it from memory. Never paste a token into the graph, a prompt, a public URL or a repository.

The runner supports prompts, suffixes, Landscape Studio, color grades, crop, extend, local generation and editing, Replicate, ImagineArt, the fal Schnell image step, the Kontext single-image edit and image outputs. Choose an installed model before publishing a local generation step. Use the browser for other nodes, including video, sound, uploads and browser-only inference. Each runner version accepts up to 16 steps and four outputs. A running version uses the published settings and the exact adapter versions. It cannot install models or supply executable code.

In the local app, the same form can invoke the API and save individual results to Assets. For command-line access, start the standalone runner per the [runner instructions](../runtime/README.md) and pair it with the studio. The example below uses its default port and reads the pairing token from the local environment.

```sh
curl --fail --silent --show-error \
  -H "Authorization: Bearer $STUDIO_TOKEN" \
  http://127.0.0.1:8789/workflows/lake/1
```

Use the input field names from the response. For example, a workflow with a prompt named `prompt_1` accepts this request.

```sh
curl --fail --silent --show-error \
  -H "Authorization: Bearer $STUDIO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"input":{"prompt_1":"High clouds over a green lake"}}' \
  http://127.0.0.1:8789/workflows/lake/1 > result.json
```

| Request | Behavior |
| --- | --- |
| GET /workflows | List active versions, most recent first. |
| POST /workflows | Send `action` set to `publish` with a lowercase `name` and a typed `graph` from Export. The response includes an invocation example. |
| GET /workflows/{name}/{revision} | Return input and output schemas, graph, adapter pins and required approvals. |
| POST /workflows/{name}/{revision} | Send an `input` object. Inspect `events`, `errors` and `output` in the response. Successful branches can return image data URLs even when another branch fails. |
| POST /workflows | Send `action` set to `revoke` with `name` and numeric `revision` to withdraw a version. |

If any connected steps use paid providers, first review their endpoints and what data they will receive. A request requires an explicit `approve` list matching the returned `approvals` step for step. The API rejects missing approvals before invoking any step. Closing the panel or pressing **Stop workflow** stops subsequent work. A request already submitted can still incur a charge. Check the existing request before retrying.

The [shared contract](../web/src/workflows/release.js) and [scheduler](../web/src/workflows/execute.js) run in the browser and on the paired machine. [Zod](https://github.com/colinhacks/zod) validates runner messages, [Dexie](https://github.com/dexie/Dexie.js) stores browser versions and SQLite stores the local API versions. [Runner tests](../runtime/tests/workflow-api.test.mjs) exercise real local branch rendering, restart, revocation, adapter changes, stopping and guarded provider adapters. [Browser tests](../tests/workflow-versions.spec.js) operate the forms and download the rendered output. Remote provider replies in these checks are simulated. No paid jobs are needed.

The [fal workflow guide](https://fal.ai/docs/documentation/model-apis/workflows) describes model chains and step events. OpenFal uses its own local versioned schema. The runner returns a collected event list. Live fal account deployment and streaming are separate features.

## Compare releases before running them

Open a published version and choose another published revision with the same name under **Compare published versions**. The comparison lists added/removed nodes, changed settings by field name, moved nodes, incoming ports, changes to input/output schemas, pinned modules and paid steps. A separate JSON report can be downloaded without exposing prompt text, asset references or input defaults. It never invokes a workflow or modifies either release. Stable step IDs identify the same step across revisions.

Release changes are separated from canvas-only movements so harmless layout edits do not obscure operational changes.
