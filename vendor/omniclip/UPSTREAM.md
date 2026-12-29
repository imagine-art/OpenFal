# Omniclip for OpenFal

[omni-media/omniclip at a595e91d568887450f36789c15e99276222afda1](https://github.com/omni-media/omniclip/tree/a595e91d568887450f36789c15e99276222afda1) (MIT). This snapshot uses Anime.js and Fabric and predates the collaboration service. The nested icon notices and the canvas alignment licence are in their source folders.

Copied the media, text, player and timeline components, their Slate context, compositor, timeline controllers, utilities and icons from `s/`. Omitted the site, analytics entry point, router, project manager, panel framework, sample media, fonts, workers, WebAssembly export and demux bundles, optional filter and animation panels and test fixtures. OpenFal supplies the project shelf, browser media readers and MP4/WebM encoder. This avoids the external script loader, third-party requests and separate media database.

The patches in `patches/` are already applied to the corresponding files under `s/`. To refresh, copy the same paths from the pinned checkout and apply them from this directory with `git apply --directory=vendor/omniclip` at the repository root. The app entry point is `web/src/tools/omniclip.js`.

All Fabric imports target the browser entry of the MIT npm package [fabric 6.7.1](https://github.com/fabricjs/fabric.js/tree/b539e1ace3afaa8b599dcb579092c7f4943e131b).
