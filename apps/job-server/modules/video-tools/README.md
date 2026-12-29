# Video tools

Three models that run `ffmpeg` on your computer (install it with `brew install ffmpeg` or `sudo apt install ffmpeg`; without it they are not listed). Your ffmpeg needs the `libx264` encoder, which the usual builds have.

| Model | Result |
| --- | --- |
| `image-to-clip` | MP4 with a slow zoom on a still picture. Not AI motion. |
| `add-soundtrack` | The video with your audio as its sound. |
| `video-frame` | One frame as a PNG. |

File inputs take a base64 `data:` URL or the `/files/...` URL of an earlier result. Request bodies are limited to 30 MB, so large uploads do not fit.
