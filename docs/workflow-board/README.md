# Workflow editor

Open [Workflows](https://imagine-art.github.io/OpenFal/#workflows) and run the three connected cards. Choose **Arrange** to space them in dependency order, **Undo layout** to restore their positions or **Fit** to see the whole project. Moving cards preserves their settings, wires and completed results. Select a run entry below the board to jump to the corresponding card. Use **Run changes** to reuse successful steps and **Retry failed steps** after a failure.

On a phone, choose the numbered source in each step. **Show graph** switches to the same connections on the canvas. A local picture step offers **Best for this computer**. If the model is missing, run setup first. Opening a paid example never submits a job. Check the connected provider and the data to send before approving a run.

## Starter projects

| Starter | Inputs and outputs | Laptop | Phone |
| --- | --- | --- | --- |
| Browser | Prompt, seed and saved image | [1440](starter-1440.jpg) | [390](starter-390.jpg) |
| Caption film | Text and picture inputs, shape, duration and movie format | [1440](clip-1440.jpg) | [390](clip-390.jpg) |
| Local edit | Reference, separate instruction, model and size | [1440](localEdit-1440.jpg) | [390](localEdit-390.jpg) |
| Image to video | Paid motion endpoint, frame and video output | [1440](movie-1440.jpg) | [390](movie-390.jpg) |
| Model edit | Paid edit endpoint and reference | [1440](remix-1440.jpg) | [390](remix-390.jpg) |
| Local LTX | Optional start and end frames, aspect and length | [1440](ltx-1440.jpg) | [390](ltx-390.jpg) |
| Postcard | Two output branches with a shared image | [1440](postcard-1440.jpg) | [390](postcard-390.jpg) |
| Local short film | Thirteen joined picture, voice and video steps | [1440](film-1440.jpg) | [390](film-390.jpg) |
| Narrated picture | Text, synthesized speech and image feed one movie | [1440](story-1440.jpg) | [390](story-390.jpg) |
| Local Wan | Motion prompt and starting picture | [1440](wan-1440.jpg) | [390](wan-390.jpg) |
| Speech | Text, voice and volume adjustment | [1440](talk-1440.jpg) | [390](talk-390.jpg) |
| Pixel badge | On-device sampler, color and scale | [1440](sprite-1440.jpg) | [390](sprite-390.jpg) |

[Drawflow](https://github.com/jerosoler/Drawflow) owns wires and editor state. The [board adapter](../../web/src/workflows/board.js) uses [Dagre](https://github.com/dagrejs/dagre) and [Graphlib](https://github.com/dagrejs/graphlib) for layout. The [run view](../../web/src/workflows/run-view.js) consumes scheduler events.

Choose **Duplicate** on a node to create a new editable copy with its settings and incoming wires. Outgoing wires and prior run results stay with the original; connect the copied output where needed. The operation is undoable and never starts a model run by itself.
