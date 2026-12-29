# Choose where to run a job

[OpenFal manual](README.md) · [Creator workflows](creator-workflows.md) · [Troubleshooting](troubleshooting.md)

A workflow can use more than one device. For example, you can generate a picture on your computer and crop it in the browser. Pick the route for each step before sharing a prompt, file or key.

| Where | Good first project | What you need |
| --- | --- | --- |
| Browser | [Make a landscape](getting-started.md) or [resize a picture](https://imagine-art.github.io/OpenFal/#tools/resize-image) | A browser with local storage. Some tools download models on first use. |
| Your computer | [Generate an image with ComfyUI](local-model.md) | The local studio, ComfyUI, enough memory and space for the model files. |
| Google Colab | [Prepare a notebook](colab/README.md) and import its result | A Google account and a GPU runtime with enough free memory for the job. |
| Hosted provider | [Connect a key](provider-keys.md) and try a supported model | The local runner and a provider account with access to the model. Charges may apply. |

## Local models and memory

Check the [model requirements](local-model.md#choose-an-image-model) before downloading files. Free disk space, system RAM and graphics memory each matter. For a first run, make one small image. If the model runs out of memory, close other GPU apps and reduce the image dimensions. The [example outputs](real-runs/README.md) include a local image and its settings.

Video needs its own model files. Follow [Wan setup](../runtime/workflows/VIDEO.md) or [LTX setup](../runtime/README.md#local-video) before sending a starting frame.

## Google Colab

The notebook includes your prompt. For an image-to-video job, upload the frame in Colab. The first cell checks free GPU memory before model setup. If the check fails, choose a smaller model or switch runtimes. Hardware and session limits depend on availability and your account. Review the [Colab FAQ](https://research.google.com/colaboratory/faq.html) before using paid compute.

Run the notebook interactively. Save your output before deleting the runtime, then import it into OpenFal. Keep the notebook private if the prompt is sensitive.

## Hosted jobs

Enter the provider key in the local launcher or runner environment. Review the destination and inputs before requesting a quote or submitting a job. A quote can include an attached picture.

If you disconnect, keep the request ID and [recover the request](history/README.md#recover-a-request) before starting another one. Stopping status checks leaves a submitted job running. Download the result before a provider link expires.
