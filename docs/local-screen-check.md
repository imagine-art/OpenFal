# Static build screen check

29 December 2026 · 67 recorded routes and screen states · [Public comparison inventory](public-screen-inventory.md) · [Screen map](screen-map.md)

These captures show OpenFal at [revision 28fec9e](https://github.com/imagine-art/OpenFal/commit/28fec9e). For newer controls, see the [console guide](operator.md).

Chrome loaded the production build from a temporary local server. The 134 images show the first viewport at 1440 × 900 or 390 × 844. The capture browser allowed only local reads from that build. It used a fresh profile without pairing, provider accounts or external media. Catalog illustrations come from the [studio artwork](studio-art.md). Model detail pages use [bundled fields](../web/src/models/bundled-fields.json) and [OpenFal example prompts](../web/src/models/starter-scenes.js). Four historical photo editor captures contain the [archived portrait](real-runs/subjects/portrait.jpg), credited in the [third-party notices](../web/public/third-party-notices.txt). The release guide omits those four pairs of screenshots. The photo editors use the studio illustrations.

The [checker](check-screens.mjs) verifies route and control readiness, visible images, page errors and horizontal overflow. Separate interactive tests cover the [directory](review/tools.md), [four photo editors](review/photo-editors.md), [main image generator](tools-layout/ai-image-generator.md), [three model-specific image generators](tools-layout/image-models.md) and [eight video pages](tools-layout/video-generators.md). The [screen map](screen-map.md) lists additional workflow templates. Setup and empty states are expected. Captures alone cannot verify all interactions, account-only screens, paid services or visual equivalence.

## Search the screenshots

Open [guide.html](screens/guide.html) from a local checkout. Search by route and use the arrow keys to switch screens. **Copy route** gives you the fragment to append to a studio URL. The guide reads its images from this folder and works offline.

The Pages workflow also includes the guide under `screen-guide/`, with a button to open each route. To prepare a site manually, build the production app first and then run `node docs/build-screen-guide.mjs --site` from the repository root. After changing the screenshot table, run `node docs/build-screen-guide.mjs` to refresh the route list.

## Workflow checks and limits

See [verification](verification.md) for browser, model and service checks, including earlier failures and repairs.

On a Mac, Chrome ran the ONNX upscaler in the browser and Real-ESRGAN through local ComfyUI. The [diffusion run](real-runs/zimage.json) produced a 768 × 768 image. The [local extension](real-runs/extended.json) added 192 pixels on each side and preserved the original center. See [saved media and verification steps](real-runs/README.md).

Browser exports include playable MP4 and WebM clips and a [narrated still image](real-runs/story.mp4). At the last checks, LTX lacked four model files and the launcher offered the compact Wan model for download. Setup and job tests used simulated video responses. A native Wan render, a native LTX render and paid provider runs remain unverified.

### Hardware recommendation

The earlier manual pairing test connected to `127.0.0.1:8789` and kept the token out of local and session storage. The [phone example](screens/model-picker.png) shows a simulated status response from that earlier chooser.

The desktop launcher now pairs automatically. The [automatic chooser](../web/src/model-choice.js) recommends Z-Image Turbo on compatible hardware. Users choose whether to download it. SDXL and Stable Diffusion 1.5 require manual selection and license review. The [source launcher](../README.md#provider-keys) also offers a separate prompt for a session key. The `studio-2026.12.29` ZIPs predate the **Start with provider** shortcut.

## Repeat the screen check

Build the production files in `dist` as described in the [README](../README.md). The [screen checker](check-screens.mjs) reads the table below, serves the build beneath a local project path and saves new captures in a temporary directory. It leaves the reviewed images unchanged. The full check uses the bundled browser upscaler once for its sample. The checker blocks other origins and service workers. Use Node.js 22 and Chrome. The locked development dependencies include Playwright. Run either command from the repository root.

```sh
node docs/check-screens.mjs
node docs/check-screens.mjs '#sandbox'
```

## Desktop and phone captures

| Route | Desktop | Mobile | Check |
|---|---|---|---|
| `#home` | [1440](screens/preview/home-1440.jpg) | [390](screens/preview/home-390.jpg) | Rendered |
| `#setup` | [1440](screens/preview/setup-1440.jpg) | [390](screens/preview/setup-390.jpg) | Rendered |
| `#setup/manual` | [1440](screens/preview/setup-manual-1440.jpg) | [390](screens/preview/setup-manual-390.jpg) | Rendered |
| `#speech` | [1440](screens/preview/speech-1440.jpg) | [390](screens/preview/speech-390.jpg) | Rendered |
| `#speech/british` | [1440](screens/preview/speech-british-1440.jpg) | [390](screens/preview/speech-british-390.jpg) | Rendered |
| `#audio` | [1440](screens/preview/audio-1440.jpg) | [390](screens/preview/audio-390.jpg) | Rendered |
| `#mesh` | [1440](screens/preview/mesh-1440.jpg) | [390](screens/preview/mesh-390.jpg) | Rendered |
| `#explore` | [1440](screens/preview/explore-1440.jpg) | [390](screens/preview/explore-390.jpg) | Rendered |
| `#tools` | [1440](screens/preview/tools-1440.jpg) | [390](screens/preview/tools-390.jpg) | Rendered |
| `#tools/background-remover` | [1440](screens/preview/tools-background-remover-1440.jpg) | [390](screens/preview/tools-background-remover-390.jpg) | Rendered |
| `#tools/image-upscaler` | [1440](screens/preview/tools-image-upscaler-1440.jpg) | [390](screens/preview/tools-image-upscaler-390.jpg) | Rendered |
| `#tools/image-extender` | [1440](screens/preview/tools-image-extender-1440.jpg) | [390](screens/preview/tools-image-extender-390.jpg) | Rendered |
| `#tools/resize-image` | [1440](screens/preview/tools-resize-image-1440.jpg) | [390](screens/preview/tools-resize-image-390.jpg) | Rendered |
| `#tools/ai-image-generator` | [1440](screens/preview/tools-ai-image-generator-1440.jpg) | [390](screens/preview/tools-ai-image-generator-390.jpg) | Rendered |
| `#tools/flux-video` | [1440](screens/preview/tools-flux-video-1440.jpg) | [390](screens/preview/tools-flux-video-390.jpg) | Rendered |
| `#tools/grok-imagine-free` | [1440](screens/preview/tools-grok-imagine-free-1440.jpg) | [390](screens/preview/tools-grok-imagine-free-390.jpg) | Rendered |
| `#tools/minimax-h3-max` | [1440](screens/preview/tools-minimax-h3-max-1440.jpg) | [390](screens/preview/tools-minimax-h3-max-390.jpg) | Rendered |
| `#tools/minimax-h3-image` | [1440](screens/preview/tools-minimax-h3-image-1440.jpg) | [390](screens/preview/tools-minimax-h3-image-390.jpg) | Rendered |
| `#tools/kling-image-4` | [1440](screens/preview/tools-kling-image-4-1440.jpg) | [390](screens/preview/tools-kling-image-4-390.jpg) | Rendered |
| `#tools/mai-image-2.7` | [1440](screens/preview/tools-mai-image-2-7-1440.jpg) | [390](screens/preview/tools-mai-image-2-7-390.jpg) | Rendered |
| `#tools/seedance-2.0-free` | [1440](screens/preview/tools-seedance-2-0-free-1440.jpg) | [390](screens/preview/tools-seedance-2-0-free-390.jpg) | Rendered |
| `#tools/seedance-2.5-free` | [1440](screens/preview/tools-seedance-2-5-free-1440.jpg) | [390](screens/preview/tools-seedance-2-5-free-390.jpg) | Rendered |
| `#tools/ugc` | [1440](screens/preview/tools-ugc-1440.jpg) | [390](screens/preview/tools-ugc-390.jpg) | Rendered |
| `#tools/ai-video-generator` | [1440](screens/preview/tools-ai-video-generator-1440.jpg) | [390](screens/preview/tools-ai-video-generator-390.jpg) | Rendered |
| `#tools/text-to-video` | [1440](screens/preview/tools-text-to-video-1440.jpg) | [390](screens/preview/tools-text-to-video-390.jpg) | Rendered |
| `#models` | [1440](screens/preview/models-1440.jpg) | [390](screens/preview/models-390.jpg) | Rendered |
| `#models/view=list` | [1440](screens/preview/models-view-list-1440.jpg) | [390](screens/preview/models-view-list-390.jpg) | Rendered |
| `#workflows` | [1440](screens/preview/workflows-1440.jpg) | [390](screens/preview/workflows-390.jpg) | Rendered |
| `#workflows/clip` | [1440](screens/preview/workflows-clip-1440.jpg) | [390](screens/preview/workflows-clip-390.jpg) | Rendered |
| `#workflows/postcard` | [1440](screens/preview/workflows-postcard-1440.jpg) | [390](screens/preview/workflows-postcard-390.jpg) | Rendered |
| `#workflows/remix` | [1440](screens/preview/workflows-remix-1440.jpg) | [390](screens/preview/workflows-remix-390.jpg) | Rendered |
| `#workflows/localEdit` | [1440](screens/preview/workflows-localEdit-1440.jpg) | [390](screens/preview/workflows-localEdit-390.jpg) | Rendered |
| `#workflows/movie` | [1440](screens/preview/workflows-movie-1440.jpg) | [390](screens/preview/workflows-movie-390.jpg) | Rendered |
| `#workflows/ltx` | [1440](screens/preview/workflows-ltx-1440.jpg) | [390](screens/preview/workflows-ltx-390.jpg) | Rendered |
| `#sandbox` | [1440](screens/preview/sandbox-1440.jpg) | [390](screens/preview/sandbox-390.jpg) | Rendered |
| `#colab` | [1440](screens/preview/colab-1440.jpg) | [390](screens/preview/colab-390.jpg) | Rendered |
| `#history` | [1440](screens/preview/history-1440.jpg) | [390](screens/preview/history-390.jpg) | Rendered |
| `#jobs` | [1440](screens/preview/jobs-1440.jpg) | [390](screens/preview/jobs-390.jpg) | Rendered |
| `#playground/browser` | [1440](screens/preview/playground-browser-1440.jpg) | [390](screens/preview/playground-browser-390.jpg) | Rendered |
| `#playground/comfyui` | [1440](screens/preview/playground-comfyui-1440.jpg) | [390](screens/preview/playground-comfyui-390.jpg) | Rendered |
| `#playground/fal` | [1440](screens/preview/playground-fal-1440.jpg) | [390](screens/preview/playground-fal-390.jpg) | Rendered |
| `#playground/replicate` | [1440](screens/preview/playground-replicate-1440.jpg) | [390](screens/preview/playground-replicate-390.jpg) | Rendered |
| `#playground/imagineart` | [1440](screens/preview/playground-imagineart-1440.jpg) | [390](screens/preview/playground-imagineart-390.jpg) | Rendered |
| `#detail/fal-ai%2Fflux%2Fschnell` | [1440](screens/preview/detail-fal-ai-2Fflux-2Fschnell-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fflux-2Fschnell-390.jpg) | Rendered |
| `#detail/fal-ai%2Fflux%2Fschnell/api` | [1440](screens/preview/detail-fal-ai-2Fflux-2Fschnell-api-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fflux-2Fschnell-api-390.jpg) | Rendered |
| `#detail/fal-ai%2Fflux%2Fschnell/examples` | [1440](screens/preview/detail-fal-ai-2Fflux-2Fschnell-examples-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fflux-2Fschnell-examples-390.jpg) | Rendered |
| `#detail/fal-ai%2Fflux%2Fschnell/mcp` | [1440](screens/preview/detail-fal-ai-2Fflux-2Fschnell-mcp-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fflux-2Fschnell-mcp-390.jpg) | Rendered |
| `#detail/fal-ai%2Fflux-pro%2Fkontext` | [1440](screens/preview/detail-fal-ai-2Fflux-pro-2Fkontext-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fflux-pro-2Fkontext-390.jpg) | Rendered |
| `#detail/fal-ai%2Fwan%2Fv2.2-5b%2Fimage-to-video` | [1440](screens/preview/detail-fal-ai-2Fwan-2Fv2-2-5b-2Fimage-to-video-1440.jpg) | [390](screens/preview/detail-fal-ai-2Fwan-2Fv2-2-5b-2Fimage-to-video-390.jpg) | Rendered |
| `#connectors` | [1440](screens/preview/connectors-1440.jpg) | [390](screens/preview/connectors-390.jpg) | Rendered |
| `#worlds` | [1440](screens/preview/worlds-1440.jpg) | [390](screens/preview/worlds-390.jpg) | Rendered |
| `#dashboard` | [1440](screens/preview/dashboard-1440.jpg) | [390](screens/preview/dashboard-390.jpg) | Rendered |
| `#requests` | [1440](screens/preview/requests-1440.jpg) | [390](screens/preview/requests-390.jpg) | Rendered |
| `#assets` | [1440](screens/preview/assets-1440.jpg) | [390](screens/preview/assets-390.jpg) | Rendered |
| `#agent` | [1440](screens/preview/agent-1440.jpg) | [390](screens/preview/agent-390.jpg) | Rendered |
| `#editor` | [1440](screens/preview/editor-1440.jpg) | [390](screens/preview/editor-390.jpg) | Rendered |
| `#training` | [1440](screens/preview/training-1440.jpg) | [390](screens/preview/training-390.jpg) | Rendered |
| `#serverless` | [1440](screens/preview/serverless-1440.jpg) | [390](screens/preview/serverless-390.jpg) | Rendered |
| `#deployments` | [1440](screens/preview/deployments-1440.jpg) | [390](screens/preview/deployments-390.jpg) | Rendered |
| `#local` | [1440](screens/preview/local-1440.jpg) | [390](screens/preview/local-390.jpg) | Rendered |
| `#compute` | [1440](screens/preview/compute-1440.jpg) | [390](screens/preview/compute-390.jpg) | Rendered |
| `#usage` | [1440](screens/preview/usage-1440.jpg) | [390](screens/preview/usage-390.jpg) | Rendered |
| `#spending` | [1440](screens/preview/spending-1440.jpg) | [390](screens/preview/spending-390.jpg) | Rendered |
| `#keys` | [1440](screens/preview/keys-1440.jpg) | [390](screens/preview/keys-390.jpg) | Rendered |
| `#hooks` | [1440](screens/preview/hooks-1440.jpg) | [390](screens/preview/hooks-390.jpg) | Rendered |
| `#mcp` | [1440](screens/preview/mcp-1440.jpg) | [390](screens/preview/mcp-390.jpg) | Rendered |
| `#release-notes` | [1440](screens/preview/release-notes-1440.jpg) | [390](screens/preview/release-notes-390.jpg) | Rendered |
