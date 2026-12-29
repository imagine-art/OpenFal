# MCP

[Open MCP in the studio](https://imagine-art.github.io/OpenFal/#connectors) · [All tools](README.md)

Connect a trusted local client to the OpenFal catalog using the Model Context Protocol.

1. From a source checkout, run `npm ci --prefix runtime`. In **Set up OpenFal**, enter the absolute path to `runtime/mcp.mjs`.
2. Choose **Copy JSON** or **Download config**. Add the configuration to a client that supports stdio, restart it and try `search_models`. Catalog search works without pairing.
3. For local generation, create a [deployment](deployments.md) and supply the runner's pairing token privately as `STUDIO_TOKEN` in the client environment.
4. Use `endpoints` to list deployments, `submit` to queue work and `result` with the returned job ID.

[Runner settings](https://imagine-art.github.io/OpenFal/#mcp) shows the client configuration. Keep the token out of shared files and hosted connectors.
