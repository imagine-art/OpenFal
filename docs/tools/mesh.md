# 3D viewer

[Open 3D viewer in the studio](https://imagine-art.github.io/OpenFal/#mesh) · [All tools](README.md)

Inspect a self-contained, uncompressed GLB file up to 64 MiB or make a textured relief from a photo. The viewer requires WebGL 2.

1. Choose **Open file**. For a relief, select a PNG, JPEG or WebP up to 10 MiB.
2. The initial surface follows image brightness. Choose **Estimate AI depth** to use Depth Anything V2 Small in the browser. The model downloads about 27 MB on first use.
3. Drag to rotate and adjust **Relief depth** for a photo. Choose **Save depth PNG** for a grayscale map or **Snapshot PNG** for the current view.
4. **Download GLB** exports the model with its camera. For an imported model, **Original GLB** keeps the source unchanged. Use **Save project** and **Reopen** to continue editing in this browser.

A relief shows only the visible surface. **Generate full object** sends your picture to Trellis with a [paid provider key](../provider-keys.md) to estimate the hidden sides.

## Edit a 3D capture

Open [3D splats](https://imagine-art.github.io/OpenFal/#mesh/splats) in a browser with WebGPU. Choose **Try the violet ring** or **Open scene** for a Gaussian PLY, SPLAT, KSPLAT, SPZ, SOG or SSPROJ file. Select points to move, recolor or remove them. Use **Undo** and **Redo** to review changes.

**Export visible layers as PLY** downloads the visible points. **Save project** keeps the layers, camera settings and all frames of a sequence in this browser.
