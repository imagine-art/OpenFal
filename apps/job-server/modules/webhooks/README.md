# Webhooks

```bash
OPENFAL_WEBHOOK_URL=https://example.com/openfal OPENFAL_WEBHOOK_SECRET=change-me npm start
```

When a job succeeds, fails or is cancelled, OpenFal POSTs `{id, model, status, output, error, requestKey, createdAt, finishedAt}` to the URL. Result file URLs are relative to your OpenFal server.

With a secret set, check `OpenFal-Signature`, which is `sha256=` plus the HMAC-SHA256 of `<OpenFal-Timestamp>.<raw body>`. Reject old timestamps.

A delivery that does not get a 2xx answer is retried after 1, 5 and 30 seconds with the same `OpenFal-Delivery` id. Redirects are not followed. Pending retries are lost when the server stops, so poll `GET /v1/jobs/:id` if you must not miss a result.
