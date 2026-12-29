# Retention

```bash
OPENFAL_RETENTION_DAYS=7 npm start
```

Deletes each job, its saved record and its result files once it has been finished for that many days. Fractions work, so `0.5` is twelve hours. The server checks at startup and then every hour. With the variable unset, nothing is deleted.

- Waiting and running jobs are never deleted, and neither is a result that one of them uses as input.
- A deleted job's `Idempotency-Key` is forgotten, so sending it again starts a new job.
- Deleted files cannot be recovered. Download what you want to keep.
- Another machine used through [remote workers](../remote-workers/README.md) keeps its own copy of each job. Set a retention period there too.
