# Per-key quotas and usage audit

Existing comma-separated `OPENFAL_API_KEYS` values continue to work. To name keys, use a JSON object; values stay in the environment and are hashed before request state or audit records are created:

    OPENFAL_API_KEYS='{"ci":"a-long-ci-key-0123456789","browser":"a-long-browser-key-0123456789"}'
    OPENFAL_QUOTAS='{"ci":{"requests":30,"windowSeconds":60,"concurrency":2},"browser":{"requests":10,"windowSeconds":60,"concurrency":1}}' npm start

`requests` is the number of accepted job submissions in the sliding window. `concurrency` counts queued and running jobs for that key. Completed, failed and cancelled jobs release their reservation. A rejected request receives HTTP `429` and `Retry-After`. Counters are in memory and reset safely on restart; the persisted `usage-audit.jsonl` contains only the configured key name, model, job ID, event and reason—never the raw key or job input. `GET /v1/usage/audit` returns the latest 500 events and should remain behind access keys or a private listener.

Legacy comma-separated keys are named `key-1`, `key-2`, and so on for quota configuration. Quotas are intentionally local to one process and are not a distributed or durable billing ledger.
