# Deployments

[Open Deployments in the studio](https://imagine-art.github.io/OpenFal/#deployments) · [All tools](README.md)

Give a local image renderer a reusable name and settings.

1. [Pair the runner](../getting-started.md#pair-the-standalone-runner). Enter a name such as `my-studio` and choose **Landscape Studio · CPU** or a configured ComfyUI checkpoint.
2. Set the size, seed and optional prompt prefix. Choose **Deploy locally**.
3. Enter a prompt on the endpoint card and select **Submit job**. Inspect the result in [Local queue](local.md).

Deploying the same name creates a revision. Use **Revisions and API → Activate** to restore an earlier configuration for future jobs. Waiting and running jobs keep the revision they started with.
