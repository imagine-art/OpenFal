# OpenFal examples

All four examples run in your browser without an API key. Start with the teapot or postcard to skip model downloads.

1. Open a file below and select **Download raw file** on GitHub. Keep the ZIP intact.
2. Open [Workflows](https://imagine-art.github.io/OpenFal/#workflows), save any open work, then select **Import** and choose the file. For the ZIP, confirm adding the picture to **Assets**.
3. Select **Run workflow** and download the results from the output nodes. After an edit, choose **Run changes** to reuse cached results where possible.

| Preview | Project |
| :---: | --- |
| [<img src="../docs/real-runs/zimage.png" width="160" alt="Yellow teapot and sage, the included source image">](../docs/real-runs/zimage.jpg) | **[Teapot color study](teapot.zip) · ZIP**<br>Compare warm and cool versions of the included image side by side.<br>Try **Vintage** in either **Color grade** node and download all three images. |
| [<img src="../docs/examples/postcard-wide.jpg" width="280" alt="Caption over a sunrise from the Alpine postcard template">](../docs/examples/postcard-tall.jpg) | **[Mountain postcard](postcard.json) · JSON**<br>Make a landscape still and a six-second captioned video.<br>Change **Shape** to **9:16** for a vertical clip or write a new line for each scene. |
| [<img src="../docs/real-runs/workflow.png" width="160" alt="Pixel art crown with red jewels">](../docs/real-runs/workflow.jpg) | **[Golden crown](golden-crown.json) · JSON · [Open template](https://imagine-art.github.io/OpenFal/#workflows/sprite)**<br>Draw a 16 × 16 badge and enlarge it to 512 × 512 with sharp edges.<br>Try a different object in **Prompt** or change **Seed** for another design. |
| [<img src="../docs/real-runs/story.jpg" width="280" alt="Lake story workflow connecting text, speech and pixel art to a video output">](../docs/real-runs/story.jpg) | **[Lake story](lake-story.json) · JSON · [Open template](https://imagine-art.github.io/OpenFal/#workflows/story)**<br>Turn one sentence into an illustration, a caption and a voice-over.<br>Change the voice in **Make speech** and compare it with the [sample video](../docs/real-runs/story.mp4). |

Golden crown and Lake story load Mini Pixel Art on first use. Lake story also loads Kokoro for speech. Video export needs a browser with WebCodecs. Both videos use **Best available** to select MP4 or WebM.

The postcard preview comes from the [Alpine postcard template](https://imagine-art.github.io/OpenFal/#workflows/postcard). The downloadable example skips its GPU upscaling step.
