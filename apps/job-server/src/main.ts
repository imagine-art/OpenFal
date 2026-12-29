import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModules, startApp } from './app.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const host = env.OPENFAL_HOST || '127.0.0.1';

const app = await startApp({
  modules: await loadModules(join(root, 'modules')),
  dataDir: env.OPENFAL_DATA_DIR || join(root, 'data'),
  host,
  port: env.OPENFAL_PORT ? Number(env.OPENFAL_PORT) : 4000,
  concurrency: Math.max(1, Number(env.OPENFAL_CONCURRENCY) || 1),
});

console.log(`OpenFal listening on ${app.url}`);
console.log(`Models: ${[...app.models.keys()].join(', ') || 'none'}`);
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.warn('Warning: listening beyond localhost. Anyone who can reach this address can run jobs unless access control is configured.');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
