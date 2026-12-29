<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.webp">
    <img src="docs/brand/banner-light.webp" alt="OpenFal" width="100%">
  </picture>
</h1>

<p align="center">
  OpenFal is ImagineArt’s open-source studio for making images, video and speech in your browser, on your GPU or with a provider key.
</p>

<div align="center">

[![Build](https://img.shields.io/github/actions/workflow/status/imagine-art/OpenFal/pages.yml?branch=main&label=build&labelColor=403700)](https://github.com/imagine-art/OpenFal/actions/workflows/pages.yml)
[![Latest release](https://img.shields.io/github/v/release/imagine-art/OpenFal?sort=date&labelColor=403700&color=99EDFF)](https://github.com/imagine-art/OpenFal/releases/latest)
[![License Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-ADFF00?labelColor=403700)](LICENSE)
[![Join Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white&labelColor=403700)](https://discord.gg/ETFn9MzWvG)

**[Open the studio](https://imagine-art.github.io/OpenFal/)** &nbsp; · &nbsp; **[Download](https://github.com/imagine-art/OpenFal/releases/latest)** &nbsp; · &nbsp; **[Docs](docs/)**

</div>

[![Landscape Studio with a sunset prompt, aspect ratio, seed and mountain lake preview](docs/screens/preview/playground-browser-1440.jpg)](https://imagine-art.github.io/OpenFal/#playground/browser)

## What you can make

| [Landscape variations](https://imagine-art.github.io/OpenFal/#sandbox) | [Transparent cutouts](https://imagine-art.github.io/OpenFal/#tools/background-remover) |
| --- | --- |
| [![Four landscape previews in Sandbox](docs/screens/preview/sandbox-1440.jpg)](https://imagine-art.github.io/OpenFal/#sandbox) <br> Compare seeds and save your favorite scene. | [![Portrait before and after background removal](docs/screens/preview/tools-background-remover-1440.jpg)](https://imagine-art.github.io/OpenFal/#tools/background-remover) <br> Refine the edges and save a transparent PNG. |
| **[3D reliefs](https://imagine-art.github.io/OpenFal/#mesh)** | **[Captioned films](https://imagine-art.github.io/OpenFal/#workflows/clip)** |
| [![An image turned into a relief in the 3D viewer](docs/screens/preview/mesh-1440.jpg)](https://imagine-art.github.io/OpenFal/#mesh) <br> Give a picture depth and export a GLB. | [![Connected landscape and caption nodes in Workflows](docs/screens/preview/workflows-clip-1440.jpg)](https://imagine-art.github.io/OpenFal/#workflows/clip) <br> Pair a scene with text and render a short clip. |

[Browse screens](https://imagine-art.github.io/OpenFal/screen-guide/)

## A picture made on a Mac

[![A yellow teapot and fresh sage generated in the local Playground](docs/real-runs/zimage.jpg)](docs/real-runs/zimage.png)

OpenFal made this [768 × 768 image](docs/real-runs/zimage.png) in **71.08 seconds** on an M4 Pro with 24 GB of shared memory. Z-Image Turbo ran locally through ComfyUI. The time starts at Run and excludes the initial download. [See the prompt, measurements and phone view](docs/real-runs/README.md).

**[Try the edit](docs/real-runs/README.md#extending-the-teapot)**. [Image Extender](https://imagine-art.github.io/OpenFal/#tools/image-extender) painted new margins around the teapot in 51.75 seconds. The saved picture kept the center pixel for pixel. Check the background for soft edges or bent lines before using it.

## Quick start

The [desktop downloads](https://github.com/imagine-art/OpenFal/releases/tag/studio-2026.12.29.2) include the pixel art workflow and **Start with provider**. We downloaded the Apple Silicon ZIP, checked its SHA-256 and opened both shortcuts from a clean folder. Linux startup passed in CI. The Windows and Intel Mac archives still need testing on those computers.

On [GitHub Pages](https://imagine-art.github.io/OpenFal/), [edit a saved picture](docs/asset-editor/README.md) or [reopen a request](docs/request-history/README.md). These updates also work in the [source build](#build-from-source).

**[Use the best model for my computer](https://imagine-art.github.io/OpenFal/#setup)** checks your computer in the local app. **[Choose a model](https://imagine-art.github.io/OpenFal/#setup/manual)** opens the manual choices. Browser tools are available immediately.

1. [Download OpenFal](https://github.com/imagine-art/OpenFal/releases/latest) for your computer and extract the folder.
2. For AI images, open [ComfyUI](https://www.comfy.org/download). Open **Start OpenFal.command** on Mac, **Start OpenFal.cmd** on Windows or **Start OpenFal.sh** on Linux.
3. Choose **Use the best model for my computer**. If Z-Image Turbo fits, press **Download** once. When it is ready, choose **Create an image**. No terminal setup or pairing code is needed with the launcher.

| Model selection | In-browser speech |
|---|---|
| [![Choose automatically or browse models](docs/screens/local-setup/automatic-1440.jpg)](https://imagine-art.github.io/OpenFal/#setup) | [![Kokoro speech editor](docs/screens/preview/speech-1440.jpg)](https://imagine-art.github.io/OpenFal/#speech) |

**Try it in the browser.** [Draw pixel art](https://imagine-art.github.io/OpenFal/#playground/sprite) with Mini Pixel Art. A 35.6 MB first download lets you turn a short English prompt into a transparent 16 × 16 sprite. [See a real local run](docs/real-runs/README.md). [Read text aloud](https://imagine-art.github.io/OpenFal/#speech) with Kokoro ([listen to a real run](docs/real-runs/speech.wav)), [trim an audio clip](https://imagine-art.github.io/OpenFal/#audio) or [turn a photo into a depth relief](https://imagine-art.github.io/OpenFal/#mesh). The speech and depth tools fetch model files when you run them. [See browser limits and file formats](docs/creator-workflows.md#speech-audio-and-depth).

### Build from source

Use Node.js 22.23 or newer on the 22.x line. If you already have a checkout of `main`, start at `npm ci`.

```sh
git clone https://github.com/imagine-art/OpenFal.git
cd OpenFal
npm ci
npm start
```

Open the local URL printed by Vite and select **Playground**. In **Landscape Studio**, choose **Try an example**, adjust the seed and aspect ratio, then press **Run**. This procedural graphics demo runs entirely in the browser without AI, credentials or a GPU. Use **Request** to inspect parameters and **Download** to save an image. **[History](docs/history/README.md)** reopens Playground pictures saved in this browser after a reload. Search by prompt, filter by provider or date and download the original. The separate tab strip keeps the latest 12 results until reload.

For AI generation, use **Explore** or **Switch model** to choose ComfyUI, fal.ai, Replicate or ImagineArt. All four use the local runner.

## Image and video tools

The [16 tools](docs/creator-workflows.md#choose-a-generator) include photo editing, caption videos and nine model-specific image and video generators. Try a prompt and add a reference if the model supports one. For a named video model, open **Model options and cost estimate** and choose **Review in Playground** to see the exact input. [See all eight video editors on desktop and mobile](docs/tools-layout/video-generators.md). You can request a quote before you approve generation. Hosted models may cost money, including those with “free” in their page address.

### Browser tools

**[Run a pixel-art workflow](https://imagine-art.github.io/OpenFal/#workflows/sprite)** in your browser. Type a short description, choose **Run workflow** and download your badge. The original model creates 16 × 16 pixels. The remaining steps apply a color grade and enlarge the result with crisp edges. Save your own variation and reopen it from **Open workflow**.

[![A five-step workflow turns an English prompt into a golden crown](docs/real-runs/workflow.jpg)](docs/real-runs/README.md)

Open **Products → Free tools** to remove a portrait background, enlarge a picture, expand a canvas or crop to a precise size. **Image Upscaler → 3× · Browser AI** runs a neural model on your device with no account or API key. For **2× · Real-ESRGAN on local GPU**, follow the [ComfyUI upscaler setup](runtime/README.md#neural-upscaling). Pica remains available for conventional resizing. Drop a JPEG, PNG or WebP. Compare your edit with the original, download a PNG or save a copy in Assets. Background Remover uses the 4.6 MB U²-NetP model by default. Choose **Portrait** to use MediaPipe. The browser loads the selected model on first use.

**[Turn a workflow into a reusable form](docs/workflow-versions.md).** Open **Versions** and save a version in this browser. Each prompt gets its own field. Run it with new text, edit a copy or withdraw a version. The local app also supports private image workflow endpoints.

**[Find a picture and its original](docs/asset-library/README.md).** Follow an edit back to its source, reuse the prompt and settings, move a batch into a folder, or open a temporary image link in another browser on this computer.

**Take an edit to another computer.** In [Workflows](https://imagine-art.github.io/OpenFal/#workflows), choose **Photo treatment**, add a picture, and run the steps. Select **Save ZIP** to keep the references, settings and finished results together. Use **Import** on the other computer. You can also keep a picture in Assets and open it in the editor.

**[Local short film](https://imagine-art.github.io/OpenFal/#workflows/film)** has separate prompts for the scene, movement and narration. The template links a local image model, color grading, browser enlargement, Wan video and Kokoro speech. The image and speech models have run on a Mac. A full film with the video model still needs a live test. [What it needs and what was tested](docs/creator-workflows.md#local-short-film).

**Run a film workflow without a key.** Open [Caption film](https://imagine-art.github.io/OpenFal/#workflows/clip) and select **Run workflow**. The first prompt paints the backdrop in your browser. The second supplies a caption for each scene. Change the text, choose **Run changes** and download the result. On a phone, edit full-size steps and select each input without dragging tiny ports.

[![A landscape renderer and a script feed the caption video encoder and video output](docs/screens/preview/workflows-clip-1440.jpg)](docs/creator-workflows.md#build-a-video-workflow)

**Make a still and two video sizes with one GPU job.** [Alpine postcard](https://imagine-art.github.io/OpenFal/#workflows/postcard) draws a seeded landscape in the browser, sharpens it with the local [Real-ESRGAN model](runtime/README.md) and returns a downloadable photo and caption video. Change **Shape** to 9:16 and press **Run changes**. The upscaled image is reused. No GPU available? Change **Upscale** from **GPU 2×** to **2×** for browser resizing.

<p align="center">
  <a href="https://imagine-art.github.io/OpenFal/#workflows/postcard"><img src="docs/examples/postcard-wide.jpg" width="64%" alt="Landscape frame of the exported postcard"></a>
  <a href="https://imagine-art.github.io/OpenFal/#workflows/postcard"><img src="docs/examples/postcard-tall.jpg" width="20%" alt="Second caption in the portrait export"></a>
</p>

**Use your computer for a short AI video.** In [Text to Video](https://imagine-art.github.io/OpenFal/#tools/text-to-video), describe the scene and scroll to **Make a video on this computer**. Choose **Check this computer** to see whether the model fits. Add an optional picture, then choose **Make video**. The [Wan 2.1 VACE model](runtime/workflows/README.md) uses 4.5 GB with the compact loaders or 11.3 GB with a standard installation. You can also connect a picture and prompt in [Animate locally](https://imagine-art.github.io/OpenFal/#workflows/wan). Setup and cancellation have automated coverage. A complete render on the test Mac is still pending.

**Try the photo tools in a tab.** [Remove a background](https://imagine-art.github.io/OpenFal/#tools/background-remover) from an object or person, [resize](https://imagine-art.github.io/OpenFal/#tools/resize-image) by dragging the crop, or [extend a picture](https://imagine-art.github.io/OpenFal/#tools/image-extender). Pick **Use this photo** under a comparison to load the example. For resizing, choose PNG, JPEG or WebP and check the actual file size. [See all four tools on desktop and mobile](docs/review/photo-editors.md).

**Turn a script into a clip on your device.** Open **Free tools → Text to Video**, write one line per scene, then choose **Make a caption video in your browser**. Add photos or use a graphic backdrop. Export a silent MP4 or WebM, add a WAV recording, or replace an existing video’s soundtrack. Try [Narrated picture](https://imagine-art.github.io/OpenFal/#workflows/story) to create artwork and speech from a single line on your computer. [Watch the actual result](docs/real-runs/story.mp4) or [see the connected steps](docs/real-runs/story.jpg). For generated video, [choose local LTX, an interactive Google Colab notebook or a hosted model](docs/creator-workflows.md#make-a-video). The local path checks your ComfyUI installation before sending any frames.

**Explore a panorama.** Use **Products → Worlds** to upload a panorama, rotate the camera and save a view in Assets.

## Local console

Open **Products → Dashboard** or append `#dashboard` to your studio URL. In **Deployments**, create a CPU or ComfyUI endpoint. Try it in **Local queue → Live requests** and save the result to Assets. Use **Serverless** to check workers, **Usage & analytics** to export filtered requests and **Teams & access** to limit who can run local apps.

The [operator guide](docs/operator.md) covers the [local queue API](docs/operator.md#queue-http-interface), live updates, worker setup, webhooks and scoped access for JavaScript, Python, the command line and MCP. **Hosted API** uses the paired runner to search models and manage hosted resources. **Estimate a request** uses your fal key. Browser spending controls depend on local records and estimates. Check the provider account for billed amounts.

## Explore and run hosted models

**View all models** searches 1,502 active entries from the [public fal catalog](https://api.fal.ai/v1/models?limit=100) captured on 28 December 2026. Filter by capability, category, tag, license or type. Save favorites locally and compare up to four published schemas. The bundled index supports local search. Online search sends your query to fal. Both use [local illustrations](docs/studio-art.md). [Refresh or replace the index](docs/model-modules.md#search-and-collections).

- **Playground** requests the live OpenAPI schema for the selected endpoint. Three endpoints also have [saved field definitions](web/src/models/bundled-fields.json) for temporary outages. Focus the result, inspect inputs and outputs, transfer compatible fields to a related model or choose **Estimate cost** before submission. The first image is a labeled catalog preview. Enter required fields, attach files or use JSON for nested objects. Supported URL fields accept up to 10 MiB of files combined. Files are uploaded on confirmed submission. Start the runner with `FAL_KEY` to submit paid work. Review endpoint pricing and each request before submitting.
- **API** shows first requests, queue steps and nested schema types in JavaScript, Python and cURL. Download the input and output definitions as JSON or use **llms.txt** to share a public endpoint summary without your draft. **Examples** shows sample inputs where available. **MCP** links to hosted setup instructions.
- **Queue** polls submitted fal requests, retrieves results and requests cancellation. After reload, pair again and pick a recent request to recover it without another submission. You can also enter the endpoint and ID. Cancellation may arrive after processing starts and cannot guarantee a refund.
- **Sandbox** runs up to four compatible models on one prompt, with up to four repeats each. Compare image or video results, inspect metadata and reuse settings. Confirm a fal estimate separately from generation. The last twelve comparisons, including references, stay in this browser until removed or displaced.
- **[MCP](https://imagine-art.github.io/OpenFal/#connectors)** prepares a local client configuration. Search the bundled catalog from your agent without a provider key, then pair the runner to use local deployments. See the [connection guide](docs/creator-workflows.md#use-a-local-agent).

The hosted catalog covers multiple media types. Custom widgets, file arrays, special output formats and model-specific defaults vary. Validate the exact schema before running. No paid endpoint was called during browser verification.

## Local AI with ComfyUI

For automatic setup, follow [Quick start](#quick-start). [Launcher details and requirements](runtime/README.md) cover the included runtime, supported systems and troubleshooting.

### Manual pairing for developers

1. Install and start [ComfyUI](https://github.com/Comfy-Org/ComfyUI). The default address is `http://127.0.0.1:8188`.
2. In another terminal at the repository root, install the runner dependencies once and start it. Replace the sample path with the directory containing `models/checkpoints`.

   ```sh
   npm ci --prefix runtime --ignore-scripts
   COMFYUI_DIR="/path/to/ComfyUI" node runtime/server.mjs
   ```

3. Choose **Choose model → Advanced connection settings** and paste the temporary pairing token printed in that terminal. The token stays in memory. Stopping the runner revokes it.
4. Open **Compute → Test ComfyUI** to verify a round trip with no model download. Review the recommendation or choose an installed checkpoint. Select **Create an image**, enter a prompt and run. For image-to-image, attach a PNG, JPEG or WebP up to 8 MiB and adjust denoise strength.

### Automatic model selection

**Use the best model for my computer** checks the GPU, memory and free disk space. On our M4 Pro with 24 GB of shared memory, OpenFal found a running ComfyUI in a custom directory and offered **Z-Image Turbo**. The first download is about **12.2 GB**. The [automatic](docs/screens/local-setup/automatic-390.jpg) and [manual](docs/screens/local-setup/manual-390.jpg) views show what happens on a phone-sized screen.

The [installer](runtime/pack-install.mjs) checks the size and SHA-256 of each file against a [pinned revision](runtime/workflows/z-image.files.json). If a transfer stops, choose Download again to resume it. A second studio using the same ComfyUI can share the files. If any existing file differs, OpenFal leaves it untouched and reports the problem. Memory requirements depend on other apps and image size. These are the [picker's](runtime/models.mjs) minimums.

| Model | Dedicated GPU | Apple unified memory | Free disk for new install |
|---|---|---|---|
| [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo) · Apache-2.0 | 8 GiB VRAM and 16 GiB RAM | 24 GiB | 14 GB |
| [SDXL Base 1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) · manual | 8 GiB VRAM and 8 GiB RAM | 24 GiB | 8 GB |
| [Stable Diffusion 1.5](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) · manual | 4 GiB VRAM and 8 GiB RAM | 16 GiB | 6 GB |

**Choose a model** lists available downloads and installed checkpoints. The two Stable Diffusion options have use restrictions. To install either, read the linked license, tick the acceptance box if you agree and choose **Download model**.

Once ComfyUI reports the recommended file, the playground selects it. Restart ComfyUI and choose **Refresh** in the runner panel if needed. If no model fits, the panel explains why. If disk space is unknown, set `COMFYUI_DIR` and restart the runner.

### Start with a workflow

[Browse 15 editable templates](https://imagine-art.github.io/OpenFal/#templates) or [choose two pictures](https://imagine-art.github.io/OpenFal/#templates/pair). Save their combined frame on the page, or animate it on your computer with Wan. [See the gallery, API examples and phone screenshots](docs/templates/README.md).

### Google Colab

Open **Products → Google Colab** or follow the link from Sandbox. Keep **Z-Image Turbo** for a first picture or select another model. Review the size and memory estimate, then download the notebook with your prompt. Alternatively, use the [blank notebook](runtime/Studio-Colab.ipynb). Upload it to [Google Colab](https://colab.research.google.com/), review the terms, run the cells and download the result. Import pictures into Assets or [save a video in your browser](docs/colab/README.md). You can reopen clips, download the original MP4 or save a frame for editing. GPU availability varies. See the [notebook guide](runtime/README.md#google-gpu).

## Models and rates

ImagineArt makes OpenFal. [Compare models and calculate a batch](https://imagine-art.github.io/OpenFal/#rates) or [choose an ImagineArt model](https://imagine-art.github.io/OpenFal/#imagineart). The app reads the [model catalogue](https://api.imagine.art/v1/models), [credit formulas](https://api.imagine.art/v1/cost) and [dollar conversion](https://api.imagine.art/v1/cost/rate) without a key. Other providers’ quotes come from the linked [public tables](https://platform.imagine.art/pricing). A weekly update proposes changes for review.

<!-- openfal-rates -->
Ten lowest ImagineArt rates for one 1K image on 2026-12-29, in US dollars. A dash means no matching public quote was found.

| Model | ImagineArt · Official | Other providers at 1K |
| --- | ---: | --- |
| GPT Image 2.5 Flare | $0.012 | — |
| GPT Image 2.5 Sunburst | $0.012 | — |
| Seedream 5.0 Flash | $0.018 | — |
| Seedream 5.5 | $0.018 | fal $0.03 |
| Grok Imagine 2.0 | $0.021 | — |
| Nano Banana 2.1 | $0.024 | fal $0.0396 |
| GPT Image 2.6 Flare | $0.042 | — |
| GPT Image 2.6 Sunburst | $0.042 | — |
| Nano Banana 3 | $0.045 | — |
| GPT Image 2 | $0.048 | — |
<!-- /openfal-rates -->

## Provider keys

If your desktop download includes **Start with provider**, open it and choose ImagineArt, fal or Replicate with the arrow keys. Press Enter and paste your key into the masked prompt. OpenFal highlights that provider in **Choose a model**. Choose Run to review the rate and approve a paid request. Close the launcher to end the session. [See the setup screens](docs/start/README.md).

To open the same prompt from a source checkout, run these commands at the repository root.

```sh
npm ci
npm ci --prefix runtime --ignore-scripts
npm run build
node runtime/launch.mjs --with-provider
```

[Get your ImagineArt API key](https://platform.imagine.art/) and enter it only in the local launcher. In **Products → ImagineArt**, choose an image, edit, video, talking avatar, image enhancement or video upscale model. Review its inputs and USD total, then confirm. A failed ImagineArt generation is refunded. **Stop checks** stops local polling. The provider can finish an accepted job and charge for it. Use Requests to resume by ID.

Cloud text-to-image works without ComfyUI. For manual ImagineArt setup, set `IMAGINE_API_KEY` or `IMAGINEART_API_KEY` in the environment of `node runtime/launch.mjs`. For the other providers, set the relevant environment variable in your runner terminal before starting `node runtime/server.mjs`, then pair through **Choose model → Advanced connection settings**. Keep provider keys out of the browser, repository and Pages build.

| Provider | Runner environment variable | Text to image | Image edit |
|---|---|---|---|
| ImagineArt | `IMAGINE_API_KEY` | [Image models](https://imagine-art.github.io/OpenFal/#imagineart/image) | [Edit models](https://imagine-art.github.io/OpenFal/#imagineart/edit) |
| fal.ai | `FAL_KEY` | FLUX.1 Schnell | FLUX.1 Kontext Pro |
| Replicate | `REPLICATE_API_TOKEN` | FLUX.1 Schnell | FLUX.1 Kontext Pro |

In Playground, add an optional PNG, JPEG or WebP up to 8 MiB. Review the model, rate and files before approving a request. Replicate uses December 2026 published rates. The other two providers supply rates at request time. Provider fees and data policies apply. **Recover a provider request** checks an existing job by ID. **Stop checks** leaves the job running. Only fal and Replicate offer cancellation here. Check the provider history before retrying a timed-out job.

### Local API

The [runner guide](runtime/README.md) covers setup and troubleshooting. The local service exposes `GET /status`, `POST /upscale`, `POST /local-video`, `POST /check-comfy`, `POST /install` and `POST /generate`. With the temporary pairing token in a shell variable named `STUDIO_TOKEN`, check the hardware and available models without generating an image.

```sh
curl -H "Authorization: Bearer $STUDIO_TOKEN" http://127.0.0.1:8789/status
```

For generation, inspect **Request** and POST the JSON to `http://127.0.0.1:8789/generate` using the same authorization header and `Content-Type: application/json`. Replace any image placeholder with a data URL. Success returns an `image` data URL. The image runner processes one generation at a time. The Playground uses `POST /hosted-image` to review prices, submit images and check existing jobs. The catalog uses `POST /inference` for direct runs, queue submission, status, logs, results and cancellation with the [official fal JS client](https://github.com/fal-ai/fal-js). See [runner modules and credits](docs/runner-modules.md) for the separate provider connections.

## GitHub Pages and tests

`npm run build` creates the static site in `dist/`. Preview it with `npm run preview`. To publish your own copy, choose **GitHub Actions** under **Settings → Pages** and use the [Pages workflow](.github/workflows/pages.yml) on `main`. Pages serves the browser UI. The browser can fetch public schemas and on-device model files directly. Local GPU jobs, ComfyUI model installation and authenticated provider requests use the local runner. For a fork, set `STUDIO_ORIGIN` to your trusted Pages origin without its path. If the browser blocks local access, use `npm start` locally.

```sh
npm ci --prefix runtime
npx playwright install chromium
npm test
node --test tests/*.unit.mjs
npm test --prefix runtime
```

Browser tests cover local rendering and real runner pairing. They simulate checkpoint downloads, GPU results and paid provider calls.

For release checks, use Node 22.23 or later in the 22.x series, Python 3.11+ with venv, and Chrome or the Playwright Chromium installation. Run `node scripts/verify-deployment.mjs --local` from the commit to test. It creates a temporary checkout, installs locked dependencies, runs the unit, SDK and browser tests with one browser worker, and checks the screen guide. Live credentials stay out of the test environment.

After the same commit reaches `main` and Pages, run `node scripts/verify-deployment.mjs`. This also compares the built files with the published site and checks the revision before and after. Neither command publishes anything.

## Replacing modules and checking screens

[Desktop and mobile captures](docs/screen-guide.md) show revision `28fec9e` loaded under a project path. See the [console guide](docs/operator.md) for newer controls.

The [model catalog, schemas, request operations and API reference](docs/model-modules.md) use separate contracts. The [homepage](web/src/landing.js) accepts an injected carousel, model list and runner callback. [Embla](https://github.com/davidjerleke/embla-carousel) handles horizontal browsing.

Open **Products → Workflows** to connect [32 node types](web/src/workflows/graph.js). Try **Campaign sizes** to make two formats from one render. Change a crop or color grade and choose **Run changes** to reuse unchanged upstream results in this session. [See controls, costs, storage and module boundaries](docs/creator-workflows.md). [Drawflow](https://github.com/jerosoler/Drawflow) handles graph editing. The [workflow planner](web/src/workflows/graph.js) checks inputs and connections before running. Graphs use the local OpenFal format.


The [runner guide for developers](docs/runner-modules.md) covers adapter versions, tests and rollback.

## Scope and limits

The hosted queue relies on fal. The SQLite queue runs versioned CPU and ComfyUI configurations on this computer or configured workers. The [local protocol](docs/operator.md#queue-http-interface) covers queued jobs, live status and image transfer. Hosted endpoints can have different inputs, cancellation rules and billing. Real GPU jobs, paid provider runs and external cluster changes need separate checks with the appropriate accounts and hardware. Additional manual LTX workflows require separately licensed weights.

- [Runtime options](docs/runtime-options.md) compares hardware and future hosting options, including interactive Colab experiments.

OpenFal code is available under [Apache-2.0](LICENSE). [Bundled dependencies](web/public/third-party-notices.txt), ComfyUI and model weights retain their respective terms.

---

<p align="center">
  Part of the <strong><a href="https://oss.imagine.art">ImagineArt Open-Source Ecosystem</a></strong>:
  <a href="https://github.com/imagine-art/OpenHeyGen">OpenHeyGen</a> ·
  <a href="https://github.com/imagine-art/OpenHiggsfield">OpenHiggsfield</a> ·
  <a href="https://github.com/imagine-art/OpenKrea">OpenKrea</a> ·
  <a href="https://github.com/imagine-art/OpenFal"><strong>OpenFal</strong></a> ·
  <a href="https://github.com/imagine-art/CreativeWorkshop-for-Agents">CreativeWorkshop</a>
</p>

<p align="center">
  <sub>Licensed under <a href="LICENSE">Apache-2.0</a>. Independent open-source project by ImagineArt, not affiliated with fal.ai. Brand kit in <a href="docs/brand/README.md">docs/brand/</a>.</sub>
</p>
