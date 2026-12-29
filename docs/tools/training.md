# Training

[Open Training in the studio](https://imagine-art.github.io/OpenFal/#training) · [All tools](README.md)

Use pictures you have permission to train on. Choose **Import pictures** or **Include image** on existing [Assets](assets.md). For training, use 3–30 pictures up to 10 MiB total. Edit the captions and enter a **Trigger word** using 2–32 letters, digits or underscores.

**Export dataset** saves the pictures and matching captions, including the trigger word, in a ZIP. This step stays in your browser.

## Train locally with Z-Image

[Pair the runner](../getting-started.md#pair-the-standalone-runner) on the training computer. Both options under **Base model** need the full Z-Image base weights (about 20.6 GB). A Z-Image Turbo installation for ComfyUI won't work here.

- **AI Toolkit on Linux** requires x86-64 Linux, an NVIDIA GPU with bfloat16 support, a CUDA 13 driver, Git and Python 3.11 with venv. Allow 50 GB free disk space. We recommend 24 GB of graphics memory and 32 GB of system memory. Choose **Check this computer → Install AI Toolkit and Z-Image**. Setup downloads the [pinned AI Toolkit revision](../../runtime/control/training/vendor/ai-toolkit/UPSTREAM.md), installs dependencies in a separate environment and downloads the weights. Use **Stop setup** to interrupt installation.
- **This Mac** requires Apple silicon. Follow **Advanced · Set up Z-Image on Apple Silicon** to install mflux and the weights, then choose **Check this Mac**.

Set the training length, describe a sample picture, confirm permission and choose **Train locally**. Keep the runner open. Reopen a run under **Saved local jobs**. If you stop a run, **Resume training** is available once the trainer has saved a checkpoint and still has the dataset. Choose **Download adapter** for the finished LoRA.

## Train FLUX on fal

[Connect a fal key](../provider-keys.md) and choose **FLUX · fal key and payment**. Select **Style** or **Subject**, choose the training steps and check **Estimate cost**. The packaged ZIP must fit within 10 MiB. Confirm your permission and choose **Review training**. Approving the upload sends pictures and captions to fal and can incur a substantial charge.

Keep the request ID. Use it with **Check status** or **Request cancellation**. Work already started may still be billed.
