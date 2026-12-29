# 3D viewer

[Open 3D viewer in the studio](https://imagine-art.github.io/OpenFal/#mesh) · [All tools](README.md)

Inspect a self-contained GLB file up to 64 MiB or make a textured relief from a photo. The viewer requires WebGL.

1. Choose **Open file**. For a relief, select a PNG, JPEG or WebP up to 10 MiB.
2. The initial surface follows image brightness. Choose **Estimate AI depth** to use Depth Anything V2 Small in the browser. The model downloads about 27 MB on first use.
3. Drag to rotate and adjust **Relief depth**. Choose **Save depth PNG** for a grayscale map, **Snapshot PNG** for the current view or **Download GLB** for the textured relief.

A photo only captures visible surfaces. When you open an existing GLB, **Download GLB** returns the original file.
