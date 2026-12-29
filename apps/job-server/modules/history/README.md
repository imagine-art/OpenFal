# Job history

Saves each job to `data/jobs/<id>.json` and loads it again when the server starts.

- Finished jobs, their results and their request keys are still there after a restart.
- Queued jobs are queued again.
- A job that was running is marked failed. It is not run again, because the model may already have done the work (and, for a paid provider, billed for it).

Job files contain the job inputs, including uploaded data. `DELETE /v1/jobs/:id` removes a job's record and its result files. To remove old jobs automatically, set a [retention period](../retention/README.md).
