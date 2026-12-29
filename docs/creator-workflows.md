# From a model to finished media

[Screen guide](screen-guide.md) · [Where to run a job](runtime-options.md) · [Third-party notices](../THIRD_PARTY_NOTICES.md)

## Pick an execution path

| Destination | How to start | Where the work runs |
|---|---|---|
| Static site | Open `#workflows`, select **Campaign sizes** and run. Or use **Landscape Studio** in `#sandbox`. | The browser renders procedural graphics, resizes, filters, compares and saves media. Portrait masks download a MediaPipe model on first use. |
| Local model | Open the [local app](https://github.com/imagine-art/OpenFal/releases/latest) with ComfyUI, then choose **Use the best model for my computer**. | ComfyUI on this computer handles image inference. |
| Google GPU | Choose **Google Colab** from Sandbox or Products. Review the model, file size, memory estimate and license. Download and open the notebook in Colab. | Run cells interactively with an assigned GPU. Bring the output back through `#colab`. A notebook contains the prompt. The user supplies any required starting image in Colab. |
| Provider | Start the runner with the selected [provider variable](provider-keys.md). Review the destination and confirm generation. | fal, Replicate or ImagineArt processes the request. Credentials remain in the local process. Charges and retention depend on the provider. |

The static site can load remote media, schemas and the optional portrait mask. Opening a screen never starts a paid render. Use a local preview if your browser prevents a hosted page from reaching the paired runner. A GitHub Pages project path shares its origin with sibling projects. Use a trusted origin and browser profile.

## Speech, audio and depth

- **Speech** at `#speech` and `#speech/british` uses [Kokoro](https://github.com/hexgrad/kokoro) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) inside a browser worker with [CMUdict](https://github.com/cmusphinx/cmudict) pronunciations. All 28 English voice styles are available. Proper names and unfamiliar words can sound different from a native speaker. Select a voice and speed and enter up to 350 characters. The first synthesis loads about 97 MB plus a voice file. Text is processed on the device. Use the result to preview or save a WAV.
- **Audio** at `#audio` uses [WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) and Web Audio. Import a supported audio file, adjust the region, preview the selection and export it. Reloading clears unsaved changes.
- **3D** at `#mesh` uses [Three.js](https://github.com/mrdoob/three.js) for GLB inspection, camera controls and export. For photos, [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2) estimates relative distance. Its [quantized ONNX file](https://huggingface.co/onnx-community/depth-anything-v2-small) is about 27 MB and verified before inference. Export a PNG depth map or a textured surface. The back of the object is unknown. A GPU with WebGL support is needed for the viewer.

## Choose a generator

Go to **Products → Free tools**. The four editors handle background removal, upscaling, canvas extension and cropping. The three general video pages start from a product brief, a scene or a script. The remaining nine shortcuts open a specific model.

| Image | Video |
|---|---|
| AI Image Generator with FLUX 3 Klein | FLUX 3 Max |
| MiniMax H3 Image | MiniMax H3 Max |
| Kling Image 4.0 | Grok Imagine Video 1.5 Lite |
| MAI Image 2.7 | Seedance 2.0 and 2.5 |

1. Choose an example or describe a shot. Add one PNG, JPEG or WebP up to 8 MiB and 24 megapixels for a reference operation. The Grok shortcut requires an image. Other video shortcuts offer a first frame in **Model options and cost estimate**.
2. Pick an aspect ratio. Some models take it from the image. **Review in Playground** transfers the prompt, compatible fields and reference to the detailed form. The [catalog](../web/src/tools/generator-catalog.js) lists each text and reference endpoint.
3. For fal, connect the runner, request a quote if needed, then approve the generation separately. Quotes can include the photo. **Stop tracking** ends polling. Open **Queue** to check or cancel the existing request.
4. For photos, a ComfyUI checkpoint can also accept a reference. Replicate, ImagineArt and the procedural browser landscape take text. For video, browser caption export and local LTX use their own controls. **Prepare Colab notebook** transfers the prompt and a first-frame flag. Supply the image again in the notebook.

The local and browser options use different models and can produce different results from the named service. The upscaler shows a comparison of a 160 × 200 sample against its 480 × 600 ONNX output. Press **Apply** to process the full photo using your chosen engine.

## Compare models

1. In `#models`, use **+ Compare** on two to four entries of the same supported task. Review the schemas, then **Compare in Sandbox**. A model’s Playground also provides **Open in Sandbox**.
2. The task menu covers text-to-image, image editing, text-to-video and image-to-video. Choose up to four engines, one shared prompt, a ratio and one to four runs per engine. Each repeat advances the starting seed by one when the model accepts a seed. Select **Show Metadata** to inspect request information.
3. Editing and image-to-video accept up to four PNG, JPEG or WebP inputs within 10 MiB combined. Each schema can impose tighter limits. ComfyUI uses a single image and its runner enforces an 8 MiB limit. Replicate and ImagineArt accept the prompt for a fixed image model. When an endpoint requires a custom field, use its full Playground.
4. **Estimate cost** asks before sending the relevant inputs to fal. The app multiplies one complete USD estimate per endpoint by the repeat count. Unavailable prices keep the total unknown. Review [provider billing](https://fal.ai/docs/documentation/model-apis/pricing) before paying. A quote and a generation use separate confirmations.
5. Results populate in sequence. Inspect an error on its own tile or reuse the configuration. **Stop remaining runs** prevents further submissions. Already submitted jobs may still run and incur charges. Check `#jobs` before retrying. Remote links can expire or block browser downloads.
6. The latest twelve comparisons persist in IndexedDB, including prompts, references and result data or URLs. Remove private comparisons after use. Removing one does not erase a saved Asset or provider-side copy. Save an image to the editor or download media while available. Exported metadata can contain sensitive input text.

See [Compare and keep results](sandbox/README.md) to save a gallery for later.

## Make a badge or a spoken message

[Pixel badge](https://imagine-art.github.io/OpenFal/#workflows/sprite) connects a prompt to the Mini Pixel Art model, a color adjustment, a pixel-preserving enlargement and PNG export. The browser downloads about 35.6 MB on first use. [Spoken message](https://imagine-art.github.io/OpenFal/#workflows/talk) joins two pieces of text, makes speech with Kokoro, adjusts the peak level and exports a WAV. This uses about 97 MB on first use. Both run locally. Select Save, then use Open workflow to reopen a project. On phones, each step has a source menu.

Choose **Stop** to cancel work. **Resume** or **Retry failed steps** keeps completed steps in the current tab when their inputs are unchanged. Reloading or opening a different project clears that cache. A provider may continue a submitted job after you stop tracking it.

## Build an image workflow

See [the workflow screen guide](workflow-board/README.md) for template screenshots, layout and run progress. Open `#workflows`. Start with **Campaign sizes** for a two-output browser example or **Photo treatment** to crop a saved image. Drag between compatible ports. Select a connection and press Delete to remove it. The board supports pan, fit, zoom, local save and typed JSON import and export.

| Module group | Available nodes |
|---|---|
| Text | Prompt, Prompt suffix |
| Sources and execution | Saved image, Landscape Studio, ComfyUI, fal model, Replicate, ImagineArt, Local endpoint |
| Image changes | Crop, Extend, Upscale, Portrait cutout, Color grade |
| Two-input edits | ComfyUI edit, fal image edit |
| Video | Caption clip, LTX 2.5, fal text to video, fal image to video |
| Destinations | Output with download and editor handoff, Video output with inline playback and download |

**Run workflow** executes the graph. **Run changes** uses cached outputs from the current session where inputs and upstream nodes have stayed the same. Changing a downstream color grade can reuse a paid image. Saved images and local endpoints refresh on each run because their underlying data can change. Review the pending paid steps before confirming. A failed step blocks dependent nodes. Independent branches can still finish. Stop does not revoke a job already sent.

**Save** keeps settings in this browser and updates the workflow you have open. If another saved workflow has the same name, the new one is saved as a numbered copy. **Keep in Assets** saves a result without leaving the board. **Edit result** opens it in Image tools. **Export** downloads a JSON preset with the graph and settings. Reconnect local assets, endpoint names and checkpoints on a different computer. Imported data cannot supply executable node markup. This editor has its own v1 graph format. The [hosted editor](https://fal.ai/workflows) requires account access for comparison.

### Move a project to another computer

1. Select **Photo treatment**. Choose a picture or select an image from Assets. Select **Run workflow**.
2. Select **Save ZIP**. Check the prompt before including references. Anyone with the ZIP can read your prompts and see those images. Each reference can be up to 8 MiB. The project limit is 64 MiB.
3. On the other device, select **Import**, choose the ZIP, and confirm the new copies in Assets. The app verifies the image hashes and checks the graph before saving the copies. Select **Save** to keep the settings.
4. Open the ZIP in a file manager to see exported results. Only the outputs from matching settings are included. If you change a prompt, run the changes before exporting. Opening a ZIP never starts a model or submits a paid job.

The [archive module](../web/src/workflows/archive.js) uses [fflate](https://github.com/101arrowz/fflate) for storage and [Dexie](https://github.com/dexie/Dexie.js) for the local transaction. It accepts the uncompressed ZIP layout produced by the app. Keep the original ZIP intact. Checkpoints, weights and service credentials stay on their respective computers.

### Local short film

The [thirteen-step project](../web/src/workflows/local-film.json) uses a paired local app for pictures and video. Choose the recommended model during setup. Open **Local short film** and change the three text steps to describe your picture, the movement and the spoken line. The square image setting asks Z-Image Turbo to generate 768 × 768 pixels. The browser warms and enlarges the still, then crops a separate 16:9 reference for Wan. Kokoro generates speech. The final step replaces the soundtrack with that speech. The three downloads are the enlarged still, a WAV recording and the narrated movie.

Use **Retry failed steps** if video generation fails. The image and speech can still finish. Changing the voice reuses finished motion while the project is open. The complete workflow requires both image and video models. See [Wan setup](../runtime/workflows/VIDEO.md) for the video requirements.

## Build a video workflow

**[Narrated picture](https://imagine-art.github.io/OpenFal/#workflows/story)** turns one sentence into pixel art and recorded speech. The Spoken captions step combines those outputs and your text into a short movie. Change the voice and run just the changed steps to keep the picture. The [Mac recording](real-runs/story.mp4) and its [measured playback](real-runs/story.json) came from a saved and reopened project using local weights. This is a caption animation made from a generated still. For generated motion use Wan.

**Replace soundtrack** accepts a video plus WAV. Wire a video step and Speech to this step, then connect Video output. Alternatively open Text to Video, expand the caption editor and select **Replace a video's soundtrack** to work directly from files. Video is limited to one minute, 4K and 256 MiB. Audio is limited to one minute, two channels and 24 MiB. The original sound is removed. A shorter soundtrack ends in silence. A longer one holds the last frame. Use WebM if the browser cannot encode AAC.

Open [Caption film](https://imagine-art.github.io/OpenFal/#workflows/clip) and run it in a browser with WebCodecs support. This example creates a silent, two-scene film from two prompts and a procedural still. Each nonempty line in the second prompt becomes a caption. Set shape, seconds per scene and MP4 or WebM on **Caption clip**. To animate a personal photo, replace Landscape Studio and its prompt with a **Saved image** from Assets. **Video output** plays the result. Download the file before switching graphs or closing the page.

On narrow screens, steps open at full size. Select a source under **Text from**, **Image from** or a frame selector. **Show graph** switches to the canvas. **Edit steps** switches back without losing settings. Step numbers describe their position in this view. The connections determine execution order.

| Starting point | Inputs and execution |
|---|---|
| [Alpine postcard](https://imagine-art.github.io/OpenFal/#workflows/postcard) | Pair ComfyUI with Real-ESRGAN installed, or select the browser **2×** preset. This [seven-node example](../web/src/workflows/alpine-postcard.json) uses one enhanced landscape in both a still image and a caption video. Change the shape on **Caption clip** and run changes to reuse the image. |
| [Local edit](https://imagine-art.github.io/OpenFal/#workflows/localEdit) | Choose an installed ComfyUI checkpoint and pair the runner. Supply a prompt and one image up to 8 MiB. |
| [Local video](https://imagine-art.github.io/OpenFal/#workflows/ltx) | Pair a ComfyUI installation with the [LTX files](#make-a-video). Supply text alone or one or two frames up to 4 MiB each. Connect the first frame before the last one. The runner checks the model inventory before any frame upload. |
| [Hosted image edit](https://imagine-art.github.io/OpenFal/#workflows/remix) and [image to video](https://imagine-art.github.io/OpenFal/#workflows/movie) | Set the fal key on the runner. Review the selected model, prompt and connected image. The confirmation covers the listed requests. Each reference has a 10 MiB limit. Endpoint schemas vary. Use Playground for additional required parameters. |
| Text to video | Add **fal text to video**, connect a Prompt, then connect **Video output**. Hosted clips must be accessible to the browser. Open the original in Queue if it exceeds the 48 MiB download limit. |

**Stop** or leaving the editor stops subsequent steps. Review already submitted jobs in Queue or ComfyUI before retrying. The [media modules](../web/src/workflows/media-nodes.js) use the existing runner, schema adapter and browser encoder. A connection stores the source and destination IDs, plus a port number for additional inputs. The graph contains settings and references. Rendered media and cached results stay out of the JSON.

## Use a local agent

Open **Resources → MCP** at `#connectors`. Choose **OpenFal** and enter the absolute path to `runtime/mcp.mjs`. Copy or download the JSON for a trusted stdio client. The file contains the Node command and script path. You can inspect example tool arguments without running them. Hosted setup links in the other tabs lead to external accounts. The [public MCP guide](https://fal.ai/mcp) is the reference for those links.

- Run `npm ci --prefix runtime` from the repository root. Keep the web catalog in place. The local server’s `search_models` tool reads the bundled index without a key, a paid request or a running worker.
- For generation, start the runner and provide its temporary token through the client's private `STUDIO_TOKEN` environment. See `#mcp` and [operator instructions](operator.md). Use `endpoints` to find local deployments, `submit` to enqueue a prompt and `result` to retrieve the job by ID.
- A local client can access data exposed through its tools. Use a client you trust. Restart the runner to revoke a token. Do not send it to a hosted connector.

## Replace an implementation

| Boundary | Contract and tests |
|---|---|
| [Sandbox](../web/src/sandbox/index.js) | Inject an [engine](../web/src/sandbox/engine.js) with prepare, estimate and execute methods, or a [history store](../web/src/sandbox/history.js) with load, save and remove. [Browser checks](../tests/sandbox.spec.js) cover repeat, restore, consent, quotes and notebook handoff. |
| [Workflow](../web/src/workflows/index.js) | [Drawflow](https://github.com/jerosoler/Drawflow) manages wires and placement. [Graph validation](../web/src/workflows/graph.js) defines types. Override a known [node](../web/src/workflows/nodes.js) with contract 1, a semantic version and a run function. The [scheduler](../web/src/workflows/execute.js) handles dependency order and caching. Run [branch and payment tests](../tests/workflows.spec.js) after changing modules. |
| [Colab](../web/src/colab.js) | The bundled notebook defines model choices, files, terms and GPU estimates. Keep form parameters aligned with [the original notebook](../runtime/Studio-Colab.ipynb). PNG, JPEG and WebP results can be saved in Assets. A [Dexie library](../web/src/colab-library.js) stores MP4 originals up to 64 MiB in this browser. Reopen or remove them in Colab, or save a frame for editing in Assets. Follow [Google's managed runtime rules](https://research.google.com/colaboratory/faq.html#disallowed-activities) and shut down the runtime after export. |
| [MCP guide](../web/src/connectors/index.js) | Swap the public screen through [the router](../web/src/public-router.js). The [discovery tool](../runtime/control/discovery.mjs) registers independently of the local queue. A [stdio integration test](../runtime/tests/mcp.test.mjs) launches the server with the [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk). |

## Enlarge an image

Use `#tools/image-upscaler` or an Upscale node in a workflow.

| Selection | Execution | Restrictions |
|---|---|---|
| Browser resize, 2× through 4× | [Pica](https://github.com/nodeca/pica) | Conventional resampling. Up to 20 million output pixels. |
| AI 3× | [ONNX Model Zoo Super Resolution](https://github.com/onnx/models/tree/main/validated/vision/super_resolution/sub_pixel_cnn_2016) with [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | The first use loads a WebAssembly runtime and a 240 KB model from this site. The browser processes overlapping tiles and preserves the interpolated color and transparency. Use images under 2.2 MP and 2730 pixels on the longest edge. |
| GPU 2× | [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) with local ComfyUI | [Install the optional 67 MB weights](../runtime/README.md#neural-upscaling). The runner checks the file digest before uploading the image to ComfyUI. Up to 8 MiB and 2.5 MP. |

[Browser inference](../web/src/tools/super-resolution.js) and [local inference](../runtime/control/upscale.mjs) have separate implementations. A failure leaves the error visible, and never sends the image to a paid fallback. If changes to the browser model alter the scale or input dimensions, update the tile padding and tests in [tools.spec.js](../tests/tools.spec.js).

## Make a video

Start in `#tools/ai-video-generator`, `#tools/ugc` or `#tools/text-to-video`. All three share the Video prompt field. Choose one of the following actions.

| Action | Inputs and result |
|---|---|
| Make a caption video in your browser | Use up to 12 lines of 160 characters each. Each line gets 2–5 seconds. Supply up to one photo per line, in order. Smaller sets repeat. Use JPEG, PNG or WebP up to 8 MiB and 24 megapixels per file. Choose a background, aspect and format. The [browser editor](../web/src/tools/clip.js) uses WebCodecs with [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) and [webm-muxer](https://github.com/Vanilagy/webm-muxer) to export 24 fps MP4 or WebM here. Include an optional mono or stereo WAV up to 60 seconds. The editor stretches the scenes to fit longer narration. Availability depends on the browser codec. Save before navigating away. |
| Run on my GPU | Use [the local setup guide](../runtime/README.md#local-video). Choose a prompt alone, a start frame or both endpoints. Confirm sending the prompt and frames only after checking the listed files. A ready inventory means that filenames and node types were found. Rendering may still require more memory or another model format. |
| Prepare Google Colab notebook | The notebook builder receives the prompt and starting-image flag. Select your starting file in the notebook. No local file or second frame goes into the download. Run the notebook interactively and import the output. |
| Review in Playground | Select a hosted endpoint, check its current schema, provide any required files and confirm the paid submission with your paired provider. The endpoint controls supported options. |

The [tool screen](../web/src/tools/index.js) composes independent [browser](../web/src/tools/clip.js) and [local GPU](../web/src/tools/video.js) modules. The runner registers the [LTX adapter](../runtime/control/ltx/index.mjs) independently of the provider adapters. [Graph attribution and licenses](../runtime/control/ltx/NOTICE.md) accompany all three graphs. Tests cover [client actions](../tests/tools.spec.js) and [graph binding](../runtime/tests/local-video.test.mjs).

### Separate an object or person

[Background remover](https://imagine-art.github.io/OpenFal/#tools/background-remover) runs [U²-Net small](https://github.com/xuebinqin/U-2-Net) in a browser worker with [ONNX Runtime Web](https://github.com/microsoft/onnxruntime). The first run fetches and verifies a 4.6 MB [Apache-2.0 model](https://huggingface.co/nfa04/u2netp-onnx). Uploaded pixels stay on this device. Move Edge trim toward the right to shrink the transition. Try the portrait engine for human subjects. Inspect hair and thin objects against the checkerboard before using an exported PNG.

Use **Subject cutout** after any picture in Workflows. **Portrait cutout** keeps the existing MediaPipe engine. See the [original product](../web/public/studio-art/product-shot.jpg), [transparent result](../web/public/example-cuts/product-shot.png) and [four offline browser runs](real-runs/subjects/verified.json). With a verified file at ComfyUI's `models/u2net/u2netp.onnx`, run `npm run build`, then `node scripts/prove-cutout.mjs` to export fresh examples.

### Generate missing edges on this computer

Open [Image Extender](https://imagine-art.github.io/OpenFal/#tools/image-extender), select a photo, change the frame shape and choose **Generate on my computer**. Describe the surroundings, then press **Apply**. Choose the automatic picture model during local setup. It uses a 512-pixel Z-Image Turbo reference and a mask, then restores the original photo at the requested resolution. This mode handles frames between 1:2 and 2:1. Local ComfyUI may retain its inputs and the result. Choose blur, color or transparent fill for an instant browser-only expansion.

The selection and compositing path adapts the [OpenKrea region editor](https://github.com/imagine-art/OpenKrea/blob/main/src/tools/region.js) (Apache-2.0). [See an extended image](real-runs/README.md#extending-the-teapot) with the original center preserved. Output quality depends on the installed model and prompt.
