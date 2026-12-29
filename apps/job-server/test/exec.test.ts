import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exec } from '../src/exec.ts';

// Writes the two bytes of each accented letter separately, as a slow or buffered program can.
const split = (stream: string, code: number) => `
  const bytes = Buffer.from('café ü');
  let i = 0;
  const next = () => i < bytes.length ? process.${stream}.write(bytes.subarray(i, ++i), () => setTimeout(next, 15)) : (process.exitCode = ${code});
  next();
`;

test('keeps a character whole when its bytes arrive in two pieces', async () => {
  assert.equal(await exec(process.execPath, ['-e', split('stdout', 0)]), 'café ü');
  await assert.rejects(exec(process.execPath, ['-e', split('stderr', 1)]), /café ü/);
});
