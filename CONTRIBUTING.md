# Contributing to OpenFal

Corrections to the [manual](docs/README.md), reproducible bug reports and new workflows are welcome. Read the [code of conduct](CODE_OF_CONDUCT.md) and [search existing issues](https://github.com/imagine-art/OpenFal/issues) before starting. For a new model or a larger change, [describe your use case](https://github.com/imagine-art/OpenFal/issues/new/choose) so others can help with the design.

## Run the studio

Use Git, npm and Node.js 22.23 or a newer 22.x release. Fork OpenFal, clone your fork and run these commands from the repository root.

```sh
git switch -c improve-openfal
npm ci --ignore-scripts
npm ci --prefix runtime --ignore-scripts
npm start
```

Open the local URL printed by Vite. In **Playground**, try **Landscape Studio** and change the seed. This example runs in your browser without a key or a GPU.

For work on provider connections or local models, run `node runtime/server.mjs` in a second terminal and follow the [pairing guide](runtime/README.md#pair-once-per-session). Keep provider keys in the runner environment. Never put them in web code or shared examples.

## Find the right files

| Area | Start here |
| --- | --- |
| Navigation, Playground and tools | [App entry point](web/src/app.js), [Playground](web/src/playground/), [tools](web/src/tools/) |
| Model search and requests | [Model adapters](web/src/models/), [Sandbox](web/src/sandbox/) |
| Workflow canvas and saved projects | [Workflows](web/src/workflows/) |
| Local runner and provider calls | [Server](runtime/server.mjs), [adapters](runtime/adapters/), [ComfyUI workflows](runtime/workflows/) |
| Automated checks | [Studio tests](tests/), [runner tests](runtime/tests/) |

## Add a model or module

### Hosted model

1. Look up the public endpoint ID in [the model index](web/public/model-index.json). To refresh the index from fal, run `node scripts/snapshot.mjs` and review the generated diff.
2. For a dedicated tool, add a unique slug, the text and reference endpoints, and example prompts to the [generator catalog](web/src/tools/generator-catalog.js). Add the slug to [the tool directory](web/src/tools/directory.js).
3. Check both input modes against the published schema and keep the cost confirmation before submission. Review the expected tools in the [generator checks](tests/generator.unit.mjs) and [directory checks](tests/tool-directory.spec.js).

### Local image model

Add single checkpoints to the [model catalog](runtime/models.mjs). Record each file’s source revision, size, SHA-256 and license. Keep weights out of the repository.

For a model with several files, follow the [Z-Image manifest](runtime/workflows/z-image.files.json) and [graph builder](runtime/workflows/z-image.mjs). Update `recommend` and `installationChoice` in the catalog to handle the new model’s hardware requirements and installation. Connect detection and graph selection in the [ComfyUI adapter](runtime/adapters/comfyui.mjs).

### Provider module

Follow the [browser contracts](docs/model-modules.md) or [runner contracts](docs/runner-modules.md). For a new runner adapter, implement its methods in `runtime/adapters/`, register its ID and contract in [the registry](runtime/modules.mjs), then connect the caller. Export a version like `1.0.0` from the adapter. Use fixtures to exercise failure and cancellation without spending credits.

## Check your change

Choose the checks that cover your change. These commands match the [Pages workflow](.github/workflows/pages.yml).

| Area | Command |
| --- | --- |
| Studio logic | `node --test tests/*.unit.mjs` |
| Local runner | `npm test --prefix runtime` |
| Browser and production build | Install Chromium once with `npx playwright install --with-deps chromium`, then run `npm test` |

Open a pull request against `main`. Explain the user-visible change, list the checks you ran and mention anything you couldn’t verify. Update the manual for new behavior. For dependencies or media, include the source and license in [third-party notices](THIRD_PARTY_NOTICES.md). Review screenshots and logs for private data before uploading them.
