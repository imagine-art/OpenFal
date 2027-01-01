import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runModel, tempDir, testApp } from '../../test/helpers.ts';
import videoTools, { sniff } from './index.ts';

let missing: string | false = false;
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
} catch {
  missing = 'ffmpeg is not installed';
}

test('recognises files by content, not by name', () => {
  assert.equal(sniff(Buffer.from('#EXTM3U\nfile:///etc/passwd\n')), undefined);
  assert.equal(sniff(Buffer.from("ffconcat version 1.0\nfile '/etc/passwd'\n")), undefined);
  assert.equal(sniff(Buffer.from('RIFF0000WAVEfmt '))!.kind, 'audio');
});

test('makes a clip, adds sound and saves a frame', { skip: missing }, async (t) => {
  const dir = tempDir(t);
  const make = (name: string, args: string[]) => {
    execFileSync('ffmpeg', ['-loglevel', 'error', ...args, join(dir, name)]);
    return `data:application/octet-stream;base64,${readFileSync(join(dir, name)).toString('base64')}`;
  };
  const app = await testApp(t, { modules: [videoTools] });
  const probe = (url: string) => {
    const [, , folder, name] = url.split('/');
    const show = ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', app.files.path(folder!, name!)];
    return JSON.parse(execFileSync('ffprobe', show, { encoding: 'utf8' }));
  };

  const image = make('in.png', ['-f', 'lavfi', '-i', 'testsrc=size=321x201', '-frames:v', '1', '-update', '1']);
  const clip = await runModel(app, 'image-to-clip', { image, seconds: 2, shape: 'portrait' });
  assert.equal(clip.status, 'succeeded', clip.error);
  const clipInfo = probe(clip.output!.files![0]!.url);
  assert.deepEqual([clipInfo.streams[0].width, clipInfo.streams[0].height], [720, 1280]);
  assert.equal(Number(clipInfo.format.duration), 2);

  // Five seconds of audio is cut to the clip, and one second is padded to it.
  for (const seconds of [5, 1]) {
    const audio = make(`${seconds}.wav`, ['-f', 'lavfi', '-i', `sine=duration=${seconds}`]);
    const withSound = await runModel(app, 'add-soundtrack', { video: clip.output!.files![0]!.url, audio });
    assert.equal(withSound.status, 'succeeded', withSound.error);
    const info = probe(withSound.output!.files![0]!.url);
    assert.deepEqual(info.streams.map((s: { codec_type: string }) => s.codec_type), ['video', 'audio']);
    assert.ok(Math.abs(Number(info.format.duration) - 2) < 0.2, `duration ${info.format.duration}`);
  }

  const frame = await runModel(app, 'video-frame', { video: clip.output!.files![0]!.url, at: 1 });
  assert.equal(frame.status, 'succeeded', frame.error);
  assert.equal(probe(frame.output!.files![0]!.url).streams[0].width, 720);

  assert.equal((await runModel(app, 'video-frame', { video: clip.output!.files![0]!.url, at: 99 })).status, 'failed');
  writeFileSync(join(dir, 'list.txt'), '#EXTM3U\n');
  const playlist = `data:text/plain;base64,${readFileSync(join(dir, 'list.txt')).toString('base64')}`;
  const refused = await runModel(app, 'video-frame', { video: playlist });
  assert.match(refused.error!, /supported video file/);
});

test('takes audio saved as a plain MP4, which many recorders write as .m4a', { skip: missing }, async (t) => {
  const dir = tempDir(t);
  const make = (name: string, args: string[]) => {
    execFileSync('ffmpeg', ['-loglevel', 'error', ...args, join(dir, name)]);
    return `data:application/octet-stream;base64,${readFileSync(join(dir, name)).toString('base64')}`;
  };
  const app = await testApp(t, { modules: [videoTools] });
  const video = make('in.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=64x64:duration=1', '-pix_fmt', 'yuv420p']);
  const tone = ['-f', 'lavfi', '-i', 'sine=duration=1', '-c:a', 'aac', '-f', 'mp4'];
  for (const audio of [make('plain.m4a', tone), make('parts.m4a', [...tone, '-movflags', '+frag_keyframe+empty_moov'])]) {
    const job = await runModel(app, 'add-soundtrack', { video, audio });
    assert.equal(job.status, 'succeeded', job.error);
    const [, , folder, name] = job.output!.files![0]!.url.split('/');
    const show = ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', app.files.path(folder!, name!)];
    assert.deepEqual(execFileSync('ffprobe', show, { encoding: 'utf8' }).trim().split('\n'), ['video', 'audio']);
  }
});
