# OpenFal image editor

The editor comes from [viliusle/miniPaint 5.0.1](https://github.com/viliusle/miniPaint/tree/e5aa8781fd2f9cb043ab9541ca60b6dfdea48eab), commit `e5aa8781fd2f9cb043ab9541ca60b6dfdea48eab`. The [MIT license](LICENSE) also ships in [the browser distribution](browser/LICENSE).

[OpenFal's editor adapter](../../web/src/console/editor.js) loads [the local frame](browser/index.html) on demand. It opens local images, PSDs and editable documents, saves a PNG plus a layered project to Assets and downloads exports. The release provides the drawing tools, masks, layer stack, history, file formats and workers.

## Imported files

- The release bundle, language packs, PSD, resizing, filter and inpainting workers, and AVIF encoder with its WebAssembly binary come from `dist/`. They live in `browser/engine/` so their relative paths stay intact.
- The frame retains the editor markup from `index.html`, gradient and grid assets from `images/icons/` and modified GIF encoder worker from `src/js/libs/gifjs/`.
- [apvarun/toastify-js](https://github.com/apvarun/toastify-js/tree/99a1f1174d4eb6d4f452ec9f89e63649a02e5bf1), commit `99a1f1174d4eb6d4f452ec9f89e63649a02e5bf1`, supplies the unmodified notification script, styles and [MIT license](browser/toastify/LICENSE).
- The toolbar and menu icons come from `lucide-static` 1.96.0 ([ISC and MIT](browser/notices/lucide-static-1.96.0-LICENSE)), matching the app’s Lucide release. The UI uses the app's `@fontsource-variable/inter` 6.0.1 Latin variable font. [Other licenses and credits](browser/notices/) ship with the editor alongside the webpack license files in `browser/engine/`.

## Local changes

[adapt.py](adapt.py) applies targeted edits to the released files. From this directory, run `python3 adapt.py /path/to/pinned/miniPaint` to refresh the engine and frame. Its module numbers and patch locations belong to the pinned version. Refresh the separate licenses and credits when dependencies change.

The patch removes AlertifyJS and its CSS, API keys, hosted fonts, remote image loading and search, external links, upstream branding, the sample document, AI model loading and related commands. The Remove tool uses the built-in local inpainting implementation. PSDs containing unavailable fonts use browser fallback fonts. [embed.js](browser/embed.js) connects notifications to Toastify and binds dialog events so the frame can block inline scripts. [theme.css](browser/theme.css) sets the OpenFal palette and typography, and lays out the phone toolbar, whose markup is newer than the released styles.

The distribution omits model weights, ONNX Runtime, unused workers, source maps, sample artwork, examples, development tools, tests and build files. The frame's content security policy limits resource loads to local files, data and blobs.
