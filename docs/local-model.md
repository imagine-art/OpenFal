# Connect a local model

[OpenFal manual](README.md) · [Getting started](getting-started.md) · [Troubleshooting](troubleshooting.md)

OpenFal sends image jobs to [ComfyUI](https://github.com/Comfy-Org/ComfyUI) on the same computer. You can use an existing image checkpoint or download one in the studio. A provider account is optional.

## Connect ComfyUI

1. Install [ComfyUI Desktop](https://www.comfy.org/download) or use your existing installation. Choose local processing if prompted and finish setup.
2. Start ComfyUI, then open [Start OpenFal](getting-started.md#use-the-desktop-download). The launcher checks ports `8188` and `8000`. If the studio offers **Start ComfyUI**, you can use that button to open Desktop.
3. Open **Choose model** or **Connected** and expand **Advanced connection settings**. Look for **ComfyUI online**. If you installed Desktop with OpenFal already open, reopen OpenFal.
4. To check the connection before downloading a model, wait for the ComfyUI queue to clear and select **Compute → Test ComfyUI**. It creates a temporary 128 × 96 preview without loading a checkpoint.

## Choose an image model

- **Already have a checkpoint?** Select **Choose a model** and pick an installed model from the list. OpenFal lists `.safetensors` checkpoints reported by ComfyUI. A model that needs its own custom graph may be incompatible with the built-in image workflow.
- **First download?** Select **Use the best model for my computer**. If Z-Image Turbo fits, review the download size and select **Download**. Keep both apps open. When it's ready, choose **Create an image**.
- **Need a smaller download?** Under **Choose a model**, select an available Stable Diffusion option. Review its license and the download size. If you agree, tick the acceptance box and choose **Download model**.

The [model picker](../runtime/models.mjs) uses these thresholds for new installations. Choose the memory column that matches your machine. Actual memory use varies with image size and other running apps.

| Model | Dedicated GPU memory + system RAM | Apple unified memory | Free disk |
| --- | --- | --- | --- |
| [Z-Image Turbo](../runtime/workflows/z-image.files.json) | 8 GiB + 16 GiB | 24 GiB | 14 GB |
| Stable Diffusion XL Base 1.0 | 8 GiB + 8 GiB | 24 GiB | 8 GB |
| Stable Diffusion 1.5 | 4 GiB + 8 GiB | 16 GiB | 6 GB |

Z-Image Turbo downloads about 12.2 GB across three files. The installer checks each file's size and SHA-256. If a transfer stops, choose **Download** again to resume. After installation, restart ComfyUI if needed, then choose **Refresh** in the connection settings.

## Make a picture

In **Playground**, check that **ComfyUI** and your model are selected. Try `A blue enamel teapot on a sunny kitchen windowsill`. With Z-Image Turbo, start with **Quick preview**. Select **Make image**, then **Download**. For a variation, attach a PNG, JPEG or WebP up to 8 MiB as a **Reference image**. A lower **Redraw strength** preserves more of the input.

ComfyUI can keep input files and outputs on disk. Download any result you want to keep separately. Local video uses different models and setup steps. See [Wan video](../runtime/workflows/VIDEO.md) or [LTX video](../runtime/README.md#local-video).

## Use a custom ComfyUI installation

For a [standalone runner](getting-started.md#pair-the-standalone-runner), the default address is `http://127.0.0.1:8188`. If your port or model location differs, copy [`.env.example`](../.env.example) to `.env` in the repository root. Edit these values to match the same ComfyUI installation.

```dotenv
COMFYUI_URL=http://127.0.0.1:8000
COMFYUI_DIR="/path/to/ComfyUI"
```

Use a local HTTP address. Set `COMFYUI_DIR` to the folder **containing** `models/checkpoints`. After installing the runner dependencies, start it from the repository root and pair with the token it prints.

```sh
node --env-file=.env runtime/server.mjs
```
