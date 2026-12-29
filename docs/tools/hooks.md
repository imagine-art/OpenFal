# Webhooks

[Open Webhooks in the studio](https://imagine-art.github.io/OpenFal/#hooks) · [All tools](README.md)

Send job events from the local runner to a receiver you control.

1. Set `OPENFAL_HOOK` in the runner environment to a trusted HTTPS receiver or a local HTTP receiver on `127.0.0.1`. Restart and pair the runner.
2. Submit a job from [Deployments](deployments.md). Find the event number, timestamp and delivery status in Webhooks.
3. Choose **Replay** to send an event again if delivery failed.

Events are unsigned. Restrict receiver access and use the event number to handle duplicate deliveries. Replaying an event can trigger the receiver's actions again.
