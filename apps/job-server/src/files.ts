import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { HttpError } from './errors.ts';
import type { OutputFile } from './types.ts';

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

export function contentType(name: string): string {
  return TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream';
}

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,120}$/;

/** Result files, stored as <root>/<folder>/<name> and served at /files/<folder>/<name>. */
export class FileStore {
  root: string;

  constructor(root: string) {
    this.root = root;
  }

  path(folder: string, name: string): string {
    if (!SEGMENT.test(folder) || !SEGMENT.test(name)) throw new HttpError(400, 'Invalid file name');
    return join(this.root, folder, name);
  }

  save(folder: string, name: string, data: Buffer | string): OutputFile {
    const target = this.path(folder, name);
    mkdirSync(join(this.root, folder), { recursive: true });
    writeFileSync(target, data);
    return { url: `/files/${folder}/${name}`, name, contentType: contentType(name), bytes: Buffer.byteLength(data) };
  }

  /** Delete a folder and every file in it. */
  remove(folder: string): void {
    if (!SEGMENT.test(folder)) throw new HttpError(400, 'Invalid file name');
    rmSync(join(this.root, folder), { recursive: true, force: true });
  }

  /** Accepts a data: URL or a /files/ URL. Other URLs are never fetched. */
  read(ref: string): Buffer {
    const data = /^data:[^,]*;base64,([A-Za-z0-9+/=\s]*)$/.exec(ref);
    if (data) return Buffer.from(data[1]!, 'base64');
    const local = /^\/files\/([^/]+)\/([^/]+)$/.exec(ref);
    if (!local) throw new HttpError(400, 'File inputs must be a base64 data: URL or a /files/ URL from this server');
    try {
      return readFileSync(this.path(local[1]!, local[2]!));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, `File not found: ${ref}`);
    }
  }
}
