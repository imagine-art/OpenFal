# Image Upscaler

[Open Image Upscaler in the studio](https://imagine-art.github.io/OpenFal/#tools/image-upscaler) · [All tools](README.md)

Enlarge a small picture while keeping its proportions. A 600 × 400 source at 3× produces an 1800 × 1200 image.

1. Drop the source into the editor and choose **Scale and engine**.
2. Select **Apply**. Move the comparison slider over text or fine lines to check the result.
3. Select **Download PNG** or **Save to Assets**.

| Engine | When to use it |
| --- | --- |
| Browser resize | Choose 2×, 3× or 4× for ordinary resizing up to 20 million output pixels. |
| Browser AI | Try 3× for finer detail on small images and cutouts. Transparent areas stay transparent. Keep the source under 2.2 megapixels and at most 2730 pixels per side. |
| Real-ESRGAN on local GPU | Use 2× with a paired runner and the [ComfyUI upscaler](../../runtime/README.md#neural-upscaling). |

For a specific width and height, use [Image Resizer](resize-image.md).
