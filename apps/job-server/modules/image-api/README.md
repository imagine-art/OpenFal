# Image generation through an API

Adds the `image-api` model, which calls an OpenAI-style `POST /images/generations` endpoint with your own key.

```bash
OPENFAL_IMAGES_MODEL=<model name> OPENFAL_IMAGES_API_KEY=<your key> npm start
```

| Variable | Meaning |
| --- | --- |
| `OPENFAL_IMAGES_MODEL` | Required. The model name your provider expects. |
| `OPENFAL_IMAGES_API_KEY` | Your key. Other key variables in your shell are ignored. |
| `OPENFAL_IMAGES_BASE_URL` | Another compatible server, such as a local one. Default `https://api.openai.com/v1`. |

Each job can cost money. A failed request is never retried automatically; where the outcome is unknown, the error says so. Cancelling stops waiting but may not stop the provider or its charge.

**Not yet verified against a real provider.** The tests use a local stand-in that follows the documented request and response shape.

Downloading a result link costs nothing, so unlike the request itself it is retried: a network error, timeout, 408, 429 or 5xx is tried three times in total. If only some images can be retrieved, the job succeeds with those and says how many are missing.
