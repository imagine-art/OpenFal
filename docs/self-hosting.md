# Self-host OpenFal

## Run the studio with Docker

From the repository root, run the following command with Docker Compose installed.

```sh
docker compose up --build
```

Open [the studio](http://127.0.0.1:8080). Compose serves the built site on this computer only. Browser tools work without a provider key or a local runner. Press **Ctrl+C** to stop the service. Run the same command after updating your checkout.

Saved assets and projects live in your browser. Keep using the same browser profile and address, including the port. Export important work before clearing site data or moving to another address.

## Add a local runner

For local models, provider keys or the job queue, start the runner on the computer where you use the browser. In a second terminal at the repository root, use Node.js 22.23 or later in the 22.x series.

```sh
npm ci --ignore-scripts
npm ci --prefix runtime --ignore-scripts
node --env-file-if-exists=.env runtime/server.mjs
```

In **Choose model → Advanced connection settings**, paste the temporary token from the terminal and select **Connect to 127.0.0.1:8789**. Restarting the runner revokes the token. Keep port 8789 private.

To configure a provider or change the ComfyUI location, copy [`.env.example`](../.env.example) to `.env` in the repository root, fill in only the settings you need and restart the runner. Keep credentials out of the web build. The runner stores its database at `~/.openfal/control.sqlite` by default. Stop it before backing up that directory.

Use [Start with provider](provider-keys.md) for ImagineArt. A Docker or static copy can browse [rates](tools/pricing.md), but the studio requires the launcher to send an ImagineArt job. For additional workers or a cluster, see [operator settings](operator.md#workers-and-cloud-machines).

## Publish the static site

Run `npm ci --ignore-scripts` and `npm run build` with Node.js, then publish only the contents of `dist/` to an HTTPS static host. The studio uses hash navigation and relative asset paths. Serve `.wasm` files as `application/wasm`.

Each visitor connects to their own local runner. For a custom site, set `STUDIO_ORIGIN` on that runner to the exact trusted origin, such as `https://studio.example.org`, without a trailing slash or path. If the browser blocks local connections, use the Docker address above.
