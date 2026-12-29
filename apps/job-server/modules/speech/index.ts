import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from '../../src/exec.ts';
import type { Module } from '../../src/types.ts';

interface Engine {
  command: string;
  voices: string[];
  args(textFile: string, wavFile: string, voice: string | undefined, rate: number): string[];
}

function output(command: string, args: string[]): string | undefined {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000 });
  } catch {
    return undefined;
  }
}

/** The speech program on this computer: `say` on macOS, otherwise espeak-ng. */
export function findEngine(platform = process.platform, run = output): Engine | undefined {
  if (platform === 'darwin') {
    const list = run('say', ['-v', '?']);
    if (list === undefined) return;
    // Lines look like: "Samantha            en_US    # Hello! My name is Samantha."
    const voices = list.split('\n').flatMap((line) => /^(.+?)\s+[a-z]{2,3}[_-]\w+\s+#/.exec(line)?.[1] ?? []);
    return {
      command: 'say',
      voices,
      args: (text, wav, voice, rate) => ['-o', wav, '--file-format=WAVE', '--data-format=LEI16@22050', '-r', String(rate), ...(voice ? ['-v', voice] : []), '-f', text],
    };
  }
  const list = run('espeak-ng', ['--voices']);
  if (list === undefined) return;
  // Columns: Pty Language Age/Gender VoiceName File
  const voices = list.split('\n').slice(1).flatMap((line) => line.trim().split(/\s+/)[1] ?? []);
  return {
    command: 'espeak-ng',
    voices,
    args: (text, wav, voice, rate) => ['-w', wav, '-s', String(rate), ...(voice ? ['-v', voice] : []), '-f', text],
  };
}

const speech: Module = {
  id: 'speech',
  init(app) {
    const engine = findEngine();
    if (!engine) {
      console.warn('speech: no speech program found (install espeak-ng), so the text-to-speech model is off');
      return;
    }
    app.addModel({
      id: 'text-to-speech',
      title: 'Text to speech',
      description: `Reads text aloud with the voices installed on this computer (${engine.command}). Runs offline and costs nothing.`,
      inputs: {
        text: { type: 'string', required: true, multiline: true },
        voice: { type: 'string', options: [...new Set(engine.voices)], description: 'Leave unset for the system voice' },
        rate: { type: 'number', default: 175, min: 80, max: 400, description: 'Words per minute' },
      },
      async run(input, ctx) {
        const text = String(input.text);
        if (text.length > 20_000) throw new Error('Text is longer than 20,000 characters');
        if (!text.trim()) throw new Error('Text is empty');
        // The text goes through a file so it can never be read as a command option.
        const textFile = join(ctx.workDir, 'text.txt');
        const wavFile = join(ctx.workDir, 'speech.wav');
        writeFileSync(textFile, text);
        const voice = input.voice === undefined ? undefined : String(input.voice);
        await exec(engine.command, engine.args(textFile, wavFile, voice, Number(input.rate)), { signal: ctx.signal, timeoutMs: 600_000 });
        return { files: [ctx.saveFile('speech.wav', readFileSync(wavFile))] };
      },
    });
  },
};

export default speech;
