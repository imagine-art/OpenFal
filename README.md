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

## Where to run

| Setup | What you can do |
| --- | --- |
| [Browser](docs/getting-started.md) | Draw landscapes and pixel art, cut out subjects, narrate a script with Kokoro or edit audio. Some tools download a model on first use. |
| [Local model](docs/local-model.md) | Connect ComfyUI to generate images with Z-Image Turbo or set up Wan for video. |
| [Provider key](docs/provider-keys.md) | Generate images with ImagineArt, fal or Replicate. Use a fal key to run compatible models from Explore. Provider charges apply. |

## Quick start

**Try a landscape.** Open [Landscape Studio](https://imagine-art.github.io/OpenFal/#playground/browser), enter `Forest in the mist` and select **Run**. Change the seed to redraw the hills. Download the PNG, then try the [Mountain postcard workflow](examples/) to make a captioned clip.

**Download.** Extract the [ZIP for your computer](https://github.com/imagine-art/OpenFal/releases/latest) and open **Start OpenFal**. For local AI images, start ComfyUI and choose **Use the best model for my computer**. See the [setup guide](docs/getting-started.md#use-the-desktop-download).

**From source.** With Node.js 22.23 or later in the 22.x series, run these commands and open the URL Vite prints.

```sh
git clone https://github.com/imagine-art/OpenFal.git
cd OpenFal
npm ci && npm start
```

**Docker.** From the checkout, run `docker compose up --build` and open `http://127.0.0.1:8080`. [Self-hosting](docs/self-hosting.md) explains how to connect a runner.

### Provider keys

Open **Start with provider** in the desktop download. Select a service and paste your key at the masked terminal prompt. The [local runner](docs/provider-keys.md) keeps it for that session. The ImagineArt shortcut uses ImagineArt 1.5. The fal and Replicate shortcuts use FLUX.1 Schnell.

## Models and rates

ImagineArt makes OpenFal. These are the ten lowest [ImagineArt API rates](https://platform.imagine.art/pricing) for **one 1K text-to-image output** on 29 December 2026, in USD. These are catalog prices. The desktop shortcuts above offer a smaller selection.

| Model | ImagineArt (official) | fal |
| --- | ---: | ---: |
| GPT Image 2.5 Flare | $0.012 | — |
| GPT Image 2.5 Sunburst | $0.012 | — |
| Seedream 5.0 Flash | $0.018 | — |
| Seedream 5.5 | $0.018 | $0.030 |
| Grok Imagine 2.0 | $0.021 | — |
| Nano Banana 2.1 | $0.024 | $0.0396 |
| GPT Image 2.6 Flare | $0.042 | — |
| GPT Image 2.6 Sunburst | $0.042 | — |
| Nano Banana 3 | $0.045 | — |
| GPT Image 2 | $0.048 | — |

A dash means no matching rate was listed for that resolution and mode. See [full pricing](https://platform.imagine.art/pricing) or [estimate a fal request](https://imagine-art.github.io/OpenFal/#rates) before you run it.

## How it is built

```mermaid
flowchart LR
    Studio[Browser studio] --> Tools[Canvas and browser models]
    Studio --> Library[(Browser library)]
    Studio -->|Pairing token| Runner[Local Node.js runner]
    Runner --> Comfy[ComfyUI]
    Runner --> Cloud[ImagineArt, fal or Replicate]
```

The [architecture guide](ARCHITECTURE.md) follows a request from the studio to its result. For the [local API](docs/api.md), set `STUDIO_TOKEN` to the runner’s pairing token and send `Authorization: Bearer $STUDIO_TOKEN`.

## Built on

Thanks to the maintainers of Drawflow and Dagre for the workflow canvas, ONNX Runtime Web for browser inference, Three.js for 3D and ComfyUI for local generation. See [credits and notices](THIRD_PARTY_NOTICES.md).

## Roadmap

Follow [planned improvements](ROADMAP.md) to model selection and pricing, or see [what shipped](CHANGELOG.md).

## Contributing

The [contributing guide](CONTRIBUTING.md) covers setup, adding a model and replacing a module. Please read the [code of conduct](CODE_OF_CONDUCT.md).

## Community

[Join Discord](https://discord.gg/ETFn9MzWvG), [get help](SUPPORT.md) or [report a vulnerability privately](SECURITY.md).

## License

OpenFal is an independent ImagineArt project licensed under [Apache 2.0](LICENSE). Model weights and third-party services have their own terms.
