# Use another machine

Run OpenFal on the machine that has the GPU, then add its models to the OpenFal you use. An SSH tunnel keeps the GPU server private:

```bash
ssh -N -L 4001:127.0.0.1:4000 you@gpu-box      # leave running
OPENFAL_REMOTES=gpu=http://127.0.0.1:4001 npm start
```

Its models appear as `gpu.<model>`. Input files are sent over and result files are copied back. Cancelling a job cancels it on the other machine.

- Separate several servers with commas: `gpu=http://...,mac=http://...`.
- If the other server requires an access key, set `OPENFAL_REMOTE_KEY_GPU` (the remote's name in capitals, dashes as underscores).
- A server that is down at startup is retried every 15 seconds. Models added there later need a restart here.
- A job holds one local queue slot while it runs, so raise `OPENFAL_CONCURRENCY` to keep several machines busy.
- A result download that fails because of the network or a server error is tried again up to three times.
