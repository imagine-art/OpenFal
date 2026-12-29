# Edit a saved picture

Open [Image tools](https://imagine-art.github.io/OpenFal/#editor), drop in a PNG, JPEG or WebP, or choose **Edit** on a picture in [Assets](../asset-library/README.md). Uploads stay in this browser. A picture can be up to 8 MB and 24 megapixels.

1. Choose an output width and a centered crop. Adjust the contrast. The optional portrait cutout downloads a Google model when you apply it.
2. Choose **Apply** and switch between **Original** and **Edited** to compare dimensions and framing. A change to the controls clears the old result. **Reset** restores the default settings.
3. **Download PNG** writes the edited file to your device. **Save a copy** opens a new picture in the Edits folder in Assets, linked to the original. If another tab removes the original, you can still download your preview.

| State | 1440 px | 390 px |
| --- | --- | --- |
| First visit | [Choose a file](empty-1440.jpg) | [Choose a file](empty-390.jpg) |
| A saved 768 × 768 picture cropped to 480 × 600 | [Preview and controls](edited-1440.jpg) | [Preview and controls](edited-390.jpg) |

## How a copy is saved

[Lit](https://github.com/lit/lit) renders the editor. [Pica](https://github.com/nodeca/pica) resamples the image, and [Dexie](https://github.com/dexie/Dexie.js) checks the source and writes the linked copy in one transaction.
