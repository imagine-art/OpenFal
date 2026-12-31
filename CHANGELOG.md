# Changelog

## Unreleased

[Changes since 1.0.0](https://github.com/imagine-art/OpenFal/compare/v1.0.0...main)

### New pictures

Every catalog cover, tool example and README picture is new. We made them with ImagineArt from our own prompts, which are in [the record](docs/studio-art.json). The background remover, resizer, extender and upscaler examples were made by the tools themselves. The pictures are AVIF files, checked to look the same as the originals, and the README header is a smooth animation at a fraction of its earlier size. The example texts now describe the new pictures.

### Fixes

- The audio editor keeps the sample rate of WAV files from field recorders and studio software. Some were exported at 48 kHz.

## [1.0.0](https://github.com/imagine-art/OpenFal/releases/tag/v1.0.0) · 29 December 2026

The first stable release. OpenFal is free and open source under Apache 2.0.

### Create and run

- **Rates** shows live provider prices, with ImagineArt first and the rest from the lowest price up.
- Edit pictures in Assets, compare the result with the original, then download it or save a linked copy.
- Caption projects open in the timeline, including from the model-specific video generators.
- Training connects to AI Toolkit for datasets and resumable Z-Image jobs. Cluster can run Cog containers after you approve them.
- [Search requests](https://github.com/imagine-art/OpenFal/commit/e5fe2ba) and reopen a run to review its details.

### New: a small job server

[`apps/job-server`](apps/job-server/README.md) runs media jobs on your own computer, with a web page, access keys, webhooks, offline speech, video tools and your own model scripts. A second computer can take jobs from the same server. ([#1](https://github.com/imagine-art/OpenFal/pull/1) to [#10](https://github.com/imagine-art/OpenFal/pull/10))

### Fixes

- A second runner no longer interrupts jobs that are already running. ([#13](https://github.com/imagine-art/OpenFal/pull/13))
- Captions written without spaces wrap correctly. ([#15](https://github.com/imagine-art/OpenFal/pull/15))
- Workflows that share a name are both kept. ([#17](https://github.com/imagine-art/OpenFal/pull/17))
- Unsaved picture details no longer carry over to the next picture. ([#19](https://github.com/imagine-art/OpenFal/pull/19))
- A video with new sound is cut at the length of its picture.
- Audio projects save again.
- The image editor works on phones and opens a picture dropped while it is still loading.
- Every picture of a run is shown, even when two are identical.
- A move on the timeline is undone in one step.
- The build works on Windows with the default Git settings. ([#21](https://github.com/imagine-art/OpenFal/pull/21))

[Everything since the last release](https://github.com/imagine-art/OpenFal/compare/studio-2026.12.29.2...v1.0.0)

## [studio-2026.12.29.2](https://github.com/imagine-art/OpenFal/releases/tag/studio-2026.12.29.2) · 29 December 2026

- Added **Start with provider** to the desktop downloads. The launcher accepts a masked key for one session.
- Added Z-Image Turbo setup, masked image edits and a choice of standard or compact Wan video downloads for ComfyUI.
- Added in-browser pixel art and subject cutouts. Workflows can combine pictures and narration into MP4 or WebM files.
- Added workflow templates, versioned forms and private image endpoints. Sandbox comparisons can be exported as offline galleries.
- Made Playground history searchable and added progress and result recovery for queued requests after reconnecting.

[Compare with the first release](https://github.com/imagine-art/OpenFal/compare/studio-2026.12.29...studio-2026.12.29.2)

## [studio-2026.12.29](https://github.com/imagine-art/OpenFal/releases/tag/studio-2026.12.29) · 29 December 2026

- Introduced the searchable model catalog, Playground, Sandbox and workflow editor.
- Added browser tools for image upscaling, speech, audio and depth, plus the Alpine postcard example.
- Shipped desktop launchers for macOS, Windows and Linux with automatic pairing to the local runner.
- Added ComfyUI model selection and provider adapters for fal, Replicate and ImagineArt.
