import type { Module, RunContext } from '../../src/types.ts';

const MAYBE_BILLED = 'The provider may have received this request and charged for it. It was not retried.';

function extension(data: Buffer): string {
  if (data.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (data[0] === 0xff && data[1] === 0xd8) return 'jpg';
  if (data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  throw new Error('The provider returned something that is not a PNG, JPEG or WebP image');
}

async function imageBytes(item: { b64_json?: string; url?: string }, ctx: RunContext): Promise<Buffer> {
  if (item.b64_json) return Buffer.from(item.b64_json, 'base64');
  if (!item.url || !/^https?:\/\//i.test(item.url)) throw new Error('The provider returned no image');
  // Result links are public or pre-signed, so the API key is not sent to them.
  const response = await fetch(item.url, { signal: ctx.signal });
  if (!response.ok) throw new Error(`Could not download the image (status ${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

/** Image generation through any server with an OpenAI-style /images/generations endpoint. */
const imageApi: Module = {
  id: 'image-api',
  init(app) {
    const model = app.env.OPENFAL_IMAGES_MODEL;
    const key = app.env.OPENFAL_IMAGES_API_KEY;
    const custom = app.env.OPENFAL_IMAGES_BASE_URL;
    // A dedicated key name, so a key already in your shell is never spent by accident.
    if (!model || (!key && !custom)) return;
    const base = (custom || 'https://api.openai.com/v1').replace(/\/+$/, '');
    if (!/^https?:$/.test(URL.parse(base)?.protocol ?? '')) throw new Error('OPENFAL_IMAGES_BASE_URL must be an http or https URL');

    app.addModel({
      id: 'image-api',
      // Waiting for the provider uses nothing here. One request at a time, as each can cost money.
      lane: { name: 'image-api', jobs: 1 },
      title: `Generate an image (${model})`,
      description: `Sends your prompt to ${new URL(base).host}. The provider may charge for each image.`,
      inputs: {
        prompt: { type: 'string', required: true, multiline: true },
        size: { type: 'string', description: 'For example 1024x1024. Leave empty for the provider default.' },
        count: { type: 'number', default: 1, min: 1, max: 4 },
      },
      async run(input, ctx) {
        const size = input.size === undefined ? undefined : String(input.size);
        if (size !== undefined && !/^(auto|\d{2,5}x\d{2,5})$/.test(size)) throw new Error('Size must look like 1024x1024');
        let response: Response;
        let text: string;
        try {
          response = await fetch(`${base}/images/generations`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
            body: JSON.stringify({ model, prompt: input.prompt, n: input.count, size }),
            redirect: 'error',
            signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(600_000)]),
          });
          text = await response.text();
        } catch (error) {
          throw new Error(`No answer from the provider (${(error as Error).message}). ${MAYBE_BILLED}`);
        }
        let body: { data?: { b64_json?: string; url?: string }[]; error?: { message?: string } } = {};
        try {
          body = JSON.parse(text);
        } catch {
          // reported below
        }
        if (!response.ok) {
          const detail = body.error?.message?.slice(0, 500) ?? 'no details';
          throw new Error(`The provider refused the request (status ${response.status}): ${detail}${response.status >= 500 ? ` ${MAYBE_BILLED}` : ''}`);
        }
        if (!body.data?.length) throw new Error(`The provider returned no images. ${MAYBE_BILLED}`);
        const files = [];
        for (const [index, item] of body.data.slice(0, 4).entries()) {
          const bytes = await imageBytes(item, ctx);
          files.push(ctx.saveFile(`image-${index + 1}.${extension(bytes)}`, bytes));
        }
        return { files };
      },
    });
  },
};

export default imageApi;
