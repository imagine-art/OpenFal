import { totalmem, platform, arch } from 'node:os';
import { statfs } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const GiB = 2 ** 30;
const exec = promisify(execFile);
export async function hardware(devices, directory) {
  const memoryGB = Math.round(totalmem() / GiB);
  const diskGB = directory ? await statfs(directory).then(s => Math.floor(s.bavail * s.bsize / 1e9), () => null) : null;
  const device = devices?.[0];
  const unified = device ? device.type === 'mps' : platform() === 'darwin' && arch() === 'arm64';
  let gpu = device?.type === 'mps' ? 'Apple Silicon (MPS, shared memory)' : device?.name || (unified ? 'Apple Silicon (shared memory)' : 'No GPU detected');
  let vramGB = device && !unified && device.type !== 'cpu' ? (device.vram_total || 0) / GiB : 0;
  if (!device && !unified) {
    try {
      const { stdout } = await exec('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { timeout: 2500 });
      const [name, mib] = stdout.split('\n')[0].split(',');
      if (Number(mib) > 0) { gpu = name; vramGB = Number(mib) / 1024; }
    } catch { /* Unsupported driver. Let ComfyUI report its device when it starts. */ }
  }
  return { gpu, vramGB: Math.round(vramGB * 10) / 10, memoryGB, diskGB, unified };
}
