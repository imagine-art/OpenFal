import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from '../../src/exec.ts';
import type { Module, RunContext } from '../../src/types.ts';

interface Media {
  extension: string;
  kind: 'image' | 'video' | 'audio';
  /** The ffmpeg reader to force, so a file cannot pick a playlist reader that opens other files. */
  format: string;
}

/** Identify a file by its first bytes. Anything unrecognised is refused. */
export function sniff(data: Buffer): Media | undefined {
  const text = (start: number, end: number) => data.toString('latin1', start, end);
  if (text(0, 8) === '\x89PNG\r\n\x1a\n') return { extension: 'png', kind: 'image', format: 'png_pipe' };
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { extension: 'jpg', kind: 'image', format: 'jpeg_pipe' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { extension: 'webp', kind: 'image', format: 'webp_pipe' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return { extension: 'wav', kind: 'audio', format: 'wav' };
  if (text(0, 3) === 'ID3' || (data[0] === 0xff && (data[1]! & 0xe6) === 0xe2)) return { extension: 'mp3', kind: 'audio', format: 'mp3' };
  if (text(4, 8) === 'ftyp') {
    const audio = text(8, 11) === 'M4A';
    return { extension: audio ? 'm4a' : 'mp4', kind: audio ? 'audio' : 'video', format: 'mov' };
  }
  if (data.length > 4 && data.readUInt32BE(0) === 0x1a45dfa3) return { extension: 'webm', kind: 'video', format: 'matroska' };
  return undefined;
}

/** Write a file input into the work folder and return the ffmpeg arguments that open it. */
function source(ctx: RunContext, ref: unknown, name: string, kinds: Media['kind'][]): string[] {
  const data = ctx.readFile(String(ref));
  const media = sniff(data);
  // Plenty of recorders save audio as a plain MP4, so the first bytes cannot tell it from a video.
  const mp4Audio = media?.format === 'mov' && kinds.includes('audio');
  if (!media || !(kinds.includes(media.kind) || mp4Audio)) throw new Error(`Input "${name}" must be a supported ${kinds.join(' or ')} file`);
  const path = join(ctx.workDir, `in-${name}.${media.extension}`);
  writeFileSync(path, data);
  return ['-protocol_whitelist', 'file,pipe', '-f', media.format, '-i', path];
}

/** Seconds of picture in a file opened by source(), or undefined if the file does not say. */
async function pictureSeconds(ctx: RunContext, input: string[]): Promise<number | undefined> {
  const show = ['-v', 'error', ...input, '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0'];
  const seconds = Number.parseFloat(await exec('ffprobe', show, { signal: ctx.signal, timeoutMs: 60_000 }).catch(() => ''));
  if (ctx.signal?.aborted) throw new Error('Cancelled');
  return seconds > 0 ? seconds : undefined;
}

async function ffmpeg(ctx: RunContext, args: string[], outName: string) {
  const out = join(ctx.workDir, outName);
  await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args, out], { signal: ctx.signal, timeoutMs: 600_000 });
  let data: Buffer;
  try {
    data = readFileSync(out);
  } catch {
    throw new Error('ffmpeg produced no output; check that the requested time is inside the video');
  }
  if (!data.length) throw new Error('ffmpeg produced an empty file');
  return { files: [ctx.saveFile(outName, data)] };
}

const SIZES: Record<string, [number, number]> = { landscape: [1280, 720], portrait: [720, 1280], square: [1080, 1080] };
const H264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

const videoTools: Module = {
  id: 'video-tools',
  init(app) {
    try {
      execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 15_000 });
    } catch {
      console.warn('video-tools: ffmpeg is not installed, so the video models are off');
      return;
    }

    app.addModel({
      id: 'image-to-clip',
      title: 'Picture to video clip',
      description: 'Turns a still picture into an MP4 with a slow zoom. This is camera movement, not AI-generated motion.',
      inputs: {
        image: { type: 'file', required: true, description: 'PNG, JPEG or WebP' },
        seconds: { type: 'number', default: 5, min: 1, max: 30 },
        shape: { type: 'string', default: 'landscape', options: Object.keys(SIZES), description: 'The picture is cropped to fill this shape' },
        zoom: { type: 'string', default: 'in', options: ['in', 'out', 'none'] },
      },
      run(input, ctx) {
        const [width, height] = SIZES[String(input.shape)]!;
        const frames = Math.round(Number(input.seconds) * 30);
        const step = 0.2 / frames;
        const zoom = input.zoom === 'none' ? '1' : input.zoom === 'out' ? `1.2-${step}*on` : `1+${step}*on`;
        // Scaling up first keeps the zoom from jittering.
        const filter = [
          `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
          `crop=${width * 2}:${height * 2}`,
          `zoompan=z='${zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${frames}:s=${width}x${height}:fps=30`,
        ].join(',');
        return ffmpeg(ctx, [...source(ctx, input.image, 'image', ['image']), '-vf', filter, '-frames:v', String(frames), ...H264], 'clip.mp4');
      },
    });

    app.addModel({
      id: 'video-frame',
      title: 'Save a video frame',
      description: 'Saves the frame at a chosen time as a PNG, for example to use as a thumbnail.',
      inputs: {
        video: { type: 'file', required: true, description: 'MP4, MOV or WebM' },
        at: { type: 'number', default: 0, min: 0, description: 'Seconds from the start' },
      },
      run: (input, ctx) =>
        ffmpeg(ctx, ['-ss', String(input.at), ...source(ctx, input.video, 'video', ['video']), '-frames:v', '1', '-update', '1'], 'frame.png'),
    });

    app.addModel({
      id: 'add-soundtrack',
      title: 'Add sound to a video',
      description: 'Replaces the sound of a video with your audio file. The result is as long as the video.',
      inputs: {
        video: { type: 'file', required: true, description: 'MP4, MOV or WebM' },
        audio: { type: 'file', required: true, description: 'WAV, MP3 or M4A' },
      },
      async run(input, ctx) {
        const video = source(ctx, input.video, 'video', ['video']);
        const audio = source(ctx, input.audio, 'audio', ['audio']);
        const seconds = await pictureSeconds(ctx, video);
        return ffmpeg(
          ctx,
          [
            ...video, ...audio,
            '-map', '0:v:0', '-map', '1:a:0',
            // Silence pads short audio; -shortest then stops at the end of the video. On its own it can
            // leave a fraction of a second of extra sound, so the length is also set when it is known.
            '-af', 'apad', '-shortest', ...(seconds ? ['-t', String(seconds)] : []),
            ...H264, '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:a', 'aac',
          ],
          'video.mp4',
        );
      },
    });
  },
};

export default videoTools;
