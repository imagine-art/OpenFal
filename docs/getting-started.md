# Getting started

[OpenFal manual](README.md) · [All tools](tools/README.md) · [Troubleshooting](troubleshooting.md)

## Make your first image

1. Open [Landscape Studio](https://imagine-art.github.io/OpenFal/#playground/browser). If the setup dialog is open, choose **Try a landscape**.
2. Enter `Forest in the mist`, choose **3:2**, set **Seed** to `42` and select **Make postcard**.
3. Change just the seed to `43` and run again. The terrain changes. Try `Moonlit ocean` or **Try an example** for another prompt.
4. Select **Download** under the result to save a PNG. **Edit image** opens the result in the editor.

Landscape Studio draws with code in your browser. The words `forest`, `night`, `ocean` and `sunset` select color palettes. The same prompt, seed and dimensions let you repeat a drawing. For a small AI model that also runs in the tab, try [Mini Pixel Art](https://imagine-art.github.io/OpenFal/#playground/sprite). Its first run downloads about 35.6 MB.

**Keep your work.** Open **History**, find a result by prompt and select **Reopen** to see the picture and its settings without running it again. Saved pictures belong to this browser profile and site address. Download anything you want to keep before clearing site data or moving between the website and a local copy.

To turn a landscape into a short captioned video, follow the [example project instructions](../examples/README.md) and import [Mountain postcard](../examples/postcard.json) in **Workflows**.

## Use the desktop download

The [release page](https://github.com/imagine-art/OpenFal/releases/latest) has a ZIP for each supported platform. Extract the entire folder, then open the launcher inside it.

| Computer | ZIP | Launcher |
| --- | --- | --- |
| Mac with Apple silicon | `OpenFal-mac-arm64.zip` | `Start OpenFal.command` |
| Intel Mac | `OpenFal-mac-x64.zip` | `Start OpenFal.command` |
| Windows x64 | `OpenFal-windows-x64.zip` | `Start OpenFal.cmd` |
| Linux x64 with glibc | `OpenFal-linux-x64.zip` | `Start OpenFal.sh` |

The launcher opens the studio in your browser and connects it to a local service called the runner. Keep the launcher window open. Press **Ctrl+C** there when you're finished.

For AI images, choose [a local model with ComfyUI](local-model.md) or open [Start with provider](provider-keys.md) to use your own account. The ZIP includes the studio and runner. You supply the models or provider key separately.

## Run from source

Use Git and Node.js 22.23 or later in the 22.x series. From a terminal, run the following commands.

```sh
git clone https://github.com/imagine-art/OpenFal.git
cd OpenFal
npm ci
npm start
```

Open the address printed by Vite. Select **Playground** for the browser tools. For a container or a static site, see [Self-hosting](self-hosting.md).

## Pair the standalone runner

This step is optional. Use it for a local model, provider key or the [API](api.md) when using the website or a source checkout. The desktop launcher handles pairing automatically.

1. From the repository root in a second terminal, install the runner dependencies once.

   ```sh
   npm ci --prefix runtime --ignore-scripts
   ```

2. To customize the model folder or add a key, follow [Local models](local-model.md#use-a-custom-comfyui-installation) or [Provider keys](provider-keys.md#configure-the-standalone-runner) first. For the default settings, start the runner with this command.

   ```sh
   node runtime/server.mjs
   ```

3. In the studio, open **Choose model → Advanced connection settings**. Paste the temporary token printed by the runner into **Pairing token** and select **Connect to 127.0.0.1:8789**.
4. Check for **Connected**. Leave the terminal open. Pair again after reloading the tab. Stopping the runner invalidates the token.

Anyone who can reach the runner with this token can start downloads or spend configured provider credits. Keep it out of screenshots, URLs and saved projects.
