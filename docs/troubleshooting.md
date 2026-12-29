# Troubleshooting

[OpenFal manual](README.md) · [Getting started](getting-started.md) · [Get help](../SUPPORT.md)

If a paid request appears stuck, [check the existing job](#a-hosted-job-timed-out) before submitting again. For a quick check of the browser itself, open [Landscape Studio](https://imagine-art.github.io/OpenFal/#playground/browser) and select **Try an example → Make postcard**. That path needs no model or runner.

## The desktop app won't open

- **There's no launcher.** Download the [ZIP for your operating system](getting-started.md#use-the-desktop-download) and extract the entire folder. The source archive and static site are separate downloads.
- **The operating system blocks the launcher.** The scripts are unsigned. Use the [browser studio](https://imagine-art.github.io/OpenFal/) or [run from source](getting-started.md#run-from-source) if your device policy blocks them.
- **OpenFal may already be running.** Check the first launcher window for the local address. Press **Ctrl+C** there before switching between **Start OpenFal** and **Start with provider**. Closing the tab alone leaves the launcher running.
- **Build the web app first.** When starting `runtime/launch.mjs` from source, [build the studio and install both sets of dependencies](provider-keys.md#use-the-same-prompt-from-source). Use `node runtime/launch.mjs` for the ordinary launcher.

## The studio can't connect

| Symptom | What to do |
| --- | --- |
| A downloaded studio disconnected | Keep the launcher running and reopen the URL it prints. In **Advanced connection settings**, use **Reconnect this computer** if offered. |
| Port 8789 is in use | A standalone runner may already be active. Use its terminal token or stop it with **Ctrl+C** before starting another one. |
| Another OpenFal runner is using this job database | The launcher and the standalone runner share one queue. Use the one already open or stop it with **Ctrl+C**. To run both, set a different `OPENFAL_DB` for one of them. |
| HTTP 401 or a pairing prompt after reload | [Pair again](getting-started.md#pair-the-standalone-runner) with the current token. A restart creates a new token. Use the provider key only in the launcher or runner environment. |
| HTTP 403 or blocked local access | Use the runner on the same computer. For a private host, check the exact [trusted origin](self-hosting.md#publish-the-static-site). If the browser blocks the website's connection, open the studio locally. |
| HTTP 409 while generating | Wait for the running job or installation to finish. Check **Local queue** and ComfyUI before retrying. |

## ComfyUI is offline or a model is missing

1. Start ComfyUI with local processing enabled. Check **Choose model → Advanced connection settings → Refresh** or open **Connected** if already paired.
2. Verify the address and model folder point to the same installation. The standalone runner defaults to port `8188`. Set [`COMFYUI_URL` and `COMFYUI_DIR`](local-model.md#use-a-custom-comfyui-installation) if needed. Restart the runner after changing them.
3. Wait for the ComfyUI queue to empty. Choose **Compute → Test ComfyUI** to check whether the runner can read a temporary preview.
4. For a standard checkpoint, confirm that ComfyUI lists the `.safetensors` file. For Z-Image Turbo, ComfyUI must see [all three files](../runtime/workflows/z-image.files.json) and the required loaders. Restart ComfyUI and refresh the connection.

**No download button?** Check the [memory and disk thresholds](local-model.md#choose-an-image-model). If disk space is missing from the connection details, set `COMFYUI_DIR` to the folder containing `models/checkpoints`. Unknown disk space prevents installation.

**Interrupted download or verification error?** For Z-Image Turbo, choose **Download** again to resume. The installer leaves conflicting files in place. If it reports a different version, check which other workflows use that file and back it up before moving it aside.

**Out of memory?** Close other GPU applications. Try **Quick preview** for Z-Image Turbo. A successful connection check only verifies the preview path. A full image or video may need more memory.

## The provider doesn't appear

Check **Choose a model → Use my provider**. If the service shows **Key needed**, check the [provider settings](provider-keys.md). For ImagineArt, open **Start with provider** and use the tab the launcher opens. For fal or Replicate with a standalone runner, check the key in the runner environment or start it with `node --env-file=.env runtime/server.mjs` from the repository root. Restart and pair again after changing the key.

If **Key added** appears but requests fail, check provider access, available credit and the selected model. If a credential was shared by mistake, revoke it with the provider.

## A hosted job timed out

For a fal catalog job, reopen **Queue** and select the saved row. If it's missing, expand **Find another request by ID**, enter the original endpoint and request ID, then choose **Check status**. Use the same provider account. For a direct image request, check the provider's own history. Stopping the browser or requesting cancellation can leave a job running.

## Saved work is missing

Open the same browser profile and address, including the port, that you used to create the work. The public studio, desktop launcher and source server have separate storage. Look in **History** for saved Playground results, **Assets** for files and **Requests** for logs. The recent results strip resets on reload.

Local deployments and queued jobs use the runner database, normally `~/.openfal/control.sqlite`. If they disappeared after a restart, check the active user and `OPENFAL_DB`. Stop the runner before backing up its data directory.

## Still stuck?

Follow the [support guide](../SUPPORT.md). Include your launch method, operating system, browser, tool, model and the exact error. Remove keys, tokens, signed links and private media before sharing anything.
