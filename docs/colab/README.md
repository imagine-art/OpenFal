# Run one job in Google Colab

[Prepare a notebook](https://imagine-art.github.io/OpenFal/#colab) · [GPU options and limits](../runtime-options.md) · [Desktop capture](library-1440.jpg) · [Phone capture](library-390.jpg)

1. Keep Z-Image Turbo for a first picture or pick another model. Enter a prompt and download the notebook. Keep it private because it contains your prompt. Source pictures, account keys and model files stay out of the download.
2. Sign in to [Colab](https://colab.research.google.com/), upload the notebook and pick a GPU. Check your plan and balance. Step 1 checks free GPU memory against the estimate before setup. If it stops, select a smaller model or a different runtime and rerun step 1. Free GPU time and hardware vary.
3. Review the model licences. Run step 2 to download and verify files, then step 3 to render. If your video uses a starting frame, select that image in Colab. Save the result, run step 4 and delete the runtime. Keep Drive caching off for temporary storage.
4. Import the result in OpenFal. Pictures open in Assets. Return to this page to play a saved MP4, download the exact original or save a frame to Assets for editing. Remove deletes only the browser copy after confirmation. Clearing browser data removes saved results.

The [notebook](../../runtime/Studio-Colab.ipynb) follows [Google’s interactive notebook examples](https://github.com/googlecolab/colabtools) and uses a separate ComfyUI process inside the runtime. It does not open a public tunnel or run a remote-control service. Follow [Google’s managed runtime rules](https://research.google.com/colaboratory/faq.html#disallowed-activities). The [clip library](../../web/src/colab-library.js) uses [Dexie](https://github.com/dexie/Dexie.js) to keep metadata and media in a single transaction. Its decoder is shared with local video narration.
