import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runModel, testApp } from '../../test/helpers.ts';
import speech, { findEngine } from './index.ts';

test('reads voice lists from both speech programs', () => {
  const mac = findEngine('darwin', () => 'Samantha            en_US    # Hello!\nEddy (German (Germany)) de_DE    # Hallo!\n');
  assert.deepEqual(mac!.voices, ['Samantha', 'Eddy (German (Germany))']);
  const linux = findEngine('linux', () => 'Pty Language       Age/Gender VoiceName          File\n 5  af              --/M      Afrikaans          gmw/af\n 2  en-gb           --/M      English_(GB)       gmw/en\n');
  assert.deepEqual(linux!.voices, ['af', 'en-gb']);
  assert.equal(findEngine('linux', () => undefined), undefined);
});

test('speaks text into a WAV file', { skip: !findEngine() && 'no speech program on this computer' }, async (t) => {
  const app = await testApp(t, { modules: [speech] });
  const job = await runModel(app, 'text-to-speech', { text: '-v this text starts like an option' });
  assert.equal(job.status, 'succeeded', job.error);
  const wav = Buffer.from(await (await fetch(app.url + job.output!.files![0]!.url)).arrayBuffer());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.ok(wav.length > 20_000, `only ${wav.length} bytes of audio`);
});
