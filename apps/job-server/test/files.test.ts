import assert from 'node:assert/strict';
import { existsSync, readdirSync, readlinkSync } from 'node:fs';
import { get } from 'node:http';
import { test } from 'node:test';
import { testApp } from './helpers.ts';

function openHandles(name: string): number {
  return readdirSync('/proc/self/fd').filter((fd) => {
    try {
      return readlinkSync(`/proc/self/fd/${fd}`).endsWith(name);
    } catch {
      return false; // closed while listing
    }
  }).length;
}

test('closes a result file when the download is abandoned', { skip: !existsSync('/proc/self/fd') && 'needs /proc' }, async (t) => {
  const app = await testApp(t);
  const file = app.files.save('earlier', 'large.bin', Buffer.alloc(20 * 1024 * 1024));
  for (let i = 0; i < 5; i += 1) {
    await new Promise<void>((done) => {
      const request = get(app.url + file.url, (response) => response.once('data', () => (request.destroy(), done())));
    });
  }
  for (let i = 0; i < 100 && openHandles('large.bin'); i += 1) await new Promise((done) => setTimeout(done, 20));
  assert.equal(openHandles('large.bin'), 0);
});
