# Audio editor

[Open Audio editor in the studio](https://imagine-art.github.io/OpenFal/#audio) · [All tools](README.md)

Trim a recording in your browser. Use mono or stereo audio up to 64 MiB and 15 minutes in a format your browser can decode.

1. Select **Open audio** or **Open voice sample**.
2. Drag the waveform handles or enter **Start** and **End** times in seconds. **Zoom in** helps with short cuts. **All** restores the full selection.
3. Adjust **Export dB** and optionally enable **Fade both ends**. Choose **Play selection** to hear the edits, then **Download WAV** to export the cut. Use **Undo** and **Redo** to compare versions.
4. Choose **Save project** to keep the recording and edits in this browser. Select a saved version and choose **Reopen** to continue.

## Captions

Open **Captions and transcript** and choose **Import SRT** to replace the lines with a UTF-8 subtitle file. Use up to 1,000 cues and 1 MiB. Times start at the beginning of the selection. Keep cues in start-time order and inside the selection. The editor joins multiline cues into a single line of plain text. **Undo caption** restores the previous lines in one step.

Edit the captions and choose **Download SRT** for SubRip, **Download captions** for WebVTT or **Download text** for the transcript. These operations run locally.

**Send to Whisper** opens a transcription form with the edited selection (up to 10 MiB). **Music and effects** can generate a new take. Both use a [paid provider key](../provider-keys.md). Save your current project before generating.
