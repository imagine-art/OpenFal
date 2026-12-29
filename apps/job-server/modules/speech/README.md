# Text to speech

Adds the `text-to-speech` model using the speech program already on the computer: `say` on macOS, or `espeak-ng` on Linux (`sudo apt install espeak-ng`). Nothing is sent anywhere. If neither is present, the model is not listed.

```bash
curl -s -X POST http://127.0.0.1:4000/v1/jobs -H 'content-type: application/json' \
  -d '{"model":"text-to-speech","input":{"text":"Your render is ready."}}'
```

These are system voices, not a neural voice model.
