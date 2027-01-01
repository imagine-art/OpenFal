# Third-party notices

ImagineArt publishes OpenFal under [Apache-2.0](LICENSE). The projects, models and media below retain their own terms. This index points to the original notices supplied with the code and downloads.

## Browser studio

The [browser notices](web/public/third-party-notices.txt) include copyright statements, license texts and source credits. The [web lockfile](package-lock.json) records package versions and dependencies.

| Component | Source and terms |
| --- | --- |
| Interface, storage and charts | lit-html (BSD-3-Clause), Dexie (Apache-2.0), Embla Carousel, Chart.js and fflate (MIT), Inter (OFL-1.1), Lucide (ISC) and Feather-derived icons (MIT) |
| Workflow canvas | [Drawflow](web/public/drawflow-LICENSE.txt), [Dagre](web/public/LICENSE-dagre.txt) and [Graphlib](web/public/LICENSE-graphlib.txt) (MIT) |
| Photo editing | [Cropper.js](web/public/LICENSE-cropperjs.txt), [img-comparison-slider](web/public/LICENSE-img-comparison-slider.txt) and pica (MIT), MediaPipe Tasks Vision (Apache-2.0) |
| Video, audio and 3D | [mp4-muxer](web/public/LICENSE-mp4-muxer.txt), [webm-muxer](web/public/LICENSE-webm-muxer.txt), Three.js and simplex-noise (MIT), wavesurfer.js (BSD-3-Clause) |
| Browser inference | [ONNX Runtime Web and Common](web/public/models/LICENSE-ONNX-Runtime.txt) (MIT) and [upstream notices](web/public/models/NOTICE-ONNX-Runtime.txt). The bundled [Super Resolution 10](https://github.com/onnx/models/tree/main/validated/vision/super_resolution/sub_pixel_cnn_2016) file is unchanged ([Apache-2.0](web/public/models/LICENSE-ONNX.txt)). |
| Subject cutouts | The worker adapts [rembg](web/public/LICENSE-rembg.txt) (MIT) preprocessing and postprocessing for the separately downloaded [U²-Net small model](web/public/LICENSE-U2Net.txt) (Apache-2.0). |
| Pixel art | [mini-pixel-art](web/src/pixel/LICENSE.txt) and the [massless](web/src/pixel/LICENSE-massless.txt) loader (MIT). See the [model and training data notice](web/src/pixel/NOTICE.txt). |
| Layered image and video editors | [miniPaint](vendor/minipaint/UPSTREAM.md) and [Omniclip](vendor/omniclip/UPSTREAM.md) (MIT). Each notice lists the upstream revision, local changes and bundled components. |
| 3D models and captures | [model-viewer](vendor/model-viewer/UPSTREAM.md) (Apache-2.0) and [SuperSplat](vendor/supersplat/UPSTREAM.md) (MIT). The SuperSplat notice covers its codecs and unmodified Mediabunny dependency (MPL-2.0). |

The browser tools include adaptations from [OpenKrea](https://github.com/imagine-art/OpenKrea) for selection, compositing and video export, and from [OpenHiggsfield](https://github.com/imagine-art/OpenHiggsfield) for speech and depth processing (Apache-2.0). The [speech manifest](web/src/on-device/files.ts) identifies the Kokoro model, voices and CMUdict word list. The [depth worker](web/src/media/depth-worker.js) uses Depth Anything V2 Small.

The portrait example comes from [Unsplash](https://images.unsplash.com/photo-1534528741775-53994a69daeb) under the [Unsplash License](https://unsplash.com/license). The [public fal catalog](https://api.fal.ai/v1/models?limit=100) supplies model metadata.

## Runner and workflows

- [Local training](docs/tools/training.md) uses [mflux](runtime/control/training/LICENSE-mflux.txt) on Apple silicon or [AI Toolkit](runtime/control/training/vendor/ai-toolkit/UPSTREAM.md) on Linux. AI Toolkit setup fetches the pinned source on request. OpenFal includes the [MIT license](runtime/control/training/vendor/ai-toolkit/LICENSE) and [patch](runtime/control/training/vendor/ai-toolkit/image.patch).
- The optional [Cog example](vendor/cog/UPSTREAM.md) includes Replicate's image blur predictor under [Apache-2.0](vendor/cog/LICENSE).
- OpenFal adapts [Fuobe's ComfyUI workflows](https://github.com/workingprototype/Fuobe/tree/bad7364c8a70495e61ce4323b824b45e78428db1/workflows) under [MIT](runtime/workflows/LICENSE-Fuobe.txt). The [workflow notes](runtime/workflows/README.md) describe changes to the Z-Image and Wan graphs.
- The [LTX graph notice](runtime/control/ltx/NOTICE.md) records adaptations from OpenHiggsfield, freefield (MIT) and Cheapsfield (Apache-2.0). The Colab notebook retains the [OpenHiggsfield and Fuobe credits](runtime/NOTICE-colab.txt) and [license](runtime/LICENSE-colab.txt).
- The [runner lockfile](runtime/package-lock.json) records the exact dependencies, including the [fal JavaScript client](https://github.com/fal-ai/fal-js), Hugging Face Hub, MCP SDK, Clack, `@napi-rs/canvas`, [p-queue](runtime/control/LICENSE-p-queue.txt) and [image-size](runtime/workflows/LICENSE-image-size.txt) (MIT).
- [Desktop archives](runtime/portable.py) include the Node.js distribution license in `NODE-LICENSE.txt`, browser notices in `site/third-party-notices.txt` and package notices alongside installed dependencies.

ComfyUI, optional model downloads and hosted services have separate terms. Review the [model sources](runtime/README.md) and the license for the specific weights you choose.

The homepage video preview and poster in `web/public/front` come from ImagineArt’s OpenHiggsfield reel.
