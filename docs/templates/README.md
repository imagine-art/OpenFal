# Workflow templates

[Browse the gallery](https://imagine-art.github.io/OpenFal/#templates) · [Open two pictures in motion](https://imagine-art.github.io/OpenFal/#templates/pair) · [Edit a workflow](../workflow-board/README.md)

Use the search box or combine a model with a category. **Save** includes a template in the Saved filter. **Try** opens a starter without saving it. **Clone** saves a numbered copy with its own settings. The fork count is the number of copies under that name on this device. Saving a copy never starts a job.

## Make a frame or a movie

Choose a left and a right photo you have permission to animate. Each photo is cropped to fill one side of a 1024 × 576 frame. Download this PNG on Pages without a server. **Open with both photos** adds the original pictures to Assets and opens an editable copy. You can change the layout connections and the motion prompt. Running the video step uses Wan 2.1 on your paired computer. Check installation and disk space in [the video tool](https://imagine-art.github.io/OpenFal/#tools/ai-video-generator). This workflow uses local models and cannot guarantee identity or a particular gesture.

## Use the paired computer from code

1. Use the [standalone runner](../../runtime/README.md). Keep its temporary pairing value private and put it in the STUDIO_TOKEN environment variable in your shell.
2. Select both pictures. **Save pair.json** includes both photos, the prompt and an animation switch. Leave animation off to test the compositor alone. Switch it on for an installed Wan model. Keep this input file private.
3. Copy a JavaScript, Python or cURL example from the template. Run it from an empty directory with pair.json. It writes frame.png and optionally clip.mp4. The cURL examples also keep the result in JSON.
4. Streaming returns newline-delimited JSON. Queued submissions return an ID for progress, result or cancellation. The authenticated paths under /templates/pair/ are POST stream, POST queue, GET {id}, GET {id}/result and PUT {id}/cancel. The runner processes one template at a time and accepts up to four outstanding requests. Queue results expire after 15 minutes and older results can expire earlier as space fills. Restarting the runner clears the queue. ComfyUI can keep its own files.

## Gallery and editor

| View | Laptop | Phone |
| --- | --- | --- |
| Gallery | [1440](gallery-1440.jpg) | [390](gallery-390.jpg) |
| Template | [1440](preview-1440.jpg) | [390](preview-390.jpg) |
| Two chosen photos | [1440](composed-1440.jpg) | [390](composed-390.jpg) |
| Editable graph | [1440](../workflow-board/pair-1440.jpg) | [390](../workflow-board/pair-390.jpg) |

[Lit](https://github.com/lit/lit) renders the screens, [Dexie](https://github.com/dexie/Dexie.js) saves both pictures, [Canvas](https://github.com/Brooooooklyn/canvas) runs the same frame composition on the helper, and [p-queue](https://github.com/sindresorhus/p-queue) serializes requests.
